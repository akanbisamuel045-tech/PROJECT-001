import type { ImportJobData, JobExecutionResult, JobProgress } from './queue-types.ts';
import {
  IdempotencyGuard,
  runWithDurableLease,
  type DurableLeaseExecutionConfig
} from './idempotency.ts';
import { parseSpreadsheet } from '../../../packages/engine/src/importer.ts';
type ParseResult = Awaited<ReturnType<typeof parseSpreadsheet>>;
import {
  SyncPricerRepository,
  StaSecurityError,
  StaleLeaseError,
  runWithTenant,
  type ClaimedJobLease,
  type Product
} from '../../../packages/database/src/index.ts';

export interface DurableImportJobPayload {
  readonly batchId: string;
  readonly fileBufferBase64: string;
  readonly filename: string;
  readonly importMode: 'all' | 'create_only' | 'update_only';
  readonly customMapping?: Record<string, string>;
}

export class ImportWorkerProcessor {
  private repository: SyncPricerRepository;
  private durable?: DurableLeaseExecutionConfig;

  constructor(repository: SyncPricerRepository, options: { durable?: DurableLeaseExecutionConfig } = {}) {
    this.repository = repository;
    this.durable = options.durable;
  }

  /**
   * Claims and executes the next pending `import` job using durable PostgreSQL leases
   * (`FOR UPDATE SKIP LOCKED`), short STA transactions, external parsing outside open
   * PG transactions, background lease heartbeats, and atomic fenced completion.
   */
  async claimAndProcessNext(
    loadPayload: (claim: ClaimedJobLease) => Promise<DurableImportJobPayload>,
    options: { tenantId?: string | null; onProgress?: (progress: JobProgress) => void } = {}
  ): Promise<JobExecutionResult | null> {
    if (!this.durable) {
      throw new StaSecurityError('DURABLE_RUNTIME_REQUIRED', 'Durable PG runtime configuration is required for claimAndProcessNext', {
        status: 500
      });
    }

    const claim = await this.durable.staService.claimNextJob({
      jobType: 'import',
      workerId: this.durable.workerId,
      leaseSeconds: this.durable.leaseSeconds ?? 60,
      tenantId: options.tenantId ?? null
    });

    if (!claim) {
      return null;
    }

    return this.processClaimedDurableJob(claim, loadPayload, options.onProgress);
  }

  /**
   * Executes an already-claimed import lease (`CLAIMED -> RUNNING -> SUCCEEDED | PENDING | DEAD_LETTER`).
   */
  async processClaimedDurableJob(
    claim: ClaimedJobLease,
    loadPayload: (claim: ClaimedJobLease) => Promise<DurableImportJobPayload>,
    onProgress?: (progress: JobProgress) => void
  ): Promise<JobExecutionResult> {
    if (!this.durable) {
      throw new StaSecurityError('DURABLE_RUNTIME_REQUIRED', 'Durable PG runtime configuration is required', { status: 500 });
    }
    const durable = this.durable;

    const parseResult = await runWithDurableLease<ParseResult>(
      durable,
      claim,
      async ({ assertActiveLease }) => {
        assertActiveLease();
        const jobPayload = await loadPayload(claim);

        onProgress?.({
          progressPercent: 10,
          stage: 'ingesting',
          processedItems: 0,
          totalItems: 0,
          currentMessage: 'Decoding file buffer...'
        });

        const fileBuffer = Buffer.from(jobPayload.fileBufferBase64, 'base64');
        if (fileBuffer.length === 0) {
          throw new Error('Spreadsheet file payload is empty.');
        }

        assertActiveLease();

        // Short STA read TX to load tenant catalog for SKU diffing before releasing PG connection
        const existingCatalog = await durable.staService.runWithStaContextRetry(
          {
            tenantId: claim.tenantId,
            subject: durable.workerId,
            operationClass: 'background_job',
            scopes: ['product:read', 'job:read']
          },
          durable.signingConfig,
          { requiredScope: 'product:read' },
          async (client) => {
            const prodRes = await client.query<Product>(
              `SELECT id, tenant_id, sku, name, slug, retail_price, cost_price, compare_at_price,
                      currency, stock_quantity, stock_status, is_active, created_at, updated_at
               FROM public.products
               WHERE tenant_id = $1::uuid
               LIMIT 50000`,
              [claim.tenantId]
            );
            return prodRes.rows.map((r) => ({
              ...r,
              retail_price: Number(r.retail_price),
              cost_price: Number(r.cost_price),
              compare_at_price: r.compare_at_price !== null ? Number(r.compare_at_price) : undefined
            }));
          }
        );

        assertActiveLease();
        onProgress?.({
          progressPercent: 50,
          stage: 'validating',
          processedItems: 0,
          totalItems: 0,
          currentMessage: 'Executing spreadsheet parsing and validation...'
        });

        const parsed = await parseSpreadsheet(fileBuffer, jobPayload.filename, existingCatalog, {
          mode: jobPayload.importMode,
          customMapping: jobPayload.customMapping
        });

        assertActiveLease();
        return parsed;
      },
      async (client, parsed) => {
        await client.query(
          `UPDATE public.import_batches
           SET status = 'analysed'::public.import_status,
               column_mapping = $2::jsonb,
               summary = $3::jsonb,
               updated_at = clock_timestamp()
           WHERE id = $1::uuid AND tenant_id = $4::uuid`,
          [claim.jobId, JSON.stringify(parsed.detected_mapping || {}), JSON.stringify(parsed.summary), claim.tenantId]
        );
      }
    );

    onProgress?.({
      progressPercent: 100,
      stage: 'completed',
      processedItems: parseResult.summary.total_rows,
      totalItems: parseResult.summary.total_rows,
      currentMessage: 'Import analysis completed successfully.'
    });

    return {
      success: true,
      jobId: claim.jobId,
      tenantId: claim.tenantId,
      processedCount: parseResult.summary.total_rows,
      errorCount: parseResult.summary.error_count,
      completedAt: new Date()
    };
  }

  /**
   * Processes a background spreadsheet parsing and validation job.
   * When PostgreSQL durable runtime is configured, refuses in-memory IdempotencyGuard fallback.
   */
  async process(
    jobData: ImportJobData,
    onProgress?: (progress: JobProgress) => void
  ): Promise<JobExecutionResult> {
    if (this.durable) {
      throw new StaSecurityError(
        'MEMORY_LOCK_PROHIBITED_IN_DURABLE_MODE',
        'Process-local IdempotencyGuard path cannot be used when PostgreSQL durable runtime is enabled; use claimAndProcessNext()',
        { status: 400 }
      );
    }

    const { tenantId, batchId, fileBufferBase64, filename, importMode, customMapping, idempotencyKey } = jobData;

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

        await this.repository.saveImportRows(batchId, parseResult.rows as any);
        await this.repository.updateImportBatch(batchId, {
          status: 'analysed',
          column_mapping: parseResult.detected_mapping,
          summary: parseResult.summary as any
        });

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
