import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { SyncPricerRepository, runWithTenant } from '../../packages/database/src/index.ts';
import { createApiServer } from '../../apps/api/src/server.ts';
import { encryptCredentials } from '../../packages/connectors/src/crypto.ts';

test('Webhook Integration & Security Tests (Inbound HMAC & Outbound Subscriptions)', async (t) => {
  const repo = new SyncPricerRepository();

  const tenantA = await repo.createTenant({
    slug: 'webhook-tenant-alpha',
    name: 'Alpha Webhook Corp',
    company_email: 'webhooks@alpha.com'
  });

  const tenantB = await repo.createTenant({
    slug: 'webhook-tenant-beta',
    name: 'Beta Webhook Corp',
    company_email: 'webhooks@beta.com'
  });

  let alphaKey = '';
  let betaKey = '';

  await runWithTenant({ tenantId: tenantA.id }, async () => {
    const k = await repo.createApiKey({
      name: 'Alpha Webhook Key',
      scopes: ['read:webhooks', 'write:webhooks', 'read:products', 'write:products'],
      created_by: 'admin@alpha.com'
    });
    alphaKey = k.secretKey;

    // Create an initial product
    await repo.createProduct({
      sku: 'SHOPIFY-SYNC-SKU',
      name: 'Shopify Sync Item',
      retail_price: 50.00,
      stock_quantity: 10
    });

    // Create a Shopify store entry in DB
    await repo.createStore({
      platform: 'shopify',
      name: 'Alpha Shopify Store',
      url: 'https://alpha-store.myshopify.com',
      encrypted_credentials: encryptCredentials({
        apiSecret: 'shpss_secret_key_12345',
        accessToken: 'shpat_token_67890'
      })
    });
  });

  await runWithTenant({ tenantId: tenantB.id }, async () => {
    const k = await repo.createApiKey({
      name: 'Beta Webhook Key',
      scopes: ['read:webhooks', 'write:webhooks'],
      created_by: 'admin@beta.com'
    });
    betaKey = k.secretKey;
  });

  const apiApp = createApiServer(repo);
  const port = await apiApp.listen(0);
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await apiApp.close();
  });

  // TEST 1: Shopify Inbound Webhook
  await t.test('1. Inbound Shopify Webhook: Valid HMAC-SHA256 signature updates catalog', async () => {
    const payload = {
      id: 99887766,
      title: 'Shopify Sync Item',
      variants: [
        {
          sku: 'SHOPIFY-SYNC-SKU',
          price: '59.99',
          inventory_quantity: 25
        }
      ]
    };

    const rawBody = Buffer.from(JSON.stringify(payload));
    const validHmac = crypto
      .createHmac('sha256', 'shpss_secret_key_12345')
      .update(rawBody)
      .digest('base64');

    // A. Valid signature
    const validRes = await fetch(`${baseUrl}/api/v1/webhooks/shopify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Topic': 'products/update',
        'X-Shopify-Shop-Domain': 'alpha-store.myshopify.com',
        'X-Shopify-Hmac-Sha256': validHmac
      },
      body: rawBody
    });

    assert.strictEqual(validRes.status, 200);
    const validData = await validRes.json();
    assert.strictEqual(validData.success, true);
    assert.strictEqual(validData.received, true);

    // B. Invalid signature
    const invalidRes = await fetch(`${baseUrl}/api/v1/webhooks/shopify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Topic': 'products/update',
        'X-Shopify-Shop-Domain': 'alpha-store.myshopify.com',
        'X-Shopify-Hmac-Sha256': 'dGFtcGVyZWRfc2lnbmF0dXJlX2ZvcmdlZA=='
      },
      body: rawBody
    });

    assert.strictEqual(invalidRes.status, 401);
    const invalidData = await invalidRes.json();
    assert.strictEqual(invalidData.status, 401);
    assert.strictEqual(invalidData.code, 'INVALID_WEBHOOK_SIGNATURE');
  });

  // TEST 2: WooCommerce Inbound Webhook
  await t.test('2. Inbound WooCommerce Webhook: Valid HMAC-SHA256 signature passes; forged fails', async () => {
    const payload = {
      id: 1234,
      name: 'WooCommerce Product Item',
      price: '89.00',
      stock_quantity: 40
    };

    const rawBody = Buffer.from(JSON.stringify(payload));
    const secret = process.env.WOOCOMMERCE_WEBHOOK_SECRET || 'whsec_wc_secret_key';
    const validHmac = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('base64');

    // A. Valid signature
    const validRes = await fetch(`${baseUrl}/api/v1/webhooks/woocommerce`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-WC-Webhook-Topic': 'product.updated',
        'X-WC-Webhook-Signature': validHmac
      },
      body: rawBody
    });

    assert.strictEqual(validRes.status, 200);
    const validData = await validRes.json();
    assert.strictEqual(validData.success, true);

    // B. Forged signature
    const forgedRes = await fetch(`${baseUrl}/api/v1/webhooks/woocommerce`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-WC-Webhook-Topic': 'product.updated',
        'X-WC-Webhook-Signature': 'aW52YWxpZF9zaWduYXR1cmVfaGVyZQ=='
      },
      body: rawBody
    });

    assert.strictEqual(forgedRes.status, 401);
  });

  // TEST 3: Custom Inbound Webhook with Replay Attack Protection
  await t.test('3. Inbound Custom Webhook: Signature verification and 5-minute replay attack rejection', async () => {
    const payload = { event: 'inventory.depleted', sku: 'CUSTOM-SKU-99', quantity: 0 };
    const rawBody = Buffer.from(JSON.stringify(payload));
    const secret = process.env.CUSTOM_WEBHOOK_SECRET || 'whsec_custom_signed_webhook_secret_key';

    // A. Valid recent signature (current timestamp)
    const now = Math.floor(Date.now() / 1000);
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${now}.${rawBody.toString('utf8')}`)
      .digest('hex');

    const validRes = await fetch(`${baseUrl}/api/v1/webhooks/custom`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SyncPricer-Timestamp': String(now),
        'X-SyncPricer-Signature': `t=${now},v1=${validSig}`
      },
      body: rawBody
    });

    assert.strictEqual(validRes.status, 200);
    const validData = await validRes.json();
    assert.strictEqual(validData.received, true);

    // B. Replay attack: Timestamp 10 minutes (600s) in the past
    const pastTime = now - 600;
    const replaySig = crypto
      .createHmac('sha256', secret)
      .update(`${pastTime}.${rawBody.toString('utf8')}`)
      .digest('hex');

    const replayRes = await fetch(`${baseUrl}/api/v1/webhooks/custom`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SyncPricer-Timestamp': String(pastTime),
        'X-SyncPricer-Signature': `t=${pastTime},v1=${replaySig}`
      },
      body: rawBody
    });

    assert.strictEqual(replayRes.status, 401);
    const replayData = await replayRes.json();
    assert.strictEqual(replayData.code, 'INVALID_WEBHOOK_SIGNATURE');
    assert.match(replayData.detail, /replay protection rejection|timestamp expired/i);
  });

  // TEST 4: Outbound Webhook Subscriptions Management & Isolation
  let subscriptionId = '';
  await t.test('4. Webhook Subscriptions: Create, List, and Delete with Tenant Isolation', async () => {
    // A. Tenant A creates subscription
    const createRes = await fetch(`${baseUrl}/api/v1/webhooks/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alphaKey}`
      },
      body: JSON.stringify({
        url: 'https://webhook.site/syncpricer-endpoint',
        events: ['catalog.updated', 'import.applied'],
        secret_key: 'whsec_merchant_custom_secret'
      })
    });

    assert.strictEqual(createRes.status, 201);
    const createData = await createRes.json();
    assert.strictEqual(createData.data.url, 'https://webhook.site/syncpricer-endpoint');
    assert.deepStrictEqual(createData.data.events, ['catalog.updated', 'import.applied']);
    subscriptionId = createData.data.id;

    // B. Tenant A lists subscriptions
    const listRes = await fetch(`${baseUrl}/api/v1/webhooks/subscriptions`, {
      headers: { Authorization: `Bearer ${alphaKey}` }
    });
    assert.strictEqual(listRes.status, 200);
    const listData = await listRes.json();
    assert.strictEqual(listData.data.length, 1);
    assert.strictEqual(listData.data[0].id, subscriptionId);

    // C. Negative Intrusion: Tenant B cannot see Tenant A's subscription
    const betaListRes = await fetch(`${baseUrl}/api/v1/webhooks/subscriptions`, {
      headers: { Authorization: `Bearer ${betaKey}` }
    });
    assert.strictEqual(betaListRes.status, 200);
    const betaListData = await betaListRes.json();
    assert.strictEqual(betaListData.data.length, 0);

    // D. Tenant A deletes subscription
    const delRes = await fetch(`${baseUrl}/api/v1/webhooks/subscriptions/${subscriptionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alphaKey}` }
    });
    assert.strictEqual(delRes.status, 200);

    // E. Verify deletion
    const listAfterRes = await fetch(`${baseUrl}/api/v1/webhooks/subscriptions`, {
      headers: { Authorization: `Bearer ${alphaKey}` }
    });
    const listAfterData = await listAfterRes.json();
    assert.strictEqual(listAfterData.data.length, 0);
  });
});
