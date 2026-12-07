import type { ApiRequest, ApiResponse } from '../types.ts';
import type { SyncPricerRepository } from '../../../../packages/database/src/index.ts';

export function registerAuditLogRoutes(
  router: { addRoute: (method: string, path: string, handler: any, options?: any) => void },
  repository: SyncPricerRepository
) {
  // GET /api/v1/audit-logs
  router.addRoute('GET', '/api/v1/audit-logs', async (req: ApiRequest, res: ApiResponse) => {
    const logs = await repository.getAuditLogs();
    const limit = parseInt(req.query.limit || '100', 10);
    const sorted = logs.sort((a, b) => b.created_at.getTime() - a.created_at.getTime()).slice(0, limit);

    res.sendJson(200, {
      success: true,
      data: sorted,
      total: logs.length
    });
  }, { requiresAuth: true, requiredScopes: ['read:audit_logs'], operation: 'audit_logs.list' });
}
