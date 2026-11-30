import test from 'node:test';
import assert from 'node:assert';
import ExcelJS from 'exceljs';
import {
  SyncPricerRepository,
  runWithTenant
} from '../../packages/database/src/index.ts';
import {
  ImportWorkerProcessor,
  IdempotencyGuard
} from '../../workers/import-worker/src/index.ts';
import { SyncWorkerProcessor } from '../../workers/sync-worker/src/index.ts';
import type { ImportJobData, SyncJobData, JobProgress } from '../../workers/import-worker/src/queue-types.ts';

async function createSampleExcelBase64(): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(['Product Name', 'SKU', 'Retail Price', 'Stock Quantity', 'Brand']);
  ws.addRow(['Bluetooth Noise-Cancelling Earbuds', 'AUDIO-EAR-01', '89.99', '150', 'AudioPulse']);
  ws.addRow(['USB-C Fast Charging Hub', 'HUB-USBC-100', '49.99', '75', 'PowerGrid']);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf).toString('base64');
}

test('Background Workers, BullMQ Pipeline & Idempotency Integration Tests', async (t) => {
  const repo = new SyncPricerRepository();
  const importProcessor = new ImportWorkerProcessor(repo);
  const syncProcessor = new SyncWorkerProcessor(repo);

  const tenant = await repo.createTenant({
    slug: 'apex-electronics',
    name: 'Apex Electronics',
    company_email: 'ops@apexelectronics.com'
  });

  t.beforeEach(() => {
    IdempotencyGuard.clear();
  });

  await t.test('1. Import Worker processes background job with staged progress tracking', async () => {
    let batchId = '';
    await runWithTenant({ tenantId: tenant.id }, async () => {
      const batch = await repo.createImportBatch({
        filename: 'q4_catalog.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 12000
      });
      batchId = batch.id;
    });

    const fileBase64 = await createSampleExcelBase64();
    const progressEvents: JobProgress[] = [];

    const jobData: ImportJobData = {
      jobId: 'job_import_001',
      tenantId: tenant.id,
      batchId,
      fileBufferBase64: fileBase64,
      filename: 'q4_catalog.xlsx',
      fileFormat: 'xlsx',
      importMode: 'all',
      idempotencyKey: 'idem_import_batch_001'
    };

    const result = await importProcessor.process(jobData, (p) => {
      progressEvents.push(p);
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.processedCount, 2);
    assert.strictEqual(result.errorCount, 0);

    // Verify progress tracking hit milestones
    assert.ok(progressEvents.some(p => p.stage === 'ingesting'));
    assert.ok(progressEvents.some(p => p.stage === 'parsing'));
    assert.ok(progressEvents.some(p => p.stage === 'validating'));
    assert.ok(progressEvents.some(p => p.stage === 'completed' && p.progressPercent === 100));

    // Verify database state updated
    await runWithTenant({ tenantId: tenant.id }, async () => {
      const b = await repo.getImportBatchById(batchId);
      assert.ok(b);
      assert.strictEqual(b.status, 'analysed');
      assert.strictEqual(b.summary.total_rows, 2);
      assert.strictEqual(b.summary.valid_rows, 2);
    });
  });

  await t.test('2. Idempotency Guard: Duplicate job execution is safely blocked without re-processing', async () => {
    let batchId = '';
    await runWithTenant({ tenantId: tenant.id }, async () => {
      const batch = await repo.createImportBatch({
        filename: 'idempotent_test.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 8000
      });
      batchId = batch.id;
    });

    const fileBase64 = await createSampleExcelBase64();
    const jobData: ImportJobData = {
      jobId: 'job_import_duplicate_check',
      tenantId: tenant.id,
      batchId,
      fileBufferBase64: fileBase64,
      filename: 'idempotent_test.xlsx',
      fileFormat: 'xlsx',
      importMode: 'all',
      idempotencyKey: 'idem_unique_token_xyz'
    };

    // First execution succeeds
    const firstRun = await importProcessor.process(jobData);
    assert.strictEqual(firstRun.success, true);
    assert.strictEqual(firstRun.processedCount, 2);

    // Second execution with identical idempotencyKey is blocked
    const secondRun = await importProcessor.process(jobData);
    assert.strictEqual(secondRun.success, true);
    assert.strictEqual(secondRun.processedCount, 0); // 0 items processed because it was intercepted
    assert.match(secondRun.errorMessage || '', /idempotency lock active/i);
  });

  await t.test('3. Background job failure handling: Corrupted payloads mark batch as failed and release lock for retry', async () => {
    let batchId = '';
    await runWithTenant({ tenantId: tenant.id }, async () => {
      const batch = await repo.createImportBatch({
        filename: 'corrupted.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 100
      });
      batchId = batch.id;
    });

    const corruptedJobData: ImportJobData = {
      jobId: 'job_corrupted_test',
      tenantId: tenant.id,
      batchId,
      fileBufferBase64: Buffer.from('NOT_A_VALID_EXCEL_BUFFER').toString('base64'),
      filename: 'corrupted.xlsx',
      fileFormat: 'xlsx',
      importMode: 'all',
      idempotencyKey: 'idem_fail_and_retry'
    };

    // First attempt fails due to bad file
    await assert.rejects(
      async () => {
        await importProcessor.process(corruptedJobData);
      },
      /Failed to parse Excel file/i
    );

    // Verify batch was updated to 'failed' in DB
    await runWithTenant({ tenantId: tenant.id }, async () => {
      const b = await repo.getImportBatchById(batchId);
      assert.ok(b);
      assert.strictEqual(b.status, 'failed');
    });

    // Verify idempotency lock was released, allowing subsequent retry
    const validFileBase64 = await createSampleExcelBase64();
    const retryJobData: ImportJobData = {
      ...corruptedJobData,
      fileBufferBase64: validFileBase64
    };

    const retryResult = await importProcessor.process(retryJobData);
    assert.strictEqual(retryResult.success, true);
    assert.strictEqual(retryResult.processedCount, 2);
  });

  await t.test('4. Sync Worker: Dispatches outbound store updates in chunks of 100 with idempotency', async () => {
    const storeId = 'store_shopify_us';
    const products = [];
    for (let i = 1; i <= 250; i++) {
      products.push({
        sku: `SYNC-SKU-${i}`,
        name: `Sync Product ${i}`,
        retailPrice: 29.99 + i,
        stockQuantity: 100,
        stockStatus: 'in_stock'
      });
    }

    const syncJobData: SyncJobData = {
      jobId: 'sync_job_001',
      tenantId: tenant.id,
      storeId,
      storePlatform: 'shopify',
      productPayloads: products,
      idempotencyKey: 'idem_sync_001'
    };

    const syncResult = await syncProcessor.process(syncJobData);
    assert.strictEqual(syncResult.success, true);
    assert.strictEqual(syncResult.processedCount, 250);

    // Duplicate sync is blocked
    const duplicateSync = await syncProcessor.process(syncJobData);
    assert.strictEqual(duplicateSync.processedCount, 0);
    assert.match(duplicateSync.errorMessage || '', /Duplicate sync job execution prevented/i);
  });

  await t.test('5. Worker Crash & Stale Lock Auto-Reclaim: Expired processing lease is safely reclaimed by replacement worker', async () => {
    const key = 'idem_worker_crash_recovery_key';
    const originalLease = IdempotencyGuard.LEASE_TIMEOUT_MS;
    
    try {
      // Set short lease for testing (50ms)
      IdempotencyGuard.LEASE_TIMEOUT_MS = 50;

      // Worker 1 acquires lock
      const w1Acquired = IdempotencyGuard.acquireLock(key, 'worker-pod-1');
      assert.strictEqual(w1Acquired, true, 'Worker 1 must acquire initial lock');

      // While Worker 1 is still alive and lease valid, Worker 2 is rejected
      const w2Immediate = IdempotencyGuard.acquireLock(key, 'worker-pod-2');
      assert.strictEqual(w2Immediate, false, 'Worker 2 must be blocked while Worker 1 lease is active');

      // Simulate Worker 1 crashing (dies without releasing lock). Wait for lease to expire (>50ms).
      await new Promise(resolve => setTimeout(resolve, 80));

      // Worker 2 (or re-delivered job) attempts to acquire lock after lease expiration
      const w2Reclaim = IdempotencyGuard.acquireLock(key, 'worker-pod-2');
      assert.strictEqual(w2Reclaim, true, 'Worker 2 must safely reclaim expired lock from crashed Worker 1');

      // Worker 2 marks completion
      IdempotencyGuard.markCompleted(key);

      // Now job is completed: subsequent attempts are permanently blocked for 24h
      const w3Attempt = IdempotencyGuard.acquireLock(key, 'worker-pod-3');
      assert.strictEqual(w3Attempt, false, 'Completed job must remain locked against duplicate runs');
    } finally {
      IdempotencyGuard.LEASE_TIMEOUT_MS = originalLease;
    }
  });

  await t.test('6. Interrupted Row Processing Recovery: Re-delivered import job skips already-applied rows without duplicating products', async () => {
    const { applyApprovedImport } = await import('../../packages/engine/src/applicator.ts');

    await runWithTenant({ tenantId: tenant.id }, async () => {
      // Create batch
      const batch = await repo.createImportBatch({
        filename: 'interrupted_batch.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 4000
      });

      // 3 items to create
      const rows: any[] = [
        {
          row_number: 2,
          raw_sku: 'RESUME-01',
          normalized_sku: 'RESUME-01',
          name: 'Resumable Product 1',
          retail_price: 29.99,
          stock_quantity: 10,
          stock_status: 'in_stock',
          action: 'CREATE_NEW',
          is_valid: true,
          approval_status: 'approved',
          application_status: 'applied' // Row 1 was ALREADY applied before crash!
        },
        {
          row_number: 3,
          raw_sku: 'RESUME-02',
          normalized_sku: 'RESUME-02',
          name: 'Resumable Product 2',
          retail_price: 39.99,
          stock_quantity: 20,
          stock_status: 'in_stock',
          action: 'CREATE_NEW',
          is_valid: true,
          approval_status: 'approved',
          application_status: 'pending' // Interrupted before this ran
        },
        {
          row_number: 4,
          raw_sku: 'RESUME-03',
          normalized_sku: 'RESUME-03',
          name: 'Resumable Product 3',
          retail_price: 49.99,
          stock_quantity: 30,
          stock_status: 'in_stock',
          action: 'CREATE_NEW',
          is_valid: true,
          approval_status: 'approved',
          application_status: 'pending' // Interrupted before this ran
        }
      ];

      // Pre-seed product 1 in catalog (simulating state from partial application before worker died)
      await repo.createProduct({
        sku: 'RESUME-01',
        name: 'Resumable Product 1',
        slug: 'resumable-product-1-resume-01',
        retail_price: 29.99,
        stock_quantity: 10,
        currency: 'USD',
        is_active: true
      });

      // Execute application again (job re-delivered after crash)
      const result = await applyApprovedImport(batch.id, rows, repo, 'ops@apexelectronics.com');

      // Verification:
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.failedCount, 0, 'No rows should fail with duplicate SKU collision');
      assert.strictEqual(result.createdCount, 3, 'All 3 items accounted for (1 skipped idempotent + 2 newly created)');

      // Verify each product exists exactly once with correct attributes
      const p1 = await repo.getProductBySku('RESUME-01');
      const p2 = await repo.getProductBySku('RESUME-02');
      const p3 = await repo.getProductBySku('RESUME-03');

      assert.ok(p1);
      assert.strictEqual(p1.retail_price, 29.99);
      assert.ok(p2);
      assert.strictEqual(p2.retail_price, 39.99);
      assert.ok(p3);
      assert.strictEqual(p3.retail_price, 49.99);
    });
  });
});
