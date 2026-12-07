import type { ApiRequest, ApiResponse } from '../types.ts';
import type { SyncPricerRepository } from '../../../../packages/database/src/index.ts';
import { encryptCredentials, maskCredentials } from '../../../../packages/connectors/src/crypto.ts';
import { createConnector } from '../../../../packages/connectors/src/connector-factory.ts';
import { validateDestinationUrl, validateAndSanitizeHeaders } from '../../../../packages/connectors/src/security/index.ts';
import { SyncWorkerProcessor } from '../../../../workers/sync-worker/src/sync-processor.ts';
import { sendProblemResponse } from '../middleware/error-handler.ts';

export function registerStoreRoutes(
  router: { addRoute: (method: string, path: string, handler: any, options?: any) => void },
  repository: SyncPricerRepository,
  options: { fetchFn?: typeof fetch } = {}
) {
  const syncProcessor = new SyncWorkerProcessor(repository, { fetchFn: options.fetchFn });

  // GET /api/v1/stores
  router.addRoute('GET', '/api/v1/stores', async (req: ApiRequest, res: ApiResponse) => {
    const stores = await repository.listStores();
    const safeStores = stores.map(s => ({
      ...s,
      encrypted_credentials: undefined,
      credentials: maskCredentials(s.encrypted_credentials)
    }));

    res.sendJson(200, {
      success: true,
      data: safeStores
    });
  }, { requiresAuth: true, requiredScopes: ['read:stores'], operation: 'stores.list' });

  // POST /api/v1/stores
  router.addRoute('POST', '/api/v1/stores', async (req: ApiRequest, res: ApiResponse) => {
    const body = req.body || {};
    const { platform, name, url, credentials } = body;

    if (!platform || !name || !url || !credentials) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'Missing Store Configuration',
        status: 400,
        detail: 'Connecting a store requires "platform" (shopify, woocommerce, or custom_api), "name", "url", and "credentials".',
        instance: req.url
      });
      return;
    }

    if (!['shopify', 'woocommerce', 'custom_api'].includes(platform)) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'Unsupported Platform',
        status: 400,
        detail: `Platform "${platform}" is not supported. Use "shopify", "woocommerce", or "custom_api".`,
        instance: req.url
      });
      return;
    }

    // SSRF Destination URL Validation
    const urlCheck = validateDestinationUrl(url, {
      allowInsecureHttp: credentials?.allowInsecureHttp === true
    });
    if (!urlCheck.isValid) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/ssrf-prohibited',
        title: 'Prohibited Store URL (SSRF Defense)',
        status: 400,
        detail: `The store URL is invalid or prohibited by SSRF security policy: ${urlCheck.error}`,
        instance: req.url,
        code: 'SSRF_PROHIBITED_URL'
      });
      return;
    }

    // Custom Authentication Headers Validation
    if (credentials?.customHeaders) {
      const headerCheck = validateAndSanitizeHeaders(credentials.customHeaders);
      if (!headerCheck.isValid) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Invalid Custom Headers',
          status: 400,
          detail: `Custom headers failed security validation: ${headerCheck.error}`,
          instance: req.url
        });
        return;
      }
    }

    // Encrypt credentials with AES-256-GCM before database storage
    const encrypted = encryptCredentials(credentials);

    const store = await repository.createStore({
      platform,
      name,
      url,
      encrypted_credentials: encrypted,
      sync_direction: body.sync_direction || 'outbound_only'
    });

    res.sendJson(201, {
      success: true,
      data: {
        id: store.id,
        platform: store.platform,
        name: store.name,
        url: store.url,
        status: store.status,
        is_sync_enabled: store.is_sync_enabled,
        credentials: maskCredentials(credentials),
        created_at: store.created_at
      }
    });
  }, { requiresAuth: true, requiredScopes: ['write:stores'], operation: 'stores.create' });

  // GET /api/v1/stores/:storeId
  router.addRoute('GET', '/api/v1/stores/:storeId', async (req: ApiRequest, res: ApiResponse) => {
    const storeId = req.params.storeId;
    const store = await repository.getStoreById(storeId);

    if (!store) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Store Not Found',
        status: 404,
        detail: `Store "${storeId}" does not exist in workspace.`,
        instance: req.url
      });
      return;
    }

    res.sendJson(200, {
      success: true,
      data: {
        ...store,
        encrypted_credentials: undefined,
        credentials: maskCredentials(store.encrypted_credentials)
      }
    });
  }, { requiresAuth: true, requiredScopes: ['read:stores'], operation: 'stores.get' });

  // PATCH /api/v1/stores/:storeId
  router.addRoute('PATCH', '/api/v1/stores/:storeId', async (req: ApiRequest, res: ApiResponse) => {
    const storeId = req.params.storeId;
    const body = req.body || {};

    const existing = await repository.getStoreById(storeId);
    if (!existing) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Store Not Found',
        status: 404,
        detail: `Store "${storeId}" does not exist in workspace.`,
        instance: req.url
      });
      return;
    }

    const updates: any = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.url !== undefined) {
      const urlCheck = validateDestinationUrl(body.url, {
        allowInsecureHttp: body.credentials?.allowInsecureHttp === true
      });
      if (!urlCheck.isValid) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/ssrf-prohibited',
          title: 'Prohibited Store URL (SSRF Defense)',
          status: 400,
          detail: `The updated store URL is invalid or prohibited by SSRF security policy: ${urlCheck.error}`,
          instance: req.url,
          code: 'SSRF_PROHIBITED_URL'
        });
        return;
      }
      updates.url = body.url;
    }
    if (body.is_sync_enabled !== undefined) updates.is_sync_enabled = body.is_sync_enabled;
    if (body.credentials !== undefined) {
      if (body.credentials.customHeaders) {
        const headerCheck = validateAndSanitizeHeaders(body.credentials.customHeaders);
        if (!headerCheck.isValid) {
          sendProblemResponse(res, 400, {
            type: 'https://api.syncpricer.io/errors/validation-failed',
            title: 'Invalid Custom Headers',
            status: 400,
            detail: `Custom headers failed security validation: ${headerCheck.error}`,
            instance: req.url
          });
          return;
        }
      }
      updates.encrypted_credentials = encryptCredentials(body.credentials);
    }

    const updated = await repository.updateStore(storeId, updates);

    res.sendJson(200, {
      success: true,
      data: {
        ...updated,
        encrypted_credentials: undefined,
        credentials: maskCredentials(updated.encrypted_credentials)
      }
    });
  }, { requiresAuth: true, requiredScopes: ['write:stores'], operation: 'stores.update' });

  // DELETE /api/v1/stores/:storeId
  router.addRoute('DELETE', '/api/v1/stores/:storeId', async (req: ApiRequest, res: ApiResponse) => {
    const storeId = req.params.storeId;
    await repository.deleteStore(storeId);

    res.sendJson(200, {
      success: true,
      message: `Store "${storeId}" was successfully disconnected.`
    });
  }, { requiresAuth: true, requiredScopes: ['write:stores'], operation: 'stores.delete' });

  // POST /api/v1/stores/:storeId/test
  router.addRoute('POST', '/api/v1/stores/:storeId/test', async (req: ApiRequest, res: ApiResponse) => {
    const storeId = req.params.storeId;
    const store = await repository.getStoreById(storeId);

    if (!store) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Store Not Found',
        status: 404,
        detail: `Store "${storeId}" does not exist in workspace.`,
        instance: req.url
      });
      return;
    }

    const connector = createConnector(store, { fetchFn: options.fetchFn });
    const health = await connector.testConnection();

    res.sendJson(200, {
      success: health.connected,
      healthy: health.connected,
      health,
      data: {
        ...health,
        healthy: health.connected
      }
    });
  }, { requiresAuth: true, requiredScopes: ['read:stores'], operation: 'stores.test' });

  // POST /api/v1/stores/:storeId/sync
  router.addRoute('POST', '/api/v1/stores/:storeId/sync', async (req: ApiRequest, res: ApiResponse) => {
    const storeId = req.params.storeId;
    const store = await repository.getStoreById(storeId);

    if (!store) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Store Not Found',
        status: 404,
        detail: `Store "${storeId}" does not exist in workspace.`,
        instance: req.url
      });
      return;
    }

    // Load active products from catalog to sync
    const { products } = await repository.getProducts({ limit: 500 });
    const productPayloads = products.map((p, idx) => ({
      sku: p.sku,
      name: p.name,
      retailPrice: p.retail_price,
      stockQuantity: p.stock_quantity,
      stockStatus: p.stock_status,
      externalProductId: String(100 + idx)
    }));

    const syncResult = await syncProcessor.process({
      jobId: `api_sync_${Date.now()}`,
      tenantId: req.auth!.tenantId,
      storeId: store.id,
      storePlatform: store.platform,
      productPayloads,
      idempotencyKey: req.idempotencyKey
    });

    res.sendJson(200, {
      success: syncResult.success,
      jobId: syncResult.jobId,
      processedCount: syncResult.processedCount,
      errorCount: syncResult.errorCount
    });
  }, { requiresAuth: true, requiredScopes: ['write:stores'], operation: 'stores.sync' });
}
