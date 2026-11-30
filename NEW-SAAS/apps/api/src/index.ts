/**
 * SyncPricer Public SaaS API Server Entrypoint (Stage 3)
 */
import { createApiServer, type ApiServerOptions } from './server.ts';
import { ApiRouter } from './router.ts';
import { SlidingWindowRateLimiter } from './middleware/rate-limiter.ts';
import { getRepository } from '../../../packages/database/src/index.ts';

export const API_VERSION = 'v1';
export const API_PORT = Number(process.env.APP_PORT || 4000);

export { createApiServer, ApiRouter, SlidingWindowRateLimiter };
export type { ApiServerOptions };

// Direct runner
if (process.env.AUTO_START === 'true') {
  const repo = getRepository();
  const api = createApiServer(repo);
  api.listen(API_PORT).then((port) => {
    // eslint-disable-next-line no-console
    console.log(`[SyncPricer] API Server v1 running on http://127.0.0.1:${port}`);
  });
}
