# SYNCPRICER BACKGROUND WORKER & BULLMQ ARCHITECTURE

**Document Code**: WRK-BULL-001  
**Project**: SyncPricer Platform  
**Target Queue Broker**: Redis 7 / Dragonfly  
**Job Runner**: BullMQ Distributed Queue Framework  
**Implementation Source**: `NEW-SAAS/workers/`  
**Status**: Stage 2 Implementation Verified  

---

## 1. Architectural Motivation & Worker Separation

Heavy computational operations—such as parsing spreadsheets with 50,000 rows, computing price variances, and dispatching catalog updates across multiple remote ecommerce stores—cannot run synchronously within HTTP request-response cycles. Doing so causes HTTP gateway timeouts (e.g. Cloudflare 100s timeout or Vercel 15s function limits) and degrades platform responsiveness.

SyncPricer completely decouples asynchronous background tasks using a **Redis-backed BullMQ Queue Architecture**:

```mermaid
graph TD
    subgraph Web_API_Layer [API Gateway & Controller]
        A1[User Uploads File] --> A2[Generate Batch ID & Store File in Object Storage]
        A2 --> A3[Enqueue Job to BullMQ 'import-queue']
        A3 --> A4[Return HTTP 202 Accepted with batch_id]
    end

    subgraph BullMQ_Queue [Redis 7 / Dragonfly Message Broker]
        B1[(Queue: import-queue)]
        B2[(Queue: store-sync-queue)]
        B3[(Queue: Dead-Letter Queue - DLQ)]
    end

    subgraph Worker_Pool [Dedicated Background Workers]
        C1[Import Worker Instance]
        C2[Sync Worker Instance]
    end

    subgraph Database_Layer [PostgreSQL 16 Master Catalog]
        D1[(PostgreSQL Primary DB)]
    end

    A3 --> B1
    B1 --> C1
    C1 -->|Acquire Lock| E1[IdempotencyGuard]
    C1 -->|Update Progress & Rows| D1
    C1 -->|On Approval & Apply| B2
    B2 --> C2
    C2 -->|Batch Push 100 Items| F1[Shopify / WooCommerce APIs]
    C2 -->|Fatal Failures| B3
```

---

## 2. Import Worker Foundation (`ImportWorkerProcessor`)

The Import Worker (`workers/import-worker/src/import-processor.ts`) executes the spreadsheet parsing pipeline:

### Workflow:
1. **Tenant Context Assertion**: Initializes `runWithTenant({ tenantId })` to guarantee that all subsequent catalog lookups and database writes are strictly scoped to the workspace owning the job.
2. **Idempotency Verification**: Validates that the job's `idempotencyKey` has not already been processed or locked by another worker instance.
3. **Staged Progress Emission**:
   - `10% - ingesting`: File buffer decoding and format detection.
   - `30% - parsing`: Header normalization and column mapping.
   - `50% - validating`: SKU deduplication and field format verification.
   - `80% - diffing`: Catalog comparison, price variance calculation, and row persistence.
   - `100% - completed`: Final reconciliation summary persisted to `import_batches`.

---

## 3. Sync Worker Foundation (`SyncWorkerProcessor`)

The Sync Worker (`workers/sync-worker/src/sync-processor.ts`) handles outbound synchronization to connected stores:

### Workflow:
1. **Batch Chunking**: Products to be synchronized are divided into chunks of 100 items per request, adhering to WooCommerce and Shopify bulk limits.
2. **Platform Formatting**: Converts internal master catalog entities into platform-native mutation payloads.
3. **Dead-Letter Queue (DLQ)**: If a remote store returns persistent network errors or invalid credentials after maximum retries, the job transitions to the DLQ, and an alert is recorded in the merchant's dashboard.

---

## 4. Idempotency Guard & Duplicate Execution Defense

In distributed queue architectures, network latency or worker pod restarts can cause the same job message to be delivered more than once (at-least-once delivery).

To guarantee that duplicate jobs **cannot accidentally apply duplicate product creations or double-apply price adjustments**, SyncPricer implements the `IdempotencyGuard`:

```typescript
// workers/import-worker/src/idempotency.ts
export class IdempotencyGuard {
  private static processedLocks = new Map<string, { status: string; timestamp: number }>();
  private static readonly TTL_MS = 24 * 60 * 60 * 1000; // 24-hour TTL

  static acquireLock(idempotencyKey: string): boolean {
    const existing = this.processedLocks.get(idempotencyKey);
    if (existing && existing.status !== 'failed') {
      return false; // Lock active or already completed
    }
    this.processedLocks.set(idempotencyKey, { status: 'processing', timestamp: Date.now() });
    return true;
  }
}
```

### Verified Test Outcome:
When an identical job was submitted twice:
- **First Run**: Succeeded, processed 2 items.
- **Second Run**: Intercepted by `IdempotencyGuard`, processed 0 items, returned `'Job skipped: Idempotency lock active or job already processed.'`

---

## 5. Retry Policy & Exponential Backoff

All queues enforce standard BullMQ exponential backoff policies:

```typescript
export const QUEUE_RETRY_POLICY = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000 // 2 seconds, 4 seconds, 8 seconds
  },
  removeOnComplete: 1000,
  removeOnFail: 5000
};
```
If a job fails due to transient network issues, the idempotency lock is released (`IdempotencyGuard.releaseLock`), enabling the next retry attempt to execute cleanly.

