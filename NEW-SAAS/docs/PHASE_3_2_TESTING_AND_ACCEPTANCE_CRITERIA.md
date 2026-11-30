# SYNCPRICER: PHASE 3.2 TESTING & ACCEPTANCE CRITERIA
## Declarative Field Mapping and Transformer Engine

**Document ID:** `SP-TEST-PHASE-3-2`  
**Target Repository:** `NEW-SAAS`  
**Target Phase:** Phase 3.2 — Planning and Technical Specification  
**Date:** November 18, 2026 (Final Targeted Owner Correction Revision)  
**Status:** ACCEPTANCE TEST SPECIFICATION & VERIFICATION FRAMEWORK — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Reference Repositories:** `DEVICE-PRO` (`afabd77`) — Strictly Read-Only Reference Material

---

## 1. Executive Summary & Testing Objectives

This document establishes the exhaustive verification framework, adversarial test specifications, and measurable acceptance criteria for:

**Phase 3.2: Declarative Field Mapping and Transformer Engine**

### 1.1 Core Testing Objectives
1. **Confidentiality Enforcement & Tokenized Financial Matching:** Verify that internal wholesale financial data (`costPrice`, `cost_price`, supplier IDs, margins) cannot leak through outbound storefront synchronization via the primary typed `StorefrontProductDto` allowlist and secondary `NestedAttributeSanitizer`. Verify the 4-stage tokenized and boundary-aware compound `FinancialKeyMatcher` across `camelCase`, `PascalCase`, delimiters, concatenated terms, overlapping terms, and repeated occurrences without cross-delimiter false positives.
2. **Complete Input Monetary Parsing & Canonical Currency Marker Validation:** Verify that `LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol()` validates runtime type (`typeof === 'string'`) before `.trim()`, rejecting `null`, explicitly supplied `undefined`, numbers, booleans, arrays, objects, empty strings, whitespace-only strings, and unsupported markers with `INVALID_CONFIGURATION`. Verify rejection of unsupported, duplicated, conflicting, and misplaced/embedded input markers (`INVALID_NUMERIC_VALUE`), trailing characters, malformed separators, and ambiguous formats (`AMBIGUOUS_NUMERIC_FORMAT`). Verify preservation of explicitly supplied legitimate zero (`0`, `"0"`, `"$0.00"` $\to$ `0`) and confirm `parse()` returns a pure finite 2-decimal `number` (hint-only currency identity).
3. **Strict Stock Quantity Grouping & Inventory Bounds:** Verify that missing stock throws `MISSING_REQUIRED_VALUE`, explicitly supplied legitimate zero (`0`, `"0"`) is preserved as `0`, pure integers and strict 3-digit groupings (`"1,000"`, `"1 000"`) pass, and malformed groupings (`"1,2"`, `"1,2,3"`), fractions (`"45.8"`, `12.5`), negatives, non-safe integers, and values $> 2,147,483,647$ throw `INVALID_NUMERIC_VALUE`.
4. **Unified Stock Threshold Validation & Precedence Hierarchy:** Verify that `lowStockThreshold` is validated at runtime ($0 \le \text{threshold} \le 10,000$, default `5`; invalid throws `INVALID_CONFIGURATION`). Verify precedence rules: physical reality (qty `0` $\implies$ `'out_of_stock'`), explicit external status precedence for qty $> 0$ (preserving explicit `'out_of_stock'` administrative holds), and derivation fallback.
5. **Exact JSON Byte Accounting & Dense Descriptor Array Security:** Verify that `NestedAttributeSanitizer.sanitizeNestedWithMetrics()` calculates `exactSerializedBytes` equal to `Buffer.byteLength(JSON.stringify(result.value), 'utf8')` across all supported JSON value types (including `-0 -> 0`, floats, scientific notation, escapes, surrogate pairs, nested objects, arrays, and omitted properties/structures contributing zero bytes). Verify strict rejection of sparse arrays, missing own descriptors, inherited `Array.prototype` getters (never invoked because reads use `descriptor.value`), accessors, non-enumerable properties, symbols, named array properties, and unsupported prototypes.
6. **Execution Safety (ReDoS & Prototype Pollution):** Verify native Google RE2 linear-time execution, eager startup check, 1,024-character rejection (`INPUT_LENGTH_EXCEEDED`), static AST rejection, and prototype pollution defense.
7. **Database Isolation & Concurrency Control:** Verify composite foreign key tenant isolation, partial unique active-version index, row-level locking, and fresh transaction retries on error `23505`.

---

## 2. Test Suite Architecture & Directory Layout

```
packages/connectors/
└── test/
    └── mapping/
        ├── path-extractor.test.ts          # Suite 1: Path navigation & Prototype Pollution
        ├── storefront-dto.test.ts          # Suite 2: DTO allowlist, MonetaryParser, Stock & Thresholds
        ├── nested-sanitizer.test.ts        # Suite 3: Exact JSON byte parity & dense descriptor array security
        ├── financial-key-matcher.test.ts   # Suite 4: Tokenized & compound adversarial matching
        ├── redos-guard.test.ts             # Suite 5: Mandatory RE2 engine, boot check & length limits
        ├── transformer-operators.test.ts   # Suite 6: Pure operators, fractions & currency parsing
        └── custom-fixtures.test.ts         # Suite 7: Custom ecommerce real-world API payloads

packages/database/
└── test/
    └── repositories/
        └── store-field-mapping-repo.test.ts # Suite 8: Composite FK, partial index, row-lock & fresh retry
```

---

## 3. Detailed Unit & Adversarial Test Specifications

### 3.1 Suite 1: Safe Path Extractor (`path-extractor.test.ts`)

| Test ID | Test Scenario | Input Path | Target Object | Expected Behavior | Pass Condition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `PATH-01` | Simple dot path | `price.amount` | `{ price: { amount: 49.99 } }` | Returns `49.99`. | Exact value extracted. |
| `PATH-02` | Array index extraction | `images[0].url` | `{ images: [{ url: "a.jpg" }] }`| Returns `"a.jpg"`. | Array index navigated. |
| `PATH-03` | Quoted key with punctuation | `attributes["custom:code"]` | `{ attributes: { "custom:code": "XYZ" } }` | Returns `"XYZ"`. | Quoted property extracted. |
| `PATH-04` | Non-existent path | `missing.deep.key` | `{ a: 1 }` | Returns `undefined` (no throw). | Missing path yields `undefined`. |
| `PATH-05` | Path fallback cascade | `['price', 'retail']` | `{ retail: 29.99 }` | Returns `29.99`. | First matching path returned. |
| `PATH-06` | Prototype pollution attempt | `__proto__.admin` | `{}` | Returns `undefined` immediately. | Prototype traversal blocked. |
| `PATH-07` | Constructor pollution attempt| `constructor.prototype.x`| `{}` | Returns `undefined` immediately. | Constructor traversal blocked. |
| `PATH-08` | Prototype pollution attempt | `prototype.polluted`| `{}` | Returns `undefined` immediately. | Prototype traversal blocked. |

---

### 3.2 Suite 2: Storefront DTO Construction, Complete Monetary Parsing & Stock Logic (`storefront-dto.test.ts`)

| Test ID | Test Scenario | Input Value / Object | Expected Behavior | Pass Condition |
| :--- | :--- | :--- | :--- | :--- |
| `DTO-NUM-01` | Valid retail price float | `49.99` | Returns `49.99`. | Numeric value preserved. |
| `DTO-NUM-02` | Valid retail price string US | `"$1,299.95"` | Strips prefix symbol, returns `1299.95`. | Returns pure `number` (`typeof === 'number'`); currency identity not returned. |
| `DTO-NUM-03` | Valid retail price string Euro | `"1.299,95 €"` | Strips suffix symbol, returns `1299.95`. | Returns pure `number` `1299.95`. |
| `DTO-NUM-04` | Valid retail price ISO code & multi-char | `"1299.95 USD"`, `"R$ 49,90"` | Strips canonical marker, returns `1299.95` / `49.9`. | Canonical symbols and ISO codes handled consistently. |
| `DTO-NUM-05` | Configured canonical `currencySymbol` match | `"CAD 49.99"` with `{ currencySymbol: 'CAD' }` | Strips configured marker, returns `49.99`. | Configured canonical marker accepted. |
| `DTO-NUM-06` | Bare numeric input with `currencySymbol` set | `"49.99"` with `{ currencySymbol: '$' }` | Returns `49.99`. | Bare numeric string without marker remains valid. |
| `DTO-NUM-07A` | `currencySymbol` runtime type: `null` & explicit `undefined` | `{ currencySymbol: null }`, `{ currencySymbol: undefined }`, direct `validateConfiguredCurrencySymbol(undefined)` | Throws `INVALID_CONFIGURATION` before any string operation. | `null` and explicitly supplied `undefined` throw `INVALID_CONFIGURATION` (no `TypeError`). |
| `DTO-NUM-07B` | `currencySymbol` runtime type: numbers & booleans | `{ currencySymbol: 123 }`, `{ currencySymbol: 0 }`, `{ currencySymbol: true }`, `{ currencySymbol: false }` | Throws `INVALID_CONFIGURATION` before any string operation. | Numbers and booleans throw `INVALID_CONFIGURATION` (no `TypeError`). |
| `DTO-NUM-07C` | `currencySymbol` runtime type: arrays & objects | `{ currencySymbol: ['$'] }`, `{ currencySymbol: [] }`, `{ currencySymbol: {} }`, `{ currencySymbol: { symbol: '$' } }` | Throws `INVALID_CONFIGURATION` before any string operation. | Arrays and objects throw `INVALID_CONFIGURATION` (no `TypeError`). |
| `DTO-NUM-07D` | `currencySymbol` empty & whitespace-only strings | `{ currencySymbol: '' }`, `{ currencySymbol: '   ' }`, `{ currencySymbol: '\t\n' }` | Throws `INVALID_CONFIGURATION`. | Empty and whitespace-only strings throw `INVALID_CONFIGURATION`. |
| `DTO-NUM-07E` | `currencySymbol` unsupported non-empty string | `{ currencySymbol: 'XYZ' }`, `{ currencySymbol: 'BTC' }` | Throws `INVALID_CONFIGURATION`. | Non-canonical string marker throws `INVALID_CONFIGURATION`. |
| `DTO-NUM-08` | Unsupported currency marker in input | `"XYZ 49.99"`, `"BTC 1.50"` | Throws `INVALID_NUMERIC_VALUE`. | Non-canonical input marker rejected. |
| `DTO-NUM-09` | Duplicated currency markers | `"$$49.99"`, `"$49.99 $"`, `"USD 49.99 USD"`, `"€€ 10,00"` | Throws `INVALID_NUMERIC_VALUE`. | Duplicated markers rejected. |
| `DTO-NUM-10` | Conflicting currency markers | `"$49.99 EUR"`, or `"€ 49.99"` with `{ currencySymbol: '$' }` | Throws `INVALID_NUMERIC_VALUE`. | Conflicting prefix/suffix or config mismatch rejected. |
| `DTO-NUM-11` | Misplaced / embedded currency marker | `"12$99"`, `"12USD99"`, `"100 kr 50"` | Throws `INVALID_NUMERIC_VALUE`. | Embedded currency marker rejected. |
| `DTO-NUM-12` | Trailing non-numeric characters | `"12.99abc"`, `"$12.99/mo"`, `"USD"` (marker only) | Throws `INVALID_NUMERIC_VALUE`. | Complete input strictly validated. |
| `DTO-NUM-13` | Malformed adjacent separators | `"12..99"`, `"12,,99"`, `"12.,99"` | Throws `INVALID_NUMERIC_VALUE`. | Malformed separators rejected. |
| `DTO-NUM-14` | Ambiguous retail price string comma / dot | `"1,250"`, `"1.250"` | Throws `AMBIGUOUS_NUMERIC_FORMAT`. | Ambiguous single-group format fails fast with `AMBIGUOUS_NUMERIC_FORMAT`. |
| `DTO-NUM-15` | Missing retail price (`undefined`, `null`, `""`) | `undefined`, `null`, `""` | Throws `MISSING_REQUIRED_VALUE`. | Missing value produces `MISSING_REQUIRED_VALUE` and is not coerced to `0`. |
| `DTO-NUM-16` | Invalid retail price string / `NaN` / `Infinity` | `"N/A"`, `"Call"`, `NaN`, `Infinity` | Throws `INVALID_NUMERIC_VALUE`. | Invalid value produces `INVALID_NUMERIC_VALUE` and is not coerced to `0`. |
| `DTO-NUM-17` | Negative retail price | `-15.00`, `"-15.00"`, `"(15)"` | Throws `NEGATIVE_PRICE_PROHIBITED`. | Negative value produces `NEGATIVE_PRICE_PROHIBITED`. |
| `DTO-NUM-18` | Explicit legitimate zero retail price | `0`, `-0`, `"0"`, `"$0.00"` | Returns `0` (`Object.is(res, 0) === true`). | Legitimate zero is preserved as `0` and distinguished from missing input. |
| `DTO-CMP-01` | Missing optional compareAtPrice | `undefined`, `null`, `""` | Returns `null`. | Optional absence returns `null`. |
| `DTO-CMP-02` | Valid compareAtPrice | `"149.99"` | Returns `149.99`. | Valid float returned. |
| `DTO-CMP-03` | Invalid compareAtPrice string | `"invalid-compare"` | Throws `INVALID_NUMERIC_VALUE`. | Invalid supplied value throws `INVALID_NUMERIC_VALUE` (not swallowed). |
| `DTO-CMP-04` | Negative compareAtPrice | `"-20.00"` | Throws `NEGATIVE_PRICE_PROHIBITED`. | Negative supplied value throws `NEGATIVE_PRICE_PROHIBITED`. |
| `DTO-CMP-05` | Explicit legitimate zero compareAtPrice | `0`, `"0"`, `"$0.00"` | Returns `0`. | Legitimate zero preserved as `0`. |
| `DTO-STK-01` | Missing stock quantity | `undefined`, `null`, `""` | Throws `MISSING_REQUIRED_VALUE`. | Missing stock produces `MISSING_REQUIRED_VALUE` and is not coerced to `0`. |
| `DTO-STK-02` | Explicit legitimate zero stock quantity | `0`, `-0`, `"0"` | Returns `0`. | Legitimate zero stock preserved as `0`. |
| `DTO-STK-03` | Valid stock integer & 3-digit groupings | `45`, `"45"`, `"1,000"`, `"1 250 000"` | Returns `45`, `1000`, `1250000`. | Valid integer and strict 3-digit groupings parsed. |
| `DTO-STK-04` | Malformed stock grouping | `"1,2"`, `"1,2,3"`, `"1 23"` | Throws `INVALID_NUMERIC_VALUE`. | Malformed grouping throws `INVALID_NUMERIC_VALUE`. |
| `DTO-STK-05` | Fractional stock quantity | `12.5`, `"45.8"` | Throws `INVALID_NUMERIC_VALUE`. | Fractional inventory throws `INVALID_NUMERIC_VALUE`. |
| `DTO-STK-06` | Negative / `NaN` / `Infinity` stock quantity | `-5`, `"-5"`, `NaN`, `Infinity` | Throws `INVALID_NUMERIC_VALUE`. | Invalid value throws `INVALID_NUMERIC_VALUE`. |
| `DTO-STK-07` | Stock quantity exceeding 32-bit max | `2_147_483_648`, `Number.MAX_SAFE_INTEGER + 1` | Throws `INVALID_NUMERIC_VALUE`. | Exceeds `MAX_SUPPORTED_INVENTORY_QUANTITY` (`2,147,483,647`). |
| `DTO-THR-01` | Default & valid `lowStockThreshold` | `undefined` $\to$ `5`; `0` $\to$ `0`; `10` $\to$ `10`; `10000` $\to$ `10000` | Returns expected integer. | Unified bounds `0..10,000` accepted. |
| `DTO-THR-02` | Invalid `lowStockThreshold` | `-1`, `5.5`, `10001`, `"high"`, `NaN` | Throws `INVALID_CONFIGURATION`. | Invalid threshold throws `INVALID_CONFIGURATION`. |
| `DTO-STS-01` | Valid canonical `stockStatus` values | `"in_stock"`, `"low_stock"`, `"out_of_stock"` | Returns canonical enum value. | Runtime enum passes. |
| `DTO-STS-02` | Invalid `stockStatus` string | `"available"`, `"backorder"` | Throws `INVALID_STOCK_STATUS`. | Non-canonical string throws `INVALID_STOCK_STATUS`. |
| `DTO-STS-03` | Stock Precedence 1 (Physical Reality) | Qty: `0`, External: `"in_stock"` | Returns `'out_of_stock'`. | On-hand `0` overrides external status to `'out_of_stock'`. |
| `DTO-STS-04` | Stock Precedence 2 (Administrative Hold) | Qty: `50`, External: `"out_of_stock"` | Returns `'out_of_stock'`. | Explicit external hold preserved when qty $> 0$. |
| `DTO-STS-05` | Stock Precedence 2 (Explicit External) | Qty: `10`, External: `"low_stock"` | Returns `'low_stock'`. | Explicit valid status overrides derivation when qty $> 0$. |
| `DTO-STS-06` | Stock Derivation Fallback | Qty: `8`, Omitted, Threshold: `5` $\to$ `'in_stock'`; Qty: `4` $\to$ `'low_stock'` | Deterministic derivation. | `qty > threshold ? 'in_stock' : 'low_stock'`. |
| `DTO-ALW-01` | Primary Allowlist Verification | Source with `cost_price: 50, internal_memo: "secret"` | Neither appears on `StorefrontProductDto`. | Primary allowlist enforced. |

---

### 3.3 Suite 3: Hardened Recursive Nested Sanitizer, Byte Parity & Array Security (`nested-sanitizer.test.ts`)

| Test ID | Test Scenario | Input Data Structure | Expected Security / Accounting Behavior | Pass Condition |
| :--- | :--- | :--- | :--- | :--- |
| `SAN-01` | Null prototype retention | `{ color: "blue", size: "L" }` | `Object.getPrototypeOf(res) === null`, frozen. | Null prototype & immutability confirmed. |
| `SAN-02` | Strict typing (Zero `any`) | Output inspected | Verified as `NullProtoJsonObject` holding `JsonValue` types. | Strict typing verified. |
| `SAN-03` | Object getter / setter / non-enumerable | `{ get evil() { throw new Error("X"); } }`, non-enumerable prop | Strictly throws `UNSUPPORTED_DATA_TYPE` without executing getter. | Own descriptor verified; getter never invoked. |
| `SAN-04` | Object symbol key rejection | `{ [Symbol("key")]: "secret" }` | Strictly throws `UNSUPPORTED_DATA_TYPE`. | Symbol keys rejected. |
| `SAN-05` | **Sparse array literal & constructor** | `[1, , 3]`, `new Array(5)` | Strictly throws `UNSUPPORTED_DATA_TYPE` (missing own descriptor). | Sparse arrays rejected. |
| `SAN-06` | **Inherited `Array.prototype` getter trap** | Sparse `[1, , 3]` while `Array.prototype[1]` defines throwing getter | Throws `UNSUPPORTED_DATA_TYPE` for missing own descriptor; inherited getter NEVER executes. | Descriptor read prevents prototype getter execution. |
| `SAN-07` | Array index getter / setter / non-enumerable | `Object.defineProperty(a, '0', { get() { throw new Error("X"); } })` | Strictly throws `UNSUPPORTED_DATA_TYPE` without invoking getter. | Own data descriptor required on every index. |
| `SAN-08` | Array non-standard prototype / subclass | `class MyArr extends Array {}`, `Object.setPrototypeOf([], null)` | Strictly throws `UNSUPPORTED_DATA_TYPE`. | Only `Array.prototype` accepted. |
| `SAN-09` | Array symbol & named properties | `a[Symbol('k')] = 1`, `a.custom = 'x'`, `a['01'] = 1` | Strictly throws `UNSUPPORTED_DATA_TYPE`. | Symbols & named/non-canonical array props rejected. |
| `SAN-10` | Array cyclic reference | `const a = []; a.push(a);` | Strictly throws `CYCLIC_REFERENCE_DETECTED`. | Array cycle detected & `visited` cleaned up. |
| `SAN-11` | Prohibited prototype keys (objects & arrays) | `{ "__proto__": {} }`, `{ "constructor": {} }`, `Object.defineProperty([], '__proto__', ...)` | Strictly throws `PROTOTYPE_POLLUTION_ATTEMPT`. | Prohibited keys rejected everywhere. |
| `SAN-12` | Array length limit & multidimensional arrays | 51-element array; `[[1, 2]]` | Throws `ARRAY_LIMIT_EXCEEDED` / `MULTIDIMENSIONAL_ARRAY_PROHIBITED`. | Exact error codes thrown (never truncated). |
| `SAN-13` | Array `undefined` vs `null` semantics | `[1, undefined, 3]` throws `UNSUPPORTED_DATA_TYPE`; `[1, null, 3]` preserved | `undefined` rejected; `null` preserved as 4 bytes (`null`). | Exact array null/undefined semantics enforced. |
| `SAN-14` | **Byte Parity: Numbers (`-0`, floats, scientific)** | `{ a: -0, b: 0, c: 49.99, d: -12.5, e: 1e21, f: 1e-7 }` | `-0` normalized to `0`; `exactSerializedBytes === Buffer.byteLength(JSON.stringify(res), 'utf8')`. | **100% byte-for-byte parity with serialized JSON.** |
| `SAN-15` | **Byte Parity: Escapes, UTF-8 & Surrogates** | `{ q: 'a"b\\c\n\r\t\u0001', utf: 'café 日本語 😀' }` | `exactSerializedBytes === Buffer.byteLength(JSON.stringify(res), 'utf8')`. | **100% byte-for-byte parity with serialized JSON.** |
| `SAN-16` | **Byte Parity: Deep Nested Objects & Arrays** | Multi-level object + array of objects/primitives/nulls | Zero double-counting; `exactSerializedBytes === Buffer.byteLength(JSON.stringify(res), 'utf8')`. | **100% byte-for-byte parity with serialized JSON.** |
| `SAN-17` | **Byte Parity: Omitted Properties & Empty Structures** | `{ a: "ok", n: null, u: undefined, cost: 50, emptyObj: { cost_price: 10 }, emptyArr: [{ supplier_cost: 5 }] }` | `n`, `u`, `cost`, `emptyObj`, `emptyArr` omitted and contribute **0 bytes**; `exactSerializedBytes === Buffer.byteLength(JSON.stringify(res), 'utf8')` (`10` bytes for `{"a":"ok"}`). | **Omitted properties & structures contribute exactly 0 bytes.** |
| `SAN-18` | Exact UTF-8 byte boundary (`65,535`, `65,536`, `65,537`) | Payloads whose actual `Buffer.byteLength(JSON.stringify(res), 'utf8')` is `65,535`, `65,536`, `65,537` | `65,535` and `65,536` pass; `65,537` throws `PAYLOAD_SIZE_EXCEEDED`. | Exact 64 KB limit verified at single-byte boundary. |
| `SAN-19` | Unpaired surrogates | `{ badHigh: '\uD800', badLow: '\uDC00' }` | Strictly throws `UNSUPPORTED_DATA_TYPE`. | Malformed Unicode rejected. |
| `SAN-20` | Depth limit, property limit & cycles | Depth 6; 101 properties; self-referential object | Throws `PAYLOAD_DEPTH_EXCEEDED` / `PAYLOAD_SIZE_EXCEEDED` / `CYCLIC_REFERENCE_DETECTED`. | All resource/cycle guards enforced. |

---

### 3.4 Suite 4: Tokenized & Compound Financial Key Matcher Adversarial Tests (`financial-key-matcher.test.ts`)

| Test ID | Category | Input Key(s) | Expected Result | Pass Condition |
| :--- | :--- | :--- | :--- | :--- |
| `FIN-ADV-01` | **camelCase** | `supplierCost`, `wholesalePrice`, `buyPrice`, `unitCost`, `costBasis`, `customerWholesalePrice`, `costumeCost` | Returns `true` (Matched). | Stripped from payload. |
| `FIN-ADV-02` | **camelCase (Safe)** | `customerTheme`, `costumeType`, `customFields`, `buyNowUrl` | Returns `false` (Safe). | Preserved in payload. |
| `FIN-ADV-03` | **PascalCase & Acronyms** | `SupplierCost`, `WholesalePrice`, `PurchasePrice`, `LandedCost`, `COGSAmount`, `USDBuyPrice` | Returns `true` (Matched). | Stripped from payload. |
| `FIN-ADV-04` | **PascalCase (Safe)** | `CustomerSegment`, `CostumeDesign`, `CustomAttribute` | Returns `false` (Safe). | Preserved in payload. |
| `FIN-ADV-05` | **Delimiters & Paths** | `supplier_cost`, `wholesale-price`, `pricing:cost`, `supplier.margin`, `cogs.total`, `items[0].cost`, `buy_price`, `buying-price` | Returns `true` (Matched). | Stripped from payload. |
| `FIN-ADV-06` | **Cross-Delimiter Benign (No Unrestricted Substring)** | `eco_storage`, `iceland_edition`, `eco_gs_rating`, `costume_theme`, `customer_type`, `custom_color` | Returns `false` (Safe). | **Word boundaries respected; zero false-positive merging across delimiters.** |
| `FIN-ADV-07` | **Concatenated Terms** | `wholesaleprice`, `landedcost`, `internalmargin`, `suppliercost`, `costprice`, `unitcost`, `vendorcogs`, `cogstotal`, `buyprice`, `buyingprice`, `unitcostusd`, `customerwholesaleprice`, `customercost`, `costumecost` | Returns `true` (Matched). | Compound token detector matches concatenated financial stems. |
| `FIN-ADV-08` | **Concatenated Benign (Mid-Word Substring Safe)** | `customertheme`, `costumetheme`, `lacoste`, `ecostyle` | Returns `false` (Safe). | Mid-word benign occurrences of `cost` not falsely stripped. |
| `FIN-ADV-09` | **Overlapping Terms** | `accostprice` (`accost` overlapping `costprice`), `costcostume`, `accostcost`, `costaccost` | Returns `true` (Matched). | **Exemptions cannot hide overlapping financial stems.** |
| `FIN-ADV-10` | **Repeated Occurrences** | `costumecostumecost`, `cost_costume_cost`, `customer_costume_wholesale` | Returns `true` (Matched). | Unexempt financial stem detected despite repeated exempt tokens. |
| `FIN-ADV-11` | **Repeated Exempt Only** | `costumecostume`, `costume`, `costumes`, `accost` | Returns `false` (Safe). | Pure repeated exempt words preserved. |
| `FIN-ADV-12` | **Standard Catalog Keys** | `sku_number`, `retailPrice`, `stock_count`, `color`, `size`, `specifications` | Returns `false` (Safe). | Standard storefront keys preserved. |

---

### 3.5 Suite 5: Mandatory Native RE2 Engine & Input Rejection Tests (`redos-guard.test.ts`)

| Test ID | Test Scenario | Input String / Pattern | Expected Result | Pass Condition |
| :--- | :--- | :--- | :--- | :--- |
| `RE2-ENG-01` | Native RE2 Instance Verification | `new RE2('test')` | Confirms regex instance constructor is native `RE2`. | `instanceof RE2 === true`. |
| `RE2-ENG-02` | Startup Failure Halting | Simulated native addon missing | Service boot throws `RE2_NATIVE_INITIALIZATION_FAILED` and halts process. | Startup aborts cleanly. |
| `RE2-ENG-03` | Prohibition of Native RegExp Fallback | Native addon missing | Verifies V8 `RegExp` fallback is NOT executed under any circumstance. | Zero RegExp fallback. |
| `RE2-ENG-04` | Input > 1,024 Chars Rejection | 1,025 character input string | Strictly throws `INPUT_LENGTH_EXCEEDED` (never truncated). | Throws `INPUT_LENGTH_EXCEEDED`. |
| `RE2-ENG-05` | Pathological Pattern Deterministic Linear Execution | Pattern `(a+)+$` on input `1024 * 'a' + '!'` | Deterministic linear execution completes without event loop hang. | ReDoS immune. |
| `RE2-ENG-06` | Static AST Nested Quantifier Rejection | Pattern `^([a-zA-Z0-9]+)*$` | Configuration validation throws `REDOS_PATTERN_VULNERABILITY`. | Static rejection. |
| `RE2-ENG-07` | Static AST Overlapping Alternation Rejection | Pattern `(a|a)+$` | Configuration validation throws `REDOS_PATTERN_VULNERABILITY`. | Static rejection. |
| `RE2-ENG-08` | Pattern Length Limit Rejection | Pattern $> 100$ characters | Configuration validation throws `REDOS_PATTERN_VULNERABILITY`. | Static rejection. |
| `RE2-ENG-09` | Valid Safe Regex Extraction | Pattern `([A-Z0-9]+-[0-9]+)`, input `"SKU: ABC-990-X"` | Evaluates cleanly, returns `"ABC-990"`. | Extraction passes. |

---

### 3.6 Suite 6: Pure Transformation Operators, Numerics & Currency Parsing (`transformer-operators.test.ts`)

| Test ID | Operator | Test Input | Parameters | Expected Output | Pass Condition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `NUM-01` | `to_number` | `"49.99"` | None | `49.99` | Normal float parse succeeds. |
| `NUM-02` | `to_number` | `"invalid-string"` | None | Throws `INVALID_NUMERIC_VALUE` | Invalid string throws `INVALID_NUMERIC_VALUE` (not coerced to `0`). |
| `NUM-03` | `to_number` | `"N/A"` | `{ fallback: 10.0 }` | `10.0` | Explicit configured fallback applied. |
| `NUM-04` | `to_number` | `"0"` or `0` | None | `0` | Legitimate zero preserved as `0`. |
| `NUM-05` | `to_number` | `""` (empty string) | None | Throws `MISSING_REQUIRED_VALUE` | Empty string throws `MISSING_REQUIRED_VALUE` (not coerced to `0`). |
| `NUM-06` | `to_number` | `null` / `undefined` | `{ isRequired: true }`| Throws `MISSING_REQUIRED_VALUE` | Missing required value throws `MISSING_REQUIRED_VALUE`. |
| `NUM-07` | `to_integer` | `"45"` | None | `45` | Clean integer parsed. |
| `NUM-08` | `to_integer` | `"45.8"` (Fractional) | None (Default) | Throws `INVALID_NUMERIC_VALUE` | Fractional integer throws `INVALID_NUMERIC_VALUE`. |
| `NUM-09` | `to_integer` | `"45.8"` (Truncate)| `{ allowTruncate: true }`| `45` | Truncation permitted only when explicitly configured. |
| `NUM-10` | `to_integer` | `"-10"` | None | Throws `INVALID_NUMERIC_VALUE` | Negative integer throws `INVALID_NUMERIC_VALUE`. |
| `PRS-01` | `parse_price` | `"$1,299.95"` | None | `1299.95` | US standard parsed; returns pure `number` (hint-only marker). |
| `PRS-02` | `parse_price` | `"1.299,95 €"` | None | `1299.95` | Euro format parsed cleanly. |
| `PRS-03` | `parse_price` | `"1,250"` (Ambiguous)| None | Throws `AMBIGUOUS_NUMERIC_FORMAT`| Ambiguous format throws `AMBIGUOUS_NUMERIC_FORMAT`. |
| `PRS-04` | `parse_price` | `"1,250"` (Configured)| `{ decimalSeparator: ',' }`| `1.25` | Explicit separator respected. |
| `PRS-05` | `parse_price` | `"€49.99"` (Conflict) | `{ currencySymbol: '$' }` | Throws `INVALID_NUMERIC_VALUE` | Conflicting marker rejected. |
| `PRS-06` | `parse_price` | `"49.99"` (Bad config)| `{ currencySymbol: null \| undefined \| 123 \| true \| ['$'] \| {} \| '' \| '   ' \| 'XYZ' }` | Throws `INVALID_CONFIGURATION` | Non-string, empty/whitespace, and unsupported `currencySymbol` options rejected before `.trim()`. |
| `PRS-07` | `parse_price` | `"-25.00"` | None | Throws `NEGATIVE_PRICE_PROHIBITED`| Negative price throws `NEGATIVE_PRICE_PROHIBITED`. |
| `PRS-08` | `cents_to_currency`| `129995` | None | `1299.95` | Cents divided by 100. |
| `STK-01` | `stock_status_map`| Qty: 25, Status: `"available"` | None | Canonical `'in_stock'` | Normal in-stock. |
| `STK-02` | `stock_status_map`| Qty: 3, Status: `"limited"` | None | Canonical `'low_stock'` | Low stock threshold. |
| `STK-03` | `stock_status_map`| Qty: 0, Status: `"sold_out"` | None | Canonical `'out_of_stock'` | Out of stock. |
| `STK-04` | Backorder Rule | Qty: 0, Incoming: 100, Backorder: true | None | Canonical `'out_of_stock'`, `specifications.backorder_allowed = true` | Backorder flag set; on-hand stock remains `0`. |
| `STK-05` | Replenishment Safeguard | Qty: 0, Incoming Replenishment: 250 | None | Canonical `'out_of_stock'`, `stockQuantity = 0` | Future replenishment ignored. |

---

### 3.7 Suite 7: Database Persistence, Composite Foreign Key & Concurrency Tests (`store-field-mapping-repo.test.ts`)

| Test ID | Database Test Scenario | Execution | Expected Database Behavior |
| :--- | :--- | :--- | :--- |
| `DB-01` | Adversarial Cross-Tenant Association | Tenant A attempts to insert mapping with Tenant B's `store_id`. | **REJECTED by PostgreSQL** via composite FK `fk_store_field_mappings_store_tenant` on `stores(tenant_id, id)`. |
| `DB-02` | Adversarial Cross-Tenant Mutation | Tenant A attempts to update or activate Tenant B's store mapping. | **REJECTED by PostgreSQL RLS** (0 rows matched) and composite FK. |
| `DB-03` | Partial Unique Index Enforcement | Attempt to insert 2 rows with `is_active = TRUE` for same store and mapping type. | **REJECTED by PostgreSQL** with unique constraint violation on `idx_store_field_mappings_single_active`. |
| `DB-04` | Row-Level Lock Serialization | Concurrently activate version 2 and version 3 via `FOR UPDATE` store lock. | Transactional lock serializes operations; exactly one version ends with `is_active = TRUE`. |
| `DB-05` | Fresh Transaction Retry Protocol | Concurrent race condition triggers error `23505`. | Repository issues `ROLLBACK`, starts fresh transaction, retries with exponential backoff or emits 409 Conflict. |
| `DB-06` | Historical Version Immutability | Attempt to update `config` JSONB on an existing historical version. | Repository method blocks in-place update; creates new incremental version. |
| `DB-07` | Controlled Rollback | Roll back from version 3 to version 1. | Swaps `is_active = TRUE` to version 1 inside lock; version 3 remains in historical record. |

---

## 4. Custom Ecommerce Fixtures & Real-World Platforms

### 4.1 Fixture 1: Laravel Bagisto REST API
- **Structure:** `{ data: [{ id: 101, sku: "BAG-01", price: "49.99", special_price: null, inventories: [{ qty: 15 }] }] }`
- **Mapping:** `price` $\to$ `retailPrice`, `special_price` $\to$ `compareAtPrice`, `inventories[0].qty` $\to$ `stockQuantity`.

### 4.2 Fixture 2: Django Saleor / Oscar REST API
- **Structure:** `{ edges: [{ node: { id: "UHJvZHVjdDox", defaultVariant: { sku: "SAL-01", pricing: { price: { gross: { amount: 1299.95, currency: "USD" } } }, quantityAvailable: 3 } } }] }`
- **Mapping:** `pricing.price.gross.amount` $\to$ `retailPrice`, `quantityAvailable` $\to$ `stockQuantity`.

### 4.3 Fixture 3: Node.js / Express Custom Microservice
- **Structure:** `{ products: [{ product_id: "EXP-99", pricing: { retail_cents: 2999, wholesale_cents: 1500 }, stock: { on_hand: 50, reserved: 10 } }] }`
- **Mapping:** `pricing.retail_cents` $\to$ `cents_to_currency` $\to$ `retailPrice`, `stock.on_hand` $\to$ `stockQuantity`. `wholesale_cents` excluded by DTO allowlist.

### 4.4 Fixture 4: Java Spring Boot / Enterprise ERP Catalog
- **Structure:** `{ payload: { items: [{ partNumber: "ERP-555", listPrice: "$ 1,299.95", warehouseStock: "1,000", customAttributes: { costume_design: "Standard", customer_segment: "B2B", eco_storage: "Dry", supplier_cost: "850.00" } }] } }`
- **Mapping:** `listPrice` $\to$ `parse_price` $\to$ `retailPrice`, `warehouseStock` $\to$ `to_integer` $\to$ `stockQuantity`. `supplier_cost` stripped by `FinancialKeyMatcher`; `costume_design`, `customer_segment`, and `eco_storage` preserved by tokenized boundary-aware matching.

---

## 5. Performance Benchmark Methodology & Targets

### 5.1 Algorithmic Complexity Guarantees
Performance verification mandates strict polynomial and linear complexity bounds:
- **Path Extraction:** Guaranteed $\mathcal{O}(D)$ linear time in traversal depth $D \le 5$.
- **Nested Attribute Sanitization:** Guaranteed $\mathcal{O}(P + B)$ linear time in property count $P \le 100$ and serialized UTF-8 bytes $B \le 65,536$.
- **RE2 Regular Expression Extraction:** Guaranteed $\mathcal{O}(N)$ deterministic linear time in input string length $N \le 1,024$, mathematically immune to catastrophic backtracking.
- **Inbound Record Mapping Pipeline:** Guaranteed $\mathcal{O}(R \cdot F)$ linear time in product record count $R$ and configured field rule count $F$.

### 5.2 Relative Benchmark Methodology
Universal wall-clock millisecond targets are hardware-dependent and vary across execution environments (developer machines, cloud CI runners, containerized workers). Implementation verification benchmarks will evaluate execution efficiency relative to a calibrated hardware baseline loop rather than hardcoded millisecond cutoffs.

---

## 6. Baseline Integrity & Monorepo Qualification

1. **Pre-Phase 3.2 Baseline Verification (VERIFIED FACT):**
   - All **179 automated tests** in `NEW-SAAS` reflect the verified platform baseline following Phase 3.1 acceptance. They confirm that existing platform functionality is operational before Phase 3.2 coding begins.
2. **Tracked TypeScript Diagnostics (VERIFIED FACT):**
   - The **28 TypeScript diagnostics across 10 non-Phase 3.1 files** remain tracked in the project technical record under `AC-3.2-01B`. They are not hidden or eliminated by passing tests.
3. **Phase 3.2 Acceptance Reporting Structure:**
   When Phase 3.2 implementation is submitted for acceptance, the report will provide separate, structured accounting for:
   - Existing baseline tests (179 tests).
   - New Phase 3.2 tests.
   - Monorepo full test suite results.
   - Comprehensive TypeScript diagnostics status across all packages (`AC-3.2-01A` and `AC-3.2-01B`).
   - Coverage metrics.
   - Security and adversarial test suite results.
4. **DEVICE-PRO Isolation (VERIFIED FACT):**
   - `DEVICE-PRO` repository remains 100% clean, untouched on `main` at `afabd77`.

---

## 7. Measurable Acceptance Criteria Checklist

| Identifier | Acceptance Criterion | Verification Method | Expected Result | Pass / Fail Condition | Current Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-3.2-01A**| Zero new TypeScript diagnostics | Compiler check (`tsc --noEmit`) | Phase 3.2 target files introduce 0 compiler errors. | `NEW_TS_DIAGNOSTICS = 0`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-01B**| Monorepo baseline diagnostics accounted for | Monorepo audit | 28 tracked baseline diagnostics accounted for and reported separately. | Record matches baseline (28 diagnostics across 10 non-P3.1 files). | **Monorepo Baseline Tracked** *(Verified technical record)* |
| **AC-3.2-02** | Safe path extraction navigates nested JSON | Unit tests in `path-extractor.test.ts` | Navigates dot paths, array indices, wildcards, quoted keys. | 100% of `PATH-01..05` assertions pass. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-03** | Prototype pollution attempts blocked | Adversarial tests in `path-extractor.test.ts` | Blocks `__proto__`, `constructor`, `prototype`; `Object.prototype` unpolluted. | Returns `undefined` for `PATH-06..08`; 100% pass. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-04** | Static ReDoS AST pattern rejection | Unit tests in `redos-guard.test.ts` | Patterns with nested quantifiers or $> 100$ chars rejected at config time. | Throws `REDOS_PATTERN_VULNERABILITY` for `RE2-ENG-06..08`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-05** | Mandatory native RE2 linear-time execution | Unit tests in `redos-guard.test.ts` | Linear-time native RE2 execution; $> 1,024$-char input rejected. | Throws `INPUT_LENGTH_EXCEEDED` for `RE2-ENG-04`; `RE2-ENG-05` completes linearly. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-06** | RE2 startup check & native RegExp prohibition | Unit tests in `redos-guard.test.ts` | Eager boot check halts on native load failure; V8 `RegExp` never invoked. | Throws `RE2_NATIVE_INITIALIZATION_FAILED` for `RE2-ENG-02..03`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-07** | Typed Storefront DTO primary allowlist | Unit tests in `storefront-dto.test.ts` | Unpermitted fields (`costPrice`, `cost_price`, `internal_memo`) excluded by DTO construction. | `DTO-ALW-01` confirms zero unpermitted keys on serialized DTO. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-08** | Complete monetary parsing, canonical currency markers & explicit zero preservation | Unit tests in `storefront-dto.test.ts` | `LocaleAwareMonetaryParser` validates `currencySymbol` runtime type (`typeof === 'string'`) before `.trim()`, validates canonical markers (hint-only, returns `number`), rejects bad inputs/configs, and preserves legitimate zero. | Missing required prices throw `MISSING_REQUIRED_VALUE`; invalid, trailing, malformed, unsupported, duplicated, conflicting, or misplaced currency inputs throw `INVALID_NUMERIC_VALUE`; non-string (`null`, explicitly supplied `undefined`, numbers, booleans, arrays, objects), empty/whitespace-only, or unsupported `currencySymbol` options throw `INVALID_CONFIGURATION`; negatives throw `NEGATIVE_PRICE_PROHIBITED`; ambiguous inputs throw `AMBIGUOUS_NUMERIC_FORMAT`; explicitly supplied zero (`0`, `-0`, `"0"`, `"$0.00"`) is preserved as `0`. 100% pass on `DTO-NUM-01..06`, `DTO-NUM-07A..07E`, `DTO-NUM-08..18`, and `DTO-CMP-01..05`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-09** | Mandatory `stockQuantity`, strict 3-digit grouping, bounds & explicit zero preservation | Unit tests in `storefront-dto.test.ts` | Validates non-fractional safe non-negative integers $\le 2,147,483,647$ with strict 3-digit grouping. | Missing `stockQuantity` throws `MISSING_REQUIRED_VALUE`; malformed groupings, fractional numbers, negative values, non-safe integers, and quantities $> 2,147,483,647$ throw `INVALID_NUMERIC_VALUE`; explicitly supplied zero (`0`, `-0`, `"0"`) is preserved as `0`. 100% pass on `DTO-STK-01..07`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-10** | Unified stock threshold validation & precedence hierarchy | Unit tests in `storefront-dto.test.ts` | Validates `lowStockThreshold` in `0..10,000` (default `5`); enforces physical reality and hold precedence. | Invalid thresholds throw `INVALID_CONFIGURATION`; invalid status strings throw `INVALID_STOCK_STATUS`; qty `0` always yields `'out_of_stock'`; explicit external holds preserved when qty $> 0$. 100% pass on `DTO-THR-01..02` and `DTO-STS-01..06`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-11** | Hardened nested sanitizer, exact JSON byte parity & dense descriptor array security | Adversarial tests in `nested-sanitizer.test.ts` | Enforces `NullProtoJsonObject`, exact byte parity, zero bytes for omitted structures, and dense own-descriptor reads on objects & arrays. | `result.exactSerializedBytes === Buffer.byteLength(JSON.stringify(result.value), 'utf8')` holds across numbers (`-0`, floats, scientific), escapes, surrogates, nested structures, and omitted properties (`SAN-14..18`); sparse arrays and inherited `Array.prototype` getters are rejected without executing getters (`SAN-05..09`). 100% pass on `SAN-01..20`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-12** | Tokenized & compound financial key matching | Adversarial tests in `financial-key-matcher.test.ts`| Matches `camelCase`, `PascalCase`, delimiters, concatenated, overlapping (`accostprice`), and repeated terms without cross-delimiter false positives (`eco_storage`, `iceland_edition`). | 100% pass on `FIN-ADV-01..12`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-13** | Exact backorder normalization rules | Unit tests in `transformer-operators.test.ts` | Qty $> 0 \implies$ in/low stock; Qty $= 0 \implies$ `'out_of_stock'` with `specifications.backorder_allowed = true`. | 100% pass on `STK-04`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-14** | Replenishment quantity safeguard | Unit tests in `transformer-operators.test.ts` | Future replenishment incoming qty excluded from available on-hand stock. | `stockQuantity` reflects on-hand inventory only (`STK-05`). | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-15** | Strict integer & currency transformation operators | Unit tests in `transformer-operators.test.ts` | `to_integer` rejects fractions by default; `parse_price` delegates to `LocaleAwareMonetaryParser`. | 100% pass on `NUM-01..10` and `PRS-01..08`. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-16** | Composite FK tenant isolation | Integration tests in `store-field-mapping-repo.test.ts`| `(tenant_id, store_id) REFERENCES stores(tenant_id, id)` blocks cross-tenant associations. | Cross-tenant insert fails at PostgreSQL constraint layer (`DB-01..02`). | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-17** | Database partial unique index & row locking | Integration tests in `store-field-mapping-repo.test.ts`| `WHERE is_active = TRUE` index + `FOR UPDATE` lock serializes activations. | Exactly one active version per `(tenant_id, store_id, mapping_type)` (`DB-03..04`). | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-18** | Fresh transaction retry on `23505` race | Integration tests in `store-field-mapping-repo.test.ts`| Explicit `ROLLBACK`, fresh transaction, exponential backoff retry (up to 3x) or `HTTP 409`. | Recovers cleanly or emits `HTTP 409 Conflict` (`DB-05`). | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-19** | Historical version immutability | Integration tests in `store-field-mapping-repo.test.ts`| In-place updates to historical versions rejected; updates create incremented version. | Historical rows remain immutable (`DB-06..07`). | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-20** | Custom ecommerce fixtures pass | Integration tests in `custom-fixtures.test.ts` | Bagisto, Saleor, Express, Spring fixtures transform into canonical DTOs accurately. | All 4 custom platform fixtures pass 100%. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-21** | Heuristic discovery with human approval gate | Tests in `schema-discovery.test.ts` | Multi-factor scoring generates candidate rules requiring explicit merchant confirmation. | Zero automatic activations without explicit approval. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-22** | Backward compatibility for unmapped stores | Regression tests in `custom-connector.test.ts` | Stores without active custom mappings execute existing fallback logic seamlessly. | Baseline connector behavior unchanged. | **Specification Defined** *(Execution deferred to implementation)* |
| **AC-3.2-23** | Pre-Phase 3.2 test suite baseline intact | Monorepo test runner (`npm test`) | All 179 existing automated tests pass cleanly on `NEW-SAAS` master `b0ec9d6`. | 179 passed / 0 failed. | **Verified Platform Baseline** *(Verified Fact on Repository)* |
| **AC-3.2-24** | DEVICE-PRO complete isolation | Git status check in `DEVICE-PRO` | Zero files modified, zero branches changed, working tree clean on `main` at `afabd77`. | Clean working tree. | **Verified Repository Clean** *(Verified Fact on Repository)* |
