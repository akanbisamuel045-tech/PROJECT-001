import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { WooCommerceConnector } from '../../packages/connectors/src/index.ts';

test('WooCommerce Connector Unit & Robustness Tests', async (t) => {
  const storeUrl = 'https://wc-test.example.com';
  const credentials = {
    consumerKey: 'ck_test_123',
    consumerSecret: 'cs_test_456',
    webhookSecret: 'whsec_wc_secret_key'
  };

  // 1. Connection Health Verification
  await t.test('1. testConnection verifies system status, WC version, and latency', async () => {
    let requestedUrl = '';
    let authHeader = '';

    const mockFetch = async (url: any, opts: any) => {
      requestedUrl = url.toString();
      authHeader = opts.headers['Authorization'];
      return {
        ok: true,
        status: 200,
        json: async () => ({
          environment: {
            site_title: 'Demo Hardware Store',
            version: '8.9.2',
            wp_version: '6.5.3'
          },
          settings: {
            currency: 'USD'
          }
        })
      } as any;
    };

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, true);
    assert.strictEqual(health.platform, 'woocommerce');
    assert.strictEqual(health.storeName, 'Demo Hardware Store');
    assert.ok(requestedUrl.includes('/wp-json/wc/v3/system_status'));
    assert.ok(authHeader.startsWith('Basic '));
    assert.ok(health.details, 'health.details should be defined');
    assert.strictEqual(health.details.wcVersion, '8.9.2');
  });

  // 2. Connection Health Fallback via /products probe
  await t.test('2. testConnection falls back to /products probe when system_status is restricted', async () => {
    const mockFetch = async (url: any) => {
      const urlStr = url.toString();
      if (urlStr.includes('/system_status')) {
        return {
          ok: false,
          status: 403,
          statusText: 'Forbidden',
          json: async () => ({ code: 'woocommerce_rest_cannot_view', message: 'Sorry, you cannot view system status.' })
        } as any;
      }
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 1, name: 'Sample Item' }]
      } as any;
    };

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, true);
    assert.match(health.message || '', /Connected to WooCommerce products endpoint/i);
  });

  // 3. Authentication Failure (HTTP 401)
  await t.test('3. Authentication failure: HTTP 401 Unauthorized returns connected: false', async () => {
    const mockFetch = async () => ({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ code: 'woocommerce_rest_cannot_view', message: 'Consumer secret is invalid.' })
    } as any);

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /Consumer secret is invalid/i);
  });

  // 4. fetchCatalog parses WooCommerce products and variations
  await t.test('4. fetchCatalog parses WooCommerce products into normalized catalog', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => [
        {
          id: 101,
          name: 'Solar Inverter 5kW',
          sku: 'INV-5KW-HYBRID',
          regular_price: '1200.00',
          sale_price: '',
          price: '1200.00',
          stock_quantity: 15,
          status: 'publish',
          categories: [{ name: 'Inverters' }],
          variations: [201, 202]
        }
      ]
    } as any);

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const catalog = await connector.fetchCatalog('1', 10);

    assert.strictEqual(catalog.products.length, 1);
    assert.strictEqual(catalog.products[0].id, '101');
    assert.strictEqual(catalog.products[0].title, 'Solar Inverter 5kW');
    assert.strictEqual(catalog.products[0].sku, 'INV-5KW-HYBRID');
    assert.strictEqual(catalog.products[0].variants.length, 2);
    assert.strictEqual(catalog.products[0].variants[0].id, '201');
  });

  // 5. batchPushPrices dispatches updates via /products/batch
  await t.test('5. batchPushPrices dispatches updates via /products/batch', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          update: [
            { id: 101, regular_price: '1299.99' },
            { id: 102, regular_price: '499.00' }
          ]
        })
      } as any;
    };

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'INV-5KW', externalProductId: '101', newRetailPrice: 1299.99 },
      { sku: 'BAT-10KW', externalProductId: '102', newRetailPrice: 499.00 }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.syncedCount, 2);
    assert.strictEqual(result.failedCount, 0);
    assert.strictEqual(capturedBody.update.length, 2);
    assert.strictEqual(capturedBody.update[0].id, 101);
    assert.strictEqual(capturedBody.update[0].regular_price, '1299.99');
  });

  // 6. Partial product update failures in batch response
  await t.test('6. Partial failure: identifies failed items inside batch response', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        update: [
          { id: 101, regular_price: '1299.99' },
          { id: 999, error: { code: 'woocommerce_rest_invalid_id', message: 'Product ID is invalid.' } }
        ]
      })
    } as any);

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'VALID-SKU', externalProductId: '101', newRetailPrice: 1299.99 },
      { sku: 'INVALID-SKU', externalProductId: '999', newRetailPrice: 99.99 }
    ]);

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.syncedCount, 1);
    assert.strictEqual(result.failedCount, 1);
    assert.match(result.results[1].error || '', /Product ID is invalid/);
  });

  // 7. batchPushInventory manages stock_quantity and stock_status
  await t.test('7. batchPushInventory manages stock_quantity and stock_status', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          update: [{ id: 101, stock_quantity: 45, stock_status: 'instock' }]
        })
      } as any;
    };

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushInventory([
      { sku: 'INV-5KW', externalProductId: '101', newStockQuantity: 45 }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(capturedBody.update[0].manage_stock, true);
    assert.strictEqual(capturedBody.update[0].stock_quantity, 45);
    assert.strictEqual(capturedBody.update[0].stock_status, 'instock');
  });

  // 8. batchPushProducts creates and updates products via batch
  await t.test('8. batchPushProducts dispatches creates and updates', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          create: [{ id: 501, name: 'New Panel', sku: 'PANEL-NEW' }],
          update: [{ id: 101, name: 'Existing Inverter' }]
        })
      } as any;
    };

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushProducts([
      { sku: 'PANEL-NEW', name: 'New Panel', retailPrice: 250.00, stockQuantity: 50, stockStatus: 'instock' },
      { sku: 'INV-5KW', externalProductId: '101', name: 'Existing Inverter', retailPrice: 1199.00, stockQuantity: 20, stockStatus: 'instock' }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.syncedCount, 2);
    assert.strictEqual(capturedBody.create.length, 1);
    assert.strictEqual(capturedBody.update.length, 1);
  });

  // 9. Rate Limiting: 429 backoff with Retry-After header
  await t.test('9. Rate Limiting: Handles 429 rate limit backoff and retries successfully', async () => {
    let callCount = 0;

    const mockFetch = async () => {
      callCount++;
      if (callCount === 1) {
        return {
          ok: false,
          status: 429,
          headers: new Headers({ 'retry-after': '0' }),
          json: async () => ({ message: 'Rate limit exceeded' })
        } as any;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ update: [{ id: 200, regular_price: '50.00' }] })
      } as any;
    };

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'TEST', externalProductId: '200', newRetailPrice: 50.00 }
    ]);

    assert.strictEqual(callCount, 2, 'Should have retried after initial 429');
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.syncedCount, 1);
  });

  // 10. Gateway Error: 503 backoff recovery
  await t.test('10. Gateway Error: Handles 503 temporary unavailable and retries', async () => {
    let callCount = 0;

    const mockFetch = async () => {
      callCount++;
      if (callCount === 1) {
        return {
          ok: false,
          status: 503,
          headers: new Headers({ 'retry-after': '0' }),
          json: async () => ({ message: 'Service Unavailable' })
        } as any;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ update: [{ id: 300, regular_price: '75.00' }] })
      } as any;
    };

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'TEST-503', externalProductId: '300', newRetailPrice: 75.00 }
    ]);

    assert.strictEqual(callCount, 2);
    assert.strictEqual(result.success, true);
  });

  // 11. Retry Exhaustion
  await t.test('11. Retry exhaustion: Persistent 503 after max retries fails cleanly', async () => {
    const mockFetch = async () => ({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
      headers: new Headers({ 'retry-after': '0' }),
      json: async () => ({ message: 'Server overloaded' })
    } as any);

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'EXHAUST', externalProductId: '400', newRetailPrice: 100 }
    ]);

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.failedCount, 1);
    assert.match(result.results[0].error || '', /Server overloaded/i);
  });

  // 12. Network Failure / Connection Error
  await t.test('12. Network error / connection timeout is caught and reported', async () => {
    const mockFetch = async () => {
      throw new Error('fetch failed: ETIMEDOUT');
    };

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /ETIMEDOUT/);
  });

  // 13. Malformed JSON Response
  await t.test('13. Malformed external response: Non-JSON response is caught', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON at position 0');
      }
    } as any);

    const connector = new WooCommerceConnector(storeUrl, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /JSON/i);
  });

  // 14. Webhook Verification & Timing Attack Immunity
  await t.test('14. Verifies HMAC-SHA256 signature on incoming webhooks and edge cases', () => {
    const connector = new WooCommerceConnector(storeUrl, credentials);
    const rawPayload = JSON.stringify({ id: 101, name: 'Product Updated on Store' });

    // Valid signature
    const validSig = crypto
      .createHmac('sha256', credentials.webhookSecret)
      .update(rawPayload)
      .digest('base64');

    const validResult = connector.verifyWebhook(rawPayload, {
      'x-wc-webhook-signature': validSig,
      'x-wc-webhook-topic': 'product.updated'
    });
    assert.strictEqual(validResult.isValid, true);
    assert.strictEqual(validResult.event, 'product.updated');

    // Forged signature
    const invalidResult = connector.verifyWebhook(rawPayload, {
      'x-wc-webhook-signature': 'FORGED_SIGNATURE_HERE=='
    });
    assert.strictEqual(invalidResult.isValid, false);
    assert.match(invalidResult.reason || '', /mismatch/i);

    // Truncated signature length
    const shortResult = connector.verifyWebhook(rawPayload, {
      'x-wc-webhook-signature': 'short_sig'
    });
    assert.strictEqual(shortResult.isValid, false);
    assert.match(shortResult.reason || '', /length mismatch/i);

    // Missing signature header
    const missingResult = connector.verifyWebhook(rawPayload, {});
    assert.strictEqual(missingResult.isValid, false);
    assert.match(missingResult.reason || '', /Missing X-WC-Webhook-Signature/i);

    // Missing webhookSecret on connector
    const noSecretConnector = new WooCommerceConnector(storeUrl, { consumerKey: 'k', consumerSecret: 's' });
    const noSecretResult = noSecretConnector.verifyWebhook(rawPayload, { 'x-wc-webhook-signature': validSig });
    assert.strictEqual(noSecretResult.isValid, false);
    assert.match(noSecretResult.reason || '', /No webhook secret/i);
  });
});
