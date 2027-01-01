import { describe, expect, it } from 'vitest';
import {
  discoverNetworkInterfaces,
  isUsableLocalIPv4,
} from '../../server/networkDiscovery';

describe('networkDiscovery', () => {
  it('filters loopback and link-local APIPA addresses', () => {
    expect(isUsableLocalIPv4('127.0.0.1', true)).toBe(false);
    expect(isUsableLocalIPv4('169.254.12.34', false)).toBe(false);
    expect(isUsableLocalIPv4('192.168.1.42', false)).toBe(true);
  });

  it('classifies Wi-Fi, Windows Mobile Hotspot, Ethernet, and Virtual adapters in priority order', () => {
    const discovered = discoverNetworkInterfaces({
      'vEthernet (WSL)': [
        {
          address: '172.24.0.1',
          netmask: '255.255.240.0',
          family: 'IPv4',
          mac: '00:15:5d:00:00:01',
          internal: false,
          cidr: '172.24.0.1/20',
        },
      ],
      'Local Area Connection* 12': [
        {
          address: '192.168.137.1',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: 'aa:bb:cc:dd:ee:01',
          internal: false,
          cidr: '192.168.137.1/24',
        },
      ],
      'Wi-Fi': [
        {
          address: '192.168.1.55',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: 'aa:bb:cc:dd:ee:02',
          internal: false,
          cidr: '192.168.1.55/24',
        },
      ],
      Ethernet: [
        {
          address: '10.0.0.20',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: 'aa:bb:cc:dd:ee:03',
          internal: false,
          cidr: '10.0.0.20/24',
        },
      ],
    });

    expect(discovered.map((d) => d.name)).toEqual([
      'Wi-Fi',
      'Local Area Connection* 12',
      'Ethernet',
      'vEthernet (WSL)',
    ]);
    expect(discovered[1].isHotspot).toBe(true);
    expect(discovered[1].mode).toBe('hotspot');
    expect(discovered[3].isVirtual).toBe(true);
  });
});
