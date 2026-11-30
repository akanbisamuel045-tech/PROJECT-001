import type { ApiRequest, ApiResponse } from '../types.ts';

export function registerHealthRoutes(
  router: { addRoute: (method: string, path: string, handler: any, options?: any) => void }
) {
  // GET /api/v1/health
  router.addRoute('GET', '/api/v1/health', (_req: ApiRequest, res: ApiResponse) => {
    res.sendJson(200, {
      status: 'ok',
      service: 'SyncPricer Public API',
      version: 'v1',
      timestamp: new Date().toISOString()
    });
  }, { requiresAuth: false });
}

