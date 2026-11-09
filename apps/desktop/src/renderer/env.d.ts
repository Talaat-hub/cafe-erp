import type { CafeBridge } from '@cafe-erp/contracts';

declare global {
  interface Window {
    readonly cafe: CafeBridge;
  }
}
