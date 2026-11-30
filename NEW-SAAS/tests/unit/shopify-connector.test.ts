import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { ShopifyConnector } from '../../packages/connectors/src/shopify-connector.ts';

test('Shopify Connector Unit & Robustness Tests', async (t) => {
  const shopDomain = 'demo-store.myshopify.com';
  const credentials = {
    accessToken: 'shpat_test_access_token_12345',
    apiKey: 'shopify_api_key_abc',
    apiSecret: 'shopify_app_secret_xyz',
    apiVersion: '2026-10',
    locationId: 'gid://shopify/Location/12345678'
  };

  // 1. OAuth Authorization URL
  await t.test('1. buildOAuthUrl constructs valid merchant authorization redirect URL', () => {
    const url = ShopifyConnector.buildOAuthUrl(
      'my-shop.myshopify.com',
      'app_client_id_100',
      'https://syncpricer.io/v1/auth/shopify/callback',
      'random_state_nonce_456',
      ['read_products', 'write_products']
    );

    const parsed = new URL(url);
    assert.strictEqual(parsed.hostname, 'my-shop.myshopify.com');
    assert.strictEqual(parsed.pathname, '/admin/oauth/authorize');
    assert.strictEqual(parsed.searchParams.get('client_id'), 'app_client_id_100');
    assert.strictEqual(parsed.searchParams.get('scope'), 'read_products,write_products');
    assert.strictEqual(parsed.searchParams.get('state'), 'random_state_nonce_456');
  });

  // 2. OAuth Callback Verification
  await t.test('2. verifyOAuthCallback validates HMAC signature over query parameters', () => {
    const secret = 'test_secret_123';
    const params: Record<string, string> = {
      code: 'auth_code_from_shopify',
      shop: 'my-shop.myshopify.com',
      state: 'nonce_state_val',
      timestamp: '1700000000'
    };

    // Calculate valid HMAC
    const sorted = Object.keys(params).sort().map(k => `${k}=${params[k]}`).join('&');
    const validHmac = crypto.createHmac('sha256', secret).update(sorted).digest('hex');

    const valid = ShopifyConnector.verifyOAuthCallback({ ...params, hmac: validHmac }, secret);
    assert.strictEqual(valid, true, 'Valid OAuth callback HMAC must pass');

    const invalid = ShopifyConnector.verifyOAuthCallback({ ...params, hmac: 'forged_hmac_hex' }, secret);
    assert.strictEqual(invalid, false, 'Tampered OAuth callback must be rejected');

    const missing = ShopifyConnector.verifyOAuthCallback({ ...params }, secret);
    assert.strictEqual(missing, false, 'Missing HMAC must fail');
  });

  // 3. Connection Health & Version Response Verification
  await t.test('3. testConnection verifies 2026-10 version and X-Shopify-API-Version header', async () => {
    let capturedAuth = '';
    let capturedEndpoint = '';

    const mockFetch = async (url: any, opts: any) => {
      capturedEndpoint = url.toString();
      capturedAuth = opts.headers['X-Shopify-Access-Token'];
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          'x-shopify-api-version': '2026-10'
        }),
        json: async () => ({
          data: {
            shop: {
              name: 'Gadget World Plus',
              myshopifyDomain: 'demo-store.myshopify.com',
              currencyCode: 'USD',
              plan: { displayName: 'Shopify Plus' }
            }
          },
          extensions: {
            cost: {
              throttleStatus: { currentlyAvailable: 950, restoreRate: 50 }
            }
          }
        })
      } as any;
    };

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, true);
    assert.strictEqual(health.platform, 'shopify');
    assert.strictEqual(health.storeName, 'Gadget World Plus');
    assert.strictEqual(capturedAuth, 'shpat_test_access_token_12345');
    assert.ok(capturedEndpoint.includes('/admin/api/2026-10/graphql.json'));
    assert.strictEqual(health.apiVersion, '2026-10');
    assert.ok(health.details, 'health.details should be defined');
    assert.strictEqual(health.details.servedApiVersion, '2026-10');
  });

  // 4. API Version Mismatch Detection
  await t.test('4. testConnection detects X-Shopify-API-Version header mismatch when Shopify serves different version', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({
        'x-shopify-api-version': '2025-07' // Older version served by Shopify
      }),
      json: async () => ({
        data: { shop: { name: 'Demo Shop' } }
      })
    } as any);

    const connector = new ShopifyConnector(shopDomain, { ...credentials, apiVersion: '2026-10' }, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /Shopify API version mismatch/i);
    assert.match(health.message || '', /requested "2026-10"/);
    assert.match(health.message || '', /responded with "2025-07"/);
  });

  // 5. Authentication Failure (HTTP 401)
  await t.test('5. Authentication failure: HTTP 401 Unauthorized returns connected: false', async () => {
    const mockFetch = async () => ({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: new Headers(),
      json: async () => ({ errors: 'Invalid API key or access token' })
    } as any);

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /HTTP error 401/i);
  });

  // 6. Throttling and Backoff (HTTP 429 & 503)
  await t.test('6. Throttling: Handles HTTP 429 / 503 with retry-after header and recovers', async () => {
    let callCount = 0;

    const mockFetch = async () => {
      callCount++;
      if (callCount === 1) {
        return {
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
          headers: new Headers({ 'retry-after': '0.01' })
        } as any;
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'x-shopify-api-version': '2026-10' }),
        json: async () => ({
          data: {
            productVariantUpdate: {
              productVariant: { id: 'gid://shopify/ProductVariant/123', price: '49.99' },
              userErrors: []
            }
          }
        })
      } as any;
    };

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'TEST-SKU', externalVariantId: '123', newRetailPrice: 49.99 }
    ]);

    assert.strictEqual(callCount, 2, 'Should have retried after 429');
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.syncedCount, 1);
  });

  // 7. Network / Connection Error Handling
  await t.test('7. Network error / timeout is caught and reported gracefully', async () => {
    const mockFetch = async () => {
      throw new Error('fetch failed: ECONNREFUSED');
    };

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /ECONNREFUSED/);
  });

  // 8. Malformed JSON Response Handling
  await t.test('8. Malformed external response: rejects non-JSON body gracefully', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'x-shopify-api-version': '2026-10' }),
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON at position 0');
      }
    } as any);

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /invalid JSON response/i);
  });

  // 9. GraphQL Execution Errors (Top-Level data.errors)
  await t.test('9. Top-level GraphQL errors in response are extracted and reported', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'x-shopify-api-version': '2026-10' }),
      json: async () => ({
        errors: [
          { message: 'Field "unknownField" does not exist on type "Product"' },
          { message: 'Access denied for inventory operations' }
        ]
      })
    } as any);

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const health = await connector.testConnection();

    assert.strictEqual(health.connected, false);
    assert.match(health.message || '', /Shopify GraphQL error/);
    assert.match(health.message || '', /Field "unknownField"/);
  });

  // 10. batchPushPrices Success
  await t.test('10. batchPushPrices updates variant price via GraphQL mutation with compare-at price', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'x-shopify-api-version': '2026-10' }),
        json: async () => ({
          data: {
            productVariantUpdate: {
              productVariant: { id: 'gid://shopify/ProductVariant/998877', price: '199.99' },
              userErrors: []
            }
          }
        })
      } as any;
    };

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'AUDIO-EAR-PRO', externalVariantId: '998877', newRetailPrice: 199.99, compareAtPrice: 229.99 }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.syncedCount, 1);
    assert.strictEqual(capturedBody.variables.input.price, '199.99');
    assert.strictEqual(capturedBody.variables.input.compareAtPrice, '229.99');
  });

  // 11. batchPushPrices Partial Failure (userErrors)
  await t.test('11. batchPushPrices handles item-level userErrors correctly', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'x-shopify-api-version': '2026-10' }),
      json: async () => ({
        data: {
          productVariantUpdate: {
            productVariant: null,
            userErrors: [{ field: ['price'], message: 'Price cannot be negative' }]
          }
        }
      })
    } as any);

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushPrices([
      { sku: 'BAD-SKU', externalVariantId: '111', newRetailPrice: -10 }
    ]);

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.failedCount, 1);
    assert.match(result.results[0].error || '', /Price cannot be negative/);
  });

  // 12. batchPushPrices Missing Variant ID
  await t.test('12. batchPushPrices rejects update when external variant ID is missing', async () => {
    const connector = new ShopifyConnector(shopDomain, credentials);
    const result = await connector.batchPushPrices([
      { sku: 'NO-ID-SKU', newRetailPrice: 100 }
    ]);

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.failedCount, 1);
    assert.match(result.results[0].error || '', /Missing external variant ID/i);
  });

  // 13. batchPushInventory with Target Location
  await t.test('13. batchPushInventory dispatches inventorySetQuantities mutation with locationId', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'x-shopify-api-version': '2026-10' }),
        json: async () => ({
          data: {
            inventorySetQuantities: {
              inventoryAdjustmentGroup: { id: 'gid://shopify/InventoryAdjustmentGroup/1' },
              userErrors: []
            }
          }
        })
      } as any;
    };

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushInventory([
      { sku: 'AUDIO-EAR-PRO', externalInventoryItemId: '445566', newStockQuantity: 80 }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(capturedBody.variables.input.name, 'available');
    assert.strictEqual(capturedBody.variables.input.quantities[0].quantity, 80);
    assert.strictEqual(capturedBody.variables.input.quantities[0].locationId, 'gid://shopify/Location/12345678');
  });

  // 14. batchPushProducts with productSet GraphQL Mutation
  await t.test('14. batchPushProducts creates product with productSet GraphQL mutation', async () => {
    let capturedBody: any = null;

    const mockFetch = async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'x-shopify-api-version': '2026-10' }),
        json: async () => ({
          data: {
            productSet: {
              product: { id: 'gid://shopify/Product/888', title: 'Solar Battery Bank' },
              userErrors: []
            }
          }
        })
      } as any;
    };

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const result = await connector.batchPushProducts([
      {
        sku: 'SOLAR-BAT-100',
        name: 'Solar Battery Bank',
        retailPrice: 899.99,
        stockQuantity: 15,
        stockStatus: 'active',
        brand: 'SunPower',
        category: 'Energy'
      }
    ]);

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.syncedCount, 1);
    assert.strictEqual(capturedBody.variables.input.title, 'Solar Battery Bank');
    assert.strictEqual(capturedBody.variables.input.vendor, 'SunPower');
    assert.strictEqual(result.results[0].externalProductId, 'gid://shopify/Product/888');
  });

  // 15. fetchCatalog with Cursor Pagination
  await t.test('15. fetchCatalog parses paginated products and variants', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'x-shopify-api-version': '2026-10' }),
      json: async () => ({
        data: {
          products: {
            pageInfo: { hasNextPage: true, endCursor: 'cursor_xyz_100' },
            nodes: [
              {
                id: 'gid://shopify/Product/1',
                title: 'Inverter 3kW',
                status: 'ACTIVE',
                productType: 'Inverters',
                vendor: 'Solis',
                updatedAt: '2026-11-14T00:00:00Z',
                variants: {
                  nodes: [
                    {
                      id: 'gid://shopify/ProductVariant/10',
                      sku: 'INV-3KW',
                      price: '799.00',
                      compareAtPrice: '899.00',
                      inventoryQuantity: 25,
                      inventoryItem: { id: 'gid://shopify/InventoryItem/50' }
                    }
                  ]
                }
              }
            ]
          }
        }
      })
    } as any);

    const connector = new ShopifyConnector(shopDomain, credentials, { fetchFn: mockFetch });
    const page = await connector.fetchCatalog(undefined, 10);

    assert.strictEqual(page.products.length, 1);
    assert.strictEqual(page.products[0].id, 'gid://shopify/Product/1');
    assert.strictEqual(page.products[0].status, 'active');
    assert.strictEqual(page.products[0].variants[0].sku, 'INV-3KW');
    assert.strictEqual(page.products[0].variants[0].price, 799.00);
    assert.strictEqual(page.hasMore, true);
    assert.strictEqual(page.nextCursor, 'cursor_xyz_100');
  });

  // 16. Webhook Verification & Timing Attack Immunity
  await t.test('16. Verifies X-Shopify-Hmac-Sha256 webhook authenticity and edge cases', () => {
    const connector = new ShopifyConnector(shopDomain, credentials);
    const rawPayload = JSON.stringify({ id: 12345, title: 'Updated Shopify Product' });

    // Valid HMAC
    const validSig = crypto
      .createHmac('sha256', credentials.apiSecret)
      .update(rawPayload)
      .digest('base64');

    const validRes = connector.verifyWebhook(rawPayload, {
      'x-shopify-hmac-sha256': validSig,
      'x-shopify-topic': 'products/update'
    });
    assert.strictEqual(validRes.isValid, true);
    assert.strictEqual(validRes.event, 'products/update');

    // Forged signature
    const invalidRes = connector.verifyWebhook(rawPayload, {
      'x-shopify-hmac-sha256': 'INVALID_BASE64_HMAC=='
    });
    assert.strictEqual(invalidRes.isValid, false);

    // Truncated / mismatched length signature (tests timingSafeEqual length guard)
    const shortRes = connector.verifyWebhook(rawPayload, {
      'x-shopify-hmac-sha256': 'short_sig'
    });
    assert.strictEqual(shortRes.isValid, false);
    assert.match(shortRes.reason || '', /length mismatch/i);

    // Missing signature header
    const missingRes = connector.verifyWebhook(rawPayload, {});
    assert.strictEqual(missingRes.isValid, false);
    assert.match(missingRes.reason || '', /Missing X-Shopify-Hmac-Sha256 header/i);

    // Connector without apiSecret configured
    const noSecretConnector = new ShopifyConnector(shopDomain, { accessToken: 'token_only' });
    const noSecretRes = noSecretConnector.verifyWebhook(rawPayload, { 'x-shopify-hmac-sha256': validSig });
    assert.strictEqual(noSecretRes.isValid, false);
    assert.match(noSecretRes.reason || '', /Missing apiSecret/i);
  });
});
