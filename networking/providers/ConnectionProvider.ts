import type { ConnectionMode, NetworkInterfaceInfo } from '../../shared/types';

export interface ProviderStatus {
  mode: ConnectionMode;
  available: boolean;
  supportedOnPlatform: boolean;
  interfaces: NetworkInterfaceInfo[];
  instructions?: string;
}

/**
 * Modular connection provider interface so Wi-Fi, Host Hotspot, Ethernet,
 * and future Wi-Fi Direct providers can be plugged in without rewriting
 * the signaling or WebRTC streaming engine.
 */
export interface ConnectionProvider {
  readonly mode: ConnectionMode;
  readonly label: string;
  getStatus(allInterfaces: NetworkInterfaceInfo[]): ProviderStatus;
  prepare?(): Promise<void>;
}
