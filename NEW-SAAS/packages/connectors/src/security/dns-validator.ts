import dns from 'node:dns/promises';
import net from 'node:net';
import { isPrivateOrReservedIp } from './ip-validator.ts';

/**
 * SyncPricer UCWIF DNS Resolver & DNS Rebinding Protector
 * Resolves hostnames, inspects all returned A and AAAA records,
 * rejects any destination with mixed or prohibited addresses,
 * and yields pinned IP addresses to prevent DNS rebinding attacks.
 */

export interface DnsValidationResult {
  isValid: boolean;
  hostname: string;
  pinnedIp?: string;
  allResolvedIps?: string[];
  error?: string;
}

interface DnsCacheEntry {
  pinnedIp: string;
  allIps: string[];
  expiresAt: number;
}

export class DnsValidator {
  private static cache = new Map<string, DnsCacheEntry>();
  private static readonly CACHE_TTL_MS = 60 * 1000; // 1 minute safe TTL
  private lookupFn: typeof dns.lookup;

  constructor(options: { lookupFn?: typeof dns.lookup } = {}) {
    this.lookupFn = options.lookupFn || dns.lookup;
  }

  /**
   * Resolves a hostname and validates that ALL resolved IP addresses are public and safe.
   * If any answer is in a prohibited/private range, the entire resolution is rejected.
   */
  async resolveAndValidate(hostname: string, timeoutMs: number = 3000): Promise<DnsValidationResult> {
    const cleanHostname = hostname.toLowerCase().trim().replace(/\.+$/, '');

    // 1. Check if hostname is already a direct IP literal
    if (net.isIP(cleanHostname)) {
      const ipCheck = isPrivateOrReservedIp(cleanHostname);
      if (ipCheck.isProhibited) {
        return {
          isValid: false,
          hostname: cleanHostname,
          error: `SSRF Blocked: IP literal "${cleanHostname}" is prohibited: ${ipCheck.reason}`
        };
      }
      return {
        isValid: true,
        hostname: cleanHostname,
        pinnedIp: ipCheck.canonicalIp || cleanHostname,
        allResolvedIps: [ipCheck.canonicalIp || cleanHostname]
      };
    }

    // 2. Check safe DNS cache
    const cached = DnsValidator.cache.get(cleanHostname);
    if (cached && Date.now() < cached.expiresAt) {
      return {
        isValid: true,
        hostname: cleanHostname,
        pinnedIp: cached.pinnedIp,
        allResolvedIps: cached.allIps
      };
    }

    // 3. Resolve using Node.js DNS with timeout budget
    let records: { address: string; family: number }[];
    try {
      const lookupPromise = this.lookupFn(cleanHostname, { all: true });
      const timeoutPromise = new Promise<never>((_, reject) => {
        const t = setTimeout(() => reject(new Error(`DNS resolution timed out for "${cleanHostname}" after ${timeoutMs}ms`)), timeoutMs);
        if (typeof t.unref === 'function') t.unref();
      });

      records = await Promise.race([lookupPromise, timeoutPromise]);
    } catch (err: any) {
      return {
        isValid: false,
        hostname: cleanHostname,
        error: `DNS resolution failed for "${cleanHostname}": ${err.message}`
      };
    }

    if (!records || records.length === 0) {
      return {
        isValid: false,
        hostname: cleanHostname,
        error: `DNS resolution returned no records for "${cleanHostname}"`
      };
    }

    // 4. Validate EVERY returned IP address
    // Rebinding prevention: Reject mixed public/private answers
    const resolvedIps: string[] = [];

    for (const record of records) {
      const ip = record.address;
      resolvedIps.push(ip);

      const check = isPrivateOrReservedIp(ip);
      if (check.isProhibited) {
        // Discard any cache
        DnsValidator.cache.delete(cleanHostname);
        return {
          isValid: false,
          hostname: cleanHostname,
          allResolvedIps: resolvedIps,
          error: `SSRF Rebinding Blocked: Hostname "${cleanHostname}" resolved to prohibited IP "${ip}": ${check.reason}`
        };
      }
    }

    // 5. Select deterministic pinned IP (prefer first verified public IP)
    const pinnedIp = resolvedIps[0];

    // Cache valid public result
    DnsValidator.cache.set(cleanHostname, {
      pinnedIp,
      allIps: resolvedIps,
      expiresAt: Date.now() + DnsValidator.CACHE_TTL_MS
    });

    return {
      isValid: true,
      hostname: cleanHostname,
      pinnedIp,
      allResolvedIps: resolvedIps
    };
  }

  /**
   * Clears the internal DNS cache (useful for testing and security resets)
   */
  static clearCache(): void {
    DnsValidator.cache.clear();
  }
}
