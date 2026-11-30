# SYNCPRICER: PHASE 3.2 IMPLEMENTATION PLAN
## Declarative Field Mapping and Transformer Engine

**Document ID:** `SP-PLAN-PHASE-3-2`  
**Target Repository:** `NEW-SAAS`  
**Target Phase:** Phase 3.2 — Planning and Technical Specification  
**Date:** November 18, 2026 (Final Targeted Owner Correction Revision)  
**Status:** ARCHITECTURAL SPECIFICATION & ENGINEERING IMPLEMENTATION PLAN — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Reference Repositories:** `DEVICE-PRO` (`afabd77`) — Strictly Read-Only Reference Material

---

## 1. Executive Summary & Authorization Scope

Phase 3.1 (*Security and Connection Hardening*) achieved formal acceptance following independent security audits and TypeScript diagnostic corrections. Owner authorization was granted to finalize the technical implementation plan for:

**Phase 3.2: Declarative Field Mapping and Transformer Engine**

### 1.1 Core Strategic Objective & Scope Qualification
SyncPricer is an independent, multi-tenant SaaS application whose primary commercial differentiator is **compatibility with custom-built ecommerce websites** (Laravel, custom PHP, Node.js/Express, Next.js, Python/Django, Java/Spring Boot, ASP.NET Core).

Phase 3.2 eliminates hardcoded JSON assumptions by introducing a **Declarative Field Mapping and Transformer Engine** that enables merchants to configure bidirectional transformations between **supported external JSON API schemas** and SyncPricer's canonical data models through JSON configuration, with zero custom programming, zero dynamic code execution (`eval`), and mathematically verified execution safety.

Compatibility is guaranteed for **supported JSON structures** representable through documented path extraction syntax, mapping rules, and transformation operators. Non-JSON payloads (XML, SOAP, EDI), recursive parent-child graphs beyond 5 levels, arbitrary merchant JavaScript execution, and unstructured scraping are out of scope.

### 1.2 Strict Operating Constraints & Final Technical Directives
1. **Planning Only:** This document specifies engineering tasks, types, algorithms, schemas, and workflows. **No code implementation or dependency modification is authorized.**
2. **Primary Field Allowlist via Typed Storefront DTO:** Outbound storefront synchronization is governed strictly by an explicit, typed `StorefrontProductDto` (`STOREFRONT_PERMITTED_FIELDS`). Original product object spread (`...source`) is prohibited. Internal wholesale costs (`cost_price`, `costPrice`, supplier IDs, internal margins) are excluded by construction.
3. **Secondary Defense-in-Depth via Tokenized Financial Key Matcher:** Nested semi-structured attributes (`specifications`, `customFields`) are sanitized recursively. `FinancialKeyMatcher` replaces unrestricted substring matching with a deterministic **tokenization and boundary-aware compound detection algorithm**:
   - Path segments are split on `/`, `\`, `.` and tokenized across `camelCase`, `PascalCase`, acronyms (`COGSAmount`), and delimiters (`_`, `-`, `:`, whitespace) without merging across delimiter boundaries (preventing cross-boundary false positives like `eco_storage`, `iceland_edition`, and `eco_gs_rating`).
   - Exact safe tokens (`costume`, `costumes`, `customer`, `customers`, `custom`, `customs`, `accost`, `accosted`, `accosting`, `accosts`) are exempted per token only; exact financial tokens and two-token phrases (`buy price`, `buying price`) match immediately.
   - Within a single concatenated token, strong unambiguous compound financial stems (`wholesale`, `supplier`, `margin`, `markup`, `purchase`, `buyprice`, `buyingprice`, `costprice`, `landedcost`, `unitcost`) are evaluated **before** exemption stripping so overlapping terms (e.g. `accostprice`) cannot be hidden. Leading/trailing exempt words are then stripped iteratively (handling repeated occurrences such as `costumecostumecost` vs `costumecostume`), followed by modifier stripping and boundary-only matching for short stems (`cost`, `cogs`, `landed`).
   - The matcher is a secondary safeguard; the typed DTO allowlist remains the primary confidentiality boundary.
4. **Hardened Recursive Nested Property Sanitizer, Exact JSON Byte Accounting & Dense Descriptor Array Security:**
   - Intermediate dictionaries are instantiated with `Object.create(null)` and maintain a null prototype throughout the security boundary (`NullProtoJsonObject`), eliminating `Object.prototype` inheritance.
   - All `any` types are strictly eliminated from sanitizer contracts, return types, and intermediate variables.
   - **Defensive Object & Array Security:**
     * Objects must have prototype `null` or `Object.prototype`. Arrays must have prototype `Array.prototype`. Custom prototypes or class instances throw `UNSUPPORTED_DATA_TYPE`.
     * **Sparse arrays are strictly rejected:** Every index `0 <= idx < arr.length` MUST have its own enumerable data property descriptor (`Object.getOwnPropertyDescriptor(arr, String(idx))`). Missing descriptors (sparse holes) throw `UNSUPPORTED_DATA_TYPE`.
     * **Accessor descriptors (getters/setters) are strictly rejected** on both objects and array indices (`descriptor.get || descriptor.set || !('value' in descriptor)` throws `UNSUPPORTED_DATA_TYPE`).
     * **Verified Descriptor Reads Only:** Values on both objects and arrays are read strictly from `descriptor.value` — **never** via `obj[key]` or `arr[idx]` — preventing inherited `Array.prototype` or `Object.prototype` getters from executing.
     * Symbol property keys (`Object.getOwnPropertySymbols(node)`) strictly throw `UNSUPPORTED_DATA_TYPE` on both objects and arrays.
     * Arrays are inspected via `Object.getOwnPropertyNames(arr)`: any own property other than `'length'` and canonical indices `0..arr.length-1` throws `UNSUPPORTED_DATA_TYPE` (or `PROTOTYPE_POLLUTION_ATTEMPT` for `__proto__`, `constructor`, `prototype`).
   - Prohibited prototype keys (`__proto__`, `constructor`, `prototype`) strictly throw `PROTOTYPE_POLLUTION_ATTEMPT`.
   - Arrays exceeding 50 elements strictly throw `ARRAY_LIMIT_EXCEEDED` (never truncated).
   - Multidimensional arrays strictly throw `MULTIDIMENSIONAL_ARRAY_PROHIBITED`.
   - In arrays, `undefined` items throw `UNSUPPORTED_DATA_TYPE`, while `null` items are preserved as `null` (4 UTF-8 bytes). In objects, `null` and `undefined` properties are omitted cleanly.
   - Cyclic references in objects or arrays throw `CYCLIC_REFERENCE_DETECTED` (with `finally` cleanup of `state.visited`).
   - **Exact JSON Serialized Byte Accounting ($\le 65,536$ bytes):**
     * Exact JSON serialization semantics are defined for every supported `JsonValue` (`null`, `boolean`, finite `number` with `-0` normalized to `0`, JSON-escaped UTF-8 `string`, `JsonArray`, `NullProtoJsonObject`).
     * Incremental tracking via scoped `ancestorBytes` + `localBytes` enforces the 64 KB limit fail-fast without double-counting nested structures and without upfront serialization.
     * Omitted properties (`null`, `undefined`, stripped financial keys) and omitted empty child structures contribute **exactly zero bytes**.
     * `sanitizeNestedWithMetrics()` exposes `exactSerializedBytes` so automated tests directly verify `exactSerializedBytes === Buffer.byteLength(JSON.stringify(sanitized), 'utf8')`.
5. **Shared Locale-Aware Monetary Parser, Complete Input Validation & Currency Marker Policy:**
   - A single shared `LocaleAwareMonetaryParser` executes numeric and price parsing across `validateRetailPrice()`, `validateCompareAtPrice()`, and the `parse_price` transformation operator.
   - **Currency Identity Policy (Parsing Hint Only):** `LocaleAwareMonetaryParser.parse()` uses currency markers strictly as a validation and stripping hint and returns a pure finite 2-decimal `number`. It does **not** preserve or return currency identity. Store-level or item-level currency identity is managed separately via dedicated currency fields (e.g. `StorefrontPriceUpdateDto.currency`).
   - **Canonical Marker & Runtime Type Validation:** When `options.currencySymbol` is explicitly supplied (`Object.prototype.hasOwnProperty.call(options, 'currencySymbol')`), `validateConfiguredCurrencySymbol(rawMarker: unknown)` validates runtime type **before** calling `.trim()` or any string operation. Only non-empty strings are accepted; `null`, explicitly supplied `undefined`, numbers, booleans, arrays, objects, empty strings, whitespace-only strings, and unsupported markers throw `INVALID_CONFIGURATION`. Non-empty strings are validated against canonical `SUPPORTED_CURRENCY_SYMBOLS` and `SUPPORTED_CURRENCY_CODES`.
   - **Strict Marker Enforcement:** At most one canonical currency marker may appear (single prefix OR single suffix). Unsupported (`"XYZ 49.99"`), duplicated (`"$$49.99"`, `"$49.99 $"`, `"USD 49.99 USD"`), conflicting (`"$49.99 EUR"`, or `"€ 49.99"` with `{ currencySymbol: '$' }`), and misplaced/embedded (`"12$99"`, `"12USD99"`) markers throw `INVALID_NUMERIC_VALUE`.
   - Complete input validation rejects malformed separators (`..`, `,,`, `,.`), trailing letters, or non-numeric characters.
   - Missing required retail prices throw `MISSING_REQUIRED_VALUE`; invalid strings, `NaN`, and `Infinity` throw `INVALID_NUMERIC_VALUE`; negative prices throw `NEGATIVE_PRICE_PROHIBITED`; ambiguous formats (`"1,250"`, `"1.250"`) without explicit configuration throw `AMBIGUOUS_NUMERIC_FORMAT`; explicitly supplied legitimate zero (`0`, `"0"`, `"$0.00"`) is preserved as `0`.
   - `validateCompareAtPrice()`: Optional absence (`undefined`, `null`, `""`) returns `null`. Supplied invalid values throw `INVALID_NUMERIC_VALUE`, `NEGATIVE_PRICE_PROHIBITED`, or `AMBIGUOUS_NUMERIC_FORMAT`. Explicitly supplied legitimate zero is preserved as `0`.
6. **Strict Stock Quantity Validation & Inventory Bounds:**
   - `validateStockQuantity()`: Missing values (`undefined`, `null`, `""`) throw `MISSING_REQUIRED_VALUE`.
   - Validated as a finite, non-fractional, safe non-negative integer $\le 2,147,483,647$ (`MAX_SUPPORTED_INVENTORY_QUANTITY`). Explicitly supplied legitimate zero (`0`, `"0"`) is preserved as `0`.
   - Pure integer strings (`"45"`) and strictly formatted 3-digit groupings (`"1,000"`, `"1 000"`) pass. Malformed groupings (`"1,2"`, `"1,2,3"`), fractions (`"45.8"`, `12.5`), negative numbers, non-safe integers, and values $> 2,147,483,647$ throw `INVALID_NUMERIC_VALUE`.
7. **Unified Low-Stock Threshold Validation & Precedence Hierarchy:**
   - Low-stock threshold is validated at runtime via `StorefrontDtoBuilder.validateLowStockThreshold()` as a finite, non-negative integer $\le 10,000$ (default = 5). Invalid configurations throw `INVALID_CONFIGURATION`.
   - Physical Reality Rule: If on-hand `stockQuantity === 0`, stock status is ALWAYS `'out_of_stock'`, regardless of external status.
   - Explicit External Status Precedence: If `stockQuantity > 0` and an explicit valid canonical external status is supplied (`'in_stock'`, `'low_stock'`, or `'out_of_stock'`), external status takes precedence (preserving administrative holds).
   - Derivation Fallback: If external status is omitted or unmapped, status is derived deterministically: `stockQuantity > lowStockThreshold ? 'in_stock' : 'low_stock'`.
   - Backorder permission is stored separately in `specifications.backorder_allowed = true`, while `stockQuantity` remains actual on-hand stock ($= 0$).
8. **Single Mandatory RE2 Deployment Target:**
   - Regular expression execution mandates the native Google RE2 engine via npm `re2` (version policy `^1.21.4`) on Node.js 20.x / 22.x LTS across Linux, macOS, and Windows.
   - Eager initialization on service startup halts with `RE2_NATIVE_INITIALIZATION_FAILED` on load failure; V8 `RegExp` fallback is strictly prohibited.
   - Input strings exceeding 1,024 characters throw `INPUT_LENGTH_EXCEEDED` (never truncated).
   - Static AST analysis rejects nested quantifiers and overlapping alternations (`REDOS_PATTERN_VULNERABILITY`).
   - `@google/re2-wasm` is designated as a separately validated future deployment target, not an automatic runtime fallback.
9. **Composite Foreign Key Database Tenant Isolation:** `store_field_mappings` references `stores` via composite foreign key `(tenant_id, store_id) REFERENCES stores(tenant_id, id) ON DELETE CASCADE`, backed by idempotent `UNIQUE (tenant_id, id)` on `stores`.
10. **Database-Enforced Single Active Version, Row-Locking & Fresh Transaction Retries:** PostgreSQL partial unique index (`WHERE is_active = TRUE`) + `SELECT id FROM stores WHERE id = $1 AND tenant_id = $2 FOR UPDATE;` + explicit `ROLLBACK` and fresh transaction retry (up to 3 attempts with exponential backoff) on error `23505` before returning `HTTP 409 Conflict`. Historical versions remain immutable.
11. **Type Safety & Strict Validation Boundaries:** Zero `any` in mapping contracts; untrusted data crosses an explicit runtime validation boundary before entering operators.
12. **Relative Benchmark Methodology & Complexity Bounds:** Benchmarks assert algorithmic complexity bounds ($\mathcal{O}(D)$, $\mathcal{O}(P+B)$, $\mathcal{O}(N)$, $\mathcal{O}(R \cdot F)$) relative to calibrated hardware baseline runs rather than hardcoded millisecond cutoffs.
13. **Two-Tier TypeScript Acceptance Criteria:** `AC-3.2-01A` (0 new diagnostics in Phase 3.2 files) and `AC-3.2-01B` (28 tracked baseline diagnostics across 10 non-Phase 3.1 files).

---

## 2. Architecture Alignment

The implementation plan operationalizes the architectural decisions defined in [PHASE_3_2_ARCHITECTURE_DESIGN.md](file:///c:/Users/BigSam/Documents/PROJECT%20001/NEW-SAAS/docs/PHASE_3_2_ARCHITECTURE_DESIGN.md):

```
+---------------------------------------------------------------------------------------------------+
|                                  SYNCPRICER RUNTIME PIPELINE                                      |
+---------------------------------------------------------------------------------------------------+
|                                                                                                   |
|  [ Inbound: Catalog Import / Sync ]                                                               |
|  Merchant Custom API Endpoint ---> SecureHttpClient (Phase 3.1 SSRF/DNS)                          |
|                                         |                                                         |
|                                         v                                                         |
|                                  Raw JSON Payload                                                 |
|                                         |                                                         |
|                                         v                                                         |
|                            [ Inbound Field Mapper ]                                               |
|                            - Safe Path Extractor (Prototype Defended)                             |
|                            - Shared LocaleAwareMonetaryParser (Hint-Only Currency Marker)         |
|                            - Pure Transformer Pipeline (Fail-Fast Numerics)                       |
|                            - Mandatory RE2 Engine (Linear-Time O(N))                              |
|                            - Exact Backorder Normalization (Replenishment Safeguard)              |
|                                         |                                                         |
|                                         v                                                         |
|                            Canonical Models (ExternalProduct, ExternalVariant)                    |
|                                         |                                                         |
|                                         v                                                         |
|                            SyncPricer Database & Rule Engine (RLS Protected)                      |
|                                                                                                   |
|  [ Outbound: Price & Stock Updates ]                                                              |
|  SyncWorkerProcessor (Queue) ---> StorefrontDtoBuilder (Primary Allowlist DTO)                    |
|                                         |                                                         |
|                                         v                                                         |
|                                  NestedAttributeSanitizer (Exact Bytes / Dense Descriptor Arrays) |
|                                         |                                                         |
|                                         v                                                         |
|                                  Outbound Field Mapper                                            |
|                                         |                                                         |
|                                         v                                                         |
|                                  CustomApiConnector (Immediate costPrice Stripping)               |
|                                         |                                                         |
|                                         v                                                         |
|  SecureHttpClient (Phase 3.1) ---> Merchant Custom API (Fixed Endpoints in P3.2)                  |
|                                                                                                   |
+---------------------------------------------------------------------------------------------------+
```

---

## 3. Engineering Work Breakdown Structure (WBS)

Phase 3.2 is structured into seven discrete, sequentially ordered engineering tasks:

```mermaid
flowchart TD
    T1["Task 1: Mapping Types & Configuration Schema\n(packages/connectors/src/mapping/types.ts)"] --> T2["Task 2: Safe Path Extractor\n(packages/connectors/src/mapping/path-extractor.ts)"]
    T1 --> T3["Task 3: Storefront DTO Builder, Sanitizer & Pure Operators\n(packages/connectors/src/mapping/storefront-dto-builder.ts)"]
    T2 --> T4["Task 4: Mandatory RE2 Engine & Configuration Validator\n(packages/connectors/src/mapping/mapping-validator.ts)"]
    T3 --> T4
    T4 --> T5["Task 5: Field Mapper Coordinator\n(packages/connectors/src/mapping/field-mapper.ts)"]
    T5 --> T6["Task 6: Heuristic Schema Discovery & Dry-Run Preview\n(packages/connectors/src/mapping/mapping-preview.ts)"]
    T5 --> T7["Task 7: Composite FK Schema, Partial Index & Connector Integration\n(packages/database/src & custom-api-connector.ts)"]
    T6 --> Review["Phase 3.2 Implementation Ready for Owner Review"]
    T7 --> Review
```

---

## 4. Detailed Task Specifications

### 4.1 Task 1: Mapping Types & Configuration Schema
- **Target File:** `packages/connectors/src/mapping/types.ts`
- **Dependencies:** None (Pure TypeScript interfaces and type definitions)
- **Objective:** Establish comprehensive type contracts governing inbound catalog mapping, outbound field mapping, typed storefront DTOs, fail-fast error codes, and validation results with zero `any`.

#### Core Type Definitions:
```typescript
export type JsonPrimitive = string | number | boolean | null;
export type JsonArray = readonly JsonValue[];
export type JsonObject = { readonly [key: string]: JsonValue };
export type JsonValue = JsonPrimitive | JsonObject | JsonArray;

export type NullProtoJsonObject = { [key: string]: JsonValue };

export type TransformOperatorName =
  | 'to_string'
  | 'trim'
  | 'to_number'
  | 'to_integer'
  | 'to_boolean'
  | 'parse_price'
  | 'cents_to_currency'
  | 'currency_to_cents'
  | 'normalize_sku'
  | 'stock_status_map'
  | 'coalesce'
  | 'regex_extract'
  | 'string_template'
  | 'value_map';

export type CanonicalStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface MonetaryParseOptions {
  readonly decimalSeparator?: '.' | ',';
  readonly thousandsSeparator?: ',' | '.' | ' ';
  /**
   * Optional canonical currency symbol or ISO 4217 code used strictly as a
   * validation and stripping hint. Must belong to SUPPORTED_CURRENCY_MARKERS
   * (throws INVALID_CONFIGURATION otherwise). Currency identity is NOT returned
   * by LocaleAwareMonetaryParser.parse().
   */
  readonly currencySymbol?: string;
}

export interface SanitizedNestedResult {
  readonly value: NullProtoJsonObject;
  readonly exactSerializedBytes: number;
}

export interface StorefrontProductDto {
  readonly sku: string;
  readonly name: string;
  readonly retailPrice: number;
  readonly compareAtPrice?: number | null;
  readonly stockQuantity: number;
  readonly stockStatus: CanonicalStockStatus;
  readonly category?: string;
  readonly brand?: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly imageUrl?: string;
  readonly externalProductId?: string;
  readonly externalVariantId?: string;
  readonly specifications?: NullProtoJsonObject;
  readonly customFields?: NullProtoJsonObject;
}

export interface StorefrontPriceUpdateDto {
  readonly sku: string;
  readonly externalProductId?: string;
  readonly externalVariantId?: string;
  readonly newRetailPrice: number;
  readonly compareAtPrice?: number | null;
  readonly currency?: string;
}

export interface StorefrontInventoryUpdateDto {
  readonly sku: string;
  readonly externalProductId?: string;
  readonly externalVariantId?: string;
  readonly externalInventoryItemId?: string;
  readonly newStockQuantity: number;
  readonly stockStatus: CanonicalStockStatus;
}

export interface TransformStepConfig {
  readonly operator: TransformOperatorName;
  readonly params?: Record<string, JsonPrimitive | readonly JsonPrimitive[]>;
  readonly description?: string;
}

export interface FieldMappingRule {
  readonly targetField: string;
  readonly sourcePath?: string;
  readonly sourcePaths?: readonly string[]; // Fallback cascade paths
  readonly defaultValue?: JsonPrimitive;
  readonly transformChain?: readonly TransformStepConfig[];
  readonly isRequired?: boolean;
}

export interface InboundCatalogMappingConfig {
  readonly productsArrayPath: string; // e.g. "data.items", "products", "$"
  readonly fields: readonly FieldMappingRule[];
  readonly variantsArrayPath?: string; // e.g. "variants", "skus"
  readonly variantFields?: readonly FieldMappingRule[];
}

export interface OutboundFieldMappingConfig {
  readonly priceFields: readonly FieldMappingRule[];
  readonly inventoryFields: readonly FieldMappingRule[];
  readonly productFields: readonly FieldMappingRule[];
}

export interface StoreMappingConfiguration {
  readonly version: number;
  readonly lowStockThreshold?: number; // Configurable per store, integer 0..10000, default = 5
  readonly inbound?: {
    readonly catalog?: InboundCatalogMappingConfig;
  };
  readonly outbound?: OutboundFieldMappingConfig;
}

export class TransformationError extends Error {
  constructor(
    public readonly errorCode:
      | 'INVALID_NUMERIC_VALUE'
      | 'AMBIGUOUS_NUMERIC_FORMAT'
      | 'NEGATIVE_PRICE_PROHIBITED'
      | 'MISSING_REQUIRED_VALUE'
      | 'INVALID_STOCK_STATUS'
      | 'INVALID_CONFIGURATION'
      | 'INPUT_LENGTH_EXCEEDED'
      | 'REDOS_PATTERN_VULNERABILITY'
      | 'FINANCIAL_SECURITY_VIOLATION'
      | 'PROTOTYPE_POLLUTION_ATTEMPT'
      | 'ARRAY_LIMIT_EXCEEDED'
      | 'MULTIDIMENSIONAL_ARRAY_PROHIBITED'
      | 'PAYLOAD_DEPTH_EXCEEDED'
      | 'PAYLOAD_SIZE_EXCEEDED'
      | 'CYCLIC_REFERENCE_DETECTED'
      | 'UNSUPPORTED_DATA_TYPE'
      | 'UNKNOWN_OPERATOR',
    public readonly field: string,
    message: string,
    public readonly sourceValue?: unknown
  ) {
    super(`[${errorCode}] Field '${field}': ${message}`);
    this.name = 'TransformationError';
  }
}
```

---

### 4.2 Task 2: Safe Path Extractor with Prototype Pollution Defense
- **Target File:** `packages/connectors/src/mapping/path-extractor.ts`
- **Dependencies:** None (Pure TypeScript)
- **Objective:** Provide high-performance extraction of values from deeply nested JSON documents using dot and bracket notation, with strict defense against Prototype Pollution attacks.

#### Key Design Requirements:
1. **Security Policy:**
   - Automatically block traversal through dangerous property names: `__proto__`, `constructor`, `prototype`. Return `undefined` immediately upon encountering these tokens.
2. **Path Syntax Supported:**
   - Standard dot paths: `attributes.pricing.retail`
   - Array index lookups: `images[0].url`, `skus.0.price`
   - Wildcard array extractions: `variants[*].id`
   - Quoted keys with special characters: `attributes["product:code"]`
3. **Safety & Fallbacks:**
   - Return `undefined` for non-existent paths (never throw unhandled exceptions).
   - Support path fallback cascades: test `sourcePaths: ['retail_price', 'price', 'pricing.amount']` in order until a non-null, non-empty value is found.

#### Method Signatures:
```typescript
export class SafePathExtractor {
  private static readonly PROHIBITED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  public static extract(source: unknown, path: string): unknown;
  public static extractCascade(source: unknown, paths: readonly string[], defaultValue?: unknown): unknown;
  public static tokenizePath(path: string): readonly string[];
}
```

---

### 4.3 Task 3: Storefront DTO Builder, Sanitizer & Pure Operators
- **Target Files:**
  - `packages/connectors/src/mapping/monetary-parser.ts`
  - `packages/connectors/src/mapping/storefront-dto-builder.ts`
  - `packages/connectors/src/mapping/nested-attribute-sanitizer.ts`
  - `packages/connectors/src/mapping/financial-key-matcher.ts`
  - `packages/connectors/src/mapping/transformer-operators.ts`
- **Dependencies:** `packages/engine/src/validators.ts`, `packages/engine/src/sanitizer.ts`
- **Objective:** Construct typed storefront DTOs with fail-fast numeric validation, shared locale-aware monetary parsing with canonical currency marker validation (hint-only currency identity), hardened recursive nested attribute sanitization with exact zero-double-counting JSON byte accounting and dense own-descriptor array security (reading strictly from `descriptor.value`), tokenized & boundary-aware compound `FinancialKeyMatcher`, unified `lowStockThreshold` validation and precedence rules, and deterministic pure transformation functions.

#### 4.3.1 Shared Locale-Aware Monetary Parser Specification:
Currency markers are used strictly as validation and stripping hints; `parse()` returns a pure 2-decimal finite `number` and does not preserve or return currency identity.
```typescript
export class LocaleAwareMonetaryParser {
  public static readonly SUPPORTED_CURRENCY_SYMBOLS = [
    'R$', 'zł', 'kr', '$', '€', '£', '¥', '₦', '₹', '₩', '₱', '₴', '₫'
  ] as const;

  public static readonly SUPPORTED_CURRENCY_CODES = [
    'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'NGN', 'INR', 'CHF', 'CNY', 'BRL', 'PLN', 'SEK', 'NOK', 'DKK'
  ] as const;

  public static readonly SUPPORTED_CURRENCY_SYMBOL_SET = new Set<string>(
    LocaleAwareMonetaryParser.SUPPORTED_CURRENCY_SYMBOLS
  );

  public static readonly SUPPORTED_CURRENCY_CODE_SET = new Set<string>(
    LocaleAwareMonetaryParser.SUPPORTED_CURRENCY_CODES
  );

  public static validateConfiguredCurrencySymbol(rawMarker: unknown): string {
    if (typeof rawMarker !== 'string') {
      const receivedType = rawMarker === null ? 'null' : Array.isArray(rawMarker) ? 'array' : typeof rawMarker;
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        'currencySymbol',
        `currencySymbol must be a non-empty string, received ${receivedType}`,
        rawMarker
      );
    }
    const trimmed = rawMarker.trim();
    if (!trimmed) {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        'currencySymbol',
        'currencySymbol cannot be empty or whitespace-only',
        rawMarker
      );
    }
    if (this.SUPPORTED_CURRENCY_SYMBOL_SET.has(trimmed)) return trimmed;
    const upper = trimmed.toUpperCase();
    if (this.SUPPORTED_CURRENCY_CODE_SET.has(upper)) return upper;
    throw new TransformationError(
      'INVALID_CONFIGURATION',
      'currencySymbol',
      `Unsupported currencySymbol '${rawMarker}'. Must be a supported canonical symbol or ISO 4217 code.`,
      rawMarker
    );
  }

  private static stripAndValidateCurrencyMarker(
    trimmed: string,
    fieldName: string,
    configuredMarker?: string
  ): string {
    const matchBoundaryMarker = (str: string, position: 'prefix' | 'suffix'): { marker: string; remainder: string } | null => {
      for (const sym of this.SUPPORTED_CURRENCY_SYMBOLS) {
        if (position === 'prefix' && str.startsWith(sym)) {
          return { marker: sym, remainder: str.slice(sym.length).trim() };
        }
        if (position === 'suffix' && str.endsWith(sym)) {
          return { marker: sym, remainder: str.slice(0, str.length - sym.length).trim() };
        }
      }
      for (const code of this.SUPPORTED_CURRENCY_CODES) {
        if (position === 'prefix' && str.length >= code.length && str.slice(0, code.length).toUpperCase() === code) {
          const nextChar = str[code.length];
          if (nextChar === undefined || !/[a-zA-Z]/.test(nextChar)) {
            return { marker: code, remainder: str.slice(code.length).trim() };
          }
        }
        if (position === 'suffix' && str.length >= code.length && str.slice(str.length - code.length).toUpperCase() === code) {
          const prevChar = str[str.length - code.length - 1];
          if (prevChar === undefined || !/[a-zA-Z]/.test(prevChar)) {
            return { marker: code, remainder: str.slice(0, str.length - code.length).trim() };
          }
        }
      }
      return null;
    };

    const prefixMatch = matchBoundaryMarker(trimmed, 'prefix');
    const suffixMatch = matchBoundaryMarker(trimmed, 'suffix');

    if (prefixMatch && suffixMatch) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Duplicated or conflicting currency markers detected in monetary value: "${trimmed}"`,
        trimmed
      );
    }

    const activeMatch = prefixMatch ?? suffixMatch;
    if (activeMatch) {
      if (configuredMarker && activeMatch.marker !== configuredMarker) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Conflicting currency marker '${activeMatch.marker}' does not match configured '${configuredMarker}': "${trimmed}"`,
          trimmed
        );
      }
      const working = activeMatch.remainder;
      if (matchBoundaryMarker(working, 'prefix') || matchBoundaryMarker(working, 'suffix')) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Duplicated currency marker detected in monetary value: "${trimmed}"`,
          trimmed
        );
      }
      return working;
    }

    return trimmed;
  }

  public static parse(
    val: unknown,
    fieldName: string,
    options?: MonetaryParseOptions
  ): number {
    const hasCurrencySymbolOption =
      options !== undefined &&
      options !== null &&
      Object.prototype.hasOwnProperty.call(options, 'currencySymbol');

    const configuredMarker = hasCurrencySymbolOption
      ? this.validateConfiguredCurrencySymbol((options as Record<string, unknown>).currencySymbol)
      : undefined;

    if (val === null || val === undefined || val === '') {
      throw new TransformationError('MISSING_REQUIRED_VALUE', fieldName, 'Monetary price value is required and cannot be empty');
    }

    if (typeof val === 'number') {
      if (Number.isNaN(val) || !Number.isFinite(val)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Monetary price is not a finite number: ${val}`, val);
      }
      if (val < 0) {
        throw new TransformationError('NEGATIVE_PRICE_PROHIBITED', fieldName, `Negative monetary price (${val}) is prohibited`, val);
      }
      const rounded = Number(val.toFixed(2));
      return Object.is(rounded, -0) ? 0 : rounded;
    }

    if (typeof val !== 'string') {
      throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Expected string or number for monetary price, got ${typeof val}`, val);
    }

    const trimmed = val.trim();
    if (!trimmed) {
      throw new TransformationError('MISSING_REQUIRED_VALUE', fieldName, 'Monetary price cannot be empty whitespace', val);
    }

    if (trimmed.includes('-') || trimmed.includes('(') || trimmed.includes(')')) {
      throw new TransformationError('NEGATIVE_PRICE_PROHIBITED', fieldName, `Negative monetary price is prohibited: "${val}"`, val);
    }

    const working = this.stripAndValidateCurrencyMarker(trimmed, fieldName, configuredMarker);
    if (!working) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Monetary value contains only a currency marker without digits: "${val}"`, val);
    }

    if (!/^[0-9., ]+$/.test(working)) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Monetary string contains unsupported, misplaced, or trailing non-numeric characters: "${val}"`,
        val
      );
    }

    if (/[., ]{2,}/.test(working) || /^[., ]$/.test(working)) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed separators in monetary string: "${val}"`, val);
    }

    if (options?.decimalSeparator) {
      const dec = options.decimalSeparator;
      const thou = options.thousandsSeparator ?? (dec === '.' ? ',' : '.');
      if (dec === thou) {
        throw new TransformationError('INVALID_CONFIGURATION', 'thousandsSeparator', 'decimalSeparator and thousandsSeparator cannot be identical');
      }

      let normalized = working;
      if (thou === ' ') {
        const escapedDec = dec === '.' ? '\\.' : dec;
        const spaceRegex = new RegExp(`^\\d{1,3}( \\d{3})*(${escapedDec}\\d{1,2})?$|^\\d+(${escapedDec}\\d{1,2})?$`);
        if (!spaceRegex.test(working)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed space grouping in monetary price: "${val}"`, val);
        }
        normalized = normalized.replace(/ /g, '');
      } else if (working.includes(thou)) {
        const escapedThou = thou === '.' ? '\\.' : thou;
        const escapedDec = dec === '.' ? '\\.' : dec;
        const groupingRegex = new RegExp(`^\\d{1,3}(${escapedThou}\\d{3})*(${escapedDec}\\d{1,2})?$`);
        if (!groupingRegex.test(working)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed thousands grouping in monetary price: "${val}"`, val);
        }
        normalized = normalized.split(thou).join('');
      } else {
        const escapedDec = dec === '.' ? '\\.' : dec;
        const noThouRegex = new RegExp(`^\\d+(${escapedDec}\\d{1,2})?$`);
        if (!noThouRegex.test(working)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Invalid monetary price format: "${val}"`, val);
        }
      }

      if (dec === ',') normalized = normalized.replace(',', '.');

      const num = Number(normalized);
      if (Number.isNaN(num) || !Number.isFinite(num)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Monetary price is not a finite number: "${val}"`, val);
      }
      const rounded = Number(num.toFixed(2));
      return Object.is(rounded, -0) ? 0 : rounded;
    }

    let normalized = working;
    const hasComma = working.includes(',');
    const hasDot = working.includes('.');
    const hasSpace = working.includes(' ');

    if (hasSpace) {
      if (!/^\d{1,3}( \d{3})+([.,]\d{1,2})?$/.test(working)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed space grouping in monetary price: "${val}"`, val);
      }
      normalized = working.replace(/ /g, '').replace(',', '.');
    } else if (hasComma && hasDot) {
      const lastComma = working.lastIndexOf(',');
      const lastDot = working.lastIndexOf('.');
      if (lastDot > lastComma) {
        if (!/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(working)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed grouping in monetary price: "${val}"`, val);
        }
        normalized = working.replace(/,/g, '');
      } else {
        if (!/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(working)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed grouping in monetary price: "${val}"`, val);
        }
        normalized = working.replace(/\./g, '').replace(',', '.');
      }
    } else if (hasComma) {
      if (/^\d+,\d{2}$/.test(working)) {
        normalized = working.replace(',', '.');
      } else if (/^\d{1,3}(,\d{3}){2,}$/.test(working)) {
        normalized = working.replace(/,/g, '');
      } else if (/^\d{1,3},\d{3}$/.test(working)) {
        throw new TransformationError('AMBIGUOUS_NUMERIC_FORMAT', fieldName, `Ambiguous monetary format: "${val}". Configure explicit decimalSeparator or locale.`, val);
      } else if (/^\d+,\d{1}$/.test(working)) {
        normalized = working.replace(',', '.');
      } else {
        throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Invalid monetary price format: "${val}"`, val);
      }
    } else if (hasDot) {
      if (/^\d+\.\d{1,2}$/.test(working)) {
        normalized = working;
      } else if (/^\d{1,3}(\.\d{3}){2,}$/.test(working)) {
        normalized = working.replace(/\./g, '');
      } else if (/^\d{1,3}\.\d{3}$/.test(working)) {
        throw new TransformationError('AMBIGUOUS_NUMERIC_FORMAT', fieldName, `Ambiguous monetary format: "${val}". Configure explicit decimalSeparator or locale.`, val);
      } else {
        throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Invalid monetary price format: "${val}"`, val);
      }
    } else {
      if (!/^\d+$/.test(working)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Invalid monetary price format: "${val}"`, val);
      }
    }

    const num = Number(normalized);
    if (Number.isNaN(num) || !Number.isFinite(num)) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Monetary price is not a finite number: "${val}"`, val);
    }
    const rounded = Number(num.toFixed(2));
    return Object.is(rounded, -0) ? 0 : rounded;
  }
}
```

#### 4.3.2 Storefront DTO Builder Specification:
```typescript
export class StorefrontDtoBuilder {
  public static readonly DEFAULT_LOW_STOCK_THRESHOLD = 5;
  public static readonly MAX_LOW_STOCK_THRESHOLD = 10_000;
  public static readonly MAX_SUPPORTED_INVENTORY_QUANTITY = 2_147_483_647;

  private static readonly VALID_STOCK_STATUSES = new Set<CanonicalStockStatus>([
    'in_stock', 'low_stock', 'out_of_stock'
  ]);

  public static validateRetailPrice(val: unknown, options?: MonetaryParseOptions): number {
    return LocaleAwareMonetaryParser.parse(val, 'retailPrice', options);
  }

  public static validateCompareAtPrice(val: unknown, options?: MonetaryParseOptions): number | null {
    if (val === null || val === undefined || val === '') return null;
    return LocaleAwareMonetaryParser.parse(val, 'compareAtPrice', options);
  }

  public static validateStockQuantity(val: unknown): number {
    if (val === null || val === undefined || val === '') {
      throw new TransformationError('MISSING_REQUIRED_VALUE', 'stockQuantity', 'Stock quantity is required for inventory synchronization');
    }

    let num: number;
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || Number.isNaN(val) || !Number.isInteger(val)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Stock quantity must be a finite non-fractional integer: ${val}`, val);
      }
      num = Object.is(val, -0) ? 0 : val;
    } else if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) {
        throw new TransformationError('MISSING_REQUIRED_VALUE', 'stockQuantity', 'Stock quantity cannot be empty string');
      }
      if (trimmed.includes('.') || /,\d{1,2}$/.test(trimmed)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Stock quantity cannot be fractional: '${trimmed}'`, val);
      }
      let normalized = trimmed;
      if (trimmed.includes(',')) {
        if (!/^\d{1,3}(,\d{3})+$/.test(trimmed)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Malformed thousands grouping in stock quantity: '${trimmed}'`, val);
        }
        normalized = trimmed.replace(/,/g, '');
      } else if (trimmed.includes(' ')) {
        if (!/^\d{1,3}( \d{3})+$/.test(trimmed)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Malformed space grouping in stock quantity: '${trimmed}'`, val);
        }
        normalized = trimmed.replace(/ /g, '');
      } else if (!/^-?\d+$/.test(trimmed)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Stock quantity string must contain only digits: '${trimmed}'`, val);
      }

      num = Number(normalized);
      if (!Number.isFinite(num) || Number.isNaN(num) || !Number.isInteger(num)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Stock quantity '${trimmed}' is not a valid integer`, val);
      }
      num = Object.is(num, -0) ? 0 : num;
    } else {
      throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Stock quantity must be a number or string: ${typeof val}`, val);
    }

    if (num < 0) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Stock quantity cannot be negative: ${num}`, val);
    }
    if (!Number.isSafeInteger(num) || num > this.MAX_SUPPORTED_INVENTORY_QUANTITY) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', 'stockQuantity', `Stock quantity exceeds maximum supported inventory: ${num}`, val);
    }

    return num;
  }

  public static validateLowStockThreshold(val: unknown): number {
    if (val === undefined || val === null) return this.DEFAULT_LOW_STOCK_THRESHOLD;
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      Number.isNaN(val) ||
      !Number.isInteger(val) ||
      val < 0 ||
      val > this.MAX_LOW_STOCK_THRESHOLD
    ) {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        'lowStockThreshold',
        `lowStockThreshold must be a finite, non-negative integer <= ${this.MAX_LOW_STOCK_THRESHOLD}: ${String(val)}`,
        val
      );
    }
    return Object.is(val, -0) ? 0 : val;
  }

  public static validateStockStatus(
    rawStatus: unknown,
    stockQuantity: number,
    lowStockThreshold?: number
  ): CanonicalStockStatus {
    const threshold = this.validateLowStockThreshold(lowStockThreshold);

    if (stockQuantity === 0) return 'out_of_stock';

    if (rawStatus !== null && rawStatus !== undefined && rawStatus !== '') {
      const statusStr = String(rawStatus).trim().toLowerCase();
      if (this.VALID_STOCK_STATUSES.has(statusStr as CanonicalStockStatus)) {
        return statusStr as CanonicalStockStatus;
      }
      throw new TransformationError(
        'INVALID_STOCK_STATUS',
        'stockStatus',
        `Invalid stock status '${String(rawStatus)}'. Must be one of: in_stock, low_stock, out_of_stock`,
        rawStatus
      );
    }

    return stockQuantity > threshold ? 'in_stock' : 'low_stock';
  }
}
```

#### 4.3.3 Pure Transformer Operators Specification:
- `to_integer`: Rejects fractional inputs (e.g. `"45.8"`) with `INVALID_NUMERIC_VALUE` by default. Truncation or flooring is allowed ONLY if explicitly configured with `{ allowTruncate: true }`. For inventory quantities, fractional values are strictly rejected under all configurations.
- `parse_price`:
  * Delegates directly to `LocaleAwareMonetaryParser.parse()`.
  * Explicit parameters: `{ decimalSeparator?: '.' | ',', thousandsSeparator?: ',' | '.' | ' ', currencySymbol?: string }`.
  * `currencySymbol`, when explicitly supplied, is runtime-type-validated (`typeof === 'string'`, non-empty, non-whitespace) and checked against canonical markers (`INVALID_CONFIGURATION` for `null`, explicit `undefined`, numbers, booleans, arrays, objects, empty/whitespace strings, or unsupported markers) and serves strictly as a validation/stripping hint; currency identity is not returned.
  * Ambiguous inputs fail fast with `AMBIGUOUS_NUMERIC_FORMAT`.

#### 4.3.4 Tokenized & Compound Financial Key Matching Algorithm:
Identical to [PHASE_3_2_ARCHITECTURE_DESIGN.md §6](file:///c:/Users/BigSam/Documents/PROJECT%20001/NEW-SAAS/docs/PHASE_3_2_ARCHITECTURE_DESIGN.md#L649-L775):
```typescript
export class FinancialKeyMatcher {
  private static readonly EXACT_FINANCIAL_TOKENS = new Set([
    'cost', 'costs', 'wholesale', 'supplier', 'suppliers',
    'margin', 'margins', 'markup', 'markups', 'purchase',
    'cogs', 'landed', 'buyprice', 'buyingprice',
    'costprice', 'unitcost', 'landedcost'
  ]);

  private static readonly SAFE_EXEMPT_TOKENS = new Set([
    'costume', 'costumes', 'customer', 'customers',
    'custom', 'customs', 'accost', 'accosted', 'accosting', 'accosts'
  ]);

  private static readonly EXEMPT_BOUNDARY_WORDS = [
    'accosting', 'customers', 'accosted', 'costumes',
    'customer', 'costume', 'customs', 'accosts', 'custom', 'accost'
  ] as const;

  private static readonly STRONG_COMPOUND_STEMS = [
    'wholesale', 'supplier', 'margin', 'markup', 'purchase',
    'buyingprice', 'buyprice', 'landedcost', 'costprice', 'unitcost'
  ] as const;

  private static readonly SHORT_BOUNDARY_STEMS = ['cost', 'cogs', 'landed'] as const;

  private static readonly COMPOUND_SUFFIX_MODIFIERS = [
    'percent', 'amount', 'value', 'total', 'price', 'cents', 'basis',
    'gross', 'rate', 'base', 'val', 'pct', 'net',
    'usd', 'eur', 'gbp', 'ngn', 'cad', 'aud', 'jpy', 'inr', 'chf'
  ] as const;

  public static isProtectedFinancialKey(rawKey: string): boolean {
    if (!rawKey || typeof rawKey !== 'string') return false;

    const segments = rawKey.split(/[./\\]/).filter(s => s.length > 0);
    for (const rawSeg of segments) {
      const seg = rawSeg.replace(/\[[^\]]*\]/g, ' ');
      const tokens = seg
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_\-:\s"']+/g, ' ')
        .toLowerCase()
        .split(' ')
        .map(t => t.replace(/[^a-z0-9]/g, ''))
        .filter(t => t.length > 0);

      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (this.SAFE_EXEMPT_TOKENS.has(token)) continue;
        if (this.EXACT_FINANCIAL_TOKENS.has(token)) return true;
        if ((token === 'buy' || token === 'buying') && tokens[i + 1] === 'price') return true;
        if (this.matchesCompoundFinancialToken(token)) return true;
      }
    }

    return false;
  }

  private static matchesCompoundFinancialToken(token: string): boolean {
    for (const stem of this.STRONG_COMPOUND_STEMS) {
      if (token.includes(stem)) return true;
    }

    let rem = token;
    let changed = true;
    while (changed && rem.length > 0) {
      changed = false;
      for (const exempt of this.EXEMPT_BOUNDARY_WORDS) {
        if (rem.startsWith(exempt)) {
          rem = rem.slice(exempt.length);
          changed = true;
          break;
        }
        if (rem.endsWith(exempt)) {
          rem = rem.slice(0, rem.length - exempt.length);
          changed = true;
          break;
        }
      }
    }

    if (rem.length === 0) return false;
    if (this.EXACT_FINANCIAL_TOKENS.has(rem)) return true;

    let stripped = rem;
    let modChanged = true;
    while (modChanged && stripped.length > 0) {
      modChanged = false;
      for (const suffix of this.COMPOUND_SUFFIX_MODIFIERS) {
        if (stripped.length > suffix.length && stripped.endsWith(suffix)) {
          stripped = stripped.slice(0, stripped.length - suffix.length);
          modChanged = true;
          break;
        }
      }
    }

    if (this.EXACT_FINANCIAL_TOKENS.has(stripped)) return true;

    for (const shortStem of this.SHORT_BOUNDARY_STEMS) {
      if (
        rem.startsWith(shortStem) || rem.endsWith(shortStem) ||
        stripped.startsWith(shortStem) || stripped.endsWith(shortStem)
      ) {
        return true;
      }
    }

    return false;
  }
}
```

#### 4.3.5 Hardened Recursive Nested Sanitizer (Exact Bytes & Dense Descriptor Array Security):
Identical to [PHASE_3_2_ARCHITECTURE_DESIGN.md §5](file:///c:/Users/BigSam/Documents/PROJECT%20001/NEW-SAAS/docs/PHASE_3_2_ARCHITECTURE_DESIGN.md#L448-L645):
- Exact JSON serialization semantics for `null` (4 B), `boolean` (4/5 B), finite `number` (`-0 -> 0`, `String(num).length` ASCII B), escaped UTF-8 `string`, `JsonArray`, and `NullProtoJsonObject`.
- Zero-double-counting incremental byte tracking (`ancestorBytes + localBytes`) via `sanitizeObjectInternal` / `sanitizeArrayInternal`; omitted properties and empty child structures contribute **0 bytes**.
- Exposes `sanitizeNestedWithMetrics(obj)` returning `{ value, exactSerializedBytes }` so tests directly verify `exactSerializedBytes === Buffer.byteLength(JSON.stringify(value), 'utf8')`.
- Dense array security: rejects sparse arrays, missing own descriptors, accessors, non-enumerable properties, symbols, named/non-canonical properties, prohibited prototype keys, and unsupported prototypes; reads every value strictly from `descriptor.value` (never `arr[idx]` or `obj[key]`).

---

### 4.4 Task 4: Mandatory RE2 Engine & Configuration Validator
- **Target Files:**
  - `packages/connectors/src/mapping/redos-guard.ts`
  - `packages/connectors/src/mapping/mapping-validator.ts`
- **Dependencies:** `re2` (`^1.21.4`), Tasks 1, 3
- **Objective:** Enforce linear-time regular expression evaluation via native Google RE2, reject inputs $> 1,024$ characters, validate configuration schemas (including `lowStockThreshold` and `currencySymbol`), and eliminate ReDoS vulnerabilities at compile and validation time.

#### ReDoS Defense Architecture:
1. **Single Mandatory Deployment Target:** Native Google RE2 engine via npm `re2` (`^1.21.4`) on Node.js 20+ LTS / 22+ LTS across Linux, macOS, and Windows.
2. **Startup Eager Verification & Failure Halting:** `ReDoSGuard.initialize()` executes on service boot. Native load failure halts startup immediately (`RE2_NATIVE_INITIALIZATION_FAILED`). Fallback to native V8 `RegExp` is strictly prohibited.
3. **Hard Input Length Rejection:** Input strings evaluated by `regex_extract` exceeding **1,024 characters** throw `INPUT_LENGTH_EXCEEDED` (never truncated).
4. **Design-Time Static AST Analysis:**
   - Pattern length capped at 100 characters.
   - Rejects nested quantifiers (`(a+)+`, `(a*)*`, `([a-zA-Z]+)*`).
   - Rejects overlapping alternations with repetition (`(a|a)+`).
   - Emits fatal validation error `REDOS_PATTERN_VULNERABILITY` if unsafe patterns are detected.
5. **Deterministic Complexity:** Guaranteed $\mathcal{O}(N)$ linear-time execution proportional to input length. Zero catastrophic backtracking states.
6. **Future Compatibility Policy:** `@google/re2-wasm` is designated as a separately validated future deployment target, not an automatic runtime fallback.

---

### 4.5 Task 5: Field Mapper Coordinator
- **Target File:** `packages/connectors/src/mapping/field-mapper.ts`
- **Dependencies:** Tasks 1, 2, 3, 4
- **Objective:** Coordinate the execution pipeline for inbound catalog translation and outbound field value mapping with fail-fast error isolation.

#### Execution Contracts:
- **Inbound Catalog Mapping:** Maps raw API response into `ExternalCatalogPage` (`ExternalProduct[]`, `ExternalVariant[]`). Isolates failed records so that one malformed item does not abort the entire batch.
- **Outbound Field Mapping:** Maps SyncPricer update items to target field values using typed storefront DTOs. Uses current fixed endpoints and `POST` method of `CustomApiConnector`.

---

### 4.6 Task 6: Heuristic Schema Discovery & Dry-Run Preview Subsystem
- **Target Files:**
  - `packages/connectors/src/mapping/schema-discovery.ts`
  - `packages/connectors/src/mapping/mapping-preview.ts`
  - `apps/api/src/routes/mapping.ts`
- **Dependencies:** Tasks 4, 5, `packages/engine/src/column-aliases.ts`
- **Objective:** Enable merchants to test mappings against realistic sample payloads with step-by-step traces, and generate heuristic mapping suggestions with mandatory merchant approval.

#### Schema Discovery Specification:
1. **Recursive JSON Tree Traversal:** Flattens sample JSON responses into path-type-value tuples.
2. **Multi-Factor Confidence Scoring (0.0 to 1.0):**
   - Exact leaf match: `1.0`
   - Alias dictionary match (`COLUMN_ALIASES`): `0.85`
   - Fuzzy string similarity: `0.70`
   - Value format heuristic (currency symbol, decimal format, ISO date): `+0.15` bonus
3. **Ambiguity Detection:** Competing paths flagged for merchant disambiguation.
4. **Mandatory Merchant Approval Gate:** Suggestions are presented in the Dry-Run UI for human confirmation. **Suggestions are never auto-activated.**

---

### 4.7 Task 7: Composite Foreign Key Schema, Partial Index & Connector Integration
- **Target Files:**
  - `packages/database/src/schema.sql` (Proposed table definition & constraints)
  - `packages/database/src/repositories/store-field-mapping-repository.ts`
  - `packages/connectors/src/custom-api-connector.ts`
- **Dependencies:** Tasks 1, 5, PostgreSQL RLS
- **Objective:** Persist store field mappings with composite foreign key tenant isolation, partial unique index, fresh transaction retry with row-lock serialization, and immediate connector cost stripping.

#### Database Schema, Composite FK & Partial Unique Index (Proposed):
```sql
-- Step 1: Ensure stores table has composite unique constraint (idempotent)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_stores_tenant_id'
    ) THEN
        ALTER TABLE stores ADD CONSTRAINT uq_stores_tenant_id UNIQUE (tenant_id, id);
    END IF;
END $$;

-- Step 2: Create store_field_mappings with composite foreign key
CREATE TABLE IF NOT EXISTS store_field_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    store_id UUID NOT NULL,
    mapping_type VARCHAR(50) NOT NULL, -- 'inbound_catalog', 'outbound_price', 'outbound_inventory'
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT fk_store_field_mappings_store_tenant 
        FOREIGN KEY (tenant_id, store_id) 
        REFERENCES stores (tenant_id, id) 
        ON DELETE CASCADE,
    UNIQUE (store_id, mapping_type, version)
);

-- Step 3: DATABASE-ENFORCED SINGLE ACTIVE VERSION:
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_field_mappings_single_active
ON store_field_mappings (tenant_id, store_id, mapping_type)
WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_store_field_mappings_lookup 
ON store_field_mappings(tenant_id, store_id, mapping_type, is_active);

ALTER TABLE store_field_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_field_mappings FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_store_field_mappings ON store_field_mappings
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
```

#### Version Immutability, Row Locking & Concurrency Protocol:
1. **Row-Level Serialization Lock:**
   ```sql
   SELECT id FROM stores WHERE id = $1 AND tenant_id = $2 FOR UPDATE;
   ```
2. **Historical Immutability:** Historical records are never updated in-place; new configurations create an incremented `version`.
3. **Fresh Transaction Retry Protocol:** If concurrent transactions race, the partial unique index triggers error `23505`. The repository explicitly issues `ROLLBACK`, waits with exponential backoff (up to 3 attempts: 50ms, 100ms, 200ms), starts a **fresh transaction** (`BEGIN`), re-reads the active version under `FOR UPDATE`, and retries. If retries exhaust, it returns an explicit `HTTP 409 Conflict` with RFC 7807 problem details.
4. **Immediate Connector Stripping:** In `CustomApiConnector.batchPushProducts()`, `StorefrontDtoBuilder.buildStorefrontProductDto()` is invoked on every product item, guaranteeing zero transmission of `costPrice` or nested financial properties before HTTP dispatch.
5. **Default Connector Fallback:** If no active mapping configuration exists for a store, `CustomApiConnector` executes its established fallback parsing logic, ensuring zero regression for existing stores.

---

## 5. Risk Mitigation Matrix

| Risk Category | Potential Impact | Severity | Architectural Mitigation |
| :--- | :--- | :--- | :--- |
| **Cross-Tenant Store Mapping** | Tenant A attaches mapping to Tenant B's store. | Critical | Composite foreign key `FOREIGN KEY (tenant_id, store_id) REFERENCES stores(tenant_id, id)` physically prevents cross-tenant association. |
| **Outbound Financial Cost Leakage** | Internal wholesale costs leaked via DTO or nested attributes. | Critical | Typed `StorefrontProductDto` as primary allowlist + `NestedAttributeSanitizer` (`NullProtoJsonObject`) + tokenized & boundary-aware compound `FinancialKeyMatcher` (checks unambiguous stems before exemption stripping). |
| **Coercion of Missing/Invalid Prices & Stock to 0** | Missing or malformed numeric inputs accidentally overwrite storefront prices or stock to `0`. | Critical | Fail-fast validation in `StorefrontDtoBuilder` and `LocaleAwareMonetaryParser`: missing values throw `MISSING_REQUIRED_VALUE`, malformed/invalid/conflicting/duplicated currency inputs throw `INVALID_NUMERIC_VALUE`, unsupported `currencySymbol` config throws `INVALID_CONFIGURATION`, negatives throw `NEGATIVE_PRICE_PROHIBITED`, ambiguous formats throw `AMBIGUOUS_NUMERIC_FORMAT`, while legitimate explicit zero (`0`, `"0"`, `"$0.00"`) is preserved as `0`. |
| **ReDoS Vulnerability** | Complex regex locks the single-threaded Node.js event loop. | Critical | Mandatory native RE2 linear-time engine (`re2`) + startup check + static AST pattern validation + 1,024-character input length rejection (`INPUT_LENGTH_EXCEEDED`). Native RegExp fallback strictly prohibited. |
| **Stock Status Corruption** | Incompatible status strings violate canonical database constraints. | High | Strict canonical 3-state enum (`'in_stock' \| 'low_stock' \| 'out_of_stock'`). Runtime validation throws `INVALID_STOCK_STATUS`. Precedence rules enforce physical reality: on-hand 0 is always out_of_stock. Explicit out_of_stock holds preserved when qty > 0. Unified `validateLowStockThreshold` (0..10,000, `INVALID_CONFIGURATION`). Backorders separated. |
| **Concurrent Version Collisions** | Two concurrent requests activate conflicting versions. | High | PostgreSQL partial unique index (`WHERE is_active = TRUE`) + `FOR UPDATE` store row locking + fresh transaction retry on `23505` with 409 Conflict fallback. |
| **Prototype Pollution, Sparse Arrays & Resource Exhaustion** | Attacker crafts sparse arrays, inherited getters, or deep/escaped payloads to execute code or exhaust memory. | Critical | `SafePathExtractor` blocks prototype traversal. `NestedAttributeSanitizer` rejects sparse arrays, requires own enumerable data descriptors on every array index and object key, reads strictly from `descriptor.value` (never `arr[idx]`/`obj[key]`), rejects symbols/named array props/custom prototypes/cycles, and tracks exact JSON serialized UTF-8 bytes $\le 65,536$ with zero double-counting and zero bytes for omitted structures. |

---

## 6. Implementation Sequencing & Task Dependencies

```
+---------+--------------------------------------------------------------+--------------------+
| Step    | Task Name                                                    | Prerequisite Tasks |
+---------+--------------------------------------------------------------+--------------------+
| Step 1  | Task 1: Mapping Types & Configuration Schema                 | None               |
| Step 2  | Task 2: Safe Path Extractor                                  | Task 1             |
| Step 3  | Task 3: Storefront DTO Builder, Sanitizer & Pure Operators   | Task 1             |
| Step 4  | Task 4: Mandatory RE2 Engine & Configuration Validator       | Task 1, 3          |
| Step 5  | Task 5: Field Mapper Coordinator                             | Task 1, 2, 3, 4    |
| Step 6  | Task 6: Heuristic Schema Discovery & Dry-Run Preview Subsystem| Task 4, 5          |
| Step 7  | Task 7: Composite FK Schema, Partial Unique Index & Connector| Task 1, 5          |
+---------+--------------------------------------------------------------+--------------------+
```

---

## 7. Owner Decision Register

| Decision Item | Owner Decision | Architectural Resolution in Final Implementation Plan |
| :--- | :--- | :--- |
| **Dedicated Mapping Table** | Approved in principle | Dedicated `store_field_mappings` table with partial unique index for single active version. |
| **Composite FK Isolation** | Mandatory | `FOREIGN KEY (tenant_id, store_id) REFERENCES stores(tenant_id, id)` backed by idempotent `UNIQUE (tenant_id, id)`. |
| **Primary Field Allowlist** | Mandatory Typed DTO | `StorefrontProductDto` as primary allowlist; original product object spread strictly prohibited. |
| **Exact JSON Byte Accounting** | Mandatory Exact Parity | Exact serialization semantics for all types including numbers (`-0 -> 0`, scientific notation); zero-double-count incremental tracker; omitted properties/structures contribute 0 bytes; tests assert parity with `Buffer.byteLength(JSON.stringify(sanitized), 'utf8')`. |
| **Array Security** | Mandatory Dense Descriptor Reads | Rejects sparse arrays, missing descriptors, accessors, non-enumerable props, symbols, named properties, and unsupported prototypes; reads strictly from `descriptor.value` (never `arr[idx]`). |
| **Financial Key Matching** | Tokenized & Compound Algorithm | Replaces unrestricted substring matching with 4-stage tokenization and boundary-aware compound detection; checks strong stems before iterative exemption stripping. |
| **Currency Validation & Identity** | Canonical Whitelist + Runtime Type Check + Hint-Only | Validates runtime type of explicitly supplied `options.currencySymbol` (`typeof === 'string'`) before `.trim()`, rejecting `null`, explicit `undefined`, numbers, booleans, arrays, objects, empty/whitespace strings, and unsupported markers (`INVALID_CONFIGURATION`); rejects unsupported, duplicated, conflicting, and misplaced input markers (`INVALID_NUMERIC_VALUE`); returns pure `number` (hint-only, currency identity stored separately). |
| **Numeric & Zero Preservation** | Explicit Measurable Contracts | Legitimate zero (`0`, `"0"`, `"$0.00"`) is preserved as `0`; missing values throw `MISSING_REQUIRED_VALUE`; invalid/malformed/negative/ambiguous values throw exact error codes. |
| **Stock Threshold & Holds** | Unified Contract + Hold Safe | Unified `validateLowStockThreshold` (0..10,000, default 5, `INVALID_CONFIGURATION`). Qty 0 is always `'out_of_stock'`; explicit external holds preserved when qty $> 0$. |
| **RE2 Deployment Target** | Mandatory Native RE2 | Native `re2` (`^1.21.4`) on Node 20/22 LTS; startup failure halts; V8 RegExp fallback prohibited; 1,024-char rejection (`INPUT_LENGTH_EXCEEDED`). |
| **Activation Concurrency** | Mandatory Lock & Fresh Retry | `FOR UPDATE` store row locking + partial unique index + fresh transaction retry on `23505` with 409 Conflict fallback. |
| **Relative Benchmark Targets** | Calibrated Methodology | Algorithmic complexity bounds ($\mathcal{O}(D)$, $\mathcal{O}(P+B)$, $\mathcal{O}(N)$, $\mathcal{O}(R \cdot F)$) relative to hardware calibration runs. |
| **TypeScript Acceptance** | Two-Tier Criteria | `AC-3.2-01A` (0 new diagnostics in P3.2 files); `AC-3.2-01B` (monorepo 28 baseline diagnostics tracked). |
| **Application Code Implementation** | Strictly NOT Authorized | Planning and architecture documentation only; zero code implementation. |

---

## 8. Technical Record Qualification & Acceptance Reporting Structure

1. **Pre-Phase 3.2 Baseline Qualification (VERIFIED FACT):**
   - The reported **179 automated tests** in `NEW-SAAS` reflect the verified platform baseline following Phase 3.1 acceptance. They confirm that existing functionality is operational before Phase 3.2 coding begins.
2. **Tracked TypeScript Diagnostics (VERIFIED FACT):**
   - The **28 TypeScript diagnostics across 10 non-Phase 3.1 files** identified in previous audits remain tracked in the project technical record. They are not hidden or resolved by passing unit tests.
3. **Phase 3.2 Acceptance Reporting Contract:**
   When Phase 3.2 implementation is completed, the acceptance report will present separate, structured accounting for:
   - Existing baseline tests (179 tests).
   - New Phase 3.2 unit and integration tests.
   - Combined full monorepo test suite results.
   - Comprehensive TypeScript diagnostics status across all packages (`AC-3.2-01A` and `AC-3.2-01B`).
   - Code coverage delta.
   - Security and adversarial test suite results.

**STOPPING CONDITION: AWAITING FORMAL OWNER AUTHORIZATION BEFORE ANY PHASE 3.2 CODE IMPLEMENTATION.**
