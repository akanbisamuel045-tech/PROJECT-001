import type { ImportJobData, JobExecutionResult, JobProgress } from './queue-types.ts';
import { IdempotencyGuard } from './idempotency.ts';
import { parseSpreadsheet } from '../../../packages/engine/src/importer.ts';
import { SyncPricerRepository, runWithTenant } from '../../../packages/database/src/index.ts';

export class ImportWorkerProcessor {
  private repository: SyncPricerRepository;
  constructor(repository: SyncPricerRepository) {
    this.repository = repository;
  }

  /**
   * Processes a background spreadsheet parsing and validation job
   */
  async process(
    jobData: ImportJobData,
    onProgress?: (progress: JobProgress) => void
  ): Promise<JobExecutionResult> {
    const { tenantId, batchId, fileBufferBase64, filename, importMode, customMapping, idempotencyKey } = jobData;

    // 1. Idempotency Check
    const effectiveKey = idempotencyKey || `import:${tenantId}:${batchId}`;
    if (!IdempotencyGuard.acquireLock(effectiveKey)) {
      return {
        success: true,
        jobId: jobData.jobId,
        tenantId,
        processedCount: 0,
        errorCount: 0,
        errorMessage: 'Job skipped: Idempotency lock active or job already processed.',
        completedAt: new Date()
      };
    }

    try {
      // 2. Execute strictly within the verified tenant context
      const result = await runWithTenant({ tenantId }, async () => {
        onProgress?.({
          progressPercent: 10,
          stage: 'ingesting',
          processedItems: 0,
          totalItems: 0,
          currentMessage: 'Decoding file buffer...'
        });

        const fileBuffer = Buffer.from(fileBufferBase64, 'base64');
        if (fileBuffer.length === 0) {
          throw new Error('Spreadsheet file payload is empty.');
        }

        onProgress?.({
          progressPercent: 30,
          stage: 'parsing',
          processedItems: 0,
          totalItems: 0,
          currentMessage: 'Loading catalog and matching headers...'
        });

        // Load existing tenant products for SKU diffing
        const { products: existingCatalog } = await this.repository.getProducts({ limit: 50000 });

        onProgress?.({
          progressPercent: 50,
          stage: 'validating',
          processedItems: 0,
          totalItems: 0,
          currentMessage: 'Executing validation and SKU duplicate checks...'
        });

        const parseResult = await parseSpreadsheet(fileBuffer, filename, existingCatalog, {
          mode: importMode,
          customMapping
        });

        onProgress?.({
          progressPercent: 80,
          stage: 'diffing',
          processedItems: parseResult.rows.length,
          totalItems: parseResult.rows.length,
          currentMessage: 'Saving parsed rows and summary...'
        });

        // Save parsed rows and update batch summary
        await this.repository.saveImportRows(batchId, parseResult.rows as any);
        await this.repository.updateImportBatch(batchId, {
          status: 'analysed',
          column_mapping: parseResult.detected_mapping,
          summary: parseResult.summary as any
        });

        // Audit log
        await this.repository.createAuditLog({
          action: 'IMPORT_BATCH_ANALYSED',
          entity_type: 'import_batch',
          entity_id: batchId,
          details: `Processed spreadsheet "${filename}": ${parseResult.summary.total_rows} rows analyzed (${parseResult.summary.valid_rows} valid, ${parseResult.summary.error_count} errors).`
        });

        return parseResult;
      });

      onProgress?.({
        progressPercent: 100,
        stage: 'completed',
        processedItems: result.summary.total_rows,
        totalItems: result.summary.total_rows,
        currentMessage: 'Import analysis completed successfully.'
      });

      IdempotencyGuard.markCompleted(effectiveKey);

      return {
        success: true,
        jobId: jobData.jobId,
        tenantId,
        processedCount: result.summary.total_rows,
        errorCount: result.summary.error_count,
        completedAt: new Date()
      };
    } catch (err: any) {
      IdempotencyGuard.releaseLock(effectiveKey);

      // Record error on batch if possible
      try {
        await runWithTenant({ tenantId }, async () => {
          await this.repository.updateImportBatch(batchId, {
            status: 'failed'
          });
          await this.repository.createAuditLog({
            action: 'IMPORT_BATCH_FAILED',
            entity_type: 'import_batch',
            entity_id: batchId,
            details: `Import worker failed for batch "${batchId}": ${err.message}`
          });
        });
      } catch (e) {}

      throw err;
    }
  }
}
