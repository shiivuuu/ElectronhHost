import type { DesktopBridgeApi } from '../../shared/types';

declare global {
  interface Window {
    desktopApi: DesktopBridgeApi;
  }
}

export {};
