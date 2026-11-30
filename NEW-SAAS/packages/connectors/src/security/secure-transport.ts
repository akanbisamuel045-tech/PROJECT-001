import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { isPrivateOrReservedIp } from './ip-validator.ts';
import { validateDestinationUrl } from './url-validator.ts';
import { DnsValidator } from './dns-validator.ts';
import { validateAndSanitizeHeaders } from './header-validator.ts';
import { TimeoutBudget, type TimeoutBudgetConfig } from './timeout-budget.ts';

/**
 * Safe allowlist of standard HTTP request headers that may be forwarded
 * across origin boundaries during an HTTP redirect.
 *
 * FAIL-SAFE SECURITY PRINCIPLE:
 * Rather than attempting to maintain an exhaustive blocklist of potential credential
 * or authentication header names (which inevitably fails for custom merchant headers such as
 * 'X-Custom-Auth', 'X-Tenant-Password', 'X-Custom-Signature', 'X-Customer-Credential', etc.),
 * SyncPricer enforces a strict allowlist. When an outbound redirect crosses origins
 * (hostname, port, or protocol change), ONLY headers explicitly present in this safe
 * allowlist are preserved. All other headers — including ALL custom 'X-*' headers,
 * merchant authentication tokens, cookies, and credentials — are stripped by default.
 * Body-specific headers (Content-Length, Content-Type) are excluded because cross-origin
 * redirects are strictly prohibited for body-bearing requests.
 */
const CROSS_ORIGIN_ALLOWED_HEADERS = new Set([
  'accept',
  'accept-encoding',
  'accept-language',
  'user-agent',
  'cache-control',
  'pragma'
]);

/**
 * Body-specific HTTP headers that must be purged whenever a request body
 * is discarded or when a request method is converted to GET/HEAD.
 * Removal is case-insensitive.
 */
const BODY_SPECIFIC_HEADERS = new Set([
  'content-length',
  'content-type',
  'content-encoding',
  'content-language',
  'content-location',
  'content-range',
  'transfer-encoding'
]);

/**
 * Removes body-specific headers from a headers dictionary case-insensitively.
 */
function removeBodySpecificHeaders(headers: Record<string, string>): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!BODY_SPECIFIC_HEADERS.has(key.toLowerCase())) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

/**
 * Filters request headers for a cross-origin redirect hop.
 * Enforces a strict, fail-safe allowlist: only known-safe standard operational
 * headers are forwarded. All custom headers, authentication tokens, credentials,
 * and cookies are stripped by default.
 */
function filterHeadersForCrossOriginRedirect(headers: Record<string, string>): Record<string, string> {
  const allowed: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (CROSS_ORIGIN_ALLOWED_HEADERS.has(name.toLowerCase())) {
      allowed[name] = value;
    }
  }
  return allowed;
}

export interface SecureTransportOptions {
  allowInsecureHttp?: boolean;
  timeoutBudget?: TimeoutBudget | TimeoutBudgetConfig;
  maxRedirects?: number;
  customHeaders?: Record<string, string>;
  dnsValidator?: DnsValidator;
  /** Optional mocked fetch function for hermetic test execution */
  mockFetch?: typeof fetch;
}

export interface SecureResponse {
  status: number;
  statusText: string;
  ok: boolean;
  headers: Headers;
  url: string;
  text(): Promise<string>;
  json(): Promise<any>;
}

/**
 * Creates a pinned DNS lookup function for Node.js http/https agents.
 * Guarantees that the underlying TCP socket connects exclusively to the
 * pre-validated, pre-resolved public IP address, preventing DNS rebinding.
 */
function createPinnedLookup(pinnedIp: string) {
  const family = net.isIPv6(pinnedIp) ? 6 : 4;
  return function pinnedLookup(
    _hostname: string,
    options: any,
    callback: (err: Error | null, address: any, family?: number) => void
  ) {
    if (options && options.all) {
      callback(null, [{ address: pinnedIp, family }]);
    } else {
      callback(null, pinnedIp, family);
    }
  };
}

/**
 * SyncPricer UCWIF Secure Outbound HTTP Transport
 * Enforces URL validation, DNS IP validation, DNS rebinding pinning,
 * recursive redirect validation, CRLF header sanitization, and timeout budgets.
 */
export class SecureHttpClient {
  private allowInsecureHttp: boolean;
  private timeoutBudget: TimeoutBudget;
  private maxRedirects: number;
  private defaultHeaders: Record<string, string>;
  private dnsValidator: DnsValidator;
  private isDnsValidatorExplicit: boolean;
  private mockFetch?: typeof fetch;

  constructor(options: SecureTransportOptions = {}) {
    this.allowInsecureHttp = options.allowInsecureHttp === true;
    this.timeoutBudget = options.timeoutBudget instanceof TimeoutBudget
      ? options.timeoutBudget
      : new TimeoutBudget(options.timeoutBudget);
    this.maxRedirects = options.maxRedirects ?? 5;
    this.defaultHeaders = options.customHeaders || {};
    this.isDnsValidatorExplicit = !!options.dnsValidator;
    this.dnsValidator = options.dnsValidator || new DnsValidator();
    this.mockFetch = options.mockFetch;
  }

  /**
   * Executes a secure outbound HTTP request with comprehensive SSRF protection.
   */
  async request(targetUrl: string | URL, init: RequestInit = {}): Promise<SecureResponse> {
    const rawUrl = typeof targetUrl === 'string' ? targetUrl : targetUrl.toString();
    const visitedUrls = new Set<string>();
    const initialOrigin = new URL(rawUrl).origin;

    let currentUrl = rawUrl;
    let currentMethod = (init.method || 'GET').toUpperCase();
    let currentBody = init.body;
    let redirectCount = 0;

    // Header validation & sanitization
    const mergedHeaders = {
      ...this.defaultHeaders,
      ...((init.headers as Record<string, string>) || {})
    };
    const headerCheck = validateAndSanitizeHeaders(mergedHeaders);
    if (!headerCheck.isValid) {
      throw new Error(`Security Exception: ${headerCheck.error}`);
    }
    // Mutable — may be narrowed on cross-origin redirects
    let currentHeaders = { ...(headerCheck.sanitizedHeaders || {}) };

    // Create deadline controller for entire request + redirect chain
    const { controller, cleanup } = this.timeoutBudget.createDeadlineSignal(init.signal as any);

    try {
      while (true) {
        // 1. URL Validation
        const urlValidation = validateDestinationUrl(currentUrl, {
          allowInsecureHttp: this.allowInsecureHttp
        });
        if (!urlValidation.isValid || !urlValidation.normalizedUrl || !urlValidation.hostname) {
          throw new Error(`SSRF Blocked: ${urlValidation.error}`);
        }

        const parsedUrl = urlValidation.normalizedUrl;
        visitedUrls.add(parsedUrl.href);

        // 2. DNS Resolution & IP Range Validation (Rebinding Prevention)
        let pinnedIp: string;
        if (!this.mockFetch || this.isDnsValidatorExplicit) {
          const dnsResult = await this.dnsValidator.resolveAndValidate(
            urlValidation.hostname,
            this.timeoutBudget.dnsMs
          );
          if (!dnsResult.isValid || !dnsResult.pinnedIp) {
            throw new Error(`SSRF Blocked: ${dnsResult.error}`);
          }
          pinnedIp = dnsResult.pinnedIp;
        } else {
          // In mocked test environments without explicit DNS validator,
          // validate IP literals and reserved ranges directly
          if (net.isIP(urlValidation.hostname)) {
            const ipCheck = isPrivateOrReservedIp(urlValidation.hostname);
            if (ipCheck.isProhibited) {
              throw new Error(`SSRF Blocked: Destination IP is prohibited (${urlValidation.hostname}): ${ipCheck.reason}`);
            }
            pinnedIp = ipCheck.canonicalIp || urlValidation.hostname;
          } else {
            pinnedIp = '93.184.216.34'; // Safe public placeholder IP
          }
        }

        // 3. Dispatch Request with per-hop response phase timeout (responseMs)
        const { controller: hopController, cleanup: cleanupHop } = this.timeoutBudget.createResponseSignal(controller.signal);

        const hopAbortPromise = new Promise<never>((_, reject) => {
          if (hopController.signal.aborted) {
            reject(hopController.signal.reason);
          } else {
            hopController.signal.addEventListener('abort', () => {
              reject(hopController.signal.reason);
            }, { once: true });
          }
        });

        let response: { status: number; statusText: string; headers: Headers; bodyText: string; parsedData?: any };

        try {
          if (this.mockFetch) {
            // In mocked environments (unit tests), delegate to mockFetch after SSRF validation
            const res = await Promise.race([
              this.mockFetch(parsedUrl.toString(), {
                ...init,
                method: currentMethod,
                headers: currentHeaders,
                body: currentBody as any,
                signal: hopController.signal,
                redirect: 'manual'
              }),
              hopAbortPromise
            ]);
            let bodyText = '';
            let parsedData: any = undefined;
            if (typeof res.text === 'function') {
              bodyText = await Promise.race([res.text(), hopAbortPromise]);
            }
            if (typeof res.json === 'function') {
              try {
                parsedData = await Promise.race([res.json(), hopAbortPromise]);
                if (!bodyText && parsedData !== undefined) {
                  bodyText = JSON.stringify(parsedData);
                }
              } catch (e: any) {
                if (hopController.signal.aborted) throw hopController.signal.reason;
              }
            }
            const responseHeaders = res.headers instanceof Headers
              ? res.headers
              : new Headers((res.headers as any) || {});
            response = {
              status: res.status,
              statusText: res.statusText || '',
              headers: responseHeaders,
              bodyText,
              parsedData
            };
          } else {
            // Real outbound network call via pinned agent
            response = await this.executePinnedRequest(
              parsedUrl,
              currentMethod,
              currentHeaders,
              currentBody,
              pinnedIp,
              hopController.signal
            );
          }
        } finally {
          cleanupHop();
        }

        // 4. Redirect Handling (301, 302, 303, 307, 308)
        const status = response.status;
        const isRedirect = [301, 302, 303, 307, 308].includes(status);

        if (isRedirect) {
          redirectCount++;
          if (redirectCount > this.maxRedirects) {
            throw new Error(`Redirect limit exceeded (max: ${this.maxRedirects})`);
          }

          const location = response.headers.get('location');
          if (!location) {
            throw new Error(`Redirect status ${status} received without Location header`);
          }

          // Resolve relative or absolute redirect destination
          let nextUrl: URL;
          try {
            nextUrl = new URL(location, parsedUrl);
          } catch {
            throw new Error(`Malformed redirect Location header: "${location}"`);
          }

          // Block protocol downgrade (HTTPS -> HTTP)
          if (parsedUrl.protocol === 'https:' && nextUrl.protocol === 'http:' && this.allowInsecureHttp !== true) {
            throw new Error(`Security Block: Prohibited protocol downgrade from HTTPS to HTTP during redirect to "${nextUrl.href}"`);
          }

          // Detect redirect loops
          if (visitedUrls.has(nextUrl.href)) {
            throw new Error(`Redirect loop detected: "${nextUrl.href}" has already been visited`);
          }

          // Cross-origin check compares target origin against both initial origin and immediate previous hop
          const isCrossOrigin = nextUrl.origin !== initialOrigin || nextUrl.origin !== parsedUrl.origin;

          // Fail-closed cross-origin redirect policy for state-changing methods (POST, PUT, PATCH, DELETE)
          // Prohibits cross-origin redirects for any non-idempotent / state-changing request or request with payload,
          // preventing unauthorized data forwarding and body exposure to foreign origins.
          const isStateChangingMethod = currentMethod !== 'GET' && currentMethod !== 'HEAD';
          if (isCrossOrigin && (isStateChangingMethod || currentBody !== undefined)) {
            throw new Error(
              `Security Block: Prohibited cross-origin redirect from "${parsedUrl.origin}" to "${nextUrl.origin}" for state-changing ${currentMethod} request`
            );
          }

          // Adjust method for 301/302/303 standard HTTP behavior and purge body-specific headers
          if (status === 303 || ((status === 301 || status === 302) && currentMethod !== 'HEAD')) {
            currentMethod = 'GET';
            currentBody = undefined;
            currentHeaders = removeBodySpecificHeaders(currentHeaders);
          }

          // RFC 9110 §15.4 / RFC 7235: Fail-safe header forwarding on cross-origin redirect.
          // Enforces strict allowlist: only known-safe standard operational headers are forwarded.
          // All custom merchant headers, auth tokens, signatures, and credentials are stripped by default.
          if (isCrossOrigin) {
            currentHeaders = filterHeadersForCrossOriginRedirect(currentHeaders);
          }

          currentUrl = nextUrl.href;
          continue;
        }

        // 5. Build final response
        return {
          status: response.status,
          statusText: response.statusText,
          ok: response.status >= 200 && response.status < 300,
          headers: response.headers,
          url: parsedUrl.toString(),
          async text() { return response.bodyText; },
          async json() {
            if (response.parsedData !== undefined) {
              return response.parsedData;
            }
            return response.bodyText ? JSON.parse(response.bodyText) : null;
          }
        };
      }
    } finally {
      cleanup();
    }
  }

  /**
   * Executes a low-level Node.js HTTP/HTTPS request with IP pinning via custom lookup.
   */
  private executePinnedRequest(
    url: URL,
    method: string,
    headers: Record<string, string>,
    body: any,
    pinnedIp: string,
    signal: AbortSignal
  ): Promise<{ status: number; statusText: string; headers: Headers; bodyText: string }> {
    return new Promise((resolve, reject) => {
      const isHttps = url.protocol === 'https:';
      const transport = isHttps ? https : http;

      const pinnedLookup = createPinnedLookup(pinnedIp);

      const reqOptions: http.RequestOptions = {
        method,
        hostname: url.hostname,
        port: url.port ? Number(url.port) : (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        headers: {
          ...headers,
          'Host': url.host
        },
        lookup: pinnedLookup,
        timeout: this.timeoutBudget.connectMs
      };

      if (isHttps) {
        // Enforce TLS SNI servername and certificate verification
        (reqOptions as https.RequestOptions).servername = url.hostname;
      }

      let inResponsePhase = false;
      let responseTimer: NodeJS.Timeout | null = null;

      const clearResponseTimer = () => {
        if (responseTimer) {
          clearTimeout(responseTimer);
          responseTimer = null;
        }
      };

      const resetResponseInactivityTimer = () => {
        clearResponseTimer();
        responseTimer = setTimeout(() => {
          req.destroy(new Error(`SyncPricer Timeout: Response phase timed out after ${this.timeoutBudget.responseMs}ms`));
        }, this.timeoutBudget.responseMs);
        if (typeof responseTimer.unref === 'function') responseTimer.unref();
      };

      const req = transport.request(reqOptions, (res) => {
        inResponsePhase = true;
        // Response headers received: enforce responseMs on streaming body
        res.setTimeout(this.timeoutBudget.responseMs, () => {
          req.destroy(new Error(`SyncPricer Timeout: Response phase timed out after ${this.timeoutBudget.responseMs}ms`));
        });

        resetResponseInactivityTimer();

        const responseHeaders = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (Array.isArray(v)) {
            for (const item of v) responseHeaders.append(k, item);
          } else if (v !== undefined) {
            responseHeaders.set(k, String(v));
          }
        }

        const chunks: Buffer[] = [];
        res.on('data', (chunk) => {
          resetResponseInactivityTimer();
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on('end', () => {
          clearResponseTimer();
          const bodyText = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode || 200,
            statusText: res.statusMessage || 'OK',
            headers: responseHeaders,
            bodyText
          });
        });
        res.on('error', (err) => {
          clearResponseTimer();
          reject(err);
        });
        res.on('close', () => {
          clearResponseTimer();
        });
      });

      // Track socket connection to transition from connect phase to response phase
      req.on('socket', (socket) => {
        const onConnect = () => {
          inResponsePhase = true;
          // Connection succeeded: reconfigure socket timeout to responseMs
          req.setTimeout(this.timeoutBudget.responseMs);
        };

        if (socket.connecting) {
          socket.once(isHttps ? 'secureConnect' : 'connect', onConnect);
        } else {
          onConnect();
        }
      });

      // Handle socket timeout
      req.on('timeout', () => {
        const phase = inResponsePhase ? 'Response' : 'Connection';
        const duration = inResponsePhase ? this.timeoutBudget.responseMs : this.timeoutBudget.connectMs;
        req.destroy(new Error(`SyncPricer Timeout: ${phase} phase timed out after ${duration}ms`));
      });

      req.on('error', (err) => {
        clearResponseTimer();
        if (signal.aborted) {
          reject(signal.reason || new Error('Request was aborted'));
        } else {
          reject(err);
        }
      });

      // Handle signal abort
      if (signal.aborted) {
        clearResponseTimer();
        req.destroy(signal.reason);
        return reject(signal.reason);
      }

      const abortHandler = () => {
        clearResponseTimer();
        req.destroy(signal.reason || new Error('Request aborted'));
      };
      signal.addEventListener('abort', abortHandler, { once: true });

      if (body) {
        if (typeof body === 'string' || Buffer.isBuffer(body)) {
          req.write(body);
        } else {
          req.write(JSON.stringify(body));
        }
      }

      req.end();
    });
  }
}
