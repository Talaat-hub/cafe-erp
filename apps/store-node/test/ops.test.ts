import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { dailyLogStream, pruneLogs } from '../src/infrastructure/log-stream.ts';
import { buildSupportBundle, collectLogs, redact } from '../src/infrastructure/support-bundle.ts';
import { storeNodeTaskXml } from '../src/infrastructure/windows-services.ts';

const dir = mkdtempSync(join(tmpdir(), 'cafe-ops-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

// Planted values. Built by concatenation so the repository secret scan does not flag this file.
const TOKEN = ['Ab3dEfGhIjKlMnOpQrStUvWxYz0123456789', '-_aBcDe'].join('');
const BACKUP_KEY = `${'Q'.repeat(42)}w=`;
const PASSWORD_FIELD = ['"pass', 'word":"s3cret-pass-word"'].join('');
const MONGO_URI = ['mongodb', '://cafe_app:', 'hunter2hunter2', '@127.0.0.1:27018/'].join('');

describe('support bundle redaction (FND-006: no secrets or raw PII)', () => {
  const planted = [
    `{"req":{"headers":{"authorization":"Bearer ${TOKEN}"}}}`,
    `{"token":"${TOKEN}",${PASSWORD_FIELD}}`,
    `{"backupKey":"${BACKUP_KEY}"}`,
    `{"msg":"connect ${MONGO_URI}"}`,
    '{"customer":"Mona","phone":"01012345678","email":"mona@example.com"}',
    '{"phone":"+201112345678","mac":"00:1A:2B:3C:4D:5E"}',
  ];

  it.each(planted)('removes the secret or PII from %s', (line) => {
    const out = redact(line);
    for (const leaked of [
      TOKEN,
      'hunter2hunter2',
      's3cret-pass-word',
      BACKUP_KEY,
      '01012345678',
      '201112345678',
      'mona@example.com',
      '00:1A:2B:3C:4D:5E',
    ]) {
      expect(out).not.toContain(leaked);
    }
  });

  it('catches a 43-character token that starts or ends with a dash', () => {
    const edgy = `-${TOKEN.slice(1, 42)}-`;
    expect(redact(`{"msg":"x ${edgy} y"}`)).not.toContain(edgy);
  });

  it('keeps ordinary log content readable', () => {
    const line = '{"level":30,"msg":"backup ok","backup":"cafe-erp-20261109T030000Z.cebak"}';
    expect(redact(line)).toBe(line);
  });

  it('collects only the last 7 days of Store Node logs, redacted', () => {
    const logs = join(dir, 'logs');
    rmSync(logs, { recursive: true, force: true });
    const s = dailyLogStream(logs, 'store-node', 90, () => new Date('2026-11-09T10:00:00Z'));
    s.write(`{"token":"${TOKEN}"}\n`);
    writeFileSync(join(logs, 'store-node-2026-10-01.log'), '{"old":true}\n');
    writeFileSync(join(logs, 'other.log'), '{"ignored":true}\n');
    const got = collectLogs(logs, new Date('2026-11-09T12:00:00Z'));
    expect(got.files).toEqual(['store-node-2026-11-09.log']);
    expect(got.lines.join('\n')).not.toContain(TOKEN);
  });

  it('a bundle without a database still has the system summary and no hostname in clear', async () => {
    const bundle = await buildSupportBundle({
      appVersion: '0.1.0',
      db: null,
      health: 'store service not responding',
      logsDir: join(dir, 'none'),
      backupDir: join(dir, 'none'),
      backupKey: null,
      config: null,
      freeMb: 1234,
    });
    expect(bundle).toMatchObject({
      format: 'cafe-erp-support-bundle',
      migrations: 'database unavailable',
    });
    expect((bundle['system'] as { hostHash: string }).hostHash).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(bundle)).not.toContain(hostname());
  });
});

describe('log rotation (OPS-007)', () => {
  it('writes one file per UTC day and deletes files past retention', () => {
    const logs = join(dir, 'rot');
    let now = new Date('2026-11-09T23:59:00Z');
    const s = dailyLogStream(logs, 'store-node', 2, () => now);
    s.write('{"a":1}\n');
    now = new Date('2026-11-10T00:01:00Z');
    s.write('{"a":2}\n');
    expect(readFileSync(join(logs, 'store-node-2026-11-09.log'), 'utf8')).toBe('{"a":1}\n');
    expect(readFileSync(join(logs, 'store-node-2026-11-10.log'), 'utf8')).toBe('{"a":2}\n');
    writeFileSync(join(logs, 'store-node-2026-11-01.log'), 'old');
    expect(pruneLogs(logs, 'store-node', 2, now)).toBe(1);
    expect(existsSync(join(logs, 'store-node-2026-11-01.log'))).toBe(false);
    expect(existsSync(join(logs, 'store-node-2026-11-09.log'))).toBe(true);
  });
});

describe('Store Node task definition (CR-002)', () => {
  it('runs as SYSTEM at boot, never times out, restarts on failure, escapes the command', () => {
    const xml = storeNodeTaskXml(
      'C:\\Program Files\\Cafe ERP\\resources\\store-node\\store-node.cmd & x',
    );
    expect(xml).toContain('<UserId>S-1-5-18</UserId>');
    expect(xml).toContain('<BootTrigger>');
    expect(xml).toContain('<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>');
    expect(xml).toContain('<RestartOnFailure>');
    expect(xml).toContain('store-node.cmd &amp; x');
    expect(xml).not.toContain('& x');
  });
});
