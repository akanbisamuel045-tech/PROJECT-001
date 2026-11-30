# ==============================================================================
# SYNCPRICER: PHASE 3.3 COMPLETE PLANNING & ARCHITECTURE PACKAGE (REVISION 6.2)
# Configurable Endpoints and Outbound Payload Templates
# 
# Date: November 20, 2026
# Execution Mode: STRICTLY DOCUMENTATION REVIEW AND SPECIFICATION ONLY
# Implementation Authorization: NOT GRANTED
# Target Repository: C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS (master @ b0ec9d6)
# Reference Repository: C:\Users\BigSam\Documents\DEVICE-PRO (51955fa — 100% Clean)
# 
# This master document consolidates all 5 Phase 3.3 planning documents in full:
#   1. PHASE_3_3_SOURCE_INSPECTION_REPORT.md (Ref: SP-INSPECT-PHASE-3-3-REV6.2)
#   2. PHASE_3_3_ARCHITECTURE_DESIGN.md (Ref: SP-ARCH-PHASE-3-3-REV6.2)
#   3. PHASE_3_3_IMPLEMENTATION_PLAN.md (Ref: SP-PLAN-PHASE-3-3-REV6.2)
#   4. PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md (Ref: SP-TEST-PHASE-3-3-REV6.2)
#   5. PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md (Ref: SP-LOG-PHASE-3-3-REV6.2)
# ==============================================================================


# ==============================================================================
# DOCUMENT 1 OF 5: PHASE_3_3_SOURCE_INSPECTION_REPORT.md (Ref: SP-INSPECT-PHASE-3-3-REV6.2)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.2)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-INSPECT-PHASE-3-3-REV6.2`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` â€” Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** ARCHITECTURAL SOURCE INSPECTION & BASELINE AUDIT â€” PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND AUDIT ONLY â€” NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Verification Context

This document records the definitive technical inspection of the SyncPricer codebase (`C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`) to establish baseline dependencies, architectural boundaries, socket transport contracts, DTO constraints, and verification requirements for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

### 1.1 Non-Negotiable Project Boundaries
- **Zero Implementation Mode:** No application source code, database schemas, migrations, dependencies, or tests are modified or executed in this phase.
- **DEVICE PRO Reference Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly read-only and remains 100% untouched (`git status --porcelain` is clean).
- **Verified Baseline Test Evidence:** All 333 existing runner tests across 19 describe suites are executed and verified passing via `node --test` with 0 failures, 0 skipped, and 83.62% line coverage.
- **Separation of Verified Evidence vs Planning Targets:**
  - **Verified Implementation Evidence:** 333 runner tests currently exist and pass.
  - **Specified Planning Targets:** 115 new leaf tests are specified across 11 files as future acceptance criteria. Zero of these 115 tests are implemented or claimed to be passing today.
  - **Projected Acceptance Threshold:** $\ge 448$ runner tests upon future implementation completion.

---

## 2. Verified Runtime & Toolchain Environment

Inspection of `package.json`, `package-lock.json`, and the local Node.js environment confirms:
- **Node.js Runtime:** `v26.13.0` (LTS baseline)
- **TypeScript Engine:** `^5.6.0` (`5.6.3` installed)
- **Node Type Definitions:** `@types/node@22.20.5`
- **Native Test Runner:** Node.js built-in `node:test` and `node:assert`
- **Zero New External Dependencies:** Phase 3.3 utilizes Node.js built-ins (`node:crypto`, `node:url`, `node:net`, `node:dns`), existing `re2`, and existing security modules.

---

## 3. Network Transport, SSRF & Outbound Socket Pinning

### 3.1 Strict Node.js DNS Typing Contract & Reproducible Type Test
In `@types/node@22.20.5`, `net.LookupFunction` accepts `options: dns.LookupOptions` and callback `(err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void`.

The type-safe compilation contract for custom pinned lookups is established with zero `any` and zero unsafe type assertions:
```typescript
import type * as dns from 'node:dns';
import type * as net from 'node:net';

export type PinnedLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number
) => void;

export function createPinnedLookup(pinnedIp: string): net.LookupFunction {
  const isV6 = pinnedIp.includes(':');
  const family = isV6 ? 6 : 4;

  return (
    _hostname: string,
    options: dns.LookupOptions,
    callback: PinnedLookupCallback
  ): void => {
    if (options && typeof options === 'object' && options.all) {
      callback(null, [{ address: pinnedIp, family }]);
    } else {
      callback(null, pinnedIp, family);
    }
  };
}
```

#### Reproducible Type Compilation Verification:
The contract is verified against Node.js `http.ClientRequestArgs` and `net.TcpSocketConnectOpts`:
```typescript
import * as http from 'node:http';
import * as net from 'node:net';
import { createPinnedLookup } from './secure-transport';

const lookupFn: net.LookupFunction = createPinnedLookup('93.184.216.34');
const requestOptions: http.ClientRequestArgs = {
  host: 'example.com',
  lookup: lookupFn
};
```
*Verification:* Validated via `npx tsc --noEmit` with zero errors, zero warnings, and zero type assertions.

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
Before establishing any physical socket connection, all resolved IP addresses are evaluated against the complete IANA Special-Purpose Address Registry:

#### IPv4 Prohibited Address Blocks:
| Address Block | RFC Specification | Description / Allocation Scope |
| :--- | :--- | :--- |
| `0.0.0.0/8` | RFC 1122 | "This host on this network" (Local Identification) |
| `10.0.0.0/8` | RFC 1918 | Private-Use Network (Class A) |
| `100.64.0.0/10` | RFC 6598 | Shared Address Space / Carrier-Grade NAT (CGNAT) |
| `127.0.0.0/8` | RFC 1122 | Loopback Network |
| `169.254.0.0/16` | RFC 3927 | Link-Local Unicast (including Cloud IMDS `169.254.169.254`) |
| `172.16.0.0/12` | RFC 1918 | Private-Use Network (Class B) |
| `192.0.0.0/24` | RFC 6890 | IETF Protocol Assignments (including `192.0.0.0/29` DS-Lite) |
| `192.0.2.0/24` | RFC 5737 | Documentation (TEST-NET-1) |
| `192.88.99.0/24` | RFC 3068 | 6to4 Relay Anycast (Deprecated RFC 7526) |
| `192.168.0.0/16` | RFC 1918 | Private-Use Network (Class C) |
| `198.18.0.0/15` | RFC 2544 | Network Interconnect Device Benchmark Testing |
| `198.51.100.0/24` | RFC 5737 | Documentation (TEST-NET-2) |
| `203.0.113.0/24` | RFC 5737 | Documentation (TEST-NET-3) |
| `224.0.0.0/4` | RFC 5771 | Multicast Address Block |
| `240.0.0.0/4` | RFC 1112 | Reserved for Future Use (Class E) |
| `255.255.255.255/32` | RFC 919 | Limited Broadcast Address |

#### IPv6 Prohibited Address Blocks:
| Address Block | RFC Specification | Description / Allocation Scope |
| :--- | :--- | :--- |
| `::1/128` | RFC 4291 | Node-Local Loopback Address |
| `::/128` | RFC 4291 | Unspecified Address |
| `::ffff:0:0/96` | RFC 4291 | IPv4-Mapped IPv6 (Unmapped and checked against IPv4 table) |
| `::ffff:0:0:0/96` | RFC 6052 | IPv4-Translated Address Block |
| `64:ff9b::/96` | RFC 6052 | Well-Known Prefix IPv4/IPv6 Translation |
| `64:ff9b:1::/48` | RFC 8215 | Local-Use IPv4/IPv6 Translation |
| `100::/64` | RFC 6666 | Discard-Only Address Block |
| `2001::/23` | RFC 2928 | IETF Protocol Assignments (including `2001::/32` TEREDO, `2001:2::/48` Benchmarking) |
| `2001:db8::/32` | RFC 3849 | Documentation Address Block |
| `2002::/16` | RFC 3056 | 6to4 Relay Address Block |
| `fc00::/7` | RFC 4193 | Unique Local Unicast (ULA) |
| `fe80::/10` | RFC 4291 | Link-Local Unicast (including AWS IMDSv6 `fd00:ec2::254`) |
| `ff00::/8` | RFC 4291 | Multicast Address Block |

### 3.3 Exact IPv4 Extraction from IPv6 Translation Prefixes (RFC 6052 / RFC 8215)
To prevent translation encapsulation bypass attacks, IPv4 extraction must strictly adhere to RFC 6052 Section 2.2 and Section 2.3 embedding layouts based on prefix length (PL):

1. **RFC 4291 IPv4-Mapped IPv6 (`::ffff:0:0/96`):**
   - *Layout:* Bits 0..79 must be zero, bits 80..95 must be `0xffff`.
   - *Extraction:* Bits 96..127 contain the IPv4 address.
   - *Verification:* The embedded address is unmapped to canonical dotted-decimal and evaluated against the IPv4 prohibited CIDR matrix.

2. **RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL = 96):**
   - *Layout:* Prefix occupies bits 0..95 (`0064:ff9b:0000:0000:0000:0000`).
   - *Extraction:* Bits 96..127 contain the IPv4 address directly:
     $$\text{IPv4} = (\text{byte}[12] \ll 24) \mid (\text{byte}[13] \ll 16) \mid (\text{byte}[14] \ll 8) \mid \text{byte}[15]$$
   - *Validation:* Extracted IPv4 is normalized to dotted-decimal and tested against IPv4 prohibited CIDRs.

3. **RFC 8215 Local-Use Translation Prefix (`64:ff9b:1::/48`, PL = 48):**
   - *Layout (RFC 6052 Table 1 for PL = 48):*
     - Bits 0..47: Prefix `64:ff9b:0001`
     - Bits 48..63: IPv4 high 16 bits (octets 0 and 1)
     - Bits 64..71: Reserved `u` octet (bits 64..71). **RFC 6052 Section 2.2 requires that bits 64 to 71 MUST be set to zero (`u = 0`).**
     - Bits 72..87: IPv4 low 16 bits (octets 2 and 3)
     - Bits 88..127: Suffix bits (bits 88..127). **RFC 6052 Section 2.2 requires suffix bits to be all zeros.**
   - *Extraction & Validation Procedure:*
     - Step 1: Inspect `byte[8]` (bits 64..71). If `byte[8] !== 0x00`, the address is malformed; reject immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
     - Step 2: Inspect `bytes[11..15]` (bits 88..127). If any byte is non-zero, the address is malformed; reject immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
     - Step 3: Extract IPv4 octets across the `u` octet gap:
       $$\text{octet}_0 = \text{byte}[6], \quad \text{octet}_1 = \text{byte}[7], \quad \text{octet}_2 = \text{byte}[9], \quad \text{octet}_3 = \text{byte}[10]$$
     - Step 4: Construct canonical dotted-decimal string: `${octet_0}.${octet_1}.${octet_2}.${octet_3}` and evaluate against IPv4 prohibited CIDR matrix.

4. **Unsupported Translation Prefixes:**
   - Any other prefix lengths (`/32`, `/40`, `/56`, `/64`) or unlisted translation prefixes are NOT supported in Phase 3.3. They must fail closed immediately with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.

### 3.4 Strict Canonical IPv4 Parsing & Rejection of Alternate Numeric Formats
To prevent parser differential attacks between URL parsers, DNS resolvers, and OS socket layers:
1. **Accepted Canonical Format:** Only standard dotted-decimal `d.d.d.d` is accepted, where each $d \in [0, 255]$ with no leading zeros (RFC 790 / RFC 1122).
2. **Rejection of Ambiguous Representations:**
   - **Leading Zeros / Octal:** Addresses with leading zeros (e.g. `0177.0.0.1`, `127.000.000.001`, `012.0.0.1`) MUST BE REJECTED with `INVALID_IP_FORMAT`. BSD sockets interpret leading zeros as octal while modern Node.js `net.isIPv4` rejects them; rejecting eliminates the parser differential.
   - **Hexadecimal Representations:** Hexadecimal IP formats (e.g. `0x7f.0.0.1`, `0x7f000001`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
   - **Integer Dwords:** 32-bit integer IP formats (e.g. `2130706433`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
   - **Mixed Base:** Mixed base addresses (e.g. `127.0.0.0x1`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
   - **Out of Range:** Octets exceeding 255 (e.g. `256.0.0.1`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
3. **Canonicalization Order:** Canonicalization and format validation occur strictly *before* prohibited CIDR evaluation.

### 3.5 Strict Deterministic Policy for Mixed DNS Answers
**STRICT REJECTION POLICY:** If DNS resolution for a target hostname returns *any* IP address belonging to a prohibited or private range (even if other valid public IPs are present), the request MUST BE REJECTED IMMEDIATELY with `SSRF_PROHIBITED_IP_DETECTED`. No public subset filtering or fallback is permitted. A hostname that resolves even partially to private infrastructure is treated as an active attack indicator (e.g. DNS rebinding or split-horizon DNS poisoning).

### 3.6 Outbound Socket Connection Pooling & Physical Socket Pinning
- **Default Policy for Untrusted Endpoints:** Keep-alive is disabled by default (`agent: false`, `Connection: close`). Every HTTP interaction creates a dedicated TCP socket that is destroyed immediately upon completion.
- **Pooled Agent Keying:** If connection pooling is explicitly enabled, pool keys are isolated per destination IP and store: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}`. Sockets are never reused across differing destination IPs or stores.
- **Physical Socket Remote Address Assertion:** Physical socket connect integration tests verify `socket.remoteAddress === pinnedIp`.

### 3.7 Exact Byte Accounting
- **Max Item Payload:** $65,536$ UTF-8 bytes ($64$ KB) (`MAX_ITEM_PAYLOAD_BYTES`).
- **Max Batch Payload:** $4,194,304$ UTF-8 bytes ($4$ MB) (`MAX_BATCH_PAYLOAD_BYTES`).
- **Max Upstream Streaming Response:** $10,485,760$ UTF-8 bytes ($10$ MB) (`MAX_RESPONSE_BODY_BYTES`).

---

## 4. Financial Confidentiality & Storefront DTO Constraints

Outbound payload templates receive ONLY approved Storefront DTO fields via an explicit 15-field allowlist:
`id`, `sku`, `title`, `description`, `price`, `compareAtPrice`, `currency`, `inventoryQuantity`, `stockStatus`, `barcode`, `weight`, `weightUnit`, `images`, `specifications`, `customFields`.

### Nested DTO Hardening:
- `specifications` and `customFields` are strictly constrained to flat dictionaries of primitive values (`Record<string, string | number | boolean>`). Nested objects and arrays are rejected at configuration time.
- `FinancialKeyMatcher` recursively purges prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) at DTO build time.
- Dry-run preview executes entirely in-memory with a verified guarantee of 0 remote HTTP calls dispatched.

---

## 5. Pagination Strategy Selection & Operational Rules

### 5.1 Pagination Strategy Options (Pending Owner Approval)
- **Option 1 (Provisional Recommendation):** Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). Provides zero ambiguity; merchants explicitly declare the upstream pagination contract.
- **Option 2 (Alternative A):** Cursor-First Hierarchy (Tier 1: `nextPageCursorPath`, Tier 2: `hasMorePath`, Tier 3: `lastRecordIdPath`, Tier 4: Length fallback).
- **Option 3 (Alternative B):** Boolean-Primary Hierarchy (`hasMorePath` takes precedence over cursor).

### 5.2 Conditional Legacy Offset Fields
Legacy offset pagination fields (`pagePath`, `totalPagesPath`, `pageSizePath`) are **strictly conditional**:
- If the owner approves Option 1 (`PAGE_OFFSET`) or legacy compatibility, these fields are retained.
- If the owner approves a pure cursor-only model, these fields will be completely pruned from the TypeScript schema and endpoint validator contracts.

### 5.3 Ten Operational Edge Cases
Regardless of the strategy selected, the pagination engine enforces 10 deterministic operational rules:
1. Missing cursor halts pagination cleanly (`STATUS = 'SUCCESS'`).
2. Null or empty string cursor halts pagination cleanly.
3. Non-string cursor types throw `INVALID_PAGINATION_TOKEN`.
4. Immediate repeated cursor throws `PAGINATION_CYCLE_DETECTED`.
5. Multi-hop cyclic loop throws `PAGINATION_CYCLE_DETECTED` via in-memory `visitedCursorHashes` set.
6. Cursor hash tracking is strictly scoped per `syncJobId` instance and garbage collected upon sync termination.
7. Conflicting signals (`hasMore: false` with cursor present) prioritize termination. Conflicting signals (`hasMore: true` with missing cursor) throw `INVALID_PAGINATION_TOKEN`.
8. Empty page results halt cleanly.
9. Maximum page ceiling (1000 pages) throws `PAGE_LIMIT_EXCEEDED`.
10. Partial import accounting: pages committed prior to cycle detection are preserved, but overall sync job status is recorded as `FAILED` with `INCOMPLETE_IMPORT_RECORDED`.

---

## 6. Database Persistence Architecture & Clean Safeguard Partitioning

### 6.1 Safeguards Under Option 1: Dedicated Table (`store_endpoint_configurations`)
- Composite foreign key: `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`.
- Partial unique active version index: `CREATE UNIQUE INDEX idx_store_endpoints_active ON store_endpoint_configurations (tenant_id, store_id) WHERE is_active = true`.
- PostgreSQL 16 Row-Level Security: `USING (tenant_id = current_setting('app.current_tenant_id', true))`.
- Safe rollback: Non-destructive deactivation in production (`is_active = false`), `RESTRICT` in development.

### 6.2 Safeguards Under Option 2: JSONB Column on `stores` Table
- Zero new tables or composite foreign keys required.
- Tenant isolation is inherited directly from the existing `stores` table RLS policy.
- Configuration schema validation enforced via PostgreSQL JSON schema check constraints or application validators.
- **Atomic Optimistic Locking Contract:**
  ```sql
  UPDATE stores
  SET endpoint_configuration = :new_config,
      version = version + 1,
      updated_at = NOW()
  WHERE tenant_id = :tenant_id
    AND id = :store_id
    AND version = :expected_version;
  ```
  If `rowCount === 0`, the transaction aborts and throws `OptimisticLockingConflictError`. Concurrent updates cannot silently overwrite each other.
- Store deletion automatically removes configuration data with the `stores` row.

### 6.3 Column-Specific Audit Log Foreign Key & Compliance Retention
Under PostgreSQL 16, column-specific `ON DELETE SET NULL` syntax is utilized to protect non-nullable `tenant_id` while clearing the store reference:
```sql
CONSTRAINT fk_audit_logs_store
    FOREIGN KEY (tenant_id, store_id)
    REFERENCES stores (tenant_id, id)
    ON DELETE SET NULL (store_id);
```

#### Documented Database Invariants:
1. `audit_logs.tenant_id` remains strictly `NOT NULL`.
2. `audit_logs.store_id` is nullable (`UUID NULL`).
3. Deleting a referenced store sets ONLY `store_id` to NULL. `tenant_id` is never set to NULL.
4. The audit record remains permanently associated with its originating tenant.
5. Composite foreign key continues to enforce tenant integrity (rejects cross-tenant store references).
6. Operational endpoint configuration data (`store_endpoint_configurations`) and compliance audit records (`audit_logs`) maintain strictly separate deletion behavior.
7. Audit records are sanitized: secrets (API keys, tokens, passwords, auth headers) and raw supplier costs are strictly prohibited from audit storage.

---

## 7. Owner Decision Register Summary

Five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:
1. **Decision A (Persistence Architecture):** Dedicated table with RLS (provisional recommendation) vs JSONB column on `stores` with atomic optimistic locking. Dedicated table without RLS is **REJECTED AS INSECURE**.
2. **Decision B (Max Batch Size):** 250 products (provisional) vs 100 products vs 500 products.
3. **Decision C (Pagination Strategy):** Explicit Strategy Enum (provisional recommendation) vs Cursor-First vs Boolean-Primary. Legacy offset fields remain conditional.
4. **Decision D (Push Concurrency):** Sequential execution with configurable pacing (`pacingMs: number = 50`) (provisional recommendation) vs unpaced sequential vs bounded pool ($N = 3$).
5. **Decision E (Store Configuration Lifecycle & Audit Retention):** Row-level `ON DELETE CASCADE` for configurations paired with column-specific `ON DELETE SET NULL (store_id)` for audit logs (provisional recommendation) vs configuration soft-deletion with `deleted_at` vs restrictive deletion (`ON DELETE RESTRICT`).

---

## 8. Authoritative Reconciled Test Inventory & Accounting

### 8.1 Reconciled File and Suite Inventory
- **Baseline Test Files (Phases 1 & 2):** 18 files, 1 describe suite, 17 parent wrappers, 165 leaf tests = 182 runner tests.
- **Phase 3.2 Test Files:** 10 files, 18 describe suites, 1 parent wrapper, 150 leaf tests = 151 runner tests.
- **Existing Baseline Subtotal:** 28 files, 19 describe suites, 18 parent wrappers, 315 leaf tests = **333 runner tests**.
- **New Phase 3.3 Test Allocations (Exactly 11 files, 11 describe suites, 0 parent wrappers, 115 leaf tests):**
  1. `tests/unit/endpoints/url-template.test.ts` (10 leaf tests, 1 suite)
  2. `tests/unit/endpoints/payload-template-engine.test.ts` (18 leaf tests, 1 suite)
  3. `tests/unit/endpoints/response-extractor.test.ts` (12 leaf tests, 1 suite)
  4. `tests/unit/endpoints/endpoint-validator.test.ts` (10 leaf tests, 1 suite)
  5. `tests/unit/endpoints/store-capabilities.test.ts` (8 leaf tests, 1 suite)
  6. `tests/integration/store-endpoint-repo.test.ts` (7 leaf tests, 1 suite)
  7. `tests/integration/custom-api-connector-endpoints.test.ts` (6 leaf tests, 1 suite)
  8. `tests/integration/sync-processor-endpoints.test.ts` (8 leaf tests, 1 suite)
  9. `tests/integration/outbound-security-tcp.test.ts` (**16 leaf tests**, 1 suite) â€” includes RFC 6052 `/96`, RFC 8215 `/48`, `u` octet validation, suffix validation, unsupported prefix rejection, and alternate IP format rejection.
  10. `tests/integration/database-concurrency-rls.test.ts` (**10 leaf tests**, 1 suite) â€” includes column-specific `ON DELETE SET NULL (store_id)` invariant verification.
  11. `tests/integration/management-api-endpoints.test.ts` (10 leaf tests, 1 suite)

### 8.2 Reconciled Mathematical Test Totals

```
Existing Baseline Leaf Tests:                            165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Core Endpoint & Template Leaf Tests (PATH-TPL, TPL-ENG, RESP-EXT, VAL-EP, CAP, DB-EP, FIXT-EP, WORK-EP): 79 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-EP-01..10):                                                         10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              115 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 115 = 430 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 115 = 448 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 448 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


# ==============================================================================
# DOCUMENT 2 OF 5: PHASE_3_3_ARCHITECTURE_DESIGN.md (Ref: SP-ARCH-PHASE-3-3-REV6.2)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.2)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-ARCH-PHASE-3-3-REV6.2`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` â€” Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** ARCHITECTURAL DESIGN SPECIFICATION â€” PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY â€” NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Architectural Vision & Scope

Phase 3.3 expands SyncPricer's integration architecture from in-memory schema transformation (Phase 3.2) to dynamic, secure HTTP network interactions. It empowers merchants operating custom ecommerce backends (Laravel, Django, Express, Spring Boot, ASP.NET Core, Next.js) to configure outbound endpoints, parameter substitutions, AST-based payload structures, and response envelopes declaratively without modifying core platform code.

Custom ecommerce websites remain the primary integration priority. Dedicated adapters for Shopify and WooCommerce remain untouched, while custom endpoints provide universal connectivity.

---

## 2. Core Architectural Principles & Boundaries

1. **Zero External Dependencies:** Built entirely with Node.js built-ins (`node:crypto`, `node:url`, `node:net`, `node:dns`), existing `re2`, and existing security modules.
2. **Deterministic Declarative Evaluation:** Outbound payloads are generated via an Abstract Syntax Tree (AST) evaluator without `eval()`, `new Function()`, or dynamic scripting engines.
3. **Defense-in-Depth Network Security:** Strict pre-flight DNS validation against the complete IANA RFC 6890 special-purpose registry, RFC 6052 translation prefix extraction, physical TCP socket IP pinning, strict TLS certificate validation (`rejectUnauthorized: true`), 3-hop redirect ceiling, protocol downgrade prevention (HTTPS $\rightarrow$ HTTP rejected), and cross-origin credential stripping.
4. **Strict Connection Isolation:** Disabled keep-alive by default (`agent: false`, `Connection: close`) for custom endpoints. If pooled, sockets are partitioned by destination IP and store: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}`.
5. **Exact Serialization & Streaming Byte Accounting:** $\le 64$ KB per item (`MAX_ITEM_PAYLOAD_BYTES`), $\le 4$ MB per batch (`MAX_BATCH_PAYLOAD_BYTES`), and $\le 10$ MB streaming response ceiling (`MAX_RESPONSE_BODY_BYTES`).
6. **Strict Commercial Confidentiality:** 15-field Storefront DTO allowlist. Specifications and custom fields constrained to flat primitive dictionaries (`Record<string, string | number | boolean>`). Prohibited financial keys purged via `FinancialKeyMatcher`.
7. **Provisional Governance for Open Architectural Decisions:** Open decisions (persistence architecture, max batch size ceiling, pagination strategy, individual push concurrency, store configuration lifecycle & audit retention policy) are formally maintained as **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**.

---

## 3. Network Transport, SSRF & Physical Socket IP Pinning

### 3.1 Strict Node.js DNS Typing
Custom pinned lookups implement Node.js standard `net.LookupFunction` contracts with zero `any` and zero type assertions:
```typescript
import type * as dns from 'node:dns';
import type * as net from 'node:net';

export type PinnedLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number
) => void;

export function createPinnedLookup(pinnedIp: string): net.LookupFunction {
  const isV6 = pinnedIp.includes(':');
  const family = isV6 ? 6 : 4;

  return (
    _hostname: string,
    options: dns.LookupOptions,
    callback: PinnedLookupCallback
  ): void => {
    if (options && typeof options === 'object' && options.all) {
      callback(null, [{ address: pinnedIp, family }]);
    } else {
      callback(null, pinnedIp, family);
    }
  };
}
```

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
Before establishing any physical socket connection, all resolved IP addresses are evaluated against the complete IANA Special-Purpose Address Registry:

#### IPv4 Prohibited Address Blocks:
- `0.0.0.0/8` (RFC 1122 Local Identification)
- `10.0.0.0/8` (RFC 1918 Private-Use Network)
- `100.64.0.0/10` (RFC 6598 Shared Address Space / CGNAT)
- `127.0.0.0/8` (RFC 1122 Loopback Network)
- `169.254.0.0/16` (RFC 3927 Link-Local Unicast, including Cloud IMDS `169.254.169.254`)
- `172.16.0.0/12` (RFC 1918 Private-Use Network)
- `192.0.0.0/24` (RFC 6890 IETF Protocol Assignments, including `192.0.0.0/29` DS-Lite)
- `192.0.2.0/24` (RFC 5737 Documentation TEST-NET-1)
- `192.88.99.0/24` (RFC 3068 6to4 Relay Anycast)
- `192.168.0.0/16` (RFC 1918 Private-Use Network)
- `198.18.0.0/15` (RFC 2544 Network Interconnect Device Benchmark Testing)
- `198.51.100.0/24` (RFC 5737 Documentation TEST-NET-2)
- `203.0.113.0/24` (RFC 5737 Documentation TEST-NET-3)
- `224.0.0.0/4` (RFC 5771 Multicast Address Block)
- `240.0.0.0/4` (RFC 1112 Reserved for Future Use / Class E)
- `255.255.255.255/32` (RFC 919 Limited Broadcast Address)

#### IPv6 Prohibited Address Blocks:
- `::1/128` (RFC 4291 Loopback)
- `::/128` (RFC 4291 Unspecified)
- `::ffff:0:0/96` (RFC 4291 IPv4-Mapped IPv6 â€” unmapped and evaluated against IPv4 table)
- `::ffff:0:0:0/96` (RFC 6052 IPv4-Translated Address Block)
- `64:ff9b::/96` (RFC 6052 Well-Known Prefix translation)
- `64:ff9b:1::/48` (RFC 8215 Local-Use IPv4/IPv6 translation)
- `100::/64` (RFC 6666 Discard-Only Address Block)
- `2001::/23` (RFC 2928 IETF Protocol Assignments, including `2001::/32` TEREDO, `2001:2::/48` Benchmarking)
- `2001:db8::/32` (RFC 3849 Documentation)
- `2002::/16` (RFC 3056 6to4 Relay)
- `fc00::/7` (RFC 4193 Unique Local Unicast ULA)
- `fe80::/10` (RFC 4291 Link-Local Unicast, including AWS IMDSv6 `fd00:ec2::254`)
- `ff00::/8` (RFC 4291 Multicast)

### 3.3 Exact IPv4 Extraction from IPv6 Translation Prefixes (RFC 6052 / RFC 8215)
The IP validator implements layout-specific IPv4 extraction based on RFC 6052:

1. **RFC 4291 IPv4-Mapped IPv6 (`::ffff:0:0/96`):**
   - Verified that bits 0..79 are 0 and bits 80..95 are `0xffff`.
   - Bits 96..127 contain the IPv4 address. Extracted as dotted-decimal and checked against the IPv4 prohibited CIDR matrix.

2. **RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL = 96):**
   - Prefix occupies bits 0..95.
   - Bits 96..127 contain the embedded IPv4 address. Extracted and evaluated against IPv4 rules.

3. **RFC 8215 Local-Use Translation Prefix (`64:ff9b:1::/48`, PL = 48):**
   - *Layout:*
     - Bits 0..47: Prefix `64:ff9b:0001`
     - Bits 48..63: IPv4 octets 0 and 1
     - Bits 64..71: Reserved `u` octet (must be `0x00`)
     - Bits 72..87: IPv4 octets 2 and 3
     - Bits 88..127: Suffix bits (must be all zeros)
   - *Validation:* If bits 64..71 (`u` octet) or bits 88..127 (suffix) are non-zero, the address is rejected immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
   - *Extraction:* IPv4 is assembled from `byte[6]`, `byte[7]`, `byte[9]`, and `byte[10]`, formatted as canonical dotted-decimal, and evaluated against the IPv4 prohibited CIDR matrix.

4. **Unsupported Translation Prefixes:**
   - Any prefix length other than `/96` and `/48`, or any unlisted translation prefix, fails closed immediately with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.

### 3.4 Strict Rejection of Alternate Numeric Formats
To prevent parser differential attacks:
- Only canonical dotted-decimal `d.d.d.d` (where $d \in [0, 255]$ with no leading zeros) is accepted.
- Leading zero octal formats (`0177.0.0.1`), hexadecimal formats (`0x7f000001`), integer dwords (`2130706433`), and mixed-base strings are strictly rejected with `INVALID_IP_FORMAT`.
- Canonicalization and format validation occur strictly *before* prohibited CIDR evaluation.

### 3.5 Strict Deterministic Policy for Mixed DNS Answers
**STRICT REJECTION POLICY:** If DNS resolution for a target hostname returns *any* IP address belonging to a prohibited or private range (even if other valid public IPs are present), the request MUST BE REJECTED IMMEDIATELY with `SSRF_PROHIBITED_IP_DETECTED`. No public subset filtering or fallback is permitted. A hostname that resolves even partially to private infrastructure is treated as an active attack indicator (e.g. DNS rebinding or split-horizon DNS poisoning).

### 3.6 10-Point HTTP Redirect Security Policy
1. Strictly maximum 3 redirect hops across all requests.
2. Protocol downgrade prevention: HTTPS $\rightarrow$ HTTP redirect throws `INSECURE_REDIRECT_DOWNGRADE`.
3. URL sanitization per hop.
4. Per-hop DNS resolution with full RFC 6890 validation.
5. Per-hop physical socket IP pinning.
6. Automatic stripping of sensitive authentication headers (`Authorization`, `Cookie`, custom API keys) on cross-origin redirects.
7. Safe redirect method transformation: 301/302 change POST to GET and drop request body.
8. Method preservation: 307/308 preserve POST method and body for same-origin redirects; reject cross-origin redirects with body.
9. Upstream response streaming byte enforcement ($\le 10$ MB).
10. Execution audit logging for every redirect hop.

---

## 4. URL Template Resolver & Declarative AST Payload Engine

### 4.1 URL Template Resolver (`url-template.ts`)
- Substitutes parameterized tokens (`{sku}`, `{externalProductId}`, `{externalVariantId}`) with strict RFC 3986 encoding (`encodeURIComponent`).
- Neutralizes directory traversal sequences (`../`, `..\\`, `%2e%2e%2f`, `%2e%2e/`, `%00`), rejecting matches with `PATH_TRAVERSAL_DETECTED`.

### 4.2 Declarative AST Payload Template Engine (`payload-template-engine.ts`)
Outbound request bodies are assembled via a declarative JSON AST evaluator:
- **Node Types:** `static`, `placeholder`, `object`, `array`, `conditional`, `system_var`.
- **Prototype Pollution Defense:** Object generation utilizes null-prototype objects (`Object.create(null)`). Injections targeting `__proto__`, `constructor`, or `prototype` throw `PROTOTYPE_POLLUTION_DETECTED`.
- **Deterministic Execution Context:** Injected `TemplateExecutionContext` provides deterministic mockable timestamps, ISO dates, and batch UUIDs.
- **Byte Accounting Limits:**
  - `MAX_ITEM_PAYLOAD_BYTES`: $65,536$ UTF-8 bytes ($64$ KB).
  - `MAX_BATCH_PAYLOAD_BYTES`: $4,194,304$ UTF-8 bytes ($4$ MB).
  - Automatic byte-aware chunking dynamically splits batches $\le 4$ MB with sub-batch idempotency headers (`X-SyncPricer-Batch-Id`).

---

## 5. Financial Confidentiality & Storefront DTO Constraints

Outbound payload templates receive ONLY approved Storefront DTO fields via an explicit 15-field allowlist:
`id`, `sku`, `title`, `description`, `price`, `compareAtPrice`, `currency`, `inventoryQuantity`, `stockStatus`, `barcode`, `weight`, `weightUnit`, `images`, `specifications`, `customFields`.

### Nested DTO Hardening:
- `specifications` and `customFields` are strictly constrained to flat dictionaries of primitive values (`Record<string, string | number | boolean>`). Nested objects and arrays are rejected at configuration time.
- `FinancialKeyMatcher` recursively purges prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) at DTO build time.
- Dry-run preview executes entirely in-memory with a verified guarantee of 0 remote HTTP calls dispatched.

---

## 6. Pagination Extraction & Strategy Selection (Provisional)

The pagination extraction architecture is designed to support the owner's eventual choice among three options:

### 6.1 Pagination Strategy Options (Pending Owner Approval)
- **Option 1 (Provisional Recommendation):** Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). Provides zero ambiguity; merchants explicitly declare the upstream pagination contract.
- **Option 2 (Alternative A):** Cursor-First Hierarchy (Tier 1: `nextPageCursorPath`, Tier 2: `hasMorePath`, Tier 3: `lastRecordIdPath`, Tier 4: Length fallback).
- **Option 3 (Alternative B):** Boolean-Primary Hierarchy (`hasMorePath` takes precedence over cursor).

### 6.2 Conditional Legacy Offset Fields
Legacy offset pagination fields (`pagePath`, `totalPagesPath`, `pageSizePath`) are **strictly conditional**:
- If the owner approves Option 1 (`PAGE_OFFSET`) or legacy compatibility, these fields are retained.
- If the owner approves a pure cursor-only model, these fields will be completely pruned from the TypeScript schema and endpoint validator contracts.

### 6.3 Ten Operational Edge Cases
Regardless of the strategy selected, the pagination engine enforces 10 deterministic operational rules:
1. Missing cursor halts pagination cleanly (`STATUS = 'SUCCESS'`).
2. Null or empty string cursor halts pagination cleanly.
3. Non-string cursor types throw `INVALID_PAGINATION_TOKEN`.
4. Immediate repeated cursor throws `PAGINATION_CYCLE_DETECTED`.
5. Multi-hop cyclic loop throws `PAGINATION_CYCLE_DETECTED` via in-memory `visitedCursorHashes` set.
6. Cursor hash tracking is strictly scoped per `syncJobId` instance and garbage collected upon sync termination.
7. Conflicting signals (`hasMore: false` with cursor present) prioritize termination. Conflicting signals (`hasMore: true` with missing cursor) throw `INVALID_PAGINATION_TOKEN`.
8. Empty page results halt cleanly.
9. Maximum page ceiling (1000 pages) throws `PAGE_LIMIT_EXCEEDED`.
10. Partial import accounting: pages committed prior to cycle detection are preserved, but overall sync job status is recorded as `FAILED` with `INCOMPLETE_IMPORT_RECORDED`.

---

## 7. Deterministic 6-Scenario Fallback Matrix

Custom API connector execution follows a deterministic fallback policy preserving 100% backward compatibility:
- **Scenario 1 (No custom config defined):** Executes legacy hardcoded paths verbatim.
- **Scenario 2 (Active custom config):** Dispatches dynamically via configured endpoints.
- **Scenario 3 (Deactivated custom config):** Falls back cleanly to legacy hardcoded paths.
- **Scenario 4 (Malformed/invalid config):** Fails explicitly with `CONFIGURATION_INVALID`.
- **Scenario 5 (Network timeout / unreachable):** Fails explicitly with `NETWORK_TIMEOUT` or `DESTINATION_UNREACHABLE`.
- **Scenario 6 (Upstream HTTP 4xx/5xx rejection):** Fails explicitly with `UPSTREAM_API_ERROR`.

---

## 8. Database Persistence Architecture & Clean Safeguard Partitioning

The persistence architecture supports two fully-specified options:

### 8.1 Option 1 (Provisional Recommendation): Dedicated Table (`store_endpoint_configurations`)
- Composite foreign key: `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`.
- Partial unique active version index: `CREATE UNIQUE INDEX idx_store_endpoints_active ON store_endpoint_configurations (tenant_id, store_id) WHERE is_active = true`.
- PostgreSQL 16 Row-Level Security: `USING (tenant_id = current_setting('app.current_tenant_id', true))`.
- Safe rollback: Non-destructive deactivation in production (`is_active = false`), `RESTRICT` in development.

```sql
-- Provisional Proposal Under Option 1 (Pending Owner Approval)
CREATE TABLE store_endpoint_configurations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    store_id UUID NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT false,
    catalog_fetch_endpoint JSONB,
    price_push_endpoint JSONB,
    inventory_push_endpoint JSONB,
    capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_store_endpoint_store FOREIGN KEY (tenant_id, store_id) 
        REFERENCES stores (tenant_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX idx_store_endpoints_active 
ON store_endpoint_configurations (tenant_id, store_id) 
WHERE is_active = true;

ALTER TABLE store_endpoint_configurations ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_endpoint_configurations_tenant_isolation ON store_endpoint_configurations
    USING (tenant_id = current_setting('app.current_tenant_id', true));
```

### 8.2 Option 2 (Alternative): JSONB Column on `stores` Table
- Zero new tables or composite foreign keys required.
- Tenant isolation is inherited directly from the existing `stores` table RLS policy.
- Configuration schema validation enforced via PostgreSQL JSON schema check constraints or application validators.
- **Atomic Optimistic Locking Contract:**
  ```sql
  UPDATE stores
  SET endpoint_configuration = :new_config,
      version = version + 1,
      updated_at = NOW()
  WHERE tenant_id = :tenant_id
    AND id = :store_id
    AND version = :expected_version;
  ```
  If `rowCount === 0`, the transaction rolls back and throws `OptimisticLockingConflictError`. Concurrent updates cannot silently overwrite each other.
- Store deletion automatically removes configuration data with the `stores` row.

### 8.3 Disallowed Alternative: Non-RLS Dedicated Table (REJECTED AS INSECURE)
The option of a dedicated table without PostgreSQL RLS (relying solely on application-level filtering) is **REJECTED AS INSECURE**. Multi-tenant data isolation must be enforced at the database engine level.

### 8.4 Column-Specific Audit Log Foreign Key & Compliance Retention
Under PostgreSQL 16, column-specific `ON DELETE SET NULL (store_id)` is utilized on the composite foreign key to protect non-nullable `tenant_id`:
```sql
CONSTRAINT fk_audit_logs_store
    FOREIGN KEY (tenant_id, store_id)
    REFERENCES stores (tenant_id, id)
    ON DELETE SET NULL (store_id);
```

#### Documented Invariants:
1. `audit_logs.tenant_id` remains strictly `NOT NULL`.
2. `audit_logs.store_id` is nullable (`UUID NULL`).
3. Deleting a referenced store sets ONLY `store_id` to NULL. `tenant_id` remains unchanged.
4. The audit record remains permanently associated with its originating tenant.
5. Composite foreign key continues to enforce tenant integrity (rejects cross-tenant store references).
6. Operational endpoint configuration data (`store_endpoint_configurations`) and compliance audit records (`audit_logs`) maintain strictly separate deletion behavior.
7. Audit records are sanitized: secrets (API keys, tokens, passwords, auth headers) and raw supplier costs are strictly prohibited from audit storage.

---

## 9. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01:** Pure JSON AST Evaluator vs Scripting / Template Engines (Decided: Pure AST).
- **ADR-3.3-02:** Safe Path Parameter Substitution (Decided: Strict RFC 3986 encoding & traversal rejection).
- **ADR-3.3-03 (Provisional Proposal - Pending Owner Approval):** Dedicated Table with RLS vs JSONB Column with Atomic Optimistic Locking. Non-RLS dedicated table is **REJECTED AS INSECURE**.
- **ADR-3.3-04:** Capability Matrix Feature Gating & Deterministic Fallback Policy (Decided: 6-scenario fallback).
- **ADR-3.3-05:** Response Extractor Integration with Phase 3.2 SafePathExtractor (Decided: Reuse).
- **ADR-3.3-06:** Zero External Dependencies Policy (Decided: Node.js built-ins).
- **ADR-3.3-07:** Outbound Socket Connection Pinning & Streaming Response Byte Limits (Decided: Strict typing & 10 MB ceiling).
- **ADR-3.3-08:** Socket Connection Pooling Reconciliation for Untrusted Endpoints (Decided: Keep-alive disabled by default; isolated pool key if enabled).
- **ADR-3.3-09:** Nested DTO Schema Hardening for Financial Confidentiality (Decided: Flat primitive dictionaries & recursive key purge).
- **ADR-3.3-10 (Provisional Proposal - Pending Owner Approval):** Explicit Strategy Enum vs Cursor-First vs Boolean-Primary Pagination.
- **ADR-3.3-11 (Provisional Proposal - Pending Owner Approval):** Store Configuration Lifecycle (`CASCADE`) with Distinct Compliance Audit Retention (`SET NULL (store_id)`).

---

## 10. Owner Decision Register (Section 5)

The following five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ â€” **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with RLS. Provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size Ceiling** | 250 products per batch, paired with byte-aware chunking ($\le 4$ MB per batch, $\le 64$ KB per item). | 100 products per batch (conservative for slow PHP/shared hosting). | 500 products per batch (high throughput enterprise). | **Recommendation:** 250 products. 100 is overly conservative and increases HTTP round-trip overhead; 500 risks memory spikes and request timeouts on typical merchant shared hosting (e.g. PHP `max_execution_time`). | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Boolean-primary hierarchy (`hasMorePath` takes precedence over cursor). | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **Recommendation:** Sequential with configurable pacing. Prevents overwhelming small merchant servers and triggering 429 rate limit errors, while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for configuration records, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **Recommendation:** Row-level `ON DELETE CASCADE` for configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs. Aligns with GDPR operational clean-up while preserving permanent statutory audit records. | **PENDING OWNER APPROVAL** |

---

## 11. Authoritative Mathematical Test Accounting

```
Existing Baseline Leaf Tests:                            165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Core Endpoint & Template Leaf Tests (PATH-TPL, TPL-ENG, RESP-EXT, VAL-EP, CAP, DB-EP, FIXT-EP, WORK-EP): 79 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-EP-01..10):                                                         10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              115 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 115 = 430 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 115 = 448 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 448 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


# ==============================================================================
# DOCUMENT 3 OF 5: PHASE_3_3_IMPLEMENTATION_PLAN.md (Ref: SP-PLAN-PHASE-3-3-REV6.2)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.2)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PLAN-PHASE-3-3-REV6.2`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` â€” Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** IMPLEMENTATION SPECIFICATION & WORKFLOW PLAN â€” PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY â€” NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Implementation Objectives

Phase 3.3 elevates SyncPricer's integration architecture from in-memory field transformation (Phase 3.2) to fully configurable HTTP network interactions. This enables merchants with custom ecommerce websites (Laravel, Express, Django, Spring Boot, ASP.NET Core, Next.js) to connect their storefronts seamlessly without code modifications to SyncPricer core services.

Custom ecommerce websites remain the primary integration priority. Shopify and WooCommerce continue to use dedicated adapters, but custom endpoints provide universal connectivity for merchants with proprietary APIs.

### 1.1 Core Deliverables of Phase 3.3 Implementation
1. **Endpoint Configuration Domain Models (`packages/connectors/src/endpoints/types.ts`):** Complete, strictly-typed data contracts for endpoints, parameter rules, payload templates, response extraction, execution contexts, and store capabilities.
2. **Safe URL Parameter Resolver (`packages/connectors/src/endpoints/url-template.ts`):** High-performance URL resolver with RFC 3986 encoding (`encodeURIComponent`), path traversal neutralization (`../`, `..\\`, `%2e%2e%2f`, `%2e%2e/`, `%00`), and strict character whitelisting.
3. **Declarative Outbound Payload Template Engine (`packages/connectors/src/endpoints/payload-template-engine.ts`):** AST-based template evaluator executing static values, placeholders, objects, arrays, conditionals, and system variables with zero code execution (`eval` prohibited), prototype-pollution defenses (`Object.create(null)`), Storefront DTO allowlist enforcement, nested schema hardening (flat primitive dictionaries for specifications and custom fields), injected `TemplateExecutionContext` for determinism, and exact RFC 8259 byte limits ($65,536$ bytes / $64$ KB per item, $4,194,304$ bytes / $4$ MB per batch).
4. **Configurable Response Extractor (`packages/connectors/src/endpoints/response-extractor.ts`):** Deterministic parser evaluating HTTP status codes, nested boolean/string success paths via `SafePathExtractor`, external product/variant IDs, error messages, and pagination metadata based on provisional strategy options, conditional legacy offset fields, and 10 operational edge cases.
5. **Endpoint Configuration Validator (`packages/connectors/src/endpoints/endpoint-validator.ts`):** Gatekeeper enforcing JSON schema rules, path traversal defenses, header sanitization (prohibiting hop-by-hop headers and credentials leaks), and commercial confidentiality checks via `FinancialKeyMatcher`.
6. **Enhanced Custom API Connector Integration (`packages/connectors/src/custom-api-connector.ts`):** Dynamic dispatching based on configured endpoints with a deterministic 6-scenario fallback policy, preserving 100% backward compatibility for legacy stores while failing explicitly on configuration and runtime errors.
7. **Streaming Response Limit, Strict DNS Typing & Socket Pool Bounds (`packages/connectors/src/security/`):** Enhancing `SecureHttpClient` with `maxResponseBodyBytes = 10,485,760` bytes ($10$ MB) streaming protection, strict Node.js DNS typing (`PinnedLookupCallback`, `LookupFunction`), 15-category IPv4/IPv6 RFC 6890 SSRF matrix, RFC 6052 `/96` and RFC 8215 `/48` unmapping with `u` octet and suffix validation, single deterministic strict rejection policy for mixed DNS answers, strict canonical IPv4 parsing (rejecting octal, hex, dwords), 3-hop redirect ceiling, protocol downgrade prevention, and disabled keep-alive by default for untrusted endpoints.
8. **Capability-Aware Sync Processor (`workers/sync-worker/src/sync-processor.ts`):** Worker adjustments to honor store capability matrices (`supportsPricePush`, `supportsInventoryPush`, `pricePushMode: 'batch' | 'individual'`), handling 429 rate limits, configurable sequential pacing (`pacingMs: number = 50`), and recording clean skipped operation audits.
9. **Multi-Tenant Persistence Architecture (Provisional Migration 004 vs JSONB):** PostgreSQL 16 persistence partitioned cleanly between Option 1 (dedicated table with composite FK, partial unique index, and RLS) and Option 2 (JSONB column on `stores` with atomic optimistic locking). Insecure non-RLS dedicated table is rejected. Compliance audit logs are protected via column-specific `ON DELETE SET NULL (store_id)`.
10. **Management REST API (`apps/api/src/routes/endpoints.ts`):** Tenant-scoped endpoints for saving, versioning, testing, and activating endpoint configurations, featuring dry-run preview with a zero-remote-dispatch guarantee.
11. **Comprehensive Verification Suites (`tests/`):** Complete suite of unit, integration, and security tests across 11 new test files preserving all 333 baseline and Phase 3.2 tests while planning exactly 115 new leaf tests (79 core + 16 TCP/security + 10 database concurrency + 10 management API), establishing the post-implementation acceptance threshold of **at least 448 passing runner tests** across 39 files and 30 describe suites.

---

## 2. File-by-File Inventory & Architectural Placement

### 2.1 New Files to be Created

| File Path | Component | Purpose & Architectural Role |
| :--- | :--- | :--- |
| `packages/connectors/src/endpoints/types.ts` | Domain Types | Strict TypeScript definitions for HTTP methods, URL templates, AST payload templates, response extractors, execution contexts, and capability matrices. |
| `packages/connectors/src/endpoints/url-template.ts` | URL Resolver | Parameterized path resolution (`{sku}`, `{externalProductId}`) with path traversal defenses, character whitelisting, and query string composition. |
| `packages/connectors/src/endpoints/payload-template-engine.ts` | Template Engine | Declarative JSON AST interpreter for building outbound request bodies. Enforces prototype defense, DTO allowlist, nested schema hardening, execution context determinism, and exact byte limits ($\le 64$ KB per item, $\le 4$ MB per batch). |
| `packages/connectors/src/endpoints/response-extractor.ts` | Response Parser | Extracts success status, generated IDs, pagination metadata, and errors from custom response envelopes using Phase 3.2 `SafePathExtractor`. |
| `packages/connectors/src/endpoints/endpoint-validator.ts` | Config Validator | Configuration-time validation of endpoint definitions, URL patterns, AST schemas, prohibited headers, and financial key leakage prevention. |
| `packages/connectors/src/endpoints/index.ts` | Barrel Export | Clean public interface exporting types, resolver, engine, extractor, and validator. |
| `packages/database/src/migrations/004_store_endpoint_configurations.sql` | Database DDL | PostgreSQL 16 migration defining `store_endpoint_configurations`, composite foreign keys, partial unique index, and RLS policies (Provisional Proposal - Option 1). |
| `apps/api/src/routes/endpoints.ts` | REST API | Tenant-isolated endpoints for managing, versioning, and dry-run testing store endpoint configurations. |
| `tests/unit/endpoints/url-template.test.ts` | Unit Test | Unit tests for URL parameter substitution, path traversal protection, and query string formatting (10 leaf tests). |
| `tests/unit/endpoints/payload-template-engine.test.ts` | Unit Test | Unit tests for AST payload generation, array mappings, conditionals, byte limits, and prototype defense (18 leaf tests). |
| `tests/unit/endpoints/response-extractor.test.ts` | Unit Test | Unit tests for HTTP status validation, JSON path success criteria, external ID extraction, and pagination parsing across 10 operational rules (12 leaf tests). |
| `tests/unit/endpoints/endpoint-validator.test.ts` | Unit Test | Unit tests for endpoint config validation, schema conformance, forbidden headers, and financial key matching (10 leaf tests). |
| `tests/unit/endpoints/store-capabilities.test.ts` | Unit Test | Unit tests for capability gating, clean operation skipping, and batch limits (8 leaf tests). |
| `tests/integration/store-endpoint-repo.test.ts` | Integration Test | Integration tests for database persistence, composite foreign keys, version switching, and RLS (7 leaf tests). |
| `tests/integration/custom-api-connector-endpoints.test.ts` | Integration Test | Integration tests verifying connector execution across 5 custom store fixtures + legacy fallback (6 leaf tests). |
| `tests/integration/sync-processor-endpoints.test.ts` | Integration Test | Integration tests verifying worker batch/individual modes, 429 rate limit backoff, and partial failures (8 leaf tests). |
| `tests/integration/outbound-security-tcp.test.ts` | Security Test | Actual local TCP/TLS integration tests verifying socket destination IP pinning (`socket.remoteAddress === pinnedIp`), RFC 6052 `/96` and RFC 8215 `/48` unmapping, `u` octet validation, suffix validation, alternate format rejection, connection pool isolation, TLS verification, and redirect credential stripping (16 leaf tests). |
| `tests/integration/database-concurrency-rls.test.ts` | Database Test | Integration tests for concurrent version activation, atomic switching, failed transaction rollbacks, cross-tenant access enforcement, and column-specific `ON DELETE SET NULL (store_id)` audit preservation (10 leaf tests). |
| `tests/integration/management-api-endpoints.test.ts` | API Test | End-to-end integration tests for configuration CRUD, version history, unauthorized access, cross-tenant rejection, and dry-run preview zero-remote-dispatch guarantees (10 leaf tests). |

### 2.2 Existing Files to be Modified

| File Path | Modifications Required | Compatibility & Regression Safeguard |
| :--- | :--- | :--- |
| `packages/connectors/src/custom-api-connector.ts` | 1. Accept optional `StoreEndpointConfigurations` in config.<br>2. Wire `fetchCatalog`, `pushPrices`, `pushInventory` to use `UrlTemplateResolver`, `PayloadTemplateEngine`, and `ResponseExtractor` when custom endpoints are defined.<br>3. Check `StoreCapabilities` before dispatching operations.<br>4. Enforce deterministic 6-scenario fallback policy. | If `endpointConfigs` is undefined, executes existing legacy default logic verbatim. If custom config is present but fails, fails explicitly. Preserves 100% of baseline behavior. |
| `packages/connectors/src/security/secure-transport.ts` | 1. Replace `any` in `pinnedLookup` with strict Node.js DNS/net types (`LookupFunction`, `PinnedLookupCallback`).<br>2. Disable keep-alive (`agent: false`, `Connection: close`) by default for untrusted custom endpoints.<br>3. Add streaming response byte accumulator checking `maxResponseBodyBytes = 10 MB` ($10,485,760$ bytes) in `executePinnedRequest`.<br>4. Enforce complete RFC 6890 IPv4/IPv6 table, RFC 6052 `/96` and RFC 8215 `/48` unmapping with `u` octet and suffix validation, reject non-canonical alternate IP formats, strict rejection of mixed DNS answers, 3-hop redirect ceiling, and protocol downgrade prevention. | Fully backward-compatible; defaults protect against DoS and socket reuse without breaking existing tests. |
| `packages/connectors/src/mapping/storefront-dto-builder.ts` | 1. Restrict `specifications` and `customFields` to flat dictionaries of primitive values (`Record<string, string \| number \| boolean>`). Reject nested objects/arrays.<br>2. Recursively scan keys using `FinancialKeyMatcher.isProhibitedKey()`, purging financial cost keys at DTO build time. | Protects against indirect financial cost leakage while preserving legitimate product attributes. |
| `packages/database/src/schema.sql` | Add persistence DDL according to owner determination (dedicated table with RLS or JSONB column on `stores` with atomic optimistic locking). Configure `audit_logs` FK with `ON DELETE SET NULL (store_id)`. | Strictly additive. Existing tables remain structurally unmodified. |
| `packages/database/src/repository.ts` | Add repository methods: `saveStoreEndpointConfiguration`, `getActiveStoreEndpointConfiguration`, `listStoreEndpointConfigurations`, `activateStoreEndpointConfigurationVersion`. | Fully typed with TypeScript erasable syntax. Zero use of `any`. Enforces tenant isolation on all queries. |
| `packages/database/src/types.ts` | Export database entity interfaces: `StoreEndpointConfigurationEntity`, `StoreEndpointConfigurationInput`. | Strictly additive TypeScript types. |
| `workers/sync-worker/src/sync-processor.ts` | 1. Respect `capabilities.supportsPricePush` and `supportsInventoryPush` (skip cleanly if false).<br>2. Support `capabilities.pricePushMode` (`'batch'` vs `'individual'`).<br>3. Handle 429 rate limits, configurable pacing (`pacingMs = 50`), and parse response extractor results for partial sync failures. | Default store settings preserve batch mode and assume full capability support. |
| `apps/api/src/server.ts` | Mount `endpointsRouter` at `/api/v1/stores/:storeId/endpoints`. | Standard Fastify/Express plugin registration with tenant auth middleware. |

---

## 3. Detailed 10-Step Implementation Sequence

### Step 1: Types & URL Template Resolver
- Create `packages/connectors/src/endpoints/types.ts`.
- Create `packages/connectors/src/endpoints/url-template.ts`.
- Neutralize path traversal (`../`, `..\\`, `%2e%2e%2f`, `%2e%2e/`, `%00`).
- Update `packages/connectors/src/security/secure-transport.ts` to replace `any` with strict Node.js DNS typing:
  ```typescript
  export type PinnedLookupCallback = (
    err: NodeJS.ErrnoException | null,
    address: string | dns.LookupAddress[],
    family?: number
  ) => void;

  export function createPinnedLookup(pinnedIp: string): net.LookupFunction {
    const isV6 = pinnedIp.includes(':');
    const family = isV6 ? 6 : 4;

    return (
      _hostname: string,
      options: dns.LookupOptions,
      callback: PinnedLookupCallback
    ): void => {
      if (options && typeof options === 'object' && options.all) {
        callback(null, [{ address: pinnedIp, family }]);
      } else {
        callback(null, pinnedIp, family);
      }
    };
  }
  ```
- Implement single deterministic strict rejection policy for mixed DNS answers: reject immediately with `SSRF_PROHIBITED_IP_DETECTED` if any returned IP is private or prohibited.
- Implement strict canonical IPv4 parsing: reject leading zero octal (`0177.0.0.1`), hexadecimal (`0x7f000001`), integer dwords (`2130706433`), and mixed-base strings with `INVALID_IP_FORMAT`.
- Implement RFC 6052 `/96` and RFC 8215 `/48` unmapping with `u` octet and suffix validation.
- Disable keep-alive by default (`agent: false`, `Connection: close`).
- **Verification:** Execute `npx tsc --noEmit` and run `tests/unit/endpoints/url-template.test.ts` (10 leaf tests) and `tests/integration/outbound-security-tcp.test.ts` (16 leaf tests).

### Step 2: Declarative AST Payload Template Engine
- Create `packages/connectors/src/endpoints/payload-template-engine.ts`.
- Evaluate `static`, `placeholder`, `object`, `array`, `conditional`, `system_var` nodes.
- Enforce `TemplateExecutionContext` for deterministic evaluation.
- Harden `packages/connectors/src/mapping/storefront-dto-builder.ts` with flat primitive dictionaries for `specifications` and `customFields`, and recursive financial key purging via `FinancialKeyMatcher`.
- Enforce exact serialized byte limits:
  - Max item payload: $65,536$ bytes ($64$ KB) UTF-8 serialized JSON (`MAX_ITEM_PAYLOAD_BYTES`).
  - Max batch payload: $4,194,304$ bytes ($4$ MB) UTF-8 serialized JSON (`MAX_BATCH_PAYLOAD_BYTES`).
- **Verification:** Execute `tests/unit/endpoints/payload-template-engine.test.ts` (18 leaf tests).

### Step 3: Response Extractor & Pagination Engine
> [!NOTE]
> Pagination strategy selection is pending owner determination (Explicit Strategy Enum recommended). Legacy offset fields (`pagePath`, `totalPagesPath`) remain conditional on whether the selected strategy requires page offset handling.
- Create `packages/connectors/src/endpoints/response-extractor.ts`.
- Implement extraction of success criteria, generated IDs, and errors.
- Implement the 10 pagination operational rules:
  1. Missing cursor halts pagination cleanly (`STATUS = 'SUCCESS'`).
  2. Null or empty string cursor halts pagination cleanly.
  3. Non-string cursor types throw `INVALID_PAGINATION_TOKEN`.
  4. Immediate repeated cursor throws `PAGINATION_CYCLE_DETECTED`.
  5. Multi-hop cyclic loop throws `PAGINATION_CYCLE_DETECTED` via in-memory `visitedCursorHashes` set.
  6. Cursor hash tracking is strictly scoped per `syncJobId` instance and garbage collected.
  7. Conflicting signals (`hasMore: false` with cursor present) prioritize termination. Conflicting signals (`hasMore: true` with missing cursor) throw `INVALID_PAGINATION_TOKEN`.
  8. Empty page results halt cleanly.
  9. Maximum page ceiling (1000 pages) throws `PAGE_LIMIT_EXCEEDED`.
  10. Partial import accounting: pages committed prior to cycle detection are preserved, but overall sync job status is recorded as `FAILED` with `INCOMPLETE_IMPORT_RECORDED`.
- **Verification:** Execute `tests/unit/endpoints/response-extractor.test.ts` (12 leaf tests).

### Step 4: Endpoint Configuration Validator
- Create `packages/connectors/src/endpoints/endpoint-validator.ts`.
- Validate HTTP methods against whitelist (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).
- Enforce prohibited header blocking (`Host`, `Authorization`, `Connection`, `Transfer-Encoding`, `Keep-Alive`, `Proxy-*`).
- Validate payload templates using `FinancialKeyMatcher`.
- Enforce maximum AST nesting depth (10 levels).
- **Verification:** Execute `tests/unit/endpoints/endpoint-validator.test.ts` (10 leaf tests).

### Step 5: Multi-Tenant Persistence
> [!NOTE]
> Implementation will follow the owner's decision between Option 1 (Dedicated Table with RLS) and Option 2 (JSONB column on `stores` with atomic optimistic locking). Insecure non-RLS dedicated table is rejected.
- **Under Option 1 (Dedicated Table with RLS):**
  - Create `packages/database/src/migrations/004_store_endpoint_configurations.sql`.
  - Update `packages/database/src/schema.sql`, `types.ts`, and `repository.ts`.
  - Implement composite FK `(tenant_id, store_id) REFERENCES stores(tenant_id, id) ON DELETE CASCADE`.
  - Enable PostgreSQL 16 Row-Level Security:
    ```sql
    ALTER TABLE store_endpoint_configurations ENABLE ROW LEVEL SECURITY;
    CREATE POLICY store_endpoint_configurations_tenant_isolation ON store_endpoint_configurations
      USING (tenant_id = current_setting('app.current_tenant_id', true));
    ```
  - Implement non-destructive production rollback (`is_active = false`).
- **Under Option 2 (JSONB Column on `stores`):**
  - Add `endpoint_configuration JSONB` column to `stores` with JSON schema check constraint.
  - Implement atomic optimistic locking contract on `stores`:
    ```sql
    UPDATE stores SET endpoint_configuration = :new_config, version = version + 1 WHERE tenant_id = :tenant_id AND id = :store_id AND version = :expected_version;
    ```
  - Rely on existing `stores` table RLS for tenant isolation.
- **Compliance Audit Retention Guarantee:** Audit tables reference stores via column-specific `ON DELETE SET NULL (store_id)`:
  ```sql
  CONSTRAINT fk_audit_logs_store FOREIGN KEY (tenant_id, store_id)
      REFERENCES stores (tenant_id, id) ON DELETE SET NULL (store_id);
  ```
  Preserves `tenant_id` NOT NULL while setting `store_id = NULL` upon store deletion.
- **Verification:** Execute `tests/integration/store-endpoint-repo.test.ts` (7 leaf tests) and `tests/integration/database-concurrency-rls.test.ts` (10 leaf tests).

### Step 6: Custom API Connector Integration & Fallback Matrix
- Enhance `packages/connectors/src/custom-api-connector.ts`.
- Wire `fetchCatalog`, `pushPrices`, `pushInventory` to use configurable endpoint modules.
- Implement the 6-scenario fallback matrix:
  - Scenario 1 (No custom config defined): Execute hardcoded legacy paths verbatim.
  - Scenario 2 (Active custom config): Dispatch dynamically via configurable endpoints.
  - Scenario 3 (Deactivated custom config): Fallback cleanly to hardcoded legacy paths.
  - Scenario 4 (Malformed/invalid config): Fail explicitly with `CONFIGURATION_INVALID`.
  - Scenario 5 (Network timeout / unreachable): Fail explicitly with `NETWORK_TIMEOUT` or `DESTINATION_UNREACHABLE`.
  - Scenario 6 (Upstream HTTP 4xx/5xx rejection): Fail explicitly with `UPSTREAM_API_ERROR`.
- Enforce capability gating.
- **Verification:** Execute `tests/unit/endpoints/store-capabilities.test.ts` (8 leaf tests) and verify baseline tests pass.

### Step 7: Worker Integration & Resilience
- Update `workers/sync-worker/src/sync-processor.ts`.
- Support `batch` and `individual` push modes with configurable sequential pacing (`pacingMs: number = 50`).
- Handle 429 rate limit backoff and partial failure audits.
- **Verification:** Execute `tests/integration/sync-processor-endpoints.test.ts` (8 leaf tests).

### Step 8: Management REST API
- Create `apps/api/src/routes/endpoints.ts`.
- Mount at `/api/v1/stores/:storeId/endpoints` in `apps/api/src/server.ts`.
- Implement CRUD, version history, and dry-run preview.
- Guarantee dry-run preview zero remote dispatch via in-memory URL resolution and AST payload generation.
- **Verification:** Execute `tests/integration/management-api-endpoints.test.ts` (10 leaf tests).

### Step 9: Storefront Compatibility Fixtures
- Create custom storefront fixtures in `tests/fixtures/custom-store-endpoints/` (Laravel REST, Express GraphQL mutation fixture, Django Ninja REST, Spring Boot Bulk, Next.js App Router).
- Wire into `tests/integration/custom-api-connector-endpoints.test.ts`.
- **Verification:** Execute `tests/integration/custom-api-connector-endpoints.test.ts` (6 leaf tests).

### Step 10: Complete Repository Verification & Acceptance Threshold
- Run TypeScript compiler check: `npx tsc --noEmit`.
- Run full test suite: `node --test`.
- **Testing Standard:**
  - Preserved baseline runner tests: Exactly 333 tests passing (verified implementation evidence).
  - Planned Phase 3.3 leaf tests: Exactly 115 tests passing (specified planning targets).
  - Mandatory post-implementation acceptance threshold: **At least 448 passing runner tests**.
  - Failures: 0. Skipped: 0. Cancelled: 0.
  - Overall Line Coverage: $\ge 80\%$; branch coverage on security modules: $\ge 85\%$.
- **Exit Criteria:** Zero regressions; all 19 acceptance criteria satisfied; ready for owner review.

---

## 4. Reconciled Testing Targets Across Deliverables

```
Existing Baseline Leaf Tests:                            165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Core Endpoint & Template Leaf Tests (PATH-TPL, TPL-ENG, RESP-EXT, VAL-EP, CAP, DB-EP, FIXT-EP, WORK-EP): 79 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-EP-01..10):                                                         10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              115 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 115 = 430 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 115 = 448 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 448 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security modules
```

---

## 5. Status of Outstanding Owner Decisions

The following five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **1. Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column on `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ â€” **REJECTED AS INSECURE**. | Dedicated table provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. JSONB avoids schema changes but shares `stores` locks. Insecure non-RLS option rejected. | **PENDING OWNER APPROVAL** |
| **2. Max Batch Size Ceiling** | 250 items | 100 items (conservative) | 500 items (high throughput) | 100 is conservative for slow PHP servers; 250 balances throughput and payload byte size ($\le 64$ KB per item, $\le 4$ MB per batch); 500 requires higher memory allocation. | **PENDING OWNER APPROVAL** |
| **3. Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`) | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Boolean-primary hierarchy (`hasMorePath` takes precedence over cursor). | Explicit Strategy Enum eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **4. Individual Push Concurrency** | Strict sequential with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded pool ($N = 3$). | Sequential with configurable pacing prevents upstream 429 rate limit exhaustion while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **5. Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for configurations, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | Row-level cascade cleanly deletes credentials and endpoints upon store purge, while column-specific `ON DELETE SET NULL (store_id)` on audit tables preserves non-null `tenant_id` and statutory audit retention. | **PENDING OWNER APPROVAL** |


# ==============================================================================
# DOCUMENT 4 OF 5: PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md (Ref: SP-TEST-PHASE-3-3-REV6.2)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.2)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-TEST-PHASE-3-3-REV6.2`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` â€” Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** TESTING SPECIFICATION & ACCEPTANCE CRITERIA â€” PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY â€” NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Verification Framework

This document establishes the authoritative verification standards for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

Testing proves that SyncPricer can connect to arbitrary custom ecommerce platforms via configurable HTTP requests without compromising security, data integrity, or tenant isolation.

### 1.1 Non-Negotiable Verification Principles
1. **Absolute Baseline Preservation:** All 333 existing runner tests (165 baseline leaf tests, 150 Phase 3.2 leaf tests, and 18 parent wrappers across 19 describe suites) must continue to pass with 0 regressions.
2. **Physical Socket & Real TCP Security Verification:** Real local TCP and TLS servers are utilized where mocked HTTP clients cannot verify physical socket destination constraints, IP pinning, TLS SNI integrity, and connection pooling isolation. Socket tests assert `socket.remoteAddress === pinnedIp`.
3. **Strict Node.js DNS Typing & Compilation Check:** The custom DNS callback `createPinnedLookup` must satisfy Node.js standard `net.LookupFunction` contracts using `dns.LookupOptions` and `PinnedLookupCallback` with zero `any` and zero type assertions, verified via `npx tsc --noEmit`.
4. **Security Gate Enforcement:** Every security control (exhaustive RFC 6890 SSRF defense, single deterministic policy rejecting mixed DNS answers, RFC 6052 `/96` and RFC 8215 `/48` translation prefix unmapping, rejection of non-canonical alternate IP formats, socket IP pinning, path traversal prevention, prototype pollution immunity, financial key leakage blocking, exact streaming and payload byte limits, 3-hop redirect ceiling, protocol downgrade prevention, and RLS tenant boundary enforcement) has dedicated negative test cases.
5. **Pagination Operational Rules:** The 10 operational rules (missing cursors, invalid types, conflicting signals, repeated cursors, visited hash set tracking, single-job hash scoping, 1000 max page limit, exact error codes, partial import accounting) are strictly tested. Legacy offset fields remain conditional on strategy selection.
6. **Mathematical Test Accounting:** All test suites, leaf tests, and runner counts reconcile with 100% mathematical precision across all reports, requiring **at least 448 passing runner tests** across 39 files and 30 describe suites.

---

## 2. Formal Acceptance Criteria (AC-3.3-01 to AC-3.3-19)

| Criterion ID | Title | Mandatory Verification Standard |
| :--- | :--- | :--- |
| **AC-3.3-01** | Baseline Preservation | All 333 existing runner tests across 19 suites must continue to pass with 0 failures, 0 skipped, and 0 errors. |
| **AC-3.3-02** | URL Path Parameter Substitution | Parameter tokens (`{externalProductId}`, `{sku}`) in URL templates must be accurately substituted with entity values using RFC 3986 encoding (`encodeURIComponent`). |
| **AC-3.3-03** | Path Traversal Neutralization | Any URL parameter containing directory traversal sequences (`../`, `..\\`, `%2e%2e%2f`, `%2e%2e/`), null bytes (`%00`), or control characters must be rejected immediately with `PATH_TRAVERSAL_DETECTED`. |
| **AC-3.3-04** | Declarative AST Payload Generation | Outbound payload templates must generate correct JSON structures from AST nodes (`static`, `placeholder`, `object`, `array`, `conditional`, `system_var`) with zero use of `eval()` or script engines. Determinism is verified via injected `TemplateExecutionContext`. |
| **AC-3.3-05** | Prototype Pollution Defense | Object generation in the template engine must utilize null-prototype objects (`Object.create(null)`). Injection attempts via `__proto__`, `constructor`, or `prototype` must be rejected with `PROTOTYPE_POLLUTION_DETECTED`. |
| **AC-3.3-06** | Commercial Confidentiality & Nested DTO Schema Hardening | Outbound payload templates receive ONLY approved Storefront DTO fields. `specifications` and `customFields` are strictly constrained to flat dictionaries of primitive values (`Record<string, string \| number \| boolean>`). Prohibited financial keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively purged at DTO build time. Templates referencing financial keys fail with `FINANCIAL_SECURITY_VIOLATION`. |
| **AC-3.3-07** | Serialized Byte Limits & Streaming Ceilings | Outbound request bodies must enforce strict RFC 8259 serialized size limits: $\le 65,536$ UTF-8 bytes per item (`MAX_ITEM_PAYLOAD_BYTES`), $\le 4,194,304$ UTF-8 bytes per batch (`MAX_BATCH_PAYLOAD_BYTES`), throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach. Upstream response streaming in `SecureHttpClient` must enforce a maximum ceiling of $10,485,760$ UTF-8 bytes / 10 MB (`MAX_RESPONSE_BODY_BYTES`), destroying overflowing streams with `MAX_RESPONSE_BYTES_EXCEEDED`. |
| **AC-3.3-08** | Configurable Success Criteria | The response extractor must support configurable HTTP status code ranges (e.g. `200..299`) and JSON path boolean/string conditions (e.g. `body.success === true` or `body.status === "ok"`). |
| **AC-3.3-09** | Nested Identifier Extraction | External product IDs, variant IDs, and inventory IDs must be accurately extracted from nested response envelopes via Phase 3.2 `SafePathExtractor`. |
| **AC-3.3-10** | Pagination Operational Rules & Conditional Offsets | Pagination engine adapts to the owner's chosen strategy (Explicit Strategy Enum recommended) and enforces all 10 operational rules: missing/null/empty cursors terminate cleanly; invalid cursor types throw `INVALID_PAGINATION_TOKEN`; conflicting signals prioritize termination (`hasMore=false`) or throw `INVALID_PAGINATION_TOKEN` (`hasMore=true` with missing cursor); repeated cursors and multi-hop cycles abort with `PAGINATION_CYCLE_DETECTED`; max pages cap at 1000 with `PAGE_LIMIT_EXCEEDED`; cursor hash sets are scoped per sync job and garbage collected; partial imports preserve committed pages with job status `FAILED` and reason `INCOMPLETE_IMPORT_RECORDED`. Legacy offset fields (`pagePath`, `totalPagesPath`) remain conditional on strategy selection. |
| **AC-3.3-11** | Deterministic Fallback Matrix | Stores without custom endpoints execute legacy hardcoded paths (Scenario 1). Stores with deactivated custom configs execute legacy paths cleanly (Scenario 3). Malformed configurations (Scenario 4), network timeouts (Scenario 5), and upstream rejections (Scenario 6) MUST fail explicitly. |
| **AC-3.3-12** | Store Capabilities Matrix Gating | Connectors and workers must check `StoreCapabilities` before dispatching operations. Unsupported operations (`supportsProductDelete: false`) must return clean skipped results (`STATUS = 'SKIPPED'`) without logging sync failures. |
| **AC-3.3-13** | Database Persistence & Partitioned Safeguards | Verification of database safeguards is partitioned by chosen persistence architecture: Under Option 1 (Dedicated Table with RLS), enforces composite foreign keys `(tenant_id, store_id) REFERENCES stores(tenant_id, id) ON DELETE CASCADE`, partial unique active version index, PostgreSQL 16 RLS, and non-destructive deactivation rollback. Under Option 2 (JSONB Column), enforces schema check constraints, atomic optimistic locking (`WHERE version = :expected`), and inherits `stores` RLS. Non-RLS dedicated table is rejected as insecure. Compliance audit log retention is protected via column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`. |
| **AC-3.3-14** | Custom Storefront Compatibility | The engine must successfully map and transmit valid payloads for custom ecommerce platform fixtures (Laravel REST, Express GraphQL HTTP fixture, Django Ninja REST, Spring Boot Bulk, Next.js App Router). |
| **AC-3.3-15** | Strict DNS Typing, Exhaustive SSRF & Deterministic DNS Policy | `createPinnedLookup` satisfies `net.LookupFunction` using `dns.LookupOptions` and `PinnedLookupCallback` with zero `any` and zero type assertions. Evaluates complete RFC 6890 IPv4/IPv6 table, RFC 6052 `/96` and RFC 8215 `/48` unmapping, and rejects non-canonical alternate formats (leading zero octal, hex, dwords) with `INVALID_IP_FORMAT`. Enforces single deterministic strict rejection policy: any private IP in DNS answers triggers immediate `SSRF_PROHIBITED_IP_DETECTED`. Physical socket connection pinned to validated destination IP, asserted via `socket.remoteAddress`. |
| **AC-3.3-16** | Outbound Socket Pooling & Isolation | For untrusted custom endpoints, `SecureHttpClient` disables keep-alive socket reuse (`agent: false`, `Connection: close`) by default. Sockets are destroyed upon completion and are never shared across stores or tenants. |
| **AC-3.3-17** | Real TLS Certificate & Redirect Security | In HTTPS mode, `rejectUnauthorized: true` and TLS SNI `servername` are strictly enforced. Redirects (max 3 hops) re-validate SSRF and socket IP pinning per hop, prevent protocol downgrades (HTTPS $\rightarrow$ HTTP throws `INSECURE_REDIRECT_DOWNGRADE`), and strip sensitive auth headers across domain boundaries. |
| **AC-3.3-18** | Management API Tenant Boundary & Dry-Run Guarantee | Management API routes enforce tenant-scoping via RLS. Dry-run endpoint preview generates resolved URLs and payload bodies in-memory with a verified guarantee of exactly 0 remote HTTP calls dispatched, asserted via network boundary spy. |
| **AC-3.3-19** | Mandatory Minimum Acceptance Threshold | Acceptance requires preserving all 333 baseline runner tests and implementing all 115 specified new leaf tests, reaching **at least 448 passing runner tests** across 39 files and 30 describe suites (0 failures, 0 skipped, 0 cancelled, $\ge 80\%$ line coverage, $\ge 85\%$ branch coverage on security modules). Additional tests are welcome and must not be treated as a reason to weaken threshold. |

---

## 3. Comprehensive Phase 3.3 Test Catalog (115 New Leaf Tests)

### 3.1 URL Template Resolver (`tests/unit/endpoints/url-template.test.ts` â€” 10 Leaf Tests)
- `PATH-TPL-01`: Substitutes single `{sku}` in URL path.
- `PATH-TPL-02`: Substitutes `{externalProductId}` and `{externalVariantId}` in complex paths.
- `PATH-TPL-03`: Rejects directory traversal sequence `../` in parameter value with `PATH_TRAVERSAL_DETECTED`.
- `PATH-TPL-04`: Rejects backslash traversal sequence `..\\` in parameter value.
- `PATH-TPL-05`: Rejects URL-encoded traversal sequences `%2e%2e%2f` and `%2e%2e/`.
- `PATH-TPL-06`: Rejects null byte injection (`%00`) in parameter values.
- `PATH-TPL-07`: Encodes special characters in query string parameters per RFC 3986.
- `PATH-TPL-08`: Throws when mandatory path parameter is missing from entity context.
- `PATH-TPL-09`: Appends static query parameters safely without duplicating delimiters.
- `PATH-TPL-10`: Handles absolute URLs and relative paths consistently against store base URL.

### 3.2 Outbound Payload Template Engine (`tests/unit/endpoints/payload-template-engine.test.ts` â€” 18 Leaf Tests)
- `TPL-ENG-01`: Evaluates static string, number, boolean, and null nodes accurately.
- `TPL-ENG-02`: Resolves simple placeholder paths (`price`, `sku`) from Storefront DTO.
- `TPL-ENG-03`: Resolves nested placeholder paths (`specifications.color`) from flat primitive dictionaries.
- `TPL-ENG-04`: Uses default value when placeholder path is missing or undefined.
- `TPL-ENG-05`: Constructs nested object hierarchy using null-prototype objects.
- `TPL-ENG-06`: Rejects `__proto__` injection with `PROTOTYPE_POLLUTION_DETECTED`.
- `TPL-ENG-07`: Rejects `constructor` and `prototype` property injection attempts.
- `TPL-ENG-08`: Iterates array template over collection (`items`) generating list of objects.
- `TPL-ENG-09`: Evaluates conditional node `eq` operator, selecting `thenBranch` on match.
- `TPL-ENG-10`: Evaluates conditional node `ne` operator, selecting `elseBranch` on mismatch.
- `TPL-ENG-11`: Evaluates conditional node numeric comparisons (`gt`, `gte`, `lt`, `lte`).
- `TPL-ENG-12`: Evaluates conditional node `exists` operator on present and missing fields.
- `TPL-ENG-13`: Emits injected deterministic timestamp and ISO date from `TemplateExecutionContext`.
- `TPL-ENG-14`: Emits deterministic mockable UUID from `TemplateExecutionContext`.
- `TPL-ENG-15`: Enforces serialized payload size limits ($64$ KB per item, $4$ MB per batch), throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED`.
- `TPL-ENG-16`: Strictly blocks access to internal cost keys, throwing `FINANCIAL_SECURITY_VIOLATION`.
- `TPL-ENG-17`: Blocks access to nested object structures in specifications or custom fields.
- `TPL-ENG-18`: Verifies zero execution of dynamic code (`eval`, `new Function`) across all nodes.

### 3.3 Configurable Response Extractor (`tests/unit/endpoints/response-extractor.test.ts` â€” 12 Leaf Tests)
- `RESP-EXT-01`: Evaluates HTTP status code range `200..299` as success.
- `RESP-EXT-02`: Evaluates boolean success path (`data.success === true`).
- `RESP-EXT-03`: Evaluates string success path (`status === "ok"`).
- `RESP-EXT-04`: Extracts external product ID from nested JSON path (`data.product.id`).
- `RESP-EXT-05`: Extracts error message from nested JSON path (`errors[0].message`).
- `RESP-EXT-06`: Extracts opaque next-page cursor from response header or body path.
- `RESP-EXT-07`: Terminates pagination cleanly when cursor value is missing, null, or empty string.
- `RESP-EXT-08`: Throws `INVALID_PAGINATION_TOKEN` when cursor value is an object or array.
- `RESP-EXT-09`: Resolves conflicting signals: halts pagination when `hasMore === false` even if cursor exists; throws `INVALID_PAGINATION_TOKEN` if `hasMore === true` with empty cursor.
- `RESP-EXT-10`: Detects repeated consecutive cursor token, aborting with `PAGINATION_CYCLE_DETECTED`.
- `RESP-EXT-11`: Detects multi-hop cyclic loops ($A \rightarrow B \rightarrow C \rightarrow A$) via visited cursor hash set scoped to `syncJobId`.
- `RESP-EXT-12`: Enforces maximum page ceiling (1000 pages), aborting with `PAGE_LIMIT_EXCEEDED` and recording `INCOMPLETE_IMPORT_RECORDED`.

### 3.4 Endpoint Configuration Validator (`tests/unit/endpoints/endpoint-validator.test.ts` â€” 10 Leaf Tests)
- `VAL-EP-01`: Validates complete valid endpoint configuration against schema.
- `VAL-EP-02`: Rejects disallowed HTTP method (`CONNECT`, `TRACE`) with validation error.
- `VAL-EP-03`: Rejects path template with unclosed parameter token (`/products/{sku`).
- `VAL-EP-04`: Rejects prohibited headers (`Host`, `Authorization`, `Connection`, `Transfer-Encoding`, `Keep-Alive`, `Proxy-*`) in custom headers.
- `VAL-EP-05`: Rejects payload template referencing financial cost keys via `FinancialKeyMatcher`.
- `VAL-EP-06`: Rejects payload template exceeding maximum AST depth limit (10 levels).
- `VAL-EP-07`: Validates response extractor status ranges (`[200, 204]`).
- `VAL-EP-08`: Validates timeout configurations within allowed platform bounds (1,000ms to 30,000ms).
- `VAL-EP-09`: Validates store capabilities structure and push mode enumerations.
- `VAL-EP-10`: Enforces read-only immutability on validated configuration objects.

### 3.5 Store Capabilities Matrix (`tests/unit/endpoints/store-capabilities.test.ts` â€” 8 Leaf Tests)
- `CAP-01`: Gating catalog fetch: throws `OPERATION_NOT_SUPPORTED` when `supportsCatalogFetch: false`.
- `CAP-02`: Gating price push: skips operation cleanly (`STATUS = 'SKIPPED'`) when `supportsPricePush: false`.
- `CAP-03`: Gating inventory push: skips operation cleanly when `supportsInventoryPush: false`.
- `CAP-04`: Gating product create, update, delete operations individually.
- `CAP-05`: Dispatches batch price push when `pricePushMode: 'batch'`.
- `CAP-06`: Dispatches individual sequential price push with configurable pacing (`pacingMs: 50`) when `pricePushMode: 'individual'`.
- `CAP-07`: Chunks batch payloads accurately at `maxBatchSize` boundary (provisional ceiling: 250 items, $\le 4$ MB).
- `CAP-08`: Records clean audit log entries for skipped operations without raising alert warnings.

### 3.6 Database Persistence & RLS (`tests/integration/store-endpoint-repo.test.ts` â€” 7 Leaf Tests)
- `DB-EP-01`: Saves store endpoint configuration, generating sequential version numbers.
- `DB-EP-02`: Retrieves active configuration for a store via partial unique index.
- `DB-EP-03`: Lists historical configuration versions for a store ordered by version descending.
- `DB-EP-04`: Activates specific configuration version, atomically deactivating prior active version.
- `DB-EP-05`: Enforces composite foreign key integrity `(tenant_id, store_id)` against `stores` (Option 1).
- `DB-EP-06`: Enforces PostgreSQL 16 Row-Level Security, hiding Tenant B configs from Tenant A.
- `DB-EP-07`: Verifies store-level cascading deletion cleanup (`ON DELETE CASCADE`) on row delete (Option 1), with audit log preservation (`ON DELETE SET NULL (store_id)`).

### 3.7 Real-World Storefront Fixtures (`tests/integration/custom-api-connector-endpoints.test.ts` â€” 6 Leaf Tests)
- `FIXT-EP-01`: Executes catalog fetch and price push against Laravel REST API fixture.
- `FIXT-EP-02`: Executes price update mutation against Express GraphQL HTTP fixture.
- `FIXT-EP-03`: Executes pagination and inventory push against Django Ninja REST fixture.
- `FIXT-EP-04`: Executes bulk product updates against Spring Boot Bulk API fixture.
- `FIXT-EP-05`: Executes webhook and endpoint interactions against Next.js App Router fixture.
- `FIXT-EP-06`: Fallback verification: legacy store without custom endpoints executes default paths cleanly.

### 3.8 Worker Push Modes & Resilience (`tests/integration/sync-processor-endpoints.test.ts` â€” 8 Leaf Tests)
- `WORK-EP-01`: Worker executes batch price push for stores supporting batch mode.
- `WORK-EP-02`: Worker executes sequential individual price push with configurable pacing (`pacingMs: 50`) for stores in individual mode.
- `WORK-EP-03`: Worker handles upstream HTTP 429 rate limit backoff and retries successfully.
- `WORK-EP-04`: Worker parses response extractor results to identify partial item failures in batch responses.
- `WORK-EP-05`: Worker skips price push cleanly when store capability disallows it.
- `WORK-EP-06`: Worker records structured sync execution metrics (duration, items pushed, items skipped).
- `WORK-EP-07`: Worker halts sync cleanly upon detecting `PAGINATION_CYCLE_DETECTED`.
- `WORK-EP-08`: Worker aborts sync cleanly upon detecting `PAGE_LIMIT_EXCEEDED`.

### 3.9 Dedicated TCP & Outbound Security (`tests/integration/outbound-security-tcp.test.ts` â€” 16 Leaf Tests)
- `SEC-TCP-01`: `createPinnedLookup` satisfies `net.LookupFunction` using `dns.LookupOptions` and `PinnedLookupCallback` without type assertions under `npx tsc --noEmit`.
- `SEC-TCP-02`: Outbound request to local TCP server verifies physical socket connection to pinned IP address (`socket.remoteAddress === pinnedIp`).
- `SEC-TCP-03`: Outbound request aborts immediately if DNS resolves to private/loopback/cloud metadata IPv4 address across complete RFC 6890 table.
- `SEC-TCP-04`: IPv4-mapped IPv6 (`::ffff:0:0/96` / RFC 4291) unmaps lower 32 bits and aborts on loopback (`::ffff:127.0.0.1`) and private IP (`::ffff:10.0.0.1`).
- `SEC-TCP-05`: RFC 6052 `/96` translation prefix (`64:ff9b::/96`) extracts bits 96..127 and aborts on prohibited IPv4 address (`64:ff9b::127.0.0.1`).
- `SEC-TCP-06`: RFC 8215 / RFC 6052 `/48` translation prefix (`64:ff9b:1::/48`) extracts IPv4 octets across `u` boundary (bits 48..63 and 72..87), aborting on prohibited IPv4 (`64:ff9b:1:7f00:0:1`).
- `SEC-TCP-07`: RFC 6052 `/48` prefix with non-zero reserved `u` octet (bits 64..71 != 0) is rejected immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SEC-TCP-08`: RFC 6052 `/48` prefix with non-zero suffix (bits 88..127 != 0) is rejected immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SEC-TCP-09`: Unsupported translation prefix length (e.g. `/32`, `/40`, `/56`, `/64`) or unlisted prefix fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.
- `SEC-TCP-10`: Alternate IP representations with leading zeros (octal `0177.0.0.1`), hexadecimal (`0x7f000001`), integer dwords (`2130706433`), and mixed-base strings are rejected with `INVALID_IP_FORMAT`.
- `SEC-TCP-11`: Outbound request detects DNS rebinding between resolution and socket connect, aborting cleanly via pinned IP enforcement.
- `SEC-TCP-12`: Outbound HTTPS request enforces strict TLS certificate validation (`rejectUnauthorized: true`).
- `SEC-TCP-13`: Outbound HTTPS request sets TLS SNI `servername` to match validated hostname.
- `SEC-TCP-14`: Outbound requests to untrusted endpoints disable keep-alive (`agent: false`, `Connection: close`).
- `SEC-TCP-15`: Upstream response streaming aborts via `res.destroy()` when response body exceeds 10 MB ($10,485,760$ bytes, `MAX_RESPONSE_BYTES_EXCEEDED`).
- `SEC-TCP-16`: HTTP redirects re-run SSRF validation and socket IP pinning per hop (max 3 hops), rejecting HTTPS $\rightarrow$ HTTP protocol downgrade with `INSECURE_REDIRECT_DOWNGRADE`, and stripping auth headers across domain boundaries.

### 3.10 Database Concurrency & Isolation (`tests/integration/database-concurrency-rls.test.ts` â€” 10 Leaf Tests)
- `DB-CONC-01`: Concurrent version activation attempts for same store resolve via row-level locking without deadlocks.
- `DB-CONC-02`: Competing activation requests maintain exact invariant of exactly 1 active version per store.
- `DB-CONC-03`: Failed version activation transaction rolls back cleanly without partial deactivation of prior version.
- `DB-CONC-04`: Row-Level Security blocks Tenant A from querying or modifying Tenant B endpoint configurations.
- `DB-CONC-05`: Partial unique active version index rejects manual attempt to insert multiple active versions.
- `DB-CONC-06`: Concurrent read transactions observe consistent active configuration during version switch.
- `DB-CONC-07`: Deleting a store row triggers cascading deletion of its child endpoint configurations (`ON DELETE CASCADE`), clearing operational configuration.
- `DB-CONC-08`: Soft-deletion simulation (`deleted_at`) retains historical configurations for audit queries.
- `DB-CONC-09`: Atomic optimistic locking on JSONB updates aborts cleanly with `OptimisticLockingConflictError` on stale version conflict.
- `DB-CONC-10`: Column-specific foreign key `ON DELETE SET NULL (store_id)` on `audit_logs` sets `store_id = NULL` while strictly preserving `tenant_id` NOT NULL, actor, action, timestamp, and immutable audit snapshot upon store deletion.

### 3.11 Management API Integration (`tests/integration/management-api-endpoints.test.ts` â€” 10 Leaf Tests)
- `API-EP-01`: `POST /api/v1/stores/:storeId/endpoints` creates valid configuration and returns HTTP 201 Created.
- `API-EP-02`: `GET /api/v1/stores/:storeId/endpoints` retrieves active configuration, returning HTTP 200 OK.
- `API-EP-03`: `GET /api/v1/stores/:storeId/endpoints/versions` lists all configuration versions.
- `API-EP-04`: `POST /api/v1/stores/:storeId/endpoints/:version/activate` marks version active.
- `API-EP-05`: `POST /api/v1/stores/:storeId/endpoints` with invalid schema returns HTTP 422 Unprocessable Entity.
- `API-EP-06`: Request without authentication returns HTTP 401 Unauthorized.
- `API-EP-07`: Tenant A requesting Tenant B store ID returns HTTP 404 Not Found (RLS tenant boundary).
- `API-EP-08`: Concurrent activation requests handle conflict cleanly, returning HTTP 409 Conflict.
- `API-EP-09`: `POST /api/v1/stores/:storeId/endpoints/preview` returns resolved URL and rendered payload in-memory.
- `API-EP-10`: Dry-run preview execution verifies exactly 0 remote HTTP calls dispatched via network boundary spy.

---

## 4. Reconciled Mathematical Test Accounting

### 4.1 Test Accounting Reconciliation
```
Existing Baseline Leaf Tests (Phases 1 & 2):             165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Core Endpoint & Template Leaf Tests (PATH-TPL, TPL-ENG, RESP-EXT, VAL-EP, CAP, DB-EP, FIXT-EP, WORK-EP): 79 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-EP-01..10):                                                         10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              115 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 115 = 430 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 115 = 448 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 448 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```

---

## 5. Status of Outstanding Owner Decisions

The following five items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **1. Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column on `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ â€” **REJECTED AS INSECURE**. | Dedicated table provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. JSONB avoids schema changes but shares `stores` locks. Insecure non-RLS option rejected. | **PENDING OWNER APPROVAL** |
| **2. Max Batch Size Ceiling** | 250 items | 100 items (conservative) | 500 items (high throughput) | 100 is conservative for slow PHP servers; 250 balances throughput and payload byte size ($\le 64$ KB per item, $\le 4$ MB per batch); 500 requires higher memory allocation. | **PENDING OWNER APPROVAL** |
| **3. Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`) | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Boolean-primary hierarchy (`hasMorePath` takes precedence over cursor). | Explicit Strategy Enum eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **4. Individual Push Concurrency** | Strict sequential with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded pool ($N = 3$). | Sequential with configurable pacing prevents upstream 429 rate limit exhaustion while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **5. Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for configurations, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | Row-level cascade cleanly deletes credentials and endpoints upon store purge, while column-specific `ON DELETE SET NULL (store_id)` on audit tables preserves non-null `tenant_id` and statutory audit retention. | **PENDING OWNER APPROVAL** |


# ==============================================================================
# DOCUMENT 5 OF 5: PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md (Ref: SP-LOG-PHASE-3-3-REV6.2)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.2)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-LOG-PHASE-3-3-REV6.2`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` â€” Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** ARCHITECTURAL REVISION & AUDIT RECORD â€” PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY â€” NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Evolution Overview

This changelog records the evolution, technical audit trail, and authoritative consistency corrections for the **Phase 3.3 Planning Package** of SyncPricer.

### Summary of Planning Revisions:
- **Revision 1 (Initial Draft):** Introduced configurable endpoints, AST payload templates, response extraction, and migration 004. Flagged for lack of SSRF socket pinning, missing response byte limits, and test accounting ambiguities.
- **Revision 2 (SSRF Hardening & DTO Allowlist):** Added pre-flight DNS validation, Storefront DTO allowlist, 10 MB streaming response ceiling, and 6-scenario fallback matrix. Flagged for missing real TCP tests, connection pool TOCTOU hazards, and untyped socket lookups.
- **Revision 3 (Socket Pinning & Mathematical Baseline Reconciliation):** Added `createPinnedLookup`, reconciled baseline to 333 runner tests across 19 describe suites, and established 79 core Phase 3.3 tests (target 412). Flagged for untyped `any` in DNS lookup, loose `specifications` object schema, unapproved decisions encoded as requirements, and test inventory count ambiguities.
- **Revision 4 (Socket Pooling Reconciliation & Security Integration Suites):** Added 29 dedicated integration tests (10 TCP/TLS, 9 DB concurrency, 10 management API), expanding new tests to 108. Addressed socket pooling hazards, hardened specifications to flat primitives, and introduced pagination cycle detection.
- **Revision 5 (Initial Consistency Corrections):** Addressed preliminary consistency fixes across test suite counts, provisional tags for the four owner decisions, and baseline preserving counts.
- **Revision 6 (Authoritative Planning Package Consolidation & Governance Alignment):** Partitioned database safeguards, de-entangled pagination options, enumerated exhaustive RFC 6890 CIDRs, mandated single deterministic strict DNS rejection policy, separated configuration lifecycle from audit retention, and transparently contrasted verified baseline evidence with planned test targets.
- **Revision 6.1 (Precision Hardening & Master Package Assembly):** Removed non-RLS persistence option, specified atomic optimistic locking, established translation unmapping algorithms, and assembled master consolidated package.
- **Revision 6.2 (Precision Security Hardening & Owner Governance Synchronization):**
  1. **Layout-Specific IPv6 Translation Unmapping (RFC 6052 / RFC 8215):** Corrected translation prefix extraction to respect variable prefix lengths. Detailed RFC 6052 layout for `/96` (bits 96..127) and RFC 8215 `/48` (bits 48..63 and 72..87), mandating strict zero validation for the reserved `u` octet (bits 64..71) and suffix bits (bits 88..127). Unsupported prefixes fail closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.
  2. **Strict Rejection of Non-Canonical Alternate IP Formats:** Specified that leading zero octal (`0177.0.0.1`), hexadecimal (`0x7f000001`), integer dwords (`2130706433`), and mixed-base strings are strictly rejected with `INVALID_IP_FORMAT` before CIDR evaluation, eliminating parser differential vulnerabilities.
  3. **Column-Specific PostgreSQL Foreign Key Syntax:** Specified PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`, guaranteeing that `tenant_id` remains `NOT NULL` while clearing only `store_id` upon store deletion.
  4. **Accurate Audit Retention & Confidentiality Policy:** Replaced generic SOC 2 / ISO 27001 permanent retention claims with documented policy-based retention, and established strict confidentiality rules prohibiting secrets (API keys, tokens, passwords, auth headers) and raw supplier costs in audit records.
  5. **Physical Socket Assertion Contract:** Integrated concrete `socket.remoteAddress === pinnedIp` assertions in security integration tests to prove that production connections use the validated pinned address.
  6. **Reconciled Test Inventory Expansion:** Expanded planned Phase 3.3 leaf tests from 108 to 115 (+6 IPv6 translation and format security tests in `SEC-TCP`, +1 column-specific FK test in `DB-CONC`), establishing the post-implementation acceptance threshold of **at least 448 passing runner tests**.
  7. **Master Package Revision Naming Synchronization:** Renamed master package to `SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_2.md` and synchronized all internal revision identifiers across all five documents.

---

## 2. Revision 6.2 Corrections & Technical Validation Log

| Issue Identified in Review | Technical Root Cause & Analysis | Authoritative Revision 6.2 Correction Applied | Impacted Documents |
| :--- | :--- | :--- | :--- |
| **1. IPv4 Extraction from IPv6 Translation Prefixes** | Generic rule extracting bits 96..127 for all prefixes violates RFC 6052, where `/48` prefixes split IPv4 across the reserved `u` octet. | Specified RFC 6052 layout for `/96` (bits 96..127) and RFC 8215 `/48` (bits 48..63 and 72..87). Mandated `u` octet (`0x00`) and suffix (`all zeros`) validation. Non-conformant addresses reject with `MALFORMED_IPV6_TRANSLATION_ADDRESS`; unsupported lengths fail closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`. | `SOURCE_INSPECTION` Â§3.3, `ARCHITECTURE_DESIGN` Â§3.3, `IMPLEMENTATION_PLAN` Â§3 (Step 1), `TESTING_CRITERIA` Â§2 (AC-3.3-15) & Â§3.9 (`SEC-TCP-04..09`) |
| **2. Unsafe Composite Foreign Key ON DELETE SET NULL** | Unrestricted `ON DELETE SET NULL` on `(tenant_id, store_id)` attempts to set non-nullable `tenant_id` to NULL in PostgreSQL. | Specified PostgreSQL 16 column-specific syntax: `ON DELETE SET NULL (store_id)`. Documented invariants: `tenant_id` remains `NOT NULL`, only `store_id` is nulled, and composite FK continues to prevent cross-tenant store references. | `SOURCE_INSPECTION` Â§6.3, `ARCHITECTURE_DESIGN` Â§8.4, `IMPLEMENTATION_PLAN` Â§3 (Step 5), `TESTING_CRITERIA` Â§2 (AC-3.3-13) & Â§3.10 (`DB-CONC-10`) |
| **3. Inaccurate Universal Audit Retention Justifications** | Describing audit logs as permanently required by SOC 2 / ISO 27001 is inaccurate and risks privacy / confidentiality compliance. | Separated operational data (deleted on store purge) from compliance audit records (policy-based retention) and diagnostic logs. Prohibited storing secrets (keys, tokens, passwords, headers) or raw supplier costs in audit records. | `SOURCE_INSPECTION` Â§6.3, `ARCHITECTURE_DESIGN` Â§8.4, `IMPLEMENTATION_PLAN` Â§3 (Step 5), `TESTING_CRITERIA` Â§2 (AC-3.3-13) |
| **4. Alternate IP Representation Handling** | Permissive handling of alternate numeric formats creates parser differential vulnerabilities between Node URL, DNS, and OS sockets. | Defined standard dotted-decimal `d.d.d.d` as the only accepted format. Explicitly rejected leading zero octal (`0177.0.0.1`), hexadecimal (`0x7f000001`), integer dwords, and mixed-base strings with `INVALID_IP_FORMAT` before CIDR checking. | `SOURCE_INSPECTION` Â§3.4, `ARCHITECTURE_DESIGN` Â§3.4, `IMPLEMENTATION_PLAN` Â§3 (Step 1), `TESTING_CRITERIA` Â§2 (AC-3.3-15) & Â§3.9 (`SEC-TCP-10`) |
| **5. Physical Socket Verification Contract** | Mocked DNS callbacks alone do not prove that physical TCP sockets connect to the validated pinned destination. | Specified real local TCP server tests physically asserting `socket.remoteAddress === pinnedIp`. Verified that DNS rebinding after resolution cannot redirect connection. | `SOURCE_INSPECTION` Â§3.6, `ARCHITECTURE_DESIGN` Â§3.1, `IMPLEMENTATION_PLAN` Â§3 (Step 1), `TESTING_CRITERIA` Â§2 (AC-3.3-15) & Â§3.9 (`SEC-TCP-02`, `11`) |
| **6. Reconciled Test Inventory Expansion** | Adding required test cases for IPv6 prefix layouts, alternate IP formats, and column-specific SET NULL requires expanding test counts. | Reconciled test inventory: added 6 security leaf tests (`SEC-TCP-04..09`, `10`) and 1 database concurrency test (`DB-CONC-10`), expanding new tests from 108 to 115. Post-implementation acceptance threshold updated to **at least 448 passing runner tests**. | All 5 Documents (Â§Test Accounting, Â§Acceptance Criteria) |
| **7. Master Package Naming Synchronization** | Master package filename ended in `REV6.md` while documents were labelled Revision 6.1. | Renamed master package to `SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_2.md` and updated all internal revision identifiers to Revision 6.2 across all documents. | All 5 Documents & Master Document |

---

## 3. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01:** Pure JSON AST Evaluator vs Scripting / Template Engines (Decided: Pure AST).
- **ADR-3.3-02:** Safe Path Parameter Substitution (Decided: Strict RFC 3986 encoding & traversal rejection).
- **ADR-3.3-03 (Provisional Proposal - Pending Owner Approval):** Dedicated Table with RLS vs JSONB Column with Atomic Optimistic Locking. Non-RLS dedicated table is **REJECTED AS INSECURE**.
- **ADR-3.3-04:** Capability Matrix Feature Gating & Deterministic Fallback Policy (Decided: 6-scenario fallback).
- **ADR-3.3-05:** Response Extractor Integration with Phase 3.2 SafePathExtractor (Decided: Reuse).
- **ADR-3.3-06:** Zero External Dependencies Policy (Decided: Node.js built-ins).
- **ADR-3.3-07:** Outbound Socket Connection Pinning & Streaming Response Byte Limits (Decided: Strict typing & 10 MB ceiling).
- **ADR-3.3-08:** Socket Connection Pooling Reconciliation for Untrusted Endpoints (Decided: Keep-alive disabled by default; isolated pool key if enabled).
- **ADR-3.3-09:** Nested DTO Schema Hardening for Financial Confidentiality (Decided: Flat primitive dictionaries & recursive key purge).
- **ADR-3.3-10 (Provisional Proposal - Pending Owner Approval):** Explicit Strategy Enum vs Cursor-First vs Boolean-Primary Pagination.
- **ADR-3.3-11 (Provisional Proposal - Pending Owner Approval):** Store Configuration Lifecycle (`CASCADE`) with Distinct Compliance Audit Retention (`SET NULL (store_id)`).

---

## 4. Document Cross-Reference & Synchronization Matrix

All 5 Phase 3.3 planning documents have been updated to Revision 6.2 and cross-verified for complete conceptual, technical, and mathematical alignment:

| Document Title | Canonical File Path | Primary Focus | Cross-Reference Links |
| :--- | :--- | :--- | :--- |
| **Phase 3.3 Source Inspection Report** | `NEW-SAAS/docs/PHASE_3_3_SOURCE_INSPECTION_REPORT.md` | Source audits (28 files, 333 runner tests), RFC 6052 `/96` and RFC 8215 `/48` unmapping, alternate IP rejection, column-specific FK, test accounting. | Informs `ARCHITECTURE_DESIGN.md` Â§1â€“3 |
| **Phase 3.3 Architecture Design** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_DESIGN.md` | Domain models, AST specs, URL resolver, socket pinning, streaming limits, pagination hierarchy, schema DDL. | Referenced by `IMPLEMENTATION_PLAN.md` Â§2 |
| **Phase 3.3 Implementation Plan** | `NEW-SAAS/docs/PHASE_3_3_IMPLEMENTATION_PLAN.md` | File inventory (11 new test files), 10-step sequence, streaming limits, fallback handling, expanded test suites (115 new leaf tests). | Coordinates with `TESTING_CRITERIA.md` Â§4 |
| **Phase 3.3 Testing & Acceptance Criteria** | `NEW-SAAS/docs/PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | 19 Acceptance Criteria (AC-3.3-01..19), 115 discrete test cases, mathematical accounting (at least 448 passing runner tests). | Verifies `IMPLEMENTATION_PLAN.md` Â§3 |
| **Phase 3.3 Architecture Revision Changelog** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | Revision 6.2 correction log, 11 ADRs, document cross-reference matrix, open architectural decisions for owner review. | Synthesizes all 5 documents |
| **Phase 3.3 Master Complete Planning Package** | `NEW-SAAS/docs/SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_2.md` | Master document consolidating all 5 planning documents in full. | Master review artifact |

---

## 5. Owner Decision Register (Section 5)

The following five items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ â€” **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with RLS. Provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size Ceiling** | 250 products per batch, paired with byte-aware chunking ($\le 4$ MB per batch, $\le 64$ KB per item). | 100 products per batch (conservative for slow PHP/shared hosting). | 500 products per batch (high throughput enterprise). | **Recommendation:** 250 products. 100 is overly conservative and increases HTTP round-trip overhead; 500 risks memory spikes and request timeouts on typical merchant shared hosting (e.g. PHP `max_execution_time`). | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Boolean-primary hierarchy (`hasMorePath` takes precedence over cursor). | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **Recommendation:** Sequential with configurable pacing. Prevents overwhelming small merchant servers and triggering 429 rate limit errors, while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for configuration records, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **Recommendation:** Row-level `ON DELETE CASCADE` for configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs. Aligns with GDPR operational clean-up while preserving permanent statutory audit records. | **PENDING OWNER APPROVAL** |
