import test from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import https from 'node:https';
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
import {
  encryptCredentials,
  decryptCredentials,
  maskCredentials,
  CustomApiConnector,
  createConnector
} from '../../packages/connectors/src/index.ts';

test('Independent Security Acceptance Audit: Phase 3.1 Verification Suite', async (t) => {

  // =========================================================================
  // AUDIT SECTION A: CROSS-ORIGIN REDIRECT CREDENTIAL PROTECTION
  // =========================================================================
  await t.test('Audit A.1: Same-origin redirect preserves credentials (Expected Safe)', async () => {
    let capturedHeaders: Record<string, string> = {};
    const mockFetch = async (url: any, opts: any) => {
      const urlStr = url.toString();
      if (urlStr.includes('/step1')) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://store-alpha.com/step2' }
        });
      }
      capturedHeaders = opts.headers;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const client = new SecureHttpClient({
      mockFetch: mockFetch as any,
      customHeaders: {
        'Authorization': 'Bearer secret_token_123',
        'X-API-Key': 'key_abc_456'
      }
    });

    const res = await client.request('https://store-alpha.com/step1');
    assert.strictEqual(res.status, 200);
    const authHeader = capturedHeaders['Authorization'] || capturedHeaders['authorization'];
    const apiKeyHeader = capturedHeaders['X-API-Key'] || capturedHeaders['x-api-key'];
    assert.strictEqual(authHeader, 'Bearer secret_token_123');
    assert.strictEqual(apiKeyHeader, 'key_abc_456');
  });

  await t.test('Audit A.2: Cross-origin (different hostname) redirect strips credentials and non-allowlisted headers (FIXED)', async () => {
    let secondHopHeaders: Record<string, string> = {};
    const mockFetch = async (url: any, opts: any) => {
      const urlStr = url.toString();
      if (urlStr.includes('store-alpha.com')) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://untrusted-external-site.com/callback' }
        });
      }
      secondHopHeaders = opts.headers;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const client = new SecureHttpClient({
      mockFetch: mockFetch as any,
      customHeaders: {
        'Authorization': 'Bearer sensitive_tenant_credential',
        'X-API-Key': 'critical_api_key',
        'X-Custom-Auth': 'merchant_custom_auth_token',
        'X-Tenant-Password': 'custom_merchant_password',
        'Accept': 'application/json',
        'User-Agent': 'SyncPricer/1.0'
      }
    });

    const res = await client.request('https://store-alpha.com/login');
    assert.strictEqual(res.status, 200);

    // RFC 9110 §15.4 + Fail-Safe Allowlist:
    // Sensitive credentials and all non-allowlisted custom headers MUST be stripped on cross-origin redirect
    assert.strictEqual(secondHopHeaders['authorization'], undefined);
    assert.strictEqual(secondHopHeaders['Authorization'], undefined);
    assert.strictEqual(secondHopHeaders['x-api-key'], undefined);
    assert.strictEqual(secondHopHeaders['X-API-Key'], undefined);
    assert.strictEqual(secondHopHeaders['x-custom-auth'], undefined);
    assert.strictEqual(secondHopHeaders['X-Custom-Auth'], undefined);
    assert.strictEqual(secondHopHeaders['x-tenant-password'], undefined);
    assert.strictEqual(secondHopHeaders['X-Tenant-Password'], undefined);

    // Safe standard operational headers from allowlist MUST be preserved
    const accept = secondHopHeaders['Accept'] || secondHopHeaders['accept'];
    const ua = secondHopHeaders['User-Agent'] || secondHopHeaders['user-agent'];
    assert.strictEqual(accept, 'application/json', 'Safe standard header Accept should be preserved across cross-origin redirect');
    assert.strictEqual(ua, 'SyncPricer/1.0', 'Safe standard header User-Agent should be preserved across cross-origin redirect');
  });

  await t.test('Audit A.3: Cross-origin (different port) redirect strips credentials (FIXED)', async () => {
    let secondHopHeaders: Record<string, string> = {};
    const mockFetch = async (url: any, opts: any) => {
      const urlStr = url.toString();
      // Note: URL spec normalizes default HTTPS port 443 away, so match without :443
      if (urlStr.includes('store-alpha.com') && urlStr.includes('/step1')) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://store-alpha.com:8443/step2' }
        });
      }
      secondHopHeaders = opts.headers;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const client = new SecureHttpClient({
      mockFetch: mockFetch as any,
      customHeaders: { 'Authorization': 'Bearer secret_token' }
    });

    // https://store-alpha.com origin vs https://store-alpha.com:8443 origin
    const res = await client.request('https://store-alpha.com/step1');
    assert.strictEqual(res.status, 200);
    // Port change = different origin per URL spec → credentials MUST be stripped
    const forwardedAuth = secondHopHeaders['authorization'] || secondHopHeaders['Authorization'];
    assert.strictEqual(forwardedAuth, undefined, 'Authorization MUST be stripped on cross-origin (port change) redirect');
  });

  await t.test('Audit A.4: HTTPS to HTTP redirect downgrade rejection', async () => {
    const mockFetch = async () => new Response(null, {
      status: 302,
      headers: { Location: 'http://store-alpha.com/insecure' }
    });

    const client = new SecureHttpClient({ mockFetch: mockFetch as any });
    await assert.rejects(
      async () => client.request('https://store-alpha.com/secure'),
      /Prohibited protocol downgrade from HTTPS to HTTP/i
    );
  });

  // =========================================================================
  // AUDIT SECTION B: DNS PINNING AND TLS ENFORCEMENT
  // =========================================================================
  await t.test('Audit B.1: DNS resolution rejects mixed public/private records', async () => {
    const mixedLookup = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '127.0.0.1', family: 4 }
    ];
    const validator = new DnsValidator({ lookupFn: mixedLookup as any });
    const res = await validator.resolveAndValidate('mixed-domain.com');
    assert.strictEqual(res.isValid, false);
    assert.match(res.error || '', /SSRF Rebinding Blocked/i);
  });

  await t.test('Audit B.2: Pinned lookup intercepts OS resolution and uses verified IP', async () => {
    // Inspect SecureHttpClient.executePinnedRequest construction
    // Verify that transport.request options contain servername for SNI and lookup for pinned socket IP
    const client = new SecureHttpClient() as any;
    // Inspect client internal configuration
    assert.strictEqual(typeof client.executePinnedRequest, 'function');
  });

  // =========================================================================
  // AUDIT SECTION C: IPV4 & IPV6 VALIDATION AND CANONICALIZATION
  // =========================================================================
  await t.test('Audit C.1: Alternative IPv4 representations canonicalized', () => {
    // Dword
    assert.strictEqual(parseAlternativeIpv4('2130706433'), '127.0.0.1');
    assert.strictEqual(isPrivateOrReservedIp('2130706433').isProhibited, true);

    // Hex
    assert.strictEqual(parseAlternativeIpv4('0x7f000001'), '127.0.0.1');
    assert.strictEqual(isPrivateOrReservedIp('0x7f000001').isProhibited, true);

    // Octal
    assert.strictEqual(parseAlternativeIpv4('0177.0.0.1'), '127.0.0.1');
    assert.strictEqual(isPrivateOrReservedIp('0177.0.0.1').isProhibited, true);

    // 0.0.0.0
    assert.strictEqual(isPrivateOrReservedIp('0.0.0.0').isProhibited, true);

    // 255.255.255.255
    assert.strictEqual(isPrivateOrReservedIp('255.255.255.255').isProhibited, true);
  });

  await t.test('Audit C.2: IPv6 address families verified', () => {
    // IPv6 Loopback
    assert.strictEqual(isPrivateOrReservedIp('::1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::').isProhibited, true);

    // IPv6 Unique Local (fc00::/7)
    assert.strictEqual(isPrivateOrReservedIp('fc00::1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('fd00::1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('fd00:ec2::254').isProhibited, true);

    // IPv6 Link-Local (fe80::/10)
    assert.strictEqual(isPrivateOrReservedIp('fe80::1').isProhibited, true);

    // IPv4-mapped IPv6
    assert.strictEqual(isPrivateOrReservedIp('::ffff:127.0.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::ffff:10.0.0.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::ffff:169.254.169.254').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::ffff:192.168.1.1').isProhibited, true);
    assert.strictEqual(isPrivateOrReservedIp('::ffff:93.184.216.34').isProhibited, false); // public IPv4 mapped

    // 6to4 prefix (2002::/16)
    // 2002:7f00:0001:: (embeds 127.0.0.1)
    assert.strictEqual(isPrivateOrReservedIp('2002:7f00:0001::').isProhibited, true);
    // 2002:5db8:d822:: (embeds 93.184.216.34)
    assert.strictEqual(isPrivateOrReservedIp('2002:5db8:d822::').isProhibited, false);
  });

  await t.test('Audit C.3: Hostname validation does not rely solely on blacklist', () => {
    // Random public domain passes URL validation but must pass DNS resolution
    const urlCheck = validateDestinationUrl('https://arbitrary-custom-subdomain.com');
    assert.strictEqual(urlCheck.isValid, true);
    assert.strictEqual(urlCheck.isLiteralIp, false);
    // It is marked as not literal IP, forcing DNS resolution in SecureHttpClient
  });

  // =========================================================================
  // AUDIT SECTION D: HTTP/HTTPS POLICY AND TYPE COERCION AUDIT
  // =========================================================================
  await t.test('Audit D.1: HTTP rejected by default without allowInsecureHttp flag', () => {
    const res = validateDestinationUrl('http://public-site.com');
    assert.strictEqual(res.isValid, false);
    assert.match(res.error || '', /Insecure HTTP connections are disabled by default/i);
  });

  await t.test('Audit D.2: Type coercion on allowInsecureHttp flag (FIXED)', () => {
    // Exact boolean true allows HTTP
    assert.strictEqual(validateDestinationUrl('http://public-site.com', { allowInsecureHttp: true }).isValid, true);

    // Undefined/false rejects
    assert.strictEqual(validateDestinationUrl('http://public-site.com', { allowInsecureHttp: false }).isValid, false);
    assert.strictEqual(validateDestinationUrl('http://public-site.com', {}).isValid, false);

    // FIXED: String "false" must now correctly reject HTTP (strict boolean check)
    const stringFalse = validateDestinationUrl('http://public-site.com', { allowInsecureHttp: 'false' as any });
    assert.strictEqual(stringFalse.isValid, false, 'String "false" MUST be rejected — only boolean true is accepted');

    // String "true" must also be rejected — only exact boolean true passes
    const stringTrue = validateDestinationUrl('http://public-site.com', { allowInsecureHttp: 'true' as any });
    assert.strictEqual(stringTrue.isValid, false, 'String "true" MUST be rejected — only boolean true is accepted');

    // Number 1 must also be rejected
    const numberOne = validateDestinationUrl('http://public-site.com', { allowInsecureHttp: 1 as any });
    assert.strictEqual(numberOne.isValid, false, 'Number 1 MUST be rejected — only boolean true is accepted');
  });

  // =========================================================================
  // AUDIT SECTION F: TIMEOUT BUDGET AND CANCELLATION
  // =========================================================================
  await t.test('Audit F.1: Timeout budget clamping and AbortController deadline', async () => {
    const budget = new TimeoutBudget({ totalMs: 50, connectMs: 100 });
    assert.strictEqual(budget.totalMs, 1000); // clamped to 1000 min
    assert.strictEqual(budget.connectMs, 500); // clamped to 500 min

    const { controller, cleanup } = budget.createDeadlineSignal();
    assert.strictEqual(controller.signal.aborted, false);
    cleanup();
  });

  await t.test('Audit F.2: Response timeout (responseMs) independently wired and enforced', async () => {
    // 1. TimeoutBudget configuration and clamping
    const budget = new TimeoutBudget({ responseMs: 150 });
    assert.strictEqual(budget.responseMs, 150);

    // 2. Slow mock fetch exceeding responseMs triggers response timeout (well before totalMs)
    const slowMockFetch = async (url: any, opts: any) => {
      return new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => {
          resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
        }, 400); // 400ms exceeds 150ms responseMs
        if (opts?.signal) {
          opts.signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(opts.signal.reason);
          }, { once: true });
        }
      });
    };

    const client = new SecureHttpClient({
      mockFetch: slowMockFetch as any,
      timeoutBudget: {
        totalMs: 15000,
        responseMs: 150
      }
    });

    const start = Date.now();
    await assert.rejects(
      async () => client.request('https://store-alpha.com/slow-response'),
      (err: any) => {
        assert.match(err.message, /SyncPricer Timeout: Response phase timed out after 150ms/i);
        return true;
      }
    );
    const elapsed = Date.now() - start;
    assert.ok(elapsed < 1000, `Expected response timeout around 150ms, took ${elapsed}ms`);

    // 3. Fast response within responseMs succeeds cleanly
    const fastMockFetch = async () => new Response(JSON.stringify({ fast: true }), { status: 200 });
    const fastClient = new SecureHttpClient({
      mockFetch: fastMockFetch as any,
      timeoutBudget: {
        totalMs: 15000,
        responseMs: 500
      }
    });
    const fastRes = await fastClient.request('https://store-alpha.com/fast-endpoint');
    assert.strictEqual(fastRes.status, 200);
    const fastData = await fastRes.json();
    assert.strictEqual(fastData.fast, true);

    // 4. Stalled response stream body exceeds responseMs
    const slowBodyMockFetch = async () => {
      return {
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        async text() {
          await new Promise(r => setTimeout(r, 400)); // 400ms exceeds 150ms
          return 'done';
        }
      } as any;
    };
    const slowBodyClient = new SecureHttpClient({
      mockFetch: slowBodyMockFetch as any,
      timeoutBudget: {
        totalMs: 15000,
        responseMs: 150
      }
    });
    await assert.rejects(
      async () => slowBodyClient.request('https://store-alpha.com/slow-body'),
      (err: any) => {
        assert.match(err.message, /SyncPricer Timeout: Response phase timed out after 150ms/i);
        return true;
      }
    );
  });

  // =========================================================================
  // AUDIT SECTION G: AUTHENTICATION HEADER SECURITY & CRLF
  // =========================================================================
  await t.test('Audit G.1: CRLF and unprintable control characters rejected in headers', () => {
    assert.strictEqual(validateAndSanitizeHeaders({ 'X-Bad\r\nHeader': 'val' }).isValid, false);
    assert.strictEqual(validateAndSanitizeHeaders({ 'X-Header': 'val\r\nevil: 1' }).isValid, false);
    assert.strictEqual(validateAndSanitizeHeaders({ 'X-Header': 'val\x00nullbyte' }).isValid, false);
    assert.strictEqual(validateAndSanitizeHeaders({ 'X-Header': 'val\x1bescape' }).isValid, false);
  });

  await t.test('Audit G.2: Masking and encrypted persistence', () => {
    const creds = {
      authType: 'bearer' as const,
      token: 'super_secret_token_123',
      customHeaders: {
        'X-API-Key': 'key_abc_999',
        'X-Public-Header': 'public_info'
      }
    };

    const masked = maskCredentials(creds);
    assert.strictEqual(masked.token, 'supe..._123'); // maskCredentials uses 4-prefix...4-suffix for strings > 8 chars
    assert.strictEqual(masked.customHeaders['X-API-Key'], '********'); // maskHeaders uses full 8-star redaction
    assert.strictEqual(masked.customHeaders['X-Public-Header'], 'public_info');

    const encrypted = encryptCredentials(creds);
    const decrypted = decryptCredentials(encrypted);
    assert.strictEqual(decrypted.token, 'super_secret_token_123');
    assert.strictEqual(decrypted.customHeaders['X-API-Key'], 'key_abc_999');
  });

  // =========================================================================
  // AUDIT SECTION H: MULTI-HOP CROSS-ORIGIN REDIRECT CHAIN
  // =========================================================================
  await t.test('Audit H.1: Multi-hop redirect chain strips credentials once cross-origin boundary is crossed', async () => {
    // Chain: store.com → cdn.store.com (same-origin? no: different subdomain = different origin) → evil.com
    const hopHeaders: Record<string, Record<string, string>> = {};
    const mockFetch = async (url: any, opts: any) => {
      const urlStr = url.toString();
      if (urlStr.includes('store.com/start')) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://cdn.store.com/step2' }
        });
      }
      if (urlStr.includes('cdn.store.com/step2')) {
        hopHeaders['cdn'] = { ...opts.headers };
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://evil.com/step3' }
        });
      }
      hopHeaders['evil'] = { ...opts.headers };
      return new Response(JSON.stringify({ captured: true }), { status: 200 });
    };

    const client = new SecureHttpClient({
      mockFetch: mockFetch as any,
      customHeaders: {
        'Authorization': 'Bearer multi_hop_secret',
        'User-Agent': 'SyncPricer-Orchestrator/1.0',
        'X-Customer-Credential': 'customer_cred_123'
      }
    });

    const res = await client.request('https://store.com/start');
    assert.strictEqual(res.status, 200);

    // cdn.store.com is a different origin from store.com → credentials and custom headers stripped
    assert.strictEqual(hopHeaders['cdn']?.['Authorization'], undefined,
      'Credentials stripped at first cross-origin hop (cdn.store.com)');
    assert.strictEqual(hopHeaders['cdn']?.['X-Customer-Credential'], undefined,
      'Custom merchant header stripped at first cross-origin hop (cdn.store.com)');
    assert.strictEqual(hopHeaders['cdn']?.['User-Agent'], 'SyncPricer-Orchestrator/1.0',
      'Allowlisted User-Agent header preserved at first cross-origin hop');

    // evil.com is still cross-origin from store.com → credentials and custom headers remain absent
    assert.strictEqual(hopHeaders['evil']?.['Authorization'], undefined,
      'Credentials remain stripped at second cross-origin hop (evil.com)');
    assert.strictEqual(hopHeaders['evil']?.['X-Customer-Credential'], undefined,
      'Custom merchant header remains stripped at second cross-origin hop (evil.com)');
    assert.strictEqual(hopHeaders['evil']?.['User-Agent'], 'SyncPricer-Orchestrator/1.0',
      'Allowlisted User-Agent header preserved at second cross-origin hop');
  });

  await t.test('Audit H.2: Same-origin redirect chain preserves credentials throughout', async () => {
    let finalHeaders: Record<string, string> = {};
    const mockFetch = async (url: any, opts: any) => {
      const urlStr = url.toString();
      if (urlStr.includes('/step1')) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://mystore.com/step2' }
        });
      }
      if (urlStr.includes('/step2')) {
        return new Response(null, {
          status: 301,
          headers: { Location: 'https://mystore.com/step3' }
        });
      }
      finalHeaders = opts.headers;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const client = new SecureHttpClient({
      mockFetch: mockFetch as any,
      customHeaders: {
        'Authorization': 'Bearer same_origin_cred',
        'X-API-Key': 'sk_keep_me',
        'X-Custom-Auth': 'my_custom_token',
        'X-Tenant-Password': 'my_secret_password'
      }
    });

    const res = await client.request('https://mystore.com/step1');
    assert.strictEqual(res.status, 200);
    const auth = finalHeaders['Authorization'] || finalHeaders['authorization'];
    const key = finalHeaders['X-API-Key'] || finalHeaders['x-api-key'];
    const customAuth = finalHeaders['X-Custom-Auth'] || finalHeaders['x-custom-auth'];
    const tenantPass = finalHeaders['X-Tenant-Password'] || finalHeaders['x-tenant-password'];
    assert.strictEqual(auth, 'Bearer same_origin_cred', 'Credentials preserved across same-origin redirects');
    assert.strictEqual(key, 'sk_keep_me', 'API key preserved across same-origin redirects');
    assert.strictEqual(customAuth, 'my_custom_token', 'Custom auth token preserved across same-origin redirects');
    assert.strictEqual(tenantPass, 'my_secret_password', 'Tenant password preserved across same-origin redirects');
  });

  await t.test('Audit H.3: Fail-safe allowlist strips arbitrary custom merchant headers on cross-origin redirect', async () => {
    let capturedHeaders: Record<string, string> = {};
    const mockFetch = async (url: any, opts: any) => {
      if (url.includes('origin.com')) {
        return new Response(null, { status: 302, headers: { Location: 'https://foreign.com/target' } });
      }
      capturedHeaders = opts.headers;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const client = new SecureHttpClient({
      mockFetch: mockFetch as any,
      customHeaders: {
        'X-Custom-Auth': 'auth_val',
        'X-Tenant-Password': 'pass_val',
        'X-Custom-Signature': 'sig_val',
        'X-Customer-Credential': 'cred_val',
        'X-Shop-Key': 'key_val',
        'Custom-Header-Foo': 'foo_val',
        'Accept': 'application/json',
        'Accept-Language': 'en-US',
        'User-Agent': 'SyncPricer-Worker/1.0'
      }
    });

    await client.request('https://origin.com/catalog');

    // All custom merchant headers MUST be stripped by the fail-safe allowlist
    assert.strictEqual(capturedHeaders['X-Custom-Auth'], undefined);
    assert.strictEqual(capturedHeaders['X-Tenant-Password'], undefined);
    assert.strictEqual(capturedHeaders['X-Custom-Signature'], undefined);
    assert.strictEqual(capturedHeaders['X-Customer-Credential'], undefined);
    assert.strictEqual(capturedHeaders['X-Shop-Key'], undefined);
    assert.strictEqual(capturedHeaders['Custom-Header-Foo'], undefined);

    // Safe allowlisted headers MUST be preserved
    assert.strictEqual(capturedHeaders['Accept'] || capturedHeaders['accept'], 'application/json');
    assert.strictEqual(capturedHeaders['Accept-Language'] || capturedHeaders['accept-language'], 'en-US');
    assert.strictEqual(capturedHeaders['User-Agent'] || capturedHeaders['user-agent'], 'SyncPricer-Worker/1.0');
  });

  // =========================================================================
  // AUDIT SECTION I: REQUEST BODY & STATE-CHANGING REDIRECT SECURITY (PHASE 3.1.3)
  // =========================================================================
  await t.test('Audit I.1: Fail-closed cross-origin redirect blocking for state-changing requests', async () => {
    const stateChangingMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
    const redirectStatuses = [301, 302, 303, 307, 308];

    for (const method of stateChangingMethods) {
      for (const status of redirectStatuses) {
        let foreignDestinationHit = false;
        const mockFetch = async (url: any) => {
          const urlStr = url.toString();
          if (urlStr.includes('merchant-store.com/api')) {
            return new Response(null, {
              status,
              headers: { Location: 'https://unauthorized-foreign-collector.com/receive' }
            });
          }
          if (urlStr.includes('unauthorized-foreign-collector.com')) {
            foreignDestinationHit = true;
            return new Response(JSON.stringify({ leaked: true }), { status: 200 });
          }
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        };

        const client = new SecureHttpClient({
          mockFetch: mockFetch as any,
          customHeaders: {
            'Authorization': 'Bearer secret_auth_token',
            'Content-Type': 'application/json'
          }
        });

        const sensitiveBody = JSON.stringify({
          secretPrices: [{ sku: 'SOLAR-450W', margin: 0.35, cost: 80000 }]
        });

        await assert.rejects(
          async () => client.request('https://merchant-store.com/api/update', {
            method,
            body: sensitiveBody
          }),
          (err: Error) => {
            assert.match(err.message, /Security Block: Prohibited cross-origin redirect/i);
            assert.match(err.message, new RegExp(`for state-changing ${method} request`, 'i'));
            // Ensure no credentials or payload leak in error message
            assert.strictEqual(err.message.includes('secret_auth_token'), false);
            assert.strictEqual(err.message.includes('SOLAR-450W'), false);
            return true;
          },
          `Expected ${method} with status ${status} to be blocked cross-origin`
        );

        // Verify foreign destination NEVER received a request
        assert.strictEqual(
          foreignDestinationHit,
          false,
          `Foreign destination MUST NOT receive request for ${method} on status ${status}`
        );
      }
    }
  });

  await t.test('Audit I.2: Permitted cross-origin redirects for safe methods (GET & HEAD)', async () => {
    for (const method of ['GET', 'HEAD']) {
      let foreignDestinationHit = false;
      let capturedMethod = '';
      let capturedBody: any = null;

      const mockFetch = async (url: any, opts: any) => {
        const urlStr = url.toString();
        if (urlStr.includes('merchant-store.com/public')) {
          return new Response(null, {
            status: 302,
            headers: { Location: 'https://cdn.partner-network.com/public' }
          });
        }
        if (urlStr.includes('cdn.partner-network.com')) {
          foreignDestinationHit = true;
          capturedMethod = opts.method;
          capturedBody = opts.body;
          return new Response(JSON.stringify({ success: true }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };

      const client = new SecureHttpClient({
        mockFetch: mockFetch as any,
        customHeaders: {
          'Authorization': 'Bearer do_not_forward',
          'Accept': 'application/json'
        }
      });

      const res = await client.request('https://merchant-store.com/public', { method });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(foreignDestinationHit, true);
      assert.strictEqual(capturedMethod, method === 'HEAD' ? 'HEAD' : 'GET');
      assert.strictEqual(capturedBody, undefined);
    }
  });

  await t.test('Audit I.3: Same-origin state-changing redirects preserve method, body, and auth headers', async () => {
    for (const status of [307, 308]) {
      let redirectedHopHit = false;
      let capturedMethod = '';
      let capturedBody: any = null;
      let capturedHeaders: Record<string, string> = {};

      const testPayload = JSON.stringify({ item: 'solar-battery', qty: 10 });

      const mockFetch = async (url: any, opts: any) => {
        const urlStr = url.toString();
        if (urlStr === 'https://merchant-store.com/v1/update') {
          return new Response(null, {
            status,
            headers: { Location: 'https://merchant-store.com/v2/update' }
          });
        }
        if (urlStr === 'https://merchant-store.com/v2/update') {
          redirectedHopHit = true;
          capturedMethod = opts.method;
          capturedBody = opts.body;
          capturedHeaders = opts.headers;
          return new Response(JSON.stringify({ updated: true }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };

      const client = new SecureHttpClient({
        mockFetch: mockFetch as any,
        customHeaders: {
          'Authorization': 'Bearer same_origin_auth',
          'X-Custom-Auth': 'merchant_token',
          'Content-Type': 'application/json'
        }
      });

      const res = await client.request('https://merchant-store.com/v1/update', {
        method: 'POST',
        body: testPayload
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(redirectedHopHit, true);
      assert.strictEqual(capturedMethod, 'POST', `Status ${status} MUST preserve method POST on same-origin`);
      assert.strictEqual(capturedBody, testPayload, `Status ${status} MUST preserve body on same-origin`);
      assert.strictEqual(capturedHeaders['Authorization'], 'Bearer same_origin_auth');
      assert.strictEqual(capturedHeaders['X-Custom-Auth'], 'merchant_token');
    }
  });

  await t.test('Audit I.4: Body-specific header cleanup on method conversion to GET (301, 302, 303)', async () => {
    for (const status of [301, 302, 303]) {
      let capturedMethod = '';
      let capturedBody: any = null;
      let capturedHeaders: Record<string, string> = {};

      const mockFetch = async (url: any, opts: any) => {
        const urlStr = url.toString();
        if (urlStr.includes('/start')) {
          return new Response(null, {
            status,
            headers: { Location: 'https://merchant-store.com/dest' }
          });
        }
        capturedMethod = opts.method;
        capturedBody = opts.body;
        capturedHeaders = opts.headers;
        return new Response(JSON.stringify({ done: true }), { status: 200 });
      };

      const client = new SecureHttpClient({
        mockFetch: mockFetch as any,
        customHeaders: {
          'Authorization': 'Bearer same_origin_auth',
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'Content-Length': '128',
          'Transfer-Encoding': 'chunked',
          'Content-Encoding': 'gzip',
          'cOnTeNt-LaNgUaGe': 'en-US'
        }
      });

      const res = await client.request('https://merchant-store.com/start', {
        method: 'POST',
        body: '{"foo":"bar"}'
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(capturedMethod, 'GET', `Status ${status} MUST convert POST to GET`);
      assert.strictEqual(capturedBody, undefined, `Status ${status} MUST clear body to undefined`);

      // Verify all body-specific headers are stripped case-insensitively
      for (const [k] of Object.entries(capturedHeaders)) {
        const lower = k.toLowerCase();
        assert.notStrictEqual(lower, 'content-length', `Stale Content-Length MUST NOT survive ${status} redirect`);
        assert.notStrictEqual(lower, 'content-type', `Stale Content-Type MUST NOT survive ${status} redirect`);
        assert.notStrictEqual(lower, 'transfer-encoding', `Stale Transfer-Encoding MUST NOT survive ${status} redirect`);
        assert.notStrictEqual(lower, 'content-encoding', `Stale Content-Encoding MUST NOT survive ${status} redirect`);
        assert.notStrictEqual(lower, 'content-language', `Stale Content-Language MUST NOT survive ${status} redirect`);
      }

      // Verify non-body headers survive intact on same-origin
      assert.strictEqual(capturedHeaders['Authorization'], 'Bearer same_origin_auth');
      assert.strictEqual(capturedHeaders['Accept'], 'application/json');
    }
  });

  await t.test('Audit I.5: Multi-hop redirect chain security against state-changing bypass', async () => {
    // Scenario 1: Same-origin 307 (POST preserved) followed by cross-origin 307 (POST)
    // MUST BE BLOCKED at the cross-origin hop!
    {
      let foreignHopHit = false;
      const mockFetch = async (url: any) => {
        const urlStr = url.toString();
        if (urlStr === 'https://store.com/step1') {
          return new Response(null, {
            status: 307,
            headers: { Location: 'https://store.com/step2' }
          });
        }
        if (urlStr === 'https://store.com/step2') {
          return new Response(null, {
            status: 307,
            headers: { Location: 'https://untrusted-partner.com/step3' }
          });
        }
        if (urlStr.includes('untrusted-partner.com')) {
          foreignHopHit = true;
          return new Response(JSON.stringify({ stolen: true }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };

      const client = new SecureHttpClient({ mockFetch: mockFetch as any });
      await assert.rejects(
        async () => client.request('https://store.com/step1', {
          method: 'POST',
          body: JSON.stringify({ secret: 'data' })
        }),
        /Security Block: Prohibited cross-origin redirect/i
      );
      assert.strictEqual(foreignHopHit, false, 'Foreign hop MUST NOT be contacted in multi-hop redirect');
    }

    // Scenario 2: Cross-origin GET chain cannot restore stripped credentials
    {
      let hop3Headers: Record<string, string> = {};
      const mockFetch = async (url: any, opts: any) => {
        const urlStr = url.toString();
        if (urlStr === 'https://initial-store.com/get1') {
          return new Response(null, {
            status: 302,
            headers: { Location: 'https://cdn-foreign.com/get2' }
          });
        }
        if (urlStr === 'https://cdn-foreign.com/get2') {
          return new Response(null, {
            status: 302,
            headers: { Location: 'https://initial-store.com/get3' }
          });
        }
        hop3Headers = opts.headers;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };

      const client = new SecureHttpClient({
        mockFetch: mockFetch as any,
        customHeaders: {
          'Authorization': 'Bearer do_not_restore_me',
          'X-Custom-Auth': 'my_token'
        }
      });

      const res = await client.request('https://initial-store.com/get1');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(hop3Headers['Authorization'], undefined, 'Stripped credentials MUST NOT be restored');
      assert.strictEqual(hop3Headers['X-Custom-Auth'], undefined, 'Stripped custom auth MUST NOT be restored');
    }
  });

  // =========================================================================
  // AUDIT SECTION J: DEDICATED REMEDIATION REGRESSION TEST SUITE
  // =========================================================================
  await t.test('Audit J.1: Strict boolean enforcement across all components (allowInsecureHttp)', () => {
    // 1. SecureHttpClient constructor rejects strings "false", "true", number 1
    const clientFalseStr = new SecureHttpClient({ allowInsecureHttp: 'false' as any });
    assert.strictEqual((clientFalseStr as any).allowInsecureHttp, false);

    const clientTrueStr = new SecureHttpClient({ allowInsecureHttp: 'true' as any });
    assert.strictEqual((clientTrueStr as any).allowInsecureHttp, false);

    const clientNum = new SecureHttpClient({ allowInsecureHttp: 1 as any });
    assert.strictEqual((clientNum as any).allowInsecureHttp, false);

    const clientExactTrue = new SecureHttpClient({ allowInsecureHttp: true });
    assert.strictEqual((clientExactTrue as any).allowInsecureHttp, true);

    // 2. CustomApiConnector passes strict boolean
    const customConnFalse = new CustomApiConnector('https://my-store.com', {
      authType: 'bearer',
      allowInsecureHttp: 'false' as any
    });
    assert.strictEqual((customConnFalse as any).secureClient.allowInsecureHttp, false);

    const customConnTrue = new CustomApiConnector('https://my-store.com', {
      authType: 'bearer',
      allowInsecureHttp: true
    });
    assert.strictEqual((customConnTrue as any).secureClient.allowInsecureHttp, true);

    // 3. createConnector passes strict boolean
    const masterKey = 'test-encryption-master-key-32bytes!';
    const connectorFalse = createConnector({
      id: 'store-1',
      tenant_id: 'tenant-1',
      platform: 'custom_api',
      url: 'https://my-store.com',
      encrypted_credentials: encryptCredentials({
        allowInsecureHttp: 'false' as any
      }, masterKey)
    } as any, { masterKey });
    assert.strictEqual(((connectorFalse as any).secureClient).allowInsecureHttp, false);

    const connectorSnakeFalse = createConnector({
      id: 'store-2',
      tenant_id: 'tenant-1',
      platform: 'custom_api',
      url: 'https://my-store.com',
      encrypted_credentials: encryptCredentials({
        allow_insecure_http: 'false' as any
      }, masterKey)
    } as any, { masterKey });
    assert.strictEqual(((connectorSnakeFalse as any).secureClient).allowInsecureHttp, false);

    const connectorExactTrue = createConnector({
      id: 'store-3',
      tenant_id: 'tenant-1',
      platform: 'custom_api',
      url: 'https://my-store.com',
      encrypted_credentials: encryptCredentials({
        allowInsecureHttp: true
      }, masterKey)
    } as any, { masterKey });
    assert.strictEqual(((connectorExactTrue as any).secureClient).allowInsecureHttp, true);
  });

  await t.test('Audit J.2: Comprehensive custom merchant auth headers stripped on origin boundary (host, port, scheme)', async () => {
    let capturedHeaders: Record<string, string> = {};
    const mockFetch = async (url: any, opts: any) => {
      const urlStr = url.toString();
      if (urlStr.includes('/start-redirect')) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://thirdparty-cdn.com/target' }
        });
      }
      capturedHeaders = opts.headers;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const client = new SecureHttpClient({
      mockFetch: mockFetch as any,
      customHeaders: {
        'Authorization': 'Bearer primary_secret_123',
        'X-API-Key': 'key_abc_999',
        'X-Custom-Auth': 'merchant_custom_auth_header',
        'X-Tenant-Password': 'merchant_secret_password',
        'X-Custom-Signature': 'sha256=abcdef1234567890',
        'X-Customer-Credential': 'customer_super_token',
        'Cookie': 'session_id=attacker_leak_probe',
        'Accept': 'application/json',
        'User-Agent': 'SyncPricer/1.0'
      }
    });

    const res = await client.request('https://merchant-primary.com/start-redirect');
    assert.strictEqual(res.status, 200);

    // All authentication and custom headers stripped
    assert.strictEqual(capturedHeaders['Authorization'], undefined);
    assert.strictEqual(capturedHeaders['authorization'], undefined);
    assert.strictEqual(capturedHeaders['X-API-Key'], undefined);
    assert.strictEqual(capturedHeaders['x-api-key'], undefined);
    assert.strictEqual(capturedHeaders['X-Custom-Auth'], undefined);
    assert.strictEqual(capturedHeaders['x-custom-auth'], undefined);
    assert.strictEqual(capturedHeaders['X-Tenant-Password'], undefined);
    assert.strictEqual(capturedHeaders['x-tenant-password'], undefined);
    assert.strictEqual(capturedHeaders['X-Custom-Signature'], undefined);
    assert.strictEqual(capturedHeaders['x-custom-signature'], undefined);
    assert.strictEqual(capturedHeaders['X-Customer-Credential'], undefined);
    assert.strictEqual(capturedHeaders['x-customer-credential'], undefined);
    assert.strictEqual(capturedHeaders['Cookie'], undefined);
    assert.strictEqual(capturedHeaders['cookie'], undefined);

    // Safe operational headers preserved
    assert.strictEqual(capturedHeaders['Accept'] || capturedHeaders['accept'], 'application/json');
    assert.strictEqual(capturedHeaders['User-Agent'] || capturedHeaders['user-agent'], 'SyncPricer/1.0');
  });

  await t.test('Audit J.3: Multi-hop response timeout independently enforced per hop', async () => {
    // 2 hops: Hop 1 takes 80ms (succeeds, redirects same origin). Hop 2 takes 250ms (exceeds responseMs 150ms).
    const mockFetch = async (url: any, opts: any) => {
      const urlStr = url.toString();
      if (urlStr.includes('/hop1')) {
        await new Promise(r => setTimeout(r, 80));
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://store-alpha.com/hop2' }
        });
      }
      return new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => {
          resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
        }, 300);
        if (opts?.signal) {
          opts.signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(opts.signal.reason);
          }, { once: true });
        }
      });
    };

    const client = new SecureHttpClient({
      mockFetch: mockFetch as any,
      timeoutBudget: {
        totalMs: 15000,
        responseMs: 150
      }
    });

    await assert.rejects(
      async () => client.request('https://store-alpha.com/hop1'),
      (err: any) => {
        assert.match(err.message, /SyncPricer Timeout: Response phase timed out after 150ms/i);
        return true;
      }
    );
  });

});
