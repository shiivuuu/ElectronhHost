import { shell } from 'electron';
import {
  buildConnectivityStatus,
  checkInternetAvailability,
} from '../../server/networkDiscovery';
import { WifiProvider } from '../../networking/wifi/WifiProvider';
import { HotspotProvider } from '../../networking/hotspot/HotspotProvider';
import { WifiDirectProvider } from '../../networking/wifi-direct/WifiDirectProvider';
import type { ConnectivityStatus } from '../../shared/types';

export class NetworkManager {
  private selectedAddress: string | null = null;
  private lastInternetState: boolean | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private lastSignature = '';

  readonly wifiProvider = new WifiProvider();
  readonly hotspotProvider = new HotspotProvider();
  readonly wifiDirectProvider = new WifiDirectProvider();

  getStatus(): ConnectivityStatus {
    const status = buildConnectivityStatus(this.selectedAddress, this.lastInternetState);
    if (!this.selectedAddress && status.selectedInterface) {
      this.selectedAddress = status.selectedInterface.address;
    }
    return status;
  }

  selectAddress(address: string): void {
    this.selectedAddress = address;
  }

  async checkInternet(): Promise<boolean> {
    this.lastInternetState = await checkInternetAvailability(2000);
    return this.lastInternetState;
  }

  startMonitoring(onChange: (status: ConnectivityStatus) => void, intervalMs = 5000): void {
    this.stopMonitoring();
    this.lastSignature = this.computeSignature(this.getStatus());

    this.pollTimer = setInterval(() => {
      const status = this.getStatus();
      const sig = this.computeSignature(status);
      if (sig !== this.lastSignature) {
        this.lastSignature = sig;
        onChange(status);
      }
    }, intervalMs);
  }

  stopMonitoring(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async openWindowsHotspotSettings(): Promise<void> {
    if (process.platform === 'win32') {
      await shell.openExternal('ms-settings:network-mobilehotspot');
    }
  }

  private computeSignature(status: ConnectivityStatus): string {
    return status.interfaces.map((i) => `${i.name}:${i.address}`).join('|');
  }
}
