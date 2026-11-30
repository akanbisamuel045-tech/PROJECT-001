# SYNCPRICER — WOOCOMMERCE CONNECTOR ARCHITECTURE & INTEGRATION SPECIFICATION

**Document ID:** SP-INT-WC-001  
**Target Codebase:** `packages/connectors/src/woocommerce-connector.ts`  
**Protocol:** WooCommerce REST API v3  

---

## 1. Overview & Capabilities

The WooCommerce connector provides seamless bidirectional synchronization between SyncPricer and self-hosted WooCommerce installations (version 3.5+ through 8.5+). It implements high-performance bulk catalog synchronization, batch price and inventory mutations, automated rate-limit backoff, and cryptographic webhook verification.

### Core Capabilities:
1. **Connection Health & Diagnostics**: Verifies WordPress and WooCommerce versions, currency configuration, and network latency via `/wp-json/wc/v3/system_status`.
2. **Chunked Batch Price Updates**: Pushes price changes in batches of 100 products via `/wp-json/wc/v3/products/batch`.
3. **Chunked Batch Inventory Updates**: Updates stock quantities and stock status (`instock`/`outofstock`) via `/wp-json/wc/v3/products/batch`.
4. **Resilient Rate-Limit Backoff**: Automatically handles HTTP 429 and 503 responses, respecting `Retry-After` headers with exponential backoff.
5. **HMAC-SHA256 Webhook Verification**: Verifies incoming webhooks (`X-WC-Webhook-Signature`) using constant-time comparison.

---

## 2. Authentication & Authorization

WooCommerce uses standard HTTP Basic Authentication with merchant `consumerKey` (`ck_...`) and `consumerSecret` (`cs_...`):

```http
Authorization: Basic base64(consumerKey:consumerSecret)
```

In SyncPricer, these credentials are never stored in plaintext. They are symmetrically encrypted using AES-256-GCM before storage in PostgreSQL (`stores.encrypted_credentials`).

---

## 3. High-Throughput Batch Mutations

WooCommerce provides a dedicated batch endpoint (`/wp-json/wc/v3/products/batch`) capable of executing up to 100 creates, updates, or deletes in a single HTTP POST request.

### 3.1 Price Update Payload
```json
POST /wp-json/wc/v3/products/batch
{
  "update": [
    {
      "id": 101,
      "regular_price": "1299.99",
      "sale_price": "1199.99"
    },
    {
      "id": 102,
      "regular_price": "499.00"
    }
  ]
}
```

### 3.2 Inventory Update Payload
```json
POST /wp-json/wc/v3/products/batch
{
  "update": [
    {
      "id": 101,
      "manage_stock": true,
      "stock_quantity": 25,
      "stock_status": "instock"
    },
    {
      "id": 102,
      "manage_stock": true,
      "stock_quantity": 0,
      "stock_status": "outofstock"
    }
  ]
}
```

---

## 4. Rate Limiting & Retry Strategy

Many managed WordPress hosts (e.g. WP Engine, Cloudways, Kinsta) enforce strict WAF or API rate limits. The connector implements an automated backoff algorithm:

1. When an HTTP 429 ("Too Many Requests") or HTTP 503 ("Service Unavailable") is encountered:
2. The connector inspects the `Retry-After` header. If present, it waits the specified duration (in seconds).
3. If no header is present, it uses exponential backoff: $T_{wait} = \text{initialDelay} \times 2^{\text{retryCount}} + \text{jitter}$.
4. Up to 3 automatic retries are executed before marking individual items as failed.

---

## 5. Webhook Verification

WooCommerce delivers webhooks with an HMAC-SHA256 signature in the `X-WC-Webhook-Signature` header:

```typescript
const computedHmac = crypto
  .createHmac('sha256', webhookSecret)
  .update(rawBody)
  .digest('base64');

// Constant-time comparison to prevent timing attacks
const bufA = Buffer.from(signature, 'utf8');
const bufB = Buffer.from(computedHmac, 'utf8');
if (bufA.length !== bufB.length) return false;
return crypto.timingSafeEqual(bufA, bufB);
```

---

## 6. Test Evidence

The WooCommerce connector is validated in `tests/unit/woocommerce-connector.test.ts` (6 tests) and `tests/integration/api-routes.test.ts`:
- Connection diagnostics verified against mock system status.
- Batch pricing and inventory verified with payload assertion.
- HTTP 429 rate limit backoff verified with simulated retry-after responses.
- Inbound webhook verified with valid signature and rejected with forged signature.

