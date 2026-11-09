import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONTENT_SECURITY_POLICY,
  WEB_PREFERENCES,
  isTrustedSender,
  resolveAppAsset,
} from './security.ts';

describe('Electron security baseline (03-ARCHITECTURE §14, 11-SECURITY §3)', () => {
  it('isolates and sandboxes the renderer with no Node access', () => {
    expect(WEB_PREFERENCES).toMatchObject({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    });
    expect(WEB_PREFERENCES).not.toHaveProperty('enableRemoteModule');
  });

  it('CSP forbids eval and inline script and blocks all network until the Store Node exists', () => {
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/unsafe-eval|unsafe-inline/);
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("connect-src 'none'");
  });

  it('index.html meta CSP matches the header CSP (frame-ancestors is header-only)', () => {
    const html = readFileSync(join(import.meta.dirname, '../renderer/index.html'), 'utf8');
    const meta = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1];
    const header = CONTENT_SECURITY_POLICY.split('; ').filter(
      (d) => !d.startsWith('frame-ancestors'),
    );
    expect(meta?.split('; ').sort()).toEqual(header.sort());
  });
});

describe('isTrustedSender', () => {
  it.each([
    ['app://renderer/index.html', true],
    ['app://other/index.html', false],
    ['file:///C:/index.html', false],
    ['https://renderer/index.html', false],
    ['not a url', false],
    [undefined, false],
  ])('%j → %j', (url, expected) => {
    expect(isTrustedSender(url)).toBe(expected);
  });
});

describe('resolveAppAsset', () => {
  const root = resolve('/srv/renderer');

  it('serves files inside the renderer directory', () => {
    expect(resolveAppAsset(root, 'app://renderer/index.html')).toBe(join(root, 'index.html'));
    expect(resolveAppAsset(root, 'app://renderer/')).toBe(join(root, 'index.html'));
    expect(resolveAppAsset(root, 'app://renderer/assets/a.js')).toBe(join(root, 'assets', 'a.js'));
  });

  it('clamps URL dot segments to the renderer root', () => {
    // WHATWG URL parsing collapses /%2e%2e/ before we see it, so it can never climb above root.
    expect(resolveAppAsset(root, 'app://renderer/%2e%2e/secret.txt')).toBe(
      join(root, 'secret.txt'),
    );
    expect(resolveAppAsset(root, 'app://renderer/../../secret.txt')).toBe(join(root, 'secret.txt'));
  });

  it.each([
    'app://renderer/%2e%2e%2f%2e%2e%2fsecret.txt',
    'app://renderer/..%5c..%5csecret.txt',
    'app://renderer/%E0%A4%A',
    'app://other/index.html',
    'file:///C:/Windows/win.ini',
    'garbage',
  ])('refuses %j', (url) => {
    expect(resolveAppAsset(root, url)).toBeNull();
  });
});
