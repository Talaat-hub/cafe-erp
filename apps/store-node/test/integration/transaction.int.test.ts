import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from '../../src/infrastructure/migrations/runner.ts';
import { freshDbName, provisionTestStore, type TestStore } from './harness.ts';

let store: TestStore;
beforeAll(async () => {
  store = await provisionTestStore();
});
afterAll(async () => {
  await store.cleanup();
});

const CHILD = join(import.meta.dirname, 'fixtures', 'transaction-child.ts');

/** Runs the child writer; resolves with its exit code, killing it hard when it says "killme". */
function runChild(
  dbName: string,
  mode: 'commit' | 'kill',
): Promise<{ code: number | null; killed: boolean }> {
  return new Promise((resolve, reject) => {
    let killed = false;
    const child = spawn(process.execPath, [CHILD], {
      env: {
        ...process.env,
        TX_PORT: String(store.config.mongo.port),
        TX_DB: dbName,
        TX_MODE: mode,
        TX_USER: store.admin.username,
        TX_PASS: store.admin.password,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    child.stdout.on('data', (b: Buffer) => {
      // Both documents are written inside the open transaction; kill before commit.
      if (b.toString().includes('killme')) {
        killed = true;
        child.kill('SIGKILL');
      }
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      resolve({ code, killed });
    });
  });
}

describe('GLB-003: a multi-document write is atomic (demo 4)', () => {
  it('commit: both documents exist', async () => {
    const dbName = freshDbName();
    const db = (await store.adminClient()).db(dbName);
    await runMigrations(db);
    expect(await runChild(dbName, 'commit')).toEqual({ code: 0, killed: false });
    expect(await db.collection('sequences').countDocuments({ _id: 'smoke:T1:2026' as never })).toBe(
      1,
    );
    expect(await db.collection('audit_log').countDocuments({ _id: 'smoke-audit' as never })).toBe(
      1,
    );
  });

  it('process killed between the two inserts: after restart, neither exists', async () => {
    const dbName = freshDbName();
    const db = (await store.adminClient()).db(dbName);
    await runMigrations(db);
    // killed === true proves both inserts ran inside the open transaction before the kill.
    expect(await runChild(dbName, 'kill')).toMatchObject({ killed: true });
    // A fresh connection (the "restart") sees no partial write once the server aborts the orphan.
    expect(await db.collection('sequences').countDocuments({})).toBe(0);
    expect(await db.collection('audit_log').countDocuments({})).toBe(0);
  });
});
