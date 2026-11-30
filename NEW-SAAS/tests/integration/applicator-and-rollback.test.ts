import test from 'node:test';
import assert from 'node:assert';
import {
  SyncPricerRepository,
  runWithTenant
} from '../../packages/database/src/index.ts';
import { applyApprovedImport } from '../../packages/engine/src/applicator.ts';
import type { ParsedProductRow } from '../../packages/engine/src/types.ts';

test('Catalog Applicator & 1-Click Snapshot Rollback Integration Tests', async (t) => {
  const repo = new SyncPricerRepository();

  const tenant = await repo.createTenant({
    slug: 'solis-retail',
    name: 'Solis Retail Ltd',
    company_email: 'ops@solisretail.com'
  });

  await t.test('1. Applies approved rows, captures pre-import snapshot, and updates catalog', async () => {
    let batchId = '';

    await runWithTenant({ tenantId: tenant.id }, async () => {
      // Create initial product in catalog
      await repo.createProduct({
        sku: 'MONITOR-4K-32',
        name: 'UltraSharp 32-inch 4K Monitor',
        slug: 'ultrasharp-32-inch-4k-monitor',
        retail_price: 650.00,
        cost_price: 400.00,
        currency: 'USD',
        stock_quantity: 20,
        stock_status: 'in_stock',
        is_active: true
      });

      // Create an import batch
      const batch = await repo.createImportBatch({
        filename: 'price_updates_nov.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 15000
      });
      batchId = batch.id;

      // Simulated parsed rows: 1 new product creation, 1 existing product price update
      const rows: ParsedProductRow[] = [
        {
          row_number: 2,
          raw_sku: 'MONITOR-4K-32',
          normalized_sku: 'MONITOR-4K-32',
          name: 'UltraSharp 32-inch 4K Monitor (2026 Edition)',
          brand: 'Dell',
          category: 'Displays',
          retail_price: 699.99, // Updated from 650.00
          cost_price: 420.00,
          compare_at_price: null,
          stock_quantity: 35, // Updated from 20
          stock_status: 'in_stock',
          short_description: 'Updated description',
          description: 'Updated full description',
          image_url: 'https://example.com/monitor.jpg',
          raw_data: {},
          is_valid: true,
          action: 'UPDATE_EXISTING',
          status_label: 'UPDATE',
          validation_errors: [],
          warnings: [],
          matched_product_id: 'existing',
          old_retail_price: 650.00,
          price_diff: 49.99,
          price_diff_percent: 7.7,
          old_stock_quantity: 20,
          variance_warning: 'NONE',
          approval_status: 'approved',
          application_status: 'pending'
        },
        {
          row_number: 3,
          raw_sku: 'STAND-MONITOR-DUAL',
          normalized_sku: 'STAND-MONITOR-DUAL',
          name: 'Heavy Duty Dual Monitor Arm',
          brand: 'ErgoPro',
          category: 'Accessories',
          retail_price: 89.99, // New item
          cost_price: 45.00,
          compare_at_price: 99.99,
          stock_quantity: 60,
          stock_status: 'in_stock',
          short_description: 'Gas spring dual arm',
          description: 'Full articulation dual desk mount',
          image_url: 'https://example.com/stand.jpg',
          raw_data: {},
          is_valid: true,
          action: 'CREATE_NEW',
          status_label: 'NEW PRODUCT',
          validation_errors: [],
          warnings: [],
          matched_product_id: null,
          old_retail_price: null,
          price_diff: null,
          price_diff_percent: null,
          old_stock_quantity: null,
          variance_warning: 'NONE',
          approval_status: 'approved',
          application_status: 'pending'
        }
      ];

      // Execute application
      const applyResult = await applyApprovedImport(batchId, rows, repo, 'ops@solisretail.com');
      assert.strictEqual(applyResult.success, true);
      assert.strictEqual(applyResult.createdCount, 1);
      assert.strictEqual(applyResult.updatedCount, 1);
      assert.strictEqual(applyResult.failedCount, 0);

      // Verify product updates took effect in live catalog
      const updatedMonitor = await repo.getProductBySku('MONITOR-4K-32');
      assert.ok(updatedMonitor);
      assert.strictEqual(updatedMonitor.retail_price, 699.99);
      assert.strictEqual(updatedMonitor.stock_quantity, 35);
      assert.strictEqual(updatedMonitor.name, 'UltraSharp 32-inch 4K Monitor (2026 Edition)');

      const createdStand = await repo.getProductBySku('STAND-MONITOR-DUAL');
      assert.ok(createdStand);
      assert.strictEqual(createdStand.retail_price, 89.99);
      assert.strictEqual(createdStand.stock_quantity, 60);

      // Verify snapshot was captured
      const snapshot = await repo.getSnapshotByBatchId(batchId);
      assert.ok(snapshot);
      assert.strictEqual(snapshot.product_count, 1);
      assert.strictEqual(snapshot.snapshot_payload[0].sku, 'MONITOR-4K-32');
      assert.strictEqual(snapshot.snapshot_payload[0].retail_price, 650.00); // Baseline captured
      assert.strictEqual(snapshot.is_rolled_back, false);
    });
  });

  await t.test('2. 1-Click Rollback restores all modified products to exact baseline state', async () => {
    let batchId = '';

    await runWithTenant({ tenantId: tenant.id }, async () => {
      // Find the applied batch from test 1
      const batches = await repo.getImportBatches?.() || [];
      const batch = Array.from((repo as any).importBatches.values()).find((b: any) => b.tenant_id === tenant.id && b.status === 'successfully_applied');
      assert.ok(batch);
      batchId = (batch as any).id;

      // Ensure price is currently at updated $699.99
      const beforeRollback = await repo.getProductBySku('MONITOR-4K-32');
      assert.strictEqual(beforeRollback?.retail_price, 699.99);

      // Execute 1-Click Rollback!
      const rollbackResult = await repo.executeRollback(batchId, 'admin@solisretail.com');
      assert.strictEqual(rollbackResult.restoredCount, 1);

      // Verify product was restored to exact pre-import baseline ($650.00 and 20 units)
      const afterRollback = await repo.getProductBySku('MONITOR-4K-32');
      assert.ok(afterRollback);
      assert.strictEqual(afterRollback.retail_price, 650.00); // Reverted!
      assert.strictEqual(afterRollback.stock_quantity, 20);   // Reverted!

      // Verify batch status is now 'rolled_back'
      const rolledBackBatch = await repo.getImportBatchById(batchId);
      assert.strictEqual(rolledBackBatch?.status, 'rolled_back');

      // Verify audit log was recorded
      const logs = await repo.getAuditLogs();
      const rollbackLog = logs.find(l => l.action === 'BATCH_ROLLBACK_EXECUTED');
      assert.ok(rollbackLog);
      assert.match(rollbackLog.details, /Rollback for batch/i);
    });
  });

  await t.test('3. Duplicate Rollback prevention: Cannot rollback a batch twice', async () => {
    await runWithTenant({ tenantId: tenant.id }, async () => {
      const batch = Array.from((repo as any).importBatches.values()).find((b: any) => b.tenant_id === tenant.id && b.status === 'rolled_back');
      assert.ok(batch);

      await assert.rejects(
        async () => {
          await repo.executeRollback((batch as any).id);
        },
        /already been rolled back/i
      );
    });
  });

  await t.test('4. Rollback Safety: Cannot overwrite product changes made independently after import was applied', async () => {
    await runWithTenant({ tenantId: tenant.id }, async () => {
      // 1. Initial product baseline: $150.00, stock 10
      await repo.createProduct({
        sku: 'HEADPHONES-PRO',
        name: 'Noise Cancelling Headphones Pro',
        slug: 'headphones-pro',
        retail_price: 150.00,
        cost_price: 90.00,
        currency: 'USD',
        stock_quantity: 10,
        stock_status: 'in_stock',
        is_active: true
      });

      // 2. Create and apply import batch: updates price to $180.00, stock to 25
      const batch = await repo.createImportBatch({
        filename: 'headphones_update.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 5000
      });

      const rows: ParsedProductRow[] = [
        {
          row_number: 2,
          raw_sku: 'HEADPHONES-PRO',
          normalized_sku: 'HEADPHONES-PRO',
          name: 'Noise Cancelling Headphones Pro',
          brand: 'SoundMax',
          category: 'Audio',
          retail_price: 180.00, // Updated by import
          cost_price: 90.00,
          compare_at_price: null,
          stock_quantity: 25,
          stock_status: 'in_stock',
          short_description: 'ANC',
          description: 'Full ANC',
          image_url: '',
          raw_data: {},
          is_valid: true,
          action: 'UPDATE_EXISTING',
          status_label: 'UPDATE',
          validation_errors: [],
          warnings: [],
          matched_product_id: 'existing',
          old_retail_price: 150.00,
          price_diff: 30.00,
          price_diff_percent: 20.0,
          old_stock_quantity: 10,
          variance_warning: 'NONE',
          approval_status: 'approved',
          application_status: 'pending'
        }
      ];

      await applyApprovedImport(batch.id, rows, repo, 'ops@solisretail.com');

      // Verify product is now at $180.00
      let prod = await repo.getProductBySku('HEADPHONES-PRO');
      assert.strictEqual(prod?.retail_price, 180.00);

      // 3. Independent modification: Merchant changes price to $220.00 via Dashboard/API AFTER import
      await repo.updateProduct('HEADPHONES-PRO', {
        retail_price: 220.00,
        stock_quantity: 40
      });

      prod = await repo.getProductBySku('HEADPHONES-PRO');
      assert.strictEqual(prod?.retail_price, 220.00, 'Product reflects independent modification');

      // 4. Attempt to rollback the import batch WITHOUT force override
      const rollbackResult = await repo.executeRollback(batch.id, {
        rolledBackBy: 'admin@solisretail.com',
        forceConflictOverride: false
      });

      // Rollback safety verification:
      assert.strictEqual(rollbackResult.restoredCount, 0, 'No products should be restored due to conflict');
      assert.strictEqual(rollbackResult.skippedConflictCount, 1, '1 conflict should be detected and protected');
      assert.strictEqual(rollbackResult.status, 'skipped_due_to_conflicts');
      assert.strictEqual(rollbackResult.conflicts.length, 1);
      assert.strictEqual(rollbackResult.conflicts[0].sku, 'HEADPHONES-PRO');
      assert.strictEqual(rollbackResult.conflicts[0].currentPrice, 220.00);
      assert.strictEqual(rollbackResult.conflicts[0].appliedPrice, 180.00);
      assert.strictEqual(rollbackResult.conflicts[0].snapshotBaselinePrice, 150.00);
      assert.match(rollbackResult.conflicts[0].reason, /modified independently/i);

      // Verify the product in catalog was NOT overwritten and remains $220.00
      const currentProd = await repo.getProductBySku('HEADPHONES-PRO');
      assert.strictEqual(currentProd?.retail_price, 220.00, 'Independent modification must NOT be overwritten');
      assert.strictEqual(currentProd?.stock_quantity, 40, 'Independent stock must NOT be overwritten');
    });
  });

  await t.test('5. Rollback Safety: Can explicitly force rollback when merchant requests forceConflictOverride', async () => {
    await runWithTenant({ tenantId: tenant.id }, async () => {
      // Find the headphones batch
      const batches = Array.from((repo as any).importBatches.values());
      const batch = batches.find((b: any) => b.filename === 'headphones_update.xlsx');
      assert.ok(batch);

      // Product is currently at independent price $220.00
      let prod = await repo.getProductBySku('HEADPHONES-PRO');
      assert.strictEqual(prod?.retail_price, 220.00);

      // Now execute with forceConflictOverride: true
      const forceResult = await repo.executeRollback((batch as any).id, {
        rolledBackBy: 'superadmin@solisretail.com',
        forceConflictOverride: true
      });

      assert.strictEqual(forceResult.restoredCount, 1, 'Product forced to restore baseline');
      assert.strictEqual(forceResult.skippedConflictCount, 0);
      assert.strictEqual(forceResult.status, 'rolled_back');

      // Product is now reverted to original baseline ($150.00, stock 10)
      prod = await repo.getProductBySku('HEADPHONES-PRO');
      assert.strictEqual(prod?.retail_price, 150.00);
      assert.strictEqual(prod?.stock_quantity, 10);

      // Verify audit log
      const logs = await repo.getAuditLogs();
      const forcedLog = logs.find(l => l.action === 'BATCH_ROLLBACK_FORCED_OVERRIDE');
      assert.ok(forcedLog);
    });
  });

  await t.test('6. Rollback Data Contract: Exact zero, missing stock preservation, and stock_status validation', async () => {
    await runWithTenant({ tenantId: tenant.id }, async () => {
      // 1. Setup 4 test products
      // Product A: Tests exact zero stock restoration
      await repo.createProduct({
        sku: 'TEST-STOCK-ZERO',
        name: 'Zero Stock Item',
        slug: 'zero-stock-item',
        retail_price: 100.00,
        cost_price: 50.00,
        currency: 'USD',
        stock_quantity: 45, // Currently 45
        stock_status: 'in_stock',
        is_active: true
      });

      // Product B: Tests missing stock quantity preservation (does not default to 0)
      await repo.createProduct({
        sku: 'TEST-STOCK-MISSING',
        name: 'Missing Stock Snapshot Item',
        slug: 'missing-stock-snapshot-item',
        retail_price: 200.00,
        cost_price: 120.00,
        currency: 'USD',
        stock_quantity: 88, // Currently 88
        stock_status: 'in_stock',
        is_active: true
      });

      // Product C: Tests valid positive stock restoration
      await repo.createProduct({
        sku: 'TEST-STOCK-VALID',
        name: 'Valid Stock Item',
        slug: 'valid-stock-item',
        retail_price: 50.00,
        cost_price: 25.00,
        currency: 'USD',
        stock_quantity: 12, // Currently 12
        stock_status: 'in_stock',
        is_active: true
      });

      // Product D: Tests invalid stock status fallback & safe derivation
      await repo.createProduct({
        sku: 'TEST-STOCK-INVALID-STATUS',
        name: 'Invalid Status Item',
        slug: 'invalid-status-item',
        retail_price: 75.00,
        cost_price: 40.00,
        currency: 'USD',
        stock_quantity: 3, // Currently 3
        stock_status: 'low_stock',
        is_active: true
      });

      // 2. Create batch and synthetic snapshot with exact test payloads
      const batch = await repo.createImportBatch({
        filename: 'stock_contract_test.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 3000
      });

      // Manually register pre-import snapshot payload covering all contract scenarios
      const snapshotPayload = [
        {
          id: 'snap-1',
          sku: 'TEST-STOCK-ZERO',
          retail_price: 90.00,
          cost_price: 45.00,
          stock_quantity: 0, // Explicit zero must be restored!
          stock_status: 'out_of_stock'
        },
        {
          id: 'snap-2',
          sku: 'TEST-STOCK-MISSING',
          retail_price: 180.00,
          cost_price: 110.00,
          // stock_quantity intentionally omitted (undefined)
          stock_status: 'in_stock'
        },
        {
          id: 'snap-3',
          sku: 'TEST-STOCK-VALID',
          retail_price: 40.00,
          cost_price: 20.00,
          stock_quantity: 99, // Valid quantity 99 must be restored
          stock_status: 'in_stock'
        },
        {
          id: 'snap-4',
          sku: 'TEST-STOCK-INVALID-STATUS',
          retail_price: 70.00,
          cost_price: 35.00,
          stock_quantity: 0, // 0 quantity with invalid status string
          stock_status: 'corrupted_status_from_legacy'
        }
      ];

      (repo as any).importSnapshots.set(batch.id, {
        id: crypto.randomUUID(),
        tenant_id: tenant.id,
        import_batch_id: batch.id,
        product_count: 4,
        snapshot_payload: snapshotPayload,
        is_rolled_back: false,
        created_at: new Date()
      });

      // Mark batch as successfully applied so rollback is permitted
      await repo.updateImportBatch(batch.id, { status: 'successfully_applied' });

      // Execute rollback with forceOverride to focus purely on baseline restoration contract
      const result = await repo.executeRollback(batch.id, { forceConflictOverride: true });
      assert.strictEqual(result.restoredCount, 4);
      assert.strictEqual(result.status, 'rolled_back');

      // Verify Product A: Exact 0 stock quantity restored, stock_status is 'out_of_stock'
      const prodA = await repo.getProductBySku('TEST-STOCK-ZERO');
      assert.ok(prodA);
      assert.strictEqual(prodA.retail_price, 90.00);
      assert.strictEqual(prodA.stock_quantity, 0, 'Exact zero stock must be restored');
      assert.strictEqual(prodA.stock_status, 'out_of_stock');

      // Verify Product B: Missing stock quantity was NOT defaulted to 0; preserved original 88!
      const prodB = await repo.getProductBySku('TEST-STOCK-MISSING');
      assert.ok(prodB);
      assert.strictEqual(prodB.retail_price, 180.00);
      assert.strictEqual(prodB.stock_quantity, 88, 'Missing snapshot stock must preserve current product stock (not default to 0)');
      assert.strictEqual(prodB.stock_status, 'in_stock');

      // Verify Product C: Valid stock quantity 99 restored
      const prodC = await repo.getProductBySku('TEST-STOCK-VALID');
      assert.ok(prodC);
      assert.strictEqual(prodC.retail_price, 40.00);
      assert.strictEqual(prodC.stock_quantity, 99, 'Valid stock quantity 99 must be restored');
      assert.strictEqual(prodC.stock_status, 'in_stock');

      // Verify Product D: Invalid stock status string safely normalized/derived from stock (0 -> 'out_of_stock')
      const prodD = await repo.getProductBySku('TEST-STOCK-INVALID-STATUS');
      assert.ok(prodD);
      assert.strictEqual(prodD.retail_price, 70.00);
      assert.strictEqual(prodD.stock_quantity, 0);
      assert.strictEqual(prodD.stock_status, 'out_of_stock', 'Corrupted status string must be safely derived to canonical enum');
    });
  });
});

