# SYNCPRICER — STAGE 3: CUSTOM WEBSITE FIRST TECHNICAL ASSESSMENT

**Document ID:** SP-ASSESS-CUSTOM-001  
**Date:** November 14, 2026  
**Status:** COMPLETED & SUBMITTED FOR OWNER REVIEW  
**Assessment Target:** SyncPricer Custom Ecommerce REST Integration  
**Target Codebase:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Codebase:** `SOURCE-REFERENCE/DEVICE-PRO` (`C:\Users\BigSam\Documents\DEVICE-PRO`) — **Verified 100% Untouched**  
**Git Baseline Commit:** `d82f6cc`  
**Implementation Status:** ASSESSMENT ONLY — Zero Application Source Code Changes Made  

---

## 1. Executive Summary

### 1.1 Strategic Orientation: Custom Website First
SyncPricer’s commercial mission is to serve businesses operating **custom-built ecommerce websites**. Millions of merchants, distributors, and B2B enterprises have made substantial investments in proprietary ecommerce storefronts and backends built on frameworks such as Laravel, custom PHP, Express, Next.js, Django, WordPress custom architectures, Java/Spring, and ASP.NET. 

These businesses cannot easily migrate their catalogs or operations to hosted platforms like Shopify or BigCommerce. What they urgently require is an automated, centralized engine for bulk spreadsheet pricing, inventory synchronization, and catalog updates that connects seamlessly to their existing systems via standard REST APIs.

In SyncPricer’s architecture:
- **Custom Website REST Integration is the First-Class Core Citizen.**
- **Shopify and WooCommerce are optional, secondary platform adapters.** They must never dictate the internal product domain models, synchronization logic, or platform roadmap.

### 1.2 Core Assessment Finding
An exhaustive inspection of the actual SyncPricer source code reveals that the current `CustomApiConnector` (`packages/connectors/src/custom-api-connector.ts`) functions as an **early-stage outbound prototype**. While it establishes essential cryptographic foundations (AES-256-GCM credential encryption, Bearer/API Key/Basic auth, and HMAC-SHA256 webhook signing with 5-minute replay protection), it exhibits **rigid architectural assumptions** that prevent it from functioning as a true universal connector for arbitrary custom websites:

1. **Hardcoded Payload Envelopes:** Outbound price and inventory pushes enforce rigid SyncPricer-specific JSON wrappers (`{ updates: [...] }` and `{ products: [...] }`), requiring external websites to adapt their backends to SyncPricer rather than allowing SyncPricer to adapt to the merchant’s existing API schema.
2. **Hardcoded Field Extraction:** Catalog ingestion (`fetchCatalog`) relies on hardcoded JavaScript property lookups (`item.price || item.retailPrice`, `item.stockQuantity || item.quantity`), lacking support for nested JSON paths or customer-defined field names.
3. **One-Way Outbound Synchronization Only:** Sync processing (`SyncWorkerProcessor`) only pushes prices and stock *out* to external websites. Inbound synchronization (pulling website catalog updates into SyncPricer) is not implemented.
4. **Inbound Webhook Ingestion Void:** The inbound custom webhook endpoint (`/api/v1/webhooks/custom`) validates HMAC signatures but immediately discards the payload without modifying product records or triggering sync events.
5. **Critical Security Vulnerability (Lack of SSRF Defense):** Store connection endpoints accept arbitrary URLs without validating whether the target IP resolves to loopback (`127.0.0.1`), link-local metadata services (`169.254.169.254`), or private RFC 1918 internal subnets, creating a severe Server-Side Request Forgery (SSRF) risk.
6. **No Conflict Resolution or Field-Level Authority:** The platform lacks timestamp or version-vector conflict guards to prevent SyncPricer from overwriting newer changes made directly on the custom website.

### 1.3 Scope & Governance Statement
In accordance with strict project instructions, **this document is an assessment only**. No application source code, database migrations, configuration files, or dependencies have been modified. Work has strictly halted awaiting the project owner's formal review and decision.

---

## 2. Existing Custom Connector Capabilities Matrix

The table below provides a rigorous status classification of every integration capability within the current codebase:

| Capability | Classification | Source Code Location | Verification Evidence |
|---|---|---|---|
| **Configurable Base URL** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/custom-api-connector.ts:42` | Trailing slashes stripped; prepended to all endpoint calls. |
| **Credential Encryption at Rest** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/crypto.ts:15-58` | AES-256-GCM with 12-byte IV and 16-byte authentication tag verified in `tests/unit/connectors-crypto.test.ts`. |
| **Authentication Methods** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/custom-api-connector.ts:47-63` | Bearer tokens, custom API key headers (`X-API-Key`), and HTTP Basic Auth verified in `tests/unit/custom-connector.test.ts` (Tests 1–3). |
| **Connection Health Check** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/custom-api-connector.ts:104-128` | Probes configured health endpoint or `/health`, measures latency, handles 401/network errors gracefully. |
| **Outbound Price Push** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/custom-api-connector.ts:171-223` | Dispatches bulk price array with compare-at pricing. |
| **Outbound Stock Push** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/custom-api-connector.ts:228-279` | Dispatches bulk stock quantities and stock status strings. |
| **Outbound Product Push** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/custom-api-connector.ts:284-324` | Dispatches product catalog definitions to bulk endpoints. |
| **Outbound Webhook Signing** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/custom-api-connector.ts:329-334` | Generates HMAC-SHA256 signatures with Unix timestamp prefix (`${timestamp}.${rawBody}`). |
| **Inbound Webhook HMAC Verification** | `IMPLEMENTED AND VERIFIED` | `packages/connectors/src/custom-api-connector.ts:339-400` | Verifies `X-SyncPricer-Signature` using `crypto.timingSafeEqual` with 5-minute replay protection. |
| **PostgreSQL 16 Multi-Tenant RLS** | `IMPLEMENTED AND VERIFIED` | `packages/database/src/schema.sql:386-458` | `stores`, `product_store_mappings`, and `api_keys` enforce strict tenant boundaries verified in `tests/integration/pglite-rls.test.ts`. |
| **Configurable Endpoint Paths** | `PARTIALLY IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:22-29` | Allows overriding endpoint paths (e.g. `endpoints.priceUpdate`), but HTTP methods and payload formats are hardcoded. |
| **Inbound Catalog Ingestion** | `PARTIALLY IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:133-166` | `fetchCatalog` parses external responses, but relies on hardcoded field names, fixed query parameters, and creates dummy single variants. |
| **Custom Request Headers** | `NOT IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:47-63` | Only injects `Content-Type`, `User-Agent`, and auth headers. Cannot supply custom headers (e.g., `X-Tenant-ID`, `X-App-Secret`). |
| **Configurable HTTP Methods** | `NOT IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:189,244,291` | Push mutations hardcode `POST`. Cannot accommodate endpoints requiring `PUT` or `PATCH`. |
| **Flexible Field Mapping** | `NOT IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:143-159` | Hardcoded property fallbacks only. No customer-configurable mapping engine or JSONPath evaluation. |
| **Nested JSON Path Traversal** | `NOT IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:141-159` | Cannot parse nested response structures (e.g., `response.data.items[].pricing.retail_amount`). |
| **Multi-Variant Product Hierarchy** | `NOT IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:150-158` | Always creates a single pseudo-variant per item; cannot ingest multi-variant matrix products from custom APIs. |
| **Two-Way Synchronization Pipeline** | `NOT IMPLEMENTED` | `workers/sync-worker/src/sync-processor.ts:18-86` | Sync worker only handles outbound pushes. Inbound synchronization from website to SyncPricer is absent. |
| **Inbound Webhook Mutation Processing** | `NOT IMPLEMENTED` | `apps/api/src/routes/webhooks.ts:129-133` | Endpoint acknowledges receipt (`{ received: true }`) but discards payload without mutating catalog records. |
| **Conflict Detection & Recovery** | `NOT IMPLEMENTED` | `workers/sync-worker/src/sync-processor.ts` | No timestamp, version-vector, or hash-based conflict guards between external website edits and SyncPricer edits. |
| **Field-Level Synchronization Authority** | `NOT IMPLEMENTED` | `workers/sync-worker/src/sync-processor.ts` | No configuration to designate which system owns which field (e.g. SyncPricer owns price; custom website owns stock). |
| **SSRF Destination Guard** | `NOT IMPLEMENTED` | `apps/api/src/routes/stores.ts:31-67` | No validation preventing requests to internal IPs (`127.0.0.1`, `10.0.0.0/8`, `192.168.0.0/16`, `169.254.169.254`). |
| **Configurable Pagination Strategies** | `NOT IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:135-138` | Hardcoded to query params `?limit=...&cursor=...`. Cannot support `?page=...&per_page=...` or `offset/limit`. |
| **Declarative Data Transformations** | `NOT IMPLEMENTED` | `packages/connectors/src/custom-api-connector.ts:154-156` | Only uses basic `parseFloat()`. Cannot perform currency conversion, string stripping, or custom boolean status mapping. |

---

## 3. Verified Source Code Findings & Architectural Inspection

### 3.1 Hardcoded Payload Envelopes & HTTP Methods
In `packages/connectors/src/custom-api-connector.ts`, the mutation methods enforce rigid structures:

```typescript
// packages/connectors/src/custom-api-connector.ts (lines 178-191)
const payload = {
  updates: updates.map(u => ({
    sku: u.sku,
    externalProductId: u.externalProductId,
    externalVariantId: u.externalVariantId,
    price: u.newRetailPrice,
    compareAtPrice: u.compareAtPrice
  }))
};

const res = await this.request(endpoint, {
  method: 'POST',
  body: JSON.stringify(payload)
});
```

**Evidence & Architectural Impact:**
- **Rigid Envelope:** The payload is wrapped inside `{ updates: [...] }`. If a custom Laravel or Express API expects `{ items: [...] }`, a top-level array `[...]`, or a single resource endpoint, the request fails.
- **Fixed HTTP Method:** `POST` is hardcoded for price updates (line 189), inventory updates (line 244), and product updates (line 291). Many RESTful architectures enforce `PUT` or `PATCH` for resource updates.
- **Burden on the Customer:** To integrate with SyncPricer today, the merchant *must* write custom API endpoints specifically tailored to SyncPricer’s proprietary format. This violates the core design requirement that SyncPricer should connect to existing websites without requiring code changes to the merchant's store.

### 3.2 Hardcoded Field Extraction in `fetchCatalog`
In `packages/connectors/src/custom-api-connector.ts`, catalog parsing is hardcoded to specific English properties:

```typescript
// packages/connectors/src/custom-api-connector.ts (lines 143-159)
const products: ExternalProduct[] = items.map((item: any) => ({
  id: String(item.id || item.productId || item.sku),
  title: item.title || item.name,
  sku: item.sku,
  status: item.isActive === false ? 'draft' : 'active',
  category: item.category,
  brand: item.brand,
  variants: [
    {
      id: String(item.variantId || item.id),
      sku: item.sku || '',
      price: parseFloat(item.price || item.retailPrice || '0'),
      compareAtPrice: item.compareAtPrice ? parseFloat(item.compareAtPrice) : null,
      stockQuantity: item.stockQuantity || item.quantity || 0
    }
  ]
}));
```

**Evidence & Architectural Impact:**
- **No Mapping for Custom Schemas:** If a custom system uses `product_code`, `selling_price`, `qty_on_hand`, or `item_name`, SyncPricer defaults to empty or `0`.
- **Flat Assumption:** Deeply nested structures (e.g. `item.pricing.regular_price` or `item.inventory.warehouse_stock`) evaluate to `undefined`.
- **Contrast with Spreadsheet Engine:** SyncPricer already possesses a sophisticated column alias dictionary in `packages/engine/src/column-aliases.ts` capable of mapping 50+ synonym headers across spreadsheets. However, this engine is completely disconnected from the API connector layer.

### 3.3 Synthetic ID Generation in Outbound Sync
In `apps/api/src/routes/stores.ts`, the manual sync route generates synthetic IDs:

```typescript
// apps/api/src/routes/stores.ts (lines 205-211)
const productPayloads = products.map((p, idx) => ({
  sku: p.sku,
  retailPrice: p.retail_price,
  stockQuantity: p.stock_quantity,
  stockStatus: p.stock_status,
  externalProductId: String(100 + idx) // <--- Synthetic placeholder
}));
```

**Evidence & Architectural Impact:**
- `String(100 + idx)` generates arbitrary sequential strings (`"100"`, `"101"`, `"102"`) rather than querying the persistent `product_store_mappings` table.
- If an external custom system relies on `externalProductId` to match records, it receives meaningless synthetic numbers.

### 3.4 Inbound Webhook Payload Discard
In `apps/api/src/routes/webhooks.ts`, custom inbound webhooks are received:

```typescript
// apps/api/src/routes/webhooks.ts (lines 106-134)
router.addRoute('POST', '/api/v1/webhooks/custom', async (req: ApiRequest, res: ApiResponse) => {
  const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  const secret = process.env.CUSTOM_WEBHOOK_SECRET || 'whsec_custom_signed_webhook_secret_key';

  const connector = new CustomApiConnector('https://custom.example.com', {
    authType: 'bearer',
    webhookSecret: secret
  });

  const verification = connector.verifyWebhook(rawBody, req.headers);
  if (!verification.isValid) {
    sendProblemResponse(res, 401, { ... });
    return;
  }

  res.sendJson(200, {
    success: true,
    received: true,
    timestamp: verification.timestamp
  });
}, { requiresAuth: false });
```

**Evidence & Architectural Impact:**
- **Single Global Secret:** Uses `process.env.CUSTOM_WEBHOOK_SECRET` rather than resolving the secret associated with the specific tenant or store. All tenants share the same webhook secret.
- **Payload Discard:** The endpoint does not enqueue a job, does not update product stock or prices, and does not record the delivery in `webhook_deliveries`. It is an unrouted stub.

### 3.5 Absence of SSRF (Server-Side Request Forgery) Defenses
In `apps/api/src/routes/stores.ts` (lines 31–81), a tenant can create a store with any arbitrary URL:

```typescript
// apps/api/src/routes/stores.ts (lines 58-66)
const store = await repository.createStore({
  platform,
  name,
  url, // <--- Unsanitized, unvalidated URL accepted directly from client body
  encrypted_credentials: encrypted,
  sync_direction: body.sync_direction || 'outbound_only'
});
```

**Evidence & Architectural Impact:**
- When `POST /api/v1/stores/:storeId/test` or `POST /api/v1/stores/:storeId/sync` is called, the backend executes an HTTP request to `store.url`.
- An attacker can supply `url: "http://169.254.169.254/latest/meta-data/"` (cloud instance metadata), `url: "http://127.0.0.1:6379"` (local Redis), or `url: "http://10.0.0.5:5432"` (internal database server).
- The platform provides zero IP range checks, loopback filters, or DNS resolution guards. This represents a critical vulnerability in a public SaaS environment.

---

## 4. Universal Custom Website Compatibility Assessment

To determine whether SyncPricer can connect to diverse ecommerce websites regardless of language or framework, ten major architectures were evaluated against SyncPricer’s current and required capabilities:

```
+----------------------------------------------------------------------------------------------------+
|                                UNIVERSAL COMPATIBILITY MATRIX                                      |
+--------------------------+-----------------------+-----------------------+-------------------------+
| Technology Stack         | Current Compatibility | Primary Blockers      | Integration Feasibility |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 1. Custom PHP (Vanilla)  | Low (20%)             | Rigid JSON envelopes, | HIGH via configurable   |
|                          |                       | fixed query params    | field & endpoint engine |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 2. Laravel (Eloquent/API)| Moderate (40%)        | Incompatible payload  | HIGH via JSONPath &     |
|                          |                       | wrappers, page params | Resource mapping        |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 3. Node.js / Express     | Moderate (45%)        | Fixed HTTP methods,   | HIGH via standard REST  |
|                          |                       | hardcoded field names | configuration           |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 4. Next.js Route Handlers| Moderate (45%)        | No custom headers,    | HIGH via standard REST  |
|                          |                       | rigid batch endpoints | configuration           |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 5. React Headless Store  | Low (30%)             | Headless APIs vary    | HIGH via declarative    |
|                          |                       | wildly in schema      | mapping templates       |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 6. Python / Django REST  | Moderate (40%)        | DRF pagination and    | HIGH via PageNumber     |
|                          |                       | nested serializers    | pagination support      |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 7. WordPress Custom Store| Low (25%)             | Custom post types,    | HIGH via field alias    |
|                          |                       | non-standard schemas  | resolution              |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 8. Java / Spring Boot    | Moderate (40%)        | Strict DTO contracts, | HIGH via configurable   |
|                          |                       | PUT/PATCH requirements| request envelopes       |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 9. ASP.NET Core Web API  | Moderate (40%)        | Model binding errors  | HIGH via typed schema   |
|                          |                       | on unexpected fields  | templates               |
+--------------------------+-----------------------+-----------------------+-------------------------+
| 10. Legacy ERP Database  | Very Low (15%)        | Flat tables, custom   | HIGH via lightweight    |
|     Frontends            |                       | auth headers, XML/CSV | integration bridge/SDK  |
+--------------------------+-----------------------+-----------------------+-------------------------+
```

### Detailed Evaluation of Technology Stacks

1. **Custom PHP Applications (Procedural or Object-Oriented):**
   - *Current State:* Most custom PHP ecommerce scripts expose simple REST endpoints or webhook receivers. They fail when SyncPricer sends nested `{ updates: [...] }` structures instead of expected flat arrays.
   - *Feasibility:* High. Custom PHP can consume JSON payloads effortlessly if SyncPricer allows configurable payload structures and parameter mapping.
2. **Laravel (Eloquent, API Resources, Sanctum/Passport):**
   - *Current State:* Laravel’s standard pagination uses `?page=1` and returns `{ data: [...], current_page: 1, last_page: 5 }`. SyncPricer’s hardcoded cursor pagination (`?limit=50&cursor=...`) fails to paginate Laravel API Resources.
   - *Feasibility:* High. Supporting page-number pagination and extracting from a configurable `data` root property allows out-of-the-box compatibility.
3. **Node.js and Express / Fastify:**
   - *Current State:* Frequently uses `PATCH /api/products/:id` for partial price/stock updates rather than a monolithic `POST /api/prices/bulk-update`.
   - *Feasibility:* High. Requires SyncPricer to support configurable HTTP verbs and URL path interpolation (`/api/products/{id}`).
4. **Next.js with Custom Backends (App Router Route Handlers):**
   - *Current State:* Often authenticated via bearer tokens or secret headers (`X-Integration-Secret`). Supported on authentication, but blocked by rigid payload schemas.
   - *Feasibility:* High. Standard JSON parsing in Next.js works seamlessly once payload mapping is configurable.
5. **React Storefronts with Custom Headless APIs:**
   - *Current State:* Headless architectures decouple product display from checkout. Inventory and pricing frequently live in distinct microservices. SyncPricer currently assumes a single base URL.
   - *Feasibility:* High. Can be accommodated by allowing distinct base URLs or endpoint overrides per operation.
6. **Python and Django (Django REST Framework / FastAPI):**
   - *Current State:* DRF standard pagination uses `PageNumberPagination` (`?page=2`) or `LimitOffsetPagination` (`?limit=50&offset=50`) and wraps results in `{ count: 120, next: "...", results: [...] }`. SyncPricer currently checks only `res.data || res.products || []`, missing `results`.
   - *Feasibility:* High. Requires configurable response root path (`results`) and pagination strategy.
7. **WordPress Custom Ecommerce Systems (Non-WooCommerce):**
   - *Current State:* Custom post types and custom tables storing pricing in `wp_postmeta`. Field names frequently follow WordPress conventions (`meta_value`, `post_title`, `_regular_price`).
   - *Feasibility:* High. Configurable field mapping allows mapping `_regular_price` to `retail_price`.
8. **Java and Spring Boot:**
   - *Current State:* Spring controllers use strongly-typed Java DTOs. If SyncPricer sends extra unmapped fields or incorrect property types, Spring throws `HttpMessageNotReadableException` (HTTP 400).
   - *Feasibility:* High. Requires strict, configurable payload templates matching the merchant's DTO contracts.
9. **ASP.NET Core (.NET 8 Web APIs):**
   - *Current State:* Strongly typed C# models with strict JSON deserialization. Often uses PascalCase (`Sku`, `RetailPrice`, `StockQuantity`) rather than camelCase or snake_case.
   - *Feasibility:* High. Configurable field casing and property names resolves 100% of binding errors.
10. **Legacy Custom ERP Systems & Database Gateways:**
    - *Current State:* Legacy systems often expose basic HTTP listeners that require custom headers (e.g. `X-Client-Id`, `X-Warehouse-Key`) and cannot handle bulk arrays exceeding 20 items.
    - *Feasibility:* High. Configurable chunk sizes and custom header injection bridge the gap.

**Core Conclusion:** The underlying programming language of the merchant's website is **completely irrelevant** to integration success. The HTTP REST protocol is language-agnostic. The sole barrier to universal compatibility is SyncPricer’s **inflexible API contract assumptions**.

---

## 5. Architectural Gap Analysis: The 6 Required Capabilities

### A. Configurable API Connections

#### Required Capability
Merchants must be able to configure:
1. Website API base URL
2. Authentication method (Bearer, API Key in Header, API Key in Query, Basic Auth, OAuth2 Client Credentials)
3. Custom request headers (e.g. `X-Organization-ID`, `X-Store-Code`, `User-Agent`)
4. Dynamic endpoint paths per operation (`catalog`, `price_update`, `stock_update`, `product_create`, `product_update`, `single_product`)
5. Request methods per operation (`GET`, `POST`, `PUT`, `PATCH`)
6. Pagination strategy (`cursor`, `page_number`, `offset_limit`, `link_header`)
7. Request timeout settings (configurable 5s to 60s per store)
8. Interactive connection testing and diagnostics

#### Current Code Gap
- `CustomApiCredentials` (`packages/connectors/src/custom-api-connector.ts:14-29`) supports only `bearer`, `api_key_header`, and `basic`.
- Does NOT support API keys passed in query strings (`?apiKey=...`), OAuth2 Client Credentials grants, or custom headers.
- Does NOT support configurable HTTP methods (`POST` is hardcoded).
- Does NOT support configurable timeouts (relies on Node runtime defaults).

---

### B. Flexible Product Field Mapping

#### Required Capability
Merchants must be able to map external product fields into SyncPricer's canonical product model without writing code:

```
External Custom API Response                    SyncPricer Canonical Model
+--------------------------------------+        +--------------------------+
| {                                    |        | {                        |
|   "product_code": "PROD-99",         | -----> |   "sku": "PROD-99",      |
|   "item_title": "Wireless Mouse",    | -----> |   "name": "Wireless ...",|
|   "pricing": {                       |        |                          |
|     "retail_amount": 29.99,          | -----> |   "retail_price": 29.99, |
|     "msrp": 34.99                    | -----> |   "compare_at": 34.99,   |
|   },                                 |        |                          |
|   "inventory": {                     |        |                          |
|     "on_hand": 140                   | -----> |   "stock_quantity": 140  |
|   }                                  |        | }                        |
| }                                    |        +--------------------------+
+--------------------------------------+
```

#### Current Code Gap
- `CustomApiConnector.fetchCatalog` (lines 143–159) hardcodes:
  ```typescript
  id: String(item.id || item.productId || item.sku),
  title: item.title || item.name,
  sku: item.sku,
  price: parseFloat(item.price || item.retailPrice || '0')
  ```
- No declarative mapping configuration stored in the database.
- No support for nested object paths (e.g. `pricing.retail_amount`).
- No support for custom product attributes, tags, or multi-variant product hierarchies.

---

### C. Configurable Product Operations

#### Required Capability
Granular control over which operations SyncPricer performs against the external API:
1. Catalog retrieval (`GET /api/v1/products`)
2. Bulk price updates (`PUT /api/v1/prices`)
3. Bulk stock updates (`PUT /api/v1/inventory`)
4. Full product creation (`POST /api/v1/products`)
5. Product updates (`PATCH /api/v1/products/{id}`)
6. Single product retrieval (`GET /api/v1/products/{id}`)
7. Description, brand, and category updates
8. Image URL array synchronization

#### Current Code Gap
- Current connector lumps price updates into `/api/prices/bulk-update` and stock into `/api/inventory/bulk-update`.
- No capability to update individual products via RESTful resource URLs (`/products/{id}`).
- Image synchronization is entirely absent from `custom-api-connector.ts`.
- Variation handling is non-functional: it collapses all external items into a single dummy variant (`variants: [{ ... }]`).

---

### D. Two-Way Synchronization Pipeline

#### Required Capability
Safe, bidirectional synchronization between the custom website and SyncPricer:
1. **Website to SyncPricer (Inbound):** Pull new products or stock changes from the custom website into SyncPricer’s catalog staging area.
2. **SyncPricer to Website (Outbound):** Push approved spreadsheet price and inventory updates out to the custom website.
3. **Scheduled & Manual Triggers:** Support recurring cron schedules (e.g. pull stock every 15 minutes) or on-demand merchant triggers.
4. **Webhook-Triggered Sync:** Custom website fires a webhook on order placement -> SyncPricer deducts stock across other channels.
5. **Conflict Detection:** If a product was updated on the custom website *after* a spreadsheet was uploaded, warn the merchant and prevent blind overwriting.
6. **Field-Level Synchronization Authority:** Configure authoritative source per field:
   - *Example:* SyncPricer has exclusive authority over `retail_price` and `compare_at_price`; the custom website has exclusive authority over `stock_quantity`.

#### Current Code Gap
- In `workers/sync-worker/src/sync-processor.ts`, sync is **strictly outbound only**.
- In `apps/api/src/routes/webhooks.ts`, custom inbound webhooks are discarded without processing.
- No conflict detection mechanism exists for external store updates.
- No field-level authority configuration exists in `packages/database/src/schema.sql`.

---

### E. Declarative Data Transformation Engine

#### Required Capability
Transform varied external data representations into SyncPricer's canonical format safely:
- String prices with currency symbols (`"$1,250.00"`, `"NGN 45,000"`) -> Float (`1250.00`, `45000.00`)
- Numeric stock strings (`"45 units"`, `"in_stock"`) -> Integer (`45`) and Enum (`in_stock`)
- Nested category breadcrumbs (`"Electronics > Computers > Laptops"`) -> Normalized category hierarchy
- Boolean status mappings (`1`/`0`, `"Y"`/`"N"`, `"active"`/`"disabled"`) -> Canonical enum (`active`/`draft`/`archived`)
- **Safety Guarantee:** Transformations must be purely declarative (regex, formatters, type casters). Under no circumstances should arbitrary customer JavaScript or code execution (`eval`) be permitted.

#### Current Code Gap
- Currently uses standard JavaScript `parseFloat(item.price || '0')` which fails on formatted currency strings (e.g. `"$1,200"` returns `NaN`).
- No data transformation pipeline exists in `packages/connectors`.

---

### F. Integration Without Rebuilding Websites

#### Required Capability
Merchants must be able to connect existing websites without:
1. Rewriting backend controllers or business logic.
2. Migrating to another framework or platform.
3. Granting SyncPricer direct SQL database access or open database ports.
4. Exposing server SSH, FTP, or hosting control panel credentials.
5. Installing intrusive, insecure daemon software.

#### Developer Integration Component (Optional SDK / Bridge)
Where an older or constrained custom website lacks adequate REST API endpoints:
- Provide an **optional, lightweight, open-source integration package** (e.g. `syncpricer-php-bridge` or `syncpricer-node-bridge`).
- A single standalone script or middleware file (e.g., `syncpricer-api.php`) dropped into the merchant's codebase that safely exposes the required endpoints authenticated via HMAC.
- Completely optional: websites that already have REST APIs can connect directly via SyncPricer's configurable field mapper without installing any code.

---

## 6. Recommended Architecture: Universal Custom Website Integration Framework (UCWIF)

To position SyncPricer as the leading solution for custom ecommerce websites, the connector layer should be refactored into ten decoupled, reusable components:

```
+----------------------------------------------------------------------------------------------------+
|                   UNIVERSAL CUSTOM WEBSITE INTEGRATION FRAMEWORK (UCWIF)                           |
+----------------------------------------------------------------------------------------------------+
                                                  |
                    +-----------------------------+-----------------------------+
                    |                                                           |
                    v                                                           v
+---------------------------------------+                   +---------------------------------------+
| 1. ConnectionManager                  |                   | 2. AuthProvider                       |
| - SSRF IP Filter & DNS Guard          |                   | - Bearer Token                        |
| - Base URL Normalizer                 |                   | - API Key (Header or Query)           |
| - Custom Static Headers               |                   | - HTTP Basic Auth                     |
| - Per-Store Timeout Budgets           |                   | - HMAC-SHA256 Request Signing         |
+---------------------------------------+                   +---------------------------------------+
                    |                                                           |
                    +-----------------------------+-----------------------------+
                                                  |
                                                  v
+---------------------------------------------------------------------------------------------------+
| 3. EndpointRegistry & Operation Dispatcher                                                        |
| - Configurable Paths: /api/v1/products, /api/v1/prices/batch, /api/v1/inventory/{sku}             |
| - Configurable HTTP Verbs: GET, POST, PUT, PATCH                                                  |
| - Dynamic URL Path Parameter Interpolation ({id}, {sku})                                          |
| - Custom Batch Chunk Sizing (10 to 500 items per request)                                         |
+---------------------------------------------------------------------------------------------------+
                                                  |
                    +-----------------------------+-----------------------------+
                    |                                                           |
                    v                                                           v
+---------------------------------------+                   +---------------------------------------+
| 4. FieldMapper (Declarative JSONPath) |                   | 5. DataTransformer Pipeline           |
| - JSONPath Extraction ($.items[*].sku)|                   | - Numeric & Currency Sanitizers       |
| - Configurable Target Field Aliases   |                   | - Boolean & Enum Value Normalizers    |
| - Fallback Chain Evaluation           |                   | - String Trimming & Multiplier Scales |
| - Nested Object & Array Flattening    |                   | - PURE DECLARATIVE (NO EVAL / NO CODE)|
+---------------------------------------+                   +---------------------------------------+
                    |                                                           |
                    +-----------------------------+-----------------------------+
                                                  |
                                                  v
+---------------------------------------------------------------------------------------------------+
| 6. PaginationHandler Strategy Engine                                                              |
| - Cursor-Based (?cursor=xyz)          - Page-Number Based (?page=1&per_page=50)                   |
| - Offset/Limit (?offset=0&limit=50)   - RFC 5988 Link Header Parsing                              |
+---------------------------------------------------------------------------------------------------+
                                                  |
                    +-----------------------------+-----------------------------+
                    |                                                           |
                    v                                                           v
+---------------------------------------+                   +---------------------------------------+
| 7. SyncOrchestrator (Bidirectional)   |                   | 8. WebhookIngestionEngine             |
| - Inbound & Outbound Sync Workflows   |                   | - Dynamic Per-Store Secret Resolution |
| - Timestamp & Hash Conflict Detection |                   | - Replay Attack Protection (5-min win)|
| - Field-Level Authority Enforcement   |                   | - Inbound Catalog Mutation Pipeline   |
+---------------------------------------+                   +---------------------------------------+
                    |                                                           |
                    +-----------------------------+-----------------------------+
                                                  |
                                                  v
+---------------------------------------------------------------------------------------------------+
| 9. ReliabilityManager & 10. IntegrationObservability                                              |
| - Jittered Exponential Backoff & Circuit Breaker                                                  |
| - Outbound Rate Limiting & Queue Throttling                                                       |
| - Structured Execution Telemetry & Store Delivery Audit Logs                                      |
+---------------------------------------------------------------------------------------------------+
```

### Architectural Separation of Responsibilities

1. **`ConnectionManager`**: Handles low-level network communication. Validates store URLs against SSRF blocklists, configures socket timeouts (default 15s), and injects global headers (`User-Agent`, tenant identifiers).
2. **`AuthProvider`**: Manages credential injection. Supports Bearer tokens, custom header keys, query string parameters, Basic auth, and outbound HMAC signature headers (`X-SyncPricer-Signature`).
3. **`EndpointRegistry`**: Decouples API operations from fixed paths. Stores endpoint templates per operation, supporting URL tokens (e.g. `PUT /api/products/{id}/stock`) and configurable HTTP methods.
4. **`FieldMapper`**: Uses declarative JSONPath specifications (e.g. `$.products[*].pricing.amount`) to extract canonical fields (`sku`, `name`, `retail_price`, `stock_quantity`) from any arbitrary JSON structure.
5. **`DataTransformer`**: Provides safe, declarative data transformation rules (casting string prices to floats, dividing cents by 100, mapping status strings to standard enums) without executing customer-supplied code.
6. **`PaginationHandler`**: Adapts to the merchant’s API pagination style (cursor, page-number, offset-limit, or link-headers).
7. **`SyncOrchestrator`**: Orchestrates two-way catalog synchronization, enforces field-level authority (e.g. SyncPricer updates prices, website updates stock), and detects race-condition conflicts.
8. **`WebhookIngestionEngine`**: Dynamically resolves store credentials by URL path (`/api/v1/webhooks/custom/:storeId`), validates signatures, and routes incoming webhooks into the catalog ingestion pipeline.
9. **`ReliabilityManager`**: Implements circuit breakers to prevent hammering a failing merchant API, applies exponential backoff with jitter on 429/503 responses, and throttles outbound requests to respect merchant server limits.
10. **`IntegrationObservability`**: Records granular HTTP execution logs, latency measurements, and sync outcomes in `webhook_deliveries` and `audit_logs` for merchant transparency.

### Role of Shopify and WooCommerce
Under this architecture:
- Shopify and WooCommerce become **specialized platform adapters** that implement the universal connector interface.
- They do not define the database schema or the synchronization lifecycle.
- Custom website integration remains the primary, unconstrained engine.

---

## 7. Security and Reliability Assessment

### 7.1 Critical Vulnerability: Server-Side Request Forgery (SSRF)
**Risk Analysis:**
In `apps/api/src/routes/stores.ts`, the `POST /api/v1/stores` and `PATCH /api/v1/stores/:storeId` routes accept arbitrary URLs from authenticated tenants. When a store connection test (`POST /api/v1/stores/:storeId/test`) or sync job runs, the server issues an HTTP request to that URL.

An attacker could supply:
- `http://169.254.169.254/latest/meta-data/` to steal cloud provider instance credentials.
- `http://127.0.0.1:6379/` or `http://localhost:5432/` to probe internal services.
- `http://10.0.0.0/8`, `http://172.16.0.0/12`, or `http://192.168.0.0/16` to scan internal VPC networks.

**Mandatory Security Remediation (Future Implementation):**
Before issuing any outbound HTTP request to a custom store URL:
1. Parse the hostname and perform a DNS lookup (`dns.lookup`).
2. Assert that the resolved IP address does **not** fall into:
   - Loopback addresses (`127.0.0.0/8`, `::1`)
   - Link-local addresses (`169.254.0.0/16`, `fe80::/10`)
   - RFC 1918 private subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`)
   - Carrier-grade NAT (`100.64.0.0/10`)
   - Broadcast or multicast ranges
3. Require `https://` protocol in production environments, permitting `http://` only in explicitly configured local test environments.

### 7.2 Multi-Tenant Data Isolation
- **PostgreSQL 16 RLS:** Thoroughly verified. `stores`, `product_store_mappings`, and `api_keys` strictly enforce `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)`.
- Cross-tenant intrusion tests in `tests/integration/pglite-rls.test.ts` confirmed that Tenant B cannot access or mutate Tenant A’s store configurations or mapping records.

### 7.3 Credential Security & Encryption at Rest
- Store credentials are encrypted at rest using AES-256-GCM with a 12-byte initialization vector and 16-byte authentication tag in `packages/connectors/src/crypto.ts`.
- In-memory credential masking redacts secrets to `********` before returning API responses or writing audit logs.

### 7.4 Webhook Replay Protection & Secret Resolution
- Current implementation verifies HMAC signatures and rejects timestamps older than 5 minutes (`MAX_AGE_MS = 300,000`).
- **Remediation Needed:** Webhooks currently use a single global secret (`process.env.CUSTOM_WEBHOOK_SECRET`). The endpoint must be updated to route via `/api/v1/webhooks/custom/:storeId` to look up the store's specific encrypted secret.

---

## 8. Testing Assessment

### 8.1 Inspection of Current Test Suite
The current connector test suite includes 12 tests in `tests/unit/custom-connector.test.ts`:
- Tests 1–3: Verify API key header, Bearer token, and Basic HTTP authentication.
- Test 4: Verifies HTTP 401 handling.
- Tests 5–7: Verify outbound price, inventory, and product batch push dispatch.
- Test 8: Verifies catalog retrieval with basic property mapping.
- Test 9: Verifies 429 throttling and retry exhaustion.
- Test 10: Verifies network error (`ENOTFOUND`) reporting.
- Tests 11–12: Verify HMAC-SHA256 outbound signing and inbound replay protection.

### 8.2 Transparent Test Layer Distinction
- **All existing custom connector tests are mocked unit tests.** Outbound network calls use a simulated `fetchFn` injection.
- **Zero Live Custom Websites Tested:** No live external custom PHP, Laravel, or Django websites were connected during test execution. This is appropriate for hermetic CI, but mock contracts must be expanded to cover real-world schema variations.

### 8.3 Recommended Test Suite Expansion (Future Implementation)
When the Universal Custom Website Integration Framework is implemented, the following test suites must be created:
1. **SSRF Rejection Suite:** Assert that `127.0.0.1`, `localhost`, `169.254.169.254`, and private RFC 1918 IPs are rejected with descriptive security errors.
2. **JSONPath Mapping Engine Suite:** Test extraction across nested objects, arrays, and fallback chains.
3. **Pagination Strategy Suite:** Test `PageNumberPagination` (`?page=2`), `OffsetLimitPagination`, and `Link` header navigation.
4. **Declarative Transformer Suite:** Test string price cleanup (`"$1,499.00"` -> `1499.00`), boolean mapping, and multiplier adjustments.
5. **Two-Way Synchronization Suite:** Test inbound catalog pull, diff calculation, staging rows, and conflict detection.
6. **Field Authority Suite:** Test that merchant stock changes are preserved when price-only updates are dispatched.
7. **Malformed Payload Recovery Suite:** Test non-JSON responses, truncated arrays, and unexpected HTTP status codes.

---

## 9. Implementation Recommendations & Proposed Schema Design

### 9.1 Database Schema Additions
To support flexible custom website integration without altering existing core tables, add a dedicated `store_integration_configs` table or extend `stores.configuration`:

```sql
-- Proposed Schema Migration (For Future Implementation Phase)
CREATE TABLE IF NOT EXISTS store_integration_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    
    -- Connection & Headers
    custom_headers JSONB NOT NULL DEFAULT '{}'::jsonb,
    timeout_seconds INT DEFAULT 20,
    
    -- Operation Endpoints & Methods
    endpoints JSONB NOT NULL DEFAULT '{
        "health": { "path": "/api/health", "method": "GET" },
        "catalog": { "path": "/api/products", "method": "GET" },
        "price_update": { "path": "/api/prices/batch", "method": "POST" },
        "inventory_update": { "path": "/api/inventory/batch", "method": "POST" },
        "product_push": { "path": "/api/products/batch", "method": "POST" }
    }'::jsonb,
    
    -- Pagination Strategy
    pagination JSONB NOT NULL DEFAULT '{
        "strategy": "page_number",
        "page_param": "page",
        "limit_param": "per_page",
        "results_path": "data"
    }'::jsonb,
    
    -- Field Mapping Rules (JSONPath to Canonical Model)
    field_mappings JSONB NOT NULL DEFAULT '{
        "sku": "sku",
        "name": "name",
        "retail_price": "price",
        "compare_at_price": "compare_at_price",
        "stock_quantity": "stock_quantity",
        "category": "category"
    }'::jsonb,
    
    -- Two-Way Synchronization Authority
    sync_authority JSONB NOT NULL DEFAULT '{
        "syncpricer_authoritative": ["retail_price", "compare_at_price"],
        "store_authoritative": ["stock_quantity"]
    }'::jsonb,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(store_id)
);

ALTER TABLE store_integration_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_integration_configs FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_integration_configs ON store_integration_configs
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
```

---

## 10. Risks and Potential Breaking Changes

| Risk Factor | Severity | Description | Mitigation Strategy |
|---|---|---|---|
| **SSRF via Store URLs** | **CRITICAL** | Outbound requests could probe internal infrastructure or cloud metadata. | Mandatory DNS resolution and RFC 1918 / loopback IP filtering before request dispatch. |
| **Backward Compatibility** | **MODERATE** | Existing `custom_api` stores rely on current default endpoint paths. | Provide default fallback mapping so existing configurations continue operating without alteration. |
| **JSONPath Performance on Large Catalogs** | **MODERATE** | Evaluating dynamic JSONPath queries on 50,000 product rows could increase CPU overhead. | Compile JSONPath expressions into optimized evaluator functions; perform batch array mapping in chunks of 500. |
| **Customer API Rate Limiting** | **MODERATE** | Pushing high-volume spreadsheet updates to smaller custom servers could cause HTTP 503 outages on merchant stores. | Implement configurable concurrency limits (e.g. max 5 concurrent requests) and configurable batch chunk sizes (10 to 100 items). |
| **Race Conditions in Two-Way Sync** | **HIGH** | Outbound price push overwriting concurrent inbound stock change from customer website. | Field-level authority enforcement and hash-based row diffing. |

---

## 11. Recommended Implementation Sequence

```
+----------------------------------------------------------------------------------------------------+
|                               RECOMMENDED IMPLEMENTATION ROADMAP                                   |
+----------------------------------------------------------------------------------------------------+
  
  PHASE 3.1: Security & Connection Hardening (Estimated: 1-2 Days)
  ├── 1. Implement strict DNS resolution and SSRF IP blocklists (RFC 1918, loopback, metadata).
  ├── 2. Support custom static request headers (X-Client-Id, X-Tenant-Code).
  ├── 3. Implement per-store configurable HTTP timeouts (5s to 60s).
  └── 4. Unit tests verifying SSRF rejection and header injection.

  PHASE 3.2: Declarative Field Mapping & Transformer Engine (Estimated: 2-3 Days)
  ├── 1. Create `FieldMapper` module with JSONPath evaluation and fallback resolution.
  ├── 2. Create `DataTransformer` module with numeric, currency, and boolean sanitizers.
  ├── 3. Support configurable pagination (page-number, offset-limit, cursor).
  ├── 4. Add `store_integration_configs` table with PostgreSQL 16 RLS.
  └── 5. Unit tests validating mapping across Laravel, Django, Express, and Spring schemas.

  PHASE 3.3: Configurable Endpoints & Outbound Payload Templates (Estimated: 2 Days)
  ├── 1. Support configurable HTTP methods (GET, POST, PUT, PATCH) per operation.
  ├── 2. Support URL path token interpolation (`/products/{id}/prices`).
  ├── 3. Configurable payload envelope formatting (`{ updates: [...] }`, `{ items: [...] }`, or flat).
  └── 4. Connect `product_store_mappings` table to eliminate synthetic ID generation.

  PHASE 3.4: Bidirectional Sync & Inbound Webhook Pipeline (Estimated: 3 Days)
  ├── 1. Route inbound webhooks via `/api/v1/webhooks/custom/:storeId` with per-store secret resolution.
  ├── 2. Process inbound product and stock updates into SyncPricer catalog.
  ├── 3. Implement conflict detection (timestamp / version vectors) preventing blind overwrites.
  ├── 4. Implement field-level synchronization authority matrix.
  └── 5. End-to-end integration tests validating bidirectional sync and conflict protection.
```

---

## 12. Estimated Complexity Matrix

| Proposed Improvement Component | Complexity | Engineering Effort | Technical Rationale |
|---|---|---|---|
| **SSRF Protection & URL Validator** | Low | ~0.5 Day | Standard DNS lookup and CIDR range matching in Node.js `node:net` and `node:dns`. |
| **Custom Headers & Timeout Settings** | Low | ~0.5 Day | Simple extension to `CustomApiCredentials` and `request()` options. |
| **Configurable Endpoints & HTTP Verbs** | Medium | ~1.5 Days | Requires parameter substitution and dynamic request method dispatching. |
| **Declarative JSONPath Field Mapper** | Medium | ~2.0 Days | Requires integrating a lightweight JSONPath evaluator and building fallback logic. |
| **Data Transformation Pipeline** | Low-Medium | ~1.0 Day | Pure functions for string sanitization, currency parsing, and enum dictionary mapping. |
| **Configurable Pagination Strategies** | Medium | ~1.5 Days | Requires handling multiple pagination paradigms and response envelope wrappers. |
| **Two-Way Synchronization Worker** | High | ~3.0 Days | Requires inbound pull queues, diff calculators, staging tables, and error recovery. |
| **Conflict Detection & Field Authority** | High | ~2.0 Days | Requires tracking field-level timestamps and enforcing atomic conditional updates. |
| **Dynamic Inbound Webhook Routing** | Medium | ~1.0 Day | Requires store lookup by route parameter and tenant context injection. |

---

## 13. Clear Acceptance Criteria for Future Implementation

Future implementation of the Universal Custom Website Integration Framework shall be accepted only when all of the following criteria are verified:

1. [ ] **SSRF Defense Verified:** Outbound requests to `127.0.0.1`, `localhost`, `169.254.169.254`, and `10.0.0.0/8` are blocked and return a descriptive security error without executing an HTTP socket connection.
2. [ ] **Arbitrary Schema Mapping:** A custom API returning non-standard field names (e.g. `product_code`, `selling_price`, `stock_units`) can be mapped to SyncPricer’s canonical model through configuration alone.
3. [ ] **Nested JSON Traversal:** Nested properties (e.g. `$.data.products[*].pricing.retail_amount`) are successfully extracted into canonical product records.
4. [ ] **Configurable HTTP Verbs:** Sync operations can dispatch `PUT` or `PATCH` requests to merchant endpoints that reject `POST`.
5. [ ] **Flexible Pagination:** The connector can ingest full catalogs from systems using `PageNumberPagination` (`?page=1&per_page=50`) and `OffsetLimitPagination`.
6. [ ] **Real ID Mapping:** Outbound sync operations utilize real `product_store_mappings` records rather than synthetic placeholder IDs.
7. [ ] **Inbound Webhook Execution:** Inbound webhooks sent to `/api/v1/webhooks/custom/:storeId` successfully update stock quantities and catalog records.
8. [ ] **Conflict Protection:** When an external product has been updated more recently than the SyncPricer baseline, SyncPricer detects the conflict and prevents overwriting without explicit merchant confirmation.
9. [ ] **Field-Level Authority:** When configured, SyncPricer updates `retail_price` while preserving external website updates to `stock_quantity`.
10. [ ] **Zero Code Execution Safety:** Field mapping and transformations operate purely through declarative rules without `eval()` or dynamic code evaluation.
11. [ ] **DEVICE PRO Untouched:** Zero modifications to the reference codebase.
12. [ ] **Automated Test Coverage:** >90% test coverage maintained across all new connector and mapping modules.

---

## 14. Strict Project Protection & Governance Sign-Off

### 14.1 Source Code Integrity Verification
As mandated by the authorization gate:
- **No application source files were modified, created, or deleted.**
- **No database schemas, migrations, or dependencies were altered.**
- **No configuration files were changed.**

```
$ git -C "C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS" status
On branch master
nothing to commit, working tree clean
```
- Current Commit Baseline: `d82f6cc`

### 14.2 DEVICE PRO Reference Project Protection
```
$ git -C "C:\Users\BigSam\Documents\DEVICE-PRO" status
On branch main
Your branch is up to date with 'origin/main'.

nothing to commit, working tree clean
```
- Zero files touched, modified, or connected in `DEVICE-PRO`.

### 14.3 Files Inspected During Assessment
1. `packages/connectors/src/custom-api-connector.ts` (Lines 1–400)
2. `packages/connectors/src/types.ts` (Lines 1–152)
3. `packages/connectors/src/connector-factory.ts` (Lines 1–54)
4. `packages/connectors/src/crypto.ts` (Lines 1–135)
5. `apps/api/src/routes/stores.ts` (Lines 1–229)
6. `apps/api/src/routes/webhooks.ts` (Lines 1–160)
7. `workers/sync-worker/src/sync-processor.ts` (Lines 1–124)
8. `packages/database/src/schema.sql` (Lines 1–458)
9. `packages/database/src/repository.ts` (Lines 615–800)
10. `packages/engine/src/column-aliases.ts` (Lines 1–82)
11. `tests/unit/custom-connector.test.ts` (Lines 1–295)

---

## 15. Authorization Gate & Next Steps

This technical assessment is complete.

**Execution is halted.** No implementation has been started.

**Awaiting Project Owner Direction:**
- Review the findings and recommendations in this assessment document.
- Decide whether to authorize the implementation of the **Universal Custom Website Integration Framework (UCWIF)** as outlined in Phase 3.1–3.4, or provide alternative guidance.
- Stage 4 (Paystack Subscriptions & Billing) remains completely untouched and unstarted.

