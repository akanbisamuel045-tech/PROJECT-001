# SYNCPRICER: PHASE 3.2 ARCHITECTURE REVISION CHANGELOG
## Final Targeted Owner Review Corrections

**Document ID:** `SP-REVISION-CHANGELOG-PHASE-3-2`  
**Target Repository:** `NEW-SAAS`  
**Phase:** Phase 3.2 — Declarative Field Mapping and Transformer Engine  
**Review Date:** November 18, 2026 (Final Targeted Owner Correction Revision)  
**Status:** ARCHITECTURAL REVISION COMPLETE — PLANNING ONLY (NO CODE IMPLEMENTATION)  
**Reference Repositories:** `DEVICE-PRO` (`afabd77`) — Strictly Read-Only Reference Material

---

## 1. Executive Summary

Following the latest owner review of the Phase 3.2 architecture documentation package, five targeted technical corrections were applied and cross-reconciled across all five Phase 3.2 planning documents:

1. **Issue 1 — Exact JSON Byte Accounting:**
   - Defined exact RFC 8259 / ECMA-262 JSON serialization semantics for every supported `JsonValue`, including `null` (`4` B), `boolean` (`4`/`5` B), finite `number` (`-0` normalized to `0`, `String(normalizedNum).length` pure ASCII bytes covering integers, decimals, and scientific notation such as `1e+21` / `1e-7`), JSON-escaped UTF-8 `string` (with unpaired surrogates rejected), `JsonArray`, and `NullProtoJsonObject`.
   - Replaced shared-mutable-counter accumulation (which risked double-counting nested objects) with a scoped `ancestorBytes` + `localBytes` incremental tracker returning `{ value, bytes } | undefined`. Omitted properties (`null`, `undefined`, stripped financial keys) and omitted empty child objects/arrays contribute **exactly zero bytes**.
   - Added `sanitizeNestedWithMetrics()` and mandatory byte-parity test cases asserting `result.exactSerializedBytes === Buffer.byteLength(JSON.stringify(result.value), 'utf8')`.
2. **Issue 2 — Dense Own-Descriptor Array Security:**
   - Strictly rejects sparse arrays (`[1, , 3]`, `new Array(5)`).
   - Requires every array index `0 <= idx < arr.length` to possess its own enumerable data property descriptor via `Object.getOwnPropertyDescriptor(arr, String(idx))`.
   - Rejects missing descriptors, accessor descriptors (getters/setters), non-enumerable properties, symbol keys, named/non-canonical array properties (`Object.getOwnPropertyNames(arr)`), prohibited prototype keys, and non-`Array.prototype` prototypes.
   - Reads element values strictly from verified `descriptor.value` — **never** `arr[idx]` (and likewise `descriptor.value` rather than `obj[key]` on plain objects) — preventing inherited `Array.prototype` or `Object.prototype` getters from executing.
3. **Issue 3 — Tokenized & Compound Financial Key Matching:**
   - Replaced unrestricted substring matching across collapsed strings (`collapsed.includes(...)`) with a formally defined 4-stage tokenization and boundary-aware compound detection algorithm (`FinancialKeyMatcher`).
   - Preserves delimiter boundaries so benign keys (`eco_storage`, `iceland_edition`, `eco_gs_rating`) are never falsely merged across delimiters.
   - Within single concatenated tokens, evaluates strong unambiguous compound stems (`wholesale`, `supplier`, `margin`, `markup`, `purchase`, `buyprice`, `buyingprice`, `costprice`, `landedcost`, `unitcost`) **before** iterative boundary exemption stripping, preventing overlapping terms (`accostprice`) or repeated occurrences (`costumecostumecost`) from being hidden.
   - Expanded Suite 4 (`financial-key-matcher.test.ts`) with explicit adversarial coverage for `camelCase`, `PascalCase`/acronyms, delimiters, concatenated terms, overlapping terms, and repeated occurrences.
4. **Issue 4 — Runtime Type & Canonical Currency Validation + Explicit Hint-Only Identity Contract:**
   - Updated `validateConfiguredCurrencySymbol(rawMarker: unknown)` to validate `typeof rawMarker === 'string'` **before** calling `.trim()` or any string operation, and updated `parse()` to detect explicitly supplied `currencySymbol` via `Object.prototype.hasOwnProperty.call(options, 'currencySymbol')`. Rejects `null`, explicitly supplied `undefined`, numbers, booleans, arrays, objects, empty strings, whitespace-only strings, and non-canonical markers with `INVALID_CONFIGURATION`.
   - Continues validating non-empty strings against canonical `SUPPORTED_CURRENCY_SYMBOLS` and `SUPPORTED_CURRENCY_CODES`.
   - Enforces at most one canonical marker per string (single prefix OR single suffix) and strictly rejects unsupported (`"XYZ 49.99"`), duplicated (`"$$49.99"`, `"$49.99 $"`, `"USD 49.99 USD"`), conflicting (`"$49.99 EUR"`, or `"€ 49.99"` with `{ currencySymbol: '$' }`), and misplaced/embedded (`"12$99"`, `"12USD99"`) markers with `INVALID_NUMERIC_VALUE`.
   - Preserves the hint-only currency identity contract: `LocaleAwareMonetaryParser.parse()` uses currency markers strictly as validation and stripping hints and returns a pure finite 2-decimal `number`; currency identity is not preserved or returned by the parser and is tracked separately via store-level configuration or dedicated `currency` fields.
5. **Issue 5 — Explicit, Measurable Acceptance Wording:**
   - Replaced ambiguous shorthand phrases (`"Zero silent zero prices"`, `"Zero silent zero stock updates"`, `"FAIL FAST (never 0)"`) across all tables and acceptance criteria (`AC-3.2-08`, `AC-3.2-09`, Suites 2 & 6, Risk Matrix) with explicit, measurable pass conditions: legitimate zero (`0`, `-0`, `"0"`, `"$0.00"`) is preserved as `0`, while missing inputs produce `MISSING_REQUIRED_VALUE` and invalid/malformed/negative/ambiguous inputs produce their exact specified error codes.

---

## 2. Targeted Revision Matrix

```
+-------------------------------------------------------------------------------------------------------------------------------+
|                                       PHASE 3.2 FINAL TARGETED CORRECTION MATRIX                                              |
+-------------------+-----------------------------------+-----------------------------------+-----------------------------------+
| Issue Area        | Prior Specification               | Final Reconciled Specification    | Architectural Driver              |
+-------------------+-----------------------------------+-----------------------------------+-----------------------------------+
| 1. JSON Byte      | Numbers lacked -0 / scientific    | Exact ECMA-262 rules for all types| Eliminates nested double-counting |
|    Accounting     | rules; shared state counter       | + scoped ancestorBytes/localBytes | and guarantees byte-for-byte      |
|                   | risked nested double-counting;    | tracker (0 B for omitted nodes) + | parity with Buffer.byteLength(    |
|                   | no parity assertion vs stringify. | mandatory JSON.stringify parity.  | JSON.stringify(sanitized),'utf8').|
+-------------------+-----------------------------------+-----------------------------------+-----------------------------------+
| 2. Array Security | Checked prop names/descriptors    | Rejects sparse arrays; requires   | Accessing arr[idx] on a sparse    |
|                   | but still read via arr[idx] and   | own enumerable data descriptor at | array walks Array.prototype and   |
|                   | did not reject sparse holes.      | every index; reads strictly from  | can execute inherited getters.    |
|                   |                                   | descriptor.value (never arr[idx]).|                                   |
+-------------------+-----------------------------------+-----------------------------------+-----------------------------------+
| 3. Financial Key  | Unrestricted collapsed.includes() | 4-stage tokenization & boundary-  | Prevents cross-delimiter false    |
|    Matching       | merged across delimiters (e.g.    | aware compound algorithm; strong  | positives (eco_storage, iceland_  |
|                   | iceland_edition -> landed) and    | stems checked before iterative    | edition) and catches overlapping  |
|                   | lacked overlap/repeat coverage.   | exemption stripping.              | (accostprice) & repeated terms.   |
+-------------------+-----------------------------------+-----------------------------------+-----------------------------------+
| 4. Currency       | options.currencySymbol lacked     | Runtime typeof === 'string' check | Prevents runtime TypeError on     |
|    Validation     | runtime type guard before .trim() | before .trim() (rejects null,     | non-string config values, blocks  |
|                   | and canonical/duplicate/identity  | explicit undefined, num/bool/arr/ | bad/duplicate markers, and fixes  |
|                   | checks were unspecified.          | obj/empty/unsupported); hint-only.| currency identity boundary.       |
+-------------------+-----------------------------------+-----------------------------------+-----------------------------------+
| 5. Acceptance     | Ambiguous pass wording ("Zero     | Explicit measurable criteria:     | Removes ambiguity so legitimate   |
|    Wording        | silent zero prices", "Zero silent | legitimate zero preserved as 0;   | 0 prices/stock are preserved while|
|                   | zero stock updates").             | missing/invalid throw exact codes.| missing/invalid fail with codes.  |
+-------------------+-----------------------------------+-----------------------------------+-----------------------------------+
```

---

## 3. Detailed Technical Resolutions

### 3.1 Exact JSON Serialization Semantics & Zero-Double-Count Accounting
- `NestedAttributeSanitizer.normalizeAndMeasureNumber()` rejects non-finite numbers (`INVALID_NUMERIC_VALUE`), normalizes `-0` to `0`, and returns `String(normalized).length` (pure 1-byte ASCII matching `JSON.stringify` for integers, decimals, and scientific notation such as `1e+21` and `1e-7`).
- `sanitizeObjectInternal()` and `sanitizeArrayInternal()` track `ancestorBytes` (passed down by value) and `localBytes` (computed locally per node), returning `{ value, bytes } | undefined`. Omitted properties (`null`, `undefined`, stripped financial keys) and omitted empty child structures return `undefined` and contribute **0 bytes**.
- `sanitizeNestedWithMetrics()` exposes `{ value, exactSerializedBytes }` so Suite 3 (`SAN-14..18`) asserts exact equality against `Buffer.byteLength(JSON.stringify(result.value), 'utf8')`.

### 3.2 Dense Own-Descriptor Array Security
- `sanitizeArrayInternal()` validates `Array.isArray(arr) && Object.getPrototypeOf(arr) === Array.prototype`, rejects symbol keys, rejects non-index named properties and prohibited prototype keys via `Object.getOwnPropertyNames(arr)`, and verifies `Object.getOwnPropertyDescriptor(arr, String(idx))` for every `0 <= idx < arr.length`.
- Missing descriptors (sparse holes), accessors (`get`/`set`), and non-enumerable indices throw `UNSUPPORTED_DATA_TYPE`.
- Element values are read strictly from `descriptor.value` (never `arr[idx]`). Plain object values are similarly read from `descriptor.value` (never `obj[key]`). `state.visited` cleanup executes inside `finally`.

### 3.3 Tokenized & Boundary-Aware Compound Financial Key Matcher
- Path segments split on `[./\\]`; array brackets stripped; tokens split on `camelCase`, `PascalCase`, acronym boundaries (`COGSAmount`), and delimiters without merging across delimiters.
- Exact safe tokens skipped per token; exact financial tokens and two-token phrases (`buy price`, `buying price`) matched immediately.
- Within single concatenated tokens: strong unambiguous stems checked before iterative leading/trailing exemption stripping (catching overlapping terms like `accostprice` and repeated terms like `costumecostumecost`), followed by suffix modifier stripping and boundary-only matching for short stems (`cost`, `cogs`, `landed`).

### 3.4 Runtime Type & Canonical Currency Validation + Hint-Only Identity Contract
- `LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(rawMarker: unknown)` explicitly checks `typeof rawMarker === 'string'` **before** calling `.trim()`, rejecting `null`, explicitly supplied `undefined`, numbers, booleans, arrays, objects, empty strings, whitespace-only strings, and non-canonical markers with `INVALID_CONFIGURATION`. `LocaleAwareMonetaryParser.parse()` detects explicitly supplied `currencySymbol` via `Object.prototype.hasOwnProperty.call(options, 'currencySymbol')`.
- `stripAndValidateCurrencyMarker()` allows at most one canonical marker (single prefix OR single suffix) and rejects unsupported, duplicated, conflicting, and misplaced/embedded markers with `INVALID_NUMERIC_VALUE`.
- Currency identity policy: `parse()` uses markers strictly as validation/stripping hints and returns a pure finite 2-decimal `number`; currency identity is stored separately at the store/DTO level (`currency?: string`).
- Added adversarial tests `DTO-NUM-07A..07E` and updated `PRS-06` and `AC-3.2-08`.

### 3.5 Explicit Measurable Acceptance Wording
- Updated `AC-3.2-08`, `AC-3.2-09`, Suite 2 (`DTO-NUM-*`, `DTO-STK-*`), Suite 6 (`NUM-*`), and the Implementation Plan Risk Mitigation Matrix to state exact measurable error codes for missing/invalid/negative/ambiguous inputs alongside explicit preservation of legitimate zero (`0`, `-0`, `"0"`, `"$0.00"`).

---

## 4. Documentation Synchronization Checklist

All five Phase 3.2 planning documents and the correction report have been updated, cross-checked, and mirrored across all three locations:

| Document Deliverable | Artifact Directory | `NEW-SAAS/docs/` | `PROJECT 001/reports/` | Status |
| :--- | :---: | :---: | :---: | :---: |
| `PHASE_3_2_ARCHITECTURE_DESIGN.md` | Synchronized | Synchronized | Synchronized | **Complete** |
| `PHASE_3_2_IMPLEMENTATION_PLAN.md` | Synchronized | Synchronized | Synchronized | **Complete** |
| `PHASE_3_2_TESTING_AND_ACCEPTANCE_CRITERIA.md` | Synchronized | Synchronized | Synchronized | **Complete** |
| `PHASE_3_2_SOURCE_INSPECTION_REPORT.md` | Synchronized | Synchronized | Synchronized | **Complete** |
| `PHASE_3_2_ARCHITECTURE_REVISION_CHANGELOG.md` | Synchronized | Synchronized | Synchronized | **Complete** |
| `SYNCPRICER_PHASE_3_2_FINAL_DOCUMENTATION_CORRECTION_REPORT.md` | Synchronized | Synchronized | Synchronized | **Complete** |

**STOPPING CONDITION: AWAITING FORMAL OWNER REVIEW AND EXPLICIT AUTHORIZATION BEFORE ANY PHASE 3.2 CODE IMPLEMENTATION.**
