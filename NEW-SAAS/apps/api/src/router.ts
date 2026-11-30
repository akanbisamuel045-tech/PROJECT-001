import type { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';
import type { ApiRequest, ApiResponse, ApiHandler, RouteMatch } from './types.ts';
import { runWithTenant, type SyncPricerRepository, type ApiKeyScope } from '../../../packages/database/src/index.ts';
import { ApiAuthenticator } from './middleware/auth.ts';
import { SlidingWindowRateLimiter } from './middleware/rate-limiter.ts';
import { sendProblemResponse, handleRouteError } from './middleware/error-handler.ts';

interface RouteEntry {
  method: string;
  pattern: RegExp;
  paramNames: string[];
  handler: ApiHandler;
  requiresAuth: boolean;
  requiredScopes: ApiKeyScope[];
}

export class ApiRouter {
  private routes: RouteEntry[] = [];
  public authenticator: ApiAuthenticator;
  public rateLimiter: SlidingWindowRateLimiter;

  constructor(repository: SyncPricerRepository, rateLimiter?: SlidingWindowRateLimiter) {
    this.authenticator = new ApiAuthenticator(repository);
    this.rateLimiter = rateLimiter || new SlidingWindowRateLimiter();
  }

  addRoute(
    method: string,
    path: string,
    handler: ApiHandler,
    options: { requiresAuth?: boolean; requiredScopes?: ApiKeyScope[] } = {}
  ): void {
    const paramNames: string[] = [];
    const regexPattern = path
      .replace(/:([a-zA-Z0-9_]+)/g, (_, name) => {
        paramNames.push(name);
        return '([^/]+)';
      })
      .replace(/\//g, '\\/');

    const pattern = new RegExp(`^${regexPattern}$`);
    this.routes.push({
      method: method.toUpperCase(),
      pattern,
      paramNames,
      handler,
      requiresAuth: options.requiresAuth ?? true,
      requiredScopes: options.requiredScopes || []
    });
  }

  match(method: string, pathname: string): RouteMatch | null {
    const upperMethod = method.toUpperCase();
    for (const route of this.routes) {
      if (route.method !== upperMethod) continue;
      const match = pathname.match(route.pattern);
      if (match) {
        const params: Record<string, string> = {};
        route.paramNames.forEach((name, idx) => {
          params[name] = decodeURIComponent(match[idx + 1]);
        });
        return {
          handler: route.handler,
          params,
          requiresAuth: route.requiresAuth,
          requiredScopes: route.requiredScopes
        };
      }
    }
    return null;
  }

  async handleRequest(rawReq: IncomingMessage, rawRes: ServerResponse): Promise<void> {
    const req = rawReq as ApiRequest;
    const res = rawRes as ApiResponse;

    // Enhance response with helper methods
    res.sendJson = (statusCode: number, data: any) => {
      res.writeHead(statusCode, {
        'Content-Type': 'application/json',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(JSON.stringify(data, null, 2));
    };

    res.sendProblem = (statusCode: number, problem: any) => {
      sendProblemResponse(res, statusCode, problem);
    };

    const host = req.headers.host || 'localhost';
    const parsedUrl = new URL(req.url || '/', `http://${host}`);
    const pathname = parsedUrl.pathname;

    req.query = Object.fromEntries(parsedUrl.searchParams.entries());
    req.params = {};
    req.requestId = `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    req.idempotencyKey = (req.headers['idempotency-key'] as string) || undefined;

    // Buffer request body
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    req.rawBody = Buffer.concat(chunks);

    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('application/json') && req.rawBody.length > 0) {
      try {
        req.body = JSON.parse(req.rawBody.toString('utf8'));
      } catch (err: any) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/invalid-json',
          title: 'Malformed JSON Payload',
          status: 400,
          detail: 'Failed to parse JSON body: ' + err.message,
          instance: pathname
        });
        return;
      }
    } else {
      req.body = {};
    }

    // Match route
    const match = this.match(req.method || 'GET', pathname);
    if (!match) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Endpoint Not Found',
        status: 404,
        detail: `Cannot ${req.method} ${pathname}`,
        instance: pathname
      });
      return;
    }

    req.params = match.params;

    // Rate Limiting
    const rateLimitKey = (req.headers['authorization'] as string) || req.socket.remoteAddress || 'anonymous';
    const rateStatus = this.rateLimiter.check(rateLimitKey);

    res.setHeader('X-RateLimit-Limit', rateStatus.limit);
    res.setHeader('X-RateLimit-Remaining', rateStatus.remaining);
    res.setHeader('X-RateLimit-Reset', rateStatus.resetSeconds);

    if (!rateStatus.allowed) {
      res.setHeader('Retry-After', rateStatus.resetSeconds);
      sendProblemResponse(res, 429, {
        type: 'https://api.syncpricer.io/errors/rate-limit-exceeded',
        title: 'Too Many Requests',
        status: 429,
        detail: `Workspace rate limit exceeded (${rateStatus.limit} requests/min). Try again in ${rateStatus.resetSeconds} seconds.`,
        instance: pathname,
        code: 'RATE_LIMIT_EXCEEDED'
      });
      return;
    }

    // Authentication & Scope Authorization
    if (match.requiresAuth) {
      const authContext = await this.authenticator.authenticate(req);
      if (!authContext) {
        sendProblemResponse(res, 401, {
          type: 'https://api.syncpricer.io/errors/unauthorized',
          title: 'Unauthorized Access',
          status: 401,
          detail: 'A valid Bearer API key or JWT token is required to access this endpoint.',
          instance: pathname,
          code: 'UNAUTHORIZED'
        });
        return;
      }

      req.auth = authContext;

      // Verify scopes
      for (const scope of match.requiredScopes || []) {
        if (!ApiAuthenticator.hasScope(authContext.scopes, scope)) {
          sendProblemResponse(res, 403, {
            type: 'https://api.syncpricer.io/errors/forbidden',
            title: 'Insufficient Scope Permission',
            status: 403,
            detail: `This operation requires the "${scope}" permission scope.`,
            instance: pathname,
            code: 'INSUFFICIENT_SCOPE'
          });
          return;
        }
      }

      // Execute inside tenant isolation boundary
      try {
        await runWithTenant({ tenantId: authContext.tenantId }, async () => {
          await match.handler(req, res);
        });
      } catch (err: any) {
        handleRouteError(err, res, pathname);
      }
    } else {
      // Public endpoint
      try {
        await match.handler(req, res);
      } catch (err: any) {
        handleRouteError(err, res, pathname);
      }
    }
  }
}
