import net from 'node:net';

/**
 * SyncPricer UCWIF IP Address & CIDR Validator
 * Enforces strict SSRF protection by detecting and blocking all private,
 * loopback, link-local, multicast, cloud metadata, and reserved IP ranges.
 */

export interface IpValidationResult {
  isProhibited: boolean;
  reason?: string;
  canonicalIp?: string;
}

interface Ipv4Range {
  base: number;
  mask: number;
  name: string;
}

// Convert CIDR prefix length to 32-bit mask
function cidrMask(bits: number): number {
  return bits === 0 ? 0 : ((0xFFFFFFFF << (32 - bits)) >>> 0);
}

// Convert dotted-quad to 32-bit unsigned integer
function ipv4ToUint32(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let uint32 = 0;
  for (let i = 0; i < 4; i++) {
    const n = Number(parts[i]);
    if (isNaN(n) || n < 0 || n > 255 || !Number.isInteger(n)) return null;
    uint32 = ((uint32 << 8) | n) >>> 0;
  }
  return uint32;
}

// Format 32-bit uint into standard dotted decimal
function uint32ToIpv4(uint32: number): string {
  return [
    (uint32 >>> 24) & 0xFF,
    (uint32 >>> 16) & 0xFF,
    (uint32 >>> 8) & 0xFF,
    uint32 & 0xFF
  ].join('.');
}

// Prohibited IPv4 ranges (RFC 1918, RFC 1122, RFC 3927, RFC 6598, etc.)
const PROHIBITED_IPV4_RANGES: Ipv4Range[] = [
  { base: ipv4ToUint32('0.0.0.0')!, mask: cidrMask(8), name: 'This host on this network (RFC 1122)' },
  { base: ipv4ToUint32('10.0.0.0')!, mask: cidrMask(8), name: 'Private-Use IPv4 (RFC 1918)' },
  { base: ipv4ToUint32('100.64.0.0')!, mask: cidrMask(10), name: 'Shared Address Space / CGNAT (RFC 6598)' },
  { base: ipv4ToUint32('127.0.0.0')!, mask: cidrMask(8), name: 'Loopback address (RFC 1122)' },
  { base: ipv4ToUint32('169.254.0.0')!, mask: cidrMask(16), name: 'Link-Local / Cloud Metadata (RFC 3927)' },
  { base: ipv4ToUint32('172.16.0.0')!, mask: cidrMask(12), name: 'Private-Use IPv4 (RFC 1918)' },
  { base: ipv4ToUint32('192.0.0.0')!, mask: cidrMask(24), name: 'IETF Protocol Assignments (RFC 6890)' },
  { base: ipv4ToUint32('192.0.2.0')!, mask: cidrMask(24), name: 'Documentation / TEST-NET-1 (RFC 5737)' },
  { base: ipv4ToUint32('192.88.99.0')!, mask: cidrMask(24), name: '6to4 Relay Anycast (RFC 7526)' },
  { base: ipv4ToUint32('192.168.0.0')!, mask: cidrMask(16), name: 'Private-Use IPv4 (RFC 1918)' },
  { base: ipv4ToUint32('198.18.0.0')!, mask: cidrMask(15), name: 'Benchmarking (RFC 2544)' },
  { base: ipv4ToUint32('198.51.100.0')!, mask: cidrMask(24), name: 'Documentation / TEST-NET-2 (RFC 5737)' },
  { base: ipv4ToUint32('203.0.113.0')!, mask: cidrMask(24), name: 'Documentation / TEST-NET-3 (RFC 5737)' },
  { base: ipv4ToUint32('224.0.0.0')!, mask: cidrMask(4), name: 'Multicast IPv4 (RFC 5771)' },
  { base: ipv4ToUint32('240.0.0.0')!, mask: cidrMask(4), name: 'Reserved for future use (RFC 1112)' },
  { base: ipv4ToUint32('255.255.255.255')!, mask: cidrMask(32), name: 'Limited Broadcast (RFC 919)' }
];

/**
 * Attempts to parse alternative IPv4 representations (octal, hex, dword, dotted-hex)
 * into a canonical dotted-decimal IPv4 string.
 */
export function parseAlternativeIpv4(input: string): string | null {
  const trimmed = input.trim();

  // 1. Pure single integer representation (e.g. "2130706433" or "0x7f000001")
  if (/^(?:0x[0-9a-fA-F]+|\d+)$/.test(trimmed)) {
    const val = trimmed.startsWith('0x') || trimmed.startsWith('0X')
      ? parseInt(trimmed, 16)
      : (trimmed.startsWith('0') && trimmed.length > 1 && !trimmed.includes('8') && !trimmed.includes('9'))
        ? parseInt(trimmed, 8)
        : parseInt(trimmed, 10);

    if (!isNaN(val) && val >= 0 && val <= 0xFFFFFFFF) {
      return uint32ToIpv4(val >>> 0);
    }
  }

  // 2. Dotted parts with potential octal/hex notation (e.g. "0177.0.0.1", "0x7f.0.0.1")
  const parts = trimmed.split('.');
  if (parts.length >= 2 && parts.length <= 4) {
    const nums: number[] = [];
    for (const part of parts) {
      let num: number;
      if (/^0x[0-9a-fA-F]+$/i.test(part)) {
        num = parseInt(part, 16);
      } else if (/^0[0-7]+$/.test(part)) {
        num = parseInt(part, 8);
      } else if (/^\d+$/.test(part)) {
        num = parseInt(part, 10);
      } else {
        return null;
      }
      if (isNaN(num) || num < 0) return null;
      nums.push(num);
    }

    if (nums.length === 4) {
      if (nums.every(n => n <= 255)) {
        return nums.join('.');
      }
    } else if (nums.length === 3) {
      // a.b.c where c is 16-bit
      if (nums[0] <= 255 && nums[1] <= 255 && nums[2] <= 0xFFFF) {
        return [nums[0], nums[1], (nums[2] >> 8) & 0xFF, nums[2] & 0xFF].join('.');
      }
    } else if (nums.length === 2) {
      // a.b where b is 24-bit
      if (nums[0] <= 255 && nums[1] <= 0xFFFFFF) {
        return [nums[0], (nums[1] >> 16) & 0xFF, (nums[1] >> 8) & 0xFF, nums[1] & 0xFF].join('.');
      }
    }
  }

  return null;
}

/**
 * Parses IPv6 address into array of 8 16-bit words.
 * Handles :: expansion, IPv4-mapped addresses (::ffff:127.0.0.1), and scope IDs.
 */
export function parseIpv6Words(input: string): number[] | null {
  let clean = input.trim().toLowerCase();

  // Strip IPv6 zone ID if present (e.g., fe80::1%eth0)
  const zoneIndex = clean.indexOf('%');
  if (zoneIndex !== -1) {
    clean = clean.substring(0, zoneIndex);
  }

  // Handle IPv4-mapped IPv6 (e.g., ::ffff:192.168.1.1 or 64:ff9b::192.168.1.1)
  const lastColon = clean.lastIndexOf(':');
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes('.')) {
    const ipv4Part = clean.slice(lastColon + 1);
    const parsedIpv4 = parseAlternativeIpv4(ipv4Part) || ipv4Part;
    const uint32 = ipv4ToUint32(parsedIpv4);
    if (uint32 === null) return null;

    const w6 = (uint32 >>> 16) & 0xFFFF;
    const w7 = uint32 & 0xFFFF;
    const hexMapped = `${w6.toString(16)}:${w7.toString(16)}`;
    clean = `${clean.slice(0, lastColon)}:${hexMapped}`;
  }

  // Check double colon
  const dcIndex = clean.indexOf('::');
  if (dcIndex !== -1 && clean.indexOf('::', dcIndex + 2) !== -1) {
    return null; // Only one :: allowed
  }

  let words: number[] = [];
  if (dcIndex === -1) {
    const rawParts = clean.split(':');
    if (rawParts.length !== 8) return null;
    for (const p of rawParts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      words.push(parseInt(p, 16));
    }
  } else {
    const leftStr = clean.slice(0, dcIndex);
    const rightStr = clean.slice(dcIndex + 2);

    const leftParts = leftStr ? leftStr.split(':') : [];
    const rightParts = rightStr ? rightStr.split(':') : [];

    if (leftParts.length + rightParts.length >= 8) return null;

    const leftWords: number[] = [];
    for (const p of leftParts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      leftWords.push(parseInt(p, 16));
    }

    const rightWords: number[] = [];
    for (const p of rightParts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      rightWords.push(parseInt(p, 16));
    }

    const fillCount = 8 - (leftWords.length + rightWords.length);
    words = [...leftWords, ...Array(fillCount).fill(0), ...rightWords];
  }

  return words.length === 8 ? words : null;
}

/**
 * Validates whether an IP address (IPv4 or IPv6) is prohibited from outbound connection.
 * Detects private, loopback, link-local, multicast, cloud metadata, and reserved ranges.
 */
export function isPrivateOrReservedIp(ipStr: string): IpValidationResult {
  const trimmed = ipStr.trim();

  // 1. Check for IPv4 or alternative IPv4 representation
  const canonicalIpv4 = parseAlternativeIpv4(trimmed) || (net.isIPv4(trimmed) ? trimmed : null);
  if (canonicalIpv4) {
    const uint32 = ipv4ToUint32(canonicalIpv4);
    if (uint32 === null) {
      return { isProhibited: true, reason: 'Invalid or malformed IPv4 address' };
    }

    for (const range of PROHIBITED_IPV4_RANGES) {
      if (((uint32 & range.mask) >>> 0) === range.base) {
        return {
          isProhibited: true,
          reason: `Prohibited destination IP (${canonicalIpv4}): ${range.name}`,
          canonicalIp: canonicalIpv4
        };
      }
    }

    return { isProhibited: false, canonicalIp: canonicalIpv4 };
  }

  // 2. Check for IPv6 representation
  const words = parseIpv6Words(trimmed);
  if (words) {
    // Unspecified address (::)
    if (words.every(w => w === 0)) {
      return { isProhibited: true, reason: 'Unspecified IPv6 address (::/128)' };
    }

    // Loopback address (::1)
    if (words.slice(0, 7).every(w => w === 0) && words[7] === 1) {
      return { isProhibited: true, reason: 'Loopback IPv6 address (::1/128)' };
    }

    // IPv4-mapped IPv6 (::ffff:0:0/96)
    if (words.slice(0, 5).every(w => w === 0) && words[5] === 0xFFFF) {
      const embeddedIpv4Uint = ((words[6] << 16) | words[7]) >>> 0;
      const embeddedIpv4 = uint32ToIpv4(embeddedIpv4Uint);
      const ipv4Check = isPrivateOrReservedIp(embeddedIpv4);
      if (ipv4Check.isProhibited) {
        return {
          isProhibited: true,
          reason: `IPv4-mapped IPv6 pointing to prohibited address (${embeddedIpv4}): ${ipv4Check.reason}`,
          canonicalIp: `::ffff:${embeddedIpv4}`
        };
      }
      return { isProhibited: false, canonicalIp: `::ffff:${embeddedIpv4}` };
    }

    // 6to4 prefix (2002::/16) - embeds IPv4 in words 1 and 2
    if (words[0] === 0x2002) {
      const embeddedIpv4Uint = ((words[1] << 16) | words[2]) >>> 0;
      const embeddedIpv4 = uint32ToIpv4(embeddedIpv4Uint);
      const ipv4Check = isPrivateOrReservedIp(embeddedIpv4);
      if (ipv4Check.isProhibited) {
        return {
          isProhibited: true,
          reason: `6to4 IPv6 pointing to prohibited address (${embeddedIpv4}): ${ipv4Check.reason}`
        };
      }
    }

    // Unique Local Address (ULA) (fc00::/7) -> first byte is 0xfc or 0xfd
    if ((words[0] & 0xFE00) === 0xFC00) {
      return { isProhibited: true, reason: 'Unique Local IPv6 address (RFC 4193 private ULA)' };
    }

    // Link-Local Unicast (fe80::/10) -> first word starts with 0xfe80 - 0xfebf
    if ((words[0] & 0xFFC0) === 0xFE80) {
      return { isProhibited: true, reason: 'Link-Local IPv6 address (RFC 4291)' };
    }

    // Multicast (ff00::/8)
    if ((words[0] & 0xFF00) === 0xFF00) {
      return { isProhibited: true, reason: 'Multicast IPv6 address (RFC 4291)' };
    }

    // Discard prefix (100::/64)
    if (words[0] === 0x0100 && words[1] === 0 && words[2] === 0 && words[3] === 0) {
      return { isProhibited: true, reason: 'Discard-Only IPv6 prefix (RFC 6666)' };
    }

    // Documentation (2001:db8::/32)
    if (words[0] === 0x2001 && words[1] === 0x0DB8) {
      return { isProhibited: true, reason: 'Documentation IPv6 prefix (RFC 3849)' };
    }

    return { isProhibited: false, canonicalIp: trimmed.toLowerCase() };
  }

  // Not a valid IP format
  return { isProhibited: true, reason: 'Unrecognized IP address format' };
}
