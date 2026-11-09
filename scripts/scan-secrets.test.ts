import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BINARY, scanFiles, scanText } from './scan-secrets.mjs';

describe('repository hygiene', () => {
  it('no tracked text file contains a NUL byte (git would show it as Bin and hide it from review)', () => {
    const root = resolve(import.meta.dirname, '..');
    const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
      .split('\0')
      .filter((f) => f !== '' && !BINARY.test(f));
    const withNul = files.filter((f) => readFileSync(join(root, f)).includes(0));
    expect(withNul).toEqual([]);
  });
});

// Fakes are assembled at runtime so this file never contains a literal secret.
const j = (...parts: string[]) => parts.join('');
const FAKES: [string, string][] = [
  ['private-key', j('-----BEGIN ', 'PRIVATE KEY-----')],
  ['aws-access-key', j('AKIA', 'ABCDEFGHIJKLMNOP')],
  ['github-token', j('ghp_', 'a'.repeat(36))],
  ['slack-token', j('xoxb-', '1234567890-abc')],
  ['google-api-key', j('AIza', 'b'.repeat(35))],
  ['stripe-live-key', j('sk_live_', 'c'.repeat(24))],
  ['jwt', j('eyJ', 'd'.repeat(12), '.eyJ', 'e'.repeat(12), '.', 'f'.repeat(12))],
  ['mongodb-uri-credentials', j('mongodb://', 'app:hunter22', '@localhost:27017')],
  ['hardcoded-credential', j('const password', ' = "', 'Sup3rSecret!', '"')],
  ['hardcoded-credential', j('"api_key"', ': "', 'k'.repeat(20), '"')],
];

describe('scan-secrets', () => {
  it.each(FAKES)('detects %s', (rule, text) => {
    expect(scanText(`line one\n${text}\n`)).toContainEqual({ rule, line: 2 });
  });

  it.each([
    'const password = process.env.X;',
    'mongodb://localhost:27017/?replicaSet=rs0',
    'health: z.literal("not-connected")',
    'password: z.string().min(8)',
  ])('does not flag %j', (text) => {
    expect(scanText(text)).toEqual([]);
  });
});

describe('scan-secrets CLI (rejection path: secret in source fails the build)', () => {
  const script = join(import.meta.dirname, 'scan-secrets.mjs');
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, stdio: 'ignore' });

  it('exits non-zero with a typed code and never echoes the secret value', () => {
    const dir = mkdtempSync(join(tmpdir(), 'scan-'));
    try {
      git(dir, 'init', '-q');
      const secret = j('ghp_', 'z'.repeat(36));
      writeFileSync(join(dir, 'leak.ts'), `export const t = '${secret}';\n`);
      writeFileSync(join(dir, 'logo.png'), secret);
      git(dir, 'add', '.');
      const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('SECRET_SCAN_FINDING: leak.ts:1 [github-token]');
      expect(r.stderr).toContain('SECRET_SCAN_FAILED: 1 finding(s).');
      expect(r.stderr + r.stdout).not.toContain(secret);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scanFiles skips binaries and missing files, and reports relative paths', () => {
    const dir = mkdtempSync(join(tmpdir(), 'scan-'));
    try {
      writeFileSync(join(dir, 'a.env.example'), j('AKIA', 'QRSTUVWXYZ123456'));
      writeFileSync(join(dir, 'b.png'), j('AKIA', 'QRSTUVWXYZ123456'));
      const files = ['a.env.example', 'b.png', 'missing.ts'].map((f) => join(dir, f));
      expect(scanFiles(dir, files)).toEqual([
        { file: 'a.env.example', rule: 'aws-access-key', line: 1 },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
