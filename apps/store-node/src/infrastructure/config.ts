import { execFileSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../application/errors.ts';
import { resetOwnershipAndAcl } from './windows-services.ts';

/** `CAFE_ERP_DATA_DIR` overrides the install default `%ProgramData%\CafeERP` (03-ARCHITECTURE §11). */
export function resolveDataRoot(env: Record<string, string | undefined> = process.env): string {
  const override = env['CAFE_ERP_DATA_DIR'];
  if (override !== undefined && override !== '') return override;
  return join(env['ProgramData'] ?? 'C:\\ProgramData', 'CafeERP');
}

export function dataPaths(root: string) {
  const config = join(root, 'config');
  return {
    root,
    db: join(root, 'db'),
    logs: join(root, 'logs'),
    mongodLog: join(root, 'logs', 'mongod.log'),
    backups: join(root, 'backups'),
    config,
    keyFile: join(config, 'mongo.key'),
    backupKey: join(config, 'backup.key'),
    recoveryKit: join(config, 'RECOVERY-KIT-store-this-off-the-machine.json'),
    storeNode: join(config, 'store-node.json'),
    client: join(config, 'client.json'),
    provision: join(config, 'provision.json'),
  };
}
export type DataPaths = ReturnType<typeof dataPaths>;

const Port = z.int().min(1024).max(65535);
export const Credentials = z.strictObject({
  username: z.string().regex(/^[a-z_]{3,32}$/),
  password: z.string().min(32),
});
export type Credentials = z.infer<typeof Credentials>;

/** `store-node.json`: read by the Store Node only. Holds database credentials. */
export const StoreNodeConfig = z.strictObject({
  port: Port,
  tokenSha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** The configured store (04-DATA-MODEL §1.8: every record carries it). Fixed at install. */
  storeId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  /** HMAC key for user access tokens (32 random bytes, base64url). Never leaves this file. */
  authSecret: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  mongo: z.strictObject({
    port: Port,
    replicaSet: z.literal('rs0'),
    dbName: z.string().regex(/^[A-Za-z0-9_]{1,38}$/),
    app: Credentials,
    migrator: Credentials,
    /** Read-only user for backups (11-SECURITY §5). */
    backup: Credentials,
  }),
  /** Backup destination: local folder, network path or removable drive (11-SECURITY §11.1). */
  backup: z.strictObject({ directory: z.string().min(1) }),
});
export type StoreNodeConfig = z.infer<typeof StoreNodeConfig>;

/** `provision.json`: the database administrator, used by provisioning only. */
export const ProvisionConfig = z.strictObject({ admin: Credentials });
export type ProvisionConfig = z.infer<typeof ProvisionConfig>;

/**
 * Reads and validates a JSON config file (TB-5). Errors name the file and the failing fields,
 * never the file content.
 */
export function readConfig<T>(path: string, schema: z.ZodType<T>): T {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new AppError(
      ERROR_CODES.CONFIG_INVALID,
      `Configuration file is missing or unreadable: ${path}. Run provisioning (npm run provision).`,
    );
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      ERROR_CODES.CONFIG_INVALID,
      `Configuration file is invalid: ${path}.`,
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return parsed.data;
}

/** Like readConfig, but returns null when the file is absent or invalid (provisioning re-runs). */
export function tryReadConfig<T>(path: string, schema: z.ZodType<T>): T | null {
  try {
    return readConfig(path, schema);
  } catch {
    return null;
  }
}

/** Atomic write: temp file then rename, so a crash never leaves a half-written config. */
export function writeConfig(path: string, value: unknown): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, path);
}

/**
 * Creates the data directories and restricts the data root to SYSTEM and Administrators, plus the
 * current user in development mode (`grantCurrentUser`). Everything below inherits that ACL, so secrets are never readable by other
 * local users, even briefly.
 * shortcut: grants the provisioning user; Slice 1.3 re-grants to the Store Node service account.
 */
export function prepareDataRoot(
  paths: DataPaths,
  platform = process.platform,
  grantCurrentUser = true,
): void {
  if (!isAbsolute(paths.root)) {
    throw new AppError(
      ERROR_CODES.CONFIG_INVALID,
      `Data folder must be an absolute path: ${paths.root}`,
    );
  }
  for (const dir of [paths.root, paths.db, paths.logs, paths.config]) {
    mkdirSync(dir, { recursive: true });
    // A junction or symlink could redirect secrets elsewhere: refuse it.
    if (lstatSync(dir).isSymbolicLink()) {
      throw new AppError(ERROR_CODES.MONGO_PROVISIONING_FAILED, `Refusing a linked folder: ${dir}`);
    }
  }
  if (platform !== 'win32') {
    chmodSync(paths.root, 0o700);
    return;
  }
  if (!grantCurrentUser) resetOwnershipAndAcl(paths.root); // installed mode: admins own everything
  const grants = [
    '/grant:r',
    '*S-1-5-18:(OI)(CI)F', // SYSTEM
    '/grant:r',
    '*S-1-5-32-544:(OI)(CI)F', // Administrators
  ];
  if (grantCurrentUser) {
    const domain = process.env['USERDOMAIN'];
    const user = process.env['USERNAME'];
    if (user === undefined || user === '') {
      throw new AppError(
        ERROR_CODES.MONGO_PROVISIONING_FAILED,
        'Cannot determine the current user.',
      );
    }
    const account = domain !== undefined && domain !== '' ? `${domain}\\${user}` : user;
    grants.push('/grant:r', `${account}:(OI)(CI)F`);
  }
  // Fixed program and argument array: no shell, no interpolation into a command line.
  // Absolute path: a bare program name would search the current directory first.
  const icacls = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'icacls.exe');
  execFileSync(icacls, [paths.root, '/inheritance:r', ...grants, '/Q'], {
    windowsHide: true,
    stdio: 'pipe',
  });
}
