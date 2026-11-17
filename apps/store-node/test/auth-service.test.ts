import { argon2Sync, randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUDITED_ACTIONS,
  PERMISSIONS,
  ROLE_NAMES,
  ROLE_PERMISSIONS,
  ROLE_PERMISSIONS_WITH_APPROVAL,
  permissionsOf,
  type RoleName,
  type SystemRoleName,
  type Permission,
} from '@cafe-erp/contracts';
import { auditHash, GENESIS_HASH } from '../src/application/audit-chain.ts';
import { AuthService, INVALID_MESSAGE, type Scope } from '../src/application/auth-service.ts';
import type { SecretHasher } from '../src/application/ports.ts';
import { ARGON2_PARAMS, argon2Hasher, jwtIssuer } from '../src/infrastructure/secrets.ts';
import { MemoryAuthRepo, MemoryKit } from './support/memory-auth-repo.ts';

const STORE = 'store-1';
const T0 = new Date('2026-11-10T08:00:00.000Z');
let now = T0;
let repo: MemoryAuthRepo;
let svc: AuthService;
let kit: MemoryKit;

beforeEach(async () => {
  now = T0;
  repo = new MemoryAuthRepo();
  await repo.syncSystemRoles();
  kit = new MemoryKit();
  svc = new AuthService({
    repo,
    hasher: argon2Hasher,
    tokens: jwtIssuer(randomBytes(32).toString('base64url'), () => now),
    kit,
    storeId: STORE,
    clock: () => now,
  });
});

const PASSWORD = 'correct horse 1';
let recoveryCode = '';
async function owner(): Promise<Scope> {
  const t = await svc.setupOwner(
    {
      username: 'mona',
      displayName: 'منى',
      password: PASSWORD,
      pin: '1234',
      recoveryPassphrase: kit.passphrase,
    },
    'T1',
  );
  recoveryCode = t.recoveryCode;
  return svc.authenticate(t.accessToken);
}
async function userWith(o: Scope, username: string, roles: RoleName[], pin?: string) {
  await svc.createUser(o, {
    username,
    displayName: username,
    password: PASSWORD,
    roles,
    ...(pin ? { pin } : {}),
  });
  return svc.authenticate((await svc.login(username, PASSWORD, 'T1')).accessToken);
}
const actions = () => repo.state.audit.map((e) => e.action);
const idOf = (username: string) =>
  [...repo.state.users.values()].find((u) => u.username === username)?._id ?? '';
const signIn = async (username: string, password = PASSWORD) =>
  svc.authenticate((await svc.login(username, password, 'T1')).accessToken);
const WRONG_CODE = 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF';

describe('setup (first run)', () => {
  it('creates the owner once, then refuses with SETUP_ALREADY_DONE', async () => {
    expect(await svc.setupRequired()).toBe(true);
    const o = await owner();
    expect(o.roles).toEqual(['owner']);
    expect(await svc.setupRequired()).toBe(false);
    await expect(
      svc.setupOwner(
        {
          username: 'evil',
          displayName: 'x',
          password: PASSWORD,
          recoveryPassphrase: kit.passphrase,
        },
        'T1',
      ),
    ).rejects.toMatchObject({ code: 'SETUP_ALREADY_DONE' });
    expect(repo.state.users.size).toBe(1);
  });
});

describe('USR-001 users', () => {
  it('rejects a duplicate username (case-insensitive by normalisation)', async () => {
    const o = await owner();
    await svc.createUser(o, {
      username: 'ali',
      displayName: 'Ali',
      password: PASSWORD,
      roles: ['cashier'],
    });
    await expect(
      svc.createUser(o, {
        username: 'ali',
        displayName: 'Ali 2',
        password: PASSWORD,
        roles: ['cashier'],
      }),
    ).rejects.toMatchObject({ code: 'USER_USERNAME_TAKEN' });
  });

  it('a deactivated user cannot log in, and the record (name, history) is kept', async () => {
    const o = await owner();
    const v = await svc.createUser(o, {
      username: 'ali',
      displayName: 'Ali',
      password: PASSWORD,
      roles: ['cashier'],
    });
    await svc.updateUser(o, v.userId, { active: false });
    await expect(svc.login('ali', PASSWORD, 'T1')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    const list = await svc.listUsers(o);
    expect(list.find((u) => u.userId === v.userId)).toMatchObject({
      username: 'ali',
      displayName: 'Ali',
      active: false,
    });
    expect(actions()).toContain('user.deactivate');
  });

  it('never stores or returns a secret in clear', async () => {
    const o = await owner();
    const v = await svc.createUser(o, {
      username: 'ali',
      displayName: 'Ali',
      password: PASSWORD,
      roles: ['cashier'],
      pin: '4321',
    });
    expect(JSON.stringify(v)).not.toContain(PASSWORD);
    const stored = repo.state.users.get(v.userId);
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored?.pinHash).not.toContain('4321');
    expect(JSON.stringify(repo.state.audit)).not.toContain(PASSWORD);
  });

  it('keeps at least one active owner (USER_LAST_OWNER)', async () => {
    const o = await owner();
    await expect(svc.updateUser(o, o.userId, { active: false })).rejects.toMatchObject({
      code: 'USER_LAST_OWNER',
    });
    await expect(svc.updateUser(o, o.userId, { roles: ['manager'] })).rejects.toMatchObject({
      code: 'USER_LAST_OWNER',
    });
  });
});

describe('USR-002 role matrix (03-ARCHITECTURE §9)', () => {
  // Row by row from the architecture table; "approval" cells are listed separately.
  const TABLE: Record<string, Record<SystemRoleName, '✓' | '—' | 'approval'>> = {
    'sale.sell': {
      owner: '✓',
      manager: '✓',
      cashier: '✓',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '✓',
      delivery: '✓',
    },
    'sale.void.beforeSend': {
      owner: '✓',
      manager: '✓',
      cashier: '✓',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'sale.void.afterSend': {
      owner: '✓',
      manager: '✓',
      cashier: 'approval',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'sale.refund': {
      owner: '✓',
      manager: '✓',
      cashier: 'approval',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'discount.withinLimit': {
      owner: '✓',
      manager: '✓',
      cashier: '✓',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '✓',
      delivery: '—',
    },
    'discount.aboveLimit': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'menu.change': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'stock.adjust': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '✓',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'purchasing.manage': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '✓',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'finance.journal': {
      owner: '✓',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '✓',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'users.manage': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'audit.read': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '✓',
      seller: '—',
      delivery: '—',
    },
    'admin.license': {
      owner: '✓',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'admin.backup': {
      owner: '✓',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'admin.settings': {
      owner: '✓',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    // Reports row: owner/manager all, cashier own shift, storekeeper stock, accountant finance, auditor read-only.
    'reports.all': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'reports.ownShift': {
      owner: '—',
      manager: '—',
      cashier: '✓',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'reports.stock': {
      owner: '—',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '✓',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'reports.finance': {
      owner: '—',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '✓',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'reports.readOnly': {
      owner: '—',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '✓',
      seller: '—',
      delivery: '—',
    },
    // Phase 2 (Principal 2026-11-17): Admin everything; Manager all but Admin-only rights;
    // Seller and Delivery see POS and inventory only.
    'roles.manage': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'data.transfer': {
      owner: '✓',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'database.manage': {
      owner: '✓',
      manager: '—',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'catalog.view': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '✓',
      accountant: '—',
      auditor: '—',
      seller: '✓',
      delivery: '✓',
    },
    'stock.view': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '✓',
      accountant: '—',
      auditor: '—',
      seller: '✓',
      delivery: '✓',
    },
    'customers.manage': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'attendance.manage': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
    'dashboard.view': {
      owner: '✓',
      manager: '✓',
      cashier: '—',
      barista: '—',
      storekeeper: '—',
      accountant: '—',
      auditor: '—',
      seller: '—',
      delivery: '—',
    },
  };

  it('covers every permission', () => {
    expect(Object.keys(TABLE).sort()).toEqual([...PERMISSIONS].sort());
  });

  it.each(ROLE_NAMES)(
    'a signed-in %s is allowed exactly its permissions by authorize()',
    async (role) => {
      const o = await owner();
      const scope = role === 'owner' ? o : await userWith(o, `user-${role}`, [role]);
      const allowed = new Set(permissionsOf([role]));
      for (const p of PERMISSIONS) {
        if (allowed.has(p)) {
          expect(() => {
            svc.authorize(scope, p);
          }, `${role} ${p}`).not.toThrow();
        } else {
          expect(() => {
            svc.authorize(scope, p);
          }, `${role} ${p}`).toThrow(expect.objectContaining({ code: 'AUTH_FORBIDDEN' }) as Error);
        }
      }
    },
  );

  it.each(ROLE_NAMES)('role %s has exactly its ✓ cells', (role) => {
    const expected = Object.entries(TABLE)
      .filter(([, row]) => row[role] === '✓')
      .map(([p]) => p)
      .sort();
    expect([...ROLE_PERMISSIONS[role]].sort()).toEqual(expected);
    const approval = Object.entries(TABLE)
      .filter(([, row]) => row[role] === 'approval')
      .map(([p]) => p)
      .sort();
    expect([...(ROLE_PERMISSIONS_WITH_APPROVAL[role] ?? [])].sort()).toEqual(approval);
  });
});

describe('USR-003 login, PIN, lockout', () => {
  it('password login returns tokens and a session user, and audits success', async () => {
    await owner();
    const t = await svc.login('mona', PASSWORD, 'T1');
    expect(t.user).toMatchObject({ username: 'mona', method: 'password', roles: ['owner'] });
    expect(actions()).toContain('auth.login.succeeded');
  });

  it('no user enumeration: unknown user and wrong password give the same error, both audited', async () => {
    await owner();
    const a = await svc.login('nobody', PASSWORD, 'T1').catch((e: unknown) => e);
    const b = await svc.login('mona', 'wrong password', 'T1').catch((e: unknown) => e);
    expect(a).toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
      message: INVALID_MESSAGE,
    });
    expect(b).toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
      message: INVALID_MESSAGE,
    });
    const failed = repo.state.audit.filter((e) => e.action === 'auth.login.failed');
    expect(failed).toHaveLength(2);
    expect(JSON.stringify(failed)).not.toContain('nobody'); // username is hashed in the payload
  });

  it('locks after 5 failures for 15 minutes; while locked, the right and the wrong secret get the same answer', async () => {
    await owner();
    for (let i = 0; i < 5; i++) {
      await expect(svc.login('mona', 'wrong password', 'T1')).rejects.toMatchObject({
        code: 'AUTH_INVALID_CREDENTIALS',
      });
    }
    expect(actions()).toContain('auth.lockout');
    // No oracle: the correct password while locked looks exactly like a wrong one (review 1.4 #1).
    const right = await svc.login('mona', PASSWORD, 'T1').catch((e: unknown) => e);
    const wrong = await svc.login('mona', 'wrong password', 'T1').catch((e: unknown) => e);
    expect(right).toEqual(wrong);
    expect(right).toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS', message: INVALID_MESSAGE });
    expect(actions().filter((a) => a === 'auth.login.locked')).toHaveLength(2);
  });

  it('guessing late in the lock does not extend it; the lock ends on time', async () => {
    await owner();
    for (let i = 0; i < 5; i++)
      await svc.login('mona', 'wrong password', 'T1').catch(() => undefined);
    now = new Date(T0.getTime() + 10 * 60_000);
    for (let i = 0; i < 5; i++)
      await svc.login('mona', 'wrong password', 'T1').catch(() => undefined);
    now = new Date(T0.getTime() + 15 * 60_000 + 1_000); // just after the original lock ends
    await expect(svc.login('mona', PASSWORD, 'T1')).resolves.toMatchObject({
      user: { username: 'mona' },
    });
  });

  it('an unknown user costs one real hash computation (no timing enumeration)', async () => {
    let dummies = 0;
    const counting: SecretHasher = {
      hash: (x) => argon2Hasher.hash(x),
      verify: (x, e) => argon2Hasher.verify(x, e),
      verifyDummy: async (x) => {
        dummies += 1;
        await argon2Hasher.verifyDummy(x);
      },
    };
    const timed = new AuthService({
      repo,
      hasher: counting,
      tokens: jwtIssuer(randomBytes(32).toString('base64url')),
      kit,
      storeId: STORE,
    });
    await expect(timed.login('ghost', PASSWORD, 'T1')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    expect(dummies).toBe(1);
  });

  it('PIN login works for a seller with a PIN, and is refused for admin actions', async () => {
    const o = await owner();
    await svc.createUser(o, {
      username: 'ali',
      displayName: 'Ali',
      password: PASSWORD,
      roles: ['cashier'],
      pin: '2468',
    });
    const t = await svc.loginPin('ali', '2468', 'T1');
    expect(t.user.method).toBe('pin');
    const ownerPin = await svc.authenticate((await svc.loginPin('mona', '1234', 'T1')).accessToken);
    expect(() => {
      svc.authorize(ownerPin, 'users.manage');
    }).toThrow(expect.objectContaining({ code: 'AUTH_PASSWORD_REQUIRED' }) as Error);
  });

  it('PIN login is refused (same error) for a user who may not sell', async () => {
    const o = await owner();
    await svc.createUser(o, {
      username: 'sara',
      displayName: 'Sara',
      password: PASSWORD,
      roles: ['accountant'],
      pin: '1357',
    });
    await expect(svc.loginPin('sara', '1357', 'T1')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  });
});

describe('GLB-007 authorization where the data lives', () => {
  it('a cashier calling a manager-only use case directly is denied', async () => {
    const o = await owner();
    const cashier = await userWith(o, 'ali', ['cashier']);
    await expect(svc.listUsers(cashier)).rejects.toMatchObject({ code: 'AUTH_FORBIDDEN' });
    await expect(
      svc.createUser(cashier, {
        username: 'x1',
        displayName: 'x',
        password: PASSWORD,
        roles: ['cashier'],
      }),
    ).rejects.toMatchObject({ code: 'AUTH_FORBIDDEN' });
  });

  it('no privilege escalation: a manager cannot grant owner or edit an owner', async () => {
    const o = await owner();
    const manager = await userWith(o, 'hany', ['manager']);
    await expect(
      svc.createUser(manager, {
        username: 'boss',
        displayName: 'x',
        password: PASSWORD,
        roles: ['owner'],
      }),
    ).rejects.toMatchObject({ code: 'AUTH_FORBIDDEN' });
    await expect(
      svc.updateUser(manager, manager.userId, { roles: ['owner'] }),
    ).rejects.toMatchObject({
      code: 'AUTH_FORBIDDEN',
    });
    await expect(svc.updateUser(manager, o.userId, { active: false })).rejects.toMatchObject({
      code: 'AUTH_FORBIDDEN',
    });
  });

  it('role removed mid-session takes effect on the next request', async () => {
    const o = await owner();
    const manager = await userWith(o, 'hany', ['manager']);
    const token = (await svc.login('hany', PASSWORD, 'T1')).accessToken;
    await svc.updateUser(o, manager.userId, { roles: ['cashier'] });
    const again = await svc.authenticate(token);
    await expect(svc.listUsers(again)).rejects.toMatchObject({ code: 'AUTH_FORBIDDEN' });
  });

  it('deactivated mid-session: the next request fails', async () => {
    const o = await owner();
    const cashier = await userWith(o, 'ali', ['cashier']);
    const token = (await svc.login('ali', PASSWORD, 'T1')).accessToken;
    await svc.updateUser(o, cashier.userId, { active: false });
    await expect(svc.authenticate(token)).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
  });

  it('no role: a user whose roles grant nothing is denied everything', async () => {
    const o = await owner();
    const barista = await userWith(o, 'nour', ['barista']);
    expect(barista.permissions.size).toBe(0);
    for (const p of PERMISSIONS) {
      expect(() => {
        svc.authorize(barista, p);
      }).toThrow(expect.objectContaining({ code: 'AUTH_FORBIDDEN' }) as Error);
    }
  });
});

describe('sessions (review 1.4 fixes)', () => {
  it('refresh keeps the original 12-hour expiry: rotation never extends a session', async () => {
    await owner();
    let t = await svc.login('mona', PASSWORD, 'T1');
    for (let h = 1; h <= 11; h++) {
      now = new Date(T0.getTime() + h * 3_600_000);
      t = await svc.refresh(t.refreshToken);
    }
    now = new Date(T0.getTime() + 12 * 3_600_000 + 1_000);
    await expect(svc.refresh(t.refreshToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
  });

  it('reusing a rotated refresh token revokes every session of that user and is audited', async () => {
    await owner();
    const t1 = await svc.login('mona', PASSWORD, 'T1');
    const t2 = await svc.refresh(t1.refreshToken);
    await expect(svc.refresh(t1.refreshToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
    await expect(svc.authenticate(t2.accessToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
    expect(actions()).toContain('auth.refresh.reuse');
  });

  it("a new password, a new PIN or deactivation ends the user's sessions at once", async () => {
    const o = await owner();
    for (const change of [
      { password: 'another pass 2' },
      { pin: '9999' },
      { active: false },
    ] as const) {
      const name = `u${String(Object.keys(change)[0])}`;
      await svc.createUser(o, {
        username: name,
        displayName: name,
        password: PASSWORD,
        roles: ['cashier'],
        pin: '1111',
      });
      const t = await svc.login(name, PASSWORD, 'T1');
      const id = (await svc.authenticate(t.accessToken)).userId;
      await svc.updateUser(o, id, change);
      await expect(svc.authenticate(t.accessToken)).rejects.toMatchObject({
        code: 'AUTH_SESSION_EXPIRED',
      });
      await expect(svc.refresh(t.refreshToken)).rejects.toMatchObject({
        code: 'AUTH_SESSION_EXPIRED',
      });
    }
  });
});

describe('store scoping (11-SECURITY §7: store mismatch)', () => {
  it('a token and a username from one store mean nothing in another', async () => {
    await owner();
    const issuer = jwtIssuer(randomBytes(32).toString('base64url'), () => now);
    const store1 = new AuthService({
      repo,
      hasher: argon2Hasher,
      tokens: issuer,
      kit,
      storeId: STORE,
      clock: () => now,
    });
    const store2 = new AuthService({
      repo,
      hasher: argon2Hasher,
      tokens: issuer,
      kit,
      storeId: 'store-2',
      clock: () => now,
    });
    const t = await store1.login('mona', PASSWORD, 'T1');
    await expect(store2.authenticate(t.accessToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
    await expect(store2.login('mona', PASSWORD, 'T1')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  });
});

describe('sessions', () => {
  it('refresh rotates: the old refresh token is dead, the new one works', async () => {
    await owner();
    const t1 = await svc.login('mona', PASSWORD, 'T1');
    const t2 = await svc.refresh(t1.refreshToken);
    expect(t2.refreshToken).not.toBe(t1.refreshToken);
    await expect(svc.authenticate(t1.accessToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
    await expect(svc.authenticate(t2.accessToken)).resolves.toMatchObject({ roles: ['owner'] });
    // (Reusing t1's refresh token is covered by the reuse test: it revokes everything.)
  });

  it('logout revokes the session at once; the access token stops working', async () => {
    await owner();
    const t = await svc.login('mona', PASSWORD, 'T1');
    await svc.logout(await svc.authenticate(t.accessToken));
    await expect(svc.authenticate(t.accessToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
    await expect(svc.refresh(t.refreshToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
  });

  it('access tokens expire after 15 minutes; refresh tokens after 12 hours', async () => {
    await owner();
    const t = await svc.login('mona', PASSWORD, 'T1');
    now = new Date(T0.getTime() + 16 * 60_000);
    await expect(svc.authenticate(t.accessToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
    now = new Date(T0.getTime() + 13 * 3_600_000);
    await expect(svc.refresh(t.refreshToken)).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
  });

  it('a forged or foreign-key token is AUTH_REQUIRED', async () => {
    await owner();
    const other = jwtIssuer(randomBytes(32).toString('base64url'), () => now);
    const forged = await other.sign({ sub: 'x', sid: 'y', amr: 'password' });
    await expect(svc.authenticate(forged.token)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    await expect(svc.authenticate(undefined)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  });
});

describe('AUD-001 hash chain', () => {
  async function filled() {
    const o = await owner();
    await svc.createUser(o, {
      username: 'ali',
      displayName: 'Ali',
      password: PASSWORD,
      roles: ['cashier'],
    });
    await svc.login('ali', 'wrong password', 'T1').catch(() => undefined);
    await svc.login('ali', PASSWORD, 'T1');
    return o;
  }

  it('links every entry to the previous hash, from genesis', async () => {
    const o = await filled();
    const r = await svc.verifyAudit(o);
    expect(r).toEqual({ ok: true, count: repo.state.audit.length, firstBadSeq: null });
    expect(repo.state.audit[0]?.prevHash).toBe(GENESIS_HASH);
  });

  it.each([
    [
      'an edited payload',
      (a: MemoryAuthRepo) => {
        const e = a.state.audit[2];
        if (e) e.payload = { tampered: true };
      },
      3,
    ],
    [
      'a deleted entry',
      (a: MemoryAuthRepo) => {
        a.state.audit.splice(1, 1);
      },
      3,
    ],
    [
      'two entries swapped',
      (a: MemoryAuthRepo) => {
        const [x, y] = [a.state.audit[1], a.state.audit[2]];
        if (x && y) {
          a.state.audit[1] = { ...y, seq: 2 };
          a.state.audit[2] = { ...x, seq: 3 };
        }
      },
      2,
    ],
    [
      'the newest entry removed (truncation)',
      (a: MemoryAuthRepo) => {
        a.state.audit.pop();
      },
      'head',
    ],
    [
      'a re-hashed edit (chain recomputed from that point is still caught downstream)',
      (a: MemoryAuthRepo) => {
        const e = a.state.audit[1];
        if (e) {
          e.actorId = 'someone-else';
          e.hash = auditHash(e.prevHash, e);
        }
      },
      3,
    ],
  ] as const)('detects %s', async (_name, tamper, bad) => {
    const o = await filled();
    const head = repo.state.head;
    tamper(repo);
    const r = await svc.verifyAudit(o);
    expect(r.ok).toBe(false);
    expect(r.firstBadSeq).toBe(bad === 'head' ? head : bad);
  });

  it('only users with audit.read may verify', async () => {
    const o = await owner();
    const cashier = await userWith(o, 'ali', ['cashier']);
    await expect(svc.verifyAudit(cashier)).rejects.toMatchObject({ code: 'AUTH_FORBIDDEN' });
  });
});

describe('AUD-002 / GLB-009 audit coverage', () => {
  // One trigger per implemented sensitive action; a new implemented action without a trigger fails.
  const TRIGGERS: Record<string, () => Promise<unknown>> = {
    'auth.login.succeeded': () => svc.login('mona', PASSWORD, 'T1'),
    'auth.login.failed': () => svc.login('mona', 'wrong password', 'T1').catch(() => undefined),
    'auth.lockout': async () => {
      for (let i = 0; i < 5; i++)
        await svc.login('ali', 'wrong password', 'T1').catch(() => undefined);
    },
    'auth.login.locked': () => svc.login('ali', PASSWORD, 'T1').catch(() => undefined),
    'auth.refresh.reuse': async () => {
      const t = await svc.login('mona', PASSWORD, 'T1');
      await svc.refresh(t.refreshToken);
      await svc.refresh(t.refreshToken).catch(() => undefined);
    },
    'auth.logout': async () => {
      const t = await svc.login('mona', PASSWORD, 'T1');
      await svc.logout(await svc.authenticate(t.accessToken));
    },
    'user.create': async () => {
      const o = await svc.authenticate((await svc.login('mona', PASSWORD, 'T1')).accessToken);
      await svc.createUser(o, {
        username: 'zed',
        displayName: 'Zed',
        password: PASSWORD,
        roles: ['barista'],
      });
    },
    'user.update': async () => {
      const o = await svc.authenticate((await svc.login('mona', PASSWORD, 'T1')).accessToken);
      const z = (await svc.listUsers(o)).find((u) => u.username === 'zed');
      await svc.updateUser(o, z?.userId ?? '', { displayName: 'Zed B' });
    },
    'user.deactivate': async () => {
      const o = await svc.authenticate((await svc.login('mona', PASSWORD, 'T1')).accessToken);
      const z = (await svc.listUsers(o)).find((u) => u.username === 'zed');
      await svc.updateUser(o, z?.userId ?? '', { active: false });
    },
    'owner.recovery.failed': () =>
      svc
        .recoverOwner({
          action: 'reset-password',
          recoveryCode: WRONG_CODE,
          newPassword: PASSWORD,
          recoveryPassphrase: kit.passphrase,
        })
        .catch(() => undefined),
    'owner.recovery.reset': async () => {
      ({ recoveryCode } = await svc.recoverOwner({
        action: 'reset-password',
        recoveryCode,
        newPassword: PASSWORD,
        recoveryPassphrase: kit.passphrase,
      }));
    },
    'owner.transfer': async () => {
      const o = await svc.authenticate((await svc.login('mona', PASSWORD, 'T1')).accessToken);
      const kim = await svc.createUser(o, {
        username: 'kim',
        displayName: 'Kim',
        password: PASSWORD,
        roles: ['manager'],
      });
      await svc.transferOwnership(o, kim.userId, PASSWORD);
    },
    'owner.recovery.transfer': async () => {
      ({ recoveryCode } = await svc.recoverOwner({
        action: 'transfer',
        recoveryCode,
        toUserId: idOf('mona'),
        recoveryPassphrase: kit.passphrase,
      }));
    },
  };

  it('every implemented sensitive action has a trigger', () => {
    const implemented = Object.entries(AUDITED_ACTIONS)
      .filter(([, v]) => v.status === 'implemented' && v.slice === '1.4') // 2.x actions: ops.int.test.ts
      .map(([k]) => k)
      .sort();
    expect(Object.keys(TRIGGERS).sort()).toEqual(implemented);
  });

  it('every planned sensitive action names the slice that owns it', () => {
    for (const [action, v] of Object.entries(AUDITED_ACTIONS)) {
      expect(v.slice, action).toMatch(/^\d+\.(\d+|x)$/);
    }
  });

  it('each implemented action produces its audit event', async () => {
    const o = await owner();
    await svc.createUser(o, {
      username: 'ali',
      displayName: 'Ali',
      password: PASSWORD,
      roles: ['cashier'],
    });
    for (const [action, trigger] of Object.entries(TRIGGERS)) {
      const before = repo.state.audit.filter((e) => e.action === action).length;
      await trigger();
      const after = repo.state.audit.filter((e) => e.action === action).length;
      expect(after, action).toBeGreaterThan(before);
    }
  }, 60_000); // runs every audited action with real Argon2id (pure JS, ADR-027)
});

describe('CR-004: one owner, owner-only peer resets, break-glass recovery code', () => {
  it("only the owner resets another manager's password or PIN (R-032 closed)", async () => {
    const o = await owner();
    const a = await userWith(o, 'hany', ['manager']);
    await userWith(o, 'sara', ['manager']);
    await userWith(o, 'ali', ['cashier']);
    for (const change of [{ password: 'new password 22' }, { pin: '9876' }]) {
      await expect(svc.updateUser(a, idOf('sara'), change)).rejects.toMatchObject({
        code: 'AUTH_FORBIDDEN',
      });
    }
    await svc.updateUser(a, idOf('ali'), { password: 'cashier pass 22' }); // below a manager
    await svc.updateUser(a, a.userId, { pin: '5555' }); // their own
    await svc.updateUser(o, idOf('sara'), { password: 'reset by owner 1' });
    await expect(svc.login('sara', 'reset by owner 1', 'T1')).resolves.toBeDefined();
  });

  it('exactly one active owner: no second owner by create or update', async () => {
    const o = await owner();
    await userWith(o, 'hany', ['manager']);
    await expect(
      svc.createUser(o, {
        username: 'boss',
        displayName: 'B',
        password: PASSWORD,
        roles: ['owner'],
      }),
    ).rejects.toMatchObject({ code: 'USER_SINGLE_OWNER' });
    await expect(
      svc.updateUser(o, idOf('hany'), { roles: ['manager', 'owner'] }),
    ).rejects.toMatchObject({ code: 'USER_SINGLE_OWNER' });
    await expect(svc.updateUser(o, o.userId, { active: false })).rejects.toMatchObject({
      code: 'USER_LAST_OWNER',
    });
    const owners = (await svc.listUsers(o)).filter((u) => u.roles.includes('owner'));
    expect(owners.map((u) => u.username)).toEqual(['mona']);
  });

  it("transfer is the owner's alone, needs the password and a password session, and is audited", async () => {
    const o = await owner();
    const hany = await userWith(o, 'hany', ['manager']);
    await expect(svc.transferOwnership(hany, hany.userId, PASSWORD)).rejects.toMatchObject({
      code: 'AUTH_FORBIDDEN',
    });
    const pinOwner = await svc.authenticate((await svc.loginPin('mona', '1234', 'T1')).accessToken);
    await expect(svc.transferOwnership(pinOwner, hany.userId, PASSWORD)).rejects.toMatchObject({
      code: 'AUTH_PASSWORD_REQUIRED',
    });
    await expect(svc.transferOwnership(o, hany.userId, 'wrong password')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    const view = await svc.transferOwnership(o, hany.userId, PASSWORD);
    expect(view.roles).toEqual(['owner']);
    // Both old sessions ended; each signs in again with the new roles.
    expect(repo.state.sessions.get(o.sessionId)?.revokedAt).not.toBeNull();
    await expect(signIn('mona')).resolves.toMatchObject({ roles: ['manager'] });
    await expect(signIn('hany')).resolves.toMatchObject({ roles: ['owner'] });
    const e = repo.state.audit.find((x) => x.action === 'owner.transfer');
    expect(e).toMatchObject({ actorId: o.userId, entityId: hany.userId });
    expect(e?.payload).toMatchObject({ from: o.userId, to: hany.userId });
  });

  it('setup issues a recovery code once: sealed into the kit, only its hash stored', async () => {
    await owner();
    expect(recoveryCode).toMatch(/^([A-HJ-NP-Z2-9]{4}-){5}[A-HJ-NP-Z2-9]{4}$/);
    expect(kit.codes).toEqual([recoveryCode]);
    expect(repo.state.ownerRecovery.get(STORE)?.codeHash).toMatch(/^\$argon2id\$/);
    expect(
      JSON.stringify([...repo.state.ownerRecovery.values(), ...repo.state.audit]),
    ).not.toContain(recoveryCode);
    expect(repo.state.users.size).toBe(1); // the code is not an account
  });

  it('a wrong recovery passphrase stops setup before anything is written', async () => {
    await expect(
      svc.setupOwner(
        {
          username: 'mona',
          displayName: 'M',
          password: PASSWORD,
          recoveryPassphrase: 'not the kit passphrase',
        },
        'T1',
      ),
    ).rejects.toMatchObject({ code: 'RECOVERY_PASSPHRASE_WRONG' });
    expect(repo.state.users.size).toBe(0);
    expect(repo.state.ownerRecovery.size).toBe(0);
    expect(repo.state.audit).toEqual([]);
    expect(kit.codes).toEqual([]);
  });

  it("a parallel setup that loses leaves the winner's code in the kit", async () => {
    const setup = (u: string) =>
      svc.setupOwner(
        { username: u, displayName: u, password: PASSWORD, recoveryPassphrase: kit.passphrase },
        'T1',
      );
    const results = await Promise.allSettled([setup('aaa'), setup('bbb')]);
    const won = results.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []));
    expect(won).toHaveLength(1);
    expect(kit.codes).toEqual([won[0]?.recoveryCode]);
    expect(repo.state.users.size).toBe(1);
  });

  it('the recovery code resets the owner password: lock cleared, sessions ended, audited', async () => {
    const o = await owner();
    for (let i = 0; i < 5; i++) {
      await svc.login('mona', 'wrong password', 'T1').catch(() => undefined);
    }
    await svc.recoverOwner({
      action: 'reset-password',
      recoveryCode,
      newPassword: 'brand new pass 9',
      recoveryPassphrase: kit.passphrase,
    });
    expect(repo.state.sessions.get(o.sessionId)?.revokedAt).not.toBeNull();
    await expect(signIn('mona', 'brand new pass 9')).resolves.toMatchObject({ roles: ['owner'] });
    await expect(svc.login('mona', PASSWORD, 'T1')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    expect(repo.state.audit.find((x) => x.action === 'owner.recovery.reset')).toMatchObject({
      actorId: 'owner-recovery',
      entityId: o.userId,
    });
  });

  it('the recovery code transfers ownership; a wrong code is refused and audited', async () => {
    const o = await owner();
    await userWith(o, 'hany', ['manager']);
    await expect(
      svc.recoverOwner({
        action: 'transfer',
        recoveryCode: WRONG_CODE,
        toUserId: idOf('hany'),
        recoveryPassphrase: kit.passphrase,
      }),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(repo.state.audit.at(-1)).toMatchObject({
      action: 'owner.recovery.failed',
      actorId: 'owner-recovery',
    });
    await svc.recoverOwner({
      action: 'transfer',
      recoveryCode,
      toUserId: idOf('hany'),
      recoveryPassphrase: kit.passphrase,
    });
    expect(repo.state.users.get(idOf('hany'))?.roleIds).toEqual(['role:owner']);
    expect(repo.state.users.get(o.userId)?.roleIds).toEqual(['role:manager']);
    expect(repo.state.audit.find((x) => x.action === 'owner.recovery.transfer')).toMatchObject({
      actorId: 'owner-recovery',
      entityId: idOf('hany'),
    });
    await expect(signIn('mona')).resolves.toMatchObject({ roles: ['manager'] });
  });
});

describe('TD 2026-11-17: single-use recovery code, transfer password counts toward lockout', () => {
  it('a used code is replaced: the old one is refused, the new one works and is in the kit', async () => {
    await owner();
    const first = recoveryCode;
    const reset = (code: string, newPassword: string) =>
      svc.recoverOwner({
        action: 'reset-password',
        recoveryCode: code,
        newPassword,
        recoveryPassphrase: kit.passphrase,
      });
    const { recoveryCode: second } = await reset(first, 'after first use 1');
    expect(second).not.toBe(first);
    expect(kit.codes).toEqual([first, second]);
    await expect(reset(first, 'reuse attempt 22')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    await expect(signIn('mona', 'after first use 1')).resolves.toMatchObject({ roles: ['owner'] });
    const { recoveryCode: third } = await reset(second, 'after second use 2');
    expect(third).not.toBe(second);
    expect(repo.state.ownerRecovery.get(STORE)?.version).toBe(3);
  });

  it('a wrong recovery passphrase writes nothing and keeps the code usable', async () => {
    await owner();
    const before = repo.state.ownerRecovery.get(STORE)?.codeHash;
    await expect(
      svc.recoverOwner({
        action: 'reset-password',
        recoveryCode,
        newPassword: 'never applied 1',
        recoveryPassphrase: 'not the passphrase at all',
      }),
    ).rejects.toMatchObject({ code: 'RECOVERY_PASSPHRASE_WRONG' });
    expect(repo.state.ownerRecovery.get(STORE)?.codeHash).toBe(before);
    expect(kit.codes).toEqual([recoveryCode]);
    expect(repo.state.audit.at(-1)).toMatchObject({
      action: 'owner.recovery.failed',
      payload: { reason: 'wrong-passphrase' },
    });
    await expect(signIn('mona')).resolves.toMatchObject({ roles: ['owner'] });
  });

  it('wrong passwords on transfer count toward the sign-in lockout', async () => {
    const o = await owner();
    await userWith(o, 'hany', ['manager']);
    for (let i = 0; i < 5; i++) {
      await expect(svc.transferOwnership(o, idOf('hany'), 'wrong password')).rejects.toMatchObject({
        code: 'AUTH_INVALID_CREDENTIALS',
      });
    }
    expect(repo.state.audit.some((e) => e.action === 'auth.lockout')).toBe(true);
    await expect(svc.login('mona', PASSWORD, 'T1')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    await expect(svc.transferOwnership(o, idOf('hany'), PASSWORD)).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  });

  it("the new owner can change the old owner's role after a transfer", async () => {
    const o = await owner();
    await userWith(o, 'hany', ['manager']);
    await svc.transferOwnership(o, idOf('hany'), PASSWORD);
    const h = await signIn('hany');
    const view = await svc.updateUser(h, o.userId, { roles: ['cashier'] });
    expect(view.roles).toEqual(['cashier']);
  });
});

// ADR-027: the pure-JS hasher must stay standard Argon2id, so hashes made with OpenSSL verify
// and vice versa (system Node has OpenSSL Argon2; the installed app does not).
describe('argon2Hasher interoperates with OpenSSL Argon2id', () => {
  const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');
  const { memory: m, passes: t, parallelism: p } = ARGON2_PARAMS;

  it('verifies a hash made by OpenSSL, and rejects a wrong secret', async () => {
    const salt = randomBytes(16);
    const tag = argon2Sync('argon2id', { message: 'كلمة مرور 123', nonce: salt, ...ARGON2_PARAMS });
    const phc = `$argon2id$v=19$m=${String(m)},t=${String(t)},p=${String(p)}$${b64(salt)}$${b64(tag)}`;
    expect(await argon2Hasher.verify('كلمة مرور 123', phc)).toBe(true);
    expect(await argon2Hasher.verify('كلمة مرور 124', phc)).toBe(false);
  });

  it('makes hashes that OpenSSL reproduces', async () => {
    const phc = await argon2Hasher.hash('correct horse battery');
    const [, , , , salt, hash] = phc.split('$');
    const tag = argon2Sync('argon2id', {
      message: 'correct horse battery',
      nonce: Buffer.from(salt ?? '', 'base64'),
      ...ARGON2_PARAMS,
    });
    expect(b64(tag)).toBe(hash);
  });
});

describe('Phase 2.1: custom roles, hidden Admin, Manager limits, own password', () => {
  const role = (name: string, permissions: Permission[]) => ({ name, label: name, permissions });

  it('the Admin creates a custom role; a user with it gets exactly those rights', async () => {
    const o = await owner();
    const v = await svc.createRole(o, role('waiter', ['sale.sell', 'catalog.view']));
    expect(v).toMatchObject({ name: 'waiter', system: false, archived: false });
    await userWith(o, 'wael', ['waiter']);
    const w = await signIn('wael');
    expect([...w.permissions].sort()).toEqual(['catalog.view', 'sale.sell']);
    expect(repo.state.audit.some((e) => e.action === 'role.create')).toBe(true);
  });

  it('a Manager creates only roles below Manager and never grants Manager or Admin rights', async () => {
    const o = await owner();
    await userWith(o, 'hany', ['manager']);
    const m = await signIn('hany');
    await svc.createRole(m, role('helper', ['stock.view']));
    for (const p of ['users.manage', 'roles.manage', 'data.transfer', 'admin.settings'] as const) {
      await expect(svc.createRole(m, role(`bad-${p.replace('.', '')}`, [p]))).rejects.toMatchObject(
        { code: 'AUTH_FORBIDDEN' },
      );
    }
    await expect(
      svc.createUser(m, {
        username: 'kim',
        displayName: 'Kim',
        password: PASSWORD,
        roles: ['manager'],
      }),
    ).rejects.toMatchObject({ code: 'AUTH_FORBIDDEN' });
    await expect(
      svc.createUser(m, {
        username: 'sami',
        displayName: 'Sami',
        password: PASSWORD,
        roles: ['seller'],
      }),
    ).resolves.toMatchObject({ roles: ['seller'] });
  });

  it('a Manager never sees the Admin in the user list or the role list', async () => {
    const o = await owner();
    await userWith(o, 'hany', ['manager']);
    const m = await signIn('hany');
    expect((await svc.listUsers(m)).map((u) => u.username)).toEqual(['hany']);
    expect((await svc.listRoles(m)).map((r) => r.name)).not.toContain('owner');
    expect((await svc.listUsers(o)).map((u) => u.username).sort()).toEqual(['hany', 'mona']);
  });

  it('built-in roles cannot be changed; a role in use cannot be archived', async () => {
    const o = await owner();
    await expect(svc.updateRole(o, role('manager', ['sale.sell']))).rejects.toMatchObject({
      code: 'ROLE_SYSTEM',
    });
    await expect(svc.createRole(o, role('seller', []))).rejects.toMatchObject({
      code: 'ROLE_SYSTEM',
    });
    await svc.createRole(o, role('waiter', ['sale.sell']));
    await userWith(o, 'wael', ['waiter']);
    await expect(svc.archiveRole(o, 'waiter')).rejects.toMatchObject({ code: 'ROLE_IN_USE' });
    await svc.updateUser(o, idOf('wael'), { active: false });
    await expect(svc.archiveRole(o, 'waiter')).resolves.toMatchObject({ archived: true });
    await expect(userWith(o, 'nour', ['waiter'])).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('a Seller changes their own password; a wrong current password counts toward lockout', async () => {
    const o = await owner();
    await userWith(o, 'sami', ['seller']);
    const s = await signIn('sami');
    await expect(
      svc.changeOwnPassword(s, 'not my password', 'new seller pass 1'),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(repo.state.users.get(idOf('sami'))?.failedAttempts).toBe(1);
    await svc.changeOwnPassword(s, PASSWORD, 'new seller pass 1');
    expect(repo.state.sessions.get(s.sessionId)?.revokedAt).not.toBeNull();
    await expect(signIn('sami', 'new seller pass 1')).resolves.toMatchObject({ roles: ['seller'] });
    expect(repo.state.audit.some((e) => e.action === 'user.password.self')).toBe(true);
  });
});
