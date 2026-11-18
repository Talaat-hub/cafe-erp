import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Document, MongoClient } from 'mongodb';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { STORE_NODE_DEFAULT_PORT, StoreNodeClientConfig } from '@cafe-erp/contracts/store-node';
import { AppError } from '../application/errors.ts';
import {
  Credentials,
  ProvisionConfig,
  StoreNodeConfig,
  dataPaths,
  prepareDataRoot,
  tryReadConfig,
  writeConfig,
  type DataPaths,
} from './config.ts';
import { KEY_BYTES } from './backup/archive.ts';
import { assertPassphraseStrength, createRecoveryKit } from './backup/recovery-kit.ts';
import { createMongoClient, isAuthError } from './mongo.ts';
import type { MongodInstall } from './mongo-prerequisite.ts';
import { stopStoreNodeProcess } from './pid-file.ts';
import {
  assertAdminOwned,
  grantUsersRead,
  installMongodService,
  installStoreNodeTask,
  removeMongodService,
  endStoreNodeTask,
  removeStoreNodeTask,
} from './windows-services.ts';

// 03-ARCHITECTURE §11 (CR-001): not 27017, which the official installer's Windows service uses.
export const DEFAULT_MONGO_PORT = 27018;
export const DEFAULT_DB_NAME = 'cafe_erp';
export const APP_ROLE = 'cafeApp';
export const USERS = {
  admin: 'cafe_admin',
  app: 'cafe_app',
  migrator: 'cafe_migrator',
  backup: 'cafe_backup',
} as const;

/**
 * Least privilege for the application user (11-SECURITY §5). `audit_log` is insert-only and
 * `schema_migrations` is read-only: no update or delete. Extend this list when a migration adds a
 * collection; provisioning re-applies it on every run.
 */
export function appRolePrivileges(dbName: string): Document[] {
  const on = (collection: string, actions: string[]) => ({
    resource: { db: dbName, collection },
    actions,
  });
  return [
    on('schema_migrations', ['find']),
    on('settings', ['find', 'insert', 'update']),
    on('sequences', ['find', 'insert', 'update']),
    on('audit_log', ['find', 'insert']),
    // Slice 1.4. No `remove` anywhere: users are deactivated, sessions revoked, never deleted.
    on('users', ['find', 'insert', 'update']),
    on('roles', ['find', 'insert', 'update']),
    on('auth_sessions', ['find', 'insert', 'update']),
    on('owner_recovery', ['find', 'insert', 'update']), // CR-004
    // Slice 2.2: "delete" marks an unused record deleted (kept for history); still no remove.
    on('categories', ['find', 'insert', 'update']),
    on('units', ['find', 'insert', 'update']),
    on('products', ['find', 'insert', 'update']),
    on('stock_movements', ['find', 'insert']), // Slice 2.3: append-only
    on('sales', ['find', 'insert']), // Slice 2.4: append-only
    on('sale_returns', ['find', 'insert']),
    on('customers', ['find', 'insert', 'update']), // Slice 2.5
    on('customer_interactions', ['find', 'insert']),
    on('customer_tasks', ['find', 'insert', 'update']),
    on('attendance_links', ['find', 'insert', 'update']), // Slice 2.7
    on('attendance_punches', ['find', 'insert']),
  ];
}

export interface ProvisionOptions {
  root: string;
  mongod: MongodInstall;
  mongoPort?: number;
  storeNodePort?: number;
  dbName?: string;
  /**
   * `process` (default): development and CI; mongod runs as a detached process and the data root
   * is granted to the current user. `service`: the installer (elevated); mongod runs as a Windows
   * service, the Store Node as a SYSTEM task, and the data root belongs to SYSTEM and
   * Administrators only, with read access on `client.json` for desktop users (R-030 closed).
   */
  mode?: 'process' | 'service';
  /** Service mode: the Store Node launcher the task runs (`resources/store-node/store-node.cmd`). */
  storeNodeCommand?: string;
  /**
   * Asked only on first install, when the backup key and its recovery kit are created. The
   * passphrase encrypts the kit and is never written anywhere (CR-004).
   */
  recoveryPassphrase?: () => Promise<string>;
}

export interface ProvisionResult {
  root: string;
  mongoPort: number;
  storeNodePort: number;
  dbName: string;
  startedMongod: boolean;
  /** Path of a recovery kit written by this run (first install only), else null. */
  recoveryKit: string | null;
}

const fail = (message: string) => new AppError(ERROR_CODES.MONGO_PROVISIONING_FAILED, message);
const newSecret = (bytes = 32) => randomBytes(bytes).toString('base64url');

async function hello(port: number): Promise<Document | null> {
  const c = createMongoClient({ port, direct: true, serverSelectionTimeoutMS: 1500 });
  try {
    return await c.db('admin').command({ hello: 1 });
  } catch {
    return null;
  } finally {
    await c.close();
  }
}

/**
 * Starts the official mongod as a detached process with Cafe ERP's own data directory.
 * shortcut: a plain process for development and CI; Slice 1.3 registers it as a Windows service.
 */
export function mongodArgs(paths: DataPaths, port: number): string[] {
  return [
    '--dbpath',
    paths.db,
    '--logpath',
    paths.mongodLog,
    '--logappend',
    '--bind_ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--replSet',
    'rs0',
    '--keyFile',
    paths.keyFile,
    '--auth',
  ];
}

async function ensureMongodRunning(
  paths: DataPaths,
  mongod: MongodInstall,
  port: number,
  mode: 'process' | 'service',
): Promise<{ started: boolean; hello: Document }> {
  const existing = await hello(port);
  if (existing !== null) return { started: false, hello: existing };
  const proc = { exited: false }; // an object, so the closure's write is visible to the loop
  if (mode === 'service') {
    installMongodService(mongod.path, mongodArgs(paths, port));
  } else {
    const child = spawn(mongod.path, mongodArgs(paths, port), {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.once('exit', () => (proc.exited = true));
    child.once('error', () => (proc.exited = true));
    child.unref();
  }
  for (let i = 0; i < 60 && !proc.exited; i++) {
    const h = await hello(port);
    if (h !== null) return { started: true, hello: h };
    await sleep(500);
  }
  throw fail(`MongoDB did not start on port ${String(port)}. See ${paths.mongodLog}.`);
}

async function waitForPrimary(port: number): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if ((await hello(port))?.['isWritablePrimary'] === true) return;
    await sleep(500);
  }
  throw fail('Replica set rs0 did not elect a primary in time.');
}

async function connect(port: number, credentials?: Credentials): Promise<MongoClient> {
  const c = createMongoClient({ port, direct: true, ...(credentials ? { credentials } : {}) });
  await c.connect();
  return c;
}

/**
 * Returns an admin connection. The administrator is created through the localhost exception only
 * on a mongod this run started itself; a server we did not start must accept our saved
 * credentials first, so no password is ever sent to an unknown listener.
 */
async function adminClient(
  paths: DataPaths,
  port: number,
  mayBootstrap: boolean,
): Promise<MongoClient> {
  const saved = tryReadConfig(paths.provision, ProvisionConfig);
  if (saved !== null) {
    try {
      return await connect(port, saved.admin);
    } catch (e) {
      if (!isAuthError(e)) throw e;
      // Saved but never created (a previous run stopped): fall through to the localhost exception.
    }
  }
  if (!mayBootstrap) {
    throw new AppError(
      ERROR_CODES.CONFIG_INVALID,
      `MongoDB on port ${String(port)} was not started by this provisioning run and does not accept ` +
        `the administrator in ${paths.provision}. Stop that server and run provisioning again.`,
    );
  }
  const admin: Credentials = { username: USERS.admin, password: newSecret() };
  writeConfig(paths.provision, { admin }); // persist before creating, so a crash never loses it
  const bootstrap = await connect(port);
  try {
    await bootstrap
      .db('admin')
      .command({ createUser: admin.username, pwd: admin.password, roles: ['root'] });
  } catch (e) {
    if (isAuthError(e)) {
      throw new AppError(
        ERROR_CODES.CONFIG_INVALID,
        `MongoDB on port ${String(port)} already has users, but ${paths.provision} does not hold valid administrator credentials.`,
      );
    }
    throw e;
  } finally {
    await bootstrap.close();
  }
  return connect(port, admin);
}

/** Creates the user, or updates its roles; the password is re-sent only when it is new. */
async function upsertUser(
  client: MongoClient,
  user: Credentials,
  roles: Document[],
  passwordIsNew: boolean,
): Promise<void> {
  const admin = client.db('admin');
  const info = await admin.command({ usersInfo: user.username });
  const exists = Array.isArray(info['users']) && info['users'].length > 0;
  await admin.command(
    exists
      ? { updateUser: user.username, roles, ...(passwordIsNew ? { pwd: user.password } : {}) }
      : { createUser: user.username, pwd: user.password, roles },
  );
}

/** Fail closed if the replica set or user list is not exactly what provisioning creates. */
async function verifyTopology(client: MongoClient, port: number): Promise<void> {
  const admin = client.db('admin');
  const { config } = (await admin.command({ replSetGetConfig: 1 })) as {
    config: { members: { host: string }[] };
  };
  const hosts = config.members.map((m) => m.host);
  if (hosts.length !== 1 || hosts[0] !== `127.0.0.1:${String(port)}`) {
    throw fail(`Replica set rs0 has unexpected members: ${hosts.join(', ')}.`);
  }
  const { users } = (await admin.command({ usersInfo: { forAllDBs: true } })) as {
    users: { user: string }[];
  };
  const ours = new Set<string>(Object.values(USERS));
  const foreign = users.map((u) => u.user).filter((u) => !ours.has(u));
  if (foreign.length > 0) throw fail(`MongoDB has unexpected users: ${foreign.join(', ')}.`);
}

async function upsertAppRole(client: MongoClient, dbName: string): Promise<void> {
  const db = client.db(dbName);
  const info = await db.command({ rolesInfo: APP_ROLE });
  const exists = Array.isArray(info['roles']) && info['roles'].length > 0;
  await db.command({
    [exists ? 'updateRole' : 'createRole']: APP_ROLE,
    privileges: appRolePrivileges(dbName),
    roles: [],
  });
}

/**
 * Idempotent provisioning on an already-installed official MongoDB (ADR-019): data root with a
 * restricted ACL, keyfile, mongod on loopback, replica set rs0, administrator, least-privilege
 * application user, migration user, per-install service token. Safe to re-run; it never
 * duplicates users or rotates existing secrets.
 */
export async function provision(o: ProvisionOptions): Promise<ProvisionResult> {
  const paths = dataPaths(o.root);
  const mongoPort = o.mongoPort ?? DEFAULT_MONGO_PORT;
  const storeNodePort = o.storeNodePort ?? STORE_NODE_DEFAULT_PORT;
  const dbName = o.dbName ?? DEFAULT_DB_NAME;
  const mode = o.mode ?? 'process';
  if (mode === 'service' && o.storeNodeCommand === undefined) {
    throw fail('Service mode needs the Store Node launcher path.');
  }

  // Before anything is written, so a missing or weak passphrase leaves no half-made data root.
  const passphrase = existsSync(paths.backupKey) ? null : await firstInstallPassphrase(o);

  if (existsSync(paths.root) && !existsSync(paths.provision)) {
    // Someone else may own a folder they created in advance and could read our secrets later.
    throw fail(
      `${paths.root} already exists but was not created by Cafe ERP provisioning ` +
        `(${paths.provision} is missing). If this is a fresh install, delete that folder and run ` +
        'provisioning again; otherwise contact support.',
    );
  }
  if (mode === 'service' && existsSync(paths.root)) {
    assertAdminOwned([paths.root, paths.config, ...listFiles(paths.config)]);
  }
  prepareDataRoot(paths, process.platform, mode === 'process');
  if (!existsSync(paths.keyFile)) {
    writeFileSync(paths.keyFile, randomBytes(600).toString('base64'), { mode: 0o600 });
  }
  const recoveryKit = passphrase === null ? null : createBackupKey(paths, passphrase);

  const { started, hello: h } = await ensureMongodRunning(paths, o.mongod, mongoPort, mode);
  if (h['setName'] === undefined) {
    if (h['isreplicaset'] !== true) {
      throw fail(
        `Port ${String(mongoPort)} is used by a MongoDB server that was not started for Cafe ERP ` +
          '(no replica set). Stop that server, or run provisioning with --mongo-port <free port>.',
      );
    }
    if (!started) {
      throw fail(
        `MongoDB on port ${String(mongoPort)} was not started by this provisioning run. ` +
          'Stop it and run provisioning again.',
      );
    }
    const bootstrap = await connect(mongoPort);
    try {
      await bootstrap.db('admin').command({
        replSetInitiate: {
          _id: 'rs0',
          members: [{ _id: 0, host: `127.0.0.1:${String(mongoPort)}` }],
        },
      });
    } finally {
      await bootstrap.close();
    }
  } else if (h['setName'] !== 'rs0') {
    throw fail(`Port ${String(mongoPort)} serves replica set "${String(h['setName'])}", not rs0.`);
  }
  await waitForPrimary(mongoPort);

  const app = previousCredentials(paths, 'app') ?? { username: USERS.app, password: newSecret() };
  const migrator = previousCredentials(paths, 'migrator') ?? {
    username: USERS.migrator,
    password: newSecret(),
  };
  const backup = previousCredentials(paths, 'backup') ?? {
    username: USERS.backup,
    password: newSecret(),
  };
  const isNew = (c: Credentials, role: 'app' | 'migrator' | 'backup') =>
    previousCredentials(paths, role)?.password !== c.password;

  const admin = await adminClient(paths, mongoPort, started);
  try {
    await verifyTopology(admin, mongoPort);
    await upsertAppRole(admin, dbName);
    await upsertUser(admin, app, [{ role: APP_ROLE, db: dbName }], isNew(app, 'app'));
    await upsertUser(
      admin,
      migrator,
      [
        { role: 'dbAdmin', db: dbName },
        { role: 'readWrite', db: dbName },
      ],
      isNew(migrator, 'migrator'),
    );
    await upsertUser(admin, backup, [{ role: 'read', db: dbName }], isNew(backup, 'backup'));
  } finally {
    await admin.close();
  }

  const client = tryReadConfig(paths.client, StoreNodeClientConfig);
  const token = client?.token ?? newSecret();
  const storeNode: StoreNodeConfig = {
    port: storeNodePort,
    tokenSha256: createHash('sha256').update(token).digest('hex'),
    storeId: previousString(paths, 'storeId', /^[A-Za-z0-9_-]{8,64}$/) ?? `store-${newSecret(12)}`,
    authSecret: previousString(paths, 'authSecret', /^[A-Za-z0-9_-]{43}$/) ?? newSecret(),
    mongo: { port: mongoPort, replicaSet: 'rs0', dbName, app, migrator, backup },
    backup: { directory: previousBackupDirectory(paths) ?? paths.backups },
  };
  writeConfig(paths.storeNode, storeNode);
  writeConfig(paths.client, { port: storeNodePort, token } satisfies StoreNodeClientConfig);

  if (mode === 'service') {
    prepareDataRoot(paths, process.platform, false); // files written above become admin-owned too
    grantUsersRead(paths.client);
    installStoreNodeTask(o.storeNodeCommand ?? '', paths.config);
  }
  return { root: o.root, mongoPort, storeNodePort, dbName, startedMongod: started, recoveryKit };
}

function listFiles(dir: string): string[] {
  try {
    return readdirSync(dir).map((f) => join(dir, f));
  } catch {
    return [];
  }
}

/** Credentials from an earlier store-node.json, even one written by an older version. */
function previousCredentials(
  paths: DataPaths,
  role: 'app' | 'migrator' | 'backup',
): Credentials | null {
  try {
    const raw = JSON.parse(readFileSync(paths.storeNode, 'utf8')) as {
      mongo?: Record<string, unknown>;
    };
    const parsed = Credentials.safeParse(raw.mongo?.[role]);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** A top-level value from an earlier store-node.json (kept across re-installs). */
function previousString(paths: DataPaths, key: string, pattern: RegExp): string | null {
  try {
    const raw = JSON.parse(readFileSync(paths.storeNode, 'utf8')) as Record<string, unknown>;
    const v = raw[key];
    return typeof v === 'string' && pattern.test(v) ? v : null;
  } catch {
    return null;
  }
}

function previousBackupDirectory(paths: DataPaths): string | null {
  return tryReadConfig(paths.storeNode, StoreNodeConfig)?.backup.directory ?? null;
}

async function firstInstallPassphrase(o: ProvisionOptions): Promise<string> {
  if (o.recoveryPassphrase === undefined) {
    throw new AppError(
      ERROR_CODES.RECOVERY_PASSPHRASE_REQUIRED,
      'First install needs a recovery passphrase to encrypt the recovery kit.',
    );
  }
  const passphrase = await o.recoveryPassphrase();
  assertPassphraseStrength(passphrase);
  return passphrase;
}

/**
 * The backup key is generated once, at first install (11-SECURITY §11.2), and never stored in the
 * database. Its recovery kit holds the key only encrypted under the recovery passphrase; the kit
 * is written first, so a key never exists without its kit. Returns the kit path.
 */
function createBackupKey(paths: DataPaths, passphrase: string): string {
  const key = randomBytes(KEY_BYTES);
  writeConfig(paths.recoveryKit, createRecoveryKit(key, passphrase));
  writeFileSync(paths.backupKey, key.toString('base64'), { mode: 0o600 });
  return paths.recoveryKit;
}

/**
 * Removes what the installer registered (uninstaller). Data stays unless `purge` is set: data
 * removal is always an explicit choice (06-DELIVERY-PLAN §4.3).
 */
/** Upgrade/re-install: stop the Store Node only; setup re-registers its task and keeps MongoDB. */
export function stopForUpgrade(root: string): void {
  endStoreNodeTask();
  stopStoreNodeProcess(root);
}

export function unprovision(o: { root: string; purge: boolean }): void {
  removeStoreNodeTask();
  stopStoreNodeProcess(o.root);
  removeMongodService();
  if (o.purge) rmSync(o.root, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
}

/**
 * Clean shutdown of a provisioned mongod (tests and support). Returns once mongod has released its
 * data files: a clean shutdown empties `mongod.lock`, so a restart cannot race the old process.
 */
export async function stopMongod(root: string, port: number): Promise<void> {
  const paths = dataPaths(root);
  const saved = tryReadConfig(paths.provision, ProvisionConfig);
  if (saved === null) throw fail('No administrator credentials to stop MongoDB.');
  const c = await connect(port, saved.admin);
  try {
    await c.db('admin').command({ shutdown: 1 });
  } catch {
    // The server closes the connection while shutting down; that is success.
  } finally {
    await c.close();
  }
  const lock = join(paths.db, 'mongod.lock');
  for (let i = 0; i < 120; i++) {
    if (!existsSync(lock) || statSync(lock).size === 0) return;
    await sleep(250);
  }
  throw fail('MongoDB did not shut down within 30 seconds.');
}
