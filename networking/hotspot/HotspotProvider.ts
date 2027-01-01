import type { NetworkInterfaceInfo } from '../../shared/types';
import type { ConnectionProvider, ProviderStatus } from '../providers/ConnectionProvider';

export class HotspotProvider implements ConnectionProvider {
  readonly mode = 'hotspot' as const;
  readonly label = 'Host Wi-Fi Hotspot';

  getStatus(allInterfaces: NetworkInterfaceInfo[]): ProviderStatus {
    const hotspotInterfaces = allInterfaces.filter((iface) => iface.isHotspot);
    return {
      mode: this.mode,
      available: hotspotInterfaces.length > 0,
      supportedOnPlatform: process.platform === 'win32',
      interfaces: hotspotInterfaces,
      instructions:
        hotspotInterfaces.length === 0
          ? 'Enable Windows Mobile Hotspot in Settings > Network & internet > Mobile hotspot, then connect your phone/laptop to that hotspot and click Refresh.'
          : 'Hotspot active. Connect your viewer device to the Windows Mobile Hotspot Wi-Fi network, then scan the QR code.',
    };
  }
}
