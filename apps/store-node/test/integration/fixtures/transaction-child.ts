// Child process for the GLB-003 kill test. Writes two documents in one transaction; in "kill" mode
// it prints "killme" after both inserts and waits forever, so the parent kills it before commit.
import { setTimeout as sleep } from 'node:timers/promises';
import { createMongoClient } from '../../../src/infrastructure/mongo.ts';

const env = (k: string): string => {
  const v = process.env[k];
  if (v === undefined) throw new Error(`missing ${k}`);
  return v;
};

const client = createMongoClient({
  port: Number(env('TX_PORT')),
  credentials: { username: env('TX_USER'), password: env('TX_PASS') },
});
const db = client.db(env('TX_DB'));
const session = client.startSession();
session.startTransaction();
await db
  .collection('sequences')
  .insertOne({ _id: 'smoke:T1:2026' as never, storeId: 's1', value: 1 }, { session });
await db.collection('audit_log').insertOne(
  {
    _id: 'smoke-audit' as never,
    storeId: 's1',
    at: '2026-11-09T12:00:00.000Z',
    actorId: 'system',
    action: 'smoke',
    entityType: 'sequence',
    entityId: 'smoke:T1:2026',
    seq: 1,
    prevHash: '0'.repeat(64),
    hash: '1'.repeat(64),
  },
  { session },
);
if (env('TX_MODE') === 'kill') {
  process.stdout.write('killme\n');
  await sleep(120_000);
}
await session.commitTransaction();
await session.endSession();
await client.close();
