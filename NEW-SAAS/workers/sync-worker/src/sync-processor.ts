import type { SyncJobData, JobExecutionResult } from '../../import-worker/src/queue-types.ts';
import {
  IdempotencyGuard,
  runWithDurableLease,
  type DurableLeaseExecutionConfig
} from '../../import-worker/src/idempotency.ts';
import {
  PostgresWorkerLeaseOperations,
  SyncPricerRepository,
  StaSecurityError,
  StaleLeaseError,
  runWithTenant,
  type ClaimedJobLease,
  type Store
} from '../../../packages/database/src/index.ts';
import { createConnector } from '../../../packages/connectors/src/connector-factory.ts';

export interface SyncChunkInputItem {
  readonly sku: string;
  readonly name: string;
  readonly retailPrice: number;
  readonly stockQuantity: number;
  readonly stockStatus: string;
  readonly externalProductId?: string;
  readonly externalVariantId?: string;
  readonly compareAtPrice?: number;
}

export type SyncChunkDispatcher = (input: {
  readonly jobId: string;
  readonly tenantId: string;
  readonly store: Store;
  readonly chunkIndex: number;
  readonly idempotencyKey: string;
  readonly items: SyncChunkInputItem[];
  readonly signal: AbortSignal;
}) => Promise<{ syncedCount: number; failedCount: number }>;

export interface SyncWorkerProcessorOptions {
  readonly fetchFn?: typeof fetch;
  readonly durable?: DurableLeaseExecutionConfig;
  readonly chunkSize?: number;
  readonly chunkDispatcher?: SyncChunkDispatcher;
}

export class SyncWorkerProcessor {
  private repository: SyncPricerRepository;
  private fetchFn?: typeof fetch;
  private durable?: DurableLeaseExecutionConfig;
  private chunkSize: number;
  private chunkDispatcher?: SyncChunkDispatcher;

  constructor(repository: SyncPricerRepository, options: SyncWorkerProcessorOptions = {}) {
    this.repository = repository;
    this.fetchFn = options.fetchFn;
    this.durable = options.durable;
    this.chunkSize = Math.max(1, options.chunkSize ?? 100);
    this.chunkDispatcher = options.chunkDispatcher;
  }

  /**
   * Claims and executes the next pending `sync` job using PostgreSQL `FOR UPDATE SKIP LOCKED`,
   * durable per-chunk checkpoints (`sync_job_chunks`), external HTTP work outside open PG
   * transactions with background lease heartbeats, and fenced completion.
   *
   * Idempotency note: External Shopify/WooCommerce endpoints lack distributed 2PC; durable
   * chunk checkpoints guarantee previously completed chunks are skipped on crash recovery, while
   * an interrupted single in-flight chunk may re-apply idempotent target prices/quantities.
   */
  async claimAndProcessNext(options: { tenantId?: string | null } = {}): Promise<JobExecutionResult | null> {
    if (!this.durable) {
      throw new StaSecurityError('DURABLE_RUNTIME_REQUIRED', 'Durable PG runtime configuration is required for claimAndProcessNext', {
        status: 500
      });
    }

    const claim = await this.durable.staService.claimNextJob({
      jobType: 'sync',
      workerId: this.durable.workerId,
      leaseSeconds: this.durable.leaseSeconds ?? 60,
      tenantId: options.tenantId ?? null
    });

    if (!claim) {
      return null;
    }

    return this.processClaimedDurableJob(claim);
  }

  async processClaimedDurableJob(
    claim: ClaimedJobLease,
    overridePayloads?: SyncChunkInputItem[]
  ): Promise<JobExecutionResult> {
    if (!this.durable) {
      throw new StaSecurityError('DURABLE_RUNTIME_REQUIRED', 'Durable PG runtime configuration is required', { status: 500 });
    }
    const durable = this.durable;

    const summary = await runWithDurableLease<{
      storeId: string;
      storePlatform: string;
      totalItems: number;
      syncedCount: number;
      failedCount: number;
    }>(
      durable,
      claim,
      async ({ signal, assertActiveLease }) => {
        assertActiveLease();

        // Short STA read TX: fetch sync job payload, store record, and already-completed chunk checkpoints
        const loaded = await durable.staService.runWithStaContextRetry(
          {
            tenantId: claim.tenantId,
            subject: durable.workerId,
            operationClass: 'background_job',
            scopes: ['job:read', 'store:read', 'job:manage']
          },
          durable.signingConfig,
          { requiredScope: 'job:read' },
          async (client) => {
            const jobRes = await client.query<{ store_id: string; payload: { productPayloads?: SyncChunkInputItem[] } }>(
              `SELECT store_id, payload FROM public.sync_jobs WHERE id = $1::uuid AND tenant_id = $2::uuid`,
              [claim.jobId, claim.tenantId]
            );
            const jobRow = jobRes.rows[0];
            if (!jobRow) {
              throw new Error(`Sync job "${claim.jobId}" not found for tenant "${claim.tenantId}"`);
            }

            const storeRes = await client.query<Store>(
              `SELECT * FROM public.stores WHERE id = $1::uuid AND tenant_id = $2::uuid AND deleted_at IS NULL`,
              [jobRow.store_id, claim.tenantId]
            );
            const store = storeRes.rows[0];
            if (!store) {
              throw new Error(`Store "${jobRow.store_id}" missing or soft-deleted for tenant "${claim.tenantId}"`);
            }

            const completedChunks = await PostgresWorkerLeaseOperations.listCompletedSyncChunks(
              client,
              claim.tenantId,
              claim.jobId
            );

            return {
              store,
              productPayloads: overridePayloads ?? (Array.isArray(jobRow.payload?.productPayloads) ? jobRow.payload.productPayloads : []),
              completedChunks
            };
          }
        );

        const completedByIndex = new Map(loaded.completedChunks.map((c) => [c.chunkIndex, c]));
        let syncedCount = 0;
        let failedCount = 0;
        const totalItems = loaded.productPayloads.length;
        const totalChunks = Math.ceil(totalItems / this.chunkSize);

        for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
          assertActiveLease();

          const existingCheckpoint = completedByIndex.get(chunkIndex);
          if (existingCheckpoint) {
            syncedCount += existingCheckpoint.syncedCount;
            failedCount += existingCheckpoint.failedCount;
            continue;
          }

          const chunkItems = loaded.productPayloads.slice(chunkIndex * this.chunkSize, (chunkIndex + 1) * this.chunkSize);
          const chunkIdempotencyKey = `${claim.idempotencyKey || `sync:${claim.tenantId}:${claim.jobId}`}:chunk:${chunkIndex}`;

          let chunkSynced = chunkItems.length;
          let chunkFailed = 0;

          if (this.chunkDispatcher) {
            const dispatched = await this.chunkDispatcher({
              jobId: claim.jobId,
              tenantId: claim.tenantId,
              store: loaded.store,
              chunkIndex,
              idempotencyKey: chunkIdempotencyKey,
              items: chunkItems,
              signal
            });
            chunkSynced = dispatched.syncedCount;
            chunkFailed = dispatched.failedCount;
          } else if (this.fetchFn) {
            const connector = createConnector(loaded.store, { fetchFn: this.fetchFn });
            const priceRes = await connector.batchPushPrices(
              chunkItems.map((p) => ({
                sku: p.sku,
                externalProductId: p.externalProductId,
                externalVariantId: p.externalVariantId,
                newRetailPrice: p.retailPrice,
                compareAtPrice: p.compareAtPrice
              }))
            );
            await connector.batchPushInventory(
              chunkItems.map((p) => ({
                sku: p.sku,
                externalProductId: p.externalProductId,
                externalVariantId: p.externalVariantId,
                newStockQuantity: p.stockQuantity,
                stockStatus: (p.stockStatus as any) || (p.stockQuantity > 0 ? 'in_stock' : 'out_of_stock')
              }))
            );
            chunkSynced = priceRes.syncedCount;
            chunkFailed = priceRes.failedCount;
          }

          assertActiveLease();

          const recorded = await durable.staService.recordSyncJobChunk(
            {
              syncJobId: claim.jobId,
              tenantId: claim.tenantId,
              leaseToken: claim.leaseToken,
              subject: durable.workerId,
              chunkIndex,
              idempotencyKey: chunkIdempotencyKey,
              itemCount: chunkItems.length,
              syncedCount: chunkSynced,
              failedCount: chunkFailed,
              status: 'SUCCEEDED'
            },
            durable.signingConfig
          );

          if (!recorded) {
            throw new StaleLeaseError('sync', claim.jobId, `Chunk ${chunkIndex} checkpoint rejected due to stale/expired lease`);
          }

          syncedCount += chunkSynced;
          failedCount += chunkFailed;
        }

        return {
          storeId: loaded.store.id,
          storePlatform: loaded.store.platform,
          totalItems,
          syncedCount,
          failedCount
        };
      },
      async (client, resSummary) => {
        await client.query(
          `UPDATE public.stores
           SET last_synced_at = clock_timestamp(),
               last_error_message = $2,
               updated_at = clock_timestamp()
           WHERE id = $1::uuid AND tenant_id = $3::uuid`,
          [
            resSummary.storeId,
            resSummary.failedCount > 0 ? `${resSummary.failedCount} items failed during sync` : null,
            claim.tenantId
          ]
        );
        await client.query(
          `INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
           VALUES ($1::uuid, 'STORE_SYNC_COMPLETED', SESSION_USER, $2, $3::jsonb)`,
          [
            claim.tenantId,
            durable.workerId,
            JSON.stringify({
              job_id: claim.jobId,
              store_id: resSummary.storeId,
              store_platform: resSummary.storePlatform,
              total_items: resSummary.totalItems,
              synced_count: resSummary.syncedCount,
              failed_count: resSummary.failedCount
            })
          ]
        );
      }
    );

    return {
      success: summary.failedCount === 0,
      jobId: claim.jobId,
      tenantId: claim.tenantId,
      processedCount: summary.syncedCount,
      errorCount: summary.failedCount,
      completedAt: new Date()
    };
  }

  /**
   * Processes outbound store sync dispatch.
   * When PostgreSQL durable runtime is configured, refuses process-local IdempotencyGuard fallback.
   */
  async process(jobData: SyncJobData): Promise<JobExecutionResult> {
    if (this.durable) {
      throw new StaSecurityError(
        'MEMORY_LOCK_PROHIBITED_IN_DURABLE_MODE',
        'Process-local IdempotencyGuard path cannot be used when PostgreSQL durable runtime is enabled; use claimAndProcessNext()',
        { status: 400 }
      );
    }

    const { tenantId, storeId, storePlatform, productPayloads, idempotencyKey } = jobData;

    const effectiveKey = idempotencyKey || `sync:${tenantId}:${storeId}:${jobData.jobId}`;
    if (!IdempotencyGuard.acquireLock(effectiveKey)) {
      return {
        success: true,
        jobId: jobData.jobId,
        tenantId,
        processedCount: 0,
        errorCount: 0,
        errorMessage: 'Job skipped: Duplicate sync job execution prevented.',
        completedAt: new Date()
      };
    }

    try {
      const result = await runWithTenant({ tenantId }, async () => {
        const store = await this.repository.getStoreById(storeId);
        const CHUNK_SIZE = this.chunkSize;
        const totalItems = productPayloads.length;
        let syncedCount = 0;
        let failedCount = 0;

        if (store && this.fetchFn) {
          const connector = createConnector(store, { fetchFn: this.fetchFn });

          for (let i = 0; i < totalItems; i += CHUNK_SIZE) {
            const chunk = productPayloads.slice(i, i + CHUNK_SIZE);

            const priceUpdates = chunk.map((p) => ({
              sku: p.sku,
              externalProductId: (p as any).externalProductId,
              externalVariantId: (p as any).externalVariantId,
              newRetailPrice: p.retailPrice,
              compareAtPrice: (p as any).compareAtPrice
            }));

            const priceRes = await connector.batchPushPrices(priceUpdates);

            const stockUpdates = chunk.map((p) => ({
              sku: p.sku,
              externalProductId: (p as any).externalProductId,
              externalVariantId: (p as any).externalVariantId,
              newStockQuantity: p.stockQuantity,
              stockStatus: (p.stockStatus as any) || (p.stockQuantity > 0 ? 'in_stock' : 'out_of_stock')
            }));

            await connector.batchPushInventory(stockUpdates);

            syncedCount += priceRes.syncedCount;
            failedCount += priceRes.failedCount;

            for (const item of chunk) {
              const prod = await this.repository.getProductBySku(item.sku);
              if (prod) {
                await this.repository.upsertStoreMapping({
                  product_id: prod.id,
                  store_id: store.id,
                  external_product_id: (item as any).externalProductId || `ext_${prod.sku}`,
                  last_sync_status: priceRes.success ? 'synced' : 'failed'
                });
              }
            }
          }

          await this.repository.updateStore(store.id, {
            last_synced_at: new Date(),
            last_error: failedCount > 0 ? `${failedCount} items failed during sync` : null
          });
        } else {
          syncedCount = totalItems;
        }

        await this.repository.createAuditLog({
          action: 'STORE_SYNC_COMPLETED',
          entity_type: 'store',
          entity_id: storeId,
          details: `Dispatched ${totalItems} product updates to ${storePlatform} store (${storeId}). Synced: ${syncedCount}, Failed: ${failedCount}.`
        });

        return { syncedCount, failedCount };
      });

      IdempotencyGuard.markCompleted(effectiveKey);

      return {
        success: result.failedCount === 0,
        jobId: jobData.jobId,
        tenantId,
        processedCount: result.syncedCount,
        errorCount: result.failedCount,
        completedAt: new Date()
      };
    } catch (err: any) {
      IdempotencyGuard.releaseLock(effectiveKey);
      throw err;
    }
  }
}
