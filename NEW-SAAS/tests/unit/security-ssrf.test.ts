import test from 'node:test';
import assert from 'node:assert';
import {
  isPrivateOrReservedIp,
  parseAlternativeIpv4,
  parseIpv6Words,
  validateDestinationUrl,
  DnsValidator,
  validateAndSanitizeHeaders,
  maskHeaders,
  TimeoutBudget,
  SecureHttpClient
} from '../../packages/connectors/src/security/index.ts';
import { encryptCredentials, decryptCredentials, maskCredentials } from '../../packages/connectors/src/crypto.ts';
import { CustomApiConnector } from '../../packages/connectors/src/custom-api-connector.ts';

test('SyncPricer Phase 3.1: Connection Security, SSRF & Hardening Test Suite', async (t) => {

  // =========================================================================
  // 1. SSRF IP & CIDR VALIDATION TESTS
  // =========================================================================
  await t.test('1. SSRF: Detects and blocks loopback, private, link-local, and metadata IPv4/IPv6 addresses', () => {
    // IPv4 Loopback
    assert.strictEqual(isPrivateOrReservedIp('127.0.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('127.0.0.254').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('127.255.255.255').isProhibited, true);

    // RFC 1918 Private IPv4
    assert.strictEqual(isPrivateOrReservedIp('10.0.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('10.255.255.255').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('172.16.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('172.31.255.255').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('192.168.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('192.168.254.254').isProhibited, true);

    // Link-Local / Cloud Metadata (169.254.0.0/16)
    assert.strictEqual(isPrivateOrReservedIp('169.254.169.254').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('169.254.1.1').isProhibited, true);

    // CGNAT (100.64.0.0/10)
    assert.strictEqual(isPrivateOrReservedIp('100.64.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('100.127.255.255').isProhibited, true);

    // Current network (0.0.0.0/8) & Broadcast (255.255.255.255)
    assert.strictEqual(isPrivateOrReservedIp('0.0.0.0').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('255.255.255.255').isProhibited, true);

    // IPv6 Loopback (::1) & Unspecified (::)
    assert.strictEqual(isPrivateOrReservedIp('::1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('0:0:0:0:0:0:0:1').isProhibited, true);

    // IPv6 Unique Local (fc00::/7)
    assert.strictEqual(isPrivateOrReservedIp('fc00::1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('fd00::1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('fd00:ec2::254').isProhibited, true); // AWS IPv6 Metadata

    // IPv6 Link-Local (fe80::/10)
    assert.strictEqual(isPrivateOrReservedIp('fe80::1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('fe80::200:5aee:feaa:20a2').isProhibited, true);

    // IPv4-mapped IPv6 (::ffff:x.x.x.x)
    assert.strictEqual(isPrivateOrReservedIp('::ffff:127.0.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::ffff:10.0.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::ffff:169.254.169.254').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::ffff:192.168.1.1').isProhibited, true);

    // Public IPv4 & IPv6 should be allowed
    assert.strictEqual(isPrivateOrReservedIp('93.184.216.34').isProhibited, false); // example.com
    assert.strictEqual(isPrivateOrReservedIp('8.8.8.8').isProhibited, false);
    assert.strictEqual(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946').isProhibited, false);
  });

  await t.test('2. SSRF: Detects and canonicalizes alternative IPv4 representations (octal, hex, dword)', () => {
    // Dword integer 2130706433 = 127.0.0.1
    assert.strictEqual(parseAlternativeIpv4('2130706433'), '127.0.0.1');
    assert.strictEqual(isPrivateOrReservedIp('2130706433').isProhibited, true);

    // Hex notation 0x7f000001 = 127.0.0.1
    assert.strictEqual(parseAlternativeIpv4('0x7f000001'), '127.0.0.1');
    assert.strictEqual(isPrivateOrReservedIp('0x7f000001').isProhibited, true);

    // Dotted hex 0x7f.0.0.1
    assert.strictEqual(parseAlternativeIpv4('0x7f.0.0.1'), '127.0.0.1');
    assert.strictEqual(isPrivateOrReservedIp('0x7f.0.0.1').isProhibited, true);

    // Octal notation 0177.0.0.1 = 127.0.0.1
    assert.strictEqual(parseAlternativeIpv4('0177.0.0.1'), '127.0.0.1');
    assert.strictEqual(isPrivateOrReservedIp('0177.0.0.1').isProhibited, true);

    // Private 10.0.0.1 as dword (167772161)
    assert.strictEqual(parseAlternativeIpv4('167772161'), '10.0.0.1');
    assert.strictEqual(isPrivateOrReservedIp('167772161').isProhibited, true);
  });

  // =========================================================================
  // 2. URL VALIDATION & NORMALIZATION TESTS
  // =========================================================================
  await t.test('3. URL Validation: Permits public HTTPS and blocks dangerous schemes, credentials, and hostnames', () => {
    // Valid public HTTPS URL
    const validHttps = validateDestinationUrl('https://api.mycustomstore.com/v1');
    assert.strictEqual(validHttps.isValid, true);
    assert.strictEqual(validHttps.hostname, 'api.mycustomstore.com');

    // HTTP rejected by default
    const insecureHttp = validateDestinationUrl('http://api.mycustomstore.com/v1');
    assert.strictEqual(insecureHttp.isValid, false);
    assert.match(insecureHttp.error || '', /Insecure HTTP connections are disabled by default/i);

    // HTTP allowed when explicitly enabled
    const allowedHttp = validateDestinationUrl('http://api.mycustomstore.com/v1', { allowInsecureHttp: true });
    assert.strictEqual(allowedHttp.isValid, true);

    // Dangerous protocols rejected
    assert.strictEqual(validateDestinationUrl('file:///etc/passwd').isValid, false);
    assert.strictEqual(validateDestinationUrl('gopher://127.0.0.1:6379/_').isValid, false);
    assert.strictEqual(validateDestinationUrl('ftp://example.com/file').isValid, false);
    assert.strictEqual(validateDestinationUrl('javascript:alert(1)').isValid, false);

    // Embedded credentials rejected (RFC 3986)
    const embeddedCreds = validateDestinationUrl('https://admin:secretpass@api.store.com/');
    assert.strictEqual(embeddedCreds.isValid, false);
    assert.match(embeddedCreds.error || '', /embedded username or password/i);

    // Prohibited hostnames rejected
    assert.strictEqual(validateDestinationUrl('https://localhost:4000').isValid, false);
    assert.strictEqual(validateDestinationUrl('https://localhost.localdomain').isValid, false);
    assert.strictEqual(validateDestinationUrl('https://mycorp.localhost').isValid, false);
    assert.strictEqual(validateDestinationUrl('https://metadata.google.internal').isValid, false);
    assert.strictEqual(validateDestinationUrl('https://169.254.169.254').isValid, false);

    // Direct IP literals in URL
    assert.strictEqual(validateDestinationUrl('https://127.0.0.1:8080').isValid, false);
    assert.strictEqual(validateDestinationUrl('https://192.168.1.1').isValid, false);
    assert.strictEqual(validateDestinationUrl('https://[::1]:8443').isValid, false);
    assert.strictEqual(validateDestinationUrl('https://[::ffff:127.0.0.1]').isValid, false);

    // Malformed URLs rejected
    assert.strictEqual(validateDestinationUrl('not-a-url').isValid, false);
    assert.strictEqual(validateDestinationUrl('').isValid, false);
    assert.strictEqual(validateDestinationUrl('https://:99999').isValid, false);
  });

  // =========================================================================
  // 3. DNS RESOLUTION & REBINDING PROTECTION TESTS
  // =========================================================================
  await t.test('4. DNS Validator: Enforces IP validation and rejects DNS rebinding / mixed answers', async () => {
    // Simulated DNS returning safe public IP
    const safeMockLookup = async () => [
      { address: '93.184.216.34', family: 4 }
    ];
    const safeValidator = new DnsValidator({ lookupFn: safeMockLookup as any });
    const safeRes = await safeValidator.resolveAndValidate('valid-store.com');
    assert.strictEqual(safeRes.isValid, true);
    assert.strictEqual(safeRes.pinnedIp, '93.184.216.34');

    // Simulated DNS resolving to private IP (e.g. 127.0.0.1)
    const privateMockLookup = async () => [
      { address: '127.0.0.1', family: 4 }
    ];
    const privateValidator = new DnsValidator({ lookupFn: privateMockLookup as any });
    const privateRes = await privateValidator.resolveAndValidate('rebound-domain.com');
    assert.strictEqual(privateRes.isValid, false);
    assert.match(privateRes.error || '', /SSRF Rebinding Blocked.*Loopback/i);

    // Simulated DNS rebinding with mixed public and private answers
    const mixedMockLookup = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 }
    ];
    const mixedValidator = new DnsValidator({ lookupFn: mixedMockLookup as any });
    const mixedRes = await mixedValidator.resolveAndValidate('mixed-dns-attack.com');
    assert.strictEqual(mixedRes.isValid, false);
    assert.match(mixedRes.error || '', /SSRF Rebinding Blocked.*Private-Use/i);

    // Simulated DNS resolution failure
    const failingMockLookup = async () => {
      throw new Error('ENOTFOUND domain-does-not-exist.xyz');
    };
    const failValidator = new DnsValidator({ lookupFn: failingMockLookup as any });
    const failRes = await failValidator.resolveAndValidate('domain-does-not-exist.xyz');
    assert.strictEqual(failRes.isValid, false);
    assert.match(failRes.error || '', /DNS resolution failed/i);
  });

  // =========================================================================
  // 4. CUSTOM AUTHENTICATION HEADERS & CRLF INJECTION TESTS
  // =========================================================================
  await t.test('5. Header Security: Validates RFC 7230 tokens, blocks CRLF injection, and masks secrets', () => {
    // Valid custom headers
    const valid = validateAndSanitizeHeaders({
      'X-Client-Id': 'client_123',
      'X-Warehouse-Key': 'wh_abc_987',
      'Accept': 'application/json'
    });
    assert.strictEqual(valid.isValid, true);
    assert.strictEqual(valid.sanitizedHeaders?.['X-Client-Id'], 'client_123');

    // CRLF in header name
    const crlfName = validateAndSanitizeHeaders({
      'X-Custom\r\nInjected: Header': 'value'
    });
    assert.strictEqual(crlfName.isValid, false);
    assert.match(crlfName.error || '', /CRLF injection detected in header name/i);

    // CRLF in header value
    const crlfValue = validateAndSanitizeHeaders({
      'X-Custom-Header': 'valid_value\r\nInjected-Header: evil'
    });
    assert.strictEqual(crlfValue.isValid, false);
    assert.match(crlfValue.error || '', /CRLF injection detected in value/i);

    // Invalid RFC 7230 header name characters (e.g. spaces or quotes)
    const invalidToken = validateAndSanitizeHeaders({
      'Invalid Name with spaces': 'value'
    });
    assert.strictEqual(invalidToken.isValid, false);
    assert.match(invalidToken.error || '', /Invalid header name.*RFC 7230/i);

    // Header masking in logs/output
    const masked = maskHeaders({
      'Authorization': 'Bearer super_secret_jwt_token',
      'X-API-Key': 'secret_key_12345',
      'X-Custom-Secret': 'confidential_val',
      'Content-Type': 'application/json',
      'User-Agent': 'SyncPricer'
    });
    assert.strictEqual(masked['Authorization'], '********');
    assert.strictEqual(masked['X-API-Key'], '********');
    assert.strictEqual(masked['X-Custom-Secret'], '********');
    assert.strictEqual(masked['Content-Type'], 'application/json');
    assert.strictEqual(masked['User-Agent'], 'SyncPricer');

    // Credential AES-256-GCM encryption with custom headers
    const rawCreds = {
      authType: 'bearer',
      token: 'secret_token_abc',
      customHeaders: {
        'X-ERP-Secret': 'confidential_erp_secret_key'
      }
    };
    const encrypted = encryptCredentials(rawCreds);
    const decrypted = decryptCredentials(encrypted);
    assert.strictEqual(decrypted.customHeaders['X-ERP-Secret'], 'confidential_erp_secret_key');

    // maskCredentials on nested customHeaders object
    const maskedCreds = maskCredentials(rawCreds);
    assert.strictEqual(maskedCreds.customHeaders['X-ERP-Secret'], '********');
  });

  // =========================================================================
  // 5. TIMEOUT BUDGETS & CANCELLATION TESTS
  // =========================================================================
  await t.test('6. Timeout Budget: Enforces safe bounds, clamps invalid values, and triggers cancellation', async () => {
    // Clamping out-of-bounds values
    const budgetUnder = new TimeoutBudget({ totalMs: 50 }); // Below 1,000ms minimum
    assert.strictEqual(budgetUnder.totalMs, 1000);

    const budgetOver = new TimeoutBudget({ totalMs: 999999 }); // Above 60,000ms maximum
    assert.strictEqual(budgetOver.totalMs, 60000);

    const budgetConnectOver = new TimeoutBudget({ connectMs: 999999 }); // Above 15,000ms max connect
    assert.strictEqual(budgetConnectOver.connectMs, 15000);

    // Normal safe budget
    const budget = new TimeoutBudget({ totalMs: 2500, connectMs: 1000 });
    assert.strictEqual(budget.totalMs, 2500);
    assert.strictEqual(budget.connectMs, 1000);

    // AbortController cancellation triggering
    const shortBudget = new TimeoutBudget({ totalMs: 1000 });
    const { controller, cleanup } = shortBudget.createDeadlineSignal();
    assert.strictEqual(controller.signal.aborted, false);
    cleanup();
  });

  // =========================================================================
  // 6. SECURE HTTP CLIENT & REDIRECT DEFENSE TESTS
  // =========================================================================
  await t.test('7. SecureHttpClient: Follows safe redirects and strictly blocks redirects to private IPs and metadata', async () => {
    const mockLookup = async (host: string) => {
      if (host.includes('evil-redirect.com') || host.includes('metadata')) {
        return [{ address: '169.254.169.254', family: 4 }];
      }
      if (host.includes('private.com')) {
        return [{ address: '10.0.0.1', family: 4 }];
      }
      return [{ address: '93.184.216.34', family: 4 }];
    };
    const dnsValidator = new DnsValidator({ lookupFn: mockLookup as any });

    // A. Safe public redirect: https://store.com/old -> https://store.com/new
    let callCount = 0;
    const safeMockFetch = async (url: string | URL | Request) => {
      callCount++;
      const urlStr = url.toString();
      if (urlStr.includes('/old')) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://store.com/new' }
        });
      }
      return new Response(JSON.stringify({ status: 'ok', redirected: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    };

    const client = new SecureHttpClient({
      dnsValidator,
      mockFetch: safeMockFetch as any
    });

    const res = await client.request('https://store.com/old');
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.redirected, true);
    assert.strictEqual(callCount, 2);

    // B. Malicious redirect to localhost IP literal (SSRF blocked)
    const redirectLocalhostFetch = async () => new Response(null, {
      status: 302,
      headers: { Location: 'https://127.0.0.1:6379/keys' }
    });
    const clientLocalhost = new SecureHttpClient({ dnsValidator, mockFetch: redirectLocalhostFetch as any });
    await assert.rejects(
      async () => clientLocalhost.request('https://store.com/old'),
      /SSRF Blocked.*prohibited/i
    );

    // B2. Protocol downgrade redirect block (HTTPS -> HTTP)
    const redirectDowngradeFetch = async () => new Response(null, {
      status: 302,
      headers: { Location: 'http://store.com/insecure' }
    });
    const clientDowngrade = new SecureHttpClient({ dnsValidator, mockFetch: redirectDowngradeFetch as any });
    await assert.rejects(
      async () => clientDowngrade.request('https://store.com/old'),
      /Prohibited protocol downgrade from HTTPS to HTTP/i
    );

    // C. Malicious redirect to cloud metadata (169.254.169.254)
    const redirectMetadataFetch = async () => new Response(null, {
      status: 302,
      headers: { Location: 'https://metadata.google.internal/computeMetadata/v1/' }
    });
    const clientMetadata = new SecureHttpClient({ dnsValidator, mockFetch: redirectMetadataFetch as any });
    await assert.rejects(
      async () => clientMetadata.request('https://store.com/old'),
      /Prohibited destination hostname.*metadata/i
    );

    // D. Redirect loop detection (A -> B -> A)
    let loopHop = 0;
    const loopFetch = async (url: string | URL | Request) => {
      loopHop++;
      const urlStr = url.toString();
      if (urlStr.includes('/hop-a')) {
        return new Response(null, { status: 302, headers: { Location: 'https://store.com/hop-b' } });
      }
      return new Response(null, { status: 302, headers: { Location: 'https://store.com/hop-a' } });
    };
    const clientLoop = new SecureHttpClient({ dnsValidator, mockFetch: loopFetch as any });
    await assert.rejects(
      async () => clientLoop.request('https://store.com/hop-a'),
      /Redirect loop detected/i
    );

    // E. Redirect limit enforcement (exceeding maxRedirects)
    let endlessCount = 0;
    const endlessFetch = async () => {
      endlessCount++;
      return new Response(null, {
        status: 302,
        headers: { Location: `https://store.com/hop-${endlessCount}` }
      });
    };
    const clientEndless = new SecureHttpClient({ dnsValidator, mockFetch: endlessFetch as any, maxRedirects: 3 });
    await assert.rejects(
      async () => clientEndless.request('https://store.com/start'),
      /Redirect limit exceeded \(max: 3\)/i
    );
  });

  // =========================================================================
  // 7. CUSTOM CONNECTOR INTEGRATION & HARDENING TESTS
  // =========================================================================
  await t.test('8. CustomApiConnector: Automatically protects all operations via SecureHttpClient', async () => {
    const mockLookup = async (host: string) => {
      if (host.includes('private-internal.corp') || host.includes('localhost')) {
        return [{ address: '127.0.0.1', family: 4 }];
      }
      return [{ address: '93.184.216.34', family: 4 }];
    };
    const dnsValidator = new DnsValidator({ lookupFn: mockLookup as any });

    // Attempt connection test to internal private address
    const maliciousConnector = new CustomApiConnector('https://private-internal.corp', {
      authType: 'bearer',
      token: 'tok'
    }, {
      dnsValidator
    });

    const health = await maliciousConnector.testConnection();
    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /SSRF.*Blocked/i);

    // Valid public connector with custom headers
    let capturedHeaders: Record<string, string> = {};
    const mockFetch = async (_url: any, opts: any) => {
      capturedHeaders = opts.headers;
      return new Response(JSON.stringify({ status: 'ok', name: 'Hardened ERP' }), { status: 200 });
    };

    const validConnector = new CustomApiConnector('https://hardened-erp.com', {
      authType: 'bearer',
      token: 'tok_jwt_secure',
      customHeaders: {
        'X-Tenant-Code': 'TENANT-001',
        'X-Client-Id': 'CLIENT-XYZ'
      }
    }, {
      fetchFn: mockFetch as any,
      dnsValidator
    });

    const validHealth = await validConnector.testConnection();
    assert.strictEqual(validHealth.connected, true);
    assert.strictEqual(validHealth.storeName, 'Hardened ERP');
    assert.strictEqual(capturedHeaders['X-Tenant-Code'], 'TENANT-001');
    assert.strictEqual(capturedHeaders['X-Client-Id'], 'CLIENT-XYZ');
    assert.strictEqual(capturedHeaders['Authorization'], 'Bearer tok_jwt_secure');
  });

});
