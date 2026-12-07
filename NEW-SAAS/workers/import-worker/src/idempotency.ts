import type { PoolClient } from 'pg';
import {
  PostgresWorkerLeaseOperations,
  StaSecurityError,
  StaleLeaseError,
  TenantAccessViolationError,
  mapPgSecurityError,
  type ClaimedJobLease,
  type StaDatabaseService,
  type StaSigningKeyConfig
} from '../../../packages/database/src/index.ts';

/**
 * Idempotency & Execution Lock Contracts.
 * Legacy process-local IdempotencyGuard is retained ONLY for isolated unit tests and
 * explicit memory mode; durable PostgreSQL execution uses fenced leases + checkpoints exclusively.
 */

export interface LockState {
  status: 'processing' | 'completed' | 'failed';
  timestamp: number;
  workerId?: string;
  leaseExpiresAt: number;
}

export interface DurableLeaseExecutionConfig {
  readonly staService: StaDatabaseService;
  readonly signingConfig: StaSigningKeyConfig;
  readonly workerId: string;
  readonly leaseSeconds?: number;
  readonly heartbeatIntervalMs?: number;
}

export interface DurableLeaseContext {
  readonly claim: ClaimedJobLease;
  readonly signal: AbortSignal;
  assertActiveLease: () => void;
}

const DEFAULT_LEASE_SECONDS = 60;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 20_000;

export function computeHeartbeatIntervalMs(leaseSeconds: number, requestedMs?: number): number {
  const leaseMs = Math.max(5_000, leaseSeconds * 1000);
  const ceiling = Math.max(500, Math.floor(leaseMs / 2));
  const preferred = requestedMs ?? Math.min(DEFAULT_HEARTBEAT_INTERVAL_MS, Math.floor(leaseMs / 3));
  return Math.max(250, Math.min(ceiling, preferred));
}

/**
 * Explicitly classifies worker failures as transient/retryable vs permanent.
 * Permanent validation, authorization, tenant isolation, and stale-lease errors NEVER retry.
 */
export function isRetryableWorkerError(err: unknown): boolean {
  if (err instanceof StaleLeaseError || err instanceof TenantAccessViolationError) {
    return false;
  }
  if (err instanceof StaSecurityError) {
    return err.retryable;
  }

  const mappedPg = mapPgSecurityError(err);
  if (mappedPg.code !== 'PG_SECURITY_ERROR') {
    return mappedPg.retryable;
  }

  const anyErr = err as { statusCode?: number; status?: number; code?: string; message?: string } | undefined;
  const httpStatus = anyErr?.statusCode ?? anyErr?.status;
  if (typeof httpStatus === 'number') {
    if (httpStatus === 429 || httpStatus >= 500) return true;
    if (httpStatus >= 400 && httpStatus < 500) return false;
  }

  const code = anyErr?.code;
  if (typeof code === 'string' && ['ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'ENOTFOUND', 'EPIPE', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)) {
    return true;
  }

  const msg = typeof anyErr?.message === 'string' ? anyErr.message.toLowerCase() : '';
  if (msg.includes('rate limit') || msg.includes('timeout') || msg.includes('temporarily unavailable') || msg.includes('503') || msg.includes('429')) {
    return true;
  }
  return false;
}

/**
 * Executes a claimed PostgreSQL job through the fenced Issue L lifecycle:
 * start (`CLAIMED -> RUNNING`) -> background heartbeat renewal during external I/O ->
 * atomic fenced completion (`SUCCEEDED` inside `completeTxFn`) or fenced failure (`REQUEUED`/`DEAD_LETTER`/`FAILED`).
 */
export async function runWithDurableLease<T>(
  config: DurableLeaseExecutionConfig,
  claim: ClaimedJobLease,
  workFn: (ctx: DurableLeaseContext) => Promise<T>,
  completeTxFn?: (client: PoolClient, workResult: T) => Promise<void>
): Promise<T> {
  const leaseSeconds = config.leaseSeconds ?? DEFAULT_LEASE_SECONDS;
  const heartbeatIntervalMs = computeHeartbeatIntervalMs(leaseSeconds, config.heartbeatIntervalMs);

  const started = await config.staService.startJob(
    {
      jobType: claim.jobType,
      jobId: claim.jobId,
      tenantId: claim.tenantId,
      leaseToken: claim.leaseToken,
      subject: config.workerId
    },
    config.signingConfig
  );
  if (!started) {
    throw new StaleLeaseError(claim.jobType, claim.jobId, 'Unable to start claimed job');
  }

  const controller = new AbortController();
  let staleFailure: StaleLeaseError | null = null;
  let activeHeartbeat: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const assertActiveLease = () => {
    if (staleFailure) throw staleFailure;
    if (controller.signal.aborted) {
      throw new StaleLeaseError(claim.jobType, claim.jobId, 'Lease aborted during execution');
    }
  };

  const runHeartbeat = () => {
    if (controller.signal.aborted || activeHeartbeat) return;
    activeHeartbeat = (async () => {
      try {
        const hb = await config.staService.heartbeatJobLease(
          {
            jobType: claim.jobType,
            jobId: claim.jobId,
            tenantId: claim.tenantId,
            leaseToken: claim.leaseToken,
            subject: config.workerId,
            leaseSeconds
          },
          config.signingConfig
        );
        if (!hb.renewed) {
          staleFailure = new StaleLeaseError(claim.jobType, claim.jobId, 'Heartbeat rejected because lease is stale or expired');
          controller.abort(staleFailure);
        }
      } catch (err) {
        if (err instanceof StaleLeaseError) {
          staleFailure = err;
          controller.abort(err);
        }
      } finally {
        activeHeartbeat = null;
      }
    })();
  };

  timer = setInterval(runHeartbeat, heartbeatIntervalMs);
  timer.unref?.();

  try {
    const workResult = await workFn({
      claim,
      signal: controller.signal,
      assertActiveLease
    });

    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (activeHeartbeat) {
      await activeHeartbeat;
    }
    assertActiveLease();

    await config.staService.runWithStaContextRetry(
      {
        tenantId: claim.tenantId,
        subject: config.workerId,
        operationClass: 'background_job',
        scopes: ['audit:write', 'job:manage', 'job:read', 'price:write', 'product:create', 'product:read', 'product:update', 'stock:write', 'store:read', 'store:write']
      },
      config.signingConfig,
      { requiredScope: 'job:manage' },
      async (client) => {
        const ok = await PostgresWorkerLeaseOperations.completeJob(
          client,
          claim.jobType,
          claim.jobId,
          claim.leaseToken,
          { throwOnStale: true }
        );
        if (!ok) {
          throw new StaleLeaseError(claim.jobType, claim.jobId);
        }
        if (completeTxFn) {
          await completeTxFn(client, workResult);
        }
      }
    );

    return workResult;
  } catch (err) {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (activeHeartbeat) {
      await activeHeartbeat;
    }

    if (staleFailure) {
      throw staleFailure;
    }
    if (err instanceof StaleLeaseError) {
      throw err;
    }

    const message = err instanceof Error ? err.message : String(err);
    await config.staService
      .failJob(
        {
          jobType: claim.jobType,
          jobId: claim.jobId,
          tenantId: claim.tenantId,
          leaseToken: claim.leaseToken,
          subject: config.workerId,
          errorMessage: message,
          retryable: isRetryableWorkerError(err)
        },
        config.signingConfig
      )
      .catch(() => {});

    throw err;
  }
}

export class IdempotencyGuard {
  private static processedLocks = new Map<string, LockState>();
  // 60-second lease for active in-flight processing (reclaimed if worker crashes without heartbeat)
  public static LEASE_TIMEOUT_MS = 60 * 1000;
  // 24-hour retention for completed jobs
  public static COMPLETED_TTL_MS = 24 * 60 * 60 * 1000;

  /**
   * Attempts to acquire an in-memory execution lock (non-durable / single-process only).
   */
  static acquireLock(idempotencyKey: string, workerId: string = 'worker-1'): boolean {
    const now = Date.now();
    const existing = this.processedLocks.get(idempotencyKey);

    if (existing) {
      if (existing.status === 'completed') {
        if (now - existing.timestamp < this.COMPLETED_TTL_MS) {
          return false;
        }
        this.processedLocks.delete(idempotencyKey);
      } else if (existing.status === 'processing') {
        if (now > existing.leaseExpiresAt) {
          this.processedLocks.set(idempotencyKey, {
            status: 'processing',
            timestamp: now,
            workerId,
            leaseExpiresAt: now + this.LEASE_TIMEOUT_MS
          });
          return true;
        }
        return false;
      }
    }

    this.processedLocks.set(idempotencyKey, {
      status: 'processing',
      timestamp: now,
      workerId,
      leaseExpiresAt: now + this.LEASE_TIMEOUT_MS
    });
    return true;
  }

  static heartbeat(idempotencyKey: string): boolean {
    const existing = this.processedLocks.get(idempotencyKey);
    if (!existing || existing.status !== 'processing') {
      return false;
    }
    existing.leaseExpiresAt = Date.now() + this.LEASE_TIMEOUT_MS;
    return true;
  }

  static markCompleted(idempotencyKey: string): void {
    this.processedLocks.set(idempotencyKey, {
      status: 'completed',
      timestamp: Date.now(),
      leaseExpiresAt: Date.now() + this.COMPLETED_TTL_MS
    });
  }

  static releaseLock(idempotencyKey: string): void {
    this.processedLocks.delete(idempotencyKey);
  }

  static getLock(idempotencyKey: string): LockState | undefined {
    return this.processedLocks.get(idempotencyKey);
  }

  static clear(): void {
    this.processedLocks.clear();
  }
}
