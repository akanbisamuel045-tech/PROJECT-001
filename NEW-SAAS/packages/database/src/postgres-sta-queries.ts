import type { PoolClient } from 'pg';
import { assertTenantBoundary } from './tenant-context.ts';
import {
  StaleLeaseError,
  type ClaimedJobLease,
  type CreateStoreEndpointConfigurationInput,
  type FailJobOutcome,
  type HeartbeatLeaseResult,
  type ReapedLeaseSummary,
  type StoreEndpointConfigurationEntity,
  type SyncChunkCheckpoint,
  type WorkerJobType
} from './sta-types.ts';

/**
 * Parameterized SQL operations running exclusively inside an active STA v2
 * transaction (`executeWithStaTransaction` / `syncpricer_app_user`).
 * PostgreSQL FORCE RLS + column triggers remain authoritative enforcement.
 */
export class PostgresStaOperations {
  static async createProduct(
    client: PoolClient,
    input: {
      readonly tenantId: string;
      readonly sku: string;
      readonly name: string;
      readonly slug: string;
      readonly retailPrice?: number;
      readonly costPrice?: number;
      readonly compareAtPrice?: number | null;
      readonly currency?: string;
      readonly stockQuantity?: number;
      readonly stockStatus?: 'in_stock' | 'low_stock' | 'out_of_stock';
    }
  ): Promise<{ id: string; sku: string; retail_price: number; stock_quantity: number }> {
    assertTenantBoundary(input.tenantId);

    const cols = ['tenant_id', 'sku', 'name', 'slug'];
    const vals: unknown[] = [input.tenantId, input.sku, input.name, input.slug];

    if (input.retailPrice !== undefined) {
      cols.push('retail_price');
      vals.push(input.retailPrice);
    }
    if (input.costPrice !== undefined) {
      cols.push('cost_price');
      vals.push(input.costPrice);
    }
    if (input.compareAtPrice !== undefined) {
      cols.push('compare_at_price');
      vals.push(input.compareAtPrice);
    }
    if (input.currency !== undefined) {
      cols.push('currency');
      vals.push(input.currency);
    }
    if (input.stockQuantity !== undefined) {
      cols.push('stock_quantity');
      vals.push(input.stockQuantity);
    }
    if (input.stockStatus !== undefined) {
      cols.push('stock_status');
      vals.push(input.stockStatus);
    }

    const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
    const res = await client.query<{ id: string; sku: string; retail_price: string; stock_quantity: number }>(
      `INSERT INTO public.products (${cols.join(', ')}) VALUES (${placeholders}) RETURNING id, sku, retail_price, stock_quantity`,
      vals
    );
    const row = res.rows[0];
    return {
      id: row.id,
      sku: row.sku,
      retail_price: Number(row.retail_price),
      stock_quantity: row.stock_quantity
    };
  }

  static async createStore(
    client: PoolClient,
    input: {
      readonly tenantId: string;
      readonly platform: 'shopify' | 'woocommerce' | 'custom_api';
      readonly name: string;
      readonly url: string;
    }
  ): Promise<{ id: string; tenant_id: string; name: string; deleted_at: Date | null }> {
    assertTenantBoundary(input.tenantId);
    const res = await client.query<{ id: string; tenant_id: string; name: string; deleted_at: Date | null }>(
      `INSERT INTO public.stores (tenant_id, platform, name, url)
       VALUES ($1::uuid, $2::public.store_platform, $3, $4)
       RETURNING id, tenant_id, name, deleted_at`,
      [input.tenantId, input.platform, input.name, input.url]
    );
    return res.rows[0];
  }

  /** Decision E.2 soft delete on stores (`deleted_at = clock_timestamp()`, `status = 'disconnected'`). */
  static async softDeleteStore(client: PoolClient, tenantId: string, storeId: string): Promise<boolean> {
    assertTenantBoundary(tenantId);
    const res = await client.query(
      `UPDATE public.stores
       SET deleted_at = clock_timestamp(), is_sync_enabled = false, status = 'disconnected', updated_at = clock_timestamp()
       WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL`,
      [tenantId, storeId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  /** Decision A.1 store_endpoint_configurations insert under composite FK + FORCE RLS. */
  static async createStoreEndpointConfiguration(
    client: PoolClient,
    tenantId: string,
    input: CreateStoreEndpointConfigurationInput
  ): Promise<StoreEndpointConfigurationEntity> {
    assertTenantBoundary(tenantId);
    const res = await client.query<StoreEndpointConfigurationEntity>(
      `INSERT INTO public.store_endpoint_configurations
         (tenant_id, store_id, operation_type, http_method, url_template, payload_template, pagination_config, version, is_active)
       VALUES (
         $1::uuid,
         $2::uuid,
         $3::text,
         $4::text,
         $5::text,
         $6::jsonb,
         COALESCE($7::jsonb, '{}'::jsonb),
         COALESCE((
           SELECT MAX(version) + 1
           FROM public.store_endpoint_configurations
           WHERE tenant_id = $1::uuid AND store_id = $2::uuid AND operation_type = $3::text
         ), 1),
         $8::boolean
       )
       RETURNING *`,
      [
        tenantId,
        input.storeId,
        input.operationType,
        input.httpMethod,
        input.urlTemplate,
        input.payloadTemplate ? JSON.stringify(input.payloadTemplate) : null,
        input.paginationConfig ? JSON.stringify(input.paginationConfig) : '{}',
        input.isActive ?? true
      ]
    );
    return res.rows[0];
  }

  /** Decision E.2 soft delete on store_endpoint_configurations freeing active unique slot. */
  static async softDeleteStoreEndpointConfiguration(
    client: PoolClient,
    tenantId: string,
    configId: string
  ): Promise<boolean> {
    assertTenantBoundary(tenantId);
    const res = await client.query(
      `UPDATE public.store_endpoint_configurations
       SET deleted_at = clock_timestamp(), is_active = false, updated_at = clock_timestamp()
       WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL`,
      [tenantId, configId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  static async listActiveStoreEndpointConfigurations(
    client: PoolClient,
    tenantId: string,
    storeId: string
  ): Promise<StoreEndpointConfigurationEntity[]> {
    assertTenantBoundary(tenantId);
    const res = await client.query<StoreEndpointConfigurationEntity>(
      `SELECT * FROM public.store_endpoint_configurations
       WHERE tenant_id = $1::uuid AND store_id = $2::uuid AND is_active = true AND deleted_at IS NULL
       ORDER BY operation_type ASC, version DESC`,
      [tenantId, storeId]
    );
    return res.rows;
  }
}

/**
 * Parameterized Migration 005 SQL helpers for atomic FOR UPDATE SKIP LOCKED
 * job claiming, lease heartbeats, sync chunk checkpoints, fenced completion/failure,
 * and concurrent cross-tenant lease reaping.
 */
export class PostgresWorkerLeaseOperations {
  static async claimNextJob(
    client: PoolClient,
    params: {
      readonly jobType: WorkerJobType;
      readonly workerId: string;
      readonly leaseSeconds?: number;
      readonly tenantId?: string | null;
    }
  ): Promise<ClaimedJobLease | null> {
    const res = await client.query<{
      out_job_id: string;
      out_job_type: WorkerJobType;
      out_tenant_id: string;
      out_store_id: string | null;
      out_lease_token: string;
      out_attempt_count: number;
      out_max_attempts: number;
      out_lease_expires_at: Date | string;
      out_idempotency_key: string | null;
    }>(
      `SELECT out_job_id, out_job_type, out_tenant_id, out_store_id, out_lease_token,
              out_attempt_count, out_max_attempts, out_lease_expires_at, out_idempotency_key
       FROM public.claim_next_worker_job($1::text, $2::text, $3::integer, $4::uuid)`,
      [params.jobType, params.workerId, params.leaseSeconds ?? 60, params.tenantId ?? null]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      jobId: row.out_job_id,
      jobType: row.out_job_type,
      tenantId: row.out_tenant_id,
      storeId: row.out_store_id,
      leaseToken: row.out_lease_token,
      attemptCount: row.out_attempt_count,
      maxAttempts: row.out_max_attempts,
      leaseExpiresAt: row.out_lease_expires_at instanceof Date ? row.out_lease_expires_at : new Date(row.out_lease_expires_at),
      idempotencyKey: row.out_idempotency_key
    };
  }

  static async startJob(
    client: PoolClient,
    jobType: WorkerJobType,
    jobId: string,
    leaseToken: string
  ): Promise<boolean> {
    const res = await client.query<{ started: boolean }>(
      `SELECT public.start_worker_job($1::text, $2::uuid, $3::uuid) AS started`,
      [jobType, jobId, leaseToken]
    );
    return res.rows[0]?.started === true;
  }

  static async heartbeatJobLease(
    client: PoolClient,
    jobType: WorkerJobType,
    jobId: string,
    leaseToken: string,
    leaseSeconds: number = 60
  ): Promise<HeartbeatLeaseResult> {
    const res = await client.query<{ out_renewed: boolean; out_lease_expires_at: Date | string | null }>(
      `SELECT out_renewed, out_lease_expires_at FROM public.heartbeat_worker_job_lease($1::text, $2::uuid, $3::uuid, $4::integer)`,
      [jobType, jobId, leaseToken, leaseSeconds]
    );
    const row = res.rows[0];
    return {
      renewed: row?.out_renewed === true,
      leaseExpiresAt: row?.out_lease_expires_at
        ? row.out_lease_expires_at instanceof Date
          ? row.out_lease_expires_at
          : new Date(row.out_lease_expires_at)
        : null
    };
  }

  static async recordSyncJobChunk(
    client: PoolClient,
    params: {
      readonly syncJobId: string;
      readonly leaseToken: string;
      readonly chunkIndex: number;
      readonly idempotencyKey: string;
      readonly itemCount: number;
      readonly syncedCount: number;
      readonly failedCount: number;
      readonly status: 'SUCCEEDED' | 'FAILED';
    }
  ): Promise<boolean> {
    const res = await client.query<{ recorded: boolean }>(
      `SELECT public.record_sync_job_chunk($1::uuid, $2::uuid, $3::integer, $4::text, $5::integer, $6::integer, $7::integer, $8::text) AS recorded`,
      [
        params.syncJobId,
        params.leaseToken,
        params.chunkIndex,
        params.idempotencyKey,
        params.itemCount,
        params.syncedCount,
        params.failedCount,
        params.status
      ]
    );
    return res.rows[0]?.recorded === true;
  }

  static async listCompletedSyncChunks(
    client: PoolClient,
    tenantId: string,
    syncJobId: string
  ): Promise<SyncChunkCheckpoint[]> {
    assertTenantBoundary(tenantId);
    const res = await client.query<{
      chunk_index: number;
      idempotency_key: string;
      synced_count: number;
      failed_count: number;
    }>(
      `SELECT chunk_index, idempotency_key, synced_count, failed_count
       FROM public.sync_job_chunks
       WHERE tenant_id = $1::uuid AND sync_job_id = $2::uuid AND status = 'SUCCEEDED'
       ORDER BY chunk_index ASC`,
      [tenantId, syncJobId]
    );
    return res.rows.map((r) => ({
      chunkIndex: r.chunk_index,
      idempotencyKey: r.idempotency_key,
      syncedCount: r.synced_count,
      failedCount: r.failed_count
    }));
  }

  static async completeJob(
    client: PoolClient,
    jobType: WorkerJobType,
    jobId: string,
    leaseToken: string,
    options: { throwOnStale?: boolean } = {}
  ): Promise<boolean> {
    const res = await client.query<{ completed: boolean }>(
      `SELECT public.complete_worker_job($1::text, $2::uuid, $3::uuid) AS completed`,
      [jobType, jobId, leaseToken]
    );
    const completed = res.rows[0]?.completed === true;
    if (!completed && options.throwOnStale) {
      throw new StaleLeaseError(jobType, jobId);
    }
    return completed;
  }

  static async failJob(
    client: PoolClient,
    params: {
      readonly jobType: WorkerJobType;
      readonly jobId: string;
      readonly leaseToken: string;
      readonly errorMessage: string;
      readonly retryable?: boolean;
    }
  ): Promise<FailJobOutcome> {
    const res = await client.query<{
      out_outcome: 'REQUEUED' | 'FAILED' | 'DEAD_LETTER' | 'STALE_LEASE';
      out_attempt_count: number;
      out_max_attempts: number;
    }>(
      `SELECT out_outcome, out_attempt_count, out_max_attempts
       FROM public.fail_worker_job($1::text, $2::uuid, $3::uuid, $4::text, $5::boolean)`,
      [params.jobType, params.jobId, params.leaseToken, params.errorMessage, params.retryable ?? true]
    );
    const row = res.rows[0];
    return {
      outcome: row?.out_outcome ?? 'STALE_LEASE',
      attemptCount: row?.out_attempt_count ?? 0,
      maxAttempts: row?.out_max_attempts ?? 0
    };
  }

  static async reapExpiredLeases(
    client: PoolClient,
    reaperId: string,
    batchLimit: number = 100
  ): Promise<ReapedLeaseSummary[]> {
    const res = await client.query<{
      out_job_type: WorkerJobType;
      out_job_id: string;
      out_tenant_id: string;
      out_outcome: 'REAPED' | 'DEAD_LETTERED';
      out_attempt_count: number;
    }>(
      `SELECT out_job_type, out_job_id, out_tenant_id, out_outcome, out_attempt_count
       FROM security_admin.reap_expired_worker_leases($1::text, $2::integer)`,
      [reaperId, batchLimit]
    );
    return res.rows.map((r) => ({
      jobType: r.out_job_type,
      jobId: r.out_job_id,
      tenantId: r.out_tenant_id,
      outcome: r.out_outcome,
      attemptCount: r.out_attempt_count
    }));
  }
}
