import type { NetworkInterfaceInfo } from '../../shared/types';
import type { ConnectionProvider, ProviderStatus } from '../providers/ConnectionProvider';

/**
 * Phase 4 placeholder for Wi-Fi Direct.
 * Not implemented in MVP; preserves clean provider interface for future native
 * integration:
 * - Windows: Windows.Devices.WiFiDirect (WinRT)
 * - Android: android.net.wifi.p2p.WifiP2pManager
 * - Apple: Network.framework / MultipeerConnectivity
 */
export class WifiDirectProvider implements ConnectionProvider {
  readonly mode = 'wifi-direct' as const;
  readonly label = 'Wi-Fi Direct (Future)';

  getStatus(_allInterfaces: NetworkInterfaceInfo[]): ProviderStatus {
    return {
      mode: this.mode,
      available: false,
      supportedOnPlatform: false,
      interfaces: [],
      instructions:
        'Wi-Fi Direct is planned for a future release. Use Existing Wi-Fi or Host Wi-Fi Hotspot for offline streaming.',
    };
  }
}
