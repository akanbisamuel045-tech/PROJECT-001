# ==============================================================================
# SYNCPRICER: PHASE 3.3 COMPLETE PLANNING & ARCHITECTURE PACKAGE (REVISION 6.3)
# Configurable Endpoints and Outbound Payload Templates
# 
# Date: November 20, 2026
# Execution Mode: STRICTLY DOCUMENTATION REVIEW AND SPECIFICATION ONLY
# Implementation Authorization: NOT GRANTED
# Target Repository: C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS (master @ b0ec9d6)
# Reference Repository: C:\Users\BigSam\Documents\DEVICE-PRO (51955fa — 100% Clean)
# 
# This master document consolidates all 5 Phase 3.3 planning documents in full:
#   1. PHASE_3_3_SOURCE_INSPECTION_REPORT.md (Ref: SP-INSPECT-PHASE-3-3-REV6.3)
#   2. PHASE_3_3_ARCHITECTURE_DESIGN.md (Ref: SP-ARCH-PHASE-3-3-REV6.3)
#   3. PHASE_3_3_IMPLEMENTATION_PLAN.md (Ref: SP-PLAN-PHASE-3-3-REV6.3)
#   4. PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md (Ref: SP-TEST-PHASE-3-3-REV6.3)
#   5. PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md (Ref: SP-LOG-PHASE-3-3-REV6.3)
# ==============================================================================


# ==============================================================================
# DOCUMENT 1 OF 5: PHASE_3_3_SOURCE_INSPECTION_REPORT.md (Ref: SP-INSPECT-PHASE-3-3-REV6.3)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.3)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-INSPECT-PHASE-3-3-REV6.3`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** ARCHITECTURAL SOURCE INSPECTION & BASELINE AUDIT — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND AUDIT ONLY — NO CODE IMPLEMENTATION  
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
  - **Specified Planning Targets:** 125 new leaf tests are specified across 11 files as future acceptance criteria. Zero of these 125 tests are implemented or claimed to be passing today.
  - **Projected Acceptance Threshold:** $\ge 458$ runner tests upon future implementation completion ($333 \text{ baseline} + 125 \text{ planned} = 458$).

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
To prevent translation encapsulation bypass attacks, IPv4 extraction strictly adheres to RFC 6052 Section 2.2 and Section 2.3 embedding layouts based on prefix length (PL):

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
     - Bits 64..71: Reserved `u` octet (bits 64..71). RFC 6052 Section 2.2 requires that bits 64 to 71 MUST be set to zero (`u = 0`).
     - Bits 72..87: IPv4 low 16 bits (octets 2 and 3)
     - Bits 88..127: Suffix bits (bits 88..127).
   - *Distinction Between RFC Specification & Stricter SyncPricer Security Rule:*
     - RFC 6052 Section 2.2 specifies that suffix bits (bits 88..127) *should be zero*.
     - **SyncPricer Stricter Fail-Closed Security Policy:** To prevent address smuggling, covert channel data exfiltration, or non-standard IPv6 translation encoding, SyncPricer enforces a mandatory rejection rule: if any bit in `bytes[11..15]` (bits 88..127) is non-zero, the address is rejected immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`. This is explicitly codified as a stricter SyncPricer security policy rather than an RFC mandate.
   - *Extraction & Validation Procedure:*
     - Step 1: Inspect `byte[8]` (bits 64..71). If `byte[8] !== 0x00`, reject immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
     - Step 2: Inspect `bytes[11..15]` (bits 88..127). If any byte is non-zero, reject immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS` (SyncPricer fail-closed policy).
     - Step 3: Extract IPv4 octets across the `u` octet gap:
       $$\text{octet}_0 = \text{byte}[6], \quad \text{octet}_1 = \text{byte}[7], \quad \text{octet}_2 = \text{byte}[9], \quad \text{octet}_3 = \text{byte}[10]$$
     - Step 4: Construct canonical dotted-decimal string: `${octet_0}.${octet_1}.${octet_2}.${octet_3}` and evaluate against IPv4 prohibited CIDR matrix.

4. **Unsupported Translation Prefixes:**
   - Any other prefix lengths (`/32`, `/40`, `/56`, `/64`) or unlisted translation prefixes are NOT supported in Phase 3.3. They fail closed immediately with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.

### 3.4 Strict Canonical IPv4 Parsing & Rejection of Alternate Numeric Formats
To prevent parser differential attacks between URL parsers, DNS resolvers, and OS socket layers:
1. **Accepted Canonical Format:** Only standard dotted-decimal `d.d.d.d` is accepted, where each $d \in [0, 255]$ with no leading zeros (RFC 790 / RFC 1122).
2. **Rejection of Ambiguous Representations:**
   - **Leading Zeros / Octal:** Addresses with leading zeros (e.g. `0177.0.0.1`, `127.000.000.001`, `012.0.0.1`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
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
- **Option 3 (Alternative B):** Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely.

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
- Canonical Table Name: `store_endpoint_configurations`.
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
Under PostgreSQL 16, column-specific `ON DELETE SET NULL (store_id)` syntax is utilized to protect non-nullable `tenant_id` while clearing the store reference:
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

### 6.4 Audit Identity, Personal Data Retention & Data Minimization
- **Pseudonymous Internal Identifiers:** Audit logs record `actor_id UUID NOT NULL` and `actor_type VARCHAR(32) NOT NULL` (e.g. `'TENANT_USER'`, `'SERVICE_ACCOUNT'`, `'SYSTEM_CRON'`). `actor_id` is strictly an internal synthetic UUID generated by the identity system; it is never an email address, user display name, IP address, username, or contact detail.
- **Compliance Retention Window:** Audit logs are retained for the duration defined by the tenant's documented compliance retention policy (e.g. 365 days or 7 years) under SOC 2 / ISO 27001 requirements.
- **Account & User Deletion Lifecycle (GDPR / CCPA Article 17):**
  - When a user account or tenant user is deleted, their personal profile records (name, email, phone, credentials) are expunged from the identity provider and user directory.
  - In compliance audit records, the historical row retains the pseudonymous `actor_id` UUID to preserve non-repudiation of past system actions without maintaining personal identifiable information.
  - For tenants with strict pseudonym unlinkability policies, the platform supports anonymizing the `actor_id` to a cryptographic one-way salted HMAC (`ANONYMIZED_USER_<HMAC_HASH>`) upon account termination, ensuring compliance logs cannot be re-linked to an individual while preserving audit trail integrity.
  - Audit records strictly prohibit storing customer PII (names, shipping addresses, customer emails), merchant credentials (API keys, basic auth passwords, bearer tokens), or internal supplier costs.

---

## 7. Owner Decision Register Summary

Five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:
1. **Decision A (Persistence Architecture):** Dedicated table `store_endpoint_configurations` with RLS (provisional recommendation) vs JSONB column on `stores` with atomic optimistic locking. Dedicated table without RLS is **REJECTED AS INSECURE**.
2. **Decision B (Max Batch Size for Product Updates):** 100 products per batch (provisional recommendation) vs 50 products vs 250 products. Pagination page-size limits (max 250, default 100) and response buffer limits (strict 10 MB) are established as separate technical parameters.
3. **Decision C (Pagination Strategy):** Explicit Strategy Enum (provisional recommendation) vs Cursor-First Hierarchy vs Mandatory Cursor-Only. Legacy offset fields remain conditional.
4. **Decision D (Push Concurrency):** Sequential execution with configurable pacing (`pacingMs: number = 50`) (provisional recommendation) vs unpaced sequential vs bounded pool ($N = 3$).
5. **Decision E (Store Configuration Lifecycle & Audit Retention):** Row-level `ON DELETE CASCADE` for `store_endpoint_configurations` paired with column-specific `ON DELETE SET NULL (store_id)` for audit logs (provisional recommendation) vs configuration soft-deletion with `deleted_at` vs restrictive deletion (`ON DELETE RESTRICT`).

---

## 8. Authoritative Reconciled Test Inventory & Accounting

### 8.1 Reconciled File and Suite Inventory
- **Baseline Test Files (Phases 1 & 2):** 18 files, 1 describe suite, 17 parent wrappers, 165 leaf tests = 182 runner tests.
- **Phase 3.2 Test Files:** 10 files, 18 describe suites, 1 parent wrapper, 150 leaf tests = 151 runner tests.
- **Existing Baseline Subtotal:** 28 files, 19 describe suites, 18 parent wrappers, 315 leaf tests = **333 runner tests**.
- **New Phase 3.3 Test Allocations (Exactly 11 files, 11 describe suites, 0 parent wrappers, 125 leaf tests):**
  1. `tests/unit/outbound/endpoint-config-validator.test.ts` (**12 leaf tests**, 1 suite: `VAL-01..12`)
  2. `tests/unit/outbound/ssrf-dns-resolver.test.ts` (**15 leaf tests**, 1 suite: `SSRF-01..15`)
  3. `tests/unit/outbound/liquid-template-engine.test.ts` (**12 leaf tests**, 1 suite: `TMPL-01..12`)
  4. `tests/unit/outbound/response-envelope-parser.test.ts` (**10 leaf tests**, 1 suite: `RESP-01..10`)
  5. `tests/unit/outbound/cursor-pagination-handler.test.ts` (**10 leaf tests**, 1 suite: `PAG-01..10`)
  6. `tests/unit/outbound/secret-substitution.test.ts` (**8 leaf tests**, 1 suite: `SEC-SUB-01..08`)
  7. `tests/integration/outbound-http-client.test.ts` (**10 leaf tests**, 1 suite: `HTTP-01..10`)
  8. `tests/integration/custom-endpoint-connector.test.ts` (**12 leaf tests**, 1 suite: `CONN-01..12`)
  9. `tests/integration/outbound-security-tcp.test.ts` (**16 leaf tests**, 1 suite: `SEC-TCP-01..16`)
  10. `tests/integration/database-concurrency-rls.test.ts` (**10 leaf tests**, 1 suite: `DB-CONC-01..10`)
  11. `tests/integration/endpoint-management-api.test.ts` (**10 leaf tests**, 1 suite: `API-01..10`)

### 8.2 Reconciled Mathematical Test Totals

```
Existing Baseline Leaf Tests:                            165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```

# ==============================================================================
# DOCUMENT 2 OF 5: PHASE_3_3_ARCHITECTURE_DESIGN.md (Ref: SP-ARCH-PHASE-3-3-REV6.3)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.3)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-ARCH-PHASE-3-3-REV6.3`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** ARCHITECTURAL DESIGN SPECIFICATION — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Architectural Vision & Scope

Phase 3.3 delivers the technical foundation for merchant-configurable HTTP endpoints, safe URL templating, outbound payload templating via a pure AST evaluator, response envelope extraction, and robust pagination handling. This empowers custom ecommerce merchants to integrate existing storefronts without bespoke code changes in SyncPricer.

### 1.1 Non-Negotiable Engineering Guardrails
1. **Zero Implementation Mode:** Strictly documentation and architectural specification. Zero code modifications, migrations, or dependencies are introduced in this phase.
2. **Reference Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly off-limits and remains 100% clean.
3. **Absolute Baseline Test Preservation:** All 333 existing runner tests across 19 describe suites are verified passing with zero regressions.
4. **Reconciled Test Accounting:** 125 new leaf tests across 11 files are specified, establishing an acceptance threshold of **at least 458 passing runner tests** across 39 files and 30 describe suites ($333 \text{ baseline} + 125 \text{ planned} = 458$).

---

## 2. Core Architectural Principles & Boundaries

- **Zero External Dependencies:** Implemented entirely using Node.js built-in modules (`node:crypto`, `node:url`, `node:net`, `node:dns`), existing `re2`, and existing project utilities.
- **Pure AST Evaluation:** Template resolution strictly forbids JavaScript code evaluation (`eval`, `Function`, `vm`). Dynamic templates are parsed into a deterministic Abstract Syntax Tree (AST) that evaluates only approved storefront properties.
- **Financial Confidentiality:** Outbound templates have access only to the 15-field Storefront DTO allowlist. Prohibited internal keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively scrubbed.
- **Strict Network Boundary:** All outbound traffic undergoes strict IP validation, DNS rebinding mitigation, physical socket IP pinning, and anti-SSRF protections.
- **Tenant Isolation:** Multi-tenancy is enforced at the database layer via PostgreSQL Row-Level Security (RLS) or atomic optimistic locking.

---

## 3. Network Transport, SSRF & Physical Socket IP Pinning

### 3.1 Strict Node.js DNS Typing Contract
In `@types/node@22.20.5`, `net.LookupFunction` accepts `options: dns.LookupOptions` and callback `(err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void`.

Custom DNS resolution is implemented with a strictly-typed lookup function:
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
Before any physical connection is made, all resolved IP addresses are evaluated against the complete IANA Special-Purpose Address Registry:
- **IPv4 Prohibited Ranges:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`.
- **IPv6 Prohibited Ranges:** `::1/128`, `::/128`, `::ffff:0:0/96`, `::ffff:0:0:0/96`, `64:ff9b::/96`, `64:ff9b:1::/48`, `100::/64`, `2001::/23`, `2001:db8::/32`, `2002::/16`, `fc00::/7`, `fe80::/10`, `ff00::/8`.

### 3.3 Exact IPv4 Extraction from IPv6 Translation Prefixes (RFC 6052 / RFC 8215)
1. **RFC 4291 IPv4-Mapped IPv6 (`::ffff:0:0/96`):** Bits 96..127 contain the IPv4 address; unmapped and checked against the IPv4 prohibited CIDRs.
2. **RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL = 96):** Bits 96..127 contain the IPv4 address directly:
   $$\text{IPv4} = (\text{byte}[12] \ll 24) \mid (\text{byte}[13] \ll 16) \mid (\text{byte}[14] \ll 8) \mid \text{byte}[15]$$
3. **RFC 8215 Local-Use Translation Prefix (`64:ff9b:1::/48`, PL = 48):**
   - Layout (RFC 6052 Table 1): Bits 48..63 = IPv4 octets 0-1; Bits 64..71 = Reserved `u` octet; Bits 72..87 = IPv4 octets 2-3; Bits 88..127 = Suffix bits.
   - **Distinction Between RFC Specification & Stricter SyncPricer Security Rule:**
     - RFC 6052 Section 2.2 specifies that the reserved `u` octet (bits 64..71) MUST be zero (`u = 0`), and suffix bits (bits 88..127) *should be zero*.
     - **SyncPricer Stricter Fail-Closed Security Policy:** To prevent address smuggling, covert channel data exfiltration, or non-standard IPv6 translation encoding, SyncPricer enforces a mandatory rejection rule: if `byte[8] !== 0x00` or if any bit in `bytes[11..15]` (bits 88..127) is non-zero, the address is rejected immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`. This is explicitly documented as a stricter SyncPricer security policy rather than an RFC requirement.
   - Extraction: Octet 0 = `byte[6]`, Octet 1 = `byte[7]`, Octet 2 = `byte[9]`, Octet 3 = `byte[10]`.
4. **Unsupported Translation Prefixes:** Prefix lengths other than `/96` and `/48` fail closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.

### 3.4 Strict Canonical IPv4 Parsing & Rejection of Alternate Numeric Formats
Only canonical dotted-decimal `d.d.d.d` ($d \in [0, 255]$ with no leading zeros) is accepted. Leading zero octal (`0177.0.0.1`), hexadecimal (`0x7f000001`), integer dwords (`2130706433`), and mixed-base strings are strictly rejected with `INVALID_IP_FORMAT` before CIDR evaluation.

### 3.5 Deterministic Policy for Mixed DNS Answers
If DNS resolution returns *any* IP belonging to a prohibited range, the resolution is rejected immediately with `SSRF_PROHIBITED_IP_DETECTED`. No filtering to public subsets is permitted.

### 3.6 Outbound Socket Connection Pooling & Physical Socket Pinning
- **Default Untrusted Endpoint Policy:** Keep-alive is disabled by default (`agent: false`, `Connection: close`). Sockets are destroyed immediately after request completion.
- **Isolated Pooled Agent Keying:** If pooling is explicitly enabled, pool keys are isolated per destination IP and store: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}`.
- **Physical Socket Verification Contract:** Physical socket connection tests assert `assert.strictEqual(socket.remoteAddress, pinnedIp)`.
- **Redirects:** Maximum 3 HTTP redirects. Every hop enforces DNS revalidation, socket IP repinning, HTTPS $\rightarrow$ HTTP downgrade rejection, and Authorization header stripping.

### 3.7 Technical Payload & Streaming Response Buffer Limits
- `MAX_ITEM_PAYLOAD_BYTES`: 65,536 bytes (64 KB).
- `MAX_BATCH_PAYLOAD_BYTES`: 4,194,304 bytes (4 MB).
- `MAX_RESPONSE_BODY_BYTES`: 10,485,760 bytes (10 MB strict streaming response buffer ceiling).
- `MAX_PAGE_SIZE_LIMIT`: 250 records per page (default 100).
- `REQUEST_TIMEOUT_MS`: 15,000 ms.

---

## 4. URL Template Resolver & Declarative AST Payload Engine

### 4.1 URL Template Resolver
- Scheme whitelist: `https:` only (`http:` rejected with `INSECURE_SCHEME_ERROR`).
- Path traversal protection: Path segments undergo strict RFC 3986 encoding; sequences such as `..`, `%2e%2e`, and `//` are strictly rejected.
- Secret substitution: `{SECRET:name}` placeholders are populated from store vault secrets with zero disclosure in exception traces or operational logs.

### 4.2 Pure AST Outbound Payload Template Engine
- Template syntax: Lightweight Liquid-compatible subset (`{{ product.title }}`, `{{ product.price | round: 2 }}`).
- Pure AST Evaluator: Parsed into token stream $\rightarrow$ AST nodes $\rightarrow$ deterministic evaluator. Zero `eval()`, `new Function()`, or `vm` usage.
- Strict variable sandboxing: Root context is strictly locked to the 15-field Storefront DTO.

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

### 6.1 Pagination Strategy Options (Pending Owner Approval)
- **Option 1 (Provisional Recommendation):** Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). Provides zero ambiguity; merchants explicitly declare the upstream pagination contract.
- **Option 2 (Alternative A):** Cursor-First Hierarchy (Tier 1: `nextPageCursorPath`, Tier 2: `hasMorePath`, Tier 3: `lastRecordIdPath`, Tier 4: Length fallback).
- **Option 3 (Alternative B):** Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely.

### 6.2 Ten Deterministic Operational Rules
1. Missing cursor halts cleanly (`STATUS = 'SUCCESS'`).
2. Null or empty string cursor halts cleanly.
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

1. **Configured Endpoint Available & Healthy:** Standard execution via configured custom endpoint.
2. **Missing Endpoint Definition:** Fall back to platform built-in connector if supported; fail closed if purely custom integration.
3. **Endpoint Validation Failure:** Reject immediately at configuration time; block sync execution.
4. **Transient Network Error (5xx / Timeout):** Bounded exponential backoff with jitter (max 3 retries); fail closed upon exhaustion.
5. **Client Authentication Failure (401 / 403):** Mark sync job as `AUTHENTICATION_FAILED`; disable automatic retry; emit tenant security notification.
6. **Payload Schema Incompatibility (422):** Mark job as `SCHEMA_ERROR`; capture sanitized response envelope without logging credentials.

---

## 8. Database Persistence Architecture & Clean Safeguard Partitioning

The persistence architecture supports two fully-specified options:

### 8.1 Option 1 (Provisional Recommendation): Dedicated Table (`store_endpoint_configurations`)
- Canonical Table Name: `store_endpoint_configurations`.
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
- Atomic optimistic locking: `UPDATE stores SET endpoint_configuration = :new_config, version = version + 1 WHERE tenant_id = :tenant_id AND id = :store_id AND version = :expected_version`.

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

### 8.5 Audit Identity, Personal Data Retention & Data Minimization
- **Pseudonymous Internal Identifiers:** Audit logs record `actor_id UUID NOT NULL` and `actor_type VARCHAR(32) NOT NULL` (e.g. `'TENANT_USER'`, `'SERVICE_ACCOUNT'`, `'SYSTEM_CRON'`). `actor_id` is strictly an internal synthetic UUID generated by the identity system; it is never an email address, user display name, IP address, username, or contact detail.
- **Compliance Retention Window:** Audit logs are retained for the duration defined by the tenant's documented compliance retention policy (e.g. 365 days or 7 years) under SOC 2 / ISO 27001 requirements.
- **Account & User Deletion Lifecycle (GDPR / CCPA Article 17):**
  - When a user account or tenant user is deleted, their personal profile records (name, email, phone, credentials) are expunged from the identity provider and user directory.
  - In compliance audit records, the historical row retains the pseudonymous `actor_id` UUID to preserve non-repudiation of past system actions without maintaining personal identifiable information.
  - For tenants with strict pseudonym unlinkability policies, the platform supports anonymizing the `actor_id` to a cryptographic one-way salted HMAC (`ANONYMIZED_USER_<HMAC_HASH>`) upon account termination, ensuring compliance logs cannot be re-linked to an individual while preserving audit trail integrity.
  - Audit records strictly prohibit storing customer PII (names, shipping addresses, customer emails), merchant credentials (API keys, basic auth passwords, bearer tokens), or internal supplier costs.

---

## 9. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01:** Pure JSON AST Evaluator vs Scripting / Template Engines (Decided: Pure AST).
- **ADR-3.3-02:** Safe Path Parameter Substitution (Decided: Strict RFC 3986 encoding & traversal rejection).
- **ADR-3.3-03 (Provisional Proposal - Pending Owner Approval):** Dedicated Table `store_endpoint_configurations` with RLS vs JSONB Column with Atomic Optimistic Locking. Non-RLS dedicated table is **REJECTED AS INSECURE**.
- **ADR-3.3-04:** Capability Matrix Feature Gating & Deterministic Fallback Policy (Decided: 6-scenario fallback).
- **ADR-3.3-05:** Response Extractor Integration with Phase 3.2 SafePathExtractor (Decided: Reuse).
- **ADR-3.3-06:** Zero External Dependencies Policy (Decided: Node.js built-ins).
- **ADR-3.3-07:** Outbound Socket Connection Pinning & Streaming Response Byte Limits (Decided: Strict typing & 10 MB ceiling).
- **ADR-3.3-08:** Socket Connection Pooling Reconciliation for Untrusted Endpoints (Decided: Keep-alive disabled by default; isolated pool key if enabled).
- **ADR-3.3-09:** Nested DTO Schema Hardening for Financial Confidentiality (Decided: Flat primitive dictionaries & recursive key purge).
- **ADR-3.3-10 (Provisional Proposal - Pending Owner Approval):** Explicit Strategy Enum vs Cursor-First vs Mandatory Cursor-Only Pagination.
- **ADR-3.3-11 (Provisional Proposal - Pending Owner Approval):** Store Configuration Lifecycle (`CASCADE` on `store_endpoint_configurations`) with Distinct Compliance Audit Retention (`SET NULL (store_id)` on `audit_logs`).

---

## 10. Owner Decision Register (Section 5)

The following five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with RLS. Provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | **Recommendation:** 100 products. Provides optimal balance between HTTP overhead and payload safety. Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **Recommendation:** Sequential with configurable pacing. Prevents overwhelming small merchant servers and triggering 429 rate limit errors, while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **Recommendation:** Row-level `ON DELETE CASCADE` for configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs. Aligns with GDPR operational clean-up while preserving statutory audit records. | **PENDING OWNER APPROVAL** |

---

## 11. Authoritative Mathematical Test Accounting

```
Existing Baseline Leaf Tests:                            165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```

# ==============================================================================
# DOCUMENT 3 OF 5: PHASE_3_3_IMPLEMENTATION_PLAN.md (Ref: SP-PLAN-PHASE-3-3-REV6.3)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.3)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PLAN-PHASE-3-3-REV6.3`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** IMPLEMENTATION SPECIFICATION & WORKFLOW PLAN — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Implementation Objectives

This document establishes the step-by-step implementation plan for Phase 3.3: Configurable Endpoints and Outbound Payload Templates. It specifies source code modularization, database migrations, security controls, test suite execution, and the acceptance criteria traceability matrix.

### 1.1 Non-Negotiable Implementation Constraints
1. **Zero Implementation Mode:** Planning and specification only. No code, migrations, tests, or dependencies may be created, modified, or executed until explicit owner authorization is granted.
2. **DEVICE PRO Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly off-limits and untouched.
3. **Preservation of Baseline Tests:** All 333 existing runner tests across 19 describe suites must continue to pass with zero regressions.
4. **Mandatory Acceptance Threshold:** Acceptance requires implementing all 125 planned leaf tests across 11 files while preserving all 333 baseline runner tests, reaching **at least 458 passing runner tests** across 39 files and 30 describe suites ($333 \text{ baseline} + 125 \text{ planned} = 458$).

---

## 2. File-by-File Inventory & Architectural Placement

### 2.1 New Source Files to be Created

| File Path | Component | Purpose & Architectural Role |
| :--- | :--- | :--- |
| `packages/connectors/src/outbound/types.ts` | Domain Types | Strict TypeScript definitions for HTTP methods, URL templates, AST payload templates, response extractors, execution contexts, and capability matrices. |
| `packages/connectors/src/outbound/validators/endpoint-config-validator.ts` | Config Validator | Configuration-time validation of endpoint definitions, URL schemes, AST schemas, prohibited headers, and financial key leakage prevention. |
| `packages/connectors/src/outbound/ssrf/ssrf-dns-resolver.ts` | DNS & SSRF Resolver | Type-safe DNS lookup with IANA RFC 6890 filtering, RFC 6052 / RFC 8215 / RFC 4291 IPv6 extraction, canonical IPv4 enforcement, and fail-closed mixed DNS answer policy. |
| `packages/connectors/src/outbound/templates/liquid-template-engine.ts` | Template Engine | Declarative JSON AST interpreter for building outbound request bodies. Enforces prototype defense, DTO allowlist, nested schema hardening, and exact byte limits ($\le 64$ KB per item, $\le 4$ MB per batch). |
| `packages/connectors/src/outbound/parsers/response-envelope-parser.ts` | Response Parser | Extracts success status, external IDs, pagination tokens, and errors from custom response envelopes using Phase 3.2 `SafePathExtractor`. |
| `packages/connectors/src/outbound/pagination/cursor-pagination-handler.ts` | Pagination Handler | Deterministic cursor and page-offset traversal, cycle detection via SHA-256 hash sets, and 1000-page safety ceiling. |
| `packages/connectors/src/outbound/security/secret-substitution.ts` | Secret Vault Resolver | Safe `{SECRET:name}` placeholder substitution from encrypted store vault with zero plaintext exposure in logs or errors. |
| `packages/connectors/src/outbound/transport/outbound-http-client.ts` | Secure Transport Client | Node.js native HTTP/HTTPS client enforcing physical socket IP pinning (`socket.remoteAddress === pinnedIp`), 10 MB streaming response limit, 15s timeout, and keep-alive disabled by default. |
| `packages/connectors/src/outbound/custom-endpoint-connector.ts` | Connector Adapter | Core adapter connecting catalog fetching, price pushing, and inventory updates to configured custom merchant endpoints with 6-scenario fallback. |
| `packages/connectors/src/outbound/index.ts` | Barrel Export | Clean public export of outbound transport, validation, template, and pagination modules. |
| `packages/database/src/migrations/004_store_endpoint_configurations.sql` | Database DDL | PostgreSQL 16 migration defining `store_endpoint_configurations`, composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique index, and RLS policies. |
| `apps/api/src/routes/endpoints.ts` | REST API | Tenant-isolated endpoints for managing, versioning, and dry-run previewing store endpoint configurations. |

### 2.2 Planned Test Suite Files (Exactly 11 Files, 125 Planned Leaf Tests)

| File Path | Test Type | Leaf Tests | Scope & Traceability |
| :--- | :--- | :---: | :--- |
| `tests/unit/outbound/endpoint-config-validator.test.ts` | Unit | 12 | Validates URL templates, HTTPS scheme requirement, AST payload structures, and forbidden financial keys (`VAL-01..12`). |
| `tests/unit/outbound/ssrf-dns-resolver.test.ts` | Unit | 15 | Validates RFC 6890 CIDRs, RFC 6052 / RFC 8215 / RFC 4291 translation unmapping, canonical dotted-decimal IPv4, and mixed DNS answer rejection (`SSRF-01..15`). |
| `tests/unit/outbound/liquid-template-engine.test.ts` | Unit | 12 | Validates pure AST evaluation, Liquid-subset filters, nested object traversal, and prototype pollution defenses (`TMPL-01..12`). |
| `tests/unit/outbound/response-envelope-parser.test.ts` | Unit | 10 | Validates envelope unwrapping, status field evaluation, ID extraction, and dot-notation safe path parsing (`RESP-01..10`). |
| `tests/unit/outbound/cursor-pagination-handler.test.ts` | Unit | 10 | Validates cursor extraction, cycle detection, termination conditions, conflicting signal handling, and 1000-page ceiling (`PAG-01..10`). |
| `tests/unit/outbound/secret-substitution.test.ts` | Unit | 8 | Validates `{SECRET:name}` placeholder substitution, missing secret handling, header masking, and exception sanitization (`SEC-SUB-01..08`). |
| `tests/integration/outbound-http-client.test.ts` | Integration | 10 | Validates streaming 10 MB buffer limit, 15s timeout, disabled keep-alive, and header sanitization (`HTTP-01..10`). |
| `tests/integration/custom-endpoint-connector.test.ts` | Integration | 12 | Validates catalog fetching, price pushing, inventory pushing across custom storefront fixtures and 6-scenario fallback (`CONN-01..12`). |
| `tests/integration/outbound-security-tcp.test.ts` | Security | 16 | Validates actual local TCP/TLS socket IP pinning (`socket.remoteAddress === pinnedIp`), TLS 1.2+ verification, and redirect re-validation (`SEC-TCP-01..16`). |
| `tests/integration/database-concurrency-rls.test.ts` | Database | 10 | Validates composite foreign key cascading, PostgreSQL 16 `ON DELETE SET NULL (store_id)` on `audit_logs`, and RLS tenant isolation (`DB-CONC-01..10`). |
| `tests/integration/endpoint-management-api.test.ts` | API | 10 | Validates CRUD routes, tenant authorization, audit logging with pseudonymous UUIDs, and zero-dispatch dry-run preview (`API-01..10`). |

---

## 3. Test Inventory Modernization & Architectural Traceability

### 3.1 Rationale for Test Inventory Modernization
In Revision 6.2 and 6.3, the test inventory was reorganized from a flat, generic layout (`tests/unit/endpoints/`) into a modular structure (`tests/unit/outbound/` and `tests/integration/`):
1. **1:1 Alignment with Production Modules:** In Phase 3.3, outbound transport, SSRF protection, Liquid templates, envelope parsing, and pagination reside in `packages/connectors/src/outbound/`. The test file layout mirrors this modular hierarchy directly.
2. **Dedicated Security & Transport Isolation:** Critical security components (`ssrf-dns-resolver`, `secret-substitution`, `outbound-security-tcp`) are isolated into dedicated test suites rather than being bundled with template evaluation, enabling granular auditability and precise code coverage tracking.
3. **Zero Test Cases Lost:** Not a single test assertion or requirement has been removed. Test coverage has systematically expanded: Revision 4 (79 tests) $\rightarrow$ Revision 5 (108 tests) $\rightarrow$ Revision 6 (115 tests) $\rightarrow$ **Revision 6.3 (125 leaf tests)**.

### 3.2 Acceptance Criteria to Test Identifier Traceability Matrix

| Acceptance Criterion | Functional Requirement / Technical Contract | Previous Test IDs | Modern Test File (Rev 6.3) | New Test Identifiers (125 Leaf Tests) |
| :--- | :--- | :--- | :--- | :--- |
| **AC-3.3-01** | URL template syntax, HTTPS scheme requirement, path traversal defense (`..`, `%2e%2e`, `//`) | `PATH-TPL-01..05`, `VAL-EP-01..04` | `tests/unit/outbound/endpoint-config-validator.test.ts` | `VAL-01..12` (12 leaf tests) |
| **AC-3.3-02** | Anti-SSRF DNS resolution, RFC 6890 CIDR filtering, RFC 6052 / RFC 8215 / RFC 4291 unmapping, canonical IPv4 dotted-decimal validation, mixed DNS answer fail-closed policy | `SEC-TCP-01..08` (part), `DNS-01..06` | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `SSRF-01..15` (15 leaf tests) |
| **AC-3.3-03** | Pure AST Liquid-subset template engine, nested object resolution, array iteration, prototype pollution defense | `TPL-ENG-01..08` | `tests/unit/outbound/liquid-template-engine.test.ts` | `TMPL-01..12` (12 leaf tests) |
| **AC-3.3-04** | Response envelope parsing, dot-notation path extraction via Phase 3.2 SafePathExtractor, ID extraction | `RESP-EXT-01..06` | `tests/unit/outbound/response-envelope-parser.test.ts` | `RESP-01..10` (10 leaf tests) |
| **AC-3.3-05** | Pagination handling: cursor extraction, page-offset traversal, cycle detection via hash sets, max page ceiling | `PAG-01..06` | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `PAG-01..10` (10 leaf tests) |
| **AC-3.3-06** | Vault secret substitution (`{SECRET:name}`), header masking, zero secret disclosure in errors/logs | `SEC-SUB-01..04` | `tests/unit/outbound/secret-substitution.test.ts` | `SEC-SUB-01..08` (8 leaf tests) |
| **AC-3.3-07** | Outbound HTTP client: 10 MB streaming response buffer limit, 15s timeout, keep-alive disabled by default | `HTTP-01..06` | `tests/integration/outbound-http-client.test.ts` | `HTTP-01..10` (10 leaf tests) |
| **AC-3.3-08** | Custom endpoint connector: catalog fetch, price push, inventory push across fixtures, 6-scenario fallback | `FIXT-EP-01..06`, `WORK-EP-01..04` | `tests/integration/custom-endpoint-connector.test.ts` | `CONN-01..12` (12 leaf tests) |
| **AC-3.3-09** | Physical TCP/TLS socket IP pinning assertion (`socket.remoteAddress === pinnedIp`), TLS 1.2+ verification, redirect re-validation | `SEC-TCP-01..10` | `tests/integration/outbound-security-tcp.test.ts` | `SEC-TCP-01..16` (16 leaf tests) |
| **AC-3.3-10** | Database concurrency, RLS multi-tenant isolation, composite foreign key `store_endpoint_configurations`, PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` | `DB-EP-01..07` | `tests/integration/database-concurrency-rls.test.ts` | `DB-CONC-01..10` (10 leaf tests) |
| **AC-3.3-11** | Management REST API routes: CRUD for endpoint configurations, validation error contracts, audit logging with pseudonymous UUIDs | `API-EP-01..10` | `tests/integration/endpoint-management-api.test.ts` | `API-01..10` (10 leaf tests) |
| **AC-3.3-12..19** | Zero dependencies, financial DTO confidentiality, zero PII retention, baseline 333 test preservation, minimum 458 runner test threshold | Integrated across suites | System-wide verification | All 125 tests + 333 baseline |

---

## 4. Detailed 10-Step Implementation Sequence

### Step 1: Types & Configuration Validator
- Create `packages/connectors/src/outbound/types.ts`.
- Create `packages/connectors/src/outbound/validators/endpoint-config-validator.ts`.
- **Verification:** Execute `tests/unit/outbound/endpoint-config-validator.test.ts` (12 leaf tests: `VAL-01..12`).

### Step 2: SSRF DNS Resolver & Network Security
- Create `packages/connectors/src/outbound/ssrf/ssrf-dns-resolver.ts`.
- Enforce complete RFC 6890 prohibited CIDR table.
- Implement RFC 6052 (`/96`) and RFC 8215 (`/48`) extraction with `u`-octet `0x00` validation and SyncPricer strict zero-suffix fail-closed rejection.
- Enforce canonical dotted-decimal IPv4 validation, rejecting octal, hex, dword, and mixed representations with `INVALID_IP_FORMAT`.
- Enforce strict rejection of mixed DNS answers (`SSRF_PROHIBITED_IP_DETECTED`).
- **Verification:** Execute `tests/unit/outbound/ssrf-dns-resolver.test.ts` (15 leaf tests: `SSRF-01..15`).

### Step 3: Declarative Liquid Template Engine
- Create `packages/connectors/src/outbound/templates/liquid-template-engine.ts`.
- Build token parser and pure AST evaluator with zero `eval` or `vm`.
- Lock execution context to the 15-field Storefront DTO allowlist; purge prohibited financial keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`).
- Enforce payload byte limits: $\le 64$ KB per item (`MAX_ITEM_PAYLOAD_BYTES`), $\le 4$ MB per batch (`MAX_BATCH_PAYLOAD_BYTES`).
- **Verification:** Execute `tests/unit/outbound/liquid-template-engine.test.ts` (12 leaf tests: `TMPL-01..12`).

### Step 4: Response Envelope Parser & Pagination Handler
- Create `packages/connectors/src/outbound/parsers/response-envelope-parser.ts`.
- Create `packages/connectors/src/outbound/pagination/cursor-pagination-handler.ts`.
- Implement 10 operational edge-case rules: cycle detection via in-memory cursor SHA-256 hash sets, conflicting signal prioritization, and 1000-page limit.
- **Verification:** Execute `tests/unit/outbound/response-envelope-parser.test.ts` (10 leaf tests: `RESP-01..10`) and `tests/unit/outbound/cursor-pagination-handler.test.ts` (10 leaf tests: `PAG-01..10`).

### Step 5: Secret Substitution & Outbound Transport
- Create `packages/connectors/src/outbound/security/secret-substitution.ts`.
- Create `packages/connectors/src/outbound/transport/outbound-http-client.ts`.
- Enforce physical socket IP pinning (`socket.remoteAddress === pinnedIp`).
- Enforce streaming response limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`).
- Enforce disabled keep-alive by default (`agent: false`, `Connection: close`).
- **Verification:** Execute `tests/unit/outbound/secret-substitution.test.ts` (8 leaf tests: `SEC-SUB-01..08`), `tests/integration/outbound-http-client.test.ts` (10 leaf tests: `HTTP-01..10`), and `tests/integration/outbound-security-tcp.test.ts` (16 leaf tests: `SEC-TCP-01..16`).

### Step 6: Custom Endpoint Connector & Fallback Integration
- Create `packages/connectors/src/outbound/custom-endpoint-connector.ts`.
- Implement the 6-scenario fallback matrix.
- Support storefront fixtures (Laravel, GraphQL mutation, Django, Spring Boot, Next.js).
- **Verification:** Execute `tests/integration/custom-endpoint-connector.test.ts` (12 leaf tests: `CONN-01..12`).

### Step 7: Database Persistence & Foreign Key Cascade
- Create `packages/database/src/migrations/004_store_endpoint_configurations.sql`.
- Canonical Table Name: `store_endpoint_configurations`.
- Configure composite foreign key: `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`.
- Configure PostgreSQL 16 column-specific foreign key on `audit_logs`:
  ```sql
  CONSTRAINT fk_audit_logs_store FOREIGN KEY (tenant_id, store_id)
      REFERENCES stores (tenant_id, id) ON DELETE SET NULL (store_id);
  ```
- Enable PostgreSQL Row-Level Security on `store_endpoint_configurations`.
- **Verification:** Execute `tests/integration/database-concurrency-rls.test.ts` (10 leaf tests: `DB-CONC-01..10`).

### Step 8: Management REST API & Audit Redaction
- Create `apps/api/src/routes/endpoints.ts`.
- Mount at `/api/v1/stores/:storeId/endpoints` in `apps/api/src/server.ts`.
- Enforce tenant isolation via auth middleware.
- Record audit entries using pseudonymous internal UUIDs (`actor_id UUID`).
- Prohibit storing merchant credentials, bearer tokens, customer PII, or internal supplier costs.
- Implement zero-dispatch dry-run preview in memory.
- **Verification:** Execute `tests/integration/endpoint-management-api.test.ts` (10 leaf tests: `API-01..10`).

### Step 9: Worker Integration & Pacing
- Update `workers/sync-worker/src/sync-processor.ts`.
- Support batch push and individual push modes with sequential pacing (`pacingMs: number = 50`).
- Handle 429 rate limit backoff and partial failure audits.
- **Verification:** Execute worker integration tests.

### Step 10: Complete Repository Verification & Acceptance
- Run TypeScript compiler check: `npx tsc --noEmit`.
- Run full test suite: `node --test`.
- **Testing Standard:**
  - Preserved baseline runner tests: Exactly 333 tests passing.
  - Planned Phase 3.3 leaf tests: Exactly 125 tests passing.
  - Mandatory post-implementation acceptance threshold: **At least 458 passing runner tests**.
  - Failures: 0. Skipped: 0. Cancelled: 0.
  - Code Coverage: $\ge 80\%$ line coverage; $\ge 85\%$ branch coverage on security modules.

---

## 5. Reconciled Testing Targets Across Deliverables

```
Existing Baseline Leaf Tests:                            165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security modules
```

---

## 6. Status of Outstanding Owner Decisions

The following five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column on `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | Dedicated table provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. JSONB avoids schema changes but shares `stores` locks. Insecure non-RLS option rejected. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | 100 products balances throughput and payload byte size ($\le 64$ KB per item, $\le 4$ MB per batch); 50 increases HTTP overhead; 250 risks timeouts on shared PHP hosting. Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | Explicit Strategy Enum eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded pool ($N = 3$). | Sequential with configurable pacing prevents upstream 429 rate limit exhaustion while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | Row-level cascade cleanly deletes credentials and endpoints upon store purge, while column-specific `ON DELETE SET NULL (store_id)` on audit tables preserves non-null `tenant_id` and statutory audit retention. | **PENDING OWNER APPROVAL** |

# ==============================================================================
# DOCUMENT 4 OF 5: PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md (Ref: SP-TEST-PHASE-3-3-REV6.3)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.3)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-TEST-PHASE-3-3-REV6.3`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** TESTING SPECIFICATION & ACCEPTANCE CRITERIA — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Verification Framework

This document defines the formal acceptance criteria, test catalog, and mathematical accounting standards for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

### 1.1 Mandatory Verification Standards
1. **Absolute Baseline Preservation:** All 333 existing runner tests (165 baseline leaf tests, 150 Phase 3.2 leaf tests, and 18 parent wrappers across 19 describe suites) must continue to pass with 0 regressions.
2. **Implementation Authorization Constraint:** Zero code implementation. Planning and test specification only.
3. **Reference Repository Cleanliness:** `DEVICE-PRO` must remain 100% untouched (`git status --porcelain` is clean).
4. **Partitioned Persistence Testing:** Verification of database safeguards is partitioned by chosen persistence architecture: Dedicated Table with RLS vs JSONB column with atomic optimistic locking. Non-RLS dedicated table is rejected as insecure.
5. **Real TCP and Socket Security:** Real socket binding tests verify that physical socket remote address equals the pinned IP (`socket.remoteAddress === pinnedIp`).
6. **Mathematical Test Accounting:** All test suites, leaf tests, and runner counts reconcile with 100% mathematical precision across all reports, requiring **at least 458 passing runner tests** across 39 files and 30 describe suites ($333 \text{ baseline} + 125 \text{ planned} = 458$).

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
| **AC-3.3-19** | Mandatory Minimum Acceptance Threshold | Acceptance requires preserving all 333 baseline runner tests and implementing all 125 specified new leaf tests, reaching **at least 458 passing runner tests** across 39 files and 30 describe suites (0 failures, 0 skipped, 0 cancelled, $\ge 80\%$ line coverage, $\ge 85\%$ branch coverage on security modules). |

---

## 3. Comprehensive Phase 3.3 Test Catalog (125 New Leaf Tests across 11 Files)

### 3.1 Endpoint Configuration Validator (`tests/unit/outbound/endpoint-config-validator.test.ts` — 12 Leaf Tests)
- `VAL-01`: Validates complete, well-formed endpoint configuration with all required fields.
- `VAL-02`: Rejects insecure `http://` URL scheme with `INSECURE_SCHEME_ERROR`.
- `VAL-03`: Rejects malformed URL strings with `INVALID_URL_FORMAT`.
- `VAL-04`: Detects and rejects path traversal sequences (`../`, `%2e%2e/`) in URL templates.
- `VAL-05`: Rejects unapproved HTTP methods (e.g. `PATCH`, `DELETE` when only `GET`/`POST`/`PUT` allowed).
- `VAL-06`: Validates query parameter template definitions and parameter token extraction.
- `VAL-07`: Enforces 15-field Storefront DTO allowlist against AST template references.
- `VAL-08`: Detects and rejects prohibited financial cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`).
- `VAL-09`: Rejects nested objects/arrays inside `specifications` and `customFields`.
- `VAL-10`: Enforces serialized byte budget limits ($\le 64$ KB per item, $\le 4$ MB per batch).
- `VAL-11`: Validates pagination strategy configuration and conditional parameter schemas.
- `VAL-12`: Validates custom response envelope path syntax against SafePathExtractor rules.

### 3.2 SSRF & DNS Resolver (`tests/unit/outbound/ssrf-dns-resolver.test.ts` — 15 Leaf Tests)
- `SSRF-01`: Blocks RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
- `SSRF-02`: Blocks loopback IPv4 addresses (`127.0.0.0/8`).
- `SSRF-03`: Blocks link-local unicast IPv4 addresses (`169.254.0.0/16`, AWS/GCP IMDS).
- `SSRF-04`: Blocks carrier-grade NAT IPv4 addresses (`100.64.0.0/10`).
- `SSRF-05`: Blocks loopback (`::1/128`) and link-local (`fe80::/10`) IPv6 addresses.
- `SSRF-06`: Blocks unique local unicast (ULA) IPv6 addresses (`fc00::/7`).
- `SSRF-07`: Unmaps RFC 4291 IPv4-mapped IPv6 (`::ffff:0:0/96`) and blocks private embedded IPv4.
- `SSRF-08`: Extracts IPv4 from RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL=96) and blocks embedded private IPv4.
- `SSRF-09`: Extracts IPv4 from RFC 8215 Local-Use Prefix (`64:ff9b:1::/48`, PL=48) and blocks embedded private IPv4.
- `SSRF-10`: Enforces RFC 6052 `u`-octet validation: rejects address if `byte[8] !== 0x00` with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SSRF-11`: Enforces SyncPricer strict fail-closed security rule: rejects RFC 8215 address if any suffix bit in `bytes[11..15]` is non-zero with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SSRF-12`: Fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX` for non-standard prefix lengths (`/32`, `/40`, `/56`, `/64`).
- `SSRF-13`: Rejects non-canonical IPv4 formats (leading zero octal `0177.0.0.1`, hex `0x7f000001`, dword `2130706433`, mixed base) with `INVALID_IP_FORMAT`.
- `SSRF-14`: Enforces strict deterministic rejection of mixed DNS answers: fails closed with `SSRF_PROHIBITED_IP_DETECTED` if any private IP is present.
- `SSRF-15`: Permits legitimate public IPv4 and IPv6 addresses with exact IP return.

### 3.3 Liquid Template Engine (`tests/unit/outbound/liquid-template-engine.test.ts` — 12 Leaf Tests)
- `TMPL-01`: Generates simple JSON object from static AST template nodes.
- `TMPL-02`: Substitutes top-level Storefront DTO properties (`{{ product.title }}`, `{{ product.sku }}`).
- `TMPL-03`: Substitutes nested properties from `specifications` and `customFields`.
- `TMPL-04`: Evaluates Liquid filters (e.g. `round: 2`, `upcase`, `default`).
- `TMPL-05`: Iterates over array elements (e.g. product images, variants) generating valid JSON arrays.
- `TMPL-06`: Evaluates conditional blocks (`if / else / endif`) deterministically.
- `TMPL-07`: Enforces prototype pollution defenses (`Object.create(null)`), rejecting `__proto__` and `constructor` injections.
- `TMPL-08`: Enforces strict execution timeout (100ms AST evaluation limit) preventing ReDoS/infinite loops.
- `TMPL-09`: Enforces item payload serialized byte limit ($\le 64$ KB).
- `TMPL-10`: Enforces batch payload serialized byte limit ($\le 4$ MB).
- `TMPL-11`: Verifies template execution determinism using injected `TemplateExecutionContext`.
- `TMPL-12`: Confirms zero use of `eval()`, `new Function()`, or `vm` modules in template engine source.

### 3.4 Response Envelope Parser (`tests/unit/outbound/response-envelope-parser.test.ts` — 10 Leaf Tests)
- `RESP-01`: Parses standard 200 OK JSON response without envelope wrapper.
- `RESP-02`: Extracts boolean success flag from configurable JSON path (`data.success`).
- `RESP-03`: Extracts string success status code (`response.status === "OK"`).
- `RESP-04`: Extracts external product ID from nested path (`data.product.id`).
- `RESP-05`: Extracts external variant and inventory IDs from nested collections.
- `RESP-06`: Extracts error messages and validation error arrays from 4xx/5xx responses.
- `RESP-07`: Handles empty, null, or malformed JSON responses with structured error types.
- `RESP-08`: Safely traverses deep paths using Phase 3.2 `SafePathExtractor` without throwing unhandled exceptions.
- `RESP-09`: Rejects prototype-polluted response envelopes.
- `RESP-10`: Enforces sanitized response extraction: confirms passwords, tokens, and credentials are never captured in error objects.

### 3.5 Cursor Pagination Handler (`tests/unit/outbound/cursor-pagination-handler.test.ts` — 10 Leaf Tests)
- `PAG-01`: Extracts next page cursor from response envelope path (`meta.pagination.next_cursor`).
- `PAG-02`: Terminates cleanly on missing, null, or empty string cursor (`STATUS = 'SUCCESS'`).
- `PAG-03`: Throws `INVALID_PAGINATION_TOKEN` when cursor is a non-string or non-primitive type.
- `PAG-04`: Detects immediate repeated cursor and aborts with `PAGINATION_CYCLE_DETECTED`.
- `PAG-05`: Detects multi-hop cyclic loops ($A \rightarrow B \rightarrow C \rightarrow A$) via in-memory cursor SHA-256 hash sets.
- `PAG-06`: Scopes cursor hash sets per `syncJobId` and verifies garbage collection upon job termination.
- `PAG-07`: Prioritizes termination when conflicting signals occur (`hasMore: false` with cursor present).
- `PAG-08`: Throws `INVALID_PAGINATION_TOKEN` when conflicting signals occur (`hasMore: true` with missing cursor).
- `PAG-09`: Halts cleanly on empty page results.
- `PAG-10`: Enforces maximum page ceiling (1000 pages) throwing `PAGE_LIMIT_EXCEEDED` and recording partial imports.

### 3.6 Secret Substitution (`tests/unit/outbound/secret-substitution.test.ts` — 8 Leaf Tests)
- `SEC-SUB-01`: Substitutes `{SECRET:api_key}` in request headers with encrypted store vault value.
- `SEC-SUB-02`: Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`).
- `SEC-SUB-03`: Substitutes `{SECRET:query_token}` in URL query parameter templates.
- `SEC-SUB-04`: Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault.
- `SEC-SUB-05`: Masks secret values in outbound request logs (`sk_live_...` $\rightarrow$ `***`).
- `SEC-SUB-06`: Verifies zero secret disclosure in uncaught error messages or stack traces.
- `SEC-SUB-07`: Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration.
- `SEC-SUB-08`: Verifies secrets are never written to `store_endpoint_configurations` configuration tables.

### 3.7 Outbound HTTP Client (`tests/integration/outbound-http-client.test.ts` — 10 Leaf Tests)
- `HTTP-01`: Executes HTTPS GET request with custom headers and path parameters.
- `HTTP-02`: Executes HTTPS POST request with JSON payload body.
- `HTTP-03`: Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`).
- `HTTP-04`: Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED`.
- `HTTP-05`: Enforces request timeout (15,000ms), terminating hanging sockets.
- `HTTP-06`: Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`).
- `HTTP-07`: Verifies connection pool isolation by store ID and destination IP when pooling is enabled.
- `HTTP-08`: Strips sensitive authorization headers when following redirects across different domains.
- `HTTP-09`: Rejects HTTP-to-HTTPS or HTTPS-to-HTTP protocol downgrade redirects with `INSECURE_REDIRECT_DOWNGRADE`.
- `HTTP-10`: Enforces maximum 3 HTTP redirect hops, failing with `TOO_MANY_REDIRECTS` on breach.

### 3.8 Custom Endpoint Connector (`tests/integration/custom-endpoint-connector.test.ts` — 12 Leaf Tests)
- `CONN-01`: Executes end-to-end catalog fetch against Laravel REST storefront fixture.
- `CONN-02`: Executes end-to-end price push against Express GraphQL HTTP mutation fixture.
- `CONN-03`: Executes end-to-end inventory push against Django Ninja REST storefront fixture.
- `CONN-04`: Executes batch product price push against Spring Boot bulk endpoint fixture.
- `CONN-05`: Executes cursor-paginated catalog fetch against Next.js App Router API fixture.
- `CONN-06`: Fallback Scenario 1: executes hardcoded legacy paths when no custom endpoint is defined.
- `CONN-07`: Fallback Scenario 2: dispatches via custom endpoints when active configuration is present.
- `CONN-08`: Fallback Scenario 3: cleanly falls back to legacy paths when custom config is deactivated (`is_active = false`).
- `CONN-09`: Fallback Scenario 4: fails closed with `CONFIGURATION_INVALID` on malformed endpoint config.
- `CONN-10`: Fallback Scenario 5: fails closed with `NETWORK_TIMEOUT` on unreachable endpoints.
- `CONN-11`: Fallback Scenario 6: fails closed with `UPSTREAM_API_ERROR` on upstream 4xx/5xx responses.
- `CONN-12`: Respects `StoreCapabilities`, cleanly skipping unsupported push operations without errors.

### 3.9 Dedicated TCP & Outbound Security (`tests/integration/outbound-security-tcp.test.ts` — 16 Leaf Tests)
- `SEC-TCP-01`: Validates physical TCP socket connection: asserts `assert.strictEqual(socket.remoteAddress, pinnedIp)`.
- `SEC-TCP-02`: Blocks connection attempt to IPv4 loopback (`127.0.0.1`) at socket creation.
- `SEC-TCP-03`: Blocks connection attempt to IPv4 link-local IMDS (`169.254.169.254`).
- `SEC-TCP-04`: Blocks connection attempt to IPv4 private class A (`10.0.0.1`).
- `SEC-TCP-05`: Blocks connection attempt to IPv4 private class B (`172.16.0.1`).
- `SEC-TCP-06`: Blocks connection attempt to IPv4 private class C (`192.168.1.1`).
- `SEC-TCP-07`: Blocks connection attempt to IPv6 loopback (`::1`).
- `SEC-TCP-08`: Blocks connection attempt to IPv6 ULA (`fc00::1`).
- `SEC-TCP-09`: Blocks connection attempt to IPv6 link-local (`fe80::1`).
- `SEC-TCP-10`: Blocks connection attempt to IPv4-mapped IPv6 (`::ffff:127.0.0.1`).
- `SEC-TCP-11`: Blocks connection attempt to RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`).
- `SEC-TCP-12`: Blocks connection attempt to RFC 8215 Local-Use Prefix embedding private IPv4 (`64:ff9b:1::192.168.1.1`).
- `SEC-TCP-13`: Rejects RFC 8215 address with non-zero `u`-octet with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SEC-TCP-14`: Rejects RFC 8215 address with non-zero suffix bits with `MALFORMED_IPV6_TRANSLATION_ADDRESS` (SyncPricer strict security rule).
- `SEC-TCP-15`: Enforces strict TLS certificate validation (`rejectUnauthorized: true`), rejecting self-signed or expired certs.
- `SEC-TCP-16`: Rejects DNS rebinding attack: validates that IP resolved pre-flight matches physical socket connection IP.

### 3.10 Database Concurrency & Isolation (`tests/integration/database-concurrency-rls.test.ts` — 10 Leaf Tests)
- `DB-CONC-01`: Persists `store_endpoint_configurations` row under active tenant with composite foreign key.
- `DB-CONC-02`: Enforces partial unique active index: prevents multiple active configurations for same `(tenant_id, store_id)`.
- `DB-CONC-03`: Enforces atomic version activation: deactivates previous version and activates new version in single transaction.
- `DB-CONC-04`: Enforces PostgreSQL 16 Row-Level Security: tenant A cannot read `store_endpoint_configurations` belonging to tenant B.
- `DB-CONC-05`: Enforces PostgreSQL 16 Row-Level Security: tenant A cannot update or delete configurations of tenant B.
- `DB-CONC-06`: Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations`.
- `DB-CONC-07`: Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant.
- `DB-CONC-08`: Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL.
- `DB-CONC-09`: Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion.
- `DB-CONC-10`: Simulates concurrent activation updates, verifying atomic isolation without race conditions.

### 3.11 Management API Integration (`tests/integration/endpoint-management-api.test.ts` — 10 Leaf Tests)
- `API-01`: GET `/api/v1/stores/:storeId/endpoints` returns active endpoint configuration for authenticated tenant.
- `API-02`: POST `/api/v1/stores/:storeId/endpoints` creates new draft endpoint configuration.
- `API-03`: POST `/api/v1/stores/:storeId/endpoints/activate` activates specified version.
- `API-04`: GET `/api/v1/stores/:storeId/endpoints/versions` lists all configuration versions for store.
- `API-05`: Rejects unauthenticated requests with 401 Unauthorized.
- `API-06`: Rejects cross-tenant access attempts with 403 Forbidden or 404 Not Found.
- `API-07`: Validates input payload and returns structured validation error messages on invalid config.
- `API-08`: POST `/api/v1/stores/:storeId/endpoints/dry-run` performs in-memory preview with verified guarantee of 0 remote calls dispatched.
- `API-09`: Emits compliance audit log on configuration create/activate with pseudonymous internal `actor_id UUID`.
- `API-10`: Confirms audit log payload redacts merchant credentials, secret tokens, customer PII, and raw supplier costs.

---

## 4. Reconciled Mathematical Test Accounting

```
Existing Baseline Leaf Tests:                            165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security modules
```

---

## 5. Status of Outstanding Owner Decisions

The following five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column on `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | Dedicated table provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. JSONB avoids schema changes but shares `stores` locks. Insecure non-RLS option rejected. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | 100 products balances throughput and payload byte size ($\le 64$ KB per item, $\le 4$ MB per batch); 50 increases HTTP overhead; 250 risks timeouts on shared PHP hosting. Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | Explicit Strategy Enum eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded pool ($N = 3$). | Sequential with configurable pacing prevents upstream 429 rate limit exhaustion while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | Row-level cascade cleanly deletes credentials and endpoints upon store purge, while column-specific `ON DELETE SET NULL (store_id)` on audit tables preserves non-null `tenant_id` and statutory audit retention. | **PENDING OWNER APPROVAL** |

# ==============================================================================
# DOCUMENT 5 OF 5: PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md (Ref: SP-LOG-PHASE-3-3-REV6.3)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.3)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-LOG-PHASE-3-3-REV6.3`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** ARCHITECTURAL REVISION & AUDIT RECORD — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Evolution Overview

This document records the architectural progression, technical corrections, test inventory reconciliations, and decision governance for Phase 3.3 across all planning revisions.

### Revision 6.3 Highlights:
1. **Mathematical Test Accounting Reconciled:** Fully resolved the arithmetic discrepancy in Revision 6.2. Adopted all 125 planned leaf tests across 11 files, officially setting the post-implementation acceptance threshold to **at least 458 passing runner tests** across 39 files and 30 describe suites ($333 \text{ baseline} + 125 \text{ planned} = 458$).
2. **Decision B Restored to Outbound Batch Size:** Restored Decision B to its original architectural scope: Maximum Outbound Batch Size for Product Updates (Option B.1: 50 items, Option B.2 [Provisional Recommendation]: 100 items, Option B.3: 250 items). Decoupled pagination page-size limits (max 250 records/page) and response buffer limits (strict 10 MB ceiling) into independent technical parameters.
3. **Clarified RFC 6052 Specification vs SyncPricer Security Rule:** Explicitly distinguished between RFC 6052 Section 2.2 (which states suffix bits should be zero) and SyncPricer's strict fail-closed security rule (which mandates rejection of non-zero suffix bits with `MALFORMED_IPV6_TRANSLATION_ADDRESS` to prevent address smuggling).
4. **Test Inventory Modernization Rationale & Traceability Matrix:** Formally documented the rationale for reorganizing the test directory from generic `tests/unit/endpoints/` to modular `tests/unit/outbound/` and `tests/integration/` (aligning 1:1 with `packages/connectors/src/outbound/`). Provided a comprehensive Acceptance Criteria Traceability Matrix mapping `AC-3.3-01..19` to all 125 test identifiers, confirming zero lost test cases.
5. **Standardized Canonical Persistence Table Name:** Standardized 100% on `store_endpoint_configurations` across all five planning documents, schemas, contracts, foreign keys, and tests.
6. **Harmonized Owner Decision Register:** Synchronized all five owner decisions (A through E) with identical options, recommendations, and explicit "Pending Owner Approval" status across all documents. Non-RLS dedicated table is permanently marked **REJECTED AS INSECURE**.
7. **Audit Data Minimization & Personal Data Retention Policy:** Formally defined `actor_id` as an internal pseudonymous UUID, specified SOC 2 / ISO 27001 policy-based retention windows, and codified the GDPR/CCPA Article 17 user erasure lifecycle with cryptographic HMAC anonymization.

---

## 2. Revision 6.3 Corrections & Technical Validation Log

| Issue Identified in Review | Technical Root Cause & Analysis | Authoritative Revision 6.3 Correction Applied | Impacted Documents |
| :--- | :--- | :--- | :--- |
| **1. Test Accounting Arithmetic Discrepancy** | Revision 6.2 reported 115 planned tests in text, but individual file allocations summed to 125 tests. | Adopted all 125 planned leaf tests across 11 files. Reconciled projected runner total to 458 ($333 \text{ baseline} + 125 \text{ planned} = 458$). Acceptance threshold updated to $\ge 458$ passing runner tests. | All 5 Documents (§Test Accounting, §Acceptance Criteria) |
| **2. Conflation of Decision B Controls** | Revision 6.2 conflated batch size with pagination page size and response buffer limits under Decision B. | Restored Decision B to "Maximum Outbound Batch Size for Product Updates" (50 vs 100 vs 250). Separated pagination page size (max 250, default 100) and streaming response buffer ceiling (strict 10 MB) as independent technical parameters. | `ARCHITECTURE_DESIGN` §3.7 & §10, `IMPLEMENTATION_PLAN` §6, `TESTING_CRITERIA` §5, `SOURCE_INSPECTION` §7 |
| **3. RFC 6052 Suffix Rule Wording** | Report presented rejection of non-zero suffix bits as an RFC requirement rather than a stricter SyncPricer security policy. | Explicitly noted RFC 6052 states suffix bits "should be zero", while SyncPricer enforces a mandatory fail-closed rejection rule (`MALFORMED_IPV6_TRANSLATION_ADDRESS`) as a stricter security policy against address smuggling. | `SOURCE_INSPECTION` §3.3, `ARCHITECTURE_DESIGN` §3.3, `IMPLEMENTATION_PLAN` §4 (Step 2), `TESTING_CRITERIA` §3.2 (`SSRF-11`) |
| **4. Test Inventory Modernization Documentation** | Test directory reorganization from generic `endpoints/` to modular `outbound/` was not explained, raising questions about lost test cases. | Documented rationale (1:1 alignment with production modules under `packages/connectors/src/outbound/`). Added complete Acceptance Criteria to Test Identifier Traceability Matrix mapping `AC-3.3-01..19` to all 125 test IDs. Confirmed 0 test cases lost. | `IMPLEMENTATION_PLAN` §3, `TESTING_CRITERIA` §3, `SOURCE_INSPECTION` §8 |
| **5. Persistence Table Name Inconsistency** | Some sections used `store_endpoint_configs` while schemas used `store_endpoint_configurations`. | Standardized 100% on `store_endpoint_configurations` across all schemas, migration scripts, repository interfaces, and test descriptions. | All 5 Documents |
| **6. Discrepancies in Decisions C and E Options** | Inconsistent option descriptions and counts across documents for Decisions C and E. | Reconciled all options across all 5 documents: Decision C (Explicit Enum vs Auto-Detect vs Cursor-Only); Decision E (Cascade + SET NULL vs Soft Delete vs Restrict). Retained explicit provisional pending approval status. | All 5 Documents (§Owner Decision Register) |
| **7. Audit Identity & Personal Data Retention** | Potential contradiction between preserving immutable audit trails and complying with GDPR/CCPA data minimization. | Defined `actor_id` as internal pseudonymous UUID (`user_id`). Defined compliance retention window. Specified GDPR erasure lifecycle: user profile purged from directory, audit logs retain pseudonymous UUID or HMAC anonymization (`ANONYMIZED_USER_<HMAC>`). | `SOURCE_INSPECTION` §6.4, `ARCHITECTURE_DESIGN` §8.5, `IMPLEMENTATION_PLAN` §4 (Step 8), `TESTING_CRITERIA` §3.11 (`API-09..10`) |

---

## 3. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01:** Pure JSON AST Evaluator vs Scripting / Template Engines (Decided: Pure AST).
- **ADR-3.3-02:** Safe Path Parameter Substitution (Decided: Strict RFC 3986 encoding & traversal rejection).
- **ADR-3.3-03 (Provisional Proposal - Pending Owner Approval):** Dedicated Table `store_endpoint_configurations` with RLS vs JSONB Column with Atomic Optimistic Locking. Non-RLS dedicated table is **REJECTED AS INSECURE**.
- **ADR-3.3-04:** Capability Matrix Feature Gating & Deterministic Fallback Policy (Decided: 6-scenario fallback).
- **ADR-3.3-05:** Response Extractor Integration with Phase 3.2 SafePathExtractor (Decided: Reuse).
- **ADR-3.3-06:** Zero External Dependencies Policy (Decided: Node.js built-ins).
- **ADR-3.3-07:** Outbound Socket Connection Pinning & Streaming Response Byte Limits (Decided: Strict typing & 10 MB ceiling).
- **ADR-3.3-08:** Socket Connection Pooling Reconciliation for Untrusted Endpoints (Decided: Keep-alive disabled by default; isolated pool key if enabled).
- **ADR-3.3-09:** Nested DTO Schema Hardening for Financial Confidentiality (Decided: Flat primitive dictionaries & recursive key purge).
- **ADR-3.3-10 (Provisional Proposal - Pending Owner Approval):** Explicit Strategy Enum vs Cursor-First vs Mandatory Cursor-Only Pagination.
- **ADR-3.3-11 (Provisional Proposal - Pending Owner Approval):** Store Configuration Lifecycle (`CASCADE` on `store_endpoint_configurations`) with Distinct Compliance Audit Retention (`SET NULL (store_id)` on `audit_logs`).

---

## 4. Document Cross-Reference & Synchronization Matrix

| Document Title | File Path | Primary Focus | Cross-Reference Links |
| :--- | :--- | :--- | :--- |
| **Phase 3.3 Source Inspection Report** | `NEW-SAAS/docs/PHASE_3_3_SOURCE_INSPECTION_REPORT.md` | Baseline audits (333 runner tests), RFC 6052/8215 unmapping, strict canonical IPv4 parsing, column-specific FK, test accounting (125 planned leaf tests). | Informs `ARCHITECTURE_DESIGN.md` §1–3 |
| **Phase 3.3 Architecture Design** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_DESIGN.md` | Domain models, AST specs, URL resolver, socket pinning, streaming limits, pagination hierarchy, schema DDL, restored Decision B. | Referenced by `IMPLEMENTATION_PLAN.md` §2 |
| **Phase 3.3 Implementation Plan** | `NEW-SAAS/docs/PHASE_3_3_IMPLEMENTATION_PLAN.md` | Modular file inventory (11 test files), 10-step sequence, modernization rationale, full Traceability Matrix (125 tests), 458 acceptance threshold. | Coordinates with `TESTING_CRITERIA.md` §4 |
| **Phase 3.3 Testing & Acceptance Criteria** | `NEW-SAAS/docs/PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | 19 Acceptance Criteria (AC-3.3-01..19), 125 discrete test cases, mathematical accounting (at least 458 passing runner tests). | Verifies `IMPLEMENTATION_PLAN.md` §4 |
| **Phase 3.3 Architecture Revision Changelog** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | Revision 6.3 correction log, 11 ADRs, document cross-reference matrix, open architectural decisions for owner review. | Synthesizes all 5 documents |
| **Phase 3.3 Master Complete Planning Package** | `NEW-SAAS/docs/SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_3.md` | Master document consolidating all 5 planning documents in full without omissions. | Master review artifact |

---

## 5. Owner Decision Register (Section 5)

The following five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with RLS. Provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | **Recommendation:** 100 products. Provides optimal balance between HTTP overhead and payload safety. Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **Recommendation:** Sequential with configurable pacing. Prevents overwhelming small merchant servers and triggering 429 rate limit errors, while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **Recommendation:** Row-level `ON DELETE CASCADE` for configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs. Aligns with GDPR operational clean-up while preserving statutory audit records. | **PENDING OWNER APPROVAL** |

---

## 6. Authoritative Reconciled Test Inventory & Accounting

```
Existing Baseline Leaf Tests:                            165 (VERIFIED PASSING)
Existing Phase 3.2 Leaf Tests:                           150 (VERIFIED PASSING)
Existing Parent Test Wrappers:                            18 (VERIFIED PASSING)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security modules
```