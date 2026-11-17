import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import type { StoreHealth } from '@cafe-erp/contracts';
import { buildServer } from '../../store-node/src/api/server.ts';
import { AuthService } from '../../store-node/src/application/auth-service.ts';
import { argon2Hasher, jwtIssuer } from '../../store-node/src/infrastructure/secrets.ts';
import { authOpHandlers } from '../../store-node/src/api/ops-handlers.ts';
import { MemoryAuthRepo, MemoryKit } from '../../store-node/test/support/memory-auth-repo.ts';
import { DEFAULT_COMPANY_PROFILE, type CompanyProfile } from '@cafe-erp/contracts';

const KIT = new MemoryKit();

// Desktop ↔ real Store Node HTTP server over loopback. The database probe is a switch here;
// the real MongoDB outage path is covered by apps/store-node/test/integration/db-down.int.test.ts.
const appDir = join(import.meta.dirname, '..');
// The real binary: Playwright's own process handle on Windows is a cmd.exe wrapper.
const electronBinary = createRequire(import.meta.url)('electron') as unknown as string;
const TOKEN = 'e2eToken'.padEnd(43, 'x');
const healthy: StoreHealth = {
  status: 'ok',
  code: null,
  db: 'up',
  disk: { status: 'ok', freeMb: 50_000 },
  backup: { status: 'ok', lastAt: '2026-11-09T03:00:00.000Z', code: null },
  audit: 'ok',
  schemaVersion: '202611091200_init',
  serviceVersion: '0.1.0',
};
let dbUp = true;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => {
        if (a !== null && typeof a === 'object') resolve(a.port);
        else reject(new Error('no port'));
      });
    });
  });
}

const dataDir = mkdtempSync(join(tmpdir(), 'cafe-e2e-store-'));
const env = { ...process.env, CAFE_ERP_DATA_DIR: dataDir };
let app: ElectronApplication;
let server: ReturnType<typeof buildServer>;

const repo = new MemoryAuthRepo();
// Every access token the Store Node issues, to prove none of them reaches the renderer.
const issued: string[] = [];
const realIssuer = jwtIssuer(randomBytes(32).toString('base64url'));
const capturingIssuer: typeof realIssuer = {
  sign: async (c) => {
    const t = await realIssuer.sign(c);
    issued.push(t.token);
    return t;
  },
  verify: (t) => realIssuer.verify(t),
};

let profile: CompanyProfile = DEFAULT_COMPANY_PROFILE;

test.beforeAll(async () => {
  const port = await freePort();
  await repo.syncSystemRoles();
  const auth = new AuthService({
    repo,
    hasher: argon2Hasher,
    tokens: capturingIssuer,
    kit: KIT,
    storeId: 'e2e-store',
  });
  server = buildServer({
    auth,
    port,
    tokenSha256: createHash('sha256').update(TOKEN).digest('hex'),
    // Business ops stubbed in memory: this suite proves renderer → main → Store Node; the real
    // services are covered by the integration tests on a replica set.
    ops: {
      ...authOpHandlers(auth),
      'settings.get': () => Promise.resolve(profile),
      'settings.update': (_scope, p) => {
        profile = p;
        return Promise.resolve(profile);
      },
    },
    getHealth: () =>
      Promise.resolve(
        dbUp ? healthy : { ...healthy, status: 'maintenance', code: 'HEALTH_DB_DOWN', db: 'down' },
      ),
  });
  await server.listen({ host: '127.0.0.1', port });
  mkdirSync(join(dataDir, 'config'), { recursive: true });
  writeFileSync(join(dataDir, 'config', 'client.json'), JSON.stringify({ port, token: TOKEN }));
  app = await electron.launch({ args: [appDir], env });
});

test.afterAll(async () => {
  await app.close();
  await server.close();
  rmSync(dataDir, { recursive: true, force: true });
});

test('demo 3: the app shows a green Store Node health and the schema version', async () => {
  const win = await app.firstWindow();
  await expect(win.getByTestId('health')).toHaveText('OK');
  await expect(win.getByTestId('schema-version')).toHaveText('202611091200_init');
});

test('demo 5: DB down → blocking maintenance screen; DB back → recovers without restart', async () => {
  const win = await app.firstWindow();
  dbUp = false;
  await expect(win.getByTestId('support-code')).toHaveText('HEALTH_DB_DOWN', { timeout: 15_000 });
  await expect(win.getByTestId('health-ok')).toHaveCount(0);
  dbUp = true;
  await expect(win.getByTestId('health')).toHaveText('OK', { timeout: 15_000 });
});

test('the renderer never sees the service token', async () => {
  const win = await app.firstWindow();
  const html = await win.content();
  expect(html).not.toContain(TOKEN);
});

test('FND-005: a second desktop instance exits and leaves the first running', async () => {
  // Proof the second process really reached the lock: the first one is told about it.
  const notified = app.evaluate(
    ({ app: main }) =>
      new Promise<boolean>((resolve) => {
        main.once('second-instance', () => {
          resolve(true);
        });
      }),
  );
  const second = spawn(electronBinary, [appDir], { env, stdio: 'ignore' });
  const code = await new Promise<number | null>((resolve) => second.once('exit', resolve));
  expect(code).toBe(0);
  expect(await notified).toBe(true);
  const win = await app.firstWindow();
  await expect(win.getByTestId('health')).toHaveText('OK');
});

// ---- Slice 1.4: who is using the till (USR-001, USR-003). Tokens stay in main (11-SECURITY §6).
const PASSWORD = 'correct horse 1';
let recoveryCode = '';

test('first run: the owner account is created from the setup screen', async () => {
  const win = await app.firstWindow();
  await win.reload(); // fresh auth state after the earlier health tests
  await expect(win.getByTestId('setup-form')).toBeVisible();
  await win.getByTestId('setup-username').fill('Mona');
  await win.getByTestId('setup-display-name').fill('منى');
  await win.getByTestId('setup-password').fill(PASSWORD);
  await win.getByTestId('setup-confirm').fill(PASSWORD);
  await win.getByTestId('setup-passphrase').fill(KIT.passphrase);
  await win.getByTestId('setup-submit').click();
  // CR-004: the recovery code is shown once, then the owner is signed in.
  await expect(win.getByTestId('recovery-code')).toHaveText(
    /^([A-HJ-NP-Z2-9]{4}-){5}[A-HJ-NP-Z2-9]{4}$/,
  );
  recoveryCode = (await win.getByTestId('recovery-code').textContent()) ?? '';
  expect(KIT.codes).toEqual([recoveryCode]);
  await win.getByTestId('recovery-code-ack').click();
  await expect(win.getByTestId('recovery-code')).toHaveCount(0);
  await expect(win.getByTestId('user-name')).toHaveText('منى');
  await expect(win.getByTestId('user-roles')).toHaveText('admin');
});

test('sign out, a wrong password is refused with a typed error, the right one signs in', async () => {
  const win = await app.firstWindow();
  await win.getByTestId('logout').click();
  await expect(win.getByTestId('login-form')).toBeVisible();
  await win.getByTestId('login-username').fill('mona');
  await win.getByTestId('login-password').fill('wrong password');
  await win.getByTestId('login-submit').click();
  await expect(win.getByTestId('auth-error')).toContainText('AUTH_INVALID_CREDENTIALS');
  await expect(win.getByTestId('login-password')).toHaveValue(''); // the secret is not kept
  await win.getByTestId('login-password').fill(PASSWORD);
  await win.getByTestId('login-submit').click();
  await expect(win.getByTestId('user-method')).toHaveText('password');
});

test('a reload keeps the session in main; the renderer never holds a token', async () => {
  const win = await app.firstWindow();
  await win.reload();
  await expect(win.getByTestId('user-name')).toHaveText('منى');
  expect(issued.length).toBeGreaterThan(0);
  const seen = await win.evaluate(async () => {
    const g = globalThis as unknown as {
      cafe: { getAuthState: () => Promise<unknown> };
      localStorage: Storage;
      sessionStorage: Storage;
      document: { documentElement: { outerHTML: string } };
    };
    return JSON.stringify({
      state: await g.cafe.getAuthState(),
      html: g.document.documentElement.outerHTML,
      storage: [g.localStorage.length, g.sessionStorage.length],
    });
  });
  for (const token of issued) expect(seen).not.toContain(token);
  expect(seen).toContain('"storage":[0,0]');
});

test('PIN sign-in is refused for a user without a PIN (same typed error)', async () => {
  const win = await app.firstWindow();
  await win.getByTestId('logout').click();
  await win.getByTestId('mode-pin').click();
  await win.getByTestId('login-username').fill('mona');
  await win.getByTestId('login-pin').fill('1234');
  const before = repo.state.audit.filter((e) => e.action === 'auth.login.failed').length;
  await win.getByTestId('login-submit').click();
  await expect(win.getByTestId('auth-error')).toContainText('AUTH_INVALID_CREDENTIALS');
  const after = repo.state.audit.filter((e) => e.action === 'auth.login.failed').length;
  expect(after).toBe(before + 1);
});

test('owner recovery: the single-use code sets a new owner password and a new code is shown once', async () => {
  const win = await app.firstWindow();
  await win.getByTestId('mode-password').click();
  await win.getByTestId('owner-recovery').click();
  const fill = async (code: string) => {
    await win.getByTestId('recovery-code-input').fill(code);
    await win.getByTestId('recovery-password').fill('owner reset pass 1');
    await win.getByTestId('recovery-confirm').fill('owner reset pass 1');
    await win.getByTestId('recovery-passphrase').fill(KIT.passphrase);
    await win.getByTestId('recovery-submit').click();
  };
  await fill('AAAA-BBBB-CCCC-DDDD-EEEE-FFFF');
  await expect(win.getByTestId('auth-error')).toContainText('AUTH_INVALID_CREDENTIALS');
  await fill(recoveryCode);
  // Single use (TD 2026-11-17): a new code is shown once, with the prompt to move the kit.
  await expect(win.getByTestId('kit-move-prompt')).toBeVisible();
  const next = (await win.getByTestId('recovery-code').textContent()) ?? '';
  expect(next).not.toBe(recoveryCode);
  expect(KIT.codes.at(-1)).toBe(next);
  await win.getByTestId('recovery-code-ack').click();
  await expect(win.getByTestId('login-form')).toBeVisible();
  await win.getByTestId('login-username').fill('mona');
  await win.getByTestId('login-password').fill('owner reset pass 1');
  await win.getByTestId('login-submit').click();
  await expect(win.getByTestId('user-roles')).toHaveText('admin');
  expect(repo.state.audit.map((e) => e.action)).toEqual(
    expect.arrayContaining(['owner.recovery.failed', 'owner.recovery.reset']),
  );
});

test('Phase 2.0: the admin edits the company profile through the generic ops channel', async () => {
  const win = await app.firstWindow(); // still signed in as the admin from the test above
  await win.getByTestId('nav-settings').click();
  await expect(win.getByTestId('company-name')).toHaveValue('Cafe ERP');
  await win.getByTestId('company-name').fill('مقهى النيل');
  await win.getByTestId('settings-save').click();
  await expect(win.getByTestId('settings-saved')).toBeVisible();
  expect(profile.companyName).toBe('مقهى النيل');
});

test('Phase 2.1: the admin creates a custom role and a user holding it', async () => {
  const win = await app.firstWindow();
  await win.getByTestId('nav-roles').click();
  await win.getByTestId('role-name').fill('waiter');
  await win.getByTestId('role-label').fill('Waiter');
  await win.getByTestId('perm-sale.sell').check();
  await win.getByTestId('role-save').click();
  await expect(win.getByTestId('role-row-waiter')).toBeVisible();
  await win.getByTestId('nav-users').click();
  await win.getByTestId('new-username').fill('wael');
  await win.getByTestId('new-display-name').fill('Wael');
  await win.getByTestId('new-password').fill('waiter pass 123');
  await win.getByTestId('new-role').selectOption('waiter');
  await win.getByTestId('user-create-submit').click();
  await expect(win.getByTestId('user-row-wael')).toBeVisible();
});
