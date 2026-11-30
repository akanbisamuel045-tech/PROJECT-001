# SYNCPRICER — PUBLIC SAAS API DOCUMENTATION (v1)

**Version:** 1.0.0  
**Base URL:** `https://api.syncpricer.io/api/v1`  
**Authentication:** Bearer API Key (`Authorization: Bearer sk_live_...`)  
**Error Standard:** RFC 7807 Problem Details for HTTP APIs (`Content-Type: application/problem+json`)  

---

## 1. Authentication & Rate Limiting

### 1.1 Authorization Header
All protected endpoints require a valid API key passed in the standard HTTP `Authorization` header:

```http
Authorization: Bearer sk_live_9f83a4c8e7...
```

Requests missing the header or presenting an invalid/revoked key will receive an `HTTP 401 Unauthorized` response.

### 1.2 Rate Limit Headers
Every API response includes standard sliding-window rate limit headers:

| Header | Description |
|---|---|
| `X-RateLimit-Limit` | Maximum requests permitted per 60-second window (default: 120 req/min). |
| `X-RateLimit-Remaining` | Remaining requests permitted in the current sliding window. |
| `X-RateLimit-Reset` | Seconds until the current rate limit window completely resets. |
| `Retry-After` | (Present only on HTTP 429) Number of seconds to wait before retrying. |

When the limit is exceeded, the server returns an `HTTP 429 Too Many Requests` problem document:

```json
{
  "type": "https://api.syncpricer.io/errors/rate-limit-exceeded",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "Workspace rate limit exceeded (120 requests/min). Try again in 42 seconds.",
  "instance": "/api/v1/products",
  "code": "RATE_LIMIT_EXCEEDED"
}
```

---

## 2. API Endpoints Reference

### 2.1 Health Check

#### `GET /api/v1/health`
Public liveness and readiness probe for load balancers and uptime monitoring.

- **Auth Required:** No
- **Response `200 OK`:**
```json
{
  "status": "ok",
  "timestamp": "2026-11-14T12:00:00.000Z",
  "version": "v1",
  "service": "SyncPricer Public API"
}
```

---

### 2.2 Products (`/api/v1/products`)

#### `GET /api/v1/products`
Retrieves a paginated list of catalog products for the authenticated workspace.

- **Required Scope:** `read:products`
- **Query Parameters:**
  - `page` (optional, integer): Page number (default: 1).
  - `limit` (optional, integer): Items per page (default: 50, max: 250).
  - `search` (optional, string): Search term matched against SKU, name, or brand.
  - `category` (optional, string): Filter by category.
  - `stock_status` (optional, string): `in_stock`, `low_stock`, `out_of_stock`.

- **Response `200 OK`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "prod_8f91c3",
      "sku": "LAPTOP-PRO-16",
      "name": "Acme Pro Laptop 16-inch",
      "slug": "acme-pro-laptop-16-inch-laptop-pro-16",
      "retail_price": 1899.99,
      "cost_price": 1300.00,
      "compare_at_price": 1999.99,
      "currency": "USD",
      "stock_quantity": 45,
      "stock_status": "in_stock",
      "brand_name": "Acme",
      "category_name": "Computers",
      "is_active": true,
      "created_at": "2026-11-14T10:00:00.000Z",
      "updated_at": "2026-11-14T10:15:00.000Z"
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "limit": 50,
    "total_pages": 1
  }
}
```

#### `GET /api/v1/products/:sku`
Retrieves a single product by its unique merchant SKU.

- **Required Scope:** `read:products`
- **Response `200 OK`:** Product object as shown above.
- **Response `404 Not Found`:** If SKU does not exist in the tenant's workspace.

#### `POST /api/v1/products`
Creates a new product in the catalog.

- **Required Scope:** `write:products`
- **Request Body:**
```json
{
  "sku": "PHONE-CASE-ROSE",
  "name": "Rose Gold Premium Phone Case",
  "retail_price": 39.99,
  "cost_price": 12.50,
  "compare_at_price": 49.99,
  "currency": "USD",
  "stock_quantity": 150,
  "stock_status": "in_stock",
  "brand_name": "CaseWorks",
  "category_name": "Accessories"
}
```
- **Response `201 Created`:** Created product record.

#### `PATCH /api/v1/products/:sku`
Updates specific fields (retail price, cost price, stock) of an existing product.

- **Required Scope:** `write:products`
- **Request Body:**
```json
{
  "retail_price": 44.99,
  "stock_quantity": 140
}
```
- **Response `200 OK`:** Updated product record.

#### `POST /api/v1/products/bulk-update`
Updates multiple product prices and stock quantities in a single transactional batch.

- **Required Scope:** `write:products`
- **Request Body:**
```json
{
  "items": [
    { "sku": "PHONE-CASE-ROSE", "retail_price": 49.99, "stock_quantity": 135 },
    { "sku": "LAPTOP-PRO-16", "retail_price": 1799.99 }
  ]
}
```
- **Response `200 OK`:**
```json
{
  "success": true,
  "totalProcessed": 2,
  "updatedCount": 2,
  "failedCount": 0,
  "results": [
    { "sku": "PHONE-CASE-ROSE", "success": true, "updatedPrice": 49.99 },
    { "sku": "LAPTOP-PRO-16", "success": true, "updatedPrice": 1799.99 }
  ]
}
```

---

### 2.3 Spreadsheet Imports & Rollback (`/api/v1/imports`)

#### `POST /api/v1/imports/upload`
Uploads and parses a spreadsheet (Excel `.xlsx` or `.csv`). Supports binary body or JSON base64.

- **Required Scope:** `write:imports`
- **Request Body (JSON):**
```json
{
  "filename": "price_update_nov.xlsx",
  "file_base64": "UEsDBBQAAAAIA...",
  "import_mode": "all"
}
```
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "batchId": "imp_91a0c4f",
    "filename": "price_update_nov.xlsx",
    "status": "analysed",
    "summary": {
      "total_rows": 250,
      "valid_rows": 248,
      "new_products_count": 12,
      "update_products_count": 236,
      "error_rows_count": 2,
      "high_variance_count": 3
    }
  }
}
```

#### `GET /api/v1/imports/:batchId/preview`
Retrieves staged preview rows with field-level diffs, price variance warnings, and validation errors.

- **Required Scope:** `read:imports`
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "row_001",
      "row_number": 2,
      "normalized_sku": "LAPTOP-PRO-16",
      "raw_name": "Acme Pro Laptop 16-inch",
      "action": "UPDATE_EXISTING",
      "is_valid": true,
      "old_retail_price": 1800.00,
      "new_retail_price": 1899.99,
      "price_diff_amount": 99.99,
      "price_diff_percent": 5.55,
      "variance_warning": "NONE",
      "approval_status": "pending"
    }
  ]
}
```

#### `POST /api/v1/imports/:batchId/approve`
Approves all valid rows in an analyzed import batch for live catalog application.

- **Required Scope:** `write:imports`
- **Response `200 OK`:**
```json
{
  "success": true,
  "batchId": "imp_91a0c4f",
  "status": "approved_for_application",
  "approvedCount": 248
}
```

#### `POST /api/v1/imports/:batchId/apply`
Applies approved rows into the live product catalog and automatically captures a pre-import baseline snapshot.

- **Required Scope:** `write:imports`
- **Response `200 OK`:**
```json
{
  "success": true,
  "batchId": "imp_91a0c4f",
  "createdCount": 12,
  "updatedCount": 236,
  "failedCount": 0,
  "snapshotId": "snp_e71b2a"
}
```

#### `POST /api/v1/imports/:batchId/rollback`
Executes an atomic 1-Click Rollback, restoring all modified products to their exact pre-import state. Detects and protects against overwriting independent merchant modifications.

- **Required Scope:** `write:imports`
- **Request Body:**
```json
{
  "forceConflictOverride": false
}
```
- **Response `200 OK`:**
```json
{
  "success": true,
  "status": "rolled_back",
  "restoredCount": 236,
  "skippedConflictCount": 0
}
```

---

### 2.4 Stores & Integrations (`/api/v1/stores`)

#### `GET /api/v1/stores`
Lists all connected ecommerce stores for the authenticated workspace. Sensitive credentials are automatically redacted.

- **Required Scope:** `read:stores`
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "str_401ab9",
      "platform": "woocommerce",
      "name": "EU Regional Store",
      "url": "https://wc.acmeretail.com",
      "status": "connected",
      "is_sync_enabled": true,
      "credentials": {
        "consumerKey": "ck_1...cdef",
        "consumerSecret": "cs_0...dcba"
      },
      "created_at": "2026-11-14T09:00:00.000Z"
    }
  ]
}
```

#### `POST /api/v1/stores`
Connects an external ecommerce store (`shopify`, `woocommerce`, or `custom_api`). Credentials are encrypted at rest using AES-256-GCM.

- **Required Scope:** `write:stores`
- **Request Body (WooCommerce):**
```json
{
  "platform": "woocommerce",
  "name": "EU Regional Store",
  "url": "https://wc.acmeretail.com",
  "credentials": {
    "consumerKey": "ck_1234567890abcdef",
    "consumerSecret": "cs_0987654321fedcba"
  }
}
```

#### `POST /api/v1/stores/:storeId/test`
Validates connectivity, credentials, and API version of a connected store.

- **Required Scope:** `read:stores`
- **Response `200 OK`:**
```json
{
  "success": true,
  "healthy": true,
  "health": {
    "connected": true,
    "platform": "woocommerce",
    "storeName": "EU Regional Store",
    "storeUrl": "https://wc.acmeretail.com",
    "latencyMs": 142,
    "apiVersion": "v3",
    "details": { "wcVersion": "8.5.0", "wpVersion": "6.4.3" }
  }
}
```

#### `POST /api/v1/stores/:storeId/sync`
Triggers an immediate outbound synchronization dispatch pushing current catalog prices and inventory to the connected store in batches of 100.

- **Required Scope:** `write:stores`
- **Response `200 OK`:**
```json
{
  "success": true,
  "jobId": "api_sync_1731585000",
  "processedCount": 150,
  "failedCount": 0
}
```

---

### 2.5 API Key Authentication (`/api/v1/auth/api-keys`)

#### `POST /api/v1/auth/api-keys`
Generates a new scoped API key. Returns the plaintext secret key **once**.

- **Required Scope:** `admin:api_keys` or `write:stores`
- **Request Body:**
```json
{
  "name": "ERP Nightly Sync",
  "scopes": ["read:products", "write:products", "read:imports", "write:imports"]
}
```
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "id": "key_b402",
    "name": "ERP Nightly Sync",
    "key": "sk_live_a89104b3c72e90f1...",
    "prefix": "sk_live_a89104b3",
    "scopes": ["read:products", "write:products", "read:imports", "write:imports"],
    "created_at": "2026-11-14T11:00:00.000Z",
    "warning": "This is the only time your API secret key will be displayed. Store it securely."
  }
}
```

#### `POST /api/v1/auth/api-keys/:id/rotate`
Rotates an existing API key: atomically revokes the current key and issues a replacement.

- **Required Scope:** `admin:api_keys` or `write:stores`
- **Response `200 OK`:** Returns new key details and `new_secret_key`.

#### `DELETE /api/v1/auth/api-keys/:id`
Immediately revokes an API key.

- **Required Scope:** `admin:api_keys` or `write:stores`
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "API key \"ERP Nightly Sync\" has been revoked and is immediately inactive."
}
```

---

### 2.6 Webhooks (`/api/v1/webhooks`)

#### `POST /api/v1/webhooks/shopify`
Inbound public receiver for Shopify product and inventory webhook events. Authenticated via `X-Shopify-Hmac-Sha256`.

#### `POST /api/v1/webhooks/woocommerce`
Inbound public receiver for WooCommerce webhook events. Authenticated via `X-WC-Webhook-Signature`.

#### `POST /api/v1/webhooks/custom`
Inbound receiver for custom ecommerce webhooks. Authenticated via `X-SyncPricer-Signature` and timestamp replay defense.

#### `POST /api/v1/webhooks/subscriptions`
Registers an outbound webhook endpoint to receive notifications when catalog updates occur.

- **Required Scope:** `write:webhooks`
- **Request Body:**
```json
{
  "url": "https://erp.acmeretail.com/webhooks/syncpricer",
  "events": ["catalog.updated", "import.applied"],
  "secret_key": "whsec_custom_secret"
}
```

---

### 2.7 Audit Logs (`/api/v1/audit-logs`)

#### `GET /api/v1/audit-logs`
Retrieves immutable audit trail entries for the authenticated tenant.

- **Required Scope:** `read:audit_logs`
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "log_1123",
      "action": "STORE_SYNC_COMPLETED",
      "entity_type": "store",
      "entity_id": "str_401ab9",
      "details": "Dispatched 150 product updates to woocommerce store (str_401ab9). Synced: 150, Failed: 0.",
      "created_at": "2026-11-14T11:30:00.000Z"
    }
  ]
}
```

