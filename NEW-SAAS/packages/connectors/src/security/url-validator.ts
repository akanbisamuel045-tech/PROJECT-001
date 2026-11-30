import { isPrivateOrReservedIp, parseAlternativeIpv4 } from './ip-validator.ts';

/**
 * SyncPricer UCWIF URL Security Validator
 * Validates and normalizes destination URLs against SSRF vectors,
 * prohibited schemes, embedded credentials, and metadata hostnames.
 */

export interface UrlValidationOptions {
  allowInsecureHttp?: boolean;
}

export interface ValidatedUrl {
  isValid: boolean;
  normalizedUrl?: URL;
  hostname?: string;
  isLiteralIp?: boolean;
  literalIp?: string;
  error?: string;
}

// Prohibited metadata and loopback hostnames
const PROHIBITED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.internal',
  'instance-data',
  '169.254.169.254'
]);

/**
 * Validates and normalizes an outbound HTTP/HTTPS destination URL.
 */
export function validateDestinationUrl(
  rawUrl: string,
  options: UrlValidationOptions = {}
): ValidatedUrl {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { isValid: false, error: 'Destination URL must be a non-empty string' };
  }

  const trimmed = rawUrl.trim();

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { isValid: false, error: `Malformed destination URL: "${trimmed}"` };
  }

  // 1. Scheme Validation
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'https:' && protocol !== 'http:') {
    return {
      isValid: false,
      error: `Unsupported protocol "${parsed.protocol}". Only HTTPS (or explicitly allowed HTTP) is permitted.`
    };
  }

  if (protocol === 'http:' && options.allowInsecureHttp !== true) {
    return {
      isValid: false,
      error: 'Insecure HTTP connections are disabled by default. Use HTTPS or explicitly enable allowInsecureHttp.'
    };
  }

  // 2. Reject Embedded Credentials (RFC 3986)
  if (parsed.username || parsed.password) {
    return {
      isValid: false,
      error: 'Destination URL must not contain embedded username or password credentials.'
    };
  }

  // 3. Port Validation
  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      return { isValid: false, error: `Invalid destination port: "${parsed.port}"` };
    }
  }

  // 4. Hostname Normalization & Checks
  // Remove trailing dots (FQDN representation e.g. "example.com.")
  let hostname = parsed.hostname.toLowerCase().replace(/\.+$/, '');

  // Strip brackets from IPv6 hostnames (e.g. "[::1]" -> "::1")
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    hostname = hostname.slice(1, -1);
  }

  // Strip IPv6 zone identifiers if present (e.g. "fe80::1%eth0")
  const zoneIndex = hostname.indexOf('%');
  if (zoneIndex !== -1) {
    hostname = hostname.slice(0, zoneIndex);
  }

  if (!hostname) {
    return { isValid: false, error: 'Destination URL has an empty or invalid hostname' };
  }

  // Check prohibited hostnames and *.localhost
  if (PROHIBITED_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    return {
      isValid: false,
      error: `Prohibited destination hostname: "${hostname}". Localhost and internal metadata endpoints are blocked.`
    };
  }

  // 5. Literal IP Detection & Validation
  // Check if hostname is an alternative IPv4 representation (e.g. 2130706433 or 0x7f.0.0.1)
  const alternativeIpv4 = parseAlternativeIpv4(hostname);
  const isDirectIp = alternativeIpv4 !== null || hostname.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(hostname);

  if (isDirectIp) {
    const targetIp = alternativeIpv4 || hostname;
    const ipCheck = isPrivateOrReservedIp(targetIp);
    if (ipCheck.isProhibited) {
      return {
        isValid: false,
        error: `SSRF Blocked: Destination IP "${hostname}" is prohibited: ${ipCheck.reason}`
      };
    }

    return {
      isValid: true,
      normalizedUrl: parsed,
      hostname,
      isLiteralIp: true,
      literalIp: ipCheck.canonicalIp || targetIp
    };
  }

  return {
    isValid: true,
    normalizedUrl: parsed,
    hostname,
    isLiteralIp: false
  };
}
