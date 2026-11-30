/**
 * SyncPricer UCWIF Per-Store Timeout Budget Manager
 * Enforces bounded, safe connection deadlines across DNS, TCP, TLS, and response phases.
 */

export interface TimeoutBudgetConfig {
  /** Overall request deadline in ms (1,000 - 60,000) */
  totalMs?: number;
  /** TCP connection & TLS handshake timeout in ms (500 - 15,000) */
  connectMs?: number;
  /** Response headers/body timeout in ms (1,000 - 30,000) */
  responseMs?: number;
  /** DNS resolution timeout in ms (500 - 5,000) */
  dnsMs?: number;
}

export class TimeoutBudget {
  public static readonly DEFAULT_TOTAL_MS = 15000;
  public static readonly MIN_TOTAL_MS = 1000;
  public static readonly MAX_TOTAL_MS = 60000;

  public static readonly DEFAULT_CONNECT_MS = 5000;
  public static readonly MIN_CONNECT_MS = 500;
  public static readonly MAX_CONNECT_MS = 15000;

  public static readonly DEFAULT_RESPONSE_MS = 10000;
  public static readonly MIN_RESPONSE_MS = 100;
  public static readonly MAX_RESPONSE_MS = 30000;

  public static readonly DEFAULT_DNS_MS = 3000;
  public static readonly MIN_DNS_MS = 500;
  public static readonly MAX_DNS_MS = 5000;

  public readonly totalMs: number;
  public readonly connectMs: number;
  public readonly responseMs: number;
  public readonly dnsMs: number;

  constructor(config: TimeoutBudgetConfig = {}) {
    this.totalMs = TimeoutBudget.clamp(
      config.totalMs ?? TimeoutBudget.DEFAULT_TOTAL_MS,
      TimeoutBudget.MIN_TOTAL_MS,
      TimeoutBudget.MAX_TOTAL_MS
    );

    this.connectMs = TimeoutBudget.clamp(
      config.connectMs ?? TimeoutBudget.DEFAULT_CONNECT_MS,
      TimeoutBudget.MIN_CONNECT_MS,
      TimeoutBudget.MAX_CONNECT_MS
    );

    this.responseMs = TimeoutBudget.clamp(
      config.responseMs ?? TimeoutBudget.DEFAULT_RESPONSE_MS,
      TimeoutBudget.MIN_RESPONSE_MS,
      TimeoutBudget.MAX_RESPONSE_MS
    );

    this.dnsMs = TimeoutBudget.clamp(
      config.dnsMs ?? TimeoutBudget.DEFAULT_DNS_MS,
      TimeoutBudget.MIN_DNS_MS,
      TimeoutBudget.MAX_DNS_MS
    );
  }

  private static clamp(value: number, min: number, max: number): number {
    if (typeof value !== 'number' || isNaN(value)) return min;
    return Math.max(min, Math.min(max, Math.round(value)));
  }

  /**
   * Creates an AbortController bound to this timeout budget.
   * Cancels automatically when overall deadline fires or when manually aborted.
   */
  createDeadlineSignal(parentSignal?: AbortSignal): {
    controller: AbortController;
    timer: NodeJS.Timeout;
    cleanup: () => void;
  } {
    const controller = new AbortController();

    const timer = setTimeout(() => {
      controller.abort(new Error(`SyncPricer Timeout: Overall request deadline of ${this.totalMs}ms exceeded`));
    }, this.totalMs);

    // Prevent timer from keeping Node process alive
    if (typeof timer.unref === 'function') timer.unref();

    if (parentSignal) {
      if (parentSignal.aborted) {
        clearTimeout(timer);
        controller.abort(parentSignal.reason);
      } else {
        parentSignal.addEventListener('abort', () => {
          clearTimeout(timer);
          controller.abort(parentSignal.reason);
        }, { once: true });
      }
    }

    const cleanup = () => {
      clearTimeout(timer);
    };

    return { controller, timer, cleanup };
  }

  /**
   * Creates an AbortController bound to the per-hop response phase timeout (responseMs).
   * Enforces independent deadline on response headers and streaming body reception.
   */
  createResponseSignal(parentSignal?: AbortSignal): {
    controller: AbortController;
    timer: NodeJS.Timeout;
    cleanup: () => void;
  } {
    const controller = new AbortController();

    const timer = setTimeout(() => {
      controller.abort(new Error(`SyncPricer Timeout: Response phase timed out after ${this.responseMs}ms`));
    }, this.responseMs);

    if (typeof timer.unref === 'function') timer.unref();

    if (parentSignal) {
      if (parentSignal.aborted) {
        clearTimeout(timer);
        controller.abort(parentSignal.reason);
      } else {
        parentSignal.addEventListener('abort', () => {
          clearTimeout(timer);
          controller.abort(parentSignal.reason);
        }, { once: true });
      }
    }

    const cleanup = () => {
      clearTimeout(timer);
    };

    return { controller, timer, cleanup };
  }
}
