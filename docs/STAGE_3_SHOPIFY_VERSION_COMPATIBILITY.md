# SYNCPRICER — SHOPIFY API VERSION COMPATIBILITY SPECIFICATION

**Document ID:** SP-COMPAT-SHOPIFY-001  
**Target Platform:** Shopify Admin GraphQL API  
**Target Version:** `2026-10` (Active Stable Release)  
**Deprecated Version:** `2024-10` (Retired October 2025)  
**Target Codebase:** `packages/connectors/src/shopify-connector.ts`  

---

## 1. Shopify API Versioning Model & Deprecation Analysis

### 1.1 The Shopify Quarterly Release Lifecycle
Shopify releases an API version every three months at 5:00 PM UTC on the first of the month:
- January (`YYYY-01`)
- April (`YYYY-04`)
- July (`YYYY-07`)
- October (`YYYY-10`)

Every stable API version is supported for exactly **one year (12 months / 4 release cycles)**. Once a version reaches one year of age, it is retired and removed from service.

```
Version       Release Date      End of Life (EOL)    Status in Q4 2026
----------------------------------------------------------------------
2024-10       October 2024      October 2025         RETIRED / UNSUPPORTED
2025-01       January 2025      January 2026         RETIRED / UNSUPPORTED
2025-04       April 2025        April 2026           RETIRED / UNSUPPORTED
2025-07       July 2025         July 2026            RETIRED / UNSUPPORTED
2025-10       October 2025      October 2026         RETIRED / UNSUPPORTED
2026-01       January 2026      January 2027         SUPPORTED
2026-04       April 2026        April 2027           SUPPORTED
2026-07       July 2026         July 2027            SUPPORTED
2026-10       October 2026      October 2027         CURRENT STABLE (TARGET)
```

### 1.2 The Silent Fallback Hazard & Solution
When a client application issues an HTTP request to an unsupported or expired Shopify API endpoint (e.g., `/admin/api/2024-10/graphql.json`), Shopify does **NOT** return HTTP 404 Not Found or an explicit error.

Instead, Shopify executes a **silent fallback**:
1. Shopify serves the request using the **oldest currently supported version** (e.g., `2025-10` or `2026-01`).
2. Shopify returns an HTTP 200 OK status code.
3. Shopify sets the response header:
   ```http
   X-Shopify-API-Version: 2026-01
   ```
4. If the client relies solely on HTTP status code 200, the client assumes `2024-10` was honored, masking potential schema breakages, deprecated fields, and unpredictable mutation responses.

### 1.3 SyncPricer Enforcement Mechanism
To eliminate this risk, `packages/connectors/src/shopify-connector.ts` implements strict assertion of the `X-Shopify-API-Version` response header on every single GraphQL call:

```typescript
// packages/connectors/src/shopify-connector.ts (lines 106-118)
const res = await this.fetchFn(url, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Shopify-Access-Token': this.credentials.accessToken,
  },
  body: JSON.stringify({ query, variables }),
});

const servedVersion = res.headers.get('x-shopify-api-version');
if (servedVersion && servedVersion !== this.apiVersion) {
  throw new Error(
    `Shopify API version mismatch: requested "${this.apiVersion}", but Shopify served "${servedVersion}". ` +
    `The requested API version may be unsupported or deprecated.`
  );
}
```

If Shopify silently substitutes another version, SyncPricer catches the discrepancy immediately, preventing subtle catalog corruption and notifying operations.

---

## 2. GraphQL Schema & Mutation Compatibility (`2026-10`)

SyncPricer standardizes strictly on the GraphQL Admin API. All product REST endpoints on Shopify are legacy or deprecated. The `2026-10` schema mutations implemented in SyncPricer are documented below.

### 2.1 Catalog Retrieval (`products` query)
Retrieves paginated products with variant pricing, compare-at pricing, and inventory quantities:

```graphql
query SyncPricerCatalog($first: Int!, $after: String) {
  products(first: $first, after: $after) {
    pageInfo {
      hasNextPage
      endCursor
    }
    edges {
      node {
        id
        title
        handle
        status
        variants(first: 100) {
          edges {
            node {
              id
              sku
              title
              price
              compareAtPrice
              inventoryQuantity
              inventoryItem {
                id
              }
            }
          }
        }
      }
    }
  }
}
```
**Compatibility Note:** The `products` connection and `pageInfo` cursor fields are fully stable in `2026-10`.

### 2.2 Product Creation & Bulk Attribute Updates (`productSet` mutation)
SyncPricer creates and updates product records atomically using Shopify's modern `productSet` mutation:

```graphql
mutation SyncPricerProductSet($input: ProductSetInput!, $synchronous: Boolean) {
  productSet(synchronous: $synchronous, input: $input) {
    product {
      id
      title
      handle
      status
    }
    userErrors {
      field
      message
      code
    }
  }
}
```
**Variables Example:**
```json
{
  "synchronous": true,
  "input": {
    "title": "Industrial Wireless Barcode Scanner",
    "vendor": "SyncPricer Vendor",
    "productType": "Electronics",
    "status": "ACTIVE",
    "variants": [
      {
        "sku": "SCAN-WLS-001",
        "price": "299.99",
        "compareAtPrice": "349.99"
      }
    ]
  }
}
```
**Compatibility Note:** `productSet` is the official modern Shopify replacement for legacy `productCreate` mutations and is fully supported in `2026-10`.

### 2.3 Variant Price Updates (`productVariantUpdate` / Bulk)
For targeted price updates on existing products without altering catalog metadata:

```graphql
mutation SyncPricerUpdateVariantPrice($input: ProductVariantInput!) {
  productVariantUpdate(input: $input) {
    productVariant {
      id
      price
      compareAtPrice
    }
    userErrors {
      field
      message
    }
  }
}
```
**Variables Example:**
```json
{
  "input": {
    "id": "gid://shopify/ProductVariant/44589201948",
    "price": "249.99",
    "compareAtPrice": "299.99"
  }
}
```
**Compatibility Note:** `compareAtPrice` is properly cleared when null and populated with strikethrough retail MSRP when provided.

### 2.4 Inventory Quantity Adjustment (`inventorySetQuantities`)
SyncPricer updates stock levels using Shopify's official inventory mutation:

```graphql
mutation SyncPricerSetInventory($input: InventorySetQuantitiesInput!) {
  inventorySetQuantities(input: $input) {
    inventoryAdjustmentGroup {
      reason
      changes {
        name
        delta
        quantityAfterChange
      }
    }
    userErrors {
      field
      message
      code
    }
  }
}
```
**Variables Example:**
```json
{
  "input": {
    "reason": "correction",
    "name": "available",
    "ignoreCompareQuantity": true,
    "quantities": [
      {
        "inventoryItemId": "gid://shopify/InventoryItem/89123049182",
        "locationId": "gid://shopify/Location/7182930192",
        "quantity": 145
      }
    ]
  }
}
```

---

## 3. Multi-Location Inventory Requirements

In Shopify `2026-10`, inventory is strictly location-bound. Every physical or fulfillment warehouse has an independent `Location` ID:
- An inventory quantity cannot be set globally; it must be set at a specific `locationId`.
- SyncPricer captures the merchant's target `locationId` in store credentials or queries `locations(first: 1)` on connection test.
- If an inventory update is dispatched without a valid `locationId`, Shopify returns a `userError`:
  ```json
  {
    "field": ["input", "quantities", "0", "locationId"],
    "message": "Location does not exist or is inactive.",
    "code": "LOCATION_NOT_FOUND"
  }
  ```
- SyncPricer parses and reports this error per SKU, tagging the import row as a sync failure while permitting other valid rows to succeed.

---

## 4. Cost-Based Throttling (Leaky Bucket)

Shopify Admin GraphQL API enforces rate limits via a **leaky bucket calculation**:
- **Bucket Size:** 1,000 cost points (standard) or 2,000 points (Shopify Plus).
- **Leak / Restore Rate:** 50 points per second (standard) or 100 points/sec (Shopify Plus).
- Every GraphQL response includes throttle status in the JSON response extensions:
  ```json
  {
    "extensions": {
      "cost": {
        "requestedQueryCost": 15,
        "actualQueryCost": 10,
        "throttleStatus": {
          "maximumAvailable": 1000.0,
          "currentlyAvailable": 72.0,
          "restoreRate": 50.0
        }
      }
    }
  }
  ```
- **SyncPricer Strategy:**
  - If `currentlyAvailable < 100`, the connector proactively sleeps for:
    $$\Delta t = \frac{100 - \text{currentlyAvailable}}{\text{restoreRate}} \times 1000 \text{ ms}$$
  - If Shopify returns an HTTP 429 Too Many Requests, SyncPricer reads the `Retry-After` HTTP header (or defaults to exponential backoff with jitter) and retries up to 3 times before failing the job cleanly.

---

## 5. Security & Verification

### 5.1 OAuth Callback Signature Verification
When Shopify redirects back during merchant installation, all query parameters (except `hmac`) are sorted lexicographically, formatted as `key=value&...`, and hashed with HMAC-SHA256 using the app's `apiSecret`. Verification uses Node's constant-time comparison `crypto.timingSafeEqual` to prevent timing side-channel attacks.

### 5.2 Inbound Webhook Signature Verification
Incoming Shopify webhooks send the base64-encoded HMAC in `X-Shopify-Hmac-Sha256`. SyncPricer computes the HMAC-SHA256 across the raw request buffer and verifies it via `crypto.timingSafeEqual`. Tampered or re-serialized payloads fail immediately with HTTP 401.

---

## 6. Summary of Acceptance Criteria Met

1. [x] **API Version 2026-10 Standardized:** All endpoints construct URLs with `/admin/api/2026-10/graphql.json`.
2. [x] **Response Header Validated:** Asserted `X-Shopify-API-Version` matches requested `2026-10`.
3. [x] **Mutations Verified:** `productSet`, `productVariantUpdate`, and `inventorySetQuantities` conform to `2026-10`.
4. [x] **Multi-Location Verified:** Location IDs are strictly validated during inventory adjustments.
5. [x] **Rate-Limiting Hardened:** GraphQL cost extensions and HTTP 429 `Retry-After` headers are actively managed.

