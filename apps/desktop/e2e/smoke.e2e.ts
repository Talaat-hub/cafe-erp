import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

const appDir = join(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8')) as {
  version: string;
};

let app: ElectronApplication;
// An empty data root: no Store Node is set up for this run.
const dataDir = mkdtempSync(join(tmpdir(), 'cafe-e2e-empty-'));

test.beforeAll(async () => {
  app = await electron.launch({
    args: [appDir],
    env: { ...process.env, CAFE_ERP_DATA_DIR: dataDir },
  });
});

test.afterAll(async () => {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

test('FND-001 shell launches and shows its version via RPC', async () => {
  const win = await app.firstWindow();
  await expect(win.getByTestId('version')).toHaveText(version);
  expect(new URL(win.url()).protocol).toBe('app:');
});

test('FND-002 without a Store Node the app shows the blocking maintenance screen', async () => {
  const win = await app.firstWindow();
  await expect(win.getByTestId('maintenance')).toBeVisible();
  await expect(win.getByTestId('support-code')).toHaveText('STORE_NODE_UNAVAILABLE');
  await expect(win.getByTestId('health-ok')).toHaveCount(0);
});

test('renderer has no Node, Electron or generic IPC access', async () => {
  const win = await app.firstWindow();
  const probe = await win.evaluate(() => {
    const g = globalThis as unknown as Record<string, unknown>;
    return {
      require: typeof g['require'],
      process: typeof g['process'],
      module: typeof g['module'],
      ipcRenderer: typeof g['ipcRenderer'],
      bridgeKeys: Object.keys(g['cafe'] as object),
      bridgeFrozen: Object.isFrozen(g['cafe']),
      popupBlocked: (g['open'] as (url: string) => unknown)('https://example.com') === null,
    };
  });
  expect(probe).toEqual({
    require: 'undefined',
    process: 'undefined',
    module: 'undefined',
    ipcRenderer: 'undefined',
    bridgeKeys: [
      'getAppInfo',
      'getStoreHealth',
      'getAuthState',
      'setupOwner',
      'login',
      'loginPin',
      'logout',
      'recoverOwner',
      'api',
    ],
    bridgeFrozen: true,
    popupBlocked: true,
  });
});

test('navigation away from the app is blocked', async () => {
  const win = await app.firstWindow();
  const before = win.url();
  await win.evaluate(() => {
    (globalThis as unknown as { location: { href: string } }).location.href = 'https://example.com';
  });
  await expect.poll(() => win.url()).toBe(before);
});
