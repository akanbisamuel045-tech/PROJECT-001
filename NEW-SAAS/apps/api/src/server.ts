import http from 'node:http';
import type { SyncPricerRepository } from '../../../packages/database/src/index.ts';
import { ApiRouter } from './router.ts';
import { SlidingWindowRateLimiter } from './middleware/rate-limiter.ts';
import { registerProductRoutes } from './routes/products.ts';
import { registerImportRoutes } from './routes/imports.ts';
import { registerStoreRoutes } from './routes/stores.ts';
import { registerApiKeyRoutes } from './routes/api-keys.ts';
import { registerWebhookRoutes } from './routes/webhooks.ts';
import { registerAuditLogRoutes } from './routes/audit-logs.ts';
import { registerHealthRoutes } from './routes/health.ts';
import { registerMappingRoutes } from './routes/mapping.ts';

export interface ApiServerOptions {
  rateLimiter?: SlidingWindowRateLimiter;
  fetchFn?: typeof fetch;
}

export function createApiServer(
  repository: SyncPricerRepository,
  options: ApiServerOptions = {}
) {
  const router = new ApiRouter(repository, options.rateLimiter);

  // Register all Stage 3 route controllers
  registerProductRoutes(router, repository);
  registerImportRoutes(router, repository);
  registerStoreRoutes(router, repository, { fetchFn: options.fetchFn });
  registerApiKeyRoutes(router, repository);
  registerWebhookRoutes(router, repository);
  registerAuditLogRoutes(router, repository);
  registerHealthRoutes(router);
  registerMappingRoutes(router, repository);

  const server = http.createServer((req, res) => {
    // Global CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Idempotency-Key');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    router.handleRequest(req, res).catch(err => {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    });
  });

  return {
    server,
    router,
    listen: (port: number = 4000) => new Promise<number>((resolve) => {
      server.listen(port, () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve(actualPort);
      });
    }),
    close: () => new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    })
  };
}
