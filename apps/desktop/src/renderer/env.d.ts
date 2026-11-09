import type { CafeBridge } from '@cafe-erp/contracts';

declare global {
  interface Window {
    // Optional: if the preload fails to load, the renderer must show a typed error, not crash.
    readonly cafe?: CafeBridge;
  }
}
