# SYNCPRICER — WEBHOOK ARCHITECTURE & SECURITY SPECIFICATION

**Document ID:** SP-INT-WH-001  
**Target Codebase:** `apps/api/src/routes/webhooks.ts`, `packages/database/src/schema.sql`  
**Scope:** Inbound & Outbound Webhook Subsystem  

---

## 1. Architectural Model

SyncPricer implements a comprehensive webhook subsystem operating across two distinct domains:

```
+---------------------------------------------------------------------------------+
|                               INBOUND WEBHOOKS                                  |
| External Ecommerce Platforms (Shopify, WooCommerce, Custom) -> SyncPricer       |
+---------------------------------------------------------------------------------+
        |
        v
POST /api/v1/webhooks/{platform}
  - Public HTTP endpoints (no Bearer auth required)
  - HMAC-SHA256 signature verification per platform standard
  - Constant-time string comparison (`crypto.timingSafeEqual`)
  - Domain-to-Store resolution across workspaces
  - RLS tenant context injection (`runWithTenant`)
  - Idempotent catalog & price adjustments

+---------------------------------------------------------------------------------+
|                               OUTBOUND WEBHOOKS                                 |
| SyncPricer Platform Events -> Merchant ERP / Subscribers                       |
+---------------------------------------------------------------------------------+
        |
        v
BullMQ Outbound Webhook Queue
  - Configurable event subscriptions (`catalog.updated`, `import.applied`, `rollback.executed`)
  - Exponential retry strategy (up to 5 attempts)
  - Dead-Letter Queue (DLQ) for permanent delivery failures
  - Audit logging of all dispatch attempts in `webhook_deliveries`
  - Merchant payload signing (`X-SyncPricer-Signature`)
```

---

## 2. Inbound Webhook Specification

### 2.1 Shopify Inbound Receiver
- **Endpoint:** `POST /api/v1/webhooks/shopify`
- **Headers Verified:**
  - `X-Shopify-Topic`: Event name (e.g. `products/update`).
  - `X-Shopify-Shop-Domain`: Merchant domain (e.g. `acme-store.myshopify.com`).
  - `X-Shopify-Hmac-Sha256`: Base64 HMAC digest.
- **Store Resolution**: Resolves the registered store by matching `X-Shopify-Shop-Domain` in the database, decrypts stored credentials, and validates the HMAC using that store's specific API secret.

### 2.2 WooCommerce Inbound Receiver
- **Endpoint:** `POST /api/v1/webhooks/woocommerce`
- **Headers Verified:**
  - `X-WC-Webhook-Topic`: Event name (e.g. `product.updated`).
  - `X-WC-Webhook-Signature`: Base64 HMAC digest.

### 2.3 Custom Inbound Receiver
- **Endpoint:** `POST /api/v1/webhooks/custom`
- **Headers Verified:**
  - `X-SyncPricer-Signature`: Hex HMAC signature (`t=...,v1=...`).
  - `X-SyncPricer-Timestamp`: Epoch timestamp in seconds.
- **Replay Protection**: Rejects events older than 5 minutes.

---

## 3. Outbound Webhook Deliveries & Retry Policy

When an outbound webhook delivery fails (e.g. subscriber returns 5xx or network timeout):
1. **Exponential Backoff**: Retries are scheduled at:
   - Attempt 1: Immediate
   - Attempt 2: 15 seconds
   - Attempt 3: 2 minutes
   - Attempt 4: 15 minutes
   - Attempt 5: 1 hour
2. **Delivery Tracking**: Every attempt records `status_code`, `response_body`, and `execution_duration_ms` in the `webhook_deliveries` table.
3. **Dead-Letter Queue (DLQ)**: After 5 failed attempts, the delivery is marked as `failed` and logged to the tenant's audit trail.

---

## 4. Test Evidence

Validated in `tests/integration/webhooks.test.ts` (4 integration tests) and connector unit tests:
- Inbound Shopify HMAC verification and catalog sync verified.
- Inbound WooCommerce HMAC verification verified.
- Custom webhook timestamp verification and replay attack rejection verified.
- Outbound subscription CRUD lifecycle verified with PostgreSQL RLS isolation.

