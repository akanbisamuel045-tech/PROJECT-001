# SYNCPRICER: PHASE 3.2 ARCHITECTURE SPECIFICATION
## Declarative Field Mapping and Transformer Engine

**Document ID:** `SP-ARCH-PHASE-3-2`  
**Target Repository:** `NEW-SAAS`  
**Target Phase:** Phase 3.2 — Declarative Field Mapping and Transformer Engine  
**Date:** November 18, 2026 (Final Targeted Owner Correction Revision)  
**Status:** ARCHITECTURAL SPECIFICATION & TECHNICAL CONTRACT — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Reference Repositories:** `DEVICE-PRO` (`afabd77`) — Strictly Read-Only Reference Material

---

## 1. Executive Architectural Summary

### 1.1 Scope Boundaries & Supported JSON Structures
SyncPricer is an independent, multi-tenant B2B SaaS platform engineered to automate bulk pricing and catalog management for multichannel merchants. The primary strategic objective is **first-class compatibility with custom ecommerce websites** (Laravel, custom PHP, Node.js/Express, Next.js, Python/Django, Java/Spring Boot, ASP.NET Core) through a configurable, declarative transformation framework.

Phase 3.2 eliminates hardcoded JSON property assumptions in `CustomApiConnector` by introducing a **Declarative Field Mapping and Transformer Engine**. This engine enables merchants to configure bidirectional transformations between **supported external JSON API schemas** and SyncPricer's canonical data models via pure JSON configuration, with zero custom programming, zero dynamic code evaluation (`eval`), and mathematically verifiable execution safety.

Compatibility is guaranteed for **supported JSON catalog structures** that can be represented through documented path extraction syntax, declarative mapping rules, and deterministic transformation operators. Non-JSON payloads (XML, SOAP, EDI), recursive parent-child graphs beyond 5 levels, arbitrary merchant JavaScript execution, and unstructured web scraping are explicitly out of scope.

### 1.2 Strict Operating Constraints & Architectural Directives
1. **Planning Only:** This specification governs architecture, interfaces, validation rules, algorithms, and database schemas. **No code implementation or dependency modification is authorized.**
2. **Primary Field Allowlist via Typed Storefront DTO:** Outbound storefront synchronization is governed strictly by an explicit, typed `StorefrontProductDto` (`STOREFRONT_PERMITTED_FIELDS`). Original product object spread (`...source`) is prohibited. Internal wholesale costs (`cost_price`, `costPrice`, supplier IDs, internal margins) are excluded by construction.
3. **Secondary Defense-in-Depth via Tokenized Financial Key Matcher:** Nested semi-structured attributes (`specifications`, `customFields`) are sanitized recursively. `FinancialKeyMatcher` replaces unrestricted substring matching with a deterministic **tokenization and boundary-aware compound detection algorithm**:
   - Path segments are split on `/`, `\`, `.` and tokenized across `camelCase`, `PascalCase`, acronyms (`COGSAmount`), and delimiters (`_`, `-`, `:`, whitespace) without merging across delimiter boundaries (preventing cross-boundary false positives like `eco_storage`, `iceland_edition`, and `eco_gs_rating`).
   - Exact safe tokens (`costume`, `costumes`, `customer`, `customers`, `custom`, `customs`, `accost`, `accosted`, `accosting`, `accosts`) are exempted per token only; exact financial tokens and two-token phrases (`buy price`, `buying price`) match immediately.
   - Within a single concatenated token, strong unambiguous compound financial stems (`wholesale`, `supplier`, `margin`, `markup`, `purchase`, `buyprice`, `buyingprice`, `costprice`, `landedcost`, `unitcost`) are evaluated **before** exemption stripping so overlapping terms (e.g. `accostprice`) cannot be hidden. Leading/trailing exempt words are then stripped iteratively (handling repeated occurrences such as `costumecostumecost` vs `costumecostume`), followed by boundary-aware suffix/prefix matching for short stems (`cost`, `cogs`, `landed`).
   - The matcher is a secondary safeguard; the typed DTO allowlist remains the primary confidentiality boundary.
4. **Hardened Recursive Nested Property Sanitizer, Exact JSON Byte Accounting & Dense Descriptor Array Security:**
   - Intermediate dictionaries are instantiated with `Object.create(null)` and maintain a null prototype throughout the security boundary (`NullProtoJsonObject`), eliminating `Object.prototype` inheritance.
   - All `any` types are strictly eliminated from sanitizer contracts, return types, and intermediate variables.
   - **Defensive Object & Array Security:**
     * Objects must have prototype `null` or `Object.prototype`. Arrays must have prototype `Array.prototype`. Custom prototypes or class instances throw `UNSUPPORTED_DATA_TYPE`.
     * **Sparse arrays are strictly rejected:** Every index `0 <= idx < arr.length` MUST have its own data property descriptor (`Object.getOwnPropertyDescriptor(arr, String(idx))`). Missing descriptors (sparse holes) throw `UNSUPPORTED_DATA_TYPE`.
     * **Accessor descriptors (getters/setters) are strictly rejected** on both objects and array indices (`descriptor.get || descriptor.set || !('value' in descriptor)` throws `UNSUPPORTED_DATA_TYPE`).
     * **Verified Descriptor Reads Only:** Values on both objects and arrays are read strictly from `descriptor.value` — **never** via `obj[key]` or `arr[idx]` — preventing inherited `Array.prototype` or `Object.prototype` getters from executing.
     * Symbol property keys (`Object.getOwnPropertySymbols(node)`) strictly throw `UNSUPPORTED_DATA_TYPE` on both objects and arrays.
     * Arrays are inspected via `Object.getOwnPropertyNames(arr)`: any own property other than `'length'` and canonical indices `0..arr.length-1` throws `UNSUPPORTED_DATA_TYPE` (or `PROTOTYPE_POLLUTION_ATTEMPT` for `__proto__`, `constructor`, `prototype`).
   - Prohibited prototype keys (`__proto__`, `constructor`, `prototype`) strictly throw `PROTOTYPE_POLLUTION_ATTEMPT`.
   - Arrays exceeding 50 elements strictly throw `ARRAY_LIMIT_EXCEEDED` (never silently truncated).
   - Multidimensional arrays strictly throw `MULTIDIMENSIONAL_ARRAY_PROHIBITED`.
   - In arrays, `undefined` items throw `UNSUPPORTED_DATA_TYPE`, while `null` items are preserved as `null` (4 UTF-8 bytes) to keep array indexing stable.
   - In objects, `null` and `undefined` properties are omitted cleanly.
   - Cyclic references in objects or arrays throw `CYCLIC_REFERENCE_DETECTED` (with `finally` cleanup of `state.visited`).
   - **Exact JSON Serialized Byte Accounting ($\le 65,536$ bytes):**
     * Exact JSON serialization semantics are defined for every supported `JsonValue` (`null`, `boolean`, finite `number` with `-0` normalized to `0`, JSON-escaped UTF-8 `string`, `JsonArray`, `NullProtoJsonObject`).
     * Calculated bytes are tracked incrementally via scoped `ancestorBytes` + `localBytes` without double-counting nested nodes and without upfront serialization.
     * Omitted properties (`null`, `undefined`, stripped financial keys) and omitted empty child objects/arrays contribute **exactly zero bytes** (zero key bytes, zero comma bytes, zero bracket/brace bytes).
     * Tests MUST verify `calculatedBytes === Buffer.byteLength(JSON.stringify(sanitized), 'utf8')` across all supported JSON value types, escapes, surrogate pairs, nested structures, and omitted properties.
     * Resource limits: maximum depth $\le 5$ (`PAYLOAD_DEPTH_EXCEEDED`), total inspected properties $\le 100$ (`PAYLOAD_SIZE_EXCEEDED`), and exact serialized UTF-8 bytes $\le 65,536$ (`PAYLOAD_SIZE_EXCEEDED`).
5. **Shared Locale-Aware Monetary Parser, Complete Input Validation & Currency Marker Contract:**
   - A single shared `LocaleAwareMonetaryParser` executes numeric and price parsing across `validateRetailPrice()`, `validateCompareAtPrice()`, and the `parse_price` transformation operator.
   - **Currency Identity Contract:** `LocaleAwareMonetaryParser.parse()` uses currency markers **strictly as a validation and stripping hint** and returns a pure finite 2-decimal `number`. It does **not** preserve or return currency identity. Currency identity is managed separately via store configuration or an explicitly mapped `currency` field (e.g. `StorefrontPriceUpdateDto.currency`).
   - **Canonical Marker & Runtime Type Validation:** When `options.currencySymbol` is explicitly supplied (detected via `Object.prototype.hasOwnProperty.call(options, 'currencySymbol')`), `validateConfiguredCurrencySymbol(rawMarker: unknown)` validates runtime type **before** calling `.trim()` or any string operation. Only non-empty strings are accepted; `null`, explicitly supplied `undefined`, numbers, booleans, arrays, objects, empty strings, whitespace-only strings, and unsupported markers strictly throw `INVALID_CONFIGURATION`. Non-empty strings are validated against `SUPPORTED_CURRENCY_SYMBOLS` and `SUPPORTED_CURRENCY_CODES`.
   - **Strict Marker Enforcement:** At most one canonical currency marker may appear (either single prefix OR single suffix). Unsupported markers (`"XYZ 49.99"`), duplicated markers (`"$$49.99"`, `"$49.99 $"`, `"USD 49.99 USD"`), conflicting markers (`"$49.99 EUR"`, or `"€ 49.99"` when `options.currencySymbol: '$'`), and misplaced/embedded markers (`"12$99"`, `"12USD99"`) strictly throw `INVALID_NUMERIC_VALUE`.
   - Complete input validation rejects malformed separators (`..`, `,,`, `,.`), trailing letters, or non-numeric characters.
   - Missing required retail prices throw `MISSING_REQUIRED_VALUE`. Invalid strings, `NaN`, and `Infinity` throw `INVALID_NUMERIC_VALUE`. Negative prices throw `NEGATIVE_PRICE_PROHIBITED`. Ambiguous formats (`"1,250"`, `"1.250"`) without explicit configuration throw `AMBIGUOUS_NUMERIC_FORMAT`. Explicitly supplied legitimate zero (`0`, `"0"`, `"$0.00"`) is preserved as `0`.
   - `validateCompareAtPrice()`: Optional absence (`undefined`, `null`, `""`) returns `null`. Supplied invalid values strictly throw `INVALID_NUMERIC_VALUE`, `NEGATIVE_PRICE_PROHIBITED`, or `AMBIGUOUS_NUMERIC_FORMAT`. Explicitly supplied legitimate zero is preserved as `0`.
6. **Strict Stock Quantity Validation & Inventory Bounds:**
   - `validateStockQuantity()`: Missing values (`undefined`, `null`, `""`) throw `MISSING_REQUIRED_VALUE`.
   - Validated as a finite, non-fractional, safe non-negative integer $\le 2,147,483,647$ (`MAX_SUPPORTED_INVENTORY_QUANTITY`). Legitimate zero (`0`, `"0"`) is preserved as `0`.
   - Pure integer strings (`"45"`) and strictly formatted 3-digit groupings (`"1,000"`, `"1 000"`) pass.
   - Malformed groupings (`"1,2"`, `"1,2,3"`), fractions (`"45.8"`, `12.5`), negative numbers, non-safe integers, and values $> 2,147,483,647$ strictly throw `INVALID_NUMERIC_VALUE`.
7. **Unified Low-Stock Threshold Validation & Precedence Hierarchy:**
   - Low-stock threshold is validated at runtime via `StorefrontDtoBuilder.validateLowStockThreshold()` as a finite, non-negative integer $\le 10,000$ (default = 5). Invalid configurations throw `INVALID_CONFIGURATION`.
   - Physical Reality Rule: If on-hand `stockQuantity === 0`, stock status is ALWAYS `'out_of_stock'`, regardless of external status.
   - Explicit External Status Precedence: If `stockQuantity > 0` and an explicit valid canonical external status is supplied (`'in_stock'`, `'low_stock'`, or `'out_of_stock'`), external status takes precedence (preserving administrative holds).
   - Derivation Fallback: If external status is omitted or unmapped, status is derived deterministically: `stockQuantity > lowStockThreshold ? 'in_stock' : 'low_stock'`.
   - Backorder permission is stored separately in `specifications.backorder_allowed = true`, while `stockQuantity` remains actual on-hand stock ($= 0$).
8. **Single Mandatory RE2 Deployment Target:**
   - Regular expression execution mandates the native Google RE2 engine via npm `re2` (version policy `^1.21.4`).
   - Supported runtimes: Node.js 20.x LTS and Node.js 22.x LTS (minimum Node.js 20.11.0+).
   - Supported platforms: Linux x86_64, Linux ARM64, macOS ARM64, macOS x86_64, Windows x64.
   - Eager initialization on service startup; failure to load native bindings halts service startup with `RE2_NATIVE_INITIALIZATION_FAILED`. Fallback to native V8 `RegExp` is strictly prohibited.
   - Input strings exceeding 1,024 characters strictly throw `INPUT_LENGTH_EXCEEDED` (never silently truncated).
   - Static AST analysis at configuration validation time rejects nested quantifiers and overlapping alternations (`REDOS_PATTERN_VULNERABILITY`).
   - `@google/re2-wasm` is designated as a separately validated future deployment target for non-native environments, not an automatic runtime fallback.
9. **Composite Foreign Key Database Tenant Isolation:** The `store_field_mappings` table references `stores` via a composite foreign key `(tenant_id, store_id) REFERENCES stores(tenant_id, id) ON DELETE CASCADE`, backed by an idempotent composite unique constraint `UNIQUE (tenant_id, id)` on `stores`.
10. **Database-Enforced Single Active Version, Row-Locking & Fresh Transaction Retries:** The `store_field_mappings` table guarantees a single active version per store and mapping type via a PostgreSQL partial unique index (`WHERE is_active = TRUE`). Activation concurrency is serialized via `SELECT id FROM stores WHERE id = $1 AND tenant_id = $2 FOR UPDATE;`. Concurrent race conditions triggering PostgreSQL error `23505` execute an explicit `ROLLBACK`, wait with exponential backoff, start a **fresh transaction** (`BEGIN`), and retry up to 3 times before returning `HTTP 409 Conflict`. Historical versions remain strictly immutable.
11. **Type Safety & Strict Validation Boundaries:** All `any` types in mapping contracts are replaced with `unknown` or validated JSON types (`JsonValue`, `JsonObject`, `JsonArray`, `NullProtoJsonObject`). Untrusted data must cross an explicit runtime validation boundary before entering transformation operators.
12. **Relative Benchmark Methodology & Complexity Bounds:** Universal wall-clock millisecond targets are hardware-dependent. Benchmarks assert algorithmic complexity bounds ($\mathcal{O}(D)$, $\mathcal{O}(P+B)$, $\mathcal{O}(N)$, $\mathcal{O}(R \cdot F)$) evaluated relative to calibrated hardware baseline runs.
13. **Two-Tier TypeScript Acceptance Criteria:**
    - `AC-3.2-01A`: Zero new TypeScript diagnostics in Phase 3.2 target files (`NEW_TS_DIAGNOSTICS = 0`).
    - `AC-3.2-01B`: Monorepo technical record separately accounts for the 28 tracked baseline diagnostics across 10 non-Phase 3.1 files.

---

## 2. Declarative Transformation Architecture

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

## 3. Core TypeScript Interfaces & Schema Contracts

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

## 4. Shared Locale-Aware Monetary Parser & DTO Construction

### 4.1 Shared Locale-Aware Monetary Parser & Currency Marker Policy

#### Currency Identity Policy (Parsing Hint Only)
`LocaleAwareMonetaryParser.parse()` uses currency markers **strictly as a validation and stripping hint** and returns a pure finite 2-decimal `number`. It does **not** preserve or return currency identity. Store-level or item-level currency identity is stored separately in dedicated currency fields (e.g. `StorefrontPriceUpdateDto.currency`).

#### Marker Validation Rules
1. **Canonical Whitelist:** Supported currency markers are strictly limited to `SUPPORTED_CURRENCY_SYMBOLS` (`R$`, `zł`, `kr`, `$`, `€`, `£`, `¥`, `₦`, `₹`, `₩`, `₱`, `₴`, `₫`) and `SUPPORTED_CURRENCY_CODES` (`USD`, `EUR`, `GBP`, `CAD`, `AUD`, `JPY`, `NGN`, `INR`, `CHF`, `CNY`, `BRL`, `PLN`, `SEK`, `NOK`, `DKK`).
2. **Configuration & Runtime Type Validation:** When `options.currencySymbol` is explicitly supplied (`Object.prototype.hasOwnProperty.call(options, 'currencySymbol')`), `validateConfiguredCurrencySymbol(rawMarker: unknown)` validates that `typeof rawMarker === 'string'` **before** calling `.trim()` or any string operation. Non-string values (`null`, explicitly supplied `undefined`, numbers, booleans, arrays, objects), empty strings, whitespace-only strings, and strings outside `SUPPORTED_CURRENCY_SYMBOLS` / `SUPPORTED_CURRENCY_CODES` strictly throw `TransformationError('INVALID_CONFIGURATION', 'currencySymbol', ...)`. Non-empty strings match exact canonical symbols or uppercase-normalized ISO 4217 codes.
3. **Single Marker Placement (Prefix OR Suffix Only):** At most ONE canonical currency marker is allowed per string input—either a single leading prefix OR a single trailing suffix (never both).
4. **Strict Rejection:**
   - Unsupported markers (`"XYZ 49.99"`, `"BTC 1.50"`) $\implies$ `INVALID_NUMERIC_VALUE`.
   - Duplicated markers (`"$$49.99"`, `"$49.99 $"`, `"USD 49.99 USD"`) $\implies$ `INVALID_NUMERIC_VALUE`.
   - Conflicting markers (`"$49.99 EUR"`, or input `"€ 49.99"` when `options.currencySymbol: '$'`) $\implies$ `INVALID_NUMERIC_VALUE`.
   - Misplaced/embedded markers (`"12$99"`, `"12USD99"`, `"100 kr 50"`) $\implies$ `INVALID_NUMERIC_VALUE`.
   - Bare numeric strings without any marker (e.g. `"49.99"`) remain valid even when `options.currencySymbol` is configured.

```typescript
export class LocaleAwareMonetaryParser {
  // Ordered longest-first so multi-char symbols ('R$', 'zł', 'kr') match before single-char symbols ('$')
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

  /**
   * Validates runtime type and canonical membership of options.currencySymbol
   * before performing any string operation. Rejects null, explicitly supplied undefined,
   * numbers, booleans, arrays, objects, empty/whitespace-only strings, and unsupported
   * markers with INVALID_CONFIGURATION.
   */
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
    if (this.SUPPORTED_CURRENCY_SYMBOL_SET.has(trimmed)) {
      return trimmed;
    }
    const upper = trimmed.toUpperCase();
    if (this.SUPPORTED_CURRENCY_CODE_SET.has(upper)) {
      return upper;
    }
    throw new TransformationError(
      'INVALID_CONFIGURATION',
      'currencySymbol',
      `Unsupported currencySymbol '${rawMarker}'. Must be a supported canonical symbol or ISO 4217 code.`,
      rawMarker
    );
  }

  /**
   * Extracts at most one canonical currency marker from either the prefix OR the suffix.
   * Rejects duplicated, conflicting, unsupported, or embedded markers.
   */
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

    // Reject both prefix and suffix markers (duplicated or conflicting, e.g. "$49.99 $" or "$49.99 EUR")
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
      // Reject duplicated second marker (e.g. "$$49.99", "USD USD 49.99")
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

  /**
   * Parses monetary input into a canonical 2-decimal finite number.
   * Currency markers serve strictly as validation/stripping hints; currency identity is not returned.
   */
  public static parse(
    val: unknown,
    fieldName: string,
    options?: MonetaryParseOptions
  ): number {
    // Validate options.currencySymbol whenever explicitly supplied (including undefined/null/non-strings)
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

    // Negative sign check
    if (trimmed.includes('-') || trimmed.includes('(') || trimmed.includes(')')) {
      throw new TransformationError('NEGATIVE_PRICE_PROHIBITED', fieldName, `Negative monetary price is prohibited: "${val}"`, val);
    }

    const working = this.stripAndValidateCurrencyMarker(trimmed, fieldName, configuredMarker);
    if (!working) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Monetary value contains only a currency marker without digits: "${val}"`, val);
    }

    // Complete-input character validation: only digits, dot, comma, and single space permitted after marker stripping
    if (!/^[0-9., ]+$/.test(working)) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Monetary string contains unsupported, misplaced, or trailing non-numeric characters: "${val}"`,
        val
      );
    }

    // Reject adjacent separators or standalone separator
    if (/[., ]{2,}/.test(working) || /^[., ]$/.test(working)) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed separators in monetary string: "${val}"`, val);
    }

    // Handle explicit separator options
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

      if (dec === ',') {
        normalized = normalized.replace(',', '.');
      }

      const num = Number(normalized);
      if (Number.isNaN(num) || !Number.isFinite(num)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Monetary price is not a finite number: "${val}"`, val);
      }
      const rounded = Number(num.toFixed(2));
      return Object.is(rounded, -0) ? 0 : rounded;
    }

    // Unambiguous heuristics when options.decimalSeparator is omitted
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
        // US format: 1,299.95
        if (!/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(working)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed grouping in monetary price: "${val}"`, val);
        }
        normalized = working.replace(/,/g, '');
      } else {
        // European format: 1.299,95
        if (!/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(working)) {
          throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Malformed grouping in monetary price: "${val}"`, val);
        }
        normalized = working.replace(/\./g, '').replace(',', '.');
      }
    } else if (hasComma) {
      if (/^\d+,\d{2}$/.test(working)) {
        normalized = working.replace(',', '.'); // Standard cents
      } else if (/^\d{1,3}(,\d{3}){2,}$/.test(working)) {
        normalized = working.replace(/,/g, ''); // Multi-group thousands integer
      } else if (/^\d{1,3},\d{3}$/.test(working)) {
        // Single comma followed by 3 digits: ambiguous without explicit configuration
        throw new TransformationError(
          'AMBIGUOUS_NUMERIC_FORMAT',
          fieldName,
          `Ambiguous monetary format: "${val}". Configure explicit decimalSeparator or locale.`,
          val
        );
      } else if (/^\d+,\d{1}$/.test(working)) {
        normalized = working.replace(',', '.');
      } else {
        throw new TransformationError('INVALID_NUMERIC_VALUE', fieldName, `Invalid monetary price format: "${val}"`, val);
      }
    } else if (hasDot) {
      if (/^\d+\.\d{1,2}$/.test(working)) {
        normalized = working; // Standard dot decimal
      } else if (/^\d{1,3}(\.\d{3}){2,}$/.test(working)) {
        normalized = working.replace(/\./g, ''); // Multi-group thousands integer
      } else if (/^\d{1,3}\.\d{3}$/.test(working)) {
        // Single dot followed by 3 digits: ambiguous without explicit configuration
        throw new TransformationError(
          'AMBIGUOUS_NUMERIC_FORMAT',
          fieldName,
          `Ambiguous monetary format: "${val}". Configure explicit decimalSeparator or locale.`,
          val
        );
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

### 4.2 Storefront DTO Construction & Stock Validation
```typescript
export class StorefrontDtoBuilder {
  public static readonly DEFAULT_LOW_STOCK_THRESHOLD = 5;
  public static readonly MAX_LOW_STOCK_THRESHOLD = 10_000;
  public static readonly MAX_SUPPORTED_INVENTORY_QUANTITY = 2_147_483_647; // 32-bit signed int max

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
    if (val === undefined || val === null) {
      return this.DEFAULT_LOW_STOCK_THRESHOLD;
    }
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

    // Rule 1: Physical Reality Rule — on-hand 0 is ALWAYS out_of_stock
    if (stockQuantity === 0) return 'out_of_stock';

    // Rule 2: Explicit External Status Precedence when stockQuantity > 0
    if (rawStatus !== null && rawStatus !== undefined && rawStatus !== '') {
      const statusStr = String(rawStatus).trim().toLowerCase();
      if (this.VALID_STOCK_STATUSES.has(statusStr as CanonicalStockStatus)) {
        return statusStr as CanonicalStockStatus; // Preserves explicit 'out_of_stock' administrative hold
      }
      throw new TransformationError(
        'INVALID_STOCK_STATUS',
        'stockStatus',
        `Invalid stock status '${String(rawStatus)}'. Must be one of: in_stock, low_stock, out_of_stock`,
        rawStatus
      );
    }

    // Rule 3: Derivation Fallback
    return stockQuantity > threshold ? 'in_stock' : 'low_stock';
  }
}
```

---

## 5. Hardened Recursive Nested Property Sanitizer

### 5.1 Exact JSON Serialization Semantics (RFC 8259 / ECMA-262 Parity)
Every retained value in the sanitized output has an exact, deterministic UTF-8 byte length matching `Buffer.byteLength(JSON.stringify(sanitized), 'utf8')`:

| Supported JSON Type | Canonical Serialization Rule | Exact UTF-8 Byte Length |
| :--- | :--- | :--- |
| **`null`** *(arrays only)* | Serializes as literal `null`. | `4` bytes. |
| **`boolean`** | Serializes as `true` or `false`. | `4` bytes (`true`) or `5` bytes (`false`). |
| **`number`** | Non-finite (`NaN`, `±Infinity`) rejected (`INVALID_NUMERIC_VALUE`). Negative zero (`-0`) normalized to `0`. Finite numbers serialize per ECMA-262 `Number::toString` ASCII format (integers, decimals, scientific notation e.g. `1e+21`, `1e-7`). | `String(normalizedNum).length` bytes (pure 1-byte ASCII). |
| **`string`** | Enclosing quotes `""` (`2` bytes) + JSON-escaped UTF-8 content: `\"`, `\\`, `\b`, `\t`, `\n`, `\f`, `\r` (`2` bytes each); other `< 0x20` control chars `\u00xx` (`6` bytes); `0x20..0x7f` (`1` byte); `0x80..0x7ff` (`2` bytes); `0x800..0xffff` non-surrogate (`3` bytes); valid surrogate pairs (`4` bytes). Unpaired surrogates rejected (`UNSUPPORTED_DATA_TYPE`). | `computeJsonEscapedUtf8Length(str)` bytes. |
| **`JsonArray`** | `[` + `]` (`2` bytes) + `items.length - 1` commas + sum of element bytes. Empty / all-omitted arrays return `undefined` and are omitted from parent. | `2 + max(0, M - 1) + sum(itemBytes)` (or `0` if omitted). |
| **`NullProtoJsonObject`** | `{` + `}` (`2` bytes) + `keys.length - 1` commas + sum of `"key":value` bytes. Omitted properties (`null`, `undefined`, stripped financial keys, omitted empty children) contribute **0 bytes**. | `2 + max(0, N - 1) + sum(keyBytes + 1 + valBytes)` (or `0` if omitted). |

### 5.2 Sanitizer Implementation Contract (Zero Double-Counting & Verified Descriptor Reads)

```typescript
export interface SanitizerState {
  propertyCount: number;
  visited: Set<object>;
}

interface InternalSanitizedNode<T extends JsonValue> {
  readonly value: T;
  readonly bytes: number;
}

export class NestedAttributeSanitizer {
  public static readonly MAX_DEPTH = 5;
  public static readonly MAX_PROPERTIES = 100;
  public static readonly MAX_SERIALIZED_BYTES = 65536; // 64 KB
  public static readonly MAX_ARRAY_LENGTH = 50;
  private static readonly PROHIBITED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  /**
   * Deterministically calculates UTF-8 byte length for JSON-escaped strings including quotes.
   * Rejects malformed Unicode (unpaired surrogates).
   */
  public static computeJsonEscapedUtf8Length(str: string, field = 'string'): number {
    let bytes = 2; // Enclosing double quotes ""
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code === 0x22 || code === 0x5c) {
        bytes += 2; // \" or \\
      } else if (code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d) {
        bytes += 2; // \b, \t, \n, \f, \r
      } else if (code < 0x20) {
        bytes += 6; // \u00xx
      } else if (code <= 0x7f) {
        bytes += 1;
      } else if (code <= 0x7ff) {
        bytes += 2;
      } else if (code >= 0xd800 && code <= 0xdbff) {
        if (i + 1 < str.length) {
          const next = str.charCodeAt(i + 1);
          if (next >= 0xdc00 && next <= 0xdfff) {
            bytes += 4; // Valid 4-byte UTF-8 surrogate pair
            i++;
            continue;
          }
        }
        throw new TransformationError('UNSUPPORTED_DATA_TYPE', field, 'Malformed Unicode: unpaired high surrogate detected');
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        throw new TransformationError('UNSUPPORTED_DATA_TYPE', field, 'Malformed Unicode: unpaired low surrogate detected');
      } else {
        bytes += 3;
      }
    }
    return bytes;
  }

  /**
   * Normalizes finite numbers (-0 -> 0) and returns exact ECMA-262 JSON ASCII byte length.
   */
  public static normalizeAndMeasureNumber(val: number, field: string): { value: number; bytes: number } {
    if (!Number.isFinite(val) || Number.isNaN(val)) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Numeric value is not finite: ${val}`, val);
    }
    const normalized = Object.is(val, -0) ? 0 : val;
    return { value: normalized, bytes: String(normalized).length };
  }

  /**
   * Public entry point returning the frozen NullProtoJsonObject (or undefined if empty).
   */
  public static sanitizeNested(obj: unknown): NullProtoJsonObject | undefined {
    const res = this.sanitizeNestedWithMetrics(obj);
    return res?.value;
  }

  /**
   * Returns both the sanitized NullProtoJsonObject and its exact calculated serialized UTF-8 byte length.
   * Unit tests assert: result.exactSerializedBytes === Buffer.byteLength(JSON.stringify(result.value), 'utf8').
   */
  public static sanitizeNestedWithMetrics(obj: unknown): SanitizedNestedResult | undefined {
    if (obj === null || obj === undefined) return undefined;
    const state: SanitizerState = { propertyCount: 0, visited: new Set() };
    const res = this.sanitizeObjectInternal(obj, 0, state, 0);
    if (!res) return undefined;
    return { value: res.value, exactSerializedBytes: res.bytes };
  }

  private static sanitizeObjectInternal(
    obj: unknown,
    currentDepth: number,
    state: SanitizerState,
    ancestorBytes: number
  ): InternalSanitizedNode<NullProtoJsonObject> | undefined {
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', 'nestedAttributes', 'Expected plain object');
    }

    // Defensive Prototype & Class Instance Check
    const proto = Object.getPrototypeOf(obj);
    if (proto !== null && proto !== Object.prototype) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', 'nestedAttributes', `Non-plain object type rejected: ${obj.constructor?.name ?? 'Unknown'}`);
    }

    // Symbol-Keyed Properties Check
    if (Object.getOwnPropertySymbols(obj).length > 0) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', 'nestedAttributes', 'Symbol-keyed properties are strictly prohibited');
    }

    // Cyclic Reference Check
    if (state.visited.has(obj)) {
      throw new TransformationError('CYCLIC_REFERENCE_DETECTED', 'nestedAttributes', 'Cyclic object reference detected');
    }
    state.visited.add(obj);

    try {
      if (currentDepth > this.MAX_DEPTH) {
        throw new TransformationError('PAYLOAD_DEPTH_EXCEEDED', 'nestedAttributes', `Nested object depth exceeds limit of ${this.MAX_DEPTH}`);
      }

      const result: NullProtoJsonObject = Object.create(null);
      const ownNames = Object.getOwnPropertyNames(obj);
      let localBytes = 2; // Enclosing {}
      let retainedCount = 0;

      for (const key of ownNames) {
        // 1. Prohibited Prototype Key Check
        if (this.PROHIBITED_KEYS.has(key)) {
          throw new TransformationError('PROTOTYPE_POLLUTION_ATTEMPT', key, `Prohibited prototype key '${key}' detected`);
        }

        // 2. Own Property Descriptor Check (Reject Getters/Setters; Read Directly from descriptor.value)
        const descriptor = Object.getOwnPropertyDescriptor(obj, key);
        if (!descriptor) continue;
        if (descriptor.get || descriptor.set || !('value' in descriptor)) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', key, `Accessor properties (getters/setters) are strictly prohibited for key: "${key}"`);
        }
        if (!descriptor.enumerable) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', key, `Non-enumerable property '${key}' is prohibited`);
        }

        // 3. Aggregate Property Count Limit
        state.propertyCount++;
        if (state.propertyCount > this.MAX_PROPERTIES) {
          throw new TransformationError('PAYLOAD_SIZE_EXCEEDED', key, `Total nested property count exceeds limit of ${this.MAX_PROPERTIES}`);
        }

        // 4. Financial Key Matching (Secondary Safeguard: omitted property contributes 0 bytes)
        if (FinancialKeyMatcher.isProtectedFinancialKey(key)) {
          continue;
        }

        // Read strictly from verified own data descriptor — never obj[key]
        const val: unknown = descriptor.value;
        if (val === undefined || val === null) {
          continue; // Omitted property contributes 0 bytes
        }

        if (typeof val === 'function' || typeof val === 'symbol' || typeof val === 'bigint') {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', key, `Unsupported property value type: ${typeof val}`);
        }

        const keyBytes = this.computeJsonEscapedUtf8Length(key, key);
        const keyPrefixBytes = (retainedCount > 0 ? 1 : 0) + keyBytes + 1; // [,] "key":

        if (Array.isArray(val)) {
          const childAncestorBytes = ancestorBytes + localBytes + keyPrefixBytes;
          const arrRes = this.sanitizeArrayInternal(val, currentDepth + 1, state, key, childAncestorBytes);
          if (!arrRes) continue; // Omitted empty array contributes 0 bytes
          localBytes += keyPrefixBytes + arrRes.bytes;
          result[key] = arrRes.value;
          retainedCount++;
        } else if (typeof val === 'object') {
          const childAncestorBytes = ancestorBytes + localBytes + keyPrefixBytes;
          const objRes = this.sanitizeObjectInternal(val, currentDepth + 1, state, childAncestorBytes);
          if (!objRes) continue; // Omitted empty object contributes 0 bytes
          localBytes += keyPrefixBytes + objRes.bytes;
          result[key] = objRes.value;
          retainedCount++;
        } else if (typeof val === 'string') {
          const valBytes = this.computeJsonEscapedUtf8Length(val, key);
          const nextLocalBytes = localBytes + keyPrefixBytes + valBytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_EXCEEDED', key, 'Nested attribute payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          result[key] = val;
          retainedCount++;
        } else if (typeof val === 'number') {
          const numInfo = this.normalizeAndMeasureNumber(val, key);
          const nextLocalBytes = localBytes + keyPrefixBytes + numInfo.bytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_EXCEEDED', key, 'Nested attribute payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          result[key] = numInfo.value;
          retainedCount++;
        } else if (typeof val === 'boolean') {
          const valBytes = val ? 4 : 5;
          const nextLocalBytes = localBytes + keyPrefixBytes + valBytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_EXCEEDED', key, 'Nested attribute payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          result[key] = val;
          retainedCount++;
        }
      }

      if (retainedCount === 0) return undefined; // Omitted empty object contributes 0 bytes
      return { value: Object.freeze(result), bytes: localBytes };
    } finally {
      state.visited.delete(obj);
    }
  }

  /**
   * Sanitizes arrays with strict dense own-data-descriptor verification.
   * Rejects sparse arrays, missing descriptors, accessors, symbols, named properties,
   * and unsupported prototypes. Reads element values strictly from descriptor.value.
   */
  private static sanitizeArrayInternal(
    arr: unknown,
    currentDepth: number,
    state: SanitizerState,
    parentKey: string,
    ancestorBytes: number
  ): InternalSanitizedNode<JsonArray> | undefined {
    if (!Array.isArray(arr) || Object.getPrototypeOf(arr) !== Array.prototype) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, 'Non-standard array or unsupported prototype rejected');
    }

    // Reject Symbol Properties on Array
    if (Object.getOwnPropertySymbols(arr).length > 0) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, 'Symbol-keyed properties on arrays are strictly prohibited');
    }

    // Cyclic Reference Check on Array
    if (state.visited.has(arr)) {
      throw new TransformationError('CYCLIC_REFERENCE_DETECTED', parentKey, 'Cyclic array reference detected');
    }
    state.visited.add(arr);

    try {
      if (arr.length > this.MAX_ARRAY_LENGTH) {
        throw new TransformationError('ARRAY_LIMIT_EXCEEDED', parentKey, `Array length (${arr.length}) exceeds maximum limit of ${this.MAX_ARRAY_LENGTH}`);
      }

      if (currentDepth > this.MAX_DEPTH) {
        throw new TransformationError('PAYLOAD_DEPTH_EXCEEDED', parentKey, `Array nesting depth exceeds limit of ${this.MAX_DEPTH}`);
      }

      // Reject Named / Non-Canonical Properties and Prohibited Prototype Keys on Array
      const ownNames = Object.getOwnPropertyNames(arr);
      for (const propName of ownNames) {
        if (propName === 'length') continue;
        if (this.PROHIBITED_KEYS.has(propName)) {
          throw new TransformationError('PROTOTYPE_POLLUTION_ATTEMPT', parentKey, `Prohibited prototype key '${propName}' detected on array`);
        }
        if (!/^(0|[1-9]\d*)$/.test(propName) || Number(propName) >= arr.length) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, `Named or non-index property '${propName}' on array is prohibited`);
        }
      }

      const sanitized: JsonValue[] = [];
      let localBytes = 2; // Enclosing []

      for (let idx = 0; idx < arr.length; idx++) {
        // Strict Dense Own Data Descriptor Verification — NEVER read arr[idx]
        const descriptor = Object.getOwnPropertyDescriptor(arr, String(idx));
        if (!descriptor) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, `Sparse array hole detected at index ${idx}`);
        }
        if (descriptor.get || descriptor.set || !('value' in descriptor)) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, `Accessor property (getter/setter) on array index ${idx} is prohibited`);
        }
        if (!descriptor.enumerable) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, `Non-enumerable array index ${idx} is prohibited`);
        }

        const item: unknown = descriptor.value;

        if (item === undefined) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, 'Undefined is prohibited in array elements');
        }
        if (Array.isArray(item)) {
          throw new TransformationError('MULTIDIMENSIONAL_ARRAY_PROHIBITED', parentKey, 'Multidimensional arrays are strictly prohibited');
        }
        if (typeof item === 'function' || typeof item === 'symbol' || typeof item === 'bigint') {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, `Unsupported array element type: ${typeof item}`);
        }

        const commaBytes = sanitized.length > 0 ? 1 : 0;

        if (item === null) {
          const nextLocalBytes = localBytes + commaBytes + 4; // null
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_EXCEEDED', parentKey, 'Array payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          sanitized.push(null);
        } else if (typeof item === 'object') {
          const childAncestorBytes = ancestorBytes + localBytes + commaBytes;
          const nested = this.sanitizeObjectInternal(item, currentDepth + 1, state, childAncestorBytes);
          if (!nested) continue; // Omitted empty nested object contributes 0 bytes
          localBytes += commaBytes + nested.bytes;
          sanitized.push(nested.value);
        } else if (typeof item === 'string') {
          const itemBytes = this.computeJsonEscapedUtf8Length(item, parentKey);
          const nextLocalBytes = localBytes + commaBytes + itemBytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_EXCEEDED', parentKey, 'Array payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          sanitized.push(item);
        } else if (typeof item === 'number') {
          const numInfo = this.normalizeAndMeasureNumber(item, parentKey);
          const nextLocalBytes = localBytes + commaBytes + numInfo.bytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_EXCEEDED', parentKey, 'Array payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          sanitized.push(numInfo.value);
        } else if (typeof item === 'boolean') {
          const itemBytes = item ? 4 : 5;
          const nextLocalBytes = localBytes + commaBytes + itemBytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_EXCEEDED', parentKey, 'Array payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          sanitized.push(item);
        }
      }

      if (sanitized.length === 0) return undefined; // Omitted empty array contributes 0 bytes
      return { value: Object.freeze(sanitized), bytes: localBytes };
    } finally {
      state.visited.delete(arr);
    }
  }
}
```

---

## 6. Formalized Tokenized & Compound Financial Key Matching

Unrestricted substring matching across collapsed strings is strictly prohibited because it merges across delimiter boundaries (e.g. falsely matching `eco_storage` as `cost` or `iceland_edition` as `landed`). Instead, `FinancialKeyMatcher` executes a deterministic four-stage tokenization and boundary-aware compound detection algorithm:

1. **Stage 1 (Path Segment Splitting):** Splits `rawKey` on `[./\\]` and strips array brackets (`[0]`, `[*]`). Each segment is evaluated independently; if any segment matches, the key is protected.
2. **Stage 2 (Deterministic Tokenization):** Splits each segment on `camelCase`, `PascalCase`, acronym boundaries (`COGSAmount` $\to$ `cogs`, `amount`), and delimiters (`_`, `-`, `:`, whitespace, quotes) into lowercase alphanumeric tokens. Never concatenates across delimiters.
3. **Stage 3 (Exact Token & Adjacent Phrase Classification):**
   - Exact safe tokens (`costume`, `costumes`, `customer`, `customers`, `custom`, `customs`, `accost`, `accosted`, `accosting`, `accosts`) are skipped **for that token only**.
   - Exact financial tokens (`cost`, `costs`, `wholesale`, `supplier`, `suppliers`, `margin`, `margins`, `markup`, `markups`, `purchase`, `cogs`, `landed`, `buyprice`, `buyingprice`, `costprice`, `unitcost`, `landedcost`) return `true` immediately.
   - Adjacent two-token phrases `buy` + `price` and `buying` + `price` return `true`.
4. **Stage 4 (Single-Token Boundary-Aware Compound Detection):** For any unseparated compound token (e.g. `customerwholesaleprice`, `accostprice`, `costumecostumecost`, `unitcostusd`, `vendorcogs`):
   - **4a (Overlapping & Unambiguous Compound Stems First):** Checks unambiguous compound financial stems (`wholesale`, `supplier`, `margin`, `markup`, `purchase`, `buyprice`, `buyingprice`, `costprice`, `landedcost`, `unitcost`) **before** stripping exempt words, ensuring overlapping terms such as `accostprice` (`accost` overlapping `costprice`) cannot be hidden.
   - **4b (Iterative Boundary Exemption Stripping):** Iteratively strips exact leading/trailing safe exempt words (`costumes`, `costume`, `customers`, `customer`, `customs`, `custom`, `accosted`, `accosting`, `accosts`, `accost`), handling repeated occurrences cleanly (`costumecostumecost` $\to$ `cost`; `costumecostume` $\to$ `""`).
   - **4c (Modifier Stripping & Boundary Short-Stem Match):** Strips trailing financial currency/value suffixes (`usd`, `eur`, `gbp`, `ngn`, `cad`, `aud`, `amount`, `value`, `val`, `total`, `rate`, `price`, `pct`, `percent`, `cents`, `net`, `gross`, `basis`, `base`) from the remainder and matches short stems (`cost`, `cogs`, `landed`) strictly at exact/prefix/suffix boundaries—catching `unitcostusd`, `costumecost`, `costcostume`, `customercost`, `vendorcogs`, `cogstotal`, and `landedusd` while rejecting mid-word benign substrings like `lacoste` or `ecostyle`.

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

  // Ordered longest-first for greedy prefix/suffix stripping on repeated compounds
  private static readonly EXEMPT_BOUNDARY_WORDS = [
    'accosting', 'customers', 'accosted', 'costumes',
    'customer', 'costume', 'customs', 'accosts', 'custom', 'accost'
  ] as const;

  // Checked BEFORE exemption stripping so overlapping terms (e.g. 'accostprice') are never hidden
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
      // Strip array index brackets like items[0] -> items
      const seg = rawSeg.replace(/\[[^\]]*\]/g, ' ');
      const tokens = seg
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2') // Acronym boundary: COGSAmount -> COGS Amount
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')    // camelCase / PascalCase boundary
        .replace(/[_\-:\s"']+/g, ' ')
        .toLowerCase()
        .split(' ')
        .map(t => t.replace(/[^a-z0-9]/g, ''))
        .filter(t => t.length > 0);

      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];

        // Stage 3a: Exact safe token skipped for THIS token only
        if (this.SAFE_EXEMPT_TOKENS.has(token)) {
          continue;
        }

        // Stage 3b: Exact financial token match
        if (this.EXACT_FINANCIAL_TOKENS.has(token)) {
          return true;
        }

        // Stage 3c: Two-token financial phrases ('buy price', 'buying price')
        if ((token === 'buy' || token === 'buying') && tokens[i + 1] === 'price') {
          return true;
        }

        // Stage 4: Single-token boundary-aware compound detection
        if (this.matchesCompoundFinancialToken(token)) {
          return true;
        }
      }
    }

    return false;
  }

  private static matchesCompoundFinancialToken(token: string): boolean {
    // 4a. Strong unambiguous stems checked BEFORE exemption stripping (prevents overlap hiding like 'accostprice')
    for (const stem of this.STRONG_COMPOUND_STEMS) {
      if (token.includes(stem)) {
        return true;
      }
    }

    // 4b. Iteratively strip exact leading/trailing exempt words (handles repeated occurrences cleanly)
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

    // 4c. Strip trailing financial value/currency modifiers (e.g. 'unitcostusd' -> 'unitcost')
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

    // Boundary-only short stem check (prefix or suffix only — rejects mid-word benign substrings like 'lacoste')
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

---

## 7. Mandatory RE2 Regular Expression Engine Specification

1. **Mandatory Native Dependency:**
   - Package: `re2` (`^1.21.4`).
   - Execution: Evaluates regular expressions in strictly guaranteed linear time $\mathcal{O}(N)$ proportional to input string length $N$.
2. **Startup Eager Verification:**
   - `ReDoSGuard.initialize()` executes on service boot. If native bindings fail to load, the service aborts immediately with `RE2_NATIVE_INITIALIZATION_FAILED`.
   - Fallback to native V8 `RegExp` is strictly prohibited.
3. **Hard Input Length Capping:**
   - Input strings evaluated by `regex_extract` exceeding **1,024 characters** strictly throw `TransformationError('INPUT_LENGTH_EXCEEDED', ...)`. Never silently truncated.
4. **Design-Time Pattern Validation:**
   - Maximum pattern length: 100 characters.
   - Prohibits nested quantifiers (`(a+)+`, `([0-9]*)*`) and overlapping alternations (`(a|a)+`) at configuration validation time (`REDOS_PATTERN_VULNERABILITY`).

---

## 8. Database Tenant Isolation: Composite Foreign Key Schema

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

---

## 9. Version Activation Concurrency: Row-Locking & Fresh Transaction Retry

1. **Row-Level Serialization Lock:**
   ```sql
   SELECT id FROM stores WHERE id = $1 AND tenant_id = $2 FOR UPDATE;
   ```
2. **Historical Immutability:** Historical records are never updated in-place; new configurations create an incremented `version`.
3. **Fresh Transaction Retry Protocol:** If concurrent transactions race, the partial unique index triggers error `23505`. In PostgreSQL, an aborted transaction cannot execute further commands. The repository explicitly issues `ROLLBACK`, waits with exponential backoff (up to 3 attempts: 50ms, 100ms, 200ms), starts a **fresh transaction** (`BEGIN`), re-reads the active version under `FOR UPDATE`, and retries. If retries exhaust, it returns an explicit `HTTP 409 Conflict` with RFC 7807 problem details.

---

## 10. TypeScript Acceptance Criteria & Monorepo Record

- **`AC-3.2-01A`:** Zero new TypeScript diagnostics across all Phase 3.2 target files (`NEW_TS_DIAGNOSTICS = 0`). *(Specification Defined — Execution deferred to implementation)*
- **`AC-3.2-01B`:** Monorepo technical record accounts separately for the 28 tracked baseline diagnostics across 10 non-Phase 3.1 files. *(Monorepo Baseline Tracked)*
- **Reference Isolation:** `DEVICE-PRO` remains 100% clean and untouched on `main` at `afabd77`. *(Verified Repository Clean)*

---

## 11. Architectural Sign-off

The Phase 3.2 Declarative Field Mapping and Transformer Engine architecture is formally specified and reconciled across all five planning deliverables.

**STOPPING CONDITION: STRICTLY AWAITING FORMAL OWNER REVIEW AND AUTHORIZATION BEFORE IMPLEMENTATION.**
