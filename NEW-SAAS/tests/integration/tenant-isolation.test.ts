import test from 'node:test';
import assert from 'node:assert';
import {
  SyncPricerRepository,
  runWithTenant,
  TenantAccessViolationError
} from '../../packages/database/src/index.ts';

test('Tenant Isolation & Row-Level Security (RLS) Integration Tests', async (t) => {
  const repo = new SyncPricerRepository();

  // Create two distinct tenants
  const tenantA = await repo.createTenant({
    slug: 'acme-retail',
    name: 'Acme Retail Inc.',
    company_email: 'admin@acmeretail.com'
  });

  const tenantB = await repo.createTenant({
    slug: 'globex-commerce',
    name: 'Globex Commerce Corp.',
    company_email: 'ops@globexcommerce.com'
  });

  await t.test('1. Uninitialized context: Operations without active tenant context are rejected', async () => {
    // Attempting to query products without runWithTenant context
    await assert.rejects(
      async () => {
        await repo.getProducts();
      },
      (err: any) => {
        assert.ok(err instanceof TenantAccessViolationError);
        assert.match(err.message, /tenant context is missing/i);
        return true;
      }
    );
  });

  await t.test('2. Independent Catalogs: Tenants can manage identical SKUs without conflict', async () => {
    // Tenant A creates SKU "LAPTOP-PRO-16" with price $1800
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      const prodA = await repo.createProduct({
        sku: 'LAPTOP-PRO-16',
        name: 'Acme Pro Laptop 16-inch',
        slug: 'acme-pro-laptop-16-inch',
        retail_price: 1800.00,
        cost_price: 1200.00,
        currency: 'USD',
        stock_quantity: 25,
        stock_status: 'in_stock',
        is_active: true
      });
      assert.strictEqual(prodA.sku, 'LAPTOP-PRO-16');
      assert.strictEqual(prodA.tenant_id, tenantA.id);
    });

    // Tenant B creates identical SKU "LAPTOP-PRO-16" with price $2100 (must NOT conflict!)
    await runWithTenant({ tenantId: tenantB.id }, async () => {
      const prodB = await repo.createProduct({
        sku: 'LAPTOP-PRO-16',
        name: 'Globex Ultra Laptop 16',
        slug: 'globex-ultra-laptop-16',
        retail_price: 2100.00,
        cost_price: 1500.00,
        currency: 'USD',
        stock_quantity: 50,
        stock_status: 'in_stock',
        is_active: true
      });
      assert.strictEqual(prodB.sku, 'LAPTOP-PRO-16');
      assert.strictEqual(prodB.tenant_id, tenantB.id);
      assert.notStrictEqual(prodB.id, tenantA.id);
    });

    // Verify Tenant A sees only its own product
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      const p = await repo.getProductBySku('LAPTOP-PRO-16');
      assert.ok(p);
      assert.strictEqual(p.name, 'Acme Pro Laptop 16-inch');
      assert.strictEqual(p.retail_price, 1800.00);
    });

    // Verify Tenant B sees only its own product
    await runWithTenant({ tenantId: tenantB.id }, async () => {
      const p = await repo.getProductBySku('LAPTOP-PRO-16');
      assert.ok(p);
      assert.strictEqual(p.name, 'Globex Ultra Laptop 16');
      assert.strictEqual(p.retail_price, 2100.00);
    });
  });

  await t.test('3. Negative Intrusion Test: Tenant A cannot view or read Tenant B import batches', async () => {
    let tenantBBatchId = '';

    // Tenant B creates an import batch
    await runWithTenant({ tenantId: tenantB.id }, async () => {
      const batch = await repo.createImportBatch({
        filename: 'globex_confidential_pricelist.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 45000
      });
      tenantBBatchId = batch.id;
      assert.strictEqual(batch.tenant_id, tenantB.id);
    });

    // Tenant A attempts to read Tenant B's import batch by ID (must be denied!)
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      await assert.rejects(
        async () => {
          await repo.getImportBatchById(tenantBBatchId);
        },
        (err: any) => {
          assert.ok(err instanceof TenantAccessViolationError);
          assert.match(err.message, /Cross-tenant access violation/i);
          return true;
        }
      );
    });
  });

  await t.test('4. Negative Intrusion Test: Tenant A cannot mutate or update Tenant B products', async () => {
    // Tenant B has SKU 'LAPTOP-PRO-16'
    // Tenant A tries to run updateProduct on Tenant B's SKU while spoofing context or trying to change Tenant B
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      // Tenant A can only update its own SKU
      const updated = await repo.updateProduct('LAPTOP-PRO-16', { retail_price: 1850.00 });
      assert.strictEqual(updated.retail_price, 1850.00);
    });

    // Verify Tenant B's price remained strictly untouched at $2100
    await runWithTenant({ tenantId: tenantB.id }, async () => {
      const prodB = await repo.getProductBySku('LAPTOP-PRO-16');
      assert.ok(prodB);
      assert.strictEqual(prodB.retail_price, 2100.00); // 100% UNTOUCHED
    });
  });

  await t.test('5. Audit Trail Isolation: Audit logs are strictly partitioned per tenant', async () => {
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      await repo.createAuditLog({
        action: 'TENANT_A_ACTION',
        entity_type: 'product',
        entity_id: 'prod_1',
        details: 'Acme updated price.'
      });
    });

    await runWithTenant({ tenantId: tenantB.id }, async () => {
      await repo.createAuditLog({
        action: 'TENANT_B_ACTION',
        entity_type: 'product',
        entity_id: 'prod_2',
        details: 'Globex added store.'
      });
    });

    // Tenant A only sees Tenant A's logs
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      const logsA = await repo.getAuditLogs();
      assert.ok(logsA.every(l => l.tenant_id === tenantA.id));
      assert.ok(logsA.some(l => l.action === 'TENANT_A_ACTION'));
      assert.ok(!logsA.some(l => l.action === 'TENANT_B_ACTION'));
    });

    // Tenant B only sees Tenant B's logs
    await runWithTenant({ tenantId: tenantB.id }, async () => {
      const logsB = await repo.getAuditLogs();
      assert.ok(logsB.every(l => l.tenant_id === tenantB.id));
      assert.ok(logsB.some(l => l.action === 'TENANT_B_ACTION'));
      assert.ok(!logsB.some(l => l.action === 'TENANT_A_ACTION'));
    });
  });
});

