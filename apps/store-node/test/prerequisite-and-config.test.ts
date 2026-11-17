import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { EXIT_CONFIG, exitCodeFor } from '../src/cli.ts';
import { AppError } from '../src/application/errors.ts';
import {
  StoreNodeConfig,
  dataPaths,
  prepareDataRoot,
  readConfig,
  resolveDataRoot,
} from '../src/infrastructure/config.ts';
import {
  MONGODB_OFFICIAL_DOWNLOAD_URL,
  findMongod,
  type PrerequisiteProbe,
} from '../src/infrastructure/mongo-prerequisite.ts';
import { provision } from '../src/infrastructure/provisioning.ts';

function thrown(fn: () => unknown): AppError | undefined {
  try {
    fn();
  } catch (e) {
    return e as AppError;
  }
  return undefined;
}

const SERVER = join('C:\\Program Files', 'MongoDB', 'Server');
const bin = (v: string) => join(SERVER, v, 'bin', 'mongod.exe');

function probe(
  installed: Record<string, string>,
  env: Record<string, string> = {},
): PrerequisiteProbe {
  return {
    env: { ProgramFiles: 'C:\\Program Files', ...env },
    exists: (p) => p in installed,
    listDir: (p) =>
      p === SERVER ? Object.keys(installed).map((x) => x.split(/[\\/]/).at(-3) ?? '') : [],
    readVersion: (p) => `db version v${installed[p] ?? ''}\nBuild Info: {}`,
  };
}

describe('MongoDB prerequisite detection (ADR-019)', () => {
  it('fails with MONGO_PREREQUISITE_MISSING and official-installer guidance when absent', () => {
    let err: unknown;
    try {
      findMongod(probe({}));
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ code: 'MONGO_PREREQUISITE_MISSING' });
    expect((err as Error).message).toContain(MONGODB_OFFICIAL_DOWNLOAD_URL);
    expect((err as Error).message).toMatch(/does not download or install MongoDB/);
  });

  it('rejects a version older than 7.0 as missing', () => {
    const err = thrown(() => findMongod(probe({ [bin('6.0')]: '6.0.14' })));
    expect(err).toMatchObject({ code: 'MONGO_PREREQUISITE_MISSING' });
    expect(err?.message).toContain('too old');
  });

  it('picks the newest supported official install', () => {
    const found = findMongod(
      probe({ [bin('6.0')]: '6.0.14', [bin('7.0')]: '7.0.45', [bin('8.0')]: '8.0.4' }),
    );
    expect(found).toEqual({ path: bin('8.0'), version: '8.0.4' });
  });

  it('honours an explicit CAFE_ERP_MONGOD_PATH', () => {
    const custom = 'D:\\mongo\\bin\\mongod.exe';
    expect(findMongod(probe({ [custom]: '7.0.1' }, { CAFE_ERP_MONGOD_PATH: custom }))).toEqual({
      path: custom,
      version: '7.0.1',
    });
  });

  it('R-033: a version probe that times out once (slow first start) is retried', () => {
    let calls = 0;
    const slow = {
      ...probe({ [bin('7.0')]: '7.0.45' }),
      readVersion: () => {
        calls += 1;
        if (calls === 1) throw new Error('spawnSync mongod.exe ETIMEDOUT');
        return 'db version v7.0.45';
      },
    };
    expect(findMongod(slow)).toMatchObject({ version: '7.0.45' });
    expect(calls).toBe(2);
  });

  it('treats an unreadable binary as missing instead of crashing', () => {
    const p = probe({ [bin('7.0')]: '7.0.45' });
    p.readVersion = () => {
      throw new Error('spawn EPERM');
    };
    expect(() => findMongod(p)).toThrow(
      expect.objectContaining({ code: 'MONGO_PREREQUISITE_MISSING' }),
    );
  });
});

describe('configuration files (TB-5)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cafe-cfg-'));
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('resolves the data root from CAFE_ERP_DATA_DIR or ProgramData', () => {
    expect(resolveDataRoot({ CAFE_ERP_DATA_DIR: 'X:\\data' })).toBe('X:\\data');
    expect(resolveDataRoot({ ProgramData: 'C:\\ProgramData' })).toBe(
      join('C:\\ProgramData', 'CafeERP'),
    );
    expect(dataPaths('R').storeNode).toBe(join('R', 'config', 'store-node.json'));
  });

  it('a missing file is CONFIG_INVALID with a provisioning hint', () => {
    const err = thrown(() => readConfig(join(dir, 'nope.json'), StoreNodeConfig));
    expect(err).toMatchObject({ code: 'CONFIG_INVALID' });
    expect(err?.message).toContain('provision');
  });

  it('an invalid file is CONFIG_INVALID with field paths but never the file content', () => {
    const f = join(dir, 'bad.json');
    writeFileSync(
      f,
      JSON.stringify({ port: 4780, tokenSha256: 'zz', mongo: {}, extra: 'hunter2-secret' }),
    );
    let err: AppError | undefined;
    try {
      readConfig(f, StoreNodeConfig);
    } catch (e) {
      err = e as AppError;
    }
    expect(err?.code).toBe('CONFIG_INVALID');
    expect(JSON.stringify({ m: err?.message, d: err?.details })).not.toContain('hunter2-secret');
    expect(err?.details?.length).toBeGreaterThan(0);
  });
});

describe('CLI exit codes (no crash loop)', () => {
  it('a typed failure exits with EX_CONFIG and reports code and message only', () => {
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const code = exitCodeFor(new AppError('MONGO_PREREQUISITE_MISSING', 'MongoDB missing.'));
    const line = String(write.mock.calls[0]?.[0]);
    write.mockRestore();
    expect(code).toBe(EXIT_CONFIG);
    expect(JSON.parse(line)).toMatchObject({ level: 'fatal', code: 'MONGO_PREREQUISITE_MISSING' });
  });

  it('an unknown failure exits 1 without leaking its message', () => {
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const code = exitCodeFor(new Error('password=hunter2'));
    const line = String(write.mock.calls[0]?.[0]);
    write.mockRestore();
    expect(code).toBe(1);
    expect(line).not.toContain('hunter2');
  });
});

describe('CLIs with MongoDB missing (demo 6)', () => {
  const root = mkdtempSync(join(tmpdir(), 'cafe-nomongo-'));
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it.each(['provision.ts', 'store-node.ts'])(
    '%s exits once with EX_CONFIG and official guidance, creating nothing',
    (entry) => {
      const dataDir = join(root, entry);
      const r = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'src', entry)], {
        env: {
          ...process.env,
          CAFE_ERP_MONGOD_PATH: join(root, 'absent', 'mongod.exe'),
          CAFE_ERP_DATA_DIR: dataDir,
        },
        encoding: 'utf8',
        timeout: 30_000,
      });
      expect(r.status).toBe(EXIT_CONFIG);
      const report = JSON.parse(r.stderr.trim().split('\n').at(-1) ?? '{}') as Record<
        string,
        string
      >;
      expect(report).toMatchObject({ level: 'fatal', code: 'MONGO_PREREQUISITE_MISSING' });
      expect(report['message']).toContain(MONGODB_OFFICIAL_DOWNLOAD_URL);
      expect(existsSync(dataDir)).toBe(false);
    },
  );
});

describe('data root hardening (security review H1)', () => {
  const base = mkdtempSync(join(tmpdir(), 'cafe-root-'));
  afterAll(() => {
    rmSync(base, { recursive: true, force: true });
  });
  const fakeMongod = { path: join(base, 'mongod.exe'), version: '7.0.0' };
  const PASSPHRASE = 'unit-test recovery passphrase';

  it('refuses a data root that already exists without provision.json (pre-created by someone else)', async () => {
    const root = join(base, 'precreated');
    mkdirSync(root);
    await expect(
      provision({
        root,
        mongod: fakeMongod,
        recoveryPassphrase: () => Promise.resolve(PASSPHRASE),
      }),
    ).rejects.toMatchObject({ code: 'MONGO_PROVISIONING_FAILED' });
  });

  it('first install without a recovery passphrase fails before anything is written', async () => {
    const root = join(base, 'no-passphrase');
    await expect(provision({ root, mongod: fakeMongod })).rejects.toMatchObject({
      code: 'RECOVERY_PASSPHRASE_REQUIRED',
    });
    await expect(
      provision({ root, mongod: fakeMongod, recoveryPassphrase: () => Promise.resolve('short') }),
    ).rejects.toMatchObject({ code: 'RECOVERY_PASSPHRASE_TOO_SHORT' });
    expect(existsSync(root)).toBe(false);
  });

  it('refuses a junction inside the data root that could redirect secrets', () => {
    const root = join(base, 'junction');
    const elsewhere = join(base, 'elsewhere');
    mkdirSync(root);
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, join(root, 'config'), 'junction');
    expect(() => {
      prepareDataRoot(dataPaths(root));
    }).toThrow(expect.objectContaining({ code: 'MONGO_PROVISIONING_FAILED' }) as Error);
  });

  it('refuses a relative data root', () => {
    expect(() => {
      prepareDataRoot(dataPaths(join('relative', 'CafeERP')));
    }).toThrow(expect.objectContaining({ code: 'CONFIG_INVALID' }) as Error);
  });
});
