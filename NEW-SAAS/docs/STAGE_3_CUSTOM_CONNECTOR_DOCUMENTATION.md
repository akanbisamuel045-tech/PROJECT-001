# SYNCPRICER — CUSTOM ECOMMERCE CONNECTOR ARCHITECTURE

**Document ID:** SP-INT-CUSTOM-001  
**Target Codebase:** `packages/connectors/src/custom-api-connector.ts`  
**Purpose:** Custom ERP, In-House Ecommerce, and B2B Custom APIs  

---

## 1. Overview & Use Cases

Not all merchants use standard platforms like Shopify or WooCommerce. Many enterprise retailers operate custom headless stores, bespoke ERPs (e.g. SAP, Microsoft Dynamics, Odoo), or custom database integrations.

The **Custom API Connector** provides a flexible REST adapter that enables SyncPricer to push prices, inventory, and product changes to any custom external API, and receive inbound updates with enterprise security standards.

---

## 2. Configuration Schema

When connecting a custom store via `POST /api/v1/stores`:

```json
{
  "platform": "custom_api",
  "name": "Custom ERP Middleware",
  "url": "https://erp.merchant.com/api/sync",
  "credentials": {
    "authType": "bearer", // "bearer", "api_key_header", or "basic"
    "token": "secret_erp_token_xyz",
    "apiKeyHeaderName": "X-API-KEY",
    "apiKeyValue": "custom_api_key_value",
    "webhookSecret": "whsec_merchant_shared_secret",
    "endpoints": {
      "health": "/health",
      "catalog": "/products",
      "priceUpdate": "/prices/batch",
      "inventoryUpdate": "/inventory/batch"
    }
  }
}
```

---

## 3. Outbound Webhook Signing & Replay Protection

When SyncPricer dispatches outbound webhooks to a merchant's custom endpoint (e.g. `catalog.updated`, `import.applied`):

1. **Timestamp Header (`X-SyncPricer-Timestamp`)**: Current Unix timestamp in seconds.
2. **Signature Header (`X-SyncPricer-Signature`)**:
   Computed as:
   $$\text{Signature} = \text{HMAC-SHA256}_{K_{secret}}(\text{timestamp} \mathbin{\Vert} \text{"."} \mathbin{\Vert} \text{rawBody})$$
   Header format:
   ```http
   X-SyncPricer-Signature: t=1731585000,v1=9a7c3e1b8...
   X-SyncPricer-Timestamp: 1731585000
   ```

### 3.1 Replay Attack Defense
Incoming webhooks from custom systems are evaluated against a **5-minute (300 seconds) tolerance window**:
- If $|T_{now} - T_{webhook}| > 300\text{ seconds}$, the request is immediately rejected with `HTTP 401 Unauthorized`.
- Prevents captured webhook payloads from being maliciously replayed against SyncPricer.

---

## 4. Test Evidence

Validated in `tests/unit/custom-connector.test.ts` (5 tests) and `tests/integration/webhooks.test.ts`:
- Health check verification using custom headers.
- Batch price formatting and dispatching.
- Outbound webhook signing and timestamp generation.
- Inbound webhook verification within 5-minute tolerance.
- Replay attack rejection when timestamp is expired (>5 minutes).

