import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../application/errors.ts';

// ADR-019: MongoDB Community is a customer-installed prerequisite. We detect it; we never
// download, bundle or install it.
export const MONGODB_OFFICIAL_DOWNLOAD_URL = 'https://www.mongodb.com/try/download/community';
export const MIN_MONGODB_MAJOR = 7;

export interface MongodInstall {
  path: string;
  version: string;
}

export interface PrerequisiteProbe {
  env: Record<string, string | undefined>;
  exists: (path: string) => boolean;
  listDir: (path: string) => string[];
  /** Runs `<mongod> --version` and returns stdout. */
  readVersion: (mongodPath: string) => string;
}

export const realProbe: PrerequisiteProbe = {
  env: process.env,
  exists: existsSync,
  listDir: (p) => (existsSync(p) ? readdirSync(p) : []),
  // R-033: the first start of a freshly installed mongod.exe (160 MB, scanned by the antivirus)
  // can take well over 15 s on a cold machine. 60 s, and findMongod tries twice.
  readVersion: (p) =>
    execFileSync(p, ['--version'], { encoding: 'utf8', timeout: 60_000, windowsHide: true }),
};

function missing(reason: string): AppError {
  return new AppError(
    ERROR_CODES.MONGO_PREREQUISITE_MISSING,
    `${reason} Cafe ERP needs MongoDB Community Server ${String(MIN_MONGODB_MAJOR)}.0 or later, ` +
      `installed from MongoDB's official download page: ${MONGODB_OFFICIAL_DOWNLOAD_URL} . ` +
      'Install it, then run setup again. Cafe ERP does not download or install MongoDB for you.',
  );
}

function parseVersion(text: string): { version: string; major: number } | null {
  const m = /db version v(\d+)\.(\d+)\.(\d+)/.exec(text);
  return m?.[1] === undefined
    ? null
    : { version: m[0].slice('db version v'.length), major: Number(m[1]) };
}

/** Candidate paths, best first: explicit override, then official installs by descending version. */
function candidates(probe: PrerequisiteProbe): string[] {
  const override = probe.env['CAFE_ERP_MONGOD_PATH'];
  if (override !== undefined && override !== '') return [override];
  const serverDir = join(probe.env['ProgramFiles'] ?? 'C:\\Program Files', 'MongoDB', 'Server');
  return probe
    .listDir(serverDir)
    .filter((v) => /^\d+\.\d+$/.test(v))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((v) => join(serverDir, v, 'bin', 'mongod.exe'));
}

/** Finds an installed official mongod of a supported version, or throws MONGO_PREREQUISITE_MISSING. */
export function findMongod(probe: PrerequisiteProbe = realProbe): MongodInstall {
  const paths = candidates(probe).filter((p) => probe.exists(p));
  if (paths.length === 0) throw missing('MongoDB Server was not found on this computer.');
  let oldest: string | null = null;
  for (const path of paths) {
    let parsed: ReturnType<typeof parseVersion> = null;
    // Two attempts: a slow first start (antivirus scan, cold disk) is not a missing MongoDB.
    for (let attempt = 0; attempt < 2 && parsed === null; attempt++) {
      try {
        parsed = parseVersion(probe.readVersion(path));
      } catch {
        // timed out or failed: retry once, then try the next candidate
      }
    }
    if (parsed === null) continue;
    if (parsed.major >= MIN_MONGODB_MAJOR) return { path, version: parsed.version };
    oldest = parsed.version;
  }
  throw missing(
    oldest === null
      ? 'MongoDB Server was found but its version could not be read.'
      : `MongoDB Server ${oldest} is installed but is too old.`,
  );
}
