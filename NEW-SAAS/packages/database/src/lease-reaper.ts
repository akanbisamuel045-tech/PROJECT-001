import crypto from 'node:crypto';
import type { StaDatabaseService } from './sta-client.ts';
import { mapPgSecurityError } from './pg-runtime.ts';
import type { ReapedLeaseSummary, StaSecurityError } from './sta-types.ts';

export interface LeaseReaperOptions {
  readonly reaperId?: string;
  readonly batchLimit?: number;
  readonly intervalMs?: number;
  readonly jitterRatio?: number;
  readonly pruneAbandonedContexts?: boolean;
  readonly onReaped?: (summary: { reapedLeases: ReapedLeaseSummary[]; prunedContexts: number }) => void;
  readonly onError?: (err: StaSecurityError) => void;
}

export interface LeaseReapCycleResult {
  readonly reapedLeases: ReapedLeaseSummary[];
  readonly prunedContexts: number;
}

/**
 * Periodic jittered lease reaper coordinating `security_admin.reap_expired_worker_leases`
 * and `security_admin.prune_abandoned_tenant_contexts` across multiple concurrent processes.
 * Crash recovery never depends on shutdown hooks or in-memory state.
 */
export class LeaseReaperService {
  private readonly staService: StaDatabaseService;
  readonly reaperId: string;
  readonly batchLimit: number;
  readonly intervalMs: number;
  readonly jitterRatio: number;
  readonly pruneAbandonedContexts: boolean;
  private readonly onReaped?: (summary: LeaseReapCycleResult) => void;
  private readonly onError?: (err: StaSecurityError) => void;

  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlightCycle: Promise<LeaseReapCycleResult> | null = null;

  constructor(staService: StaDatabaseService, options: LeaseReaperOptions = {}) {
    this.staService = staService;
    this.reaperId = options.reaperId ?? `reaper-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
    this.batchLimit = Math.max(1, Math.min(1000, options.batchLimit ?? 100));
    this.intervalMs = Math.max(100, options.intervalMs ?? 10_000);
    this.jitterRatio = Math.max(0, Math.min(0.5, options.jitterRatio ?? 0.25));
    this.pruneAbandonedContexts = options.pruneAbandonedContexts ?? true;
    this.onReaped = options.onReaped;
    this.onError = options.onError;
  }

  /**
   * Executes one atomic SKIP LOCKED lease reap pass + optional abandoned xid8 context prune.
   */
  async runOnce(): Promise<LeaseReapCycleResult> {
    const cycle = (async (): Promise<LeaseReapCycleResult> => {
      const reapedLeases = await this.staService.reapExpiredLeases(this.reaperId, this.batchLimit);
      let prunedContexts = 0;
      if (this.pruneAbandonedContexts) {
        prunedContexts = await this.staService.pruneAbandonedTenantContexts();
      }
      const result: LeaseReapCycleResult = { reapedLeases, prunedContexts };
      this.onReaped?.(result);
      return result;
    })();

    this.inFlightCycle = cycle;
    try {
      return await cycle;
    } finally {
      if (this.inFlightCycle === cycle) {
        this.inFlightCycle = null;
      }
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.scheduleNext(0);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlightCycle) {
      await this.inFlightCycle.catch(() => {});
    }
  }

  private nextDelayMs(): number {
    const spread = Math.floor(this.intervalMs * this.jitterRatio);
    const delta = spread > 0 ? Math.floor((Math.random() * 2 - 1) * spread) : 0;
    return Math.max(50, this.intervalMs + delta);
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    this.timer = setTimeout(async () => {
      this.timer = null;
      if (!this.running) return;
      try {
        await this.runOnce();
      } catch (err) {
        this.onError?.(mapPgSecurityError(err));
      } finally {
        if (this.running) {
          this.scheduleNext(this.nextDelayMs());
        }
      }
    }, delayMs);
    this.timer.unref?.();
  }
}
