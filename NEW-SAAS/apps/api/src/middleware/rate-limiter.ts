export interface RateLimitStatus {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

interface WindowBucket {
  count: number;
  windowStart: number;
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, WindowBucket>();
  public windowMs: number;
  public maxRequests: number;

  constructor(options: { windowMs?: number; maxRequests?: number } = {}) {
    this.windowMs = options.windowMs || 60 * 1000; // 1 minute default
    this.maxRequests = options.maxRequests || 120; // 120 req/min default
  }

  /**
   * Evaluates if a request from key is permitted under rate limit policy
   */
  check(key: string, limitOverride?: number): RateLimitStatus {
    const now = Date.now();
    const effectiveLimit = limitOverride || this.maxRequests;
    let bucket = this.buckets.get(key);

    if (!bucket || now - bucket.windowStart >= this.windowMs) {
      // New window
      bucket = { count: 1, windowStart: now };
      this.buckets.set(key, bucket);
      const resetSeconds = Math.ceil((bucket.windowStart + this.windowMs - now) / 1000);
      return {
        allowed: true,
        limit: effectiveLimit,
        remaining: effectiveLimit - 1,
        resetSeconds
      };
    }

    bucket.count++;
    const remaining = Math.max(0, effectiveLimit - bucket.count);
    const resetSeconds = Math.ceil((bucket.windowStart + this.windowMs - now) / 1000);

    return {
      allowed: bucket.count <= effectiveLimit,
      limit: effectiveLimit,
      remaining,
      resetSeconds
    };
  }

  clear(): void {
    this.buckets.clear();
  }
}

