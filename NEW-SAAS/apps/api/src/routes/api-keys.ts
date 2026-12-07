import type { ApiRequest, ApiResponse } from '../types.ts';
import type { SyncPricerRepository } from '../../../../packages/database/src/index.ts';
import { sendProblemResponse } from '../middleware/error-handler.ts';

export function registerApiKeyRoutes(
  router: { addRoute: (method: string, path: string, handler: any, options?: any) => void },
  repository: SyncPricerRepository
) {
  // POST /api/v1/auth/api-keys
  router.addRoute('POST', '/api/v1/auth/api-keys', async (req: ApiRequest, res: ApiResponse) => {
    const body = req.body || {};
    const { name, scopes, expires_at } = body;

    if (!name || typeof name !== 'string') {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'Missing API Key Name',
        status: 400,
        detail: 'An API key must be assigned a descriptive "name" (e.g. "Shopify Sync Bot", "Warehouse ERP").',
        instance: req.url
      });
      return;
    }

    const result = await repository.createApiKey({
      name,
      scopes,
      expires_at: expires_at ? new Date(expires_at) : undefined,
      created_by: req.auth?.actorEmail
    });

    res.sendJson(201, {
      success: true,
      data: {
        id: result.apiKey.id,
        name: result.apiKey.name,
        key: result.secretKey, // Displayed ONLY ONCE upon creation!
        secret_key: result.secretKey,
        prefix: result.apiKey.key_prefix,
        scopes: result.apiKey.scopes,
        created_at: result.apiKey.created_at,
        warning: 'This is the only time your API secret key will be displayed. Store it securely.'
      }
    });
  }, { requiresAuth: true, requiredScopes: ['admin:api_keys'], operation: 'api_keys.create' });

  // GET /api/v1/auth/api-keys
  router.addRoute('GET', '/api/v1/auth/api-keys', async (req: ApiRequest, res: ApiResponse) => {
    const keys = await repository.listApiKeys();

    res.sendJson(200, {
      success: true,
      data: keys
    });
  }, { requiresAuth: true, requiredScopes: ['admin:api_keys'], operation: 'api_keys.list' });

  // DELETE /api/v1/auth/api-keys/:id
  router.addRoute('DELETE', '/api/v1/auth/api-keys/:id', async (req: ApiRequest, res: ApiResponse) => {
    const keyId = req.params.id;
    const reason = req.body?.reason || 'Revoked via API';

    const revoked = await repository.revokeApiKey(keyId, reason, req.auth?.actorEmail);

    res.sendJson(200, {
      success: true,
      message: `API key "${revoked.name}" has been revoked and is immediately inactive.`
    });
  }, { requiresAuth: true, requiredScopes: ['admin:api_keys'], operation: 'api_keys.revoke' });

  // POST /api/v1/auth/api-keys/:id/rotate
  router.addRoute('POST', '/api/v1/auth/api-keys/:id/rotate', async (req: ApiRequest, res: ApiResponse) => {
    const keyId = req.params.id;
    const rotated = await repository.rotateApiKey(keyId, req.auth?.actorEmail);

    res.sendJson(200, {
      success: true,
      data: {
        id: rotated.apiKey.id,
        name: rotated.apiKey.name,
        key: rotated.secretKey,
        secret_key: rotated.secretKey,
        new_secret_key: rotated.secretKey,
        prefix: rotated.apiKey.key_prefix,
        scopes: rotated.apiKey.scopes,
        created_at: rotated.apiKey.created_at,
        warning: 'Previous API key has been revoked. Store your new API secret key securely.'
      }
    });
  }, { requiresAuth: true, requiredScopes: ['admin:api_keys'], operation: 'api_keys.rotate' });
}
