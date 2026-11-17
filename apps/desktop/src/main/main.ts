import { app, BrowserWindow, ipcMain, net, protocol, session } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ERROR_CODES, RPC_CHANNELS } from '@cafe-erp/contracts';
import { handleRpc } from './rpc.ts';
import { DesktopSession } from './session.ts';
import { clientConfigPath, fetchStoreHealth, storeClient } from './store-node-client.ts';
import {
  APP_ENTRY_URL,
  APP_SCHEME,
  CONTENT_SECURITY_POLICY,
  WEB_PREFERENCES,
  isTrustedSender,
  resolveAppAsset,
} from './security.ts';

const RENDERER_DIR = join(__dirname, '..', 'renderer');

// FND-005: one desktop instance per user; a second launch focuses the first and exits.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.enableSandbox();
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true } },
]);

// Applies to every webContents, including any created later.
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

function registerAppProtocol(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const file = resolveAppAsset(RENDERER_DIR, request.url);
    if (file === null) return new Response('Not found', { status: 404 });
    const res = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(res.headers);
    headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(res.body, { status: res.status, headers });
  });
}

function registerRpc(): void {
  const configPath = clientConfigPath(
    app.isPackaged ? { ProgramData: process.env['ProgramData'] } : process.env,
  );
  const ctx = {
    appName: app.getName(),
    appVersion: app.getVersion(),
    // Packaged builds always use %ProgramData%\CafeERP; the override is for development and tests.
    getStoreHealth: () => fetchStoreHealth(configPath),
    session: new DesktopSession(storeClient(configPath)),
  };
  for (const channel of Object.values(RPC_CHANNELS)) {
    ipcMain.handle(channel, (event, payload: unknown) => {
      if (!isTrustedSender(event.senderFrame?.url)) {
        return {
          ok: false,
          error: { code: ERROR_CODES.RPC_SENDER_NOT_TRUSTED, message: 'Untrusted sender.' },
        };
      }
      return handleRpc(channel, payload, ctx);
    });
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      ...WEB_PREFERENCES,
      devTools: !app.isPackaged,
      preload: join(__dirname, '..', 'preload', 'preload.cjs'),
    },
  });
  win.once('ready-to-show', () => {
    win.show();
  });
  app.on('second-instance', () => {
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  void win.loadURL(APP_ENTRY_URL);
}

void app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, callback) => {
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);
  registerAppProtocol();
  registerRpc();
  createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
