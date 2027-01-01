import type { NetworkInterfaceInfo } from '../../shared/types';
import type { ConnectionProvider, ProviderStatus } from '../providers/ConnectionProvider';

export class WifiProvider implements ConnectionProvider {
  readonly mode = 'wifi' as const;
  readonly label = 'Existing Wi-Fi Network';

  getStatus(allInterfaces: NetworkInterfaceInfo[]): ProviderStatus {
    const wifiInterfaces = allInterfaces.filter(
      (iface) => iface.mode === 'wifi' && !iface.isVirtual
    );
    return {
      mode: this.mode,
      available: wifiInterfaces.length > 0,
      supportedOnPlatform: true,
      interfaces: wifiInterfaces,
      instructions:
        wifiInterfaces.length === 0
          ? 'Connect this PC and your viewer device to the same Wi-Fi router (internet not required).'
          : undefined,
    };
  }
}
