import { contextBridge, ipcRenderer } from 'electron';
import { RPC_CHANNELS } from '@cafe-erp/contracts/channels';
import type { CafeBridge } from '@cafe-erp/contracts';

// One named, typed function per allowlisted channel. Never expose ipcRenderer or a generic invoke.
const bridge: CafeBridge = {
  getAppInfo: () => ipcRenderer.invoke(RPC_CHANNELS.getAppInfo, {}),
  getStoreHealth: () => ipcRenderer.invoke(RPC_CHANNELS.getStoreHealth, {}),
  getAuthState: () => ipcRenderer.invoke(RPC_CHANNELS.getAuthState, {}),
  setupOwner: (r) => ipcRenderer.invoke(RPC_CHANNELS.setupOwner, r),
  login: (r) => ipcRenderer.invoke(RPC_CHANNELS.login, r),
  loginPin: (r) => ipcRenderer.invoke(RPC_CHANNELS.loginPin, r),
  logout: () => ipcRenderer.invoke(RPC_CHANNELS.logout, {}),
  recoverOwner: (r) => ipcRenderer.invoke(RPC_CHANNELS.recoverOwner, r),
  api: (op, input) => ipcRenderer.invoke(RPC_CHANNELS.api, { op, input }),
};

contextBridge.exposeInMainWorld('cafe', Object.freeze(bridge));
