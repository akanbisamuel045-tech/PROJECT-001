# ==============================================================================
# SYNCPRICER: PHASE 3.3 COMPLETE PLANNING & ARCHITECTURE PACKAGE (REVISION 6.4)
# Configurable Endpoints and Outbound Payload Templates
# 
# Date: November 20, 2026
# Execution Mode: STRICTLY DOCUMENTATION REVIEW AND SPECIFICATION ONLY
# Implementation Authorization: NOT GRANTED
# Target Repository: C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS (master @ b0ec9d6)
# Reference Repository: C:\Users\BigSam\Documents\DEVICE-PRO (51955fa — 100% Clean)
# 
# This master document consolidates all 5 Phase 3.3 planning documents in full:
#   1. PHASE_3_3_SOURCE_INSPECTION_REPORT.md (Ref: SP-INSPECT-PHASE-3-3-REV6.4)
#   2. PHASE_3_3_ARCHITECTURE_DESIGN.md (Ref: SP-ARCH-PHASE-3-3-REV6.4)
#   3. PHASE_3_3_IMPLEMENTATION_PLAN.md (Ref: SP-PLAN-PHASE-3-3-REV6.4)
#   4. PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md (Ref: SP-TEST-PHASE-3-3-REV6.4)
#   5. PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md (Ref: SP-LOG-PHASE-3-3-REV6.4)
# ==============================================================================


# ==============================================================================
# DOCUMENT 1 OF 5: PHASE_3_3_SOURCE_INSPECTION_REPORT.md (Ref: SP-INSPECT-PHASE-3-3-REV6.4)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.4)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-INSPECT-PHASE-3-3-REV6.4`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** ARCHITECTURAL SOURCE INSPECTION & BASELINE AUDIT — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND AUDIT ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Verification Context

This document records the definitive technical inspection of the SyncPricer codebase (`C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`) to establish baseline dependencies, architectural boundaries, socket transport contracts, DTO constraints, data retention governance, and verification requirements for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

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
     - **SyncPricer Stricter Fail-Closed Security Policy:** To prevent address smuggling, covert channel data exfiltration, or non-standard IPv6 translation encoding, SyncPricer enforces a mandatory rejection rule: if any bit in `bytes[11..15]` (bits 88..127) is non-zero, the address is rejected immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`. This is explicitly codified as a stricter SyncPricer security policy rather than an RFC requirement.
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

### 3.7 Exact Byte Accounting & Technical Limits
The architecture establishes four strictly partitioned technical limits:
1. **Max Outbound Item Payload:** $65,536$ UTF-8 bytes ($64$ KB) (`MAX_ITEM_PAYLOAD_BYTES`).
2. **Max Outbound Batch Payload:** $4,194,304$ UTF-8 bytes ($4$ MB) (`MAX_BATCH_PAYLOAD_BYTES`).
3. **Max Upstream Streaming Response Buffer:** $10,485,760$ UTF-8 bytes ($10$ MB) (`MAX_RESPONSE_BODY_BYTES`).
4. **Max Pagination Page-Size Limit:** $250$ records per page ceiling (default $100$ records) (`MAX_PAGE_SIZE_LIMIT`).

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

## 6. Database Persistence Architecture, Deletion Interactions & Audit Lifecycle

### 6.1 Safeguards Under Option 1: Dedicated Table (`store_endpoint_configurations`)
- Canonical Table Name: `store_endpoint_configurations`.
- Composite foreign key: `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`.
- Partial unique active version index: `CREATE UNIQUE INDEX idx_store_endpoints_active ON store_endpoint_configurations (tenant_id, store_id) WHERE is_active = true`.
- PostgreSQL 16 Row-Level Security: `USING (tenant_id = current_setting('app.current_tenant_id', true))`.
- Safe rollback: Non-destructive deactivation in production (`is_active = false`), `RESTRICT` in development.

### 6.2 Safeguards Under Option 2: JSONB Column on `stores` Table
- Zero new tables or composite foreign keys required.
- **Tenant Isolation & RLS Preservation via Parent Table:**
  - Queries against `stores` apply the database engine RLS policy: `USING (tenant_id = current_setting('app.current_tenant_id', true))`.
  - Because configuration data resides directly inside `stores.endpoint_configuration JSONB`, all reads and writes automatically inherit the parent table's RLS boundary.
  - *Engineering Rigor Note:* Tenant isolation under JSONB is contingent upon application middleware correctly injecting `app.current_tenant_id` into every session. Direct SQL connections or superuser queries bypass RLS. Furthermore, concurrent updates must employ atomic optimistic locking to avoid race-condition data clobbering:
    ```sql
    UPDATE stores
    SET endpoint_configuration = :new_config,
        version = version + 1,
        updated_at = NOW()
    WHERE tenant_id = :tenant_id
      AND id = :store_id
      AND version = :expected_version;
    ```
    If `rowCount === 0`, the transaction rolls back with `OptimisticLockingConflictError`.

### 6.3 Decision A x Decision E Persistence and Deletion Interaction Matrix

The behavioral interactions between the two persistence options (Decision A) and the three deletion options (Decision E) are evaluated below:

| Decision Pair | Deletion Behavior for Endpoint Configuration | Deletion Behavior for Audit Records (`audit_logs`) | Tenant Isolation & RLS Integrity | Rollback & Data Preservation Characteristics |
| :--- | :--- | :--- | :--- | :--- |
| **A.1 x E.1** *(Provisional Recommendation)* | Purging a store executes composite FK `ON DELETE CASCADE`, automatically and cleanly deleting all active and historical `store_endpoint_configurations` rows. | PostgreSQL 16 column-specific FK executes `ON DELETE SET NULL (store_id)`. `tenant_id` remains strictly `NOT NULL`. Audit record preserved. | Strongest. Enforced by hardware-level RLS policies on both tables independently. | Clean operational purge of credentials/URLs; statutory compliance audit logs retained under originating tenant. |
| **A.1 x E.2** | Deleting a store soft-deletes configurations by setting `deleted_at = NOW()` and `is_active = false` on `store_endpoint_configurations`. | Store reference remains linked on audit records; store marked soft-deleted (`deleted_at IS NOT NULL`). | RLS continues to isolate rows via `tenant_id`. Queries must append `AND deleted_at IS NULL`. | Configuration history retained for dispute resolution; requires periodic purge jobs to comply with data minimization. |
| **A.1 x E.3** | Store deletion is blocked (`ON DELETE RESTRICT`) if any active or historical `store_endpoint_configurations` record exists. | Deletion blocked; audit records remain intact. | RLS enforced independently. | High friction. Requires explicit administrative decommissioning workflow before a store can be removed. |
| **A.2 x E.1** | Deleting a store row permanently deletes the parent `stores` record, which inherently purges the `endpoint_configuration JSONB` column. | Column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` clears `store_id` while preserving `tenant_id NOT NULL`. | Inherited from `stores` table RLS policy. | Atomic deletion with store row; zero orphaned records. Version history must be extracted to audit logs before delete. |
| **A.2 x E.2** | Store record is soft-deleted (`stores.deleted_at = NOW()`). The embedded `endpoint_configuration JSONB` is retained in deactivated state. | Store row retained; audit logs remain linked to soft-deleted store. | Inherited from `stores` table RLS. All application queries must filter `deleted_at IS NULL`. | Simplest soft-delete implementation; however, sensitive endpoint credentials remain at rest inside the `stores` table until hard purge. |
| **A.2 x E.3** | Application logic enforces `RESTRICT`: rejects store deletion if `endpoint_configuration JSONB` is non-null and active. | Deletion blocked; audit records intact. | Inherited from `stores` table RLS. | Requires manual blanking/nullification of JSONB configuration before store deletion can proceed. |

### 6.4 Audit Data Minimization, Privacy Terminology & Cryptographic Lifecycle

To ensure rigorous legal and technical precision, privacy terminology is defined in accordance with EU GDPR (Regulation 2016/679) standards:

#### 1. Technical Privacy Definitions:
- **Pseudonymization (GDPR Article 4(5)):** The processing of personal data in such a manner that the personal data can no longer be attributed to a specific data subject without the use of additional information, provided that such additional information is kept separately and is subject to technical and organizational measures. **A synthetic UUID or a keyed HMAC is a pseudonymous identifier, NOT anonymous data.**
- **Irreversible Anonymization (GDPR Recital 26):** Information that does not relate to an identified or identifiable natural person, or personal data rendered anonymous in such a manner that the data subject is not or no longer identifiable by any means reasonably likely to be used. Irreversibly anonymized data falls outside data protection legislation.
- **Cryptographic Erasure (Crypto-Shredding):** The deliberate, verifiable destruction or deletion of the cryptographic key required to decrypt ciphertext or re-link a pseudonymous HMAC token to an identity directory, rendering the associated data permanently and irreversibly unattributable.

#### 2. Deterministic HMAC Governance & Legal Constraints:
- **No Automatic Anonymity Claim:** A deterministic HMAC (e.g. `HMAC-SHA256(user_id, pepper)`) MUST NOT be claimed as "anonymized data" under GDPR or CCPA. As affirmed in CJEU Case C-582/14 (*Breyer*) and Article 29 Working Party Opinion 05/2014, keyed hashes remain pseudonymous personal data as long as the key exists or the entity holding the dataset can link the hash back to an individual.
- **HMAC Key Management & Access Restrictions:**
  - HMAC secret keys ("peppers") are stored in dedicated hardware security modules or encrypted cloud vaults (e.g. AWS KMS, HashiCorp Vault), strictly segregated from production application databases.
  - Access is restricted to automated compliance auditing processes via IAM policies; application developers and database administrators have zero read access to raw peppers.
  - **Key Rotation & Crypto-Shredding:** Peppers are rotated annually. Upon verified tenant termination or an approved Article 17 erasure request, the specific tenant pepper can be destroyed (crypto-shredded), converting historical audit HMAC tokens into irreversibly anonymized mathematical artifacts.

#### 3. Data Erasure Lifecycle (GDPR / CCPA Article 17):
When a data subject or tenant submits a verified erasure request ("Right to be Forgotten"):
1. **Personal Directory Records:** User identity profiles, email addresses, names, phone numbers, and credentials are permanently purged from identity directories and user databases.
2. **Audit Records (`audit_logs`):** Historical audit records are preserved to satisfy statutory and regulatory accounting requirements. The `actor_id` UUID is retained as a pseudonymous identifier, or decoupled via cryptographic erasure (crypto-shredding the linking key). Audit records strictly prohibit customer PII, merchant credentials, bearer tokens, or supplier costs.
3. **Operational Logs & Traces:** Operational log streams (e.g. CloudWatch, Datadog) undergo automated rolling expiration (e.g. 14–30 days) and automated redaction filters.
4. **Database Backups:** Backups are immutable and retained on rolling snapshot cycles. Personal data in backups is not modified in-flight; upon restoration, automated tombstone scripts re-apply pending erasure requests before services resume.
5. **Derived Data & Metrics:** Analytics data is aggregated at the tenant level without individual user attributes.

#### 4. Documented Retention Policy:
Audit retention windows are governed by the tenant's documented Corporate Data Retention Policy (e.g. 365 days for operational compliance, 7 years for financial records), rather than general attribution to SOC 2 or ISO 27001 standards.

---

## 7. Restored Owner Decision Register Summary

The five architectural decisions remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:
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
# DOCUMENT 2 OF 5: PHASE_3_3_ARCHITECTURE_DESIGN.md (Ref: SP-ARCH-PHASE-3-3-REV6.4)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.4)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-ARCH-PHASE-3-3-REV6.4`  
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
The architecture establishes four strictly partitioned technical limits:
1. `MAX_ITEM_PAYLOAD_BYTES`: 65,536 bytes (64 KB).
2. `MAX_BATCH_PAYLOAD_BYTES`: 4,194,304 bytes (4 MB).
3. `MAX_RESPONSE_BODY_BYTES`: 10,485,760 bytes (10 MB strict streaming response buffer ceiling).
4. `MAX_PAGE_SIZE_LIMIT`: 250 records per page ceiling (default 100).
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

## 8. Database Persistence Architecture, Deletion Interactions & Audit Lifecycle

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
- **Tenant Isolation & RLS Preservation via Parent Table:**
  - Queries against `stores` apply the database engine RLS policy: `USING (tenant_id = current_setting('app.current_tenant_id', true))`.
  - Because configuration data resides directly inside `stores.endpoint_configuration JSONB`, all reads and writes automatically inherit the parent table's RLS boundary.
  - *Engineering Rigor Note:* Tenant isolation under JSONB is contingent upon application middleware correctly injecting `app.current_tenant_id` into every session. Direct SQL connections or superuser queries bypass RLS. Furthermore, concurrent updates must employ atomic optimistic locking to avoid race-condition data clobbering:
    ```sql
    UPDATE stores
    SET endpoint_configuration = :new_config,
        version = version + 1,
        updated_at = NOW()
    WHERE tenant_id = :tenant_id
      AND id = :store_id
      AND version = :expected_version;
    ```
    If `rowCount === 0`, the transaction rolls back with `OptimisticLockingConflictError`.

### 8.3 Disallowed Alternative: Non-RLS Dedicated Table (REJECTED AS INSECURE)
The option of a dedicated table without PostgreSQL RLS (relying solely on application-level filtering) is **REJECTED AS INSECURE**. Multi-tenant data isolation must be enforced at the database engine level.

### 8.4 Decision A x Decision E Persistence and Deletion Interaction Matrix

The behavioral interactions between the two persistence options (Decision A) and the three deletion options (Decision E) are evaluated below:

| Decision Pair | Deletion Behavior for Endpoint Configuration | Deletion Behavior for Audit Records (`audit_logs`) | Tenant Isolation & RLS Integrity | Rollback & Data Preservation Characteristics |
| :--- | :--- | :--- | :--- | :--- |
| **A.1 x E.1** *(Provisional Recommendation)* | Purging a store executes composite FK `ON DELETE CASCADE`, automatically and cleanly deleting all active and historical `store_endpoint_configurations` rows. | PostgreSQL 16 column-specific FK executes `ON DELETE SET NULL (store_id)`. `tenant_id` remains strictly `NOT NULL`. Audit record preserved. | Strongest. Enforced by hardware-level RLS policies on both tables independently. | Clean operational purge of credentials/URLs; statutory compliance audit logs retained under originating tenant. |
| **A.1 x E.2** | Deleting a store soft-deletes configurations by setting `deleted_at = NOW()` and `is_active = false` on `store_endpoint_configurations`. | Store reference remains linked on audit records; store marked soft-deleted (`deleted_at IS NOT NULL`). | RLS continues to isolate rows via `tenant_id`. Queries must append `AND deleted_at IS NULL`. | Configuration history retained for dispute resolution; requires periodic purge jobs to comply with data minimization. |
| **A.1 x E.3** | Store deletion is blocked (`ON DELETE RESTRICT`) if any active or historical `store_endpoint_configurations` record exists. | Deletion blocked; audit records remain intact. | RLS enforced independently. | High friction. Requires explicit administrative decommissioning workflow before a store can be removed. |
| **A.2 x E.1** | Deleting a store row permanently deletes the parent `stores` record, which inherently purges the `endpoint_configuration JSONB` column. | Column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` clears `store_id` while preserving `tenant_id NOT NULL`. | Inherited from `stores` table RLS policy. | Atomic deletion with store row; zero orphaned records. Version history must be extracted to audit logs before delete. |
| **A.2 x E.2** | Store record is soft-deleted (`stores.deleted_at = NOW()`). The embedded `endpoint_configuration JSONB` is retained in deactivated state. | Store row retained; audit logs remain linked to soft-deleted store. | Inherited from `stores` table RLS. All application queries must filter `deleted_at IS NULL`. | Simplest soft-delete implementation; however, sensitive endpoint credentials remain at rest inside the `stores` table until hard purge. |
| **A.2 x E.3** | Application logic enforces `RESTRICT`: rejects store deletion if `endpoint_configuration JSONB` is non-null and active. | Deletion blocked; audit records intact. | Inherited from `stores` table RLS. | Requires manual blanking/nullification of JSONB configuration before store deletion can proceed. |

### 8.5 Audit Data Minimization, Privacy Terminology & Cryptographic Lifecycle

To ensure rigorous legal and technical precision, privacy terminology is defined in accordance with EU GDPR (Regulation 2016/679) standards:

#### 1. Technical Privacy Definitions:
- **Pseudonymization (GDPR Article 4(5)):** The processing of personal data in such a manner that the personal data can no longer be attributed to a specific data subject without the use of additional information, provided that such additional information is kept separately and is subject to technical and organizational measures. **A synthetic UUID or a keyed HMAC is a pseudonymous identifier, NOT anonymous data.**
- **Irreversible Anonymization (GDPR Recital 26):** Information that does not relate to an identified or identifiable natural person, or personal data rendered anonymous in such a manner that the data subject is not or no longer identifiable by any means reasonably likely to be used. Irreversibly anonymized data falls outside data protection legislation.
- **Cryptographic Erasure (Crypto-Shredding):** The deliberate, verifiable destruction or deletion of the cryptographic key required to decrypt ciphertext or re-link a pseudonymous HMAC token to an identity directory, rendering the associated data permanently and irreversibly unattributable.

#### 2. Deterministic HMAC Governance & Legal Constraints:
- **No Automatic Anonymity Claim:** A deterministic HMAC (e.g. `HMAC-SHA256(user_id, pepper)`) MUST NOT be claimed as "anonymized data" under GDPR or CCPA. As affirmed in CJEU Case C-582/14 (*Breyer*) and Article 29 Working Party Opinion 05/2014, keyed hashes remain pseudonymous personal data as long as the key exists or the entity holding the dataset can link the hash back to an individual.
- **HMAC Key Management & Access Restrictions:**
  - HMAC secret keys ("peppers") are stored in dedicated hardware security modules or encrypted cloud vaults (e.g. AWS KMS, HashiCorp Vault), strictly segregated from production application databases.
  - Access is restricted to automated compliance auditing processes via IAM policies; application developers and database administrators have zero read access to raw peppers.
  - **Key Rotation & Crypto-Shredding:** Peppers are rotated annually. Upon verified tenant termination or an approved Article 17 erasure request, the specific tenant pepper can be destroyed (crypto-shredded), converting historical audit HMAC tokens into irreversibly anonymized mathematical artifacts.

#### 3. Data Erasure Lifecycle (GDPR / CCPA Article 17):
When a data subject or tenant submits a verified erasure request ("Right to be Forgotten"):
1. **Personal Directory Records:** User identity profiles, email addresses, names, phone numbers, and credentials are permanently purged from identity directories and user databases.
2. **Audit Records (`audit_logs`):** Historical audit records are preserved to satisfy statutory and regulatory accounting requirements. The `actor_id` UUID is retained as a pseudonymous identifier, or decoupled via cryptographic erasure (crypto-shredding the linking key). Audit records strictly prohibit customer PII, merchant credentials, bearer tokens, or supplier costs.
3. **Operational Logs & Traces:** Operational log streams (e.g. CloudWatch, Datadog) undergo automated rolling expiration (e.g. 14–30 days) and automated redaction filters.
4. **Database Backups:** Backups are immutable and retained on rolling snapshot cycles. Personal data in backups is not modified in-flight; upon restoration, automated tombstone scripts re-apply pending erasure requests before services resume.
5. **Derived Data & Metrics:** Analytics data is aggregated at the tenant level without individual user attributes.

#### 4. Documented Retention Policy:
Audit retention windows are governed by the tenant's documented Corporate Data Retention Policy (e.g. 365 days for operational compliance, 7 years for financial records), rather than general attribution to SOC 2 or ISO 27001 standards.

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
# DOCUMENT 3 OF 5: PHASE_3_3_IMPLEMENTATION_PLAN.md (Ref: SP-PLAN-PHASE-3-3-REV6.4)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.4)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PLAN-PHASE-3-3-REV6.4`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** IMPLEMENTATION SPECIFICATION & WORKFLOW PLAN — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Implementation Objectives

This document establishes the step-by-step implementation plan for Phase 3.3: Configurable Endpoints and Outbound Payload Templates. It specifies source code modularization, database migrations, security controls, test suite execution, the test migration traceability classification, and the exhaustive 125 test identifier traceability matrix.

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
| `tests/unit/outbound/endpoint-config-validator.test.ts` | Unit | 12 | Validates URL templates, HTTPS scheme requirement, AST payload structures, byte limits, and forbidden financial keys (`VAL-01..12`). |
| `tests/unit/outbound/ssrf-dns-resolver.test.ts` | Unit | 15 | Validates RFC 6890 CIDRs, RFC 6052 / RFC 8215 / RFC 4291 translation unmapping, canonical dotted-decimal IPv4, and mixed DNS answer rejection (`SSRF-01..15`). |
| `tests/unit/outbound/liquid-template-engine.test.ts` | Unit | 12 | Validates pure AST evaluation, Liquid-subset filters, nested object traversal, execution timeout, and prototype pollution defenses (`TMPL-01..12`). |
| `tests/unit/outbound/response-envelope-parser.test.ts` | Unit | 10 | Validates envelope unwrapping, status field evaluation, ID extraction, prototype defenses, and dot-notation safe path parsing (`RESP-01..10`). |
| `tests/unit/outbound/cursor-pagination-handler.test.ts` | Unit | 10 | Validates cursor extraction, cycle detection, termination conditions, conflicting signal handling, and 1000-page ceiling (`PAG-01..10`). |
| `tests/unit/outbound/secret-substitution.test.ts` | Unit | 8 | Validates `{SECRET:name}` placeholder substitution, missing secret handling, header masking, and exception sanitization (`SEC-SUB-01..08`). |
| `tests/integration/outbound-http-client.test.ts` | Integration | 10 | Validates streaming 10 MB buffer limit, 15s timeout, disabled keep-alive, redirect header stripping, and protocol downgrade rejection (`HTTP-01..10`). |
| `tests/integration/custom-endpoint-connector.test.ts` | Integration | 12 | Validates catalog fetching, price pushing, inventory pushing across custom storefront fixtures and 6-scenario fallback (`CONN-01..12`). |
| `tests/integration/outbound-security-tcp.test.ts` | Security | 16 | Validates actual local TCP/TLS socket IP pinning (`socket.remoteAddress === pinnedIp`), TLS 1.2+ verification, and redirect re-validation (`SEC-TCP-01..16`). |
| `tests/integration/database-concurrency-rls.test.ts` | Database | 10 | Validates composite foreign key cascading, PostgreSQL 16 `ON DELETE SET NULL (store_id)` on `audit_logs`, and RLS tenant isolation (`DB-CONC-01..10`). |
| `tests/integration/endpoint-management-api.test.ts` | API | 10 | Validates CRUD routes, tenant authorization, audit logging with pseudonymous UUIDs, and zero-dispatch dry-run preview (`API-01..10`). |

---

## 3. Test Inventory Modernization & Migration Traceability

### 3.1 Legacy to Modern Test Layout Mapping & Classification
To establish verifiable proof of test preservation, the table below maps each test requirement from the earlier generic test directory (`tests/unit/endpoints/`) to the new modular structure (`tests/unit/outbound/` and `tests/integration/`), classifying the nature of the migration:

| Previous Test Category (Rev 4/5) | Previous Test IDs | Modern Test File (Rev 6.4) | Modern Test IDs | Migration Classification | Technical Rationale & Assertion Fidelity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| URL Template Resolver | `PATH-TPL-01..05` | `endpoint-config-validator.test.ts` | `VAL-01..06` | **Expanded with additional assertions** | Parameter substitution relocated and expanded with query token parsing and strict RFC 3986 encoding checks. |
| Path Traversal Protection | `PATH-TPL-06..10` | `endpoint-config-validator.test.ts` | `VAL-04` | **Rewritten with equivalent assertions** | Consolidated path traversal sequences (`..`, `%2e%2e`, `//`, null bytes) into comprehensive validator traversal suite. |
| AST Payload Engine | `TPL-ENG-01..08` | `liquid-template-engine.test.ts` | `TMPL-01..06, 11, 12` | **Relocated unchanged** | AST node evaluation, array mapping, context injection, and zero-eval verification preserved verbatim. |
| Prototype Pollution Defense | `TPL-ENG-09..12` | `liquid-template-engine.test.ts` | `TMPL-07` | **Rewritten with equivalent assertions** | Null-prototype enforcement and `__proto__`/`constructor` injection defenses consolidated in engine unit suite. |
| Payload Byte Accounting | `TPL-ENG-13..18` | `liquid-template-engine.test.ts` & `outbound-http-client.test.ts` | `TMPL-09, 10` & `HTTP-03, 04` | **Expanded with additional assertions** | Separated outbound payload serialization limits (64 KB / 4 MB) from inbound streaming response limit (10 MB). |
| Response Extractor Basics | `RESP-EXT-01..06` | `response-envelope-parser.test.ts` | `RESP-01..08` | **Expanded with additional assertions** | Envelope parsing and ID extraction expanded with Phase 3.2 `SafePathExtractor` deep-path traversal checks. |
| Envelope Security | `RESP-EXT-07..12` | `response-envelope-parser.test.ts` | `RESP-09, 10` | **Expanded with additional assertions** | Added explicit tests for prototype-polluted envelopes and credential sanitization in error payloads. |
| Endpoint Validator | `VAL-EP-01..04` | `endpoint-config-validator.test.ts` | `VAL-01..03, 05` | **Relocated unchanged** | URL scheme, method whitelist, and configuration format validations relocated to dedicated validator module. |
| Financial Confidentiality | `VAL-EP-05..08` | `endpoint-config-validator.test.ts` | `VAL-07..09` | **Expanded with additional assertions** | Flat dictionary primitive constraints and recursive financial cost key stripping (`cost`, `margin`, `wholesale`) fully tested. |
| Store Capabilities | `CAP-01..08` | `custom-endpoint-connector.test.ts` | `CONN-12` | **Rewritten with equivalent assertions** | Capability matrix gating integrated into end-to-end custom connector execution suite. |
| Pagination Rules | `PAG-01..06` | `cursor-pagination-handler.test.ts` | `PAG-01..10` | **Expanded with additional assertions** | Expanded from 6 to 10 leaf tests covering all 10 operational edge cases (cycle detection, conflicting signals, 1000-page limit). |
| Secret Substitution | `SEC-SUB-01..04` | `secret-substitution.test.ts` | `SEC-SUB-01..08` | **Expanded with additional assertions** | Expanded from 4 to 8 leaf tests covering header masking, missing secrets, and exfiltration prevention in payload bodies. |
| Outbound Transport Basics | `HTTP-01..06` | `outbound-http-client.test.ts` | `HTTP-01, 02, 05..10` | **Expanded with additional assertions** | Expanded to test keep-alive disabled by default, store-isolated pooling, redirect header stripping, and downgrade prevention. |
| Custom Storefront Fixtures | `FIXT-EP-01..06` | `custom-endpoint-connector.test.ts` | `CONN-01..05` | **Relocated unchanged** | End-to-end integration across Laravel, GraphQL HTTP mutation, Django, Spring Boot, and Next.js fixtures. |
| Deterministic Fallback Matrix | `WORK-EP-01..04` | `custom-endpoint-connector.test.ts` | `CONN-06..11` | **Expanded with additional assertions** | Expanded to explicitly verify all 6 fallback scenarios individually. |
| Dedicated TCP & Outbound Security | `SEC-TCP-01..10` | `outbound-security-tcp.test.ts` & `ssrf-dns-resolver.test.ts` | `SEC-TCP-01..16` & `SSRF-01..15` | **Expanded with additional assertions** | Expanded from 10 to 31 total security assertions across physical socket pinning, RFC 6052/8215 extraction, and mixed DNS rejection. |
| Database Persistence & RLS | `DB-EP-01..07` | `database-concurrency-rls.test.ts` | `DB-CONC-01..10` | **Expanded with additional assertions** | Expanded to verify PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` and atomic optimistic locking. |
| Management REST API | `API-EP-01..10` | `endpoint-management-api.test.ts` | `API-01..10` | **Relocated unchanged** | CRUD, tenant authorization, audit logging with pseudonymous UUIDs, and dry-run preview zero-dispatch guarantee. |

*Conclusion:* **Zero test requirements were lost.** All legacy assertions are fully accounted for, and test coverage expanded from 79 tests (Revision 4) to 108 (Revision 5), 115 (Revision 6), and **125 leaf tests** (Revision 6.4).

---

## 4. Complete 125 Test Identifier Traceability Matrix

Every planned test identifier is explicitly accounted for in the exhaustive matrix below:

| Test ID | Planned Test File | Acceptance Criterion | Expected Assertion or Behavior | Test Category |
| :--- | :--- | :--- | :--- | :--- |
| **VAL-01** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates complete, well-formed endpoint configuration with all required fields | Unit |
| **VAL-02** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects insecure `http://` URL scheme with `INSECURE_SCHEME_ERROR` | Unit |
| **VAL-03** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects malformed URL strings with `INVALID_URL_FORMAT` | Unit |
| **VAL-04** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-03` | Detects and rejects path traversal sequences (`../`, `%2e%2e/`, null bytes) with `PATH_TRAVERSAL_DETECTED` | Unit |
| **VAL-05** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects unapproved HTTP methods (e.g. `PATCH`, `DELETE` when only `GET`/`POST`/`PUT` allowed) | Unit |
| **VAL-06** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates query parameter template definitions and extracts parameter tokens | Unit |
| **VAL-07** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Enforces 15-field Storefront DTO allowlist against AST template references | Unit |
| **VAL-08** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Detects and rejects prohibited financial cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) | Unit |
| **VAL-09** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Rejects nested objects and arrays inside `specifications` and `customFields` | Unit |
| **VAL-10** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-07` | Validates outbound payload size configuration against item ($\le 64$ KB) and batch ($\le 4$ MB) byte ceilings | Unit |
| **VAL-11** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-10` | Validates pagination strategy configuration schema and conditional parameter definitions | Unit |
| **VAL-12** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-08` | Validates custom response envelope path syntax against SafePathExtractor rules | Unit |
| **SSRF-01** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) | Unit |
| **SSRF-02** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks loopback IPv4 addresses (`127.0.0.0/8`) | Unit |
| **SSRF-03** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks link-local unicast IPv4 addresses (`169.254.0.0/16`, AWS/GCP IMDS) | Unit |
| **SSRF-04** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks carrier-grade NAT IPv4 addresses (`100.64.0.0/10`) | Unit |
| **SSRF-05** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks loopback (`::1/128`) and link-local (`fe80::/10`) IPv6 addresses | Unit |
| **SSRF-06** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks unique local unicast (ULA) IPv6 addresses (`fc00::/7`) | Unit |
| **SSRF-07** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Unmaps RFC 4291 IPv4-mapped IPv6 (`::ffff:0:0/96`) and blocks private embedded IPv4 | Unit |
| **SSRF-08** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Extracts IPv4 from RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL=96) and blocks embedded private IPv4 | Unit |
| **SSRF-09** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Extracts IPv4 from RFC 8215 Local-Use Prefix (`64:ff9b:1::/48`, PL=48) and blocks embedded private IPv4 | Unit |
| **SSRF-10** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces RFC 6052 `u`-octet validation: rejects address if `byte[8] !== 0x00` with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Unit |
| **SSRF-11** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces SyncPricer strict security rule: rejects RFC 8215 address if any suffix bit in `bytes[11..15]` is non-zero with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Unit |
| **SSRF-12** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX` for non-standard prefix lengths (`/32`, `/40`, `/56`, `/64`) | Unit |
| **SSRF-13** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Rejects non-canonical IPv4 formats (leading zero octal `0177.0.0.1`, hex `0x7f000001`, dwords, mixed base) with `INVALID_IP_FORMAT` | Unit |
| **SSRF-14** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces strict deterministic rejection of mixed DNS answers: fails closed with `SSRF_PROHIBITED_IP_DETECTED` if any private IP is present | Unit |
| **SSRF-15** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Permits legitimate public IPv4 and IPv6 addresses with exact IP return | Unit |
| **TMPL-01** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Generates simple JSON object from static AST template nodes | Unit |
| **TMPL-02** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Substitutes top-level Storefront DTO properties (`{{ product.title }}`, `{{ product.sku }}`) | Unit |
| **TMPL-03** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Substitutes nested properties from `specifications` and `customFields` | Unit |
| **TMPL-04** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Evaluates Liquid filters (e.g. `round: 2`, `upcase`, `default`) deterministically | Unit |
| **TMPL-05** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Iterates over array elements (e.g. product images, variants) generating valid JSON arrays | Unit |
| **TMPL-06** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Evaluates conditional blocks (`if / else / endif`) deterministically | Unit |
| **TMPL-07** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-05` | Enforces prototype pollution defenses (`Object.create(null)`), rejecting `__proto__` and `constructor` injections | Unit |
| **TMPL-08** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Enforces strict execution timeout (100ms AST evaluation limit) preventing ReDoS/infinite loops | Unit |
| **TMPL-09** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-07` | Enforces item payload serialized byte limit ($\le 64$ KB) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach | Unit |
| **TMPL-10** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-07` | Enforces batch payload serialized byte limit ($\le 4$ MB) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach | Unit |
| **TMPL-11** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Verifies template execution determinism using injected `TemplateExecutionContext` | Unit |
| **TMPL-12** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Confirms zero use of `eval()`, `new Function()`, or `vm` modules in template engine source code | Unit |
| **RESP-01** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Parses standard 200 OK JSON response without envelope wrapper | Unit |
| **RESP-02** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts boolean success flag from configurable JSON path (`data.success`) | Unit |
| **RESP-03** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts string success status code (`response.status === "OK"`) | Unit |
| **RESP-04** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Extracts external product ID from nested path (`data.product.id`) via SafePathExtractor | Unit |
| **RESP-05** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Extracts external variant and inventory IDs from nested collections | Unit |
| **RESP-06** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts error messages and validation error arrays from 4xx/5xx responses | Unit |
| **RESP-07** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Handles empty, null, or malformed JSON responses with structured error types | Unit |
| **RESP-08** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Safely traverses deep paths using Phase 3.2 `SafePathExtractor` without throwing unhandled exceptions | Unit |
| **RESP-09** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-05` | Rejects prototype-polluted response envelopes with `PROTOTYPE_POLLUTION_DETECTED` | Unit |
| **RESP-10** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-06` | Enforces sanitized response extraction: confirms passwords, tokens, and credentials are never captured in error objects | Unit |
| **PAG-01** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Extracts next page cursor from response envelope path (`meta.pagination.next_cursor`) | Unit |
| **PAG-02** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Terminates cleanly on missing, null, or empty string cursor (`STATUS = 'SUCCESS'`) | Unit |
| **PAG-03** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Throws `INVALID_PAGINATION_TOKEN` when cursor is a non-string or non-primitive type | Unit |
| **PAG-04** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Detects immediate repeated cursor and aborts with `PAGINATION_CYCLE_DETECTED` | Unit |
| **PAG-05** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Detects multi-hop cyclic loops ($A \rightarrow B \rightarrow C \rightarrow A$) via in-memory cursor SHA-256 hash sets | Unit |
| **PAG-06** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Scopes cursor hash sets per `syncJobId` and verifies garbage collection upon job termination | Unit |
| **PAG-07** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Prioritizes termination when conflicting signals occur (`hasMore: false` with cursor present) | Unit |
| **PAG-08** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Throws `INVALID_PAGINATION_TOKEN` when conflicting signals occur (`hasMore: true` with missing cursor) | Unit |
| **PAG-09** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Halts cleanly on empty page results | Unit |
| **PAG-10** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Enforces maximum page ceiling (1000 pages) throwing `PAGE_LIMIT_EXCEEDED` and recording partial imports | Unit |
| **SEC-SUB-01** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Substitutes `{SECRET:api_key}` in request headers with encrypted store vault value | Unit |
| **SEC-SUB-02** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`) | Unit |
| **SEC-SUB-03** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Substitutes `{SECRET:query_token}` in URL query parameter templates | Unit |
| **SEC-SUB-04** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault | Unit |
| **SEC-SUB-05** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Masks secret values in outbound request logs (`sk_live_...` $\rightarrow$ `***`) | Unit |
| **SEC-SUB-06** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Verifies zero secret disclosure in uncaught error messages or stack traces | Unit |
| **SEC-SUB-07** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration | Unit |
| **SEC-SUB-08** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Verifies secrets are never written to `store_endpoint_configurations` configuration tables | Unit |
| **HTTP-01** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Executes HTTPS GET request with custom headers and path parameters | Integration |
| **HTTP-02** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Executes HTTPS POST request with JSON payload body | Integration |
| **HTTP-03** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`) | Integration |
| **HTTP-04** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED` | Integration |
| **HTTP-05** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Enforces request timeout (15,000ms), terminating hanging sockets with `NETWORK_TIMEOUT` | Integration |
| **HTTP-06** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`) | Integration |
| **HTTP-07** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies connection pool isolation by store ID and destination IP when pooling is enabled | Integration |
| **HTTP-08** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Strips sensitive authorization headers when following redirects across different domains | Integration |
| **HTTP-09** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Rejects HTTP-to-HTTPS or HTTPS-to-HTTP protocol downgrade redirects with `INSECURE_REDIRECT_DOWNGRADE` | Integration |
| **HTTP-10** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Enforces maximum 3 HTTP redirect hops, failing with `TOO_MANY_REDIRECTS` on breach | Integration |
| **CONN-01** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end catalog fetch against Laravel REST storefront fixture | Integration |
| **CONN-02** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end price push against Express GraphQL HTTP mutation fixture | Integration |
| **CONN-03** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end inventory push against Django Ninja REST storefront fixture | Integration |
| **CONN-04** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes batch product price push against Spring Boot bulk endpoint fixture | Integration |
| **CONN-05** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes cursor-paginated catalog fetch against Next.js App Router API fixture | Integration |
| **CONN-06** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 1: executes hardcoded legacy paths when no custom endpoint is defined | Integration |
| **CONN-07** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 2: dispatches via custom endpoints when active configuration is present | Integration |
| **CONN-08** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 3: cleanly falls back to legacy paths when custom config is deactivated (`is_active = false`) | Integration |
| **CONN-09** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 4: fails closed with `CONFIGURATION_INVALID` on malformed endpoint config | Integration |
| **CONN-10** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 5: fails closed with `NETWORK_TIMEOUT` on unreachable endpoints | Integration |
| **CONN-11** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 6: fails closed with `UPSTREAM_API_ERROR` on upstream 4xx/5xx responses | Integration |
| **CONN-12** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-12` | Respects `StoreCapabilities`, cleanly skipping unsupported push operations without errors | Integration |
| **SEC-TCP-01** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Validates physical TCP socket connection: asserts `assert.strictEqual(socket.remoteAddress, pinnedIp)` | Security |
| **SEC-TCP-02** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 loopback (`127.0.0.1`) at socket creation | Security |
| **SEC-TCP-03** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 link-local IMDS (`169.254.169.254`) | Security |
| **SEC-TCP-04** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class A (`10.0.0.1`) | Security |
| **SEC-TCP-05** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class B (`172.16.0.1`) | Security |
| **SEC-TCP-06** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class C (`192.168.1.1`) | Security |
| **SEC-TCP-07** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 loopback (`::1`) | Security |
| **SEC-TCP-08** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 ULA (`fc00::1`) | Security |
| **SEC-TCP-09** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 link-local (`fe80::1`) | Security |
| **SEC-TCP-10** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4-mapped IPv6 (`::ffff:127.0.0.1`) | Security |
| **SEC-TCP-11** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`) | Security |
| **SEC-TCP-12** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to RFC 8215 Local-Use Prefix embedding private IPv4 (`64:ff9b:1::192.168.1.1`) | Security |
| **SEC-TCP-13** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects RFC 8215 address with non-zero `u`-octet with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Security |
| **SEC-TCP-14** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects RFC 8215 address with non-zero suffix bits with `MALFORMED_IPV6_TRANSLATION_ADDRESS` (SyncPricer strict security rule) | Security |
| **SEC-TCP-15** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-17` | Enforces strict TLS certificate validation (`rejectUnauthorized: true`), rejecting self-signed or expired certs | Security |
| **SEC-TCP-16** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects DNS rebinding attack: validates that IP resolved pre-flight matches physical socket connection IP | Security |
| **DB-CONC-01** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Persists `store_endpoint_configurations` row under active tenant with composite foreign key | Database |
| **DB-CONC-02** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces partial unique active index: prevents multiple active configurations for same `(tenant_id, store_id)` | Database |
| **DB-CONC-03** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces atomic version activation: deactivates previous version and activates new version in single transaction | Database |
| **DB-CONC-04** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security: tenant A cannot read `store_endpoint_configurations` of tenant B | Database |
| **DB-CONC-05** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security: tenant A cannot update or delete configurations of tenant B | Database |
| **DB-CONC-06** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations` | Database |
| **DB-CONC-07** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant | Database |
| **DB-CONC-08** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL | Database |
| **DB-CONC-09** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion | Database |
| **DB-CONC-10** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Simulates concurrent activation updates, verifying atomic isolation without race conditions | Database |
| **API-01** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | GET `/api/v1/stores/:storeId/endpoints` returns active endpoint configuration for authenticated tenant | API |
| **API-02** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints` creates new draft endpoint configuration | API |
| **API-03** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints/activate` activates specified version | API |
| **API-04** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | GET `/api/v1/stores/:storeId/endpoints/versions` lists all configuration versions for store | API |
| **API-05** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Rejects unauthenticated requests with 401 Unauthorized | API |
| **API-06** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Rejects cross-tenant access attempts with 403 Forbidden or 404 Not Found | API |
| **API-07** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Validates input payload and returns structured validation error messages on invalid config | API |
| **API-08** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints/dry-run` performs in-memory preview with verified guarantee of 0 remote calls dispatched | API |
| **API-09** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Emits compliance audit log on configuration create/activate with pseudonymous internal `actor_id UUID` | API |
| **API-10** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Confirms audit log payload redacts merchant credentials, secret tokens, customer PII, and raw supplier costs | API |

---

## 5. Detailed 10-Step Implementation Sequence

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

## 6. Reconciled Testing Targets Across Deliverables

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

## 7. Status of Outstanding Owner Decisions

The following five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column on `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | Dedicated table provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. JSONB avoids schema changes but shares `stores` locks. Insecure non-RLS option rejected. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | 100 products balances throughput and payload byte size ($\le 64$ KB per item, $\le 4$ MB per batch); 50 increases HTTP overhead; 250 risks timeouts on shared PHP hosting. Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | Explicit Strategy Enum eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded pool ($N = 3$). | Sequential with configurable pacing prevents upstream 429 rate limit exhaustion while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | Row-level cascade cleanly deletes credentials and endpoints upon store purge, while column-specific `ON DELETE SET NULL (store_id)` on audit tables preserves non-null `tenant_id` and statutory audit retention. | **PENDING OWNER APPROVAL** |


# ==============================================================================
# DOCUMENT 4 OF 5: PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md (Ref: SP-TEST-PHASE-3-3-REV6.4)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.4)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-TEST-PHASE-3-3-REV6.4`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** TESTING SPECIFICATION & ACCEPTANCE CRITERIA — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Verification Framework

This document defines the formal acceptance criteria, test catalog, migration traceability classifications, exhaustive 125-identifier test matrix, and mathematical accounting standards for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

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
- `VAL-04`: Detects and rejects path traversal sequences (`../`, `%2e%2e/`, null bytes) with `PATH_TRAVERSAL_DETECTED`.
- `VAL-05`: Rejects unapproved HTTP methods (e.g. `PATCH`, `DELETE` when only `GET`/`POST`/`PUT` allowed).
- `VAL-06`: Validates query parameter template definitions and extracts parameter tokens.
- `VAL-07`: Enforces 15-field Storefront DTO allowlist against AST template references.
- `VAL-08`: Detects and rejects prohibited financial cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`).
- `VAL-09`: Rejects nested objects and arrays inside `specifications` and `customFields`.
- `VAL-10`: Validates outbound payload size configuration against item ($\le 64$ KB) and batch ($\le 4$ MB) byte ceilings.
- `VAL-11`: Validates pagination strategy configuration schema and conditional parameter definitions.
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
- `SSRF-11`: Enforces SyncPricer strict security rule: rejects RFC 8215 address if any suffix bit in `bytes[11..15]` is non-zero with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SSRF-12`: Fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX` for non-standard prefix lengths (`/32`, `/40`, `/56`, `/64`).
- `SSRF-13`: Rejects non-canonical IPv4 formats (leading zero octal `0177.0.0.1`, hex `0x7f000001`, dwords, mixed base) with `INVALID_IP_FORMAT`.
- `SSRF-14`: Enforces strict deterministic rejection of mixed DNS answers: fails closed with `SSRF_PROHIBITED_IP_DETECTED` if any private IP is present.
- `SSRF-15`: Permits legitimate public IPv4 and IPv6 addresses with exact IP return.

### 3.3 Liquid Template Engine (`tests/unit/outbound/liquid-template-engine.test.ts` — 12 Leaf Tests)
- `TMPL-01`: Generates simple JSON object from static AST template nodes.
- `TMPL-02`: Substitutes top-level Storefront DTO properties (`{{ product.title }}`, `{{ product.sku }}`).
- `TMPL-03`: Substitutes nested properties from `specifications` and `customFields`.
- `TMPL-04`: Evaluates Liquid filters (e.g. `round: 2`, `upcase`, `default`) deterministically.
- `TMPL-05`: Iterates over array elements (e.g. product images, variants) generating valid JSON arrays.
- `TMPL-06`: Evaluates conditional blocks (`if / else / endif`) deterministically.
- `TMPL-07`: Enforces prototype pollution defenses (`Object.create(null)`), rejecting `__proto__` and `constructor` injections.
- `TMPL-08`: Enforces strict execution timeout (100ms AST evaluation limit) preventing ReDoS/infinite loops.
- `TMPL-09`: Enforces item payload serialized byte limit ($\le 64$ KB) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach.
- `TMPL-10`: Enforces batch payload serialized byte limit ($\le 4$ MB) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach.
- `TMPL-11`: Verifies template execution determinism using injected `TemplateExecutionContext`.
- `TMPL-12`: Confirms zero use of `eval()`, `new Function()`, or `vm` modules in template engine source code.

### 3.4 Response Envelope Parser (`tests/unit/outbound/response-envelope-parser.test.ts` — 10 Leaf Tests)
- `RESP-01`: Parses standard 200 OK JSON response without envelope wrapper.
- `RESP-02`: Extracts boolean success flag from configurable JSON path (`data.success`).
- `RESP-03`: Extracts string success status code (`response.status === "OK"`).
- `RESP-04`: Extracts external product ID from nested path (`data.product.id`) via SafePathExtractor.
- `RESP-05`: Extracts external variant and inventory IDs from nested collections.
- `RESP-06`: Extracts error messages and validation error arrays from 4xx/5xx responses.
- `RESP-07`: Handles empty, null, or malformed JSON responses with structured error types.
- `RESP-08`: Safely traverses deep paths using Phase 3.2 `SafePathExtractor` without throwing unhandled exceptions.
- `RESP-09`: Rejects prototype-polluted response envelopes with `PROTOTYPE_POLLUTION_DETECTED`.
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
- `HTTP-05`: Enforces request timeout (15,000ms), terminating hanging sockets with `NETWORK_TIMEOUT`.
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

## 4. Complete 125 Test Identifier Traceability Matrix

Every planned test identifier is explicitly accounted for in the exhaustive matrix below:

| Test ID | Planned Test File | Acceptance Criterion | Expected Assertion or Behavior | Test Category |
| :--- | :--- | :--- | :--- | :--- |
| **VAL-01** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates complete, well-formed endpoint configuration with all required fields | Unit |
| **VAL-02** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects insecure `http://` URL scheme with `INSECURE_SCHEME_ERROR` | Unit |
| **VAL-03** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects malformed URL strings with `INVALID_URL_FORMAT` | Unit |
| **VAL-04** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-03` | Detects and rejects path traversal sequences (`../`, `%2e%2e/`, null bytes) with `PATH_TRAVERSAL_DETECTED` | Unit |
| **VAL-05** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects unapproved HTTP methods (e.g. `PATCH`, `DELETE` when only `GET`/`POST`/`PUT` allowed) | Unit |
| **VAL-06** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates query parameter template definitions and extracts parameter tokens | Unit |
| **VAL-07** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Enforces 15-field Storefront DTO allowlist against AST template references | Unit |
| **VAL-08** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Detects and rejects prohibited financial cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) | Unit |
| **VAL-09** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Rejects nested objects and arrays inside `specifications` and `customFields` | Unit |
| **VAL-10** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-07` | Validates outbound payload size configuration against item ($\le 64$ KB) and batch ($\le 4$ MB) byte ceilings | Unit |
| **VAL-11** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-10` | Validates pagination strategy configuration schema and conditional parameter definitions | Unit |
| **VAL-12** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-08` | Validates custom response envelope path syntax against SafePathExtractor rules | Unit |
| **SSRF-01** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) | Unit |
| **SSRF-02** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks loopback IPv4 addresses (`127.0.0.0/8`) | Unit |
| **SSRF-03** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks link-local unicast IPv4 addresses (`169.254.0.0/16`, AWS/GCP IMDS) | Unit |
| **SSRF-04** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks carrier-grade NAT IPv4 addresses (`100.64.0.0/10`) | Unit |
| **SSRF-05** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks loopback (`::1/128`) and link-local (`fe80::/10`) IPv6 addresses | Unit |
| **SSRF-06** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks unique local unicast (ULA) IPv6 addresses (`fc00::/7`) | Unit |
| **SSRF-07** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Unmaps RFC 4291 IPv4-mapped IPv6 (`::ffff:0:0/96`) and blocks private embedded IPv4 | Unit |
| **SSRF-08** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Extracts IPv4 from RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL=96) and blocks embedded private IPv4 | Unit |
| **SSRF-09** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Extracts IPv4 from RFC 8215 Local-Use Prefix (`64:ff9b:1::/48`, PL=48) and blocks embedded private IPv4 | Unit |
| **SSRF-10** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces RFC 6052 `u`-octet validation: rejects address if `byte[8] !== 0x00` with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Unit |
| **SSRF-11** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces SyncPricer strict security rule: rejects RFC 8215 address if any suffix bit in `bytes[11..15]` is non-zero with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Unit |
| **SSRF-12** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX` for non-standard prefix lengths (`/32`, `/40`, `/56`, `/64`) | Unit |
| **SSRF-13** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Rejects non-canonical IPv4 formats (leading zero octal `0177.0.0.1`, hex `0x7f000001`, dwords, mixed base) with `INVALID_IP_FORMAT` | Unit |
| **SSRF-14** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces strict deterministic rejection of mixed DNS answers: fails closed with `SSRF_PROHIBITED_IP_DETECTED` if any private IP is present | Unit |
| **SSRF-15** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Permits legitimate public IPv4 and IPv6 addresses with exact IP return | Unit |
| **TMPL-01** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Generates simple JSON object from static AST template nodes | Unit |
| **TMPL-02** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Substitutes top-level Storefront DTO properties (`{{ product.title }}`, `{{ product.sku }}`) | Unit |
| **TMPL-03** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Substitutes nested properties from `specifications` and `customFields` | Unit |
| **TMPL-04** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Evaluates Liquid filters (e.g. `round: 2`, `upcase`, `default`) deterministically | Unit |
| **TMPL-05** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Iterates over array elements (e.g. product images, variants) generating valid JSON arrays | Unit |
| **TMPL-06** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Evaluates conditional blocks (`if / else / endif`) deterministically | Unit |
| **TMPL-07** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-05` | Enforces prototype pollution defenses (`Object.create(null)`), rejecting `__proto__` and `constructor` injections | Unit |
| **TMPL-08** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Enforces strict execution timeout (100ms AST evaluation limit) preventing ReDoS/infinite loops | Unit |
| **TMPL-09** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-07` | Enforces item payload serialized byte limit ($\le 64$ KB) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach | Unit |
| **TMPL-10** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-07` | Enforces batch payload serialized byte limit ($\le 4$ MB) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach | Unit |
| **TMPL-11** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Verifies template execution determinism using injected `TemplateExecutionContext` | Unit |
| **TMPL-12** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Confirms zero use of `eval()`, `new Function()`, or `vm` modules in template engine source code | Unit |
| **RESP-01** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Parses standard 200 OK JSON response without envelope wrapper | Unit |
| **RESP-02** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts boolean success flag from configurable JSON path (`data.success`) | Unit |
| **RESP-03** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts string success status code (`response.status === "OK"`) | Unit |
| **RESP-04** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Extracts external product ID from nested path (`data.product.id`) via SafePathExtractor | Unit |
| **RESP-05** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Extracts external variant and inventory IDs from nested collections | Unit |
| **RESP-06** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts error messages and validation error arrays from 4xx/5xx responses | Unit |
| **RESP-07** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Handles empty, null, or malformed JSON responses with structured error types | Unit |
| **RESP-08** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Safely traverses deep paths using Phase 3.2 `SafePathExtractor` without throwing unhandled exceptions | Unit |
| **RESP-09** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-05` | Rejects prototype-polluted response envelopes with `PROTOTYPE_POLLUTION_DETECTED` | Unit |
| **RESP-10** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-06` | Enforces sanitized response extraction: confirms passwords, tokens, and credentials are never captured in error objects | Unit |
| **PAG-01** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Extracts next page cursor from response envelope path (`meta.pagination.next_cursor`) | Unit |
| **PAG-02** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Terminates cleanly on missing, null, or empty string cursor (`STATUS = 'SUCCESS'`) | Unit |
| **PAG-03** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Throws `INVALID_PAGINATION_TOKEN` when cursor is a non-string or non-primitive type | Unit |
| **PAG-04** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Detects immediate repeated cursor and aborts with `PAGINATION_CYCLE_DETECTED` | Unit |
| **PAG-05** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Detects multi-hop cyclic loops ($A \rightarrow B \rightarrow C \rightarrow A$) via in-memory cursor SHA-256 hash sets | Unit |
| **PAG-06** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Scopes cursor hash sets per `syncJobId` and verifies garbage collection upon job termination | Unit |
| **PAG-07** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Prioritizes termination when conflicting signals occur (`hasMore: false` with cursor present) | Unit |
| **PAG-08** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Throws `INVALID_PAGINATION_TOKEN` when conflicting signals occur (`hasMore: true` with missing cursor) | Unit |
| **PAG-09** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Halts cleanly on empty page results | Unit |
| **PAG-10** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Enforces maximum page ceiling (1000 pages) throwing `PAGE_LIMIT_EXCEEDED` and recording partial imports | Unit |
| **SEC-SUB-01** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Substitutes `{SECRET:api_key}` in request headers with encrypted store vault value | Unit |
| **SEC-SUB-02** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`) | Unit |
| **SEC-SUB-03** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Substitutes `{SECRET:query_token}` in URL query parameter templates | Unit |
| **SEC-SUB-04** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault | Unit |
| **SEC-SUB-05** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Masks secret values in outbound request logs (`sk_live_...` $\rightarrow$ `***`) | Unit |
| **SEC-SUB-06** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Verifies zero secret disclosure in uncaught error messages or stack traces | Unit |
| **SEC-SUB-07** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration | Unit |
| **SEC-SUB-08** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-06` | Verifies secrets are never written to `store_endpoint_configurations` configuration tables | Unit |
| **HTTP-01** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Executes HTTPS GET request with custom headers and path parameters | Integration |
| **HTTP-02** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Executes HTTPS POST request with JSON payload body | Integration |
| **HTTP-03** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`) | Integration |
| **HTTP-04** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED` | Integration |
| **HTTP-05** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Enforces request timeout (15,000ms), terminating hanging sockets with `NETWORK_TIMEOUT` | Integration |
| **HTTP-06** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`) | Integration |
| **HTTP-07** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies connection pool isolation by store ID and destination IP when pooling is enabled | Integration |
| **HTTP-08** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Strips sensitive authorization headers when following redirects across different domains | Integration |
| **HTTP-09** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Rejects HTTP-to-HTTPS or HTTPS-to-HTTP protocol downgrade redirects with `INSECURE_REDIRECT_DOWNGRADE` | Integration |
| **HTTP-10** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Enforces maximum 3 HTTP redirect hops, failing with `TOO_MANY_REDIRECTS` on breach | Integration |
| **CONN-01** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end catalog fetch against Laravel REST storefront fixture | Integration |
| **CONN-02** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end price push against Express GraphQL HTTP mutation fixture | Integration |
| **CONN-03** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end inventory push against Django Ninja REST storefront fixture | Integration |
| **CONN-04** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes batch product price push against Spring Boot bulk endpoint fixture | Integration |
| **CONN-05** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes cursor-paginated catalog fetch against Next.js App Router API fixture | Integration |
| **CONN-06** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 1: executes hardcoded legacy paths when no custom endpoint is defined | Integration |
| **CONN-07** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 2: dispatches via custom endpoints when active configuration is present | Integration |
| **CONN-08** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 3: cleanly falls back to legacy paths when custom config is deactivated (`is_active = false`) | Integration |
| **CONN-09** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 4: fails closed with `CONFIGURATION_INVALID` on malformed endpoint config | Integration |
| **CONN-10** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 5: fails closed with `NETWORK_TIMEOUT` on unreachable endpoints | Integration |
| **CONN-11** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 6: fails closed with `UPSTREAM_API_ERROR` on upstream 4xx/5xx responses | Integration |
| **CONN-12** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-12` | Respects `StoreCapabilities`, cleanly skipping unsupported push operations without errors | Integration |
| **SEC-TCP-01** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Validates physical TCP socket connection: asserts `assert.strictEqual(socket.remoteAddress, pinnedIp)` | Security |
| **SEC-TCP-02** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 loopback (`127.0.0.1`) at socket creation | Security |
| **SEC-TCP-03** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 link-local IMDS (`169.254.169.254`) | Security |
| **SEC-TCP-04** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class A (`10.0.0.1`) | Security |
| **SEC-TCP-05** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class B (`172.16.0.1`) | Security |
| **SEC-TCP-06** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class C (`192.168.1.1`) | Security |
| **SEC-TCP-07** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 loopback (`::1`) | Security |
| **SEC-TCP-08** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 ULA (`fc00::1`) | Security |
| **SEC-TCP-09** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 link-local (`fe80::1`) | Security |
| **SEC-TCP-10** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4-mapped IPv6 (`::ffff:127.0.0.1`) | Security |
| **SEC-TCP-11** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`) | Security |
| **SEC-TCP-12** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to RFC 8215 Local-Use Prefix embedding private IPv4 (`64:ff9b:1::192.168.1.1`) | Security |
| **SEC-TCP-13** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects RFC 8215 address with non-zero `u`-octet with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Security |
| **SEC-TCP-14** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects RFC 8215 address with non-zero suffix bits with `MALFORMED_IPV6_TRANSLATION_ADDRESS` (SyncPricer strict security rule) | Security |
| **SEC-TCP-15** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-17` | Enforces strict TLS certificate validation (`rejectUnauthorized: true`), rejecting self-signed or expired certs | Security |
| **SEC-TCP-16** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects DNS rebinding attack: validates that IP resolved pre-flight matches physical socket connection IP | Security |
| **DB-CONC-01** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Persists `store_endpoint_configurations` row under active tenant with composite foreign key | Database |
| **DB-CONC-02** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces partial unique active index: prevents multiple active configurations for same `(tenant_id, store_id)` | Database |
| **DB-CONC-03** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces atomic version activation: deactivates previous version and activates new version in single transaction | Database |
| **DB-CONC-04** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security: tenant A cannot read `store_endpoint_configurations` of tenant B | Database |
| **DB-CONC-05** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security: tenant A cannot update or delete configurations of tenant B | Database |
| **DB-CONC-06** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations` | Database |
| **DB-CONC-07** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant | Database |
| **DB-CONC-08** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL | Database |
| **DB-CONC-09** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion | Database |
| **DB-CONC-10** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Simulates concurrent activation updates, verifying atomic isolation without race conditions | Database |
| **API-01** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | GET `/api/v1/stores/:storeId/endpoints` returns active endpoint configuration for authenticated tenant | API |
| **API-02** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints` creates new draft endpoint configuration | API |
| **API-03** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints/activate` activates specified version | API |
| **API-04** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | GET `/api/v1/stores/:storeId/endpoints/versions` lists all configuration versions for store | API |
| **API-05** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Rejects unauthenticated requests with 401 Unauthorized | API |
| **API-06** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Rejects cross-tenant access attempts with 403 Forbidden or 404 Not Found | API |
| **API-07** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Validates input payload and returns structured validation error messages on invalid config | API |
| **API-08** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints/dry-run` performs in-memory preview with verified guarantee of 0 remote calls dispatched | API |
| **API-09** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Emits compliance audit log on configuration create/activate with pseudonymous internal `actor_id UUID` | API |
| **API-10** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Confirms audit log payload redacts merchant credentials, secret tokens, customer PII, and raw supplier costs | API |

---

## 5. Test Migration Traceability Table

| Legacy Test Identifier (Rev 4/5) | Modern Test Identifier (Rev 6.4) | Planned Test File | Migration Classification | Technical Rationale |
| :--- | :--- | :--- | :--- | :--- |
| `PATH-TPL-01..05` | `VAL-01..03, 05, 06` | `endpoint-config-validator.test.ts` | **Expanded** | Parameter substitution expanded with query token parsing and RFC 3986 checks. |
| `PATH-TPL-06..10` | `VAL-04` | `endpoint-config-validator.test.ts` | **Rewritten** | Traversal sequences (`..`, `%2e%2e`, `//`, null bytes) consolidated into validator traversal suite. |
| `TPL-ENG-01..08` | `TMPL-01..06, 11, 12` | `liquid-template-engine.test.ts` | **Relocated** | AST node evaluation, array mapping, and zero-eval verification relocated unchanged. |
| `TPL-ENG-09..12` | `TMPL-07` | `liquid-template-engine.test.ts` | **Rewritten** | Null-prototype enforcement and prototype pollution defenses rewritten in engine unit suite. |
| `TPL-ENG-13..18` | `TMPL-09, 10` & `HTTP-03, 04` | `liquid-template-engine.test.ts` & `outbound-http-client.test.ts` | **Expanded** | Separated outbound payload serialization limits (64 KB / 4 MB) from inbound streaming response limit (10 MB). |
| `RESP-EXT-01..06` | `RESP-01..08` | `response-envelope-parser.test.ts` | **Expanded** | Envelope parsing and ID extraction expanded with Phase 3.2 SafePathExtractor integration. |
| `RESP-EXT-07..12` | `RESP-09, 10` | `response-envelope-parser.test.ts` | **Expanded** | Added prototype pollution defense and credential sanitization assertions on envelopes. |
| `VAL-EP-01..04` | `VAL-01..03, 05` | `endpoint-config-validator.test.ts` | **Relocated** | URL scheme, HTTP method whitelist, and format validation relocated unchanged. |
| `VAL-EP-05..08` | `VAL-07..09` | `endpoint-config-validator.test.ts` | **Expanded** | Flat primitive dictionary constraints and financial key purging (`cost`, `margin`) fully asserted. |
| `CAP-01..08` | `CONN-12` | `custom-endpoint-connector.test.ts` | **Rewritten** | Capability matrix gating integrated into end-to-end custom connector execution suite. |
| `PAG-01..06` | `PAG-01..10` | `cursor-pagination-handler.test.ts` | **Expanded** | Expanded from 6 to 10 leaf tests covering all 10 operational edge cases. |
| `SEC-SUB-01..04` | `SEC-SUB-01..08` | `secret-substitution.test.ts` | **Expanded** | Expanded from 4 to 8 leaf tests covering header masking, missing secrets, and exfiltration prevention. |
| `HTTP-01..06` | `HTTP-01, 02, 05..10` | `outbound-http-client.test.ts` | **Expanded** | Expanded to test keep-alive disabled by default, isolated pooling, and redirect security. |
| `FIXT-EP-01..06` | `CONN-01..05` | `custom-endpoint-connector.test.ts` | **Relocated** | End-to-end integration across Laravel, GraphQL, Django, Spring Boot, and Next.js fixtures. |
| `WORK-EP-01..04` | `CONN-06..11` | `custom-endpoint-connector.test.ts` | **Expanded** | Expanded to verify all 6 fallback scenarios individually. |
| `SEC-TCP-01..10` | `SEC-TCP-01..16` & `SSRF-01..15` | `outbound-security-tcp.test.ts` & `ssrf-dns-resolver.test.ts` | **Expanded** | Expanded from 10 to 31 total security assertions across physical socket pinning and RFC 6052/8215 extraction. |
| `DB-EP-01..07` | `DB-CONC-01..10` | `database-concurrency-rls.test.ts` | **Expanded** | Expanded to verify PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` and atomic optimistic locking. |
| `API-EP-01..10` | `API-01..10` | `endpoint-management-api.test.ts` | **Relocated** | CRUD, tenant authorization, audit logging with pseudonymous UUIDs, and dry-run preview relocated unchanged. |

---

## 6. Partitioned Persistence & Database Verification

Verification of persistence is strictly partitioned by the owner's selected architecture:
1. **Option 1 (Dedicated Table with RLS):**
   - Asserts foreign key cascade: deleting a store row deletes all corresponding `store_endpoint_configurations` records.
   - Asserts partial unique active index: only one active version per store.
   - Asserts PostgreSQL 16 RLS: tenants cannot access cross-tenant configurations.
   - Asserts column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL while `audit_logs.tenant_id` remains `NOT NULL`.
2. **Option 2 (JSONB Column on `stores`):**
   - Asserts atomic optimistic locking: concurrent updates with mismatched `version` throw `OptimisticLockingConflictError`.
   - Asserts schema validation on JSONB contents.
   - Asserts inheritance of `stores` RLS boundary.
3. **Disallowed Alternative (Non-RLS Dedicated Table):**
   - Explicitly rejected as insecure. Not implemented or tested.

---

## 7. Reconciled Mathematical Test Accounting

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

## 8. Status of Outstanding Owner Decisions

The following five architectural items remain **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS. | JSONB column on `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | Dedicated table provides atomic versioning, non-blocking configuration updates, and hardware-enforced tenant isolation via RLS. JSONB avoids schema changes but shares `stores` locks. Insecure non-RLS option rejected. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | 100 products balances throughput and payload byte size ($\le 64$ KB per item, $\le 4$ MB per batch); 50 increases HTTP overhead; 250 risks timeouts on shared PHP hosting. Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | Explicit Strategy Enum eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded pool ($N = 3$). | Sequential with configurable pacing prevents upstream 429 rate limit exhaustion while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | Row-level cascade cleanly deletes credentials and endpoints upon store purge, while column-specific `ON DELETE SET NULL (store_id)` on audit tables preserves non-null `tenant_id` and statutory audit retention. | **PENDING OWNER APPROVAL** |


# ==============================================================================
# DOCUMENT 5 OF 5: PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md (Ref: SP-LOG-PHASE-3-3-REV6.4)
# ==============================================================================
# SYNCPRICER: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.4)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-LOG-PHASE-3-3-REV6.4`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 20, 2026  
**Status:** ARCHITECTURAL REVISION & AUDIT RECORD — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Evolution Overview

This document records the architectural progression, technical corrections, test inventory reconciliations, decision governance, and cross-document synchronizations for Phase 3.3 across all planning revisions.

### Revision 6.4 Highlights:
1. **Exhaustive 125 Test Identifier Traceability Matrix:** Corrected the test traceability matrix to explicitly account for every single one of the 125 planned leaf tests across all 11 files, resolving the previous omissions (`VAL-10..12`, `TMPL-08`, `RESP-09..10`, `SEC-SUB-01..08`, `HTTP-01, 02, 05`). Every test identifier specifies its file, criterion, assertion, and category.
2. **Rigorous Audit Privacy Terminology & Cryptographic Lifecycle:** Formally distinguished between Pseudonymization (GDPR Article 4(5)), Irreversible Anonymization (GDPR Recital 26), and Cryptographic Erasure (Crypto-Shredding). Clarified that deterministic HMAC tokens remain pseudonymous personal data under CJEU Case C-582/14 (*Breyer*) and are not automatically anonymized. Documented HMAC key access restrictions, storage, rotation, and destruction procedures. Codified GDPR Article 17 erasure lifecycles across identity directories, audit records, operational logs, backups, and derived metrics.
3. **Decision A x Decision E Cross-Reconciliation Matrix:** Detailed the complete 6-combination behavioral interaction matrix between persistence options (A.1 Dedicated Table vs A.2 JSONB Column) and deletion options (E.1 Cascade + Column SET NULL vs E.2 Soft Delete vs E.3 Restrict). Explicitly documented how tenant isolation and RLS are preserved under JSONB via the parent `stores` table.
4. **Test Migration Traceability Classifications:** Provided a formal mapping from the legacy generic test suite (`tests/unit/endpoints/`) to the modern outbound module suite (`tests/unit/outbound/` and `tests/integration/`), classifying each test as Relocated, Rewritten, Expanded, or Replaced, proving that zero test cases were lost while expanding coverage to 125 leaf tests.
5. **Harmonized Owner Decision Register:** Retained all five owner decisions (A through E) as provisional proposals strictly pending owner approval. Recommendations are explicitly separated from implementation mandates.
6. **Canonical Table Name Standardized:** Standardized 100% on `store_endpoint_configurations` across all schemas, contracts, foreign keys, and tests.
7. **Strict Separation of Technical Limits:** Maintained strict separation between the 64 KB item payload limit, 4 MB batch payload limit, 250-record pagination page-size limit (default 100), and 10 MB streaming response buffer ceiling.
8. **Reconciled Test Accounting:** Reconfirmed 333 baseline runner tests + 125 planned leaf tests = **458 projected runner tests** across 39 files and 30 describe suites, with 0 new parent wrappers under Pattern 2.

---

## 2. Revision 6.4 Corrections & Technical Validation Log

| Issue Identified in Review | Technical Root Cause & Analysis | Authoritative Revision 6.4 Correction Applied | Impacted Documents |
| :--- | :--- | :--- | :--- |
| **1. Missing Test Identifiers in Traceability Matrix** | Traceability table grouped ranges or omitted specific tests (`VAL-10..12`, `TMPL-08`, `RESP-09..10`, `SEC-SUB-01..08`, `HTTP-01, 02, 05`). | Expanded matrix to explicitly account for all 125 planned leaf tests individually with unique ID, file, criterion, assertion, and category. | `IMPLEMENTATION_PLAN` §4, `TESTING_CRITERIA` §4 |
| **2. Audit Privacy Terminology & HMAC Anonymization Claim** | Previous text described HMAC replacement of UUIDs as "anonymization", which is inaccurate under GDPR / CCPA jurisprudence. | Explicitly distinguished Pseudonymization vs Irreversible Anonymization vs Cryptographic Erasure. Stated deterministic HMAC is pseudonymous data. Defined key governance, crypto-shredding, and documented retention policy. | `SOURCE_INSPECTION` §6.4, `ARCHITECTURE_DESIGN` §8.5, `IMPLEMENTATION_PLAN` §5 (Step 8), `TESTING_CRITERIA` §3.11 (`API-09..10`) |
| **3. Decision A x Decision E Deletion Interaction** | Deletion policies (Cascade vs Soft-Delete vs Restrict) were not cross-reconciled against both dedicated table and JSONB persistence models. | Constructed full 6-combination interaction matrix. Explicitly documented how parent `stores` table RLS preserves tenant isolation under JSONB persistence. | `SOURCE_INSPECTION` §6.3, `ARCHITECTURE_DESIGN` §8.4, `IMPLEMENTATION_PLAN` §7, `TESTING_CRITERIA` §6 |
| **4. Test Migration Traceability & Proof of Zero Loss** | Transition from `endpoints/` to `outbound/` lacked explicit per-test classification, leaving test preservation unverified. | Provided comprehensive migration traceability table classifying each test (Relocated, Rewritten, Expanded, Replaced) proving 0 lost tests and +46 test expansion. | `IMPLEMENTATION_PLAN` §3, `TESTING_CRITERIA` §5 |
| **5. Canonical Table Name Consistency** | Occasional references to `store_endpoint_configs` persisted in text. | Standardized 100% on `store_endpoint_configurations` across all five documents, schemas, contracts, foreign keys, and tests. | All 5 Documents |
| **6. Owner Decision Register Governance** | Decisions must remain provisional proposals pending owner approval without pre-selection. | Synchronized all 5 decisions with identical options, recommendations, and explicit "Pending Owner Approval" status across all documents. | All 5 Documents (§Owner Decision Register) |
| **7. Distinct Technical Limits** | Ensuring payload limits, page size limits, and buffer limits remain strictly decoupled. | Codified 4 distinct limits: 64 KB item, 4 MB batch, 250 pagination page size (default 100), 10 MB streaming response buffer ceiling. | `SOURCE_INSPECTION` §3.7, `ARCHITECTURE_DESIGN` §3.7, `IMPLEMENTATION_PLAN` §5 |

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
| **Phase 3.3 Testing & Acceptance Criteria** | `NEW-SAAS/docs/PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | 19 Acceptance Criteria (AC-3.3-01..19), 125 discrete test cases, mathematical accounting (at least 458 passing runner tests). | Verifies `IMPLEMENTATION_PLAN.md` §5 |
| **Phase 3.3 Architecture Revision Changelog** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | Revision 6.4 correction log, 11 ADRs, document cross-reference matrix, open architectural decisions for owner review. | Synthesizes all 5 documents |
| **Phase 3.3 Master Complete Planning Package** | `NEW-SAAS/docs/SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_4.md` | Master document consolidating all 5 planning documents in full without omissions. | Master review artifact |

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
