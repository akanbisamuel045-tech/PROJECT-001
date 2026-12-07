import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { executeWithRetry, type PgRetryOptions, type SyncPricerPgRuntime } from './pg-runtime.ts';
import { PostgresWorkerLeaseOperations } from './postgres-sta-queries.ts';
import {
  StaSecurityError,
  protectAuthUserRecord,
  protectClaimObject,
  type AuthLookupMembership,
  type AuthenticatedUserRecord,
  type ClaimedJobLease,
  type ConsumedStaClaim,
  type FailJobOutcome,
  type HeartbeatLeaseResult,
  type ReapedLeaseSummary,
  type RetentionPurgeResult,
  type SafeAuthenticatedUser,
  type StaIssueParams,
  type StaOperationClass,
  type StaScope,
  type StaSigningKeyConfig,
  type WorkerJobType
} from './sta-types.ts';
import { issueStaToken } from './sta-token.ts';
import { resolveStaScopesForApiOperation, type ScopeMappingContext } from './scope-mapping.ts';

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * TypeScript application interface over Migration 004's two-phase STA v2 lifecycle,
 * pre-tenant authentication lookup, and capability-gated atomic retention purge.
 */
export class StaDatabaseService {
  readonly runtime: SyncPricerPgRuntime;

  constructor(runtime: SyncPricerPgRuntime) {
    this.runtime = runtime;
  }

  /**
   * Executes `security_admin.authenticate_user_lookup(p_email)` on the segregated
   * `syncpricer_auth_service` pool. Caller should use `toSafeAuthenticatedUser` after verifying the password.
   */
  async authenticateUserLookup(email: string): Promise<AuthenticatedUserRecord | null> {
    if (typeof email !== 'string' || email.trim().length === 0) {
      throw new StaSecurityError('AUTH_INVALID_EMAIL', 'Email must be a non-empty string', {
        sqlState: '22023',
        status: 400
      });
    }

    return this.runtime.withRoleClient('syncpricer_auth_service', async (client) => {
      const res = await client.query<{
        out_user_id: string;
        out_email: string;
        out_password_hash: string;
        out_is_email_verified: boolean;
        out_memberships: AuthLookupMembership[];
      }>(
        'SELECT out_user_id, out_email, out_password_hash, out_is_email_verified, out_memberships FROM security_admin.authenticate_user_lookup($1)',
        [email]
      );
      if (res.rows.length === 0) {
        return null;
      }
      const row = res.rows[0];
      return protectAuthUserRecord({
        userId: row.out_user_id,
        email: row.out_email,
        passwordHash: row.out_password_hash,
        isEmailVerified: Boolean(row.out_is_email_verified),
        memberships: Array.isArray(row.out_memberships) ? row.out_memberships : []
      });
    });
  }

  /**
   * Strips `passwordHash` before passing authenticated user data into higher layers.
   */
  toSafeAuthenticatedUser(record: AuthenticatedUserRecord): SafeAuthenticatedUser {
    return {
      userId: record.userId,
      email: record.email,
      isEmailVerified: record.isEmailVerified,
      memberships: record.memberships
    };
  }

  /**
   * Phase 1 (`syncpricer_auth_service`, autocommit): Consumes a signed STA v2 token
   * via `security_admin.consume_sta_token(p_sta_token, p_request_id)` and returns a
   * redacted single-use claim bound to `authorizationSecret`.
   */
  async consumeStaToken(staToken: string, requestId: string = crypto.randomUUID()): Promise<ConsumedStaClaim> {
    if (typeof staToken !== 'string' || staToken.length === 0) {
      throw new StaSecurityError('STA_MALFORMED_ENVELOPE', 'STA token is required', {
        sqlState: '22023',
        status: 400
      });
    }
    if (typeof requestId !== 'string' || !RE_UUID.test(requestId)) {
      throw new StaSecurityError('STA_INVALID_REQUEST_ID', 'requestId must be a valid UUID', {
        sqlState: '22023',
        status: 400
      });
    }

    return this.runtime.withRoleClient('syncpricer_auth_service', async (client) => {
      const res = await client.query<{
        out_claim_id: string;
        out_tenant_id: string;
        out_scope: string;
        out_authorization_secret: Buffer;
        out_expires_at: Date | string;
      }>(
        'SELECT out_claim_id, out_tenant_id, out_scope, out_authorization_secret, out_expires_at FROM security_admin.consume_sta_token($1, $2::uuid)',
        [staToken, requestId]
      );

      const row = res.rows[0];
      if (!row) {
        throw new StaSecurityError('STA_CONSUME_FAILED', 'STA token consumption returned no claim', {
          sqlState: '28000',
          status: 401
        });
      }

      const secretBuf = Buffer.isBuffer(row.out_authorization_secret)
        ? row.out_authorization_secret
        : Buffer.from(row.out_authorization_secret);

      return protectClaimObject({
        claimId: row.out_claim_id,
        tenantId: row.out_tenant_id,
        scopeCsv: row.out_scope,
        scopes: row.out_scope.split(',') as StaScope[],
        authorizationSecret: secretBuf,
        expiresAt: row.out_expires_at instanceof Date ? row.out_expires_at : new Date(row.out_expires_at)
      });
    });
  }

  /**
   * Mints and consumes a short-lived STA v2 token via `syncpricer_auth_service`, activates
   * the single-use claim in `syncpricer_app_user`, executes `fn`, and wipes `authorizationSecret`.
   */
  async runWithStaContext<T>(
    params: StaIssueParams,
    signingConfig: StaSigningKeyConfig,
    options: { requiredScope?: StaScope; requestId?: string },
    fn: (client: PoolClient, claim: ConsumedStaClaim) => Promise<T>
  ): Promise<T> {
    const token = issueStaToken(params, signingConfig);
    const claim = await this.consumeStaToken(token, options.requestId);
    try {
      return await this.runtime.executeWithStaTransaction(claim, options.requiredScope ?? null, fn);
    } finally {
      claim.authorizationSecret.fill(0);
    }
  }

  /**
   * Executes `runWithStaContext` with bounded retry + jitter for transient PostgreSQL concurrency
   * or connection failures (`40P01`, `40001`, `55P03`, `57P*`, `08*`, `53300`).
   * Every retry attempt mints a brand-new STA v2 token (fresh nonce + requestId), never reusing consumed claims.
   */
  async runWithStaContextRetry<T>(
    params: StaIssueParams,
    signingConfig: StaSigningKeyConfig,
    options: { requiredScope?: StaScope; retry?: PgRetryOptions } = {},
    fn: (client: PoolClient, claim: ConsumedStaClaim) => Promise<T>
  ): Promise<T> {
    return executeWithRetry(
      () =>
        this.runWithStaContext(
          {
            tenantId: params.tenantId,
            subject: params.subject,
            operationClass: params.operationClass,
            scopes: params.scopes,
            ttlSeconds: params.ttlSeconds
          },
          signingConfig,
          {
            requiredScope: options.requiredScope,
            requestId: crypto.randomUUID()
          },
          fn
        ),
      options.retry
    );
  }

  /**
   * Resolves Stage 3 API scopes to operation-specific STA v2 scopes via `resolveStaScopesForApiOperation`
   * and executes `fn` inside a verified STA v2 tenant transaction.
   */
  async runApiOperationWithSta<T>(
    input: {
      readonly operation: string;
      readonly callerApiScopes: readonly unknown[];
      readonly tenantId: string;
      readonly subject: string;
      readonly operationClass?: Exclude<StaOperationClass, 'retention_purge'>;
      readonly scopeContext?: ScopeMappingContext;
      readonly requiredStaScope?: StaScope;
      readonly requestId?: string;
    },
    signingConfig: StaSigningKeyConfig,
    fn: (client: PoolClient, claim: ConsumedStaClaim) => Promise<T>
  ): Promise<T> {
    const staScopes = resolveStaScopesForApiOperation(input.operation, input.callerApiScopes, input.scopeContext);
    return this.runWithStaContext(
      {
        tenantId: input.tenantId,
        subject: input.subject,
        operationClass: input.operationClass ?? 'app_transaction',
        scopes: staScopes
      },
      signingConfig,
      {
        requiredScope: input.requiredStaScope ?? staScopes[0],
        requestId: input.requestId
      },
      fn
    );
  }

  /**
   * Executes `public.purge_tenant_data_atomic` as `syncpricer_retention_worker`.
   * Enforces strict batchLimit in 1..5000 (default 1000) and derives tenant from `claim`.
   */
  async purgeTenantDataAtomic(
    claim: ConsumedStaClaim,
    olderThan: Date,
    batchLimit: number = 1000
  ): Promise<RetentionPurgeResult> {
    if (!claim || typeof claim.claimId !== 'string' || !Buffer.isBuffer(claim.authorizationSecret)) {
      throw new StaSecurityError('RETENTION_INVALID_PARAMS', 'Valid ConsumedStaClaim is required', {
        sqlState: '22023',
        status: 400
      });
    }
    if (!(olderThan instanceof Date) || Number.isNaN(olderThan.getTime())) {
      throw new StaSecurityError('RETENTION_INVALID_PARAMS', 'Valid olderThan Date is required', {
        sqlState: '22023',
        status: 400
      });
    }
    if (!Number.isInteger(batchLimit) || batchLimit < 1 || batchLimit > 5000) {
      throw new StaSecurityError('RETENTION_INVALID_BATCH_LIMIT', 'batchLimit must be an integer between 1 and 5000', {
        sqlState: '22023',
        status: 400
      });
    }

    protectClaimObject(claim);
    try {
      return await this.runtime.executeWithRetentionWorkerTransaction(async (client) => {
        const res = await client.query<{
          purged_tenant_id: string;
          deleted_history: string;
          deleted_scrape_jobs: string;
          deleted_sync_jobs: string;
        }>(
          'SELECT purged_tenant_id, deleted_history, deleted_scrape_jobs, deleted_sync_jobs FROM public.purge_tenant_data_atomic($1::uuid, $2::bytea, $3::timestamptz, $4::integer)',
          [claim.claimId, claim.authorizationSecret, olderThan.toISOString(), batchLimit]
        );
        const row = res.rows[0];
        if (!row) {
          throw new StaSecurityError('RETENTION_PURGE_FAILED', 'Retention purge returned no summary row', { status: 500 });
        }
        return {
          purgedTenantId: row.purged_tenant_id,
          deletedHistory: Number(row.deleted_history),
          deletedScrapeJobs: Number(row.deleted_scrape_jobs),
          deletedSyncJobs: Number(row.deleted_sync_jobs)
        };
      });
    } finally {
      claim.authorizationSecret.fill(0);
    }
  }

  /**
   * Executes `security_admin.prune_abandoned_tenant_contexts()` as `syncpricer_retention_worker`.
   */
  async pruneAbandonedTenantContexts(): Promise<number> {
    return executeWithRetry(() =>
      this.runtime.withRoleClient('syncpricer_retention_worker', async (client) => {
        const res = await client.query<{ pruned: number }>(
          'SELECT security_admin.prune_abandoned_tenant_contexts() AS pruned'
        );
        return Number(res.rows[0]?.pruned ?? 0);
      })
    );
  }

  /**
   * Atomically claims the next pending worker job via `FOR UPDATE SKIP LOCKED` in a short
   * `syncpricer_app_user` transaction, returning minimal lease + fencing token metadata.
   */
  async claimNextJob(params: {
    readonly jobType: WorkerJobType;
    readonly workerId: string;
    readonly leaseSeconds?: number;
    readonly tenantId?: string | null;
  }): Promise<ClaimedJobLease | null> {
    return executeWithRetry(() =>
      this.runtime.runRoleTransaction('syncpricer_app_user', (client) =>
        PostgresWorkerLeaseOperations.claimNextJob(client, params)
      )
    );
  }

  /**
   * Transitions a CLAIMED job to RUNNING inside a short STA `background_job` transaction
   * bound to the claimed job's tenant and validated by `leaseToken`.
   */
  async startJob(
    input: {
      readonly jobType: WorkerJobType;
      readonly jobId: string;
      readonly tenantId: string;
      readonly leaseToken: string;
      readonly subject: string;
    },
    signingConfig: StaSigningKeyConfig
  ): Promise<boolean> {
    return this.runWithStaContextRetry(
      {
        tenantId: input.tenantId,
        subject: input.subject,
        operationClass: 'background_job',
        scopes: ['job:manage', 'job:read']
      },
      signingConfig,
      { requiredScope: 'job:manage' },
      (client) => PostgresWorkerLeaseOperations.startJob(client, input.jobType, input.jobId, input.leaseToken)
    );
  }

  /**
   * Extends a RUNNING/CLAIMED job lease heartbeat inside a fenced STA `background_job` transaction.
   */
  async heartbeatJobLease(
    input: {
      readonly jobType: WorkerJobType;
      readonly jobId: string;
      readonly tenantId: string;
      readonly leaseToken: string;
      readonly subject: string;
      readonly leaseSeconds?: number;
    },
    signingConfig: StaSigningKeyConfig
  ): Promise<HeartbeatLeaseResult> {
    return this.runWithStaContextRetry(
      {
        tenantId: input.tenantId,
        subject: input.subject,
        operationClass: 'background_job',
        scopes: ['job:manage', 'job:read']
      },
      signingConfig,
      { requiredScope: 'job:manage' },
      (client) =>
        PostgresWorkerLeaseOperations.heartbeatJobLease(
          client,
          input.jobType,
          input.jobId,
          input.leaseToken,
          input.leaseSeconds ?? 60
        )
    );
  }

  /**
   * Records a durable per-chunk checkpoint inside a fenced sync job lease.
   */
  async recordSyncJobChunk(
    input: {
      readonly syncJobId: string;
      readonly tenantId: string;
      readonly leaseToken: string;
      readonly subject: string;
      readonly chunkIndex: number;
      readonly idempotencyKey: string;
      readonly itemCount: number;
      readonly syncedCount: number;
      readonly failedCount: number;
      readonly status: 'SUCCEEDED' | 'FAILED';
    },
    signingConfig: StaSigningKeyConfig
  ): Promise<boolean> {
    return this.runWithStaContextRetry(
      {
        tenantId: input.tenantId,
        subject: input.subject,
        operationClass: 'background_job',
        scopes: ['job:manage', 'job:read']
      },
      signingConfig,
      { requiredScope: 'job:manage' },
      (client) =>
        PostgresWorkerLeaseOperations.recordSyncJobChunk(client, {
          syncJobId: input.syncJobId,
          leaseToken: input.leaseToken,
          chunkIndex: input.chunkIndex,
          idempotencyKey: input.idempotencyKey,
          itemCount: input.itemCount,
          syncedCount: input.syncedCount,
          failedCount: input.failedCount,
          status: input.status
        })
    );
  }

  /**
   * Completes a claimed job strictly when `leaseToken` matches and the lease is unexpired.
   */
  async completeJob(
    input: {
      readonly jobType: WorkerJobType;
      readonly jobId: string;
      readonly tenantId: string;
      readonly leaseToken: string;
      readonly subject: string;
      readonly throwOnStale?: boolean;
    },
    signingConfig: StaSigningKeyConfig
  ): Promise<boolean> {
    return this.runWithStaContextRetry(
      {
        tenantId: input.tenantId,
        subject: input.subject,
        operationClass: 'background_job',
        scopes: ['job:manage', 'job:read']
      },
      signingConfig,
      { requiredScope: 'job:manage' },
      (client) =>
        PostgresWorkerLeaseOperations.completeJob(client, input.jobType, input.jobId, input.leaseToken, {
          throwOnStale: input.throwOnStale
        })
    );
  }

  /**
   * Transitions a failed job to `PENDING` (requeued for retry), `FAILED` (non-retryable),
   * or `DEAD_LETTER` (exhausted attempts) strictly fenced by `leaseToken`.
   */
  async failJob(
    input: {
      readonly jobType: WorkerJobType;
      readonly jobId: string;
      readonly tenantId: string;
      readonly leaseToken: string;
      readonly subject: string;
      readonly errorMessage: string;
      readonly retryable?: boolean;
    },
    signingConfig: StaSigningKeyConfig
  ): Promise<FailJobOutcome> {
    return this.runWithStaContextRetry(
      {
        tenantId: input.tenantId,
        subject: input.subject,
        operationClass: 'background_job',
        scopes: ['job:manage', 'job:read']
      },
      signingConfig,
      { requiredScope: 'job:manage' },
      (client) =>
        PostgresWorkerLeaseOperations.failJob(client, {
          jobType: input.jobType,
          jobId: input.jobId,
          leaseToken: input.leaseToken,
          errorMessage: input.errorMessage,
          retryable: input.retryable
        })
    );
  }

  /**
   * Runs `security_admin.reap_expired_worker_leases` safely inside a `syncpricer_retention_worker`
   * transaction using `FOR UPDATE SKIP LOCKED`.
   */
  async reapExpiredLeases(reaperId: string, batchLimit: number = 100): Promise<ReapedLeaseSummary[]> {
    return executeWithRetry(() =>
      this.runtime.executeWithRetentionWorkerTransaction((client) =>
        PostgresWorkerLeaseOperations.reapExpiredLeases(client, reaperId, batchLimit)
      )
    );
  }
}
