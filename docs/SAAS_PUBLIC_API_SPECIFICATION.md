# SYNCPRICER PUBLIC REST API SPECIFICATION (V1)

**Specification Version**: 1.0.0  
**Base URL**: `https://api.syncpricer.io/v1`  
**Protocol**: HTTPS strictly (TLS 1.3 enforced)  
**Encoding**: UTF-8 | Content-Type: `application/json` (or `multipart/form-data` for file uploads)  
**Status**: Stage 1 Architecture Specification  

---

## 1. Global API Standards & Conventions

### 1.1 Authentication & Workspace Scoping
SyncPricer provides two distinct authentication mechanisms:
1. **API Keys (Machine-to-Machine / Custom Stores / ERPs)**:
   - Header: `Authorization: Bearer sk_live_9a8b7c6d5e4f...` (or `sk_test_...` for sandbox).
   - Scoped strictly to the issuing workspace (`tenant_id`).
   - Automatically attributed in audit logs as `api_key:<key_id>`.
2. **JWT Bearer Tokens (Web Dashboard Users)**:
   - Header: `Authorization: Bearer eyJhbGciOiJIUzI1Ni...`
   - Issued upon user sign-in; encapsulates user ID, tenant ID, and RBAC role.

### 1.2 Rate Limiting & Quota Headers
Rate limits are enforced on a per-workspace basis using a sliding-window token bucket algorithm. Response headers indicate current limits:
- `X-RateLimit-Limit`: Maximum requests permitted in window (e.g., `1200`).
- `X-RateLimit-Remaining`: Requests remaining in current window.
- `X-RateLimit-Reset`: UTC epoch seconds when quota refreshes.
- If exceeded, returns `HTTP 429 Too Many Requests` with a `Retry-After: <seconds>` header.

### 1.3 Idempotency Guarantees
For state-modifying POST/PUT requests (e.g., bulk price applications or batch imports), clients can supply an `Idempotency-Key: <UUID>` header. If a duplicate request is received within 24 hours, the server returns the cached response without re-executing.

### 1.4 Standardized Error Format (RFC 7807)
All error responses adhere to RFC 7807 problem details:

```json
{
  "type": "https://api.syncpricer.io/errors/high-variance-detected",
  "title": "High Price Variance Detected",
  "status": 400,
  "detail": "14 products have a price delta exceeding the 30% warning threshold. Explicit acknowledgement is required.",
  "instance": "/v1/imports/imp_89a0b1/approve",
  "code": "HIGH_VARIANCE_WARNING",
  "invalid_params": [
    {
      "sku": "INV-GROWATT-5K",
      "row_number": 4,
      "current_price": 450000,
      "proposed_price": 120000,
      "diff_percent": -73.3
    }
  ]
}
```

---

## 2. Core API Endpoints

### 2.1 Product Catalog Endpoints

#### `GET /v1/products`
Lists products with pagination, search, category, and brand filters.

**Query Parameters**:
- `page` (integer, default `1`): Current page number.
- `limit` (integer, default `50`, max `250`): Results per page.
- `search` (string): Fuzzy match across SKU, product name, or description.
- `category` (string): Filter by category slug.
- `stock_status` (string): `in_stock`, `low_stock`, `out_of_stock`.

**Sample Response (`200 OK`)**:
```json
{
  "success": true,
  "data": [
    {
      "id": "prod_4f5a6b7c",
      "sku": "JKM-620N-78HL4",
      "name": "Jinko Solar 620W Tiger Neo Bifacial Panel",
      "slug": "jinko-solar-620w-tiger-neo-bifacial-panel",
      "retail_price": 310000.00,
      "cost_price": 270000.00,
      "currency": "NGN",
      "stock_quantity": 120,
      "stock_status": "in_stock",
      "category": { "id": "cat_1a2b", "name": "Solar Panels", "slug": "solar-panels" },
      "brand": { "id": "brd_9z8y", "name": "Jinko Solar", "slug": "jinko-solar" },
      "updated_at": "2026-11-14T10:30:00Z"
    }
  ],
  "pagination": {
    "total": 1420,
    "page": 1,
    "limit": 50,
    "total_pages": 29
  }
}
```

---

#### `POST /v1/products/bulk-upsert`
High-speed bulk creation or updating of products via JSON payload.

**Request Body**:
```json
{
  "mode": "all", // "all", "create_only", "update_only"
  "products": [
    {
      "sku": "FEL-BAT-15KWH",
      "name": "Felicity Solar 15kWh Wall-Mount LiFePO4 Battery",
      "retail_price": 4150000.00,
      "cost_price": 3700000.00,
      "stock_quantity": 40,
      "stock_status": "in_stock",
      "category_slug": "batteries",
      "brand_slug": "felicity-solar"
    }
  ]
}
```

**Sample Response (`200 OK`)**:
```json
{
  "success": true,
  "summary": {
    "submitted": 1,
    "created": 0,
    "updated": 1,
    "failed": 0
  },
  "results": [
    {
      "sku": "FEL-BAT-15KWH",
      "action": "UPDATED",
      "id": "prod_987cba"
    }
  ]
}
```

---

### 2.2 Bulk Price & Inventory Endpoints

#### `PATCH /v1/prices/bulk-update`
Directly updates retail and/or cost prices for multiple SKUs in a single atomic transaction.

**Request Body**:
```json
{
  "currency": "NGN",
  "update_target": "retail_price", // "retail_price", "cost_price", "both"
  "items": [
    { "sku": "INV-GROWATT-5K", "new_price": 465000.00 },
    { "sku": "JKM-620N-78HL4", "new_price": 315000.00 }
  ]
}
```

**Sample Response (`200 OK`)**:
```json
{
  "success": true,
  "updated_count": 2,
  "results": [
    { "sku": "INV-GROWATT-5K", "previous_price": 450000.00, "new_price": 465000.00, "status": "updated" },
    { "sku": "JKM-620N-78HL4", "previous_price": 310000.00, "new_price": 315000.00, "status": "updated" }
  ]
}
```

---

#### `PATCH /v1/inventory/bulk-update`
Directly adjusts stock quantities and availability status across multiple SKUs.

**Request Body**:
```json
{
  "items": [
    { "sku": "INV-GROWATT-5K", "stock_quantity": 18, "stock_status": "in_stock" },
    { "sku": "JKM-620N-78HL4", "stock_quantity": 0, "stock_status": "out_of_stock" }
  ]
}
```

---

### 2.3 Spreadsheet Import & Review Lifecycle Endpoints

#### `POST /v1/imports/upload`
Uploads an `.xlsx` or `.csv` spreadsheet file for server-side ingestion and analysis.

**Headers**: `Content-Type: multipart/form-data`  
**Form Fields**:
- `file` (binary file): `.xlsx` or `.csv` spreadsheet (up to 25 MB).
- `import_mode` (string, optional): `all` (default), `create_only`, `update_only`.
- `custom_mapping` (JSON string, optional): Custom header-to-attribute mapping.

**Sample Response (`201 Created`)**:
```json
{
  "success": true,
  "import_batch": {
    "id": "imp_98a7b6c5",
    "batch_number": 104,
    "filename": "q4_supplier_pricelist.xlsx",
    "file_format": "xlsx",
    "status": "analysed",
    "summary": {
      "total_rows": 450,
      "valid_rows": 448,
      "new_products_count": 32,
      "update_products_count": 416,
      "error_rows_count": 2,
      "high_variance_count": 3
    },
    "detected_mapping": {
      "sku": "Item Code",
      "name": "Product Description",
      "price_ngn": "New Quoted Rate (NGN)",
      "stock_quantity": "Available Stock"
    },
    "uploaded_at": "2026-11-14T10:45:00Z"
  }
}
```

---

#### `GET /v1/imports/:id/preview`
Retrieves paginated parsed rows, SKU diffs, and validation issues for merchant inspection.

**Query Parameters**:
- `status_filter` (string): `all`, `errors_only`, `high_variance`, `new_products`, `updates`.
- `page` (integer, default `1`) & `limit` (integer, default `50`).

**Sample Response (`200 OK`)**:
```json
{
  "success": true,
  "batch_id": "imp_98a7b6c5",
  "rows": [
    {
      "row_number": 2,
      "sku": "JKM-620N-78HL4",
      "name": "Jinko Solar 620W Tiger Neo Bifacial Panel",
      "action": "UPDATE_EXISTING",
      "is_valid": true,
      "validation_errors": [],
      "current_price": 310000.00,
      "proposed_price": 315000.00,
      "price_diff": 5000.00,
      "price_diff_percent": 1.6,
      "variance_warning": "NONE",
      "approval_status": "unapproved"
    }
  ]
}
```

---

#### `POST /v1/imports/:id/approve`
Approves selected rows or all valid rows in the import batch.

**Request Body**:
```json
{
  "selection_mode": "all_valid", // "all_valid" or "specific_rows"
  "approved_row_numbers": [2, 3, 5, 8], // required if selection_mode is "specific_rows"
  "acknowledge_high_variance": true,    // required if high variance rows are included
  "notes": "Approved Q4 price revision per vendor agreement."
}
```

**Sample Response (`200 OK`)**:
```json
{
  "success": true,
  "batch_id": "imp_98a7b6c5",
  "status": "approved_for_application",
  "approved_row_count": 448,
  "message": "Rows successfully approved. Ready for application."
}
```

---

#### `POST /v1/imports/:id/apply`
Applies approved rows to the live catalog and automatically schedules outbound sync jobs to connected stores.

**Request Body**:
```json
{
  "sync_to_stores": true,
  "target_stores": ["all"], // or array of store UUIDs: ["str_shopify_main", "str_woo_b2b"]
  "notes": "Deploying approved Q4 pricing to live stores."
}
```

**Sample Response (`202 Accepted`)**:
```json
{
  "success": true,
  "batch_id": "imp_98a7b6c5",
  "status": "applying",
  "message": "Import application worker job dispatched. Snapshot created.",
  "snapshot_id": "snp_33445566",
  "sync_jobs": [
    { "job_id": "sync_001", "store": "Shopify US Flagship", "status": "queued" },
    { "job_id": "sync_002", "store": "WooCommerce Nigeria", "status": "queued" }
  ]
}
```

---

#### `POST /v1/imports/:id/rollback`
Reverts all catalog changes executed by an applied import batch using the pre-import snapshot.

**Request Body**:
```json
{
  "reason": "Vendor sent outdated pricelist with incorrect currency.",
  "sync_reversion_to_stores": true
}
```

**Sample Response (`200 OK`)**:
```json
{
  "success": true,
  "batch_id": "imp_98a7b6c5",
  "status": "rolled_back",
  "restored_product_count": 448,
  "message": "Catalog successfully reverted to pre-import state. Compensating store syncs dispatched."
}
```

---

### 2.4 Store Integration Endpoints

#### `GET /v1/stores`
Lists all connected ecommerce stores and their synchronization health.

#### `POST /v1/stores/connect`
Establishes a new store connection (Shopify OAuth or WooCommerce REST API keys).

#### `POST /v1/stores/:id/test-connection`
Validates external store credentials and API availability.

#### `POST /v1/stores/:id/sync`
Triggers an immediate manual catalog push to the specified store.

