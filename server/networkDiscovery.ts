import os from 'node:os';
import dns from 'node:dns/promises';
import type { ConnectionMode, ConnectivityStatus, NetworkInterfaceInfo } from '../shared/types';

const VIRTUAL_ADAPTER_PATTERNS = [
  /vethernet/i,
  /hyper-v/i,
  /virtualbox/i,
  /vmware/i,
  /wsl/i,
  /docker/i,
  /tailscale/i,
  /zerotier/i,
  /wireguard/i,
  /openvpn/i,
  /tun\d*/i,
  /tap\d*/i,
  /loopback/i,
];

const HOTSPOT_PATTERNS = [
  /local area connection\*/i,
  /wi-fi direct virtual adapter/i,
  /hosted network/i,
];

const WIFI_PATTERNS = [/wi-fi/i, /wifi/i, /wlan/i, /wireless/i, /^wl/i];
const ETHERNET_PATTERNS = [/ethernet/i, /lan/i, /^en\d/i, /^eth\d/i];

export function classifyInterface(
  name: string,
  address: string
): { mode: ConnectionMode; isHotspot: boolean; isVirtual: boolean; priority: number } {
  const isHotspot =
    HOTSPOT_PATTERNS.some((p) => p.test(name)) || address.startsWith('192.168.137.');

  if (isHotspot) {
    return { mode: 'hotspot', isHotspot: true, isVirtual: false, priority: 95 };
  }

  const isVirtual = VIRTUAL_ADAPTER_PATTERNS.some((p) => p.test(name));
  if (isVirtual) {
    return { mode: 'ethernet', isHotspot: false, isVirtual: true, priority: 10 };
  }

  if (WIFI_PATTERNS.some((p) => p.test(name))) {
    return { mode: 'wifi', isHotspot: false, isVirtual: false, priority: 100 };
  }

  if (ETHERNET_PATTERNS.some((p) => p.test(name))) {
    return { mode: 'ethernet', isHotspot: false, isVirtual: false, priority: 80 };
  }

  return { mode: 'wifi', isHotspot: false, isVirtual: false, priority: 50 };
}

export function isUsableLocalIPv4(address: string, internal: boolean): boolean {
  if (internal) return false;
  // Exclude link-local APIPA 169.254.x.x and loopback 127.x.x.x
  if (address.startsWith('169.254.') || address.startsWith('127.')) return false;
  return true;
}

export function discoverNetworkInterfaces(
  rawInterfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()
): NetworkInterfaceInfo[] {
  const result: NetworkInterfaceInfo[] = [];

  for (const [name, entries] of Object.entries(rawInterfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4') continue;
      if (!isUsableLocalIPv4(entry.address, entry.internal)) continue;

      const classification = classifyInterface(name, entry.address);
      result.push({
        id: `${name}:${entry.address}`,
        name,
        address: entry.address,
        netmask: entry.netmask,
        cidr: entry.cidr ?? null,
        mac: entry.mac,
        mode: classification.mode,
        isHotspot: classification.isHotspot,
        isVirtual: classification.isVirtual,
        priority: classification.priority,
      });
    }
  }

  return result.sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
}

/**
 * Checks whether internet DNS resolution works, purely for informational UI display.
 * A missing internet connection NEVER blocks local screen sharing.
 */
export async function checkInternetAvailability(timeoutMs = 2000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      await Promise.race([
        dns.lookup('example.com'),
        new Promise((_, reject) => {
          controller.signal.addEventListener('abort', () => reject(new Error('timeout')));
        }),
      ]);
      return true;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

export function buildConnectivityStatus(
  selectedAddress?: string | null,
  internetAvailable: boolean | null = null
): ConnectivityStatus {
  const interfaces = discoverNetworkInterfaces();
  const nonVirtual = interfaces.filter((i) => !i.isVirtual);
  const selectedInterface =
    (selectedAddress ? interfaces.find((i) => i.address === selectedAddress) : null) ??
    nonVirtual[0] ??
    interfaces[0] ??
    null;

  return {
    localNetworkAvailable: interfaces.length > 0,
    internetAvailable,
    selectedInterface,
    interfaces,
    lastCheckedAt: Date.now(),
  };
}
