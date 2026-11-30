import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { CustomApiConnector } from '../../packages/connectors/src/custom-api-connector.ts';

test('Custom Ecommerce Connector Framework & Signed Webhook Unit Tests', async (t) => {
  const storeUrl = 'https://custom-erp.example.com';
  const secretKey = 'whsec_custom_signed_webhook_secret_key';

  // 1. API Key Header Auth
  await t.test('1. testConnection verifies endpoint connectivity with custom API key header', async () => {
    let capturedHeader = '';

    const mockFetch = async (_url: any, opts: any) => {
      capturedHeader = opts.headers['X-API-Key'];
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'healthy', name: 'Custom Warehouse ERP' })
      } as any;
    };

    const connector = new CustomApiConnector(storeUrl, {
      authType: 'api_key_header',
      apiKeyHeaderName: 'X-API-Key',
      apiKeyValue: 'my_erp_api_key_123',
      webhookSecret: secretKey
    }, { fetchFn: mockFetch });

    const health = await connector.testConnection();

    assert.strictEqual(health.connected, true);
    assert.strictEqual(health.platform, 'custom_api');
    assert.strictEqual(health.storeName, 'Custom Warehouse ERP');
    assert.strictEqual(capturedHeader, 'my_erp_api_key_123');
  });

  // 2. Bearer Token Auth
  await t.test('2. testConnection verifies endpoint connectivity with Bearer token', async () => {
    let capturedHeader = '';

    const mockFetch = async (_url: any, opts: any) => {
      capturedHeader = opts.headers['Authorization'];
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'healthy', name: 'Bearer Store' })
      } as any;
    };

    const connector = new CustomApiConnector(storeUrl, {
      authType: 'bearer',
      token: 'secret_bearer_token_xyz'
    }, { fetchFn: mockFetch });

    const health = await connector.testConnection();

    assert.strictEqual(health.connected, true);
    assert.strictEqual(capturedHeader, 'Bearer secret_bearer_token_xyz');
  });

  // 3. Basic HTTP Auth
  await t.test('3. testConnection verifies endpoint connectivity with Basic HTTP auth', async () => {
    let capturedHeader = '';

    const mockFetch = async (_url: any, opts: any) => {
      capturedHeader = opts.headers['Authorization'];
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'healthy', name: 'Basic Store' })
      } as any;
    };

    const connector = new CustomApiConnector(storeUrl, {
      authType: 'basic',
      username: 'api_user',
      password: 'api_password'
    }, { fetchFn: mockFetch });

    const health = await connector.testConnection();

    assert.strictEqual(health.connected, true);
    const expectedB64 = Buffer.from('api_user:api_password').toString('base64');
    assert.strictEqual(capturedHeader, `Basic ${expectedB64}`);
  });

  // 4. Authentication Failure (HTTP 401)
  await t.test('4. Authentication failure: HTTP 401 returns connected: false', async () => {
    const mockFetch = async () => ({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      text: async () => 'Invalid credentials'
    } as any);

    const connector = new CustomApiConnector(storeUrl, {
      authType: 'bearer',
      token: 'bad_token'
    }, { fetchFn: mockFetch });

    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /HTTP 401/i);
  });

  // 5. batchPushPrices
  await t.test('5. batchPushPrices formats and dispatches price updates', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true })
      } as any;
    };

    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', token: 'tok' }, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'SOLAR-001', newRetailPrice: 350.00, compareAtPrice: 399.00, externalProductId: 'ext_1' }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.syncedCount, 1);
    assert.strictEqual(capturedBody.updates[0].sku, 'SOLAR-001');
    assert.strictEqual(capturedBody.updates[0].price, 350.00);
    assert.strictEqual(capturedBody.updates[0].compareAtPrice, 399.00);
  });

  // 6. batchPushInventory
  await t.test('6. batchPushInventory formats and dispatches stock updates', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true })
      } as any;
    };

    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', token: 'tok' }, { fetchFn: mockFetch });
    const result = await connector.batchPushInventory([
      { sku: 'SOLAR-001', newStockQuantity: 25, stockStatus: 'in_stock' }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(capturedBody.updates[0].sku, 'SOLAR-001');
    assert.strictEqual(capturedBody.updates[0].stockQuantity, 25);
  });

  // 7. batchPushProducts
  await t.test('7. batchPushProducts dispatches full product catalog items', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true })
      } as any;
    };

    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', token: 'tok' }, { fetchFn: mockFetch });
    const result = await connector.batchPushProducts([
      { sku: 'SOLAR-001', name: 'Solar Inverter', retailPrice: 350.00, stockQuantity: 10, stockStatus: 'in_stock' }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(capturedBody.products[0].sku, 'SOLAR-001');
  });

  // 8. fetchCatalog
  await t.test('8. fetchCatalog parses external catalog page', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        products: [
          {
            id: 'ext_1',
            sku: 'SKU-001',
            name: 'Custom Product 1',
            price: 50.00,
            stockQuantity: 10
          }
        ],
        hasMore: false
      })
    } as any);

    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', token: 'tok' }, { fetchFn: mockFetch });
    const page = await connector.fetchCatalog('1', 50);

    assert.strictEqual(page.products.length, 1);
    assert.strictEqual(page.products[0].id, 'ext_1');
    assert.strictEqual(page.products[0].sku, 'SKU-001');
    assert.strictEqual(page.hasMore, false);
  });

  // 9. Throttling & Retry Exhaustion
  await t.test('9. Handles HTTP 429 backoff and fails when retries exhausted', async () => {
    let calls = 0;
    const mockFetch = async () => {
      calls++;
      return {
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        text: async () => 'Rate limit exceeded'
      } as any;
    };

    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', token: 'tok' }, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([{ sku: 'SKU-1', newRetailPrice: 10 }]);

    assert.strictEqual(calls, 3, 'Should retry up to max retries');
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.failedCount, 1);
  });

  // 10. Network Failure
  await t.test('10. Network failure / connection reset is reported gracefully', async () => {
    const mockFetch = async () => {
      throw new Error('fetch failed: ENOTFOUND');
    };

    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', token: 'tok' }, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /ENOTFOUND/);
  });

  // 11. Outbound Webhook Signing
  await t.test('11. Outbound webhook signing generates valid HMAC-SHA256 signature with timestamp', () => {
    const payload = { event: 'catalog.price.updated', sku: 'SOLAR-001', newPrice: 350.00 };
    const { signature, timestamp } = CustomApiConnector.signWebhookPayload(payload, secretKey);

    assert.ok(signature);
    assert.ok(timestamp);

    const rawBody = JSON.stringify(payload);
    const expected = crypto.createHmac('sha256', secretKey).update(`${timestamp}.${rawBody}`).digest('hex');
    assert.strictEqual(signature, expected);
  });

  // 12. Inbound Webhook Verification & Edge Cases
  await t.test('12. Inbound webhook verification: valid signatures, replay defense, and edge cases', () => {
    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', webhookSecret: secretKey });
    const payload = JSON.stringify({ event: 'inventory.alert', sku: 'SOLAR-001', stock: 5 });
    const now = Date.now();

    // Valid recent signature
    const { signature, timestamp } = CustomApiConnector.signWebhookPayload(payload, secretKey, now);
    const validRes = connector.verifyWebhook(payload, {
      'x-syncpricer-signature': signature,
      'x-syncpricer-timestamp': String(timestamp)
    });
    assert.strictEqual(validRes.isValid, true);

    // Replay attack: 10 minutes in the past
    const pastTime = Date.now() - (10 * 60 * 1000);
    const { signature: replaySig, timestamp: replayTs } = CustomApiConnector.signWebhookPayload(payload, secretKey, pastTime);
    const replayRes = connector.verifyWebhook(payload, {
      'x-syncpricer-signature': replaySig,
      'x-syncpricer-timestamp': String(replayTs)
    });
    assert.strictEqual(replayRes.isValid, false);
    assert.match(replayRes.reason || '', /replay protection rejection/i);

    // Tampered signature
    const tamperedRes = connector.verifyWebhook(payload, {
      'x-syncpricer-signature': 'tampered_signature_hex',
      'x-syncpricer-timestamp': String(now)
    });
    assert.strictEqual(tamperedRes.isValid, false);

    // Missing signature header
    const missingRes = connector.verifyWebhook(payload, {});
    assert.strictEqual(missingRes.isValid, false);
    assert.match(missingRes.reason || '', /Missing X-SyncPricer-Signature/i);

    // Missing webhookSecret
    const noSecret = new CustomApiConnector(storeUrl, { authType: 'bearer' });
    const noSecretRes = noSecret.verifyWebhook(payload, { 'x-syncpricer-signature': signature });
    assert.strictEqual(noSecretRes.isValid, false);
    assert.match(noSecretRes.reason || '', /No webhook secret/i);
  });

  // 13. Phase 3.2: Immediate costPrice Stripping on batchPushProducts
  await t.test('13. batchPushProducts strips costPrice and internal fields before dispatching outbound HTTP payload', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true })
      } as any;
    };

    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', token: 'tok' }, { fetchFn: mockFetch });

    const productsToPush = [
      {
        sku: 'SEC-WIDGET-01',
        name: 'Industrial Widget',
        retailPrice: 299.99,
        costPrice: 120.00, // CONFIDENTIAL COST FIELD MUST BE STRIPPED
        stockQuantity: 45,
        stockStatus: 'in_stock',
        category: 'Hardware',
        externalProductId: 'ext_999'
      }
    ];

    const result = await connector.batchPushProducts(productsToPush);
    assert.strictEqual(result.success, true);
    assert.notStrictEqual(capturedBody, null);
    assert.strictEqual(capturedBody.products.length, 1);

    const pushed = capturedBody.products[0];
    assert.strictEqual(pushed.sku, 'SEC-WIDGET-01');
    assert.strictEqual(pushed.name, 'Industrial Widget');
    assert.strictEqual(pushed.retailPrice, 299.99);
    assert.strictEqual(pushed.stockQuantity, 45);

    // CRITICAL: costPrice must NOT exist in outbound payload
    assert.strictEqual('costPrice' in pushed, false, 'costPrice must be stripped from outbound payload');
    assert.strictEqual('cost_price' in pushed, false, 'cost_price must be absent');
    assert.strictEqual(JSON.stringify(capturedBody).includes('120.00'), false);
    assert.strictEqual(JSON.stringify(capturedBody).includes('costPrice'), false);
  });

  // 14. Phase 3.2: fetchCatalog with Declarative Mapping vs Fallback
  await t.test('14. fetchCatalog uses active declarative field mapping when configured', async () => {
    const mockCatalogPayload = {
      api_data: {
        records: [
          {
            product_code: 'CUSTOM-PROD-77',
            product_title: 'Custom ERP Gadget',
            amount: '149.50 USD',
            on_hand: '80'
          }
        ]
      }
    };

    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => mockCatalogPayload
    } as any);

    const connector = new CustomApiConnector(storeUrl, { authType: 'bearer', token: 'tok' }, {
      fetchFn: mockFetch,
      mappingConfig: {
        version: 1,
        inbound: {
          catalog: {
            productsArrayPath: 'api_data.records',
            fields: [
              { sourcePath: 'product_code', targetField: 'sku' },
              { sourcePath: 'product_title', targetField: 'name' },
              { sourcePath: 'amount', targetField: 'retailPrice', operators: [{ operator: 'parse_price' }] },
              { sourcePath: 'on_hand', targetField: 'stockQuantity', operators: [{ operator: 'to_integer' }] }
            ]
          }
        }
      }
    });

    const page = await connector.fetchCatalog();
    assert.strictEqual(page.products.length, 1);
    assert.strictEqual(page.products[0].sku, 'CUSTOM-PROD-77');
    assert.strictEqual(page.products[0].title, 'Custom ERP Gadget');
    assert.strictEqual(page.products[0].variants[0].price, 149.5);
    assert.strictEqual(page.products[0].variants[0].stockQuantity, 80);
  });
});
