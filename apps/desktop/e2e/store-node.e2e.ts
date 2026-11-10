import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import type { StoreHealth } from '@cafe-erp/contracts';
import { buildServer } from '../../store-node/src/api/server.ts';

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

test.beforeAll(async () => {
  const port = await freePort();
  server = buildServer({
    port,
    tokenSha256: createHash('sha256').update(TOKEN).digest('hex'),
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
