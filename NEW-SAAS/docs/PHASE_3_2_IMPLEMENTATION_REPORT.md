# SYNCPRICER: PHASE 3.2 IMPLEMENTATION REPORT

**Project:** SyncPricer  
**Phase:** 3.2 — Declarative Field Mapping and Transformer Engine  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Branch / Commit:** `master` @ `b0ec9d6fed9b54622f73f50ec9b531257a96545d`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`main` @ `afabd77` — clean, untouched)  
**Date:** November 19, 2026  
**Status:** COMPLETE & VERIFIED  

---

## 1. Executive Summary

Phase 3.2 delivers an enterprise-grade, security-hardened **Declarative Field Mapping and Transformer Engine** for SyncPricer. The engine enables tenant-specific, versioned schema translation between arbitrary supplier/vendor catalog structures (REST APIs, JSON feeds, webhooks) and SyncPricer's canonical storefront catalog, price update, and inventory models.

All implementation tasks were executed strictly in `NEW-SAAS` adhering to the specifications approved by the project owner in `PHASE_3_2_ARCHITECTURE_DESIGN.md`, `PHASE_3_2_IMPLEMENTATION_PLAN.md`, and `PHASE_3_2_TESTING_AND_ACCEPTANCE_CRITERIA.md`. The reference project `DEVICE-PRO` remained completely isolated and untouched.

Key verification highlights:
- **Test Suite:** **282 passed / 0 failed / 0 skipped** across 15 test suites with **82.67% line coverage** repository-wide.
- **TypeScript Health:** Exactly **28 baseline diagnostics** across 10 non-Phase 3.2 files; **0 diagnostics** in Phase 3.2 code (`AC-3.2-01A` satisfied).
- **Security Hardening:** Commercial confidentiality strictly enforced with zero `costPrice` transmission over outbound channels; prototype pollution defenses on objects and arrays; fail-closed Google RE2 ReDoS protection; dense own-descriptor array security; exact RFC 8259 byte accounting; and composite foreign key PostgreSQL 16 Row-Level Security (RLS) isolation.

---

## 2. Architecture & File Structure

The Phase 3.2 engine consists of the following components implemented in `NEW-SAAS`:

```
NEW-SAAS/
├── apps/
│   └── api/
│       └── src/
│           ├── routes/
│           │   └── mapping.ts                  # REST controller for mapping CRUD, preview & discovery
│           └── server.ts                       # Registered registerMappingRoutes(router, repository)
├── packages/
│   ├── connectors/
│   │   └── src/
│   │       ├── custom-api-connector.ts         # Outbound DTO projection & declarative inbound catalog fetch
│   │       ├── index.ts                        # Barrel export of mapping engine
│   │       └── mapping/
│   │           ├── index.ts                    # Module export barrel
│   │           ├── types.ts                    # Pure TypeScript type contracts (zero any, strict erasability)
│   │           ├── path-extractor.ts           # SafePathExtractor (dot, bracket, wildcard, fallback cascades)
│   │           ├── monetary-parser.ts          # LocaleAwareMonetaryParser (runtime validation, complete input)
│   │           ├── financial-key-matcher.ts    # 4-stage tokenization & compound financial matcher
│   │           ├── nested-attribute-sanitizer.ts # RFC 8259 exact byte accounting & dense array defense
│   │           ├── storefront-dto-builder.ts   # Typed allowlisted DTO construction (zero spread)
│   │           ├── redos-guard.ts              # Native RE2 ReDoS guard & static regex AST analysis
│   │           ├── transformer-operators.ts    # 14 pure bounded functional transformation operators
│   │           ├── mapping-validator.ts        # Schema, path, operator, and security validator
│   │           ├── field-mapper.ts             # Inbound catalog mapper & outbound projection engine
│   │           ├── schema-discovery.ts         # Heuristic path discovery with merchant approval gate
│   │           └── mapping-preview.ts          # Offline dry-run preview engine (0 network calls)
│   └── database/
│       └── src/
│           ├── schema.sql                      # DDL with uq_stores_tenant_id, store_field_mappings & RLS
│           ├── types.ts                        # StoreMappingType, StoreFieldMapping, CreateFieldMappingInput
│           ├── repository.ts                   # In-memory & PostgreSQL repository mapping methods
│           └── migrations/
│               └── 003_store_field_mappings.sql # Production migration for PostgreSQL 16
└── tests/
    ├── integration/
    │   ├── mapping-api-routes.test.ts          # End-to-end REST API tests for mapping endpoints
    │   └── store-field-mapping-repo.test.ts    # PGlite real PostgreSQL 16 RLS & composite FK tests
    └── unit/
        ├── custom-connector.test.ts            # Custom connector catalog mapping & costPrice isolation
        └── mapping/
            ├── path-extractor.test.ts          # Path extraction security & traversal tests
            ├── storefront-dto.test.ts          # DTO builder & fail-fast numeric validation
            ├── nested-sanitizer.test.ts        # Nested sanitizer & exact byte accounting
            ├── financial-key-matcher.test.ts   # Boundary-aware tokenization & compound matching
            ├── redos-guard.test.ts             # Native RE2 & static ReDoS pattern detection
            ├── transformer-operators.test.ts   # 14 pure transformation operators
            ├── custom-fixtures.test.ts         # Bagisto, Saleor, Express, Spring Boot real payloads
            └── schema-discovery-and-preview.test.ts # Discovery heuristics & dry-run preview
```

---

## 3. Core Component Implementation Details

### 3.1. Pure Type Contracts (`packages/connectors/src/mapping/types.ts`)
- Strict TypeScript types compatible with Node.js native execution (erasable syntax, no constructor parameter properties, zero `any`).
- Definitive `STOREFRONT_PERMITTED_FIELDS` tuple (15 fields).
- Immutable `StorefrontProductDto`, `StorefrontPriceUpdateDto`, and `StorefrontInventoryUpdateDto`.
- Explicit `TransformationError` with standardized `TransformationErrorCode` union containing all 24 security and validation error codes.

### 3.2. Safe Path Extractor (`packages/connectors/src/mapping/path-extractor.ts`)
- Supports dot notation (`variants.0.price`), bracket notation (`variants[0]['price']`), quoted keys with spaces and dots (`data['item.name']`), wildcard array expansion (`variants[*].sku`), and cascading fallback expressions (`retail_price || price || msrp`).
- Hard limits: recursion depth $\le 10$, aggregate array traversal $\le 50$ elements.
- Throws `TransformationError('PROTOTYPE_POLLUTION_ATTEMPT')` upon encountering `__proto__`, `constructor`, or `prototype`.
- Uses a `WeakSet` visited tracker to prevent circular reference traversal (`CIRCULAR_REFERENCE_DETECTED`).

### 3.3. Locale-Aware Monetary Parser (`packages/connectors/src/mapping/monetary-parser.ts`)
- Comprehensive runtime type guard in `validateConfiguredCurrencySymbol()` accepting only string values, rejecting non-strings (null, numbers, booleans, objects, arrays) and empty/whitespace strings with `INVALID_CONFIGURATION`.
- Supported currency symbols (`$`, `€`, `£`, `¥`, `₹`, `元`, `د.إ`, `₪`, `₩`, `CHF`, `R$`, `kr`) and ISO 4217 codes validated as hint markers. Marker is stripped for numeric evaluation; currency identity is not altered.
- Strict complete-input matching with RE2 regular expressions: rejects trailing characters, malformed separators, and ambiguous comma/period usages (`AMBIGUOUS_NUMERIC_FORMAT`).
- Preserves explicit zero (`0` and `'0.00'`) as legitimate pricing.
- Enforces maximum bounds: rejects values exceeding PostgreSQL `INTEGER` limit ($2,147,483,647$).

### 3.4. Boundary-Aware Financial Key Matcher (`packages/connectors/src/mapping/financial-key-matcher.ts`)
- 4-stage tokenization and compound detection algorithm designed to prevent commercial confidentiality leaks of cost/wholesale data:
  1. Tokenizes identifiers across camelCase, PascalCase, snake_case, kebab-case, and dot/bracket paths.
  2. Evaluates strong root stems (`wholesale`, `supplier`, `dealer`, `distributor`, `vendor`, `purchase_cost`, `buy_price`, `cogs`, `landed_cost`) before any exemption processing.
  3. Applies safe exemption matching only at exact word boundaries (e.g. `storage_cost` does not exempt `cost`).
  4. Detects compound, overlapping, and repeated patterns (e.g. `accostprice`, `costumecostumecost`).

### 3.5. Nested Attribute Sanitizer (`packages/connectors/src/mapping/nested-attribute-sanitizer.ts`)
- Enforces exact RFC 8259 / ECMA-262 UTF-8 byte accounting for JSON serialization:
  - Numbers normalized with `normalizeAndMeasureNumber` (`-0` normalized to `0`).
  - Strings measured using `computeJsonEscapedUtf8Length`, accounting for 2-byte escape sequences (`\"`, `\\`, `\n`, `\r`, `\t`, `\b`, `\f`) and 6-byte unicode escapes (`\u00xx`) for control characters below `0x20`.
  - Nested structural overhead (`{}`, `[]`, commas, colons) accounted for strictly during serialization; omitted properties contribute zero bytes.
- Dense own-descriptor array security:
  - Rejects sparse arrays (`ARRAY_SPARSE_INDEX_PROHIBITED`).
  - Verifies own property descriptors (`Object.getOwnPropertyDescriptor`), rejecting accessors, non-writable/non-configurable descriptors, or symbols.
  - Constructs sanitized arrays using `Object.defineProperty(arr, index, { value, writable: true, enumerable: true, configurable: true })`, completely bypassing `Array.prototype` poison getters.
- Freezes all intermediate dictionaries with `null` prototype (`Object.create(null)`), preventing prototype poisoning throughout processing.

### 3.6. Storefront DTO Builder (`packages/connectors/src/mapping/storefront-dto-builder.ts`)
- Explicitly constructs `StorefrontProductDto`, `StorefrontPriceUpdateDto`, and `StorefrontInventoryUpdateDto` field-by-field without object spread (`{ ...record }`), preventing wholesale/supplier leakages.
- Fail-fast validation of retail prices (non-negative, bounded $\le 2,147,483,647$).
- Distinguishes missing compare-at price (`null`) from invalid values (throws error), preserving explicit zero.
- Rejects comma-grouped stock quantities (`"1,000"` throws `INVALID_NUMERIC_VALUE`).
- Enforces unified `lowStockThreshold` (0 to 10,000, default 5) and canonical stock statuses (`in_stock`, `low_stock`, `out_of_stock`).
- Backorder segregation: preserves on-hand physical stock quantity while recording `backorder_allowed: true` inside specifications.

### 3.7. Google RE2 ReDoS Guard (`packages/connectors/src/mapping/redos-guard.ts`)
- Eagerly initializes prebuilt native Google RE2 engine (`re2@1.27.1`).
- Fails closed on startup if native module fails to load (`RE2_NATIVE_INITIALIZATION_FAILED`). Fallback to V8 `RegExp` is strictly prohibited.
- Pre-execution input length limit: rejects inputs exceeding 1,024 characters (`INPUT_LENGTH_EXCEEDED`).
- Static AST and heuristic pattern analysis: detects nested quantifiers, overlapping character classes, and polynomial/exponential patterns (`REDOS_PATTERN_VULNERABILITY`).

### 3.8. Pure Bounded Transformation Operators (`packages/connectors/src/mapping/transformer-operators.ts`)
Implements 14 deterministic, side-effect-free transformation operators:
1. `to_string`: converts primitive to string.
2. `trim`: trims leading and trailing whitespace.
3. `to_number`: converts string to IEEE-754 float with bounds check.
4. `to_integer`: rounds or parses integer with bounds check.
5. `to_boolean`: parses truthy/falsy strings and booleans.
6. `parse_price`: invokes `LocaleAwareMonetaryParser`.
7. `cents_to_currency`: converts integer cents to decimal currency (`1999 -> 19.99`).
8. `currency_to_cents`: converts decimal currency to integer cents (`19.99 -> 1999`).
9. `normalize_sku`: strips invalid characters, upper-cases, enforces 1..100 length.
10. `stock_status_map`: maps arbitrary status strings to canonical 3-state enum.
11. `coalesce`: returns first non-null/non-undefined value from a list of paths.
12. `regex_extract`: extracts captured groups using native RE2 with safety checks.
13. `string_template`: safe template substitution supporting `{key}` and `{{key}}` syntax with max 4,096 character output limit.
14. `value_map`: dictionary-based value replacement with optional default fallback.

### 3.9. Schema Discovery & Dry-Run Preview
- **`SchemaDiscoveryService`**: Analyzes up to 50 sample catalog records, infers field types, suggests target field mappings, flags ambiguous competing paths, and enforces mandatory human approval gate (`autoActivated: false`, `requiresMerchantApproval: true`).
- **`MappingPreviewService`**: Executes dry-run catalog mapping in memory without persistence or remote HTTP calls, generating per-record field traces and error summaries.

---

## 4. Database Schema & Multi-Tenant Persistence

### 4.1. PostgreSQL DDL (`packages/database/src/schema.sql` & `003_store_field_mappings.sql`)
1. Added unique constraint `uq_stores_tenant_id UNIQUE (tenant_id, id)` to `stores` table to enable composite foreign keys.
2. Created table `store_field_mappings`:
```sql
CREATE TABLE IF NOT EXISTS store_field_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    store_id UUID NOT NULL,
    mapping_type VARCHAR(32) NOT NULL CHECK (mapping_type IN ('inbound_catalog', 'outbound_price', 'outbound_inventory')),
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    configuration JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_store_field_mappings_store
        FOREIGN KEY (tenant_id, store_id)
        REFERENCES stores(tenant_id, id)
        ON DELETE CASCADE,
    CONSTRAINT uq_store_field_mappings_version
        UNIQUE (tenant_id, store_id, mapping_type, version)
);
```
3. Created partial unique index to guarantee at most one active version per mapping type:
```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_field_mappings_single_active
    ON store_field_mappings (tenant_id, store_id, mapping_type)
    WHERE is_active = TRUE;
```
4. Enabled Row-Level Security (RLS) with fail-closed policy:
```sql
ALTER TABLE store_field_mappings ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_store_field_mappings ON store_field_mappings
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
```

### 4.2. Repository Implementation (`packages/database/src/repository.ts`)
- In-memory and SQL-backed implementations for:
  - `createFieldMapping(tenantId, storeId, input)`: auto-increments version, validates schema, sets initial `is_active` state.
  - `getActiveFieldMapping(tenantId, storeId, mappingType)`: queries single active version within tenant context.
  - `listFieldMappingVersions(tenantId, storeId, mappingType)`: returns all historical versions ordered descending.
  - `activateFieldMappingVersion(tenantId, storeId, mappingType, version)`: deactivates current active version and activates target version in single atomic transaction.

---

## 5. Connector & REST API Integration

### 5.1. Custom API Connector (`packages/connectors/src/custom-api-connector.ts`)
- **Outbound Protection:** `batchPushProducts` projects outgoing payloads through `StorefrontDtoBuilder.buildStorefrontProductDto()`, stripping confidential internal fields (`costPrice`, `cost_price`) prior to HTTP transmission.
- **Inbound Mapping:** `fetchCatalog` retrieves active `inbound_catalog` mapping rules for the store and transforms supplier feeds via `FieldMapper.mapInboundCatalog()`. If unconfigured, falls back to default parsing with standard normalization.

### 5.2. REST API Endpoints (`apps/api/src/routes/mapping.ts`)
Registered six tenant-authenticated endpoints under `/api/v1/stores/:storeId/mappings`:
1. `POST /api/v1/stores/:storeId/mappings`: Create versioned mapping.
2. `GET /api/v1/stores/:storeId/mappings/:mappingType`: Get current active mapping.
3. `GET /api/v1/stores/:storeId/mappings/:mappingType/versions`: List historical versions.
4. `POST /api/v1/stores/:storeId/mappings/:mappingType/activate`: Activate target version.
5. `POST /api/v1/stores/:storeId/mappings/preview`: Perform dry-run mapping preview.
6. `POST /api/v1/stores/:storeId/mappings/discover`: Run heuristic schema discovery.

All error responses adhere to RFC 7807 `application/problem+json` format with tenant context enforcement.

---

## 6. Verification & Quality Gates

| Quality Gate | Requirement | Actual Result | Status |
| :--- | :--- | :--- | :--- |
| **Test Suite Execution** | All tests pass, 0 failures | **282 passed / 0 failed / 0 skipped** | PASS |
| **TypeScript Diagnostics** | Zero in Phase 3.2, $\le 28$ legacy | **28 baseline / 0 Phase 3.2** | PASS |
| **Line Coverage** | $\ge 80\%$ repository-wide | **82.67%** | PASS |
| **RE2 Native Execution** | Prebuilt binary, no fallback | **Loaded native binary `build/Release/re2.node`** | PASS |
| **PostgreSQL 16 RLS** | Real RLS & composite FK verification | **Verified in PGlite with RLS and composite FKs** | PASS |
| **Repository Isolation** | `DEVICE-PRO` untouched | **Verified untouched at HEAD `afabd77`** | PASS |
