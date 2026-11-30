# SYNCPRICER: PHASE 3.2 SOURCE INSPECTION AND ARCHITECTURE BASELINE REPORT
## Declarative Field Mapping and Transformer Engine

**Document ID:** `SP-INSPECT-PHASE-3-2`  
**Target Repository:** `NEW-SAAS` (SyncPricer Platform)  
**Inspection Date:** November 18, 2026 (Final Targeted Owner Correction Revision)  
**Inspected Git Commit:** `b0ec9d6fed9b54622f73f50ec9b531257a96545d`  
**Reference Codebase:** `DEVICE-PRO` (`afabd77`) — Strictly Read-Only  
**Status:** ARCHITECTURAL REVISION COMPLETE — STRICTLY PLANNING ONLY (NO CODE IMPLEMENTATION)

---

## 1. Executive Summary

In accordance with owner authorization and technical review directives, an exhaustive source code inspection was conducted across the SyncPricer platform (`NEW-SAAS`) to establish the architectural foundation for **Phase 3.2: Declarative Field Mapping and Transformer Engine**.

The inspection verified:
1. **Repository Baseline:** The codebase is on branch `master` at commit `b0ec9d6`. The working tree contains zero application code modifications; only documentation files are present. All Phase 3.1 security controls and TypeScript diagnostic corrections are independently accepted.
2. **Pre-Phase 3.2 Test Baseline (VERIFIED FACT):** The reported 179/179 passing automated tests represent the verified baseline integrity of the platform following Phase 3.1 acceptance; they do **not** represent Phase 3.2 implementation testing.
3. **Tracked TypeScript Diagnostics (VERIFIED FACT):** The 28 TypeScript diagnostics across 10 non-Phase 3.1 files identified during previous audits remain tracked in the project technical record. They are accounted for separately under two-tier acceptance criteria (`AC-3.2-01A` for Phase 3.2 zero new diagnostics, `AC-3.2-01B` for monorepo baseline tracking).
4. **Current Custom Connector Limitations:** The existing `CustomApiConnector` (`packages/connectors/src/custom-api-connector.ts`) is hardcoded to rigid SyncPricer-specific payload structures (`{ updates: [...] }`), hardcoded property lookups (`item.price || item.retailPrice`), single pseudo-variant creation, and fixed pagination query parameters. It cannot integrate arbitrary merchant ecommerce backends (Laravel, Django, Express, Spring, etc.) without requiring merchants to rewrite their APIs.
5. **Supported JSON Structure Scope:** Compatibility is guaranteed for **supported JSON catalog structures** that can be represented using documented path extraction syntax, mapping rules, and transformation operators. Non-JSON formats (XML, SOAP, EDI), arbitrary parent-child graphs beyond 5 levels, dynamic runtime code execution, and unstructured scraping are out of scope.
6. **Primary Outbound Field Allowlist via Typed Storefront DTO:** Source inspection revealed that `ProductPushItem` exposes `costPrice?: number;` and canonical products include nested JSONB `specifications` and `custom_fields`. Outbound storefront payloads must be constructed via an explicit, typed `StorefrontProductDto` (`STOREFRONT_PERMITTED_FIELDS`). Object spread (`...source`) is strictly prohibited. Internal wholesale costs (`cost_price`, `costPrice`, supplier IDs, margins) are dropped by construction.
7. **Hardened Recursive Nested Property Sanitizer, Exact JSON Byte Accounting & Dense Descriptor Array Security:**
   - Intermediate dictionaries are instantiated with `Object.create(null)` and maintain a null prototype throughout the security boundary (`NullProtoJsonObject`), eliminating `Object.prototype` inheritance.
   - All `any` types are strictly eliminated from sanitizer contracts, return types, and intermediate variables.
   - **Defensive Object & Array Security:**
     * Objects must have prototype `null` or `Object.prototype`; arrays must have prototype `Array.prototype`. Custom prototypes or class instances throw `UNSUPPORTED_DATA_TYPE`.
     * **Sparse arrays are strictly rejected:** Every index `0 <= idx < arr.length` must have its own enumerable data property descriptor (`Object.getOwnPropertyDescriptor(arr, String(idx))`). Missing descriptors (sparse holes) throw `UNSUPPORTED_DATA_TYPE`.
     * Accessor descriptors (getters/setters) and non-enumerable properties throw `UNSUPPORTED_DATA_TYPE` on both objects and arrays.
     * Values are read strictly from verified `descriptor.value` — never via `arr[idx]` or `obj[key]` — preventing inherited `Array.prototype` or `Object.prototype` getters from executing.
     * Symbol property keys (`Object.getOwnPropertySymbols(node)`) and non-canonical/named array properties (`Object.getOwnPropertyNames(arr)`) strictly throw `UNSUPPORTED_DATA_TYPE`.
   - Prohibited prototype keys (`__proto__`, `constructor`, `prototype`) strictly throw `PROTOTYPE_POLLUTION_ATTEMPT`.
   - Arrays exceeding 50 elements throw `ARRAY_LIMIT_EXCEEDED` (never truncated); multidimensional arrays throw `MULTIDIMENSIONAL_ARRAY_PROHIBITED`.
   - **Exact JSON Byte Accounting ($\le 65,536$ bytes):** Exact JSON serialization semantics are defined for every supported value (`null`, `boolean`, finite `number` with `-0 -> 0` and ECMA-262 ASCII length, JSON-escaped UTF-8 `string` with unpaired surrogates rejected, `JsonArray`, `NullProtoJsonObject`). Scoped incremental tracking (`ancestorBytes + localBytes`) enforces the 64 KB limit without double-counting nested nodes; omitted properties and empty child structures contribute exactly **0 bytes**. Unit tests verify `exactSerializedBytes === Buffer.byteLength(JSON.stringify(sanitized), 'utf8')`.
   - Cyclic references in objects or arrays strictly throw `CYCLIC_REFERENCE_DETECTED`.
8. **Secondary Defense-in-Depth via Tokenized & Compound `FinancialKeyMatcher`:**
   - Replaces unrestricted substring matching across collapsed strings with a deterministic 4-stage tokenization and boundary-aware compound detection algorithm.
   - Splits path segments and tokenizes across `camelCase`, `PascalCase`, acronyms (`COGSAmount`), and delimiters without merging across delimiters (preventing cross-delimiter false positives like `eco_storage`, `iceland_edition`, and `eco_gs_rating`).
   - Within concatenated tokens, checks strong unambiguous compound financial stems (`wholesale`, `supplier`, `margin`, `markup`, `purchase`, `buyprice`, `buyingprice`, `costprice`, `landedcost`, `unitcost`) **before** iterative boundary exemption stripping, preventing overlapping terms (`accostprice`) or repeated occurrences (`costumecostumecost`) from being hidden.
9. **Shared Locale-Aware Monetary Parser, Canonical Currency Validation & Explicit Zero/Error Semantics:**
   - `LocaleAwareMonetaryParser` executes numeric and price parsing across `validateRetailPrice()`, `validateCompareAtPrice()`, and `parse_price`.
   - **Currency Identity Policy (Parsing Hint Only):** Currency markers are used strictly as validation and stripping hints; `parse()` returns a pure finite 2-decimal `number` and does not preserve or return currency identity. Currency identity is managed separately via store configuration or dedicated `currency` fields.
   - When `options.currencySymbol` is explicitly supplied (`Object.prototype.hasOwnProperty.call(options, 'currencySymbol')`), `validateConfiguredCurrencySymbol(rawMarker: unknown)` validates runtime type (`typeof === 'string'`) before `.trim()`, rejecting `null`, explicitly supplied `undefined`, numbers, booleans, arrays, objects, empty/whitespace-only strings, and unsupported markers with `INVALID_CONFIGURATION`. Non-empty strings are validated against canonical `SUPPORTED_CURRENCY_SYMBOLS` and `SUPPORTED_CURRENCY_CODES`. Unsupported, duplicated, conflicting, and misplaced/embedded input markers throw `INVALID_NUMERIC_VALUE`.
   - Complete input validation rejects malformed separators (`..`, `,,`, `,.`) and trailing characters.
   - Missing required retail prices throw `MISSING_REQUIRED_VALUE`; invalid strings, `NaN`, and `Infinity` throw `INVALID_NUMERIC_VALUE`; negatives throw `NEGATIVE_PRICE_PROHIBITED`; ambiguous formats (`"1,250"`, `"1.250"`) throw `AMBIGUOUS_NUMERIC_FORMAT`; explicitly supplied legitimate zero (`0`, `-0`, `"0"`, `"$0.00"`) is preserved as `0`.
   - `validateCompareAtPrice()`: Optional absence returns `null`; supplied invalid/negative/ambiguous values throw their specified error codes; legitimate zero is preserved as `0`.
   - `validateStockQuantity()`: Missing values throw `MISSING_REQUIRED_VALUE`; legitimate zero (`0`, `-0`, `"0"`) is preserved as `0`; pure integers and strict 3-digit groupings (`"1,000"`, `"1 000"`) pass; malformed groupings (`"1,2"`, `"1,2,3"`), fractions (`"45.8"`, `12.5`), negatives, non-safe integers, and values $> 2,147,483,647$ throw `INVALID_NUMERIC_VALUE`.
10. **Unified Stock Threshold Validation & Precedence Hierarchy:**
    - `StorefrontDtoBuilder.validateLowStockThreshold()` validates a finite non-negative integer $\le 10,000$ (default `5`; invalid throws `INVALID_CONFIGURATION`).
    - Physical Reality Rule: `stockQuantity === 0` always yields `'out_of_stock'`.
    - External Status Rule: when `stockQuantity > 0`, explicit valid canonical status (`'in_stock'`, `'low_stock'`, `'out_of_stock'`) takes precedence (preserving administrative holds).
    - Derivation Fallback: `stockQuantity > lowStockThreshold ? 'in_stock' : 'low_stock'`.
    - Backorder permission is stored separately in `specifications.backorder_allowed = true`, while `stockQuantity` remains actual on-hand stock ($= 0$).
11. **Single Mandatory RE2 Deployment Target:** Native Google RE2 (`re2` `^1.21.4`) on Node 20/22 LTS across Linux/macOS/Windows; eager startup check halts on failure (`RE2_NATIVE_INITIALIZATION_FAILED`); V8 `RegExp` fallback strictly prohibited; input $> 1,024$ chars throws `INPUT_LENGTH_EXCEEDED`; static AST rejects ReDoS patterns (`REDOS_PATTERN_VULNERABILITY`).
12. **Composite Foreign Key Database Tenant Isolation:** `store_field_mappings` references `stores` via `(tenant_id, store_id) REFERENCES stores(tenant_id, id) ON DELETE CASCADE`, backed by idempotent `UNIQUE (tenant_id, id)` on `stores`.
13. **Database-Enforced Single Active Version, Row-Locking & Fresh Transaction Retries:** PostgreSQL partial unique index (`WHERE is_active = TRUE`) + `FOR UPDATE` store row lock + explicit `ROLLBACK` and fresh transaction retry on `23505` with `HTTP 409 Conflict` fallback. Historical versions remain immutable.
14. **Canonical Stock Status Contract & Exact Backorder Normalization:** Stock statuses strictly align with the canonical 3-state enum; future replenishment quantities are excluded from on-hand stock.
15. **Type Safety & Strict Validation Boundaries:** Zero `any` in mapping contracts; explicit runtime validation boundaries enforced.
16. **Deterministic Complexity Guarantees & Calibrated Benchmarking:** Asserts algorithmic complexity bounds ($\mathcal{O}(D)$, $\mathcal{O}(P+B)$, $\mathcal{O}(N)$, $\mathcal{O}(R \cdot F)$) relative to calibrated hardware baseline runs.
17. **Separation Covenant (VERIFIED FACT):** `DEVICE-PRO` remains 100% untouched on `main` at `afabd77`.

---

## 2. Git Working Tree and Baseline Verification

### 2.1 SyncPricer Repository (`NEW-SAAS`)
* **Path:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`
* **Current Branch:** `master`
* **HEAD Commit:** `b0ec9d6fed9b54622f73f50ec9b531257a96545d`
* **Commit Subject:** `fix(types): resolve reported TypeScript diagnostics and align module resolution`
* **Working Tree State:** Clean of application code changes (untracked documentation files exist under `docs/` and reports under `PROJECT 001/reports/`).
* **Test Suite Status (Baseline):** 179/179 automated tests passing across 11 test suites with 87.81% statement coverage. This verifies the existing health of the platform prior to Phase 3.2 code implementation.
* **Tracked Technical Record (Diagnostics):** 28 TypeScript diagnostics across 10 non-Phase 3.1 files remain tracked in the project technical record.

### 2.2 Reference Repository (`DEVICE-PRO`)
* **Path:** `C:\Users\BigSam\Documents\DEVICE-PRO`
* **Current Branch:** `main`
* **HEAD Commit:** `afabd77`
* **Integrity:** Up to date with `origin/main`, clean working tree, zero modifications.

---

## 3. Architecture Documentation Review

### 3.1 `INDEPENDENT_SAAS_PRODUCT_ARCHITECTURE.md` (Stage 1)
* **Strategic Mandate:** SyncPricer is an independent, multi-tenant B2B SaaS platform designed to automate bulk pricing and catalog management for multichannel merchants.
* **Separation Covenant (§1.1):** Zero coupling to DEVICE-PRO across network, runtime, database, file system, authentication, and payments.
* **Core Pipeline (§2):** Event-driven worker architecture separating edge security, core catalog APIs, background BullMQ processing, and outbound store connectors.

### 3.2 `SAAS_ECOMMERCE_INTEGRATION_ARCHITECTURE.md` (Stage 1)
* **Universal Connector Adapter Pattern (§1):** Defines the standard `IEcommerceConnector` contract implemented by `WooCommerceConnector`, `ShopifyConnector`, and `CustomApiConnector`.
* **Primary Citizen Rule:** Custom ecommerce REST integration is the core product priority. Hosted platforms (Shopify, WooCommerce) are secondary platform adapters that must not dictate internal product schemas.

### 3.3 `STAGE_3_CUSTOM_WEBSITE_FIRST_ASSESSMENT.md` (Stage 3)
* **Assessment Finding (§1.2):** Custom ecommerce merchants require an automated integration framework adapting SyncPricer to their API schema.
* **Roadmap Phasing (§11):**
  - *Phase 3.1:* Security & Connection Hardening (Completed & Accepted).
  - *Phase 3.2:* Declarative Field Mapping & Transformer Engine (Current Scope).
  - *Phase 3.3:* Configurable Endpoints & Outbound Payload Templates (Scheduled Next).
  - *Phase 3.4:* Bidirectional Sync & Inbound Webhook Pipeline (Scheduled Subsequent).

---

## 4. Current Source Code Analysis & Capability Audit

### 4.1 Custom Connector (`packages/connectors/src/custom-api-connector.ts`)

| Component / Method | Lines | Verified Implementation | Architectural Limitation |
| :--- | :---: | :--- | :--- |
| **Authentication & Headers** | 47–88 | Bearer token, API Key header (`X-API-Key`), Basic Auth over TLS; injects sanitized `customHeaders`. | Static headers only. Cannot dynamically interpolate auth values into query parameters or bodies. |
| **Connection Health** | 129–153 | Probes `endpoints.health` (default `/health`), measures latency, catches 401/network errors. | Hardcoded JSON response property extraction (`data?.name`). |
| **Catalog Fetching (`fetchCatalog`)** | 158–191 | Requests `endpoints.catalog` (default `/api/products`), extracts array from `res`, `res.data`, or `res.products`. | Hardcoded field lookup: `item.price \|\| item.retailPrice`, `item.stockQuantity \|\| item.quantity`. No nested JSONPath support. Collapses all items into a single pseudo-variant. Fixed cursor pagination. |
| **Price Push (`batchPushPrices`)** | 196–248 | Pushes batches to `endpoints.priceUpdate` (default `/api/prices/bulk-update`). | Enforces rigid payload wrapper: `{ updates: [{ sku, externalProductId, externalVariantId, price, compareAtPrice }] }`. Fixed `POST` method. |
| **Stock Push (`batchPushInventory`)** | 253–304 | Pushes batches to `endpoints.inventoryUpdate` (default `/api/inventory/bulk-update`). | Enforces rigid payload wrapper: `{ updates: [{ sku, externalProductId, stockQuantity, stockStatus }] }`. Fixed `POST` method. |
| **Product Push (`batchPushProducts`)** | 309–347 | Pushes batches to `endpoints.products` (default `/api/products/batch`). | Enforces rigid payload wrapper: `{ products: [...] }`. Exposes `costPrice` in outbound payload. Fixed `POST` method. |
| **Webhook Verification** | 352–415 | HMAC-SHA256 signature verification with 5-minute replay tolerance. | Secure and robust, but payload is discarded by route handler. |

---

## 5. Existing Functionality Identified for Reuse

The SyncPricer codebase contains robust transformation and validation modules in `packages/engine/src/`:

1. **`packages/engine/src/validators.ts`:**
   * `parsePrice(val)`: Safely parses multi-currency price strings, validates finite positive bounds, and rejects negative numbers. Must be unified under `LocaleAwareMonetaryParser` with strict error propagation (preserving legitimate zero while rejecting missing or invalid inputs).
   * `parseStock(val)`: Parses integer quantities, rejecting non-integer strings and negative values.
   * `parseStockStatus(rawStatus, quantity)`: Resolves raw text and quantity thresholds into canonical `'in_stock' | 'low_stock' | 'out_of_stock'`.
2. **`packages/engine/src/sanitizer.ts`:**
   * `normalizeSku(rawSku)`: Trims whitespace, strips unprintable ASCII control characters (`< 0x20`), and converts to uppercase for reliable deduplication.
   * `cleanCellValue(val)`: Extracts primitives from complex objects, formula results, and dates.
   * `sanitizeCellText(val)`: Neutralizes XSS script tags and OWASP formula injection characters.
3. **`packages/engine/src/column-aliases.ts`:**
   * `COLUMN_ALIASES`: Dictionary containing over 80 standard aliases across 12 product fields. Combined with recursive JSON tree walking, path scoring, and mandatory merchant approval gates in Phase 3.2.
4. **`packages/connectors/src/security/` (Phase 3.1 Hardening):**
   * `SecureHttpClient`, `validateAndSanitizeHeaders`, `TimeoutBudget`: All Phase 3.2 preview calls route exclusively through these hardened Phase 3.1 controls.

---

## 6. Architectural Dependencies Across Phases

```mermaid
flowchart TD
    subgraph Phase_3_1 ["Phase 3.1: Security & Transport (ACCEPTED)"]
        P31_SSRF["SSRF & IP Range Validation"]
        P31_DNS["DNS Pinning & Rebinding Defense"]
        P31_REDIRECT["Fail-Safe Header & Body Redirect Stripping"]
        P31_TIMEOUT["Response & Deadline Budgets (responseMs)"]
        P31_CRYPTO["AES-256-GCM Credential Encryption"]
    end

    subgraph Phase_3_2 ["Phase 3.2: Mapping & Transformations (CURRENT SCOPE)"]
        P32_MAP["Declarative Field Mapping Config"]
        P32_PATH["Safe JSON Path Extractor (Prototype Defended)"]
        P32_PARSER["Shared LocaleAwareMonetaryParser (Canonical Markers / Hint-Only)"]
        P32_TRANS["Pure Function Transformation Engine (Fail-Fast Numeric)"]
        P32_REDOS["Mandatory Native RE2 Engine (Linear O(N) / 1024 Char Rejection)"]
        P32_FIN["Typed StorefrontProductDto Primary Allowlist"]
        P32_SAN["Hardened NestedAttributeSanitizer (Exact Bytes / Dense Descriptor Arrays)"]
        P32_STEM["Tokenized & Compound FinancialKeyMatcher"]
        P32_VALID["Field-Level Schema Validation"]
        P32_PREVIEW["Dry-Run Preview API & Heuristic Scoring (Human Gate)"]
        P32_STORE["store_field_mappings Table (Composite FK & Partial Index)"]
    end

    subgraph Phase_3_3 ["Phase 3.3: Endpoint Templates & Outbound Envelopes (DEFERRED)"]
        P33_ENDPOINTS["Configurable HTTP Methods (GET, POST, PUT, PATCH)"]
        P33_ENVELOPE["Configurable Outbound Payload Templates & Wrappers"]
        P33_PAGINATE["Multi-Strategy Pagination (Page, Offset, Cursor)"]
        P33_URL_TOKENS["URL Path Token Interpolation (/products/{id})"]
        P33_TYPE_SPLIT["ProductPushItem Split (Storefront vs B2B Supplier)"]
    end

    subgraph Phase_3_4 ["Phase 3.4: Bidirectional Sync & Webhook Ingestion (DEFERRED)"]
        P34_WEBHOOK["Inbound Webhook Dispatcher & Processing"]
        P34_CONFLICT["Conflict Detection (Timestamp / Version Vectors)"]
        P34_AUTHORITY["Field-Level Sync Authority Matrix"]
        P34_DISPATCH["Outbound Webhook Worker"]
    end

    Phase_3_1 --> Phase_3_2
    Phase_3_2 --> Phase_3_3
    Phase_3_3 --> Phase_3_4
```

---

## 7. Inspection Findings and Gap Analysis

| Requirement | Current State | Phase 3.2 Final Design Solution |
| :--- | :--- | :--- |
| **Supported JSON Structures** | Hardcoded to `sku`, `title`, `price`, `stockQuantity`. | Declarative source-to-destination mapping dictionary (`FieldMappingRule`) supporting documented JSON path patterns. |
| **Nested JSON Structures** | Fails on nested properties (e.g. `data.items[].pricing.amount`). | `SafePathExtractor` supporting dot/bracket notation, array indexing, and prototype pollution defense (`__proto__`, `constructor`, `prototype` blocked). |
| **ReDoS Vulnerability** | Unaddressed. Post-hoc elapsed timing cannot stop event loop lock. | Mandatory native Google `RE2` linear-time engine (`re2` `^1.21.4`) + 1,024-character input length rejection (`INPUT_LENGTH_EXCEEDED`) + startup eager verification + static AST pattern validation. Native RegExp fallback prohibited. |
| **Outbound Financial Confidentiality** | `costPrice` exposed on `ProductPushItem`. Nested fields unprotected. | Typed `StorefrontProductDto` as primary allowlist + `NestedAttributeSanitizer` (`NullProtoJsonObject`) + 4-stage tokenized & boundary-aware compound `FinancialKeyMatcher` (checks unambiguous stems before exemption stripping; respects delimiter boundaries so `eco_storage` and `iceland_edition` are not falsely stripped). |
| **Storefront DTO Numeric & Currency Safety** | Coercions defaulting missing/invalid inputs to `0` violate fail-fast requirements. | Shared `LocaleAwareMonetaryParser` runtime-type-validating explicitly supplied `currencySymbol` (`typeof === 'string'` before `.trim()`, rejecting `null`, explicit `undefined`, numbers, booleans, arrays, objects, empty/whitespace strings, and unsupported markers with `INVALID_CONFIGURATION`), rejecting unsupported/duplicated/conflicting/misplaced input markers (`INVALID_NUMERIC_VALUE`), using markers strictly as parsing hints (returning pure `number`), preserving legitimate explicit zero (`0`, `-0`, `"0"`, `"$0.00"`), and failing fast on missing/invalid/negative/ambiguous inputs. Strict 3-digit stock grouping and bounds $\le 2,147,483,647$. |
| **Runtime Stock Status & Precedence**| Unchecked TypeScript casts could permit invalid status strings. | Runtime enum validation against `'in_stock' \| 'low_stock' \| 'out_of_stock'`. Precedence enforces physical reality (qty `0` $\implies$ `'out_of_stock'`). Explicit external holds preserved when qty $> 0$. Unified `validateLowStockThreshold` (`0..10,000`, default `5`, throws `INVALID_CONFIGURATION`). Backorders separated. |
| **Sanitizer Byte Accounting & Array Security** | Rough estimates; nested double-counting risk; sparse arrays and `arr[idx]` prototype getter risk. | Exact JSON serialization semantics for every value including numbers (`-0 -> 0`, scientific notation); zero-double-count incremental byte tracker ($\le 65,536$ B) where omitted properties/structures contribute 0 B; sparse arrays rejected; own enumerable data descriptors required on every index/key and read strictly via `descriptor.value` (never `arr[idx]`/`obj[key]`). |
| **Tenant Isolation** | Independent foreign keys on `tenant_id` and `store_id`. | Composite foreign key `FOREIGN KEY (tenant_id, store_id) REFERENCES stores(tenant_id, id) ON DELETE CASCADE` backed by idempotent `UNIQUE (tenant_id, id)`. |
| **Mapping Preview** | Non-existent. Merchants must test blindly. | Dry-run preview endpoint taking sample payload and returning transformed canonical product with execution trace. Suggestions require human approval. |
| **Concurrent Version Collisions**| Multiple versions could be activated simultaneously. | PostgreSQL partial unique index (`WHERE is_active = TRUE`) + `FOR UPDATE` store row locking + fresh transaction retry on `23505` with `HTTP 409 Conflict` fallback. |
| **Type Safety & Contracts** | Permissive `any` types in mapping rules and configs. | Replaced `any` with `unknown`, `JsonValue`, and `NullProtoJsonObject`. Runtime validation boundary enforced. |
| **TypeScript Acceptance** | Checklist claimed zero errors across whole monorepo. | Two-tier criteria: `AC-3.2-01A` (0 new diagnostics in P3.2 files) and `AC-3.2-01B` (monorepo 28 baseline diagnostics tracked separately). |

---

## 8. Verification and Compliance

* **Application Source Files Modified:** 0 (Inspection and documentation only).
* **Database Schemas / Migrations Executed:** 0.
* **Dependencies / Packages Modified:** 0.
* **DEVICE-PRO Modifications:** 0 (Untouched).
* **Baseline Automated Tests:** 179 passed / 0 failed (verified platform baseline).
* **Tracked Diagnostics:** 28 TypeScript diagnostics across 10 files tracked in project technical record.

**Sign-off:** Source code inspection complete, revised, and verified. Ready for final owner review.
