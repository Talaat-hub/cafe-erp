import { contextBridge, ipcRenderer } from 'electron';
import { RPC_CHANNELS } from '@cafe-erp/contracts/channels';
import type { CafeBridge } from '@cafe-erp/contracts';

// One named, typed function per allowlisted channel. Never expose ipcRenderer or a generic invoke.
const bridge: CafeBridge = {
  getAppInfo: () => ipcRenderer.invoke(RPC_CHANNELS.getAppInfo, {}),
  getStoreHealth: () => ipcRenderer.invoke(RPC_CHANNELS.getStoreHealth, {}),
};

contextBridge.exposeInMainWorld('cafe', Object.freeze(bridge));
