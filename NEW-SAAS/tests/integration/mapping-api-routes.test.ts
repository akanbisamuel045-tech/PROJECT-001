import test from 'node:test';
import assert from 'node:assert';
import { SyncPricerRepository, runWithTenant } from '../../packages/database/src/index.ts';
import { createApiServer } from '../../apps/api/src/server.ts';

test('Mapping REST API Endpoints End-to-End Integration Tests', async (t) => {
  const repo = new SyncPricerRepository();
  repo.clear();

  const tenant = await repo.createTenant({
    slug: 'mapping-api-tenant',
    name: 'Mapping Corp',
    company_email: 'admin@mapping.com'
  });

  let apiKey = '';
  let storeId = '';

  await runWithTenant({ tenantId: tenant.id }, async () => {
    const keyResult = await repo.createApiKey({
      name: 'Full Store Key',
      scopes: ['read:stores', 'write:stores']
    });
    apiKey = keyResult.secretKey;

    const store = await repo.createStore({
      platform: 'custom_api',
      name: 'Custom Mapping Store',
      url: 'https://custom-mapping.example.com',
      encrypted_credentials: {}
    });
    storeId = store.id;
  });

  const apiApp = createApiServer(repo);
  const port = await apiApp.listen(0);
  const baseUrl = `http://localhost:${port}`;

  const validConfig = {
    version: 1,
    inbound: {
      catalog: {
        productsArrayPath: 'items',
        fields: [
          { sourcePath: 'sku', targetField: 'sku' },
          { sourcePath: 'name', targetField: 'name' },
          { sourcePath: 'price', targetField: 'retailPrice', operators: [{ operator: 'parse_price' }] },
          { sourcePath: 'qty', targetField: 'stockQuantity' }
        ]
      }
    }
  };

  t.after(async () => {
    await apiApp.close();
  });

  await t.test('1. POST /api/v1/stores/:storeId/mappings creates a versioned field mapping', async () => {
    const res = await fetch(`${baseUrl}/api/v1/stores/${storeId}/mappings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        mapping_type: 'inbound_catalog',
        config: validConfig
      })
    });

    assert.strictEqual(res.status, 201);
    const data: any = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.data.version, 1);
    assert.strictEqual(data.data.is_active, true);
    assert.strictEqual(data.data.mapping_type, 'inbound_catalog');
  });

  await t.test('2. GET /api/v1/stores/:storeId/mappings/:mappingType returns active mapping', async () => {
    const res = await fetch(`${baseUrl}/api/v1/stores/${storeId}/mappings/inbound_catalog`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`
      }
    });

    assert.strictEqual(res.status, 200);
    const data: any = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.data.version, 1);
    assert.strictEqual(data.data.is_active, true);
  });

  await t.test('3. POST /api/v1/stores/:storeId/mappings creates version 2 and deactivates version 1', async () => {
    const v2Config = { ...validConfig, version: 2 };
    const res = await fetch(`${baseUrl}/api/v1/stores/${storeId}/mappings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        mapping_type: 'inbound_catalog',
        config: v2Config
      })
    });

    assert.strictEqual(res.status, 201);
    const data: any = await res.json();
    assert.strictEqual(data.data.version, 2);
    assert.strictEqual(data.data.is_active, true);
  });

  await t.test('4. GET /api/v1/stores/:storeId/mappings/:mappingType/versions lists historical versions', async () => {
    const res = await fetch(`${baseUrl}/api/v1/stores/${storeId}/mappings/inbound_catalog/versions`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`
      }
    });

    assert.strictEqual(res.status, 200);
    const data: any = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.data.length, 2);
    assert.strictEqual(data.data[0].version, 2);
    assert.strictEqual(data.data[1].version, 1);
  });

  await t.test('5. POST /api/v1/stores/:storeId/mappings/:mappingType/activate activates version 1', async () => {
    const res = await fetch(`${baseUrl}/api/v1/stores/${storeId}/mappings/inbound_catalog/activate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        version: 1
      })
    });

    assert.strictEqual(res.status, 200);
    const data: any = await res.json();
    assert.strictEqual(data.data.version, 1);
    assert.strictEqual(data.data.is_active, true);

    // Verify GET active returns version 1
    const activeRes = await fetch(`${baseUrl}/api/v1/stores/${storeId}/mappings/inbound_catalog`, {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    const activeData: any = await activeRes.json();
    assert.strictEqual(activeData.data.version, 1);
  });

  await t.test('6. POST /api/v1/stores/:storeId/mappings/preview performs dry-run without persistence', async () => {
    const samplePayload = {
      items: [
        { sku: 'PREV-SKU-01', name: 'Preview Item', price: '$99.00', qty: 10 }
      ]
    };

    const res = await fetch(`${baseUrl}/api/v1/stores/${storeId}/mappings/preview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        sample_payload: samplePayload
      })
    });

    assert.strictEqual(res.status, 200);
    const data: any = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.data.isDryRun, true);
    assert.strictEqual(data.data.autoActivated, false);
    assert.strictEqual(data.data.transformedProducts.length, 1);
    assert.strictEqual(data.data.transformedProducts[0].sku, 'PREV-SKU-01');
  });

  await t.test('7. POST /api/v1/stores/:storeId/mappings/discover returns suggestions with human gate', async () => {
    const samplePayload = {
      items: [
        { sku: 'DISC-SKU-01', name: 'Discovery Item', price: 49.99, qty: 5 }
      ]
    };

    const res = await fetch(`${baseUrl}/api/v1/stores/${storeId}/mappings/discover`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        sample_payload: samplePayload
      })
    });

    assert.strictEqual(res.status, 200);
    const data: any = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.human_gate_required, true);
    assert.strictEqual(data.data.autoActivated, false);
    assert.strictEqual(data.data.requiresMerchantApproval, true);
  });
});
