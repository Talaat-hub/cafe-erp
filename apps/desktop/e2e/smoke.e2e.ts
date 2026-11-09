import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

const appDir = join(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8')) as {
  version: string;
};

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await electron.launch({ args: [appDir] });
});

test.afterAll(async () => {
  await app.close();
});

test('FND-001 shell launches and shows version and health placeholder via RPC', async () => {
  const win = await app.firstWindow();
  await expect(win.getByTestId('version')).toHaveText(version);
  await expect(win.getByTestId('health')).toContainText('not-connected');
  expect(new URL(win.url()).protocol).toBe('app:');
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
    bridgeKeys: ['getAppInfo'],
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
