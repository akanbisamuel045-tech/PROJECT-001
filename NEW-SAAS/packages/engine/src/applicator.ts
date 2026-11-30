import type { ParsedProductRow } from './types.ts';
import { SyncPricerRepository } from '../../database/src/index.ts';
import type { Product } from '../../database/src/index.ts';

export interface ApplyResult {
  success: boolean;
  batchId: string;
  createdCount: number;
  updatedCount: number;
  failedCount: number;
  snapshotId: string;
}

/**
 * Applies approved import rows to the master catalog with pre-import snapshot capture
 */
export async function applyApprovedImport(
  batchId: string,
  rows: ParsedProductRow[],
  repository: SyncPricerRepository,
  actorEmail: string = 'admin@syncpricer.io'
): Promise<ApplyResult> {
  const batch = await repository.getImportBatchById(batchId);
  if (!batch) {
    throw new Error(`Import batch "${batchId}" not found`);
  }

  // 1. Filter rows eligible for application
  const eligibleRows = rows.filter(r => r.is_valid && r.action !== 'SKIPPED');
  if (eligibleRows.length === 0) {
    throw new Error('No eligible rows to apply in this import batch.');
  }

  // 2. Identify all existing products that will be modified for pre-import snapshot
  const updateRows = eligibleRows.filter(r => r.action === 'UPDATE_EXISTING');
  const affectedProducts: Product[] = [];
  const appliedMap = new Map<string, { appliedPrice?: number; appliedStock?: number }>();

  for (const row of updateRows) {
    const prod = await repository.getProductBySku(row.normalized_sku);
    if (prod) {
      affectedProducts.push(prod);
      appliedMap.set(row.normalized_sku, {
        appliedPrice: row.retail_price ?? undefined,
        appliedStock: row.stock_quantity
      });
    }
  }

  // 3. Capture Pre-Import Snapshot for 1-Click Rollback (capturing both baseline & applied expectations)
  const snapshot = await repository.createSnapshot(batchId, affectedProducts, appliedMap);

  // 4. Update batch status to 'applying'
  await repository.updateImportBatch(batchId, {
    status: 'applying',
    applied_by: actorEmail,
    applied_at: new Date()
  });

  let createdCount = 0;
  let updatedCount = 0;
  let failedCount = 0;

  // 5. Apply each row atomically
  for (const row of eligibleRows) {
    // Idempotent recovery: If row was already applied during an earlier run before a crash, skip it safely
    if (row.application_status === 'applied') {
      if (row.action === 'CREATE_NEW') createdCount++;
      else if (row.action === 'UPDATE_EXISTING') updatedCount++;
      continue;
    }

    try {
      if (row.action === 'CREATE_NEW') {
        const baseSlug = row.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
        const slug = `${baseSlug}-${row.normalized_sku.toLowerCase()}`;

        await repository.createProduct({
          sku: row.normalized_sku,
          name: row.name,
          slug,
          brand_name: row.brand,
          category_name: row.category,
          retail_price: row.retail_price || 0,
          cost_price: row.cost_price,
          compare_at_price: row.compare_at_price,
          currency: 'USD',
          stock_quantity: row.stock_quantity,
          stock_status: row.stock_status,
          short_description: row.short_description,
          description: row.description,
          image_url: row.image_url,
          is_active: true
        });

        row.application_status = 'applied';
        createdCount++;
      } else if (row.action === 'UPDATE_EXISTING') {
        await repository.updateProduct(row.normalized_sku, {
          name: row.name,
          retail_price: row.retail_price || 0,
          cost_price: row.cost_price,
          compare_at_price: row.compare_at_price,
          stock_quantity: row.stock_quantity,
          stock_status: row.stock_status,
          short_description: row.short_description,
          description: row.description,
          image_url: row.image_url
        });

        row.application_status = 'applied';
        updatedCount++;
      }
    } catch (err: any) {
      row.application_status = 'failed';
      row.application_error = err.message;
      failedCount++;
    }
  }

  // 6. Save row status updates
  await repository.saveImportRows(batchId, rows as any);

  // 7. Update batch lifecycle status
  const finalStatus = failedCount === 0 ? 'successfully_applied' : (createdCount > 0 || updatedCount > 0) ? 'partially_applied' : 'failed';
  await repository.updateImportBatch(batchId, {
    status: finalStatus,
    summary: {
      ...batch.summary,
      applied_rows_count: createdCount + updatedCount,
      failed_rows_count: failedCount
    }
  });

  // 8. Record audit log
  await repository.createAuditLog({
    action: 'IMPORT_BATCH_APPLIED',
    entity_type: 'import_batch',
    entity_id: batchId,
    details: `Applied import batch "${batch.filename}". Created: ${createdCount}, Updated: ${updatedCount}, Failed: ${failedCount}. Status: ${finalStatus}.`
  });

  return {
    success: finalStatus !== 'failed',
    batchId,
    createdCount,
    updatedCount,
    failedCount,
    snapshotId: snapshot.id
  };
}
