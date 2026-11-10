// Restore-drill helper (OPS-004, 11-SECURITY §11.3), run by CI on two different machines:
//   node apps/store-node/test/drill/drill.ts seed   <digest.json>   machine A, before the backup
//   node apps/store-node/test/drill/drill.ts digest <digest.json>   machine B, after the restore
// `digest` exits 1 unless every collection's content hash equals machine A's.
// Synthetic data only (13-TEST-STRATEGY §3): no real customers, serials or MACs.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { BSON, Long, type Db } from 'mongodb';
import {
  ProvisionConfig,
  StoreNodeConfig,
  dataPaths,
  readConfig,
  resolveDataRoot,
} from '../../src/infrastructure/config.ts';
import { createMongoClient } from '../../src/infrastructure/mongo.ts';
import { runMigrations } from '../../src/infrastructure/migrations/runner.ts';

const [mode, digestFile] = process.argv.slice(2);
if ((mode !== 'seed' && mode !== 'digest') || digestFile === undefined) {
  process.stderr.write('usage: drill.ts seed|digest <digest.json>\n');
  process.exit(2);
}

const paths = dataPaths(resolveDataRoot());
const config = readConfig(paths.storeNode, StoreNodeConfig);
const { admin } = readConfig(paths.provision, ProvisionConfig);
const client = createMongoClient({ port: config.mongo.port, credentials: admin });

async function seed(db: Db): Promise<void> {
  await runMigrations(db);
  await db.collection('settings').insertOne({
    _id: 'settings-1' as never,
    storeId: 's1',
    createdAt: '2026-11-09T00:00:00.000Z',
    createdBy: 'system',
    version: 1,
    storeProfile: { name: 'قهوة الصباح', city: 'القاهرة' },
    currency: 'EGP',
    timezone: 'Africa/Cairo',
    businessDayBoundary: '04:00',
  });
  await db.collection('sequences').insertMany([
    { _id: 'receipt:T1:2026' as never, storeId: 's1', value: Long.fromNumber(4_294_967_296) },
    { _id: 'invoice:T1:2026' as never, storeId: 's1', value: 12 },
  ]);
  const audit = Array.from({ length: 20_000 }, (_, i) => ({
    _id: `audit-${String(i).padStart(6, '0')}` as never,
    storeId: 's1',
    at: new Date(Date.UTC(2026, 10, 1) + i * 60_000).toISOString(),
    actorId: `user-${String(i % 5)}`,
    action: ['sale.post', 'شيفت.فتح', 'فاتورة.إصدار', 'stock.move'][i % 4] ?? 'x',
    entityType: 'sale',
    entityId: `sale-${String(i)}`,
    payload: { totalMinor: 1250 + i, note: 'قهوة تركي مضبوط' },
    seq: i + 1,
    prevHash: '0'.repeat(64),
    hash: '1'.repeat(64),
  }));
  for (let i = 0; i < audit.length; i += 1000) {
    await db.collection('audit_log').insertMany(audit.slice(i, i + 1000));
  }
}

/** Content hash per collection: canonical EJSON of every document in `_id` order. */
async function digest(db: Db): Promise<Record<string, { count: number; sha256: string }>> {
  const out: Record<string, { count: number; sha256: string }> = {};
  const names = (await db.listCollections({ type: 'collection' }).toArray())
    .map((c) => c.name)
    .sort();
  for (const name of names) {
    const h = createHash('sha256');
    let count = 0;
    for await (const doc of db.collection(name).find({}).sort({ _id: 1 })) {
      h.update(BSON.EJSON.stringify(doc, { relaxed: false }));
      count += 1;
    }
    out[name] = { count, sha256: h.digest('hex') };
  }
  return out;
}

try {
  await client.connect();
  const db = client.db(config.mongo.dbName);
  if (mode === 'seed') {
    await seed(db);
    writeFileSync(digestFile, `${JSON.stringify(await digest(db), null, 2)}\n`);
    process.stdout.write(`seeded; digest written to ${digestFile}\n`);
  } else {
    const expected = readFileSync(digestFile, 'utf8').trim();
    const actual = JSON.stringify(await digest(db), null, 2);
    process.stdout.write(`${actual}\n`);
    if (actual !== expected) {
      process.stderr.write('DRILL_DIGEST_MISMATCH: restored content differs from machine A\n');
      process.exitCode = 1;
    } else {
      process.stdout.write('DRILL_DIGEST_MATCH: every collection identical to machine A\n');
    }
  }
} finally {
  await client.close();
}
