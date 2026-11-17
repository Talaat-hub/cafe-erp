import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StoreNodeClientConfig, type StoreHealth } from '@cafe-erp/contracts/store-node';
import { dataPaths } from '../../src/infrastructure/config.ts';
import { startStoreNode, type StoreNode } from '../../src/runtime.ts';
import { provisionTestStore, type TestStore } from './harness.ts';

let store: TestStore;
let node: StoreNode;
beforeAll(async () => {
  store = await provisionTestStore();
  node = await startStoreNode(store.config, { ...store.nodeOptions(), retryMs: 500 });
  await node.ready;
});
afterAll(async () => {
  await node.close();
  await store.cleanup();
});

const tokenOf = () =>
  StoreNodeClientConfig.parse(JSON.parse(readFileSync(dataPaths(store.root).client, 'utf8'))).token;

/** Polls health until `done` holds or the timeout passes; returns the last health seen. */
async function healthUntil(
  done: (h: StoreHealth) => boolean,
  timeoutMs = 60_000,
): Promise<StoreHealth> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const res = await node.server.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: {
        host: `127.0.0.1:${String(store.config.port)}`,
        authorization: `Bearer ${tokenOf()}`,
      },
    });
    const h = res.json<StoreHealth>();
    if (done(h) || Date.now() > deadline) return h;
    await new Promise((r) => setTimeout(r, 500));
  }
}

describe('FND-002: DB down → maintenance; DB back → recovers without restart (demo 5)', () => {
  it('starts healthy', async () => {
    expect(await healthUntil((h) => h.status === 'ok')).toMatchObject({ status: 'ok', db: 'up' });
  });

  it('reports HEALTH_DB_DOWN while MongoDB is stopped, and the process stays up', async () => {
    await store.stop();
    expect(await healthUntil((h) => h.code === 'HEALTH_DB_DOWN')).toMatchObject({
      status: 'maintenance',
      code: 'HEALTH_DB_DOWN',
      db: 'down',
    });
  });

  it('recovers to ok once MongoDB is back, with no reinstall or Store Node restart', async () => {
    const again = await store.provisionAgain(); // restarts the same mongod on the same data
    expect(again.startedMongod).toBe(true);
    expect(await healthUntil((h) => h.status === 'ok')).toMatchObject({
      status: 'ok',
      db: 'up',
      code: null,
    });
  });
});

describe('Store Node started while MongoDB is down', () => {
  it('serves maintenance (no crash loop), then becomes ready when MongoDB starts', async () => {
    await node.close();
    await store.stop();
    node = await startStoreNode(store.config, { ...store.nodeOptions(), retryMs: 500 });
    expect(await healthUntil((h) => h.code === 'HEALTH_DB_DOWN')).toMatchObject({
      code: 'HEALTH_DB_DOWN',
    });
    await store.provisionAgain();
    await node.ready;
    expect(await healthUntil((h) => h.status === 'ok')).toMatchObject({ status: 'ok' });
  });
});
