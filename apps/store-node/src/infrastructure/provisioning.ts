import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Document, MongoClient } from 'mongodb';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { STORE_NODE_DEFAULT_PORT, StoreNodeClientConfig } from '@cafe-erp/contracts/store-node';
import { AppError } from '../application/errors.ts';
import {
  ProvisionConfig,
  StoreNodeConfig,
  dataPaths,
  prepareDataRoot,
  tryReadConfig,
  writeConfig,
  type Credentials,
  type DataPaths,
} from './config.ts';
import { createMongoClient, isAuthError } from './mongo.ts';
import type { MongodInstall } from './mongo-prerequisite.ts';

// 03-ARCHITECTURE §11 (CR-001): not 27017, which the official installer's Windows service uses.
export const DEFAULT_MONGO_PORT = 27018;
export const DEFAULT_DB_NAME = 'cafe_erp';
export const APP_ROLE = 'cafeApp';
export const USERS = { admin: 'cafe_admin', app: 'cafe_app', migrator: 'cafe_migrator' } as const;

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
  ];
}

export interface ProvisionOptions {
  root: string;
  mongod: MongodInstall;
  mongoPort?: number;
  storeNodePort?: number;
  dbName?: string;
}

export interface ProvisionResult {
  root: string;
  mongoPort: number;
  storeNodePort: number;
  dbName: string;
  startedMongod: boolean;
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
async function ensureMongodRunning(
  paths: DataPaths,
  mongod: MongodInstall,
  port: number,
): Promise<{ started: boolean; hello: Document }> {
  const existing = await hello(port);
  if (existing !== null) return { started: false, hello: existing };
  const child = spawn(
    mongod.path,
    [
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
    ],
    { detached: true, stdio: 'ignore', windowsHide: true },
  );
  const proc = { exited: false }; // an object, so the closure's write is visible to the loop
  child.once('exit', () => (proc.exited = true));
  child.once('error', () => (proc.exited = true));
  child.unref();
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

  if (existsSync(paths.root) && !existsSync(paths.provision)) {
    // Someone else may own a folder they created in advance and could read our secrets later.
    throw fail(
      `${paths.root} already exists but was not created by Cafe ERP provisioning ` +
        `(${paths.provision} is missing). If this is a fresh install, delete that folder and run ` +
        'provisioning again; otherwise contact support.',
    );
  }
  prepareDataRoot(paths);
  if (!existsSync(paths.keyFile)) {
    writeFileSync(paths.keyFile, randomBytes(600).toString('base64'), { mode: 0o600 });
  }

  const { started, hello: h } = await ensureMongodRunning(paths, o.mongod, mongoPort);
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

  const previous = tryReadConfig(paths.storeNode, StoreNodeConfig);
  const app: Credentials = previous?.mongo.app ?? { username: USERS.app, password: newSecret() };
  const migrator: Credentials = previous?.mongo.migrator ?? {
    username: USERS.migrator,
    password: newSecret(),
  };

  const admin = await adminClient(paths, mongoPort, started);
  try {
    await verifyTopology(admin, mongoPort);
    await upsertAppRole(admin, dbName);
    await upsertUser(admin, app, [{ role: APP_ROLE, db: dbName }], previous === null);
    await upsertUser(
      admin,
      migrator,
      [
        { role: 'dbAdmin', db: dbName },
        { role: 'readWrite', db: dbName },
      ],
      previous === null,
    );
  } finally {
    await admin.close();
  }

  const client = tryReadConfig(paths.client, StoreNodeClientConfig);
  const token = client?.token ?? newSecret();
  const storeNode: StoreNodeConfig = {
    port: storeNodePort,
    tokenSha256: createHash('sha256').update(token).digest('hex'),
    mongo: { port: mongoPort, replicaSet: 'rs0', dbName, app, migrator },
  };
  writeConfig(paths.storeNode, storeNode);
  writeConfig(paths.client, { port: storeNodePort, token } satisfies StoreNodeClientConfig);

  return { root: o.root, mongoPort, storeNodePort, dbName, startedMongod: started };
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
