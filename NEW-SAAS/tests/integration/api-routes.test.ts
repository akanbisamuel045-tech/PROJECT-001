import test from 'node:test';
import assert from 'node:assert';
import { SyncPricerRepository, runWithTenant } from '../../packages/database/src/index.ts';
import { createApiServer } from '../../apps/api/src/server.ts';
import { SlidingWindowRateLimiter } from '../../apps/api/src/middleware/rate-limiter.ts';

test('Public SaaS REST API Server End-to-End Integration Tests', async (t) => {
  const repo = new SyncPricerRepository();

  // 1. Create two distinct tenants
  const tenantA = await repo.createTenant({
    slug: 'api-tenant-alpha',
    name: 'Alpha Corp API',
    company_email: 'admin@alpha-api.com'
  });

  const tenantB = await repo.createTenant({
    slug: 'api-tenant-beta',
    name: 'Beta LLC API',
    company_email: 'admin@beta-api.com'
  });

  // 2. Issue API keys for both tenants
  let alphaFullKey = '';
  let alphaReadOnlyKey = '';
  let alphaKeyId = '';
  let betaFullKey = '';

  await runWithTenant({ tenantId: tenantA.id }, async () => {
    const full = await repo.createApiKey({
      name: 'Alpha Full Access',
      scopes: [
        'read:products',
        'write:products',
        'read:imports',
        'write:imports',
        'read:stores',
        'write:stores',
        'read:webhooks',
        'write:webhooks',
        'read:audit_logs',
        'admin:api_keys'
      ],
      created_by: 'admin@alpha-api.com'
    });
    alphaFullKey = full.secretKey;
    alphaKeyId = full.apiKey.id;

    const ro = await repo.createApiKey({
      name: 'Alpha Read Only',
      scopes: ['read:products'],
      created_by: 'analyst@alpha-api.com'
    });
    alphaReadOnlyKey = ro.secretKey;
  });

  await runWithTenant({ tenantId: tenantB.id }, async () => {
    const betaFull = await repo.createApiKey({
      name: 'Beta Full Access',
      scopes: [
        'read:products',
        'write:products',
        'read:imports',
        'write:imports',
        'read:stores',
        'write:stores',
        'read:webhooks',
        'write:webhooks',
        'read:audit_logs',
        'admin:api_keys'
      ],
      created_by: 'admin@beta-api.com'
    });
    betaFullKey = betaFull.secretKey;
  });

  // Mock fetch for store testing
  const mockFetch = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const urlStr = url.toString();
    if (urlStr.includes('/wp-json/wc/v3/system_status')) {
      return new Response(JSON.stringify({
        environment: { version: '8.5.0', wp_version: '6.4.3' }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlStr.includes('/wp-json/wc/v3/products/batch')) {
      let updates: any[] = [];
      if (init?.body) {
        try {
          const parsed = JSON.parse(init.body as string);
          updates = (parsed.update || []).map((u: any) => ({
            id: u.id,
            regular_price: u.regular_price || '49.99',
            stock_quantity: u.stock_quantity ?? 10
          }));
        } catch {}
      }
      return new Response(JSON.stringify({
        update: updates.length > 0 ? updates : [{ id: 100, regular_price: '44.99' }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlStr.includes('admin/api/2026-10/graphql.json')) {
      return new Response(JSON.stringify({
        data: { shop: { name: 'Demo Shop', plan: { partnerDevelopment: true } } }
      }), { status: 200, headers: { 'Content-Type': 'application/json', 'X-Shopify-API-Version': '2026-10' } });
    }
    return new Response(JSON.stringify({ status: 'ok' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  // Configure rate limiter with burst limit for testing
  const rateLimiter = new SlidingWindowRateLimiter({
    windowMs: 10000,
    maxRequests: 50
  });

  // 3. Spin up API server on ephemeral port
  const apiApp = createApiServer(repo, {
    rateLimiter,
    fetchFn: mockFetch as any
  });
  const port = await apiApp.listen(0);
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await apiApp.close();
  });

  // Helper fetcher
  async function apiRequest(path: string, options: {
    method?: string;
    apiKey?: string;
    body?: any;
    headers?: Record<string, string>;
  } = {}) {
    const headers: Record<string, string> = {
      ...options.headers
    };
    if (options.apiKey) {
      headers['Authorization'] = `Bearer ${options.apiKey}`;
    }
    if (options.body && typeof options.body === 'object') {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }

    return {
      status: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      data: json
    };
  }

  // TEST 1: Health check endpoint
  await t.test('1. GET /api/v1/health returns 200 with service status', async () => {
    const res = await apiRequest('/api/v1/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'ok');
    assert.strictEqual(res.data.version, 'v1');
    assert.ok(res.data.timestamp);
  });

  // TEST 2: Unauthenticated access returns 401 Unauthorized
  await t.test('2. Unauthenticated request to protected endpoint returns 401 with RFC 7807 problem details', async () => {
    const res = await apiRequest('/api/v1/products');
    assert.strictEqual(res.status, 401);
    assert.match(res.data.title, /Unauthorized/i);
    assert.strictEqual(res.data.status, 401);
    assert.match(res.data.detail, /token is required/i);
    assert.match(res.data.type, /errors\/unauthorized/);
  });

  // TEST 3: Insufficient scope returns 403 Forbidden
  await t.test('3. Insufficient scope returns 403 Forbidden', async () => {
    const res = await apiRequest('/api/v1/products', {
      method: 'POST',
      apiKey: alphaReadOnlyKey,
      body: {
        sku: 'TEST-SKU-1',
        name: 'Unauthorized Product',
        retail_price: 199.99
      }
    });

    assert.strictEqual(res.status, 403);
    assert.match(res.data.title, /Scope/i);
    assert.strictEqual(res.data.status, 403);
    assert.match(res.data.detail, /requires the .* permission scope/i);
  });

  // TEST 4: Rate limiter headers and 429 enforcement
  await t.test('4. Rate Limiter headers and sliding-window 429 enforcement', async () => {
    // Normal request has rate limit headers
    const normal = await apiRequest('/api/v1/products', { apiKey: alphaFullKey });
    assert.strictEqual(normal.status, 200);
    assert.ok(normal.headers['x-ratelimit-limit']);
    assert.ok(normal.headers['x-ratelimit-remaining']);
    assert.ok(normal.headers['x-ratelimit-reset']);

    // Test a strict burst rate limiter
    const strictLimiter = new SlidingWindowRateLimiter({
      windowMs: 5000,
      maxRequests: 3
    });
    const strictServer = createApiServer(repo, { rateLimiter: strictLimiter });
    const sPort = await strictServer.listen(0);

    try {
      const sBase = `http://127.0.0.1:${sPort}/api/v1/products`;
      // Call 3 times (allowed)
      for (let i = 0; i < 3; i++) {
        const r = await fetch(sBase, { headers: { Authorization: `Bearer ${alphaFullKey}` } });
        assert.strictEqual(r.status, 200);
      }
      // 4th call must be blocked with 429
      const blocked = await fetch(sBase, { headers: { Authorization: `Bearer ${alphaFullKey}` } });
      assert.strictEqual(blocked.status, 429);
      assert.ok(blocked.headers.get('retry-after'));
      const problem = await blocked.json();
      assert.strictEqual(problem.status, 429);
      assert.strictEqual(problem.code, 'RATE_LIMIT_EXCEEDED');
    } finally {
      await strictServer.close();
    }
  });

  // TEST 5: API Key Management Lifecycle
  let rotatedNewSecret = '';
  await t.test('5. API Key Management: Create, List, Rotate, Revoke', async () => {
    // A. Create new API key
    const createRes = await apiRequest('/api/v1/auth/api-keys', {
      method: 'POST',
      apiKey: alphaFullKey,
      body: {
        name: 'Mobile App Key',
        scopes: ['read:products', 'write:products']
      }
    });

    assert.strictEqual(createRes.status, 201);
    assert.ok(createRes.data.data.secret_key.startsWith('sk_live_'));
    const tempKeyId = createRes.data.data.id;
    const tempSecret = createRes.data.data.secret_key;

    // B. List API keys (confirms secrets are not exposed)
    const listRes = await apiRequest('/api/v1/auth/api-keys', { apiKey: alphaFullKey });
    assert.strictEqual(listRes.status, 200);
    const keys = listRes.data.data;
    assert.ok(keys.length >= 3);
    const found = keys.find((k: any) => k.id === tempKeyId);
    assert.ok(found);
    assert.strictEqual(found.secret_key, undefined);
    assert.strictEqual(found.key_hash, undefined);

    // C. Rotate key
    const rotateRes = await apiRequest(`/api/v1/auth/api-keys/${tempKeyId}/rotate`, {
      method: 'POST',
      apiKey: alphaFullKey
    });
    assert.strictEqual(rotateRes.status, 200);
    assert.ok(rotateRes.data.data.new_secret_key.startsWith('sk_live_'));
    rotatedNewSecret = rotateRes.data.data.new_secret_key;

    // Verify old key is revoked (cannot be used)
    const oldUse = await apiRequest('/api/v1/products', { apiKey: tempSecret });
    assert.strictEqual(oldUse.status, 401);

    // Verify rotated key works
    const newUse = await apiRequest('/api/v1/products', { apiKey: rotatedNewSecret });
    assert.strictEqual(newUse.status, 200);

    // D. Revoke rotated key
    const revokeRes = await apiRequest(`/api/v1/auth/api-keys/${rotateRes.data.data.id}`, {
      method: 'DELETE',
      apiKey: alphaFullKey
    });
    assert.strictEqual(revokeRes.status, 200);

    // Verify revoked key fails
    const revokedUse = await apiRequest('/api/v1/products', { apiKey: rotatedNewSecret });
    assert.strictEqual(revokedUse.status, 401);
  });

  // TEST 6: Product Catalog CRUD and Bulk Updates
  const testSku = 'PHONE-CASE-ROSE';
  await t.test('6. Product Catalog: Create, Get, Patch, and Bulk Update', async () => {
    // A. Create product
    const createRes = await apiRequest('/api/v1/products', {
      method: 'POST',
      apiKey: alphaFullKey,
      body: {
        sku: testSku,
        name: 'Rose Gold Premium Phone Case',
        retail_price: 39.99,
        cost_price: 12.50,
        currency: 'USD',
        stock_quantity: 150,
        stock_status: 'in_stock'
      }
    });

    assert.strictEqual(createRes.status, 201);
    assert.strictEqual(createRes.data.data.sku, testSku);
    assert.strictEqual(createRes.data.data.retail_price, 39.99);

    // B. Get product by SKU
    const getRes = await apiRequest(`/api/v1/products/${testSku}`, { apiKey: alphaFullKey });
    assert.strictEqual(getRes.status, 200);
    assert.strictEqual(getRes.data.data.sku, testSku);
    assert.strictEqual(getRes.data.data.name, 'Rose Gold Premium Phone Case');

    // C. Patch product (update price and stock)
    const patchRes = await apiRequest(`/api/v1/products/${testSku}`, {
      method: 'PATCH',
      apiKey: alphaFullKey,
      body: {
        retail_price: 44.99,
        stock_quantity: 140
      }
    });
    assert.strictEqual(patchRes.status, 200);
    assert.strictEqual(patchRes.data.data.retail_price, 44.99);
    assert.strictEqual(patchRes.data.data.stock_quantity, 140);

    // D. Bulk update products
    const bulkRes = await apiRequest('/api/v1/products/bulk-update', {
      method: 'POST',
      apiKey: alphaFullKey,
      body: {
        updates: [
          { sku: testSku, retail_price: 49.99, stock_quantity: 135 }
        ]
      }
    });
    assert.strictEqual(bulkRes.status, 200);
    assert.strictEqual(bulkRes.data.updated_count, 1);
  });

  // TEST 7: Import Lifecycle: Upload, Preview, Approve, Apply, and Rollback
  let importBatchId = '';
  await t.test('7. Import Lifecycle: Upload CSV, Preview, Approve, Apply, and Rollback', async () => {
    // Generate valid CSV content (including update to existing product for rollback snapshot verification)
    const csvContent = `SKU,Product Name,Retail Price,Stock Quantity\n${testSku},Rose Gold Premium Phone Case,99.99,200\nHEADPHONE-02,Noise Cancelling Headset,249.99,20`;
    const base64Csv = Buffer.from(csvContent).toString('base64');

    // A. Upload import file
    const uploadRes = await apiRequest('/api/v1/imports/upload', {
      method: 'POST',
      apiKey: alphaFullKey,
      body: {
        filename: 'headphones-catalog.csv',
        file_base64: base64Csv,
        import_mode: 'all'
      }
    });

    assert.strictEqual(uploadRes.status, 201);
    assert.ok(uploadRes.data.data.batchId);
    assert.strictEqual(uploadRes.data.data.status, 'analysed');
    assert.strictEqual(uploadRes.data.data.summary.total_rows, 2);
    assert.strictEqual(uploadRes.data.data.summary.valid_rows, 2);
    importBatchId = uploadRes.data.data.batchId;

    // B. Get batch details
    const batchRes = await apiRequest(`/api/v1/imports/${importBatchId}`, { apiKey: alphaFullKey });
    assert.strictEqual(batchRes.status, 200);
    assert.strictEqual(batchRes.data.data.id, importBatchId);

    // C. Get preview rows
    const previewRes = await apiRequest(`/api/v1/imports/${importBatchId}/preview`, { apiKey: alphaFullKey });
    assert.strictEqual(previewRes.status, 200);
    assert.strictEqual(previewRes.data.data.length, 2);
    assert.strictEqual(previewRes.data.data[0].normalized_sku, testSku);

    // D. Approve batch
    const approveRes = await apiRequest(`/api/v1/imports/${importBatchId}/approve`, {
      method: 'POST',
      apiKey: alphaFullKey
    });
    assert.strictEqual(approveRes.status, 200);
    assert.strictEqual(approveRes.data.data.status, 'approved_for_application');

    // E. Apply batch to catalog
    const applyRes = await apiRequest(`/api/v1/imports/${importBatchId}/apply`, {
      method: 'POST',
      apiKey: alphaFullKey
    });
    assert.strictEqual(applyRes.status, 200);
    assert.strictEqual(applyRes.data.data.applied_rows, 2);

    // Verify products exist and price was updated in catalog
    const prodCheck = await apiRequest(`/api/v1/products/${testSku}`, { apiKey: alphaFullKey });
    assert.strictEqual(prodCheck.status, 200);
    assert.strictEqual(prodCheck.data.data.retail_price, 99.99);

    // F. Rollback import batch
    const rollbackRes = await apiRequest(`/api/v1/imports/${importBatchId}/rollback`, {
      method: 'POST',
      apiKey: alphaFullKey
    });
    assert.strictEqual(rollbackRes.status, 200);
    assert.strictEqual(rollbackRes.data.success, true);

    // Verify products were restored to baseline pre-import price ($49.99)
    const prodCheckAfter = await apiRequest(`/api/v1/products/${testSku}`, { apiKey: alphaFullKey });
    assert.strictEqual(prodCheckAfter.status, 200);
    assert.strictEqual(prodCheckAfter.data.data.retail_price, 49.99);

    // Verify batch status is rolled_back
    const batchAfter = await apiRequest(`/api/v1/imports/${importBatchId}`, { apiKey: alphaFullKey });
    assert.strictEqual(batchAfter.data.data.status, 'rolled_back');
  });

  // TEST 8: Store Management: Connect, Mask Credentials, Test, and Sync
  let storeId = '';
  await t.test('8. Store Management: Connect, Test Connection, and Trigger Sync', async () => {
    // A. Connect WooCommerce store
    const storeRes = await apiRequest('/api/v1/stores', {
      method: 'POST',
      apiKey: alphaFullKey,
      body: {
        platform: 'woocommerce',
        name: 'Alpha European Store',
        url: 'https://wc.alpha-europe.com',
        credentials: {
          consumerKey: 'ck_1234567890abcdef',
          consumerSecret: 'cs_0987654321fedcba'
        }
      }
    });

    assert.strictEqual(storeRes.status, 201);
    assert.strictEqual(storeRes.data.data.platform, 'woocommerce');
    // Ensure sensitive secrets are masked
    assert.ok(storeRes.data.data.credentials.consumerSecret.includes('...'));
    storeId = storeRes.data.data.id;

    // B. List stores
    const listStoresRes = await apiRequest('/api/v1/stores', { apiKey: alphaFullKey });
    assert.strictEqual(listStoresRes.status, 200);
    assert.strictEqual(listStoresRes.data.data.length, 1);
    assert.strictEqual(listStoresRes.data.data[0].id, storeId);

    // C. Test store connection (using mockFetch)
    const testConnRes = await apiRequest(`/api/v1/stores/${storeId}/test`, {
      method: 'POST',
      apiKey: alphaFullKey
    });
    assert.strictEqual(testConnRes.status, 200);
    assert.strictEqual(testConnRes.data.data.healthy, true);

    // D. Trigger store sync
    const syncRes = await apiRequest(`/api/v1/stores/${storeId}/sync`, {
      method: 'POST',
      apiKey: alphaFullKey
    });
    assert.strictEqual(syncRes.status, 200);
    assert.strictEqual(syncRes.data.success, true);
  });

  // TEST 9: Negative Cross-Tenant Security Isolation
  await t.test('9. Negative Security: Cross-Tenant Isolation via Public API', async () => {
    // Tenant B attempts to read Tenant A's product
    const crossProd = await apiRequest(`/api/v1/products/${testSku}`, { apiKey: betaFullKey });
    assert.strictEqual(crossProd.status, 404);

    // Tenant B attempts to access Tenant A's store
    const crossStore = await apiRequest(`/api/v1/stores/${storeId}`, { apiKey: betaFullKey });
    assert.ok([403, 404].includes(crossStore.status));

    // Tenant B attempts to access Tenant A's import batch
    const crossBatch = await apiRequest(`/api/v1/imports/${importBatchId}`, { apiKey: betaFullKey });
    assert.ok([403, 404].includes(crossBatch.status));

    // Tenant B attempts to rotate Tenant A's API key
    const crossKey = await apiRequest(`/api/v1/auth/api-keys/${alphaKeyId}/rotate`, {
      method: 'POST',
      apiKey: betaFullKey
    });
    assert.ok([403, 404].includes(crossKey.status));
  });

  // TEST 10: Audit Log Access and Tenant Scoping
  await t.test('10. Audit Logs endpoint returns tenant-scoped records', async () => {
    const alphaAudit = await apiRequest('/api/v1/audit-logs', { apiKey: alphaFullKey });
    assert.strictEqual(alphaAudit.status, 200);
    assert.ok(alphaAudit.data.data.length > 0);

    // Tenant B's audit log is independent
    const betaAudit = await apiRequest('/api/v1/audit-logs', { apiKey: betaFullKey });
    assert.strictEqual(betaAudit.status, 200);
    // Tenant B has only its own key creation log
    assert.ok(betaAudit.data.data.every((log: any) => log.tenant_id === tenantB.id));
  });
});
