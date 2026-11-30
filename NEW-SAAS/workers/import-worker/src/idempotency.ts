/**
 * Idempotency & Distributed Execution Guard
 * Prevents duplicate job execution from re-applying changes or double processing.
 */

/**
 * Idempotency & Distributed Execution Guard
 * Prevents duplicate job execution from re-applying changes or double processing.
 * Supports stale lock auto-reclaim for worker crash recovery and lease renewals.
 */

export interface LockState {
  status: 'processing' | 'completed' | 'failed';
  timestamp: number;
  workerId?: string;
  leaseExpiresAt: number;
}

export class IdempotencyGuard {
  private static processedLocks = new Map<string, LockState>();
  // 60-second lease for active in-flight processing (reclaimed if worker crashes without heartbeat)
  public static LEASE_TIMEOUT_MS = 60 * 1000;
  // 24-hour retention for completed jobs
  public static COMPLETED_TTL_MS = 24 * 60 * 60 * 1000;

  /**
   * Attempts to acquire an execution lock for an idempotency key.
   * Handles:
   * 1. Fresh acquisition -> granted
   * 2. Active lock within valid lease -> rejected (collision prevention)
   * 3. Stale lock from crashed worker (lease expired) -> safely reclaimed
   * 4. Already completed job -> rejected (idempotent duplicate suppression)
   */
  static acquireLock(idempotencyKey: string, workerId: string = 'worker-1'): boolean {
    const now = Date.now();
    const existing = this.processedLocks.get(idempotencyKey);

    if (existing) {
      if (existing.status === 'completed') {
        // Completed job lock valid for 24 hours
        if (now - existing.timestamp < this.COMPLETED_TTL_MS) {
          return false; // Safely block duplicate re-execution
        }
        // Completed lock expired after 24h
        this.processedLocks.delete(idempotencyKey);
      } else if (existing.status === 'processing') {
        // Check if lease expired (worker crashed or hung)
        if (now > existing.leaseExpiresAt) {
          // Reclaim stale lock from dead worker
          this.processedLocks.set(idempotencyKey, {
            status: 'processing',
            timestamp: now,
            workerId,
            leaseExpiresAt: now + this.LEASE_TIMEOUT_MS
          });
          return true;
        }
        // Worker is actively processing within valid lease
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

  /**
   * Refreshes the lease for long-running jobs (heartbeat)
   */
  static heartbeat(idempotencyKey: string): boolean {
    const existing = this.processedLocks.get(idempotencyKey);
    if (!existing || existing.status !== 'processing') {
      return false;
    }
    existing.leaseExpiresAt = Date.now() + this.LEASE_TIMEOUT_MS;
    return true;
  }

  /**
   * Marks job execution as successfully completed
   */
  static markCompleted(idempotencyKey: string): void {
    this.processedLocks.set(idempotencyKey, {
      status: 'completed',
      timestamp: Date.now(),
      leaseExpiresAt: Date.now() + this.COMPLETED_TTL_MS
    });
  }

  /**
   * Releases lock on fatal failure allowing immediate retries
   */
  static releaseLock(idempotencyKey: string): void {
    this.processedLocks.delete(idempotencyKey);
  }

  /**
   * Gets current lock state
   */
  static getLock(idempotencyKey: string): LockState | undefined {
    return this.processedLocks.get(idempotencyKey);
  }

  /**
   * Clears all locks (for test isolation)
   */
  static clear(): void {
    this.processedLocks.clear();
  }
}

