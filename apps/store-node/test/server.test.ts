import { createHash } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { ErrorEnvelope, StoreHealth } from '@cafe-erp/contracts/store-node';
import { BODY_LIMIT_BYTES, buildServer } from '../src/api/server.ts';

const PORT = 4780;
const TOKEN = 'T'.repeat(43);
const okHealth: StoreHealth = {
  status: 'ok',
  code: null,
  db: 'up',
  schemaVersion: '202611091200_init',
  serviceVersion: '0.1.0',
};
let health: StoreHealth = okHealth;

const server = buildServer({
  port: PORT,
  tokenSha256: createHash('sha256').update(TOKEN).digest('hex'),
  getHealth: () => Promise.resolve(health),
});
afterAll(() => server.close());

const good = { host: `127.0.0.1:${String(PORT)}`, authorization: `Bearer ${TOKEN}` };
const get = (url: string, headers: Record<string, string> = good) =>
  server.inject({ method: 'GET', url, headers });

function envelope(body: string) {
  const parsed = ErrorEnvelope.safeParse(JSON.parse(body));
  expect(parsed.success).toBe(true);
  return parsed.success ? parsed.data.error : null;
}

describe('Store Node API boundary (TB-2)', () => {
  it('serves typed health to an authorized loopback caller', async () => {
    health = okHealth;
    const res = await get('/api/v1/health');
    expect(res.statusCode).toBe(200);
    expect(StoreHealth.parse(res.json())).toEqual(okHealth);
  });

  it('returns 503 with the maintenance health when the DB is down', async () => {
    health = { ...okHealth, status: 'maintenance', code: 'HEALTH_DB_DOWN', db: 'down' };
    const res = await get('/api/v1/health');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'maintenance', code: 'HEALTH_DB_DOWN' });
    health = okHealth;
  });

  it.each([
    ['no token', { host: good.host }],
    ['wrong token', { ...good, authorization: `Bearer ${'X'.repeat(43)}` }],
    ['non-bearer scheme', { ...good, authorization: `Basic ${TOKEN}` }],
    ['browser origin', { ...good, origin: 'https://evil.example' }],
    ['foreign host (DNS rebinding)', { ...good, host: `evil.example:${String(PORT)}` }],
    ['wrong port in host', { ...good, host: '127.0.0.1:1' }],
  ])('rejects %s with STORE_NODE_UNAUTHORIZED', async (_name, headers) => {
    const res = await get('/api/v1/health', headers);
    expect(res.statusCode).toBe(401);
    expect(envelope(res.body)).toMatchObject({ code: 'STORE_NODE_UNAUTHORIZED', retryable: false });
  });

  it('rejects unknown query fields with VALIDATION_ERROR and field details (GLB-006)', async () => {
    const res = await get('/api/v1/health?admin=true');
    expect(res.statusCode).toBe(400);
    const err = envelope(res.body);
    expect(err?.code).toBe('VALIDATION_ERROR');
    expect(err?.details?.length).toBeGreaterThan(0);
  });

  it('checks auth before routing: unknown routes do not reveal themselves', async () => {
    expect((await get('/api/v1/nope', { host: good.host })).statusCode).toBe(401);
    const res = await get('/api/v1/nope');
    expect(res.statusCode).toBe(404);
    expect(envelope(res.body)?.code).toBe('ROUTE_NOT_FOUND');
  });

  it('rejects an oversized body with a typed error and no stack trace', async () => {
    const res = await server.inject({
      method: 'POST',
      url: '/api/v1/health',
      headers: { ...good, 'content-type': 'application/json' },
      payload: JSON.stringify({ x: 'a'.repeat(BODY_LIMIT_BYTES + 1) }),
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    expect(res.body).not.toMatch(/at .+\.ts:\d+/);
    expect(envelope(res.body)?.code).toMatch(/VALIDATION_ERROR|ROUTE_NOT_FOUND/);
  });

  it('maps an internal failure to INTERNAL_ERROR without leaking the message', async () => {
    const broken = buildServer({
      port: PORT,
      tokenSha256: createHash('sha256').update(TOKEN).digest('hex'),
      getHealth: () => Promise.reject(new Error('secret internal detail')),
    });
    const res = await broken.inject({ method: 'GET', url: '/api/v1/health', headers: good });
    await broken.close();
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('secret internal detail');
    expect(envelope(res.body)?.code).toBe('INTERNAL_ERROR');
  });
});
