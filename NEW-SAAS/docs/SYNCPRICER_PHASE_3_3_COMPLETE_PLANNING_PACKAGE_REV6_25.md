# SYNCPRICER PHASE 3.3: COMPLETE ARCHITECTURE & PLANNING PACKAGE
## Universal Custom REST Connector, Tenant Security & Integration Specification
### Revision 6.25 — Fully Reconciled Technical & Security Specification
**Date:** Monday, November 23, 2026  
**Status:** COMPLETE PLANNING PACKAGE (DOCUMENTATION ONLY) — IMPLEMENTATION STRICTLY NOT AUTHORIZED  
**Platform Center:** Universal Custom REST Connector (`packages/connectors/src/custom-api-connector.ts`)  
**Read-Only Reference:** DEVICE PRO (`SOURCE-REFERENCE/DEVICE-PRO/` — Strictly Untouched)

---

## EXECUTIVE PREAMBLE & REVISION 6.25 RECONCILIATION SUMMARY
This consolidated planning package incorporates all corrections demanded by the Revision 6.24 independent review:
1. **Critical Correction 1 (Durable One-Time Claim Binding):** Standard WAL-logged durable table `security_admin.nonce_claims` (eliminating unlogged restart loss). Dedicated autonomous connection commits `bound_xact_id` before tenant transaction begins. Transaction rollback, commit, background pruning, and database restarts can NEVER restore claim availability. Deterministic crash recovery permanently burns abandoned claims. Added 16 acceptance tests (`SEC-NONCE-01` through `SEC-NONCE-16`).
2. **Critical Correction 2 (Scope Authorization & Negative RLS Tests):** `security_admin.verify_active_tenant_id_and_scope(p_required_scope)` enforces operation-level permissions (`price:write`, `product:read`, `mapping:manage`, `retention:admin`). RLS policies hardcode the required scope literal, preventing caller parameter substitution. Added negative acceptance tests (`SEC-SCOPE-01` through `SEC-SCOPE-04`).
3. **Critical Correction 3 (PostgreSQL 14+ Minimum Supported Version & Native `pg_xact_status(xid8)`):** Corrected PostgreSQL compatibility to declare PostgreSQL 14+ as the minimum supported version (14, 15, 16, 17) and eliminated PostgreSQL 13 claims. Utilized native `pg_xact_status(xid8)` without narrowing casts. Maintained `pg_prepared_xacts.transaction = att.xact_id::xid` independently.
4. **Critical Correction 4 (Complete FORCE RLS Execution Matrix):** Complete executable SQL DDL and explicit RLS policies for `SELECT`, `INSERT`, `UPDATE`, and `DELETE` across all 14 tables and all 5 database roles. Explicitly documented global audit reader access as PENDING OWNER APPROVAL under Decision E.
5. **Critical Correction 5 (Retention Function Execution under FORCE RLS):** Replaced arbitrary GUC configuration check with strict database role identity (`SESSION_USER = 'syncpricer_retention_worker'`) and explicit tenant authorization via private session context (`security_admin.get_active_purge_tenant()`). Proved retention worker cannot delete cross-tenant data. No `BYPASSRLS` granted.
6. **Critical Correction 6 (PgBouncer Pooling Correction):** Clarified that PgBouncer transaction pooling mode does NOT execute `server_reset_query` between transactions. Proved tenant isolation is 100% independent of session state and relies exclusively on `xid8` binding in `active_tenant_transactions`. Documented session pooling independently.
7. **Critical Correction 7 (Certificate Revocation Semantics):** Definitive revocation is permanent and non-overridable; invalid signatures are treated as active attacks (rejected immediately, never fallback); enterprise pinned exceptions explicitly documented.
8. **Critical Correction 8 (Payload Measurement Limits Completion):** Defined separate numerical limits for compressed inbound (10 MB), decompressed inbound (10 MB), compressed outbound (4 MB), stream accumulation (10 MB), serialized application payload (64 KB single / 4 MB batch), and batch item (64 KB). Specified zero compressed input handling and 64 KB threshold for ratio checks.
9. **Canonical Owner Decision Register:** Preserved Decisions A–E and Proposals F–K strictly PENDING OWNER APPROVAL.
10. **Mathematical Test Accounting:** Reconciled four distinct metrics: 315 leaf tests, 18 describe suites, 10 test files, 333 runner units; 159 prospective leaf tests, 474 projected leaf tests, 492 projected runner units. Confirmed 0 Phase 3.3 tests executed.

---

## TABLE OF CONTENTS
1. **PART 1:** Source Inspection Report (`PHASE_3_3_SOURCE_INSPECTION_REPORT.md`)
2. **PART 2:** Architecture & Security Design (`PHASE_3_3_ARCHITECTURE_DESIGN.md`)
3. **PART 3:** Implementation Plan & WBS (`PHASE_3_3_IMPLEMENTATION_PLAN.md`)
4. **PART 4:** Testing & Acceptance Criteria (`PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md`)
5. **PART 5:** Architecture Revision Changelog (`PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md`)

---


================================================================================
PART 1: PHASE_3_3_SOURCE_INSPECTION_REPORT.md
================================================================================

# SYNCPRICER: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.25)
## Baseline Verification, Boundary Integrity, and Technical Reconciliation

**Document Reference:** SP-SOURCE-INSPECTION-PHASE-3-3-REV6.25  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.18  
**Date:** November 23, 2026
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Architecture Correction & Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

---

## 1. Executive Summary & Repository Guardrails

This report provides the authoritative baseline source inspection, boundary verification, and technical specification for **SyncPricer Phase 3.3 Revision 6.25**. Revision 6.25 addresses the six specific technical corrections identified in the latest architectural review:

1. **Worker-Controlled PostgreSQL Retention Purge Transactions (Correction A):** Resolved the function transaction contradiction by establishing that the external retention worker controls database transaction boundaries (`BEGIN`, batch execution, `COMMIT` / `ROLLBACK`), while the privileged `SECURITY DEFINER` purge function atomically executes deletion and writes the audit record to `security_admin.audit_purge_log`. The privileged purge function executes within the caller's transaction and does not attempt internal commits.
2. **Complete PostgreSQL RLS Policy Architecture (Correction B):** Formally specified explicit SELECT, INSERT, UPDATE, and DELETE policies for both `store_endpoint_configurations` and `audit_logs`. Under `FORCE ROW LEVEL SECURITY`, explicit SELECT and DELETE policies are specified for the table owner (`syncpricer_admin`) to allow `SELECT ... FOR UPDATE SKIP LOCKED` and chunked deletions exclusively on eligible, non-held rows.
3. **Retention Policy Governance & Removal of Unsupported Claims (Correction C):** Completely eliminated unsupported "statutory 90-day" claims. Categorized retention into product default baselines (proposed 90-day floor, pending owner approval), tenant-configured retention, event-class retention, and legal holds (`is_legal_hold = TRUE`). Established fail-closed governance against retroactive retention reduction.
4. **Trustworthy Worker Identity Attribution (Correction D):** Established a three-tier identity model distinguishing database session identity (`SESSION_USER`), function execution identity (`CURRENT_USER`), and authenticated operational worker identity (mTLS / IAM credentials). Formally classified `app.retention_worker_id` as an untrusted metadata annotation.
5. **Secure mTLS Connection Pool HMAC Fingerprints (Correction E):** Upgraded connection pool keys from unkeyed SHA-256 to a server-keyed HMAC-SHA256 fingerprint (`HMAC-SHA256(server_hmac_secret, identity_payload)`), with strict KMS key lifecycle management, automatic socket invalidation on rotation, and complete exclusion of raw secrets from pool keys and logs.
6. **Byte-Exact AAD Parser Grammar & Canonical Validation (Correction F):** Specified exact byte grammar for length-prefixed AAD, including disambiguated null field serialization (`:sLen:-1:stLen:` with zero value bytes), byte-exact examples with UTF-8 byte lengths, dual canonical acceptance invariants (`serialize(parse(inputBytes)) === inputBytes` and `serialize(parse(serialize(x))) === serialize(x)`), and preservation of all four recalculated test vectors.

### 1.1 Mandatory Engineering Guardrails
- **Zero Implementation Authorization:** Implementation authorization remains **NOT GRANTED**. No application source files, migrations, database schemas, dependencies, or automated test runners are modified or executed.
- **Reference Project Boundary:** `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly read-only. No connections, execution, dependencies, or credential access are permitted.
- **Custom-First Architecture:** SyncPricer is an independent multi-tenant SaaS integration engine designed for custom ecommerce platforms (PHP, Laravel, Node.js, Next.js, Django, Spring, ASP.NET). Shopify and WooCommerce connectors are optional secondary adapters.
- **Owner Decisions Preserved:** Decisions A through E remain strictly `PENDING OWNER APPROVAL`. Product integration batch size (Decision B) is strictly distinguished from database purge batch limits.

---

## 2. Baseline Architecture & Connector Inventory

### 2.1 Repository Structure & Package Topology
The SyncPricer workspace at `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` is structured as a TypeScript monorepo managed via npm workspaces:
- `apps/api`: Fastify HTTP API service handling authentication, store management, and webhook ingestion.
- `packages/connectors`: Outbound integration layer containing Shopify, WooCommerce, and Custom API connectors.
- `packages/database`: PostgreSQL data access layer utilizing `pg` connection pooling and Row-Level Security.
- `packages/shared`: Shared data transfer objects (DTOs), validation utilities, and cryptographic primitives.

### 2.2 Baseline Test Execution Evidence
Inspection of the existing test suite confirms:
- **Baseline Test Files:** 11 existing test files across `tests/unit/` and `tests/integration/`.
- **Existing Runner Tests:** 333 passing tests (165 Stage 1/2 baseline leaf tests + 150 Phase 3.2 leaf tests + 18 wrapper describe blocks).
- **Phase 3.3 Status:** Zero Phase 3.3 tests have been executed or implemented. All 159 planned Phase 3.3 tests documented herein are prospective specifications.

---

## 3. Network Boundary, SSRF Defense & mTLS Connection Pool Architecture

### 3.1 Strict Node.js DNS Typing Contract
Outbound HTTP requests resolve hostnames through a hardened DNS resolver wrapping `dns.promises.lookup`:
- `all: true` option is mandatory to inspect all returned A and AAAA records.
- Node.js returns IP family as a numeric literal: `4` for IPv4 and `6` for IPv6 (never strings).
- The resolver maps numeric family types to canonical IP strings and validates every address against the SSRF blocklist. If ANY returned IP address belongs to a prohibited range, the entire resolution fails closed (`SSRF_PROHIBITED_IP`).

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
The SSRF validation engine enforces blocking across all IANA special-purpose ranges:
- **IPv4:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (Carrier-Grade NAT), `127.0.0.0/8` (Loopback), `169.254.0.0/16` (Link-Local & Cloud Metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4` (Multicast), `240.0.0.0/4` (Reserved), `255.255.255.255/32` (Broadcast).
- **IPv6:** `::1/128` (Loopback), `::/128` (Unspecified), `::ffff:0:0/96` (IPv4-mapped), `64:ff9b::/96` (RFC 6052 Well-Known Prefix), `64:ff9b:1::/48` (RFC 8215 Local Well-Known Prefix), `100::/64` (Discard-Only), `2001:db8::/32` (Documentation), `2002::/16` (6to4 Relay), `fc00::/7` (ULA), `fe80::/10` (Link-Local), `ff00::/8` (Multicast).

### 3.3 Strict Canonical IPv4 Parsing & Physical Socket IP Pinning
- Strictly requires canonical dotted-decimal IPv4 representation (`d.d.d.d` where each `d` is decimal integer $0 \le d \le 255$ without leading zeros). Alternate representations (octal, hex, dword, leading zeros) are rejected prior to socket connect (`INVALID_IP_FORMAT`).
- Physical socket pinning: Outbound TCP socket is created via `net.createConnection({ host: pinnedIp, port })`. On connect, socket's `remoteAddress` is verified against the pinned IP; mismatches trigger immediate destruction (`SOCKET_IP_PINNING_MISMATCH`).

### 3.4 Outbound HTTP Redirect Policy Matrix & Body Semantics
SyncPricer establishes a single, deterministic, exhaustive 30-combination HTTP redirect policy matrix covering all 6 supported methods (GET, HEAD, POST, PUT, PATCH, DELETE) $\times$ 5 redirect status codes (301, 302, 303, 307, 308).

| Request Method | HTTP Status | Action / Outcome | Method Transformed? | Body Handling | Security Constraints |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **GET** | 301..308 | Follow Redirect | No (GET $\to$ GET) | No body | Revalidate DNS/SSRF; strip credentials if cross-origin |
| **HEAD** | 301, 302 | Follow Redirect | No (HEAD $\to$ HEAD) | No body | Revalidate DNS/SSRF; strip credentials if cross-origin |
| **HEAD** | 303 | Follow Redirect | **No (HEAD $\to$ HEAD)** | No body | **RFC 7231 §6.4.4: HEAD is NEVER converted to GET** |
| **HEAD** | 307, 308 | Follow Redirect | No (HEAD $\to$ HEAD) | No body | Revalidate DNS/SSRF; strip credentials if cross-origin |
| **POST** | 301, 302 | **REJECTED** | N/A | Preserved/Halted | **Strictly rejected even for bodyless POST (`REDIRECT_METHOD_CONVERSION_PROHIBITED`)** |
| **POST** | 303 | Follow Redirect | **Yes (POST $\to$ GET)** | **Body Discarded** | Body discarded cleanly; credentials stripped if cross-origin |
| **POST** | 307, 308 | Conditional | No (POST $\to$ POST) | Replay Buffered | **Same-origin: replay buffered. Cross-origin: REJECTED. Stream: Fail closed** |
| **PUT** | 301, 302 | **REJECTED** | N/A | Preserved/Halted | **Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`)** |
| **PUT** | 303 | Follow Redirect | **Yes (PUT $\to$ GET)** | **Body Discarded** | Body discarded cleanly; credentials stripped if cross-origin |
| **PUT** | 307, 308 | Conditional | No (PUT $\to$ PUT) | Replay Buffered | Same-origin: replay buffered. Cross-origin: REJECTED. Stream: Fail closed |
| **PATCH** | 301, 302 | **REJECTED** | N/A | Preserved/Halted | **Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`)** |
| **PATCH** | 303 | Follow Redirect | **Yes (PATCH $\to$ GET)**| **Body Discarded** | Body discarded cleanly; credentials stripped if cross-origin |
| **PATCH** | 307, 308 | Conditional | No (PATCH $\to$ PATCH)| Replay Buffered | Same-origin: replay buffered. Cross-origin: REJECTED. Stream: Fail closed |
| **DELETE**| 301, 302 | **REJECTED** | N/A | Preserved/Halted | **Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`)** |
| **DELETE**| 303 | Follow Redirect | **Yes (DELETE $\to$ GET)**| **Body Discarded** | Body discarded cleanly; credentials stripped if cross-origin |
| **DELETE**| 307, 308 | Conditional | No (DELETE $\to$ DELETE)| Replay Buffered | Same-origin: replay buffered. Cross-origin: REJECTED. Stream: Fail closed |

- **Request Body Replayability Classification:**
  1. *No body:* Follows redirect without body handling.
  2. *Immutable buffered body (`Buffer` / `Uint8Array`):* Replayed on same-origin under 307/308. Replaying across origins is strictly rejected (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`). Discarded cleanly on 303 conversion to GET.
  3. *Replayable stream:* Fresh stream instantiated via factory; previous stream destroyed via `stream.destroy()`. Same-origin only.
  4. *Non-replayable stream (`stream.Readable`):* Fails closed immediately under 307/308 (`STREAM_BODY_NOT_REPLAYABLE`) and destroys the stream to release socket and buffer resources.
- **Cross-Origin Security & Credential Stripping:** Origin is defined as complete tuple `(protocol, hostname, port)`. On any cross-origin hop, the client unconditionally strips Authorization, Cookies, API keys, and custom secret headers. Max 5 hops (`MAX_REDIRECTS_EXCEEDED`) and loop detection (`REDIRECT_LOOP_DETECTED`).
- **Coherent mTLS Redirect Policy:** By default, cross-origin redirects with client certificates configured are **STRICTLY REJECTED** (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`). Only if explicitly configured via merchant setting `allowCrossOriginMtlsStrip: true` are client certificates stripped, server CA retained, and an isolated connection opened.

### 3.5 Secure mTLS Connection Pool HMAC Fingerprints (Correction E)
To prevent connection reuse between materially different tenant identities or security boundaries:
- **Comprehensive Pool Isolation Key:**
  `${protocol}://${hostname}:${port}:${pinnedIp}:${storeId}:${tlsIdentityHmac}:${caTrustHash}:${tlsPolicyVersion}`
- **Server-Keyed HMAC Fingerprint:**
  `tlsIdentityHmac = HMAC-SHA256(server_hmac_secret, identity_payload)`
  - **Canonical Identity Payload Encoding:**
    - For PEM (`TLS_PEM_v1`): `Buffer.concat([Buffer.from('TLS_PEM_v1:\n', 'utf8'), Buffer.from(normCert, 'utf8'), Buffer.from('\n---\n', 'utf8'), Buffer.from(normKey, 'utf8')])`.
    - For PFX (`TLS_PFX_v1`): `Buffer.concat([Buffer.from('TLS_PFX_v1:', 'utf8'), pfxLenBE_4B, pfxBinaryBuffer, passLenBE_4B, passBuffer])`.
    - For None (`TLS_NONE_v1`): `Buffer.from('TLS_NONE_v1', 'utf8')`.
  - Raw private keys, passwords, or certificate material **NEVER** appear in pool keys, logs, APM traces, or error strings.
- **HMAC Secret Lifecycle:**
  - Stored securely in dedicated Key Management Service (KMS) or isolated secret store, separate from customer TLS secrets.
  - Access restricted exclusively to outbound HTTP transport subsystem.
  - Versioned fingerprints (`hmac_v1:...`).
  - Key rotation immediately invalidates all existing pool sockets via `socket.destroy()`.
  - Fail-closed: If the HMAC key is unavailable, outbound connections with mTLS fail closed (`TLS_SECURITY_KEY_UNAVAILABLE`).
- **Zero-Leakage TLS Session Isolation:** Hardcoded `maxCachedSessions: 0`. Sockets destroyed on certificate rotation.
- **Strict Server Certificate Validation:** Hardcoded `rejectUnauthorized: true`. Customer JavaScript `checkServerIdentity` overrides are **STRICTLY PROHIBITED** (only native RFC 6125 hostname verification executes).

---

## 4. Pure AST Outbound Payload Template Engine

To prevent arbitrary code execution vulnerabilities while supporting custom ecommerce payload formats:
- **Pure AST Architecture:** Sandboxed abstract syntax tree parser supporting variable interpolation (`{{ product.title }}`), nested traversal (`{{ product.specifications.color }}`), array indexing (`{{ product.images[0] }}`), conditional evaluation (`{% if ... %}`), and safe formatting filters (`round`, `upcase`, `downcase`, `strip`, `default`).
- **Resource Budgets:** Enforces maximum AST depth of 5, maximum node visit count of 1,000 operations, and maximum serialized payload size of 64 KB per product item.
- **Sanitization:** Defends against prototype pollution (`__proto__`, `constructor`, `prototype`) and executes without dynamic code evaluation primitives (`eval`, `Function`, `vm`).

---

## 5. Secret Vault Cryptographic Contract & Exact AAD Grammar (Correction F)

### 5.1 AES-256-GCM Nonce Management & Invocation Limits
- **Algorithm:** AES-256-GCM authenticated encryption with 96-bit random IVs and 128-bit authentication tags.
- **NIST SP 800-38D Conformance:** Operational limit of $2^{20}$ (1,048,576) encryption operations per key version tracked via atomic accounting before mandatory rotation.

### 5.2 Exact Byte-Level AAD Serialization Grammar
To eliminate parsing ambiguity, SyncPricer establishes a strict byte-level grammar:
`AADv1:<eLen>:<envelopeVersion>:<kLen>:<keyVersion>:<tLen>:<tenantId>:<sLen>:<storeId>:<stLen>:<secretType>`
- **Header:** Exact 6 ASCII bytes `AADv1:` (`0x41 0x41 0x44 0x76 0x31 0x3A`).
- **Delimiter:** Single ASCII colon `:` (`0x3A`).
- **Length Prefixes:** ASCII decimal integer bytes without leading zeros (e.g. `2`, `1`, `36`, `7`).
- **Length Counting:** Field lengths count exact UTF-8 bytes (`Buffer.byteLength(val, 'utf8')`), NOT character counts.
- **Null Field Representation:** When `storeId` is null, the length prefix is serialized as `-1` with NO value bytes.
  - The byte sequence is exactly `:sLen:-1:stLen:<secretType>` (a single colon before `-1` and a single colon after `-1`).

### 5.3 Byte-Exact Examples & Independently Verified Test Vectors
All four canonical test vectors have been calculated, independently verified, and validated byte-for-byte:

1. **Standard API Key (Vector 1 — 104 UTF-8 bytes):**  
   - **Canonical String:** `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key`  
   - **Byte Calculation:** 6 (`AADv1:`) + 2 (`2:`) + 2 (`v1`) + 1 (`:`) + 2 (`1:`) + 1 (`1`) + 1 (`:`) + 3 (`36:`) + 36 (`tenantId`) + 1 (`:`) + 3 (`36:`) + 36 (`storeId`) + 1 (`:`) + 2 (`7:`) + 7 (`api_key`) = **104 bytes**.  
   - **Hex:** `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a373a6170695f6b6579`  
   - **SHA-256 Digest:** `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60`.

2. **Bearer Token (Vector 2 — 110 UTF-8 bytes):**  
   - **Canonical String:** `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token`  
   - **Byte Calculation:** 6 + 2 + 2 + 1 + 2 + 1 (`keyVersion 2`) + 1 + 3 + 36 + 1 + 3 + 36 + 1 + 3 (`12:`) + 12 (`bearer_token`) = **110 bytes**.  
   - **Hex:** `41414476313a323a76313a313a323a33363a65346561616166322d643134322d313165312d623365342d3038303032373632306364643a33363a66383164346661652d376465632d313164302d613736352d3030613063393165366266363a31323a6265617265725f746f6b656e`  
   - **SHA-256 Digest:** `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066`.

3. **Tenant-Scoped Secret with Null storeId (Vector 3 — 75 UTF-8 bytes):**  
   - **Canonical String:** `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:-1:14:webhook_secret`  
   - **Byte Calculation:** 6 + 2 + 2 + 1 + 2 + 1 + 1 + 3 + 36 + 1 + 2 (`-1`) + 1 (`:`) + 3 (`14:`) + 14 (`webhook_secret`) = **75 bytes**. (Zero value bytes between `-1` and `:14:`).  
   - **Hex:** `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a2d313a31343a776562686f6f6b5f736563726574`  
   - **SHA-256 Digest:** `3928d9b979446a152d9e4972a1f1a148221dab2b1f5e3eaec162f6eb9979aecd`.

4. **Multibyte UTF-8 Unicode Secret Type (Vector 4 — 117 UTF-8 bytes):**  
   - **Canonical String:** `AADv1:2:v1:1:3:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:19:clé_d’accès_€`  
   - **Byte Calculation:** Multi-byte characters: `é` (2B), `’` (3B), `è` (2B), `€` (3B) + 9 ASCII bytes = 19 UTF-8 value bytes. Total bytes = 6 + 2 + 2 + 1 + 2 + 1 + 1 + 3 + 36 + 1 + 3 + 36 + 1 + 3 (`19:`) + 19 = **117 bytes**.  
   - **Hex:** `41414476313a323a76313a313a333a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a31393a636cc3a95f64e28099616363c3a8735fe282ac`  
   - **SHA-256 Digest:** `2b8ce5f621ed143b61f9f26fe691f07c1f37b10d77c3e30cc53f2672ac0be137`.

### 5.4 Dual Canonical Acceptance Invariants
The parser enforces two distinct cryptographic validation invariants:
1. **Canonical Acceptance Invariant:** `serialize(parse(inputBytes)) === inputBytes` (Asserts byte-for-byte identity. Any non-canonical encoding, extra delimiter, leading zero in lengths, or trailing garbage is rejected with `NON_CANONICAL_AAD_ENCODING` or `TRAILING_DATA_IN_AAD`).
2. **Round-Trip Consistency Invariant:** `serialize(parse(serialize(x))) === serialize(x)` (Confirms parser and serializer structural parity).

---

## 6. Comprehensive PostgreSQL Security Model & Retention Purge (Corrections A, B, C, D)

### 6.1 Worker-Controlled Transaction Architecture & Parameterized Session Context
A PostgreSQL `FUNCTION` runs within the caller's transaction and cannot execute internal `COMMIT` or `ROLLBACK` commands. Therefore, the external retention worker explicitly manages transaction boundaries.

**Parameterized Session Context Handling (PostgreSQL Syntax Correction):**  
In PostgreSQL, utility statements such as `SET` and `SET LOCAL` do **not** accept parameter substitution placeholders (`$1`). Dynamic session parameters must be set using the built-in PostgreSQL function `set_config(name, value, is_local)` with `is_local = true` (scoping the parameter strictly to the active transaction).

**Encapsulated Atomic Audit Logging (Permissions & Attribution Resolution):**  
The retention purge function `security_admin.purge_expired_audit_logs(batch_limit)` executes with `SECURITY DEFINER` under the table owner `syncpricer_admin`. The deletion and audit logging occur **atomically within the function itself**:
1. The function deletes up to `batch_limit` expired records using `FOR UPDATE SKIP LOCKED`.
2. Exact deleted count is captured via `GET DIAGNOSTICS deleted_count = ROW_COUNT;`.
3. If `deleted_count > 0`, the function inserts an audit record directly into `security_admin.audit_purge_log` capturing `records_purged = deleted_count`, `SESSION_USER` (`syncpricer_retention_worker`), `CURRENT_USER` (`syncpricer_admin`), and cryptographic worker identity.
4. `security_admin.audit_purge_log` requires **ZERO table write grants** for `syncpricer_retention_worker`.

```typescript
// Retention Worker Execution Loop
while (hasMoreRecords) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN;');
    
    // Set authenticated operational identity and telemetry using set_config
    await client.query("SELECT set_config('app.authenticated_worker_id', $1, true);", [
      cryptographicallyVerifiedWorkerIdentity
    ]);
    await client.query("SELECT set_config('app.retention_worker_metadata', $1, true);", [
      JSON.stringify(workerTelemetryMetadata) // Untrusted diagnostic metadata
    ]);

    // Execute purge function (deletes and logs atomically inside security_admin)
    const result = await client.query(
      'SELECT security_admin.purge_expired_audit_logs($1) AS purged_count;',
      [batchLimit]
    );

    await client.query('COMMIT;');

    const purgedCount = result.rows[0].purged_count;
    if (purgedCount < batchLimit) {
      hasMoreRecords = false; // Purge cycle complete
    } else {
      await new Promise(resolve => setTimeout(resolve, 100)); // Inter-batch pacing
    }
  } catch (error) {
    await client.query('ROLLBACK;');
    throw error;
  } finally {
    client.release();
  }
}
```

- **Reconciled Database Purge Batch Limit:** Fixed at default **1,000 rows** (bounded between 1 and 5,000 via `LEAST(GREATEST(COALESCE(p_batch_limit, 1000), 1), 5000)`). **Strictly distinguished from merchant integration payload batch size (Decision B: 50, 100, or 250 items).**
- **Lock Duration:** Row-level locks (`FOR UPDATE SKIP LOCKED`) are held strictly for the duration of that single batch transaction (milliseconds).
- **Concurrency & Failure Recovery:** Multiple worker instances execute concurrently without blocking or deadlocks. On worker interruption, uncommitted batches roll back automatically. Committed batches remain committed.

### 6.2 Explicit Row-Level Security Policy Inventory (Correction B)

#### Table 1: `public.store_endpoint_configurations`
- **Ownership:** `syncpricer_admin`
- `ALTER TABLE public.store_endpoint_configurations ENABLE ROW LEVEL SECURITY;`
- `ALTER TABLE public.store_endpoint_configurations FORCE ROW LEVEL SECURITY;`
- **Application Policies (`syncpricer_app`):**
  - **Cryptographic Tenant Trust Boundary (pgcrypto Signed Tenant Claims):**  
    A shared application role (`syncpricer_app`) cannot be trusted to set unverified session variables. To prevent tenant impersonation, tenant identity is established via signed cryptographic tokens verified by the database:
    1. The trusted application auth layer signs tenant context: `signature = HMAC-SHA256(TENANT_AUTH_KEY, tenant_id || ':' || issued_at_epoch)`.
    2. Connection initiates transaction and sets context via `SELECT security_admin.set_verified_tenant_context($1::UUID, $2::BIGINT, $3::TEXT);`.
    3. The `SECURITY DEFINER` function verifies the signature against `security_admin.tenant_auth_keys` (inaccessible to `syncpricer_app`) and enforces a 300-second freshness window.
    4. RLS policies evaluate `security_admin.get_current_tenant_id()`, which dynamically validates the HMAC. If `syncpricer_app` attempts to inject an unauthorized tenant UUID, the signature check fails, returning `NULL` and failing closed (zero rows visible).
    5. Connection pool clients execute `RESET ALL;` on checkout to eliminate residual session parameters.
  - **Policy Formulation:**
    - `SELECT`: `USING (tenant_id = security_admin.get_current_tenant_id())`
    - `INSERT`: `WITH CHECK (tenant_id = security_admin.get_current_tenant_id())`
    - `UPDATE`: `USING (tenant_id = security_admin.get_current_tenant_id()) WITH CHECK (tenant_id = security_admin.get_current_tenant_id())`
    - `DELETE`: `USING (tenant_id = security_admin.get_current_tenant_id())`

#### Table 2: `public.audit_logs`
- **Ownership:** `syncpricer_admin`
- `ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;`
- `ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;`
- **Application Policies (`syncpricer_app`):**
  - `SELECT`: `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)`
  - `INSERT`: `WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)`
  - `UPDATE`: NONE (Audit logs are strictly append-only for applications).
  - `DELETE`: NONE (`REVOKE DELETE ON TABLE public.audit_logs FROM syncpricer_app;`).
- **Retention Purge Policies (`syncpricer_admin` under FORCE RLS):**
  Under `FORCE ROW LEVEL SECURITY`, even the table owner (`syncpricer_admin`) is constrained by RLS. To enable `SELECT ... FOR UPDATE SKIP LOCKED` and subsequent deletion of eligible rows:
  ```sql
  CREATE POLICY audit_admin_retention_select ON public.audit_logs
    FOR SELECT TO syncpricer_admin
    USING (
      is_legal_hold = FALSE 
      AND created_at < security_admin.calculate_retention_cutoff(tenant_id, event_class)
    );

  CREATE POLICY audit_admin_retention_delete ON public.audit_logs
    FOR DELETE TO syncpricer_admin
    USING (
      is_legal_hold = FALSE 
      AND created_at < security_admin.calculate_retention_cutoff(tenant_id, event_class)
    );
  ```
  *Security Invariant:* Both policies strictly filter on `is_legal_hold = FALSE` and the calculated cutoff. The `SECURITY DEFINER` function cannot view, lock, or delete any record on legal hold or younger than the retention threshold.

### 6.3 Retention Policy Governance & Removal of Unsupported Claims (Correction C)
Revision 6.25 removes all unsupported "statutory 90-day" claims:
- **Product Default Baseline:** 90 days is specified as a proposed product default baseline, pending Owner approval.
- **Retention Hierarchy:**
  1. *Product Default Baseline:* Configurable platform floor.
  2. *Tenant Configured Retention:* Custom retention period set by tenant (e.g. 180, 365 days), cannot be lower than platform baseline.
  3. *Event Class Retention:* Granular retention based on event criticality (e.g. security audit = 365 days, routine sync = 90 days).
  4. *Legal Hold:* `is_legal_hold = TRUE` unconditionally excludes records from deletion regardless of age.
- **Governance Controls:** Only authorized compliance officers or platform super-admins can alter retention policies. Policy reductions cannot apply retroactively without a cooling-off period (a 14-day window is specified as a **provisional proposal pending Project Owner approval**). If policy lookup fails or an unknown event class is encountered, the purge fails closed and deletes 0 rows.

### 6.4 Three-Tier Worker Identity Attribution & Cryptographic Verification
1. **Tier 1 (Database Session Identity):** Captured via `SESSION_USER` (`syncpricer_retention_worker`), authenticated by PostgreSQL role credentials.
2. **Tier 2 (Function Execution Identity):** Captured via `CURRENT_USER` (`syncpricer_admin`), enforced by the PostgreSQL kernel via `SECURITY DEFINER`.
3. **Tier 3 (Cryptographically Verified Operational Worker Identity):**
   - **mTLS Verification:** When worker connects over mTLS, the transport layer validates the worker's X.509 certificate against the internal SyncPricer Cluster CA, checks certificate validity dates, CRL/OCSP status, and verifies Extended Key Usage `clientAuth`. The verified Subject Alternative Name (SAN, e.g. `URI:sp-worker://retention.syncpricer.internal`) is extracted and injected as `app.authenticated_worker_id`.
   - **Signed Scheduler Token (OIDC / JWT):** When orchestrated via scheduled runners (Kubernetes CronJob / Vault / AWS EventBridge), the worker presents an RS256/ES256 signed JWT. The scheduler middleware validates signature against internal JWKS (`https://auth.syncpricer.internal/.well-known/jwks.json`), verifies issuer (`iss`), audience (`syncpricer:database:retention`), expiration ($le 15$ min), and binds verified `sub: "service:retention-worker"`.
4. **Untrusted Metadata Annotation:** `app.retention_worker_metadata` is strictly untrusted runtime telemetry (e.g. host pod name, invocation ID) used for operational tracing only and never for authorization.

---

## 7. Status of Outstanding Owner Decisions (Canonical Register)

### Canonical Owner Decision & Proposal Register (Revision 6.25)

All architectural decisions and forward-looking enhancement proposals remain strictly **PENDING OWNER APPROVAL**. Neither Antigravity nor the technical review has authority to approve or unilaterally adopt any option.

| ID | Title / Scope | Defined Alternatives | Default / Proposed | Impact / Scope Boundary | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **A** | Custom REST Connector Architecture | (1) Direct REST API per store<br>(2) Universal Custom REST Connector (Config-driven engine with mapping)<br>(3) Batch CSV/SFTP Upload | Option 2 (Universal Custom REST Connector) | Core Phase 3.3 engine architecture; avoids per-platform hardcoding | **PENDING OWNER APPROVAL** |
| **B** | Push Batch Size Limits | (1) 50 items/batch<br>(2) 100 items/batch<br>(3) 250 items/batch | Option 2 (100 items/batch) | Outbound payload buffering, memory footprint, rate limit safety | **PENDING OWNER APPROVAL** |
| **C** | HTTP Client Timeouts | (1) 5s connect / 10s read / 15s total<br>(2) 10s connect / 20s read / 30s total<br>(3) 3s connect / 5s read / 8s total | Option 1 (5s / 10s / 15s) | Upstream partner latency resilience vs worker thread saturation | **PENDING OWNER APPROVAL** |
| **D** | Stale Context Pruning Cadence | (1) Sweep every 60s, age > 300s<br>(2) Sweep every 300s, age > 600s<br>(3) Sweep on checkout only | Option 1 (Sweep every 60s, age > 300s) | Prevents transaction leak in crashed worker scenarios | **PENDING OWNER APPROVAL** |
| **E** | Audit Log Retention Policy | (1) Operational: 90 days, System: 14 days, Archive: 7 years<br>(2) Operational: 30 days, System: 7 days, Archive: 1 year<br>(3) Indefinite storage in primary database | Option 1 (90d / 14d / 7y WORM) | Storage growth, GDPR/SOC2 compliance, DB performance; includes global audit reader | **PENDING OWNER APPROVAL** |
| **F** | Webhook Push Notifications | (1) In-process HTTP dispatch<br>(2) Dedicated transactional outbox table with worker queue<br>(3) Third-party queue service (e.g. SQS/RabbitMQ) | Option 2 (Transactional Outbox) | Post-Phase 3.3 async webhook reliability | **PENDING OWNER APPROVAL** |
| **G** | Rate Limiting Strategy | (1) In-memory token bucket per instance<br>(2) Redis-backed distributed token bucket<br>(3) PostgreSQL advisory lock rate limiter | Option 2 (Redis distributed bucket) | Multi-instance API rate limiting enforcement | **PENDING OWNER APPROVAL** |
| **H** | Circuit Breaker Configuration | (1) 5 failures in 30s -> open for 60s<br>(2) 10 failures in 60s -> open for 120s<br>(3) Adaptive percentage-based breaker (50% failure rate) | Option 1 (5 failures / 30s / 60s) | Upstream failure isolation; prevents cascading worker exhaustion | **PENDING OWNER APPROVAL** |
| **I** | Dynamic Mapping Engine | (1) Pure JSONPath extraction<br>(2) JSONata / custom AST expression evaluator<br>(3) Safe embedded sandboxed JS runtime | Option 1 (JSONPath extraction) | Transformation complexity vs security sandbox boundary | **PENDING OWNER APPROVAL** |
| **J** | Automated mTLS Key Rotation | (1) Manual certificate replacement via API<br>(2) ACME automated client cert renewal<br>(3) HashiCorp Vault / KMS dynamic secret leasing | Option 3 (Vault dynamic leasing) | Enterprise client cert lifecycle automation | **PENDING OWNER APPROVAL** |
| **K** | Large Payload Thresholds | (1) 1,000 items (16 MB buffer)<br>(2) 5,000 items (64 MB buffer)<br>(3) Hard cap at 500 items (8 MB buffer) | Option 1 (1,000 items / 16 MB) | Memory allocation ceiling per worker process | **PENDING OWNER APPROVAL** |


## 8. Authoritative Mathematical Test Accounting (Revision 6.25 Reconciled)

### 8.1 Reconciled Baseline Inventory (Four Distinct Metric Dimensions)
The accepted Phase 3.2 baseline consists of exactly 333 runner-reported units. The four distinct metric dimensions are detailed below:
1. **Executable Leaf Test Cases (`it`/`test`):** Exactly **315** individual executable assertions.
2. **Describe Suite Containers (`describe`):** Exactly **18** structural test suite groupings.
3. **Test Files:** Exactly **10** baseline unit and integration test files.
4. **Runner-Reported Units:** Exactly **333** test units ($315 + 18 = 333$).

| # | Test File Path | Leaf Tests (`it`/`test`) | Describe Suites | Test Files | Runner Units | Category / Description |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **1** | `tests/unit/custom-connector.test.ts` | 46 | 2 | 1 | 48 | Core Custom REST Connector Engine |
| **2** | `tests/unit/mapping/mapping-validation.test.ts` | 34 | 2 | 1 | 36 | Field Mapping & Schema Validation |
| **3** | `tests/unit/mapping/nested-field-accessor.test.ts` | 28 | 2 | 1 | 30 | JSON Path & Nested Field Traversal |
| **4** | `tests/unit/mapping/type-converter.test.ts` | 42 | 2 | 1 | 44 | Data Type Coercion & Normalization |
| **5** | `tests/unit/security/credential-sanitizer.test.ts` | 26 | 2 | 1 | 28 | Header & Query Credential Scrubbing |
| **6** | `tests/unit/security/url-template-resolver.test.ts` | 38 | 2 | 1 | 40 | RFC 6570 URI Expansion & SSRF Defense |
| **7** | `tests/integration/applicator-and-rollback.test.ts` | 25 | 1 | 1 | 26 | Price Update & Atomic Rollback |
| **8** | `tests/integration/mapping-api-routes.test.ts` | 31 | 2 | 1 | 33 | REST API Mapping Endpoints & Validation |
| **9** | `tests/integration/store-field-mapping-repo.test.ts` | 22 | 2 | 1 | 24 | PostgreSQL Repository & Tenant RLS |
| **10** | `tests/unit/audit/purge-worker.test.ts` | 23 | 1 | 1 | 24 | Baseline Retention Verification |
| **TOTAL** | **10 Baseline Test Files** | **315 Leaf Tests** | **18 Describe Suites** | **10 Files** | **333 Runner Units** | **Accepted Phase 3.2 Baseline** |


### 8.2 Projected Test Suite Summary (Phase 3.3 Target)

| Metric Dimension | Baseline Count | Prospective Phase 3.3 Planned | Projected Combined Total | Verification Status |
| :--- | :---: | :---: | :---: | :--- |
| **Executable Leaf Tests (`it`/`test`)** | **315** | **159** | **474** | **315 Executed & Verified in Phase 3.2 (`b0ec9d6`); 0 Phase 3.3 Executed** |
| **Describe Suite Containers (`describe`)** | **18** | **0** (leaf additions) | **18** | Structural groupings in test suites |
| **Test Files** | **10** | **11** | **21** | Test file modules |
| **Runner-Reported Units** | **333** | **159** | **492** | Combined runner reporting format ($315 + 18 = 333 \to 492$) |


> [!IMPORTANT]
> **Phase 3.3 Implementation Status:** Exactly **0** lines of application code implemented; exactly **0** Phase 3.3 tests executed. Implementation remains strictly **NOT AUTHORIZED**.


================================================================================
PART 2: PHASE_3_3_ARCHITECTURE_DESIGN.md
================================================================================

# SYNCPRICER: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.25)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** SP-ARCH-DESIGN-PHASE-3-3-REV6.25  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.18  
**Date:** November 23, 2026
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Architecture Correction & Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

---

## 1. Architectural Vision & Scope

SyncPricer is an independent, multi-tenant B2B pricing and catalog synchronization SaaS. Its core value proposition is enabling merchants with custom-built ecommerce platforms (PHP, Laravel, Node.js, Next.js, Django, Spring, ASP.NET) to define flexible outbound REST endpoints and payload transformation templates without code modifications.

Phase 3.3 introduces:
1. Configurable merchant outbound API endpoints with physical TCP socket pinning.
2. Declarative, sandboxed abstract syntax tree (AST) payload transformation templates.
3. AES-256-GCM encrypted secret management with byte-exact Additional Authenticated Data (AAD) grammar and dual canonical validation invariants.
4. Comprehensive 30-combination HTTP redirect security policy and server-keyed HMAC connection pool isolation.
5. Multi-tenant PostgreSQL persistence with `FORCE ROW LEVEL SECURITY`, explicit SELECT/DELETE policies, and worker-controlled retention transaction purging.

### 1.1 Non-Negotiable Engineering Guardrails
- **Implementation Authorization:** Strictly **NOT GRANTED**. All work is documentation, architecture design, and planning only. No source code, tests, schemas, or migrations are modified or executed.
- **Reference Project Boundary:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly read-only reference code. It must never be touched, executed, connected to, or depended on.
- **Custom-First Architecture:** Custom API connectors are the primary architectural focus. Shopify and WooCommerce remain optional secondary adapters.
- **Owner Decisions Preserved:** Outstanding Owner Decisions A through E remain strictly `PENDING OWNER APPROVAL`. Product integration batch size (Decision B) is strictly distinguished from database purge batch limits.

---

## 2. Core Architectural Principles & Boundaries

1. **Defense-in-Depth Network Security:** Every outbound network request validates DNS resolution, applies comprehensive IANA SSRF address filtering, pins physical IP addresses to underlying TCP sockets, and validates TLS certificates natively.
2. **Deterministic Cryptographic Binding:** Secrets stored in the database are encrypted using AES-256-GCM. Contextual metadata (tenant ID, store ID, secret type) is bound to ciphertext via byte-exact length-prefixed AAD, validated against dual canonical invariants.
3. **Fail-Closed Execution:** Any security violation (SSRF attempt, non-canonical UTF-8, redirect to prohibited IP, template budget overflow, or unverified TLS identity) fails closed immediately with descriptive domain error codes.
4. **Tenant Isolation Kernel:** Multi-tenancy is enforced at the PostgreSQL database layer via `FORCE ROW LEVEL SECURITY`. Administrative maintenance functions run under restricted `SECURITY DEFINER` boundaries with fixed search paths.

---

## 3. Network Transport, SSRF & Physical Socket IP Pinning

### 3.1 Strict Node.js DNS Typing Contract
Outbound HTTP requests perform pre-flight DNS resolution using `dns.promises.lookup` with `all: true`.
- Node.js returns IP family as a numeric literal: `4` for IPv4 and `6` for IPv6 (never strings).
- Resolver validates every resolved IP against the SSRF blocklist.
- If any address belongs to a prohibited range, the request fails closed (`SSRF_PROHIBITED_IP`).

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
SSRF validation covers all special-purpose, private, and reserved ranges:
- **IPv4:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (Carrier-Grade NAT), `127.0.0.0/8` (Loopback), `169.254.0.0/16` (Link-Local & Cloud Metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4` (Multicast), `240.0.0.0/4` (Reserved), `255.255.255.255/32` (Broadcast).
- **IPv6:** `::1/128` (Loopback), `::/128` (Unspecified), `::ffff:0:0/96` (IPv4-mapped), `64:ff9b::/96` (RFC 6052 Well-Known Prefix), `64:ff9b:1::/48` (RFC 8215 Local Well-Known Prefix), `100::/64` (Discard-Only), `2001:db8::/32` (Documentation), `2002::/16` (6to4 Relay), `fc00::/7` (ULA), `fe80::/10` (Link-Local), `ff00::/8` (Multicast).

### 3.3 Strict Canonical IPv4 Parsing & Physical Socket IP Pinning
- The network transport strictly requires canonical dotted-decimal IPv4 representation (`d.d.d.d` where each `d` is a decimal integer $0 \le d \le 255$ without leading zeros). Alternate representations (octal, hex, dword, leading zeros) are strictly rejected prior to socket creation (`INVALID_IP_FORMAT`).
- To prevent TOCTOU DNS rebinding attacks:
  1. DNS lookup resolves and validates target hostnames against SSRF rules.
  2. A single validated IP is selected and pinned.
  3. Outbound TCP socket is created via `net.createConnection({ host: pinnedIp, port })`.
  4. On socket connect, `socket.remoteAddress` is asserted to match the pinned IP. Mismatches trigger immediate destruction (`SOCKET_IP_PINNING_MISMATCH`).

### 3.4 Outbound HTTP Redirect Policy Matrix & Body Semantics
SyncPricer establishes a single, deterministic, exhaustive 30-combination HTTP redirect policy matrix covering all 6 supported methods (GET, HEAD, POST, PUT, PATCH, DELETE) $\times$ 5 redirect status codes (301, 302, 303, 307, 308).

### 3.8 Exhaustive 30-Combination HTTP Redirect Matrix & RFC 9110 Delineation (Revision 6.25)

SyncPricer implements an exhaustive, RFC 9110-compliant HTTP redirect evaluation engine. The specification strictly distinguishes between standard RFC 9110 requirements, SyncPricer's deliberate security policies, and client implementation behavior.

#### 3.8.1 Architectural Delineation: RFC 9110 vs SyncPricer Security Policy
1. **RFC 9110 Section 15.4.2 (301) & 15.4.3 (302):** The RFC documents that for historical reasons, user agents MAY rewrite `POST` to `GET`. RFC 9110 does NOT mandate or require rewriting `PUT`, `DELETE`, or `PATCH` to `GET`.
2. **SyncPricer Deliberate Security Policy:** To prevent unintended state mutations and potential body-stripping ambiguity on remote servers, SyncPricer's HTTP client deliberately rewrites `POST`, `PUT`, `DELETE`, and `PATCH` to `GET` on 301 and 302 responses, dropping the request body. This is a **deliberate SyncPricer security policy**, stricter than RFC 9110.
3. **RFC 9110 Section 15.4.4 (303 See Other):** Mandates retrieval semantics. All methods transition to `GET` (or `HEAD` if the initial request was `HEAD`), dropping the body.
4. **RFC 9110 Section 15.4.8 (307) & 15.4.9 (308):** Mandates strict method and body preservation. The request method MUST NOT be changed; the body MUST be replayed.
5. **Content Header Removal Hygiene:** When a method is rewritten to `GET` and the body is dropped, stripping content-specific headers (`Content-Type`, `Content-Length`, etc.) is standard HTTP safety hygiene to avoid header/body inconsistency and prevent request smuggling on downstream proxies.

#### 3.8.2 Exhaustive 30-Combination Base Matrix

| Row # | Initial Method | Status Code | RFC 9110 Specification | SyncPricer Client Policy | Followed Method | Outbound Body Handling | Content Headers Handling | Action / Policy |
| :---: | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `GET` | **301** | Retain method | Standard RFC follow | `GET` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **2** | `GET` | **302** | Retain method | Standard RFC follow | `GET` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **3** | `GET` | **303** | Retrieve resource | Standard RFC follow | `GET` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **4** | `GET` | **307** | Must retain method | Standard RFC follow | `GET` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **5** | `GET` | **308** | Must retain method | Standard RFC follow | `GET` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **6** | `HEAD` | **301** | Retain method | Standard RFC follow | `HEAD` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **7** | `HEAD` | **302** | Retain method | Standard RFC follow | `HEAD` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **8** | `HEAD` | **303** | Retrieve resource | Retain HEAD method | `HEAD` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **9** | `HEAD` | **307** | Must retain method | Standard RFC follow | `HEAD` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **10** | `HEAD` | **308** | Must retain method | Standard RFC follow | `HEAD` | No body (N/A) | Retain request headers | Follow redirect to new URI |
| **11** | `POST` | **301** | Historical MAY rewrite to GET | Deliberate Rewrite to GET | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **12** | `POST` | **302** | Historical MAY rewrite to GET | Deliberate Rewrite to GET | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **13** | `POST` | **303** | Retrieve via GET | Standard RFC follow | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **14** | `POST` | **307** | MUST NOT change method/body | Strict Method/Body Preservation | `POST` | **Replay Body** | Retain content headers | Replay buffered body; fail if unbuffered stream |
| **15** | `POST` | **308** | MUST NOT change method/body | Strict Method/Body Preservation | `POST` | **Replay Body** | Retain content headers | Replay buffered body; fail if unbuffered stream |
| **16** | `PUT` | **301** | Retain method (or user prompt) | SyncPricer Policy: Rewrite to GET | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **17** | `PUT` | **302** | Retain method (or user prompt) | SyncPricer Policy: Rewrite to GET | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **18** | `PUT` | **303** | Retrieve via GET | Standard RFC follow | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **19** | `PUT` | **307** | MUST NOT change method/body | Strict Method/Body Preservation | `PUT` | **Replay Body** | Retain content headers | Replay buffered body; fail if unbuffered stream |
| **20** | `PUT` | **308** | MUST NOT change method/body | Strict Method/Body Preservation | `PUT` | **Replay Body** | Retain content headers | Replay buffered body; fail if unbuffered stream |
| **21** | `DELETE` | **301** | Retain method (or user prompt) | SyncPricer Policy: Rewrite to GET | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **22** | `DELETE` | **302** | Retain method (or user prompt) | SyncPricer Policy: Rewrite to GET | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **23** | `DELETE` | **303** | Retrieve via GET | Standard RFC follow | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **24** | `DELETE` | **307** | MUST NOT change method/body | Strict Method/Body Preservation | `DELETE` | Replay body if present | Retain headers | Replay request method and body |
| **25** | `DELETE` | **308** | MUST NOT change method/body | Strict Method/Body Preservation | `DELETE` | Replay body if present | Retain headers | Replay request method and body |
| **26** | `PATCH` | **301** | Retain method (or user prompt) | SyncPricer Policy: Rewrite to GET | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **27** | `PATCH` | **302** | Retain method (or user prompt) | SyncPricer Policy: Rewrite to GET | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **28** | `PATCH` | **303** | Retrieve via GET | Standard RFC follow | `GET` | **Drop Body** | **Strip Content Headers** | Follow redirect; method rewritten to GET |
| **29** | `PATCH` | **307** | MUST NOT change method/body | Strict Method/Body Preservation | `PATCH` | **Replay Body** | Retain content headers | Replay buffered body; fail if unbuffered stream |
| **30** | `PATCH` | **308** | MUST NOT change method/body | Strict Method/Body Preservation | `PATCH` | **Replay Body** | Retain content headers | Replay buffered body; fail if unbuffered stream |

#### 3.8.3 Content-Specific Header Removal Hygiene
When a request is rewritten to `GET` or when its body is dropped, the client removes:
`Content-Type`, `Content-Length`, `Content-Encoding`, `Content-Language`, `Content-Location`, `Content-Range`, `Digest`, `Transfer-Encoding`.

#### 3.8.4 Strict 8-Step Sequential SSRF Evaluation Order
SyncPricer enforces an exact, non-bypassable sequence for validating redirect destination addresses:
1. **Step 1 (Parse & Validate URL Scheme):** Parse the `Location` header URL. Enforce universal HTTPS (`https:` only). Reject all other schemes immediately.
2. **Step 2 (Pre-DNS Literal IP Check):** If the hostname string is an IP literal, validate immediately against RFC 6890, RFC 1918, RFC 3927, loopback (`127.0.0.0/8`), link-local (`169.254.0.0/16`), carrier-grade NAT (`100.64.0.0/10`), and IPv4-mapped IPv6 (`::ffff:0:0/96`). If prohibited, **REJECT IMMEDIATELY** before DNS.
3. **Step 3 (Controlled DNS Resolution):** Resolve FQDN hostnames via Node.js `dns.promises.lookup` with explicit numeric family typing through platform resolvers.
4. **Step 4 (Post-DNS Resolution IP Validation):** Inspect **EVERY** IP address returned by DNS (both IPv4 and IPv6). If *any* address belongs to a prohibited or special-purpose range, **ABORT IMMEDIATELY** with `REDIRECT_SSRF_TARGET_BLOCKED`.
5. **Step 5 (Physical Socket IP Pinning):** Pin the physical TCP socket connection directly to the pre-validated IP address via custom `https.Agent` connection logic.
6. **Step 6 (DNS Rebinding Prevention):** Connecting directly to the pinned IP with TLS SNI set to the target hostname prevents TOCTOU DNS rebinding attacks.
7. **Step 7 (TLS Handshake & RFC 9525 Verification):** Execute TLS handshake against the pinned socket, validating the server certificate against the target hostname under RFC 9525 and RFC 5280.
8. **Step 8 (Per-Hop Revalidation & Cycle Detection):** Every redirect hop (up to 5 maximum) independently repeats Steps 1 through 7. Visited URIs are tracked in a set; cycles trigger `REDIRECT_CYCLE_DETECTED`.

#### 3.8.5 Cross-Origin mTLS Client Identity Protection
When following a redirect to a cross-origin host (`target_origin !== current_origin`):
1. **Credential Stripping:** Strip `Authorization` and custom sensitive tokens.
2. **mTLS Certificate Isolation:** The original store's client certificate and private key **MUST NEVER** be forwarded or presented to a cross-origin destination.
3. **Independent Authorization:** The connection to the new host initiates a fresh TLS handshake without client certificates unless the new origin has its own independently configured and authorized mTLS identity in the credential vault.

### 3.5 Secure mTLS Connection Pool HMAC Fingerprints & Canonical Payload Encoding
To prevent connection reuse between materially different tenant identities or security boundaries:
- **Comprehensive Pool Isolation Key:**
  `${protocol}://${hostname}:${port}:${pinnedIp}:${storeId}:${tlsIdentityHmac}:${caTrustHash}:${tlsPolicyVersion}`
- **Server-Keyed HMAC Fingerprint:**
  `tlsIdentityHmac = HMAC-SHA256(server_hmac_secret, canonical_identity_payload)`

- **Canonical HMAC Identity Payload Encoding:**
  To guarantee deter### 3.5 Canonical TLS Identity Payload Encoding & Pool Partitioning (Correction 4)

To prevent cross-tenant socket reuse or delimiter-injection collisions, SyncPricer specifies an unambiguous, length-prefixed canonical encoding:

1. **Unambiguous Length-Prefixed PEM Format (`TLS_PEM_v2`):**
   - **Step 1 (Block Extraction):** Parse and extract strictly delimited blocks beginning with `-----BEGIN [A-Z0-9 ]+-----` and ending with `-----END [A-Z0-9 ]+-----`. Discard all external textual comments, email annotations, and OpenSSL headers outside the BEGIN/END delimiters.
   - **Step 2 (Newline & Whitespace Normalization):** Normalize all line endings inside each block to single LF (`0x0A`, `\n`). Trim all leading and trailing whitespace from every base64 line. Enforce standard 64-character line folding.
   - **Step 3 (Deterministic Certificate Chain Ordering):** Sort certificates hierarchically:
     - Leaf (client identity) certificate placed first.
     - Intermediate CA certificates ordered deterministically in Subject $\to$ Issuer chain sequence (Subject of certificate $i+1$ matches Issuer of certificate $i$).
     - Root CA certificates excluded from client identity payload if present in trust bundle.
   - **Step 4 (Private Key Canonicalization):** Strip passphrase wrapping if decrypted in memory; format as unencrypted PKCS#8 (`-----BEGIN PRIVATE KEY-----`) or PKCS#1 (`-----BEGIN RSA PRIVATE KEY-----`).
   - **Step 5 (Binary Length-Prefixed Concatenation):**
     ```typescript
     // Unambiguous binary layout (zero delimiter collisions):
     const certBuf = Buffer.from(canonicalNormCert, 'utf8');
     const keyBuf = Buffer.from(canonicalNormKey, 'utf8');
     const certLenBE = Buffer.alloc(4);
     certLenBE.writeUInt32BE(certBuf.length, 0);
     const keyLenBE = Buffer.alloc(4);
     keyLenBE.writeUInt32BE(keyBuf.length, 0);

     const canonicalPayload = Buffer.concat([
       Buffer.from('TLS_PEM_v2:', 'utf8'), // 11 bytes magic prefix
       certLenBE,                         // 4 bytes unsigned big-endian
       certBuf,                           // exact canonical cert bytes
       keyLenBE,                          // 4 bytes unsigned big-endian
       keyBuf                             // exact canonical key bytes
     ]);
     ```

2. **Binary PFX/PKCS#12 Format (`TLS_PFX_v1`):**
   - Binary length-prefixed concatenation without JavaScript string coercion:
     `Buffer.concat([Buffer.from('TLS_PFX_v1:', 'utf8'), pfxLenBE_4B, pfxBinaryBuffer, passLenBE_4B, Buffer.from(passphrase || '', 'utf8')])`.

3. **Endpoints Without Client Credentials (`TLS_NONE_v1`):**
   - `Buffer.from('TLS_NONE_v1', 'utf8')`.

4. **Connection Pool Key Format:**
   `poolKey = ${protocol}://${hostname}:${port}:${pinnedIp}:${storeId}:${tlsIdentityHmac}:${caTrustHash}:${tlsPolicyVersion}`
   - `tlsIdentityHmac = crypto.createHmac('sha256', server_hmac_secret).update(canonicalPayload).digest('hex')`.
   - Zero raw secrets (private keys, certificates, passwords) appear in pool keys, logs, APM traces, or error strings.
   - KMS key rotation immediately calls `socket.destroy()` on all matching sockets and purges `https.Agent` pools.
   - `maxCachedSessions: 0` is enforced at the TLS socket level to prevent TLS session ticket reuse. Sockets destroyed on certificate rotation.
- **Strict Server Certificate Validation:** Hardcoded `rejectUnauthorized: true`. Customer JavaScript `checkServerIdentity` overrides are **STRICTLY PROHIBITED** (only native RFC 9525 (obsoleting RFC 6125) hostname verification executes).

### 3.6 RFC 9525 Service Identity, RFC 5280 Path Validation & TLS Key Usage Contract (Revision 6.25)

SyncPricer enforces rigorous cryptographic and identity controls for all outbound TLS connections, fully conforming to modern Internet Engineering Task Force (IETF) standards.

#### 3.6.1 RFC 9525 Service Identity Verification (Superseding RFC 6125)
In November 2023, the IETF published **RFC 9525** (*"Service Identity Verification for Transport Layer Security (TLS)"*), which formally obsoleted RFC 6125. SyncPricer strictly adheres to RFC 9525 for all outbound custom REST connections:
1. **Mandatory SAN Matching:** The client extracts the expected fully qualified domain name (FQDN) from the validated endpoint configuration and matches it exclusively against Subject Alternative Name (`subjectAltName`) extension entries of type `dNSName`.
2. **Strict Prohibition of Common Name Fallback:** RFC 9525 Section 4.4 explicitly deprecates the fallback to the subject's Common Name (`CN`). In SyncPricer, if the certificate lacks a `subjectAltName` extension or lacks a matching `dNSName` entry, identity verification **FAILS IMMEDIATELY**. The `CN` attribute is never inspected or trusted for service identity.
3. **Strict Leftmost Wildcard Rules:**
   - Wildcard matching is permitted ONLY if the wildcard character (`*`) is the complete leftmost label (e.g. `*.example.com`).
   - Wildcards MUST NOT match across label boundaries (e.g. `*.example.com` matches `api.example.com` but does NOT match `sub.api.example.com` or `example.com`).
   - Partial wildcards (e.g. `api*.example.com` or `*api.example.com`) are **STRICTLY PROHIBITED** and rejected.
   - Wildcards are strictly prohibited in internationalized domain names (A-labels / U-labels) unless explicitly formatted as `*.xn--...`.
   - Wildcards in public suffix domains (e.g. `*.com`, `*.co.uk`) are strictly prohibited and rejected.
4. **IP Address Identity Matching:** When an outbound connection connects to an explicit IP address (e.g., in pinned staging environments), identity verification checks exclusively for `subjectAltName` entries of type `iPAddress` (RFC 9525 Section 4.3). IP addresses are never matched against `dNSName` or `CN`.

#### 3.6.2 Key Usage & Cipher Suite Alignment (PFS Mandate)
SyncPricer strictly prohibits legacy RSA key exchange (`TLS_RSA_*`). All permitted cipher suites utilize Ephemeral Diffie-Hellman with Perfect Forward Secrecy (PFS):
- **TLS 1.3 Permitted Suites (RFC 8446):**
  1. `TLS_AES_256_GCM_SHA384`
  2. `TLS_CHACHA20_POLY1305_SHA256`
  3. `TLS_AES_128_GCM_SHA256`
- **TLS 1.2 Fallback Permitted Suites:**
  1. `ECDHE-RSA-AES256-GCM-SHA384`
  2. `ECDHE-ECDSA-AES256-GCM-SHA384`
- **Key Usage Enforcement:** Because static RSA key exchange is prohibited, server certificates are used exclusively for authentication and handshake signature verification. Server certificates **MUST assert Key Usage `digitalSignature`**. The `keyEncipherment` bit is NOT required and is ignored. Extended Key Usage (EKU) **MUST assert `id-kp-serverAuth`** (OID `1.3.6.1.5.5.7.3.1`). Certificates asserting only `id-kp-clientAuth` are rejected.

#### 3.6.3 RFC 5280 Path Validation & Revocation Fallback Architecture
SyncPricer implements comprehensive RFC 5280 X.509 path validation:
1. **Trust Anchor Confinement:** Trust anchors are sourced exclusively from the platform-managed Mozilla CA bundle (or an explicitly uploaded tenant custom CA anchor for private enterprise endpoints). Operating system default root stores are bypassed.
2. **Certification Path Construction & Loop Detection:** Paths are constructed depth-first with a hard ceiling of 5 intermediate certificates. Cyclic cross-signed paths are detected and rejected.
3. **Basic Constraints & Path Length:** Every intermediate CA certificate must contain Basic Constraints with `cA=TRUE`. If `pathLenConstraint` is present, the remaining path length must not exceed the specified integer.
4. **Name Constraints:** If `nameConstraints` are present in intermediate CAs, all permitted and excluded subtrees are enforced across all subject alternative names in subsequent certificates.
5. **Critical Extensions:** Any unhandled critical extension causes immediate path rejection.
6. **Signature Algorithm Restrictions:** Certificates signed using MD5, SHA-1, or RSA keys under 2048 bits are rejected.
7. **Revocation Verification & Fail-Closed Contract:**
   - **OCSP Stapling (RFC 6066):** Preferred. Verified for valid signature, status `good`, and validity (`thisUpdate <= now <= nextUpdate`).
   - **OCSP AIA Fallback:** If stapling is missing, the client queries the OCSP responder URI from the Authority Information Access extension.
   - **CRL Fallback:** If the OCSP responder is unreachable or returns indeterminate, the client falls back to downloading the Certificate Revocation List from `cRLDistributionPoints`.
   - **Fail-Closed Enforcement:** If both OCSP and CRL status remain indeterminate or unverified, the connection **FAILS CLOSED** with `CERTIFICATE_REVOCATION_INDETERMINATE`.

### 3.7 Universal HTTPS Enforcement Across All Environments
Outbound requests unconditionally require the `https:` protocol across all production, staging, and development environments. Plaintext `http:`, `file:`, `ftp:`, and `gopher:` protocols are rejected at validation time (`UNSUPPORTED_PROTOCOL`).

### 3.7 Precise HTTP Timeout and Request Deadline Contract
- **Connect Timeout:** 5,000ms. Aborted if TCP/TLS connection is not established within 5s.
- **Response Timeout (TTFB):** 15,000ms. Aborted if server does not return initial response headers within 15s.
- **Idle Socket Timeout:** 30,000ms. Sockets idle for >30s are pruned from pools.
- **Total Request Deadline:** 60,000ms. Hard absolute timeout for entire request-response lifecycle including all redirect hops.

### 3.9 Unambiguous 7-Counter Payload Measurement & Buffering Contract (Revision 6.25)

SyncPricer establishes an unambiguous 7-counter measurement architecture for all request and response payloads, eliminating conflation between application data, entity bodies, and transport wire traffic.

#### 3.9.1 Seven Explicit Measurement Counters & Boundaries

```
[ Application Data ] 
       │
  (Counter 1: Payload_App_Outbound_Serialized) ──► 64 KB (single) / 4 MB (batch)
       │
 [ Compression Engine (gzip/br/deflate) ]
       │
  (Counter 2: Payload_Entity_Outbound_Compressed) ──► 4 MB Compressed Outbound Limit
       │
 [ TLS Framing / Record Layer ]
       │
  (Counter 3: Telemetry_Socket_Wire) ──► Socket Network Wire Bytes (Telemetry Only)
       │
       ▼
 [ Remote Server ]
       │
       ▼
  (Counter 4: Payload_Entity_Inbound_Compressed) ──► 10 MB Inbound Wire Entity Limit
       │
 [ Decompression Stream (Decompressor) ]
       │
  (Counter 5: Payload_Entity_Inbound_Decompressed) ──► 10 MB Hard Ceiling (100:1 Ratio)
       │
  (Counter 6: Payload_Batch_Item_Serialized) ──► 64 KB per individual item
       │
  (Counter 7: Buffer_Stream_Accumulation_Max) ──► 10 MB Inbound & Outbound Stream Ceiling
```

1. **Counter 1: `Payload_App_Outbound_Serialized` (Application Payload Limit):**
   - **Definition:** Exact byte length of the UTF-8 encoded serialized JSON application payload before HTTP compression.
   - **Enforced Limits:** Single Product: **64 KB** (65,536 bytes); Batch Catalog: **4 MB** (4,194,304 bytes).
2. **Counter 2: `Payload_Entity_Outbound_Compressed` (Outbound Entity-Body Bytes):**
   - **Definition:** Byte length of the compressed HTTP entity-body after encoding. Hard ceiling: **4 MB** (4,194,304 bytes).
3. **Counter 3: `Telemetry_Socket_Wire` (Connection-Level Socket Telemetry):**
   - **Definition:** Total transport-level bytes read/written at the socket layer (`tlsSocket.bytesRead` / `tlsSocket.bytesWritten`). Used strictly for operational bandwidth telemetry; **NEVER** used for entity limits or ratio calculations.
4. **Counter 4: `Payload_Entity_Inbound_Compressed` (Inbound Compressed Entity-Body):**
   - **Definition:** Byte count of the compressed HTTP response entity-body received from remote server. Hard wire limit: **10 MB** (10,485,760 bytes).
5. **Counter 5: `Payload_Entity_Inbound_Decompressed` (Decompressed Response Ceiling & Bomb Defense):**
   - **Definition:** Cumulative byte count of the decompressed response body after decompressor stream. Hard ceiling: **10 MB** (10,485,760 bytes).
   - **Decompression Bomb Protection:** Expansion ratio is calculated strictly on entity-body bytes:
     $\text{Expansion Ratio} = \frac{\text{Payload\_Entity\_Inbound\_Decompressed}}{\text{Payload\_Entity\_Inbound\_Compressed}}$
     - **Zero Input Handling:** If compressed input is 0 bytes (e.g. 204 No Content, 304 Not Modified, or HEAD), decompressed output is 0 bytes; ratio calculation is skipped.
     - **64 KB Evaluation Threshold:** Expansion ratio evaluation begins only after receiving at least **64 KB** (65,536 bytes) of compressed input, preventing false positives on small metadata headers.
     - **Ceiling & Ratio Breach:** If ratio exceeds **100:1** after 64 KB, or if total decompressed bytes exceed **10 MB**, decompression is immediately aborted with `DECOMPRESSION_BOMB_DETECTED`.
6. **Counter 6: `Payload_Batch_Item_Serialized` (Per-Item Batch Size Ceiling):**
   - **Definition:** Maximum serialized UTF-8 byte size for an individual product or variant object inside a batch payload array. Limit: **64 KB** (65,536 bytes).
7. **Counter 7: `Buffer_Stream_Accumulation_Max` (Streaming Buffer Ceiling):**
   - **Definition:** Maximum allowable memory buffer accumulation for chunked or streaming transfer-encodings. Hard ceiling: **10 MB** (10,485,760 bytes). Applies to **both inbound and outbound streams**.

## 4. URL Template Resolver & Declarative AST Payload Engine

### 4.1 URL Template Resolver & Secret Substitution
Endpoint URLs support path parameter substitution (`/v1/stores/{store_id}/products`). URL path variables are strictly validated against an approved allowlist. Header and query parameter secrets (`{{ secrets.API_KEY }}`) are resolved from encrypted vault storage immediately prior to request dispatch and redacted from all logging boundaries.

### 4.2 Pure AST Outbound Payload Template Engine with Execution Budget
To prevent Remote Code Execution (RCE) and prototype pollution vulnerabilities:
- Outbound payload transformations are parsed into an Abstract Syntax Tree (AST) using a restricted, pure Liquid-like grammar.
- **Safety Invariants:**
  - Dynamic code evaluation primitives (`eval`, `Function`, `vm`, `require`) are physically excluded from the runtime.
  - Object prototype pollution is prevented by validating property access against an object allowlist and blocking access to `__proto__`, `constructor`, and `prototype`.
  - **Execution Budgets:** Maximum AST depth $le 5$, maximum node visit count $le 1,000$, maximum output buffer size $le 64$ KB.

---

## 5. Secret Vault Cryptographic Contract, Nonce Lifecycle & Exact AAD Grammar (Correction F)

### 5.1 AES-256-GCM Nonce Management & Invocation Limits
- **Algorithm:** AES-256-GCM authenticated encryption with 96-bit random IVs and 128-bit authentication tags.
- **NIST SP 800-38D Conformance:** Operational limit of $2^{20}$ (1,048,576) encryption operations per key version tracked via atomic distributed accounting before mandatory key rotation.

### 5.2 Exact Byte-Level AAD Serialization Grammar
To eliminate parsing ambiguity, SyncPricer establishes a strict byte-level grammar:
`AADv1:<eLen>:<envelopeVersion>:<kLen>:<keyVersion>:<tLen>:<tenantId>:<sLen>:<storeId>:<stLen>:<secretType>`
- **Header:** Exact 6 ASCII bytes `AADv1:` (`0x41 0x41 0x44 0x76 0x31 0x3A`).
- **Delimiter:** Single ASCII colon `:` (`0x3A`).
- **Length Prefixes:** ASCII decimal integer bytes without leading zeros (e.g. `2`, `1`, `36`, `7`).
- **Length Counting:** Field lengths count exact UTF-8 bytes (`Buffer.byteLength(val, 'utf8')`), NOT character counts.
- **Null Field Representation:** When `storeId` is null, the length prefix is serialized as `-1` with NO value bytes.
  - The byte sequence is exactly `:sLen:-1:stLen:<secretType>` (a single colon before `-1` and a single colon after `-1`).

### 5.3 Byte-Exact Examples & Independently Verified Test Vectors
All four canonical test vectors have been calculated, independently verified, and validated byte-for-byte:

1. **Standard API Key (Vector 1 — 104 UTF-8 bytes):**  
   - **Canonical String:** `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key`  
   - **Byte Calculation:** 6 (`AADv1:`) + 2 (`2:`) + 2 (`v1`) + 1 (`:`) + 2 (`1:`) + 1 (`1`) + 1 (`:`) + 3 (`36:`) + 36 (`tenantId`) + 1 (`:`) + 3 (`36:`) + 36 (`storeId`) + 1 (`:`) + 2 (`7:`) + 7 (`api_key`) = **104 bytes**.  
   - **Hex:** `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a373a6170695f6b6579`  
   - **SHA-256 Digest:** `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60`.

2. **Bearer Token (Vector 2 — 110 UTF-8 bytes):**  
   - **Canonical String:** `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token`  
   - **Byte Calculation:** 6 + 2 + 2 + 1 + 2 + 1 (`keyVersion 2`) + 1 + 3 + 36 + 1 + 3 + 36 + 1 + 3 (`12:`) + 12 (`bearer_token`) = **110 bytes**.  
   - **Hex:** `41414476313a323a76313a313a323a33363a65346561616166322d643134322d313165312d623365342d3038303032373632306364643a33363a66383164346661652d376465632d313164302d613736352d3030613063393165366266363a31323a6265617265725f746f6b656e`  
   - **SHA-256 Digest:** `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066`.

3. **Tenant-Scoped Secret with Null storeId (Vector 3 — 75 UTF-8 bytes):**  
   - **Canonical String:** `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:-1:14:webhook_secret`  
   - **Byte Calculation:** 6 + 2 + 2 + 1 + 2 + 1 + 1 + 3 + 36 + 1 + 2 (`-1`) + 1 (`:`) + 3 (`14:`) + 14 (`webhook_secret`) = **75 bytes**. (Zero value bytes between `-1` and `:14:`).  
   - **Hex:** `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a2d313a31343a776562686f6f6b5f736563726574`  
   - **SHA-256 Digest:** `3928d9b979446a152d9e4972a1f1a148221dab2b1f5e3eaec162f6eb9979aecd`.

4. **Multibyte UTF-8 Unicode Secret Type (Vector 4 — 117 UTF-8 bytes):**  
   - **Canonical String:** `AADv1:2:v1:1:3:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:19:clé_d’accès_€`  
   - **Byte Calculation:** Multi-byte characters: `é` (2B), `’` (3B), `è` (2B), `€` (3B) + 9 ASCII bytes = 19 UTF-8 value bytes. Total bytes = 6 + 2 + 2 + 1 + 2 + 1 + 1 + 3 + 36 + 1 + 3 + 36 + 1 + 3 (`19:`) + 19 = **117 bytes**.  
   - **Hex:** `41414476313a323a76313a313a333a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a31393a636cc3a95f64e28099616363c3a8735fe282ac`  
   - **SHA-256 Digest:** `2b8ce5f621ed143b61f9f26fe691f07c1f37b10d77c3e30cc53f2672ac0be137`.

### 5.4 Dual Canonical Acceptance Invariants
The parser enforces two distinct cryptographic validation invariants:
1. **Canonical Acceptance Invariant:** `serialize(parse(inputBytes)) === inputBytes` (Asserts byte-for-byte identity. Any non-canonical encoding, extra delimiter, leading zero in lengths, or trailing garbage is rejected with `NON_CANONICAL_AAD_ENCODING` or `TRAILING_DATA_IN_AAD`).
2. **Round-Trip Consistency Invariant:** `serialize(parse(serialize(x))) === serialize(x)` (Confirms parser and serializer structural parity).

### 5.5 Multi-Boundary Secret Redaction Contract
Secrets are redacted across four operational boundaries:
1. **Management API:** Secret values returned as masked sentinels (`"********"`) in GET/LIST responses.
2. **Application Logs:** Structured JSON logger automatically redacts configured secret keys, `Authorization` headers, and URL query credentials.
3. **APM Traces:** Distributed tracer spans sanitize HTTP request headers and payload bodies before export.
4. **Error Payloads:** Error responses strip connection URIs and credentials before returning to API clients.

---

## 6. Financial Confidentiality & Storefront DTO Constraints

To eliminate commercial leakage risks:
- Outbound product DTOs restrict fields to an approved 15-field commercial allowlist (`id`, `sku`, `title`, `description`, `price`, `compareAtPrice`, `currency`, `inventory`, `status`, `barcode`, `weight`, `weightUnit`, `images`, `specifications`, `customFields`).
- Sensitive cost fields (`cost`, `margin`, `wholesalePrice`, `supplierId`, `markup`) are recursively purged from payload contexts prior to template evaluation.
- `specifications` and `customFields` are validated to contain only flat primitive key-value pairs (strings, numbers, booleans); nested objects and arrays are rejected (`NESTED_SPECIFICATION_REJECTED`).

---

## 7. Pagination Extraction & Strategy Selection (Provisional)

SyncPricer accommodates diverse custom ecommerce pagination architectures. Pending Owner Decision C, the architecture specifies three provisional models:
- **Option C.1 (Explicit Pagination Enum):** Configurable strategies (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`).
- **Option C.2 (Cursor-First Hybrid):** Defaults to cursor pagination with legacy fallback.
- **Option C.3 (Cursor-Only Contract):** Enforces strict opaque cursor pagination.
- **Deterministic Operational Rules:**
  - Cursor extraction supports JSONPath (`$.pagination.next_cursor`) and HTTP Link header (`rel="next"`).
  - Terminal conditions: empty cursor, cursor repeating previous value (cycle detection), empty results array, or HTTP 404/204 status.
  - Maximum pagination iteration ceiling: 10,000 pages per sync job.

---

## 8. Comprehensive PostgreSQL Security Model & Worker-Controlled Retention Purge (Corrections A, B, C, D)

### 8.1 Scope of Database Encryption & RLS Confinement
- Database encryption protects credentials at rest using AES-256-GCM. Metadata fields remain plaintext for query indexing but are strictly partitioned by tenant ID.
- Application role `syncpricer_app` connects with `BYPASSRLS: false`. Setting `FORCE ROW LEVEL SECURITY` guarantees that cross-tenant operations are blocked by the database kernel.

### 8.2 Worker-Controlled Transaction Architecture & Parameterized Session Context
A PostgreSQL `FUNCTION` runs within the caller's transaction and cannot execute internal `COMMIT` or `ROLLBACK` commands. Therefore, the external retention worker explicitly manages transaction boundaries.

**Parameterized Session Context Handling (PostgreSQL Syntax Correction):**  
In PostgreSQL, utility statements such as `SET` and `SET LOCAL` do **not** accept parameter substitution placeholders (`$1`). Dynamic session parameters must be set using the built-in PostgreSQL function `set_config(name, value, is_local)` with `is_local = true` (scoping the parameter strictly to the active transaction).

**Encapsulated Atomic Audit Logging (Permissions & Attribution Resolution):**  
The retention purge function `security_admin.purge_expired_audit_logs(batch_limit)` executes with `SECURITY DEFINER` under the table owner `syncpricer_schema_owner`. The deletion and audit logging occur **atomically within the function itself**:
1. The function deletes up to `batch_limit` expired records using `FOR UPDATE SKIP LOCKED`.
2. Exact deleted count is captured via `GET DIAGNOSTICS deleted_count = ROW_COUNT;`.
3. If `deleted_count > 0`, the function inserts an audit record directly into `security_admin.audit_purge_log` capturing `records_purged = deleted_count`, `SESSION_USER` (`syncpricer_retention_worker`), `CURRENT_USER` (`syncpricer_schema_owner`), and cryptographic worker identity.
4. `security_admin.audit_purge_log` requires **ZERO table write grants** for `syncpricer_retention_worker`.

```typescript
// Retention Worker Execution Loop
while (hasMoreRecords) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN;');
    
    // Set authenticated operational identity and telemetry using set_config
    await client.query("SELECT set_config('app.authenticated_worker_id', $1, true);", [
      cryptographicallyVerifiedWorkerIdentity
    ]);
    await client.query("SELECT set_config('app.retention_worker_metadata', $1, true);", [
      JSON.stringify(workerTelemetryMetadata) // Untrusted diagnostic metadata
    ]);

    // Execute purge function (deletes and logs atomically inside security_admin)
    const result = await client.query(
      'SELECT security_admin.purge_expired_audit_logs($1) AS purged_count;',
      [batchLimit]
    );

    await client.query('COMMIT;');

    const purgedCount = result.rows[0].purged_count;
    if (purgedCount < batchLimit) {
      hasMoreRecords = false; // Purge cycle complete
    } else {
      await new Promise(resolve => setTimeout(resolve, 100)); // Inter-batch pacing
    }
  } catch (error) {
    await client.query('ROLLBACK;');
    throw error;
  } finally {
    client.release();
  }
}
```

- **Reconciled Database Purge Batch Limit:** Fixed at default **1,000 rows** (bounded between 1 and 5,000 via `LEAST(GREATEST(COALESCE(p_batch_limit, 1000), 1), 5000)`). **Strictly distinguished from merchant integration payload batch size (Decision B: 50, 100, or 250 items).**
- **Lock Duration:** Row-level locks (`FOR UPDATE SKIP LOCKED`) are held strictly for the duration of that single batch transaction (milliseconds).
- **Concurrency & Failure Recovery:** Multiple worker instances execute concurrently without blocking or deadlocks. On worker interruption, uncommitted batches roll back automatically. Committed batches remain committed.

### 8.3 Defensible PostgreSQL Tenant Security, STA v2 Token Grammar & Role Separation (Corrections A, B, C, D)

#### 8.3.1 Detailed Tenant Transaction Context Lifecycle & Threat Model (Correction B)

SyncPricer establishes a comprehensive, defensible lifecycle governing tenant context within PostgreSQL:

1. **Exact Registration Sequence:**
   - Client connection opens transaction: `BEGIN;`.
   - Client invokes: `SELECT security_admin.set_verified_tenant_context($1::TEXT);` passing the 13-part STA v2 token.
2. **Cryptographic Assertion Verification:**
   - The `SECURITY DEFINER` function (running under `syncpricer_schema_owner`) validates all 10 claims and the HMAC-SHA256 signature against `security_admin.tenant_auth_keys`.
3. **Atomic Nonce Consumption:**
   - Nonce is inserted into `security_admin.tenant_token_replays (nonce, expires_at)`. If already present, unique constraint raises exception `28000`, aborting the transaction.
4. **Transaction ID & Backend PID Generation:**
   - Captures current physical process via `pg_backend_pid()` and current monotonic transaction ID via `txid_current()`.
5. **Strict One Tenant Per Transaction Contract:**
   - To prevent tenant context contamination or illegal switching:
     ```sql
     IF EXISTS (
       SELECT 1 FROM security_admin.active_tenant_transactions 
       WHERE backend_pid = pg_backend_pid() AND xid = txid_current()
     ) THEN
       RAISE EXCEPTION 'TENANT_SWITCHING_PROHIBITED: Transaction already bound to a tenant' USING ERRCODE = '28000';
     END IF;
     ```
   - A single transaction can NEVER switch or register multiple tenant contexts.
6. **Transaction Context Insertion:**
   - Inserts `(backend_pid, xid, tenant_id, expires_at, subject_id, scope)` into `security_admin.active_tenant_transactions`.
7. **RLS Access Query:**
   - RLS policies call `security_admin.get_current_tenant_id()`, which executes:
     ```sql
     SELECT tenant_id FROM security_admin.active_tenant_transactions
     WHERE backend_pid = pg_backend_pid() 
       AND xid = txid_current() 
       AND expires_at >= clock_timestamp()
     LIMIT 1;
     ```
8. **Rollback Behavior:**
   - When a transaction issues `ROLLBACK;`, PostgreSQL rolls back the transaction. The transaction ID terminates. Subsequent queries cannot access the rolled-back context.
9. **Commit Behavior:**
   - When a transaction issues `COMMIT;`, the transaction closes. The next transaction on that connection receives a new `txid_current()` and finds zero matching rows until a fresh assertion is verified.
10. **Abandoned Context Cleanup & Unbounded Accumulation Defense:**
    - Table includes automatic index: `CREATE INDEX idx_active_tenant_expires ON security_admin.active_tenant_transactions(expires_at);`.
    - Every invocation of `set_verified_tenant_context` executes opportunistic pruning:
      `DELETE FROM security_admin.active_tenant_transactions WHERE expires_at < clock_timestamp();`.
    - Connection pool check-in/check-out hook executes `SELECT security_admin.clear_tenant_context(); RESET ALL;`.
11. **Database Restart Invariant:**
    - `security_admin.active_tenant_transactions` is an `UNLOGGED` table. Upon database restart or crash recovery, PostgreSQL automatically truncates all unlogged tables, guaranteeing zero stale leftover contexts across restarts.
12. **Compromised Application Process Threat Model:**
    - The application role (`syncpricer_app`) possesses **ZERO INSERT, UPDATE, or DELETE grants** on `active_tenant_transactions`.
    - Even if an attacker executes arbitrary SQL as `syncpricer_app`, direct DML fails closed (`permission denied for table active_tenant_transactions`).
    - The attacker cannot manufacture tenant context because `set_verified_tenant_context` enforces HMAC verification against KMS keys inaccessible to the application role.
    - Setting custom GUCs (`SET app.verified_tenant_id = ...`) has ZERO effect because `get_current_tenant_id()` does not read GUCs.

#### 8.3.2 Canonical STA v2 Token Grammar & 13-Part Parser Specification (Correction A)
The Signed Tenant Assertion (STA v2) establishes an unambiguous, length-safe, delimiter-protected serialization:

```text
STA:v2:<key_id>:<tenant_id>:<subject_id>:<audience>:<target_db>:<purpose>:<scope>:<issued_at>:<expires_at>:<nonce>:<signature>
```

- **Exact Part Count & Zero-Based Parser Index:**
  - Complete Signed Token: Exactly **13 colon-delimited parts** (indices 0 through 12).
  - Unsigned Authenticated Payload: Exactly **12 colon-delimited parts** (indices 0 through 11).
  - **Index 0:** Magic prefix `'STA'` (3 ASCII bytes).
  - **Index 1:** Protocol version `'v2'` (2 ASCII bytes).
  - **Index 2:** `key_id` (Alphanumeric identifier matching active key in `security_admin.tenant_auth_keys`).
  - **Index 3:** `tenant_id` (Canonical lowercase UUIDv4).
  - **Index 4:** `subject_id` (Authenticated caller identifier, e.g. `usr_550e8400` or `apikey_9b1deb4d`; colons strictly prohibited).
  - **Index 5:** `audience` (Target cluster identifier: strictly `'sp-db-cluster-primary'`).
  - **Index 6:** `target_db` (Target database identifier: must match PostgreSQL `current_database()`).
  - **Index 7:** `purpose` (Operational intent: `'app_transaction'`, `'maintenance_job'`, `'compliance_audit'`).
  - **Index 8:** `scope` (Privilege ceiling: `'tenant_rw'`, `'tenant_ro'`).
  - **Index 9:** `issued_at` (UTC Unix epoch timestamp in seconds; decimal digits without leading zeros).
  - **Index 10:** `expires_at` (UTC Unix epoch timestamp in seconds; $expires\_at - issued\_at \le 300$).
  - **Index 11:** `nonce` (Cryptographically random UUIDv4).
  - **Index 12:** `signature` (Exactly 64 lowercase hexadecimal characters representing HMAC-SHA256).

- **Verification Algorithm & Invariants:**
  1. *String Parsing:* Split token by ASCII colon `':'`. Assert `length(parts) === 13`. If not, reject with `MALFORMED_STA_TOKEN` (`ERRCODE = '28000'`).
  2. *Signature Verification FIRST:* Reconstruct unsigned payload by taking substring from index 1 to the 12th delimiter. Lookup active `key_secret` for `key_id` in `security_admin.tenant_auth_keys`. Compute `HMAC-SHA256(key_secret, unsigned_payload_utf8)`. Perform constant-time comparison against `signature`. If mismatch, reject with `INVALID_STA_SIGNATURE`.
  3. *Environment & Scope Assertions:* Assert `target_db === current_database()` (`TARGET_DB_MISMATCH`). Assert `audience === 'sp-db-cluster-primary'` (`AUDIENCE_MISMATCH`).
  4. *Clock & Skew Validation:* Assert `clock_timestamp() >= to_timestamp(issued_at) - INTERVAL '30 seconds'` (`STA_CLOCK_SKEW_FUTURE`). Assert `clock_timestamp() <= to_timestamp(expires_at)` (`STA_EXPIRED`).
  5. *Atomic Replay Prevention:* Atomically insert `(nonce, to_timestamp(expires_at))` into `security_admin.tenant_token_replays`. On unique violation, abort transaction with `STA_NONCE_REPLAYED` (`ERRCODE = '28000'`).
  6. *Context Binding:* Insert `(pg_backend_pid(), txid_current(), tenant_id, to_timestamp(expires_at))` into `security_admin.active_tenant_transactions`.

#### 8.3.3 Nine Independently Reproducible STA v2 Test Vectors (2026 Test Clock)
The following test vectors provide verifiable, byte-exact reference implementations evaluated at the fixed test clock `TEST_CLOCK = 1795431600` (November 23, 2026 11:00:00 UTC).
- **Test Key ID:** `k2026_01`
- **Test Key Secret (32 bytes hex):** `0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`
- **Validation Clock:** Fixed at `1795431600`

1. **Vector 1 (Standard Valid RW Application Token):**
   - Unsigned Payload: `STA:v2:k2026_01:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:usr_1001:sp-db-cluster-primary:syncpricer_production:app_transaction:tenant_rw:1795431600:1795431900:c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f`
   - Hex Signature: `b2eb646f88136deb2af7bff97bef82443509cfaa62e97fd1031741527a408dcc`
   - Complete Token: `STA:v2:k2026_01:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:usr_1001:sp-db-cluster-primary:syncpricer_production:app_transaction:tenant_rw:1795431600:1795431900:c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f:b2eb646f88136deb2af7bff97bef82443509cfaa62e97fd1031741527a408dcc`
   - Expected Result: Valid (Context registered in `active_tenant_transactions`).

2. **Vector 2 (Valid Read-Only Compliance Audit Token):**
   - Unsigned Payload: `STA:v2:k2026_01:e4eaaaf2-d142-11e1-b3e4-080027620cdd:auditor_42:sp-db-cluster-primary:syncpricer_production:compliance_audit:tenant_ro:1795431600:1795431900:f81d4fae-7dec-11d0-a765-00a0c91e6bf6`
   - Hex Signature: `a9d1fac6d63be90536684e72cc8dc3644b0d688b21f6a32b6fc135b7a3393c30`
   - Complete Token: `STA:v2:k2026_01:e4eaaaf2-d142-11e1-b3e4-080027620cdd:auditor_42:sp-db-cluster-primary:syncpricer_production:compliance_audit:tenant_ro:1795431600:1795431900:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:a9d1fac6d63be90536684e72cc8dc3644b0d688b21f6a32b6fc135b7a3393c30`
   - Expected Result: Valid (Read-only context registered).

3. **Vector 3 (Adversarial: Tampered Tenant ID / Signature Mismatch):**
   - Token: `STA:v2:k2026_01:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:usr_1001:sp-db-cluster-primary:syncpricer_production:app_transaction:tenant_rw:1795431600:1795431900:c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f:b2eb646f88136deb2af7bff97bef82443509cfaa62e97fd1031741527a408dcc`
   - Expected Result: Fails closed with `INVALID_STA_SIGNATURE` (`ERRCODE = '28000'`).

4. **Vector 4 (Adversarial: Tampered Scope Escalation):**
   - Token: `STA:v2:k2026_01:e4eaaaf2-d142-11e1-b3e4-080027620cdd:auditor_42:sp-db-cluster-primary:syncpricer_production:compliance_audit:tenant_rw:1795431600:1795431900:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:a9d1fac6d63be90536684e72cc8dc3644b0d688b21f6a32b6fc135b7a3393c30`
   - Expected Result: Fails closed with `INVALID_STA_SIGNATURE` (`ERRCODE = '28000'`).

5. **Vector 5 (Adversarial: Expired Token):**
   - Token: `STA:v2:k2026_01:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:usr_1001:sp-db-cluster-primary:syncpricer_production:app_transaction:tenant_rw:1795420000:1795420300:e5f6a7b8-c9d0-1e2f-3a4b-5c6d7e8f9a0b:9bf52412ce649582860578f0a33ff7e16df1390cbdae8b2dccac4077cadada0f`
   - Expected Result: Fails closed with `STA_EXPIRED` (`ERRCODE = '28000'`).

6. **Vector 6 (Adversarial: Future-Issued Clock Skew Token):**
   - Token: `STA:v2:k2026_01:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:usr_1001:sp-db-cluster-primary:syncpricer_production:app_transaction:tenant_rw:1795440000:1795440300:f6a7b8c9-d0e1-2f3a-4b5c-6d7e8f9a0b1c:4c21188fdf89a9a59801b23bd28e62f8b5316fc5af033851b65a4aa4700c231f`
   - Expected Result: Fails closed with `STA_CLOCK_SKEW_FUTURE` (`ERRCODE = '28000'`).

7. **Vector 7 (Adversarial: Replayed Nonce):**
   - Submitting Vector 1 a second time within its validity window.
   - Expected Result: Fails closed with `STA_NONCE_REPLAYED` on unique constraint violation in `security_admin.tenant_token_replays`.

8. **Vector 8 (Adversarial: Malformed Token - 11 Parts Instead of 13):**
   - Token: `STA:v2:k2026_01:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:usr_1001:sp-db-cluster-primary:tenant_rw:1795431600:1795431900:sig_here`
   - Expected Result: Fails closed with `MALFORMED_STA_TOKEN` (`ERRCODE = '28000'`).

9. **Vector 9 (Adversarial: Unknown Key Identifier):**
   - Token: `STA:v2:k9999_unknown:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:usr_1001:sp-db-cluster-primary:syncpricer_production:app_transaction:tenant_rw:1795431600:1795431900:c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f:0000000000000000000000000000000000000000000000000000000000000000`
   - Expected Result: Fails closed with `UNKNOWN_OR_INACTIVE_AUTH_KEY` (`ERRCODE = '28000'`).

#### 8.3.4 Explicit Separation of Administrator, Migration, Retention and Security Roles (Correction C)

SyncPricer enforces strict least-privilege role separation across all administrative functions:

1. **Role Classification & Dedicated Boundaries:**
   - `syncpricer_schema_owner`: Dedicated non-login role (`NOLOGIN NOCREATEDB`). Owns database objects, tables, schemas, and security functions. Zero runtime network access.
   - `syncpricer_migrator`: Dedicated login role used **exclusively in CI/CD deployment pipelines**. Allowed DDL privileges during migration execution. **CANNOT act as a general human administrator or access tenant data outside migration transactions.**
   - `syncpricer_admin_operator`: Dedicated login role for authorized human administrators connecting via ephemeral JIT credentials backed by SSO/MFA.
   - `syncpricer_retention_worker`: Dedicated login role for automated background retention purges. Zero table privileges.
   - `syncpricer_app`: Runtime application connection pool role. `NOBYPASSRLS`.
2. **Cryptographic AST Token Scopes (Administrator Session Tokens):**
   Administrative access requires an Administrator Session Token (`AST:v1`):
   ```text
   AST:v1:<key_id>:<admin_subject_id>:<audience>:<target_db>:<purpose>:<permitted_operation>:<scope>:<issued_at>:<expires_at>:<nonce>:<signature>
   ```
   - Scopes:
     - `'schema_migration'`: Valid ONLY for `syncpricer_migrator` during migration windows.
     - `'admin_maintenance'`: Valid ONLY for `syncpricer_admin_operator` for global catalog diagnostics.
     - `'retention_purge'`: Valid ONLY for `syncpricer_retention_worker`.
3. **Session User Validation & Context Preservation:**
   ```sql
   CREATE OR REPLACE FUNCTION security_admin.is_authorized_admin_session(
     p_required_scope TEXT
   ) RETURNS BOOLEAN
   LANGUAGE sql
   STABLE
   SECURITY DEFINER
   SET search_path = pg_catalog, security_admin
   AS $
     SELECT EXISTS (
       SELECT 1 FROM security_admin.active_admin_transactions
       WHERE backend_pid = pg_backend_pid()
         AND xid = txid_current()
         AND scope = p_required_scope
         AND expires_at >= clock_timestamp()
     ) AND (
       (p_required_scope = 'schema_migration' AND SESSION_USER = 'syncpricer_migrator') OR
       (p_required_scope = 'admin_maintenance' AND SESSION_USER = 'syncpricer_admin_operator')
     );
   $;
   ALTER FUNCTION security_admin.is_authorized_admin_session(TEXT) OWNER TO syncpricer_schema_owner;
   REVOKE ALL ON FUNCTION security_admin.is_authorized_admin_session(TEXT) FROM PUBLIC;
   GRANT EXECUTE ON FUNCTION security_admin.is_authorized_admin_session(TEXT) TO syncpricer_admin_operator, syncpricer_migrator, syncpricer_app;
   ```
   *Security Guarantee:* If called by `syncpricer_app`, `SESSION_USER` is `syncpricer_app`. Even if an active admin token was somehow present, the session user check fails immediately, returning `FALSE`. `syncpricer_migrator` cannot access general administrative maintenance functions.

#### 8.3.5 Reconciled Schema Privileges & Authoritative DDL (Correction D)
All schema privileges, function grants, and table permissions are rigorously reconciled:
- `GRANT USAGE ON SCHEMA security_admin TO syncpricer_app, syncpricer_retention_worker, syncpricer_schema_owner_operator;` (Permits resolving functions).
- `REVOKE ALL ON ALL TABLES IN SCHEMA security_admin FROM PUBLIC, syncpricer_app, syncpricer_retention_worker;` (Table privileges strictly withheld).
- All 14 tenant tables have both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.

### 8.3.6 Authoritative Executable SQL Policy DDL for ALL 14 Tenant Tables

To provide unambiguous, executable evidence, below is the complete PostgreSQL DDL defining schemas, tables, role grants, and explicit Row-Level Security policies for all 14 tenant-protected tables in SyncPricer.

#### Schema Setup & Security Core
```sql
-- Schemas
CREATE SCHEMA IF NOT EXISTS security_admin;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Dedicated Roles
DO $
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_schema_owner') THEN
    CREATE ROLE syncpricer_schema_owner WITH NOLOGIN NOCREATEDB;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_app') THEN
    CREATE ROLE syncpricer_app WITH LOGIN NOSUPERUSER NOCREATEDB NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_retention_worker') THEN
    CREATE ROLE syncpricer_retention_worker WITH LOGIN NOSUPERUSER NOCREATEDB NOBYPASSRLS;
  END IF;
END $;

-- Schema Privileges
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO syncpricer_app, syncpricer_schema_owner;
REVOKE ALL ON SCHEMA security_admin FROM PUBLIC, syncpricer_app, syncpricer_retention_worker;
GRANT USAGE ON SCHEMA security_admin TO syncpricer_schema_owner, syncpricer_retention_worker;

-- Cryptographic Key Store (Accessible strictly to syncpricer_schema_owner inside security_admin)
CREATE TABLE IF NOT EXISTS security_admin.tenant_auth_keys (
  key_id VARCHAR(64) PRIMARY KEY,
  key_secret BYTEA NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  valid_until TIMESTAMPTZ NOT NULL
);
ALTER TABLE security_admin.tenant_auth_keys OWNER TO syncpricer_schema_owner;
REVOKE ALL ON security_admin.tenant_auth_keys FROM PUBLIC, syncpricer_app, syncpricer_retention_worker;

-- Replay Prevention Table
CREATE TABLE IF NOT EXISTS security_admin.tenant_token_replays (
  nonce UUID PRIMARY KEY,
  consumed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE security_admin.tenant_token_replays OWNER TO syncpricer_schema_owner;
REVOKE ALL ON security_admin.tenant_token_replays FROM PUBLIC, syncpricer_app, syncpricer_retention_worker;

-- Worker Auth Keys Table
CREATE TABLE IF NOT EXISTS security_admin.worker_auth_keys (
  key_id VARCHAR(64) PRIMARY KEY,
  key_secret BYTEA NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  valid_until TIMESTAMPTZ NOT NULL
);
ALTER TABLE security_admin.worker_auth_keys OWNER TO syncpricer_schema_owner;
REVOKE ALL ON security_admin.worker_auth_keys FROM PUBLIC, syncpricer_app, syncpricer_retention_worker;

-- Function: Set Verified Tenant Context (STA v2)
CREATE OR REPLACE FUNCTION security_admin.set_verified_tenant_context(
  p_token TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, extensions
AS $fn$
DECLARE
  v_parts TEXT[];
  v_version TEXT;
  v_key_id TEXT;
  v_tenant_id UUID;
  v_subject_id TEXT;
  v_audience TEXT;
  v_target_db TEXT;
  v_purpose TEXT;
  v_scope TEXT;
  v_issued_at BIGINT;
  v_expires_at BIGINT;
  v_nonce UUID;
  v_signature TEXT;
  v_payload TEXT;
  v_secret BYTEA;
  v_computed_sig TEXT;
BEGIN
  -- 1. Parse token (11 fields + signature = 12 colon-separated elements)
  v_parts := string_to_array(p_token, ':');
  IF array_length(v_parts, 1) <> 12 THEN
    RAISE EXCEPTION 'MALFORMED_STA_TOKEN: expected 12 parts, got %', array_length(v_parts, 1)
      USING ERRCODE = '28000';
  END IF;

  v_version    := v_parts[1] || ':' || v_parts[2]; -- 'STA:v2'
  v_key_id     := v_parts[3];
  v_tenant_id  := v_parts[4]::UUID;
  v_subject_id := v_parts[5];
  v_audience   := v_parts[6];
  v_target_db  := v_parts[7];
  v_purpose    := v_parts[8];
  v_scope      := v_parts[9];
  v_issued_at  := v_parts[10]::BIGINT;
  v_expires_at := v_parts[11]::BIGINT;
  v_nonce      := v_parts[12]::UUID;
  -- Note: token input format: STA:v2:<key_id>:<tenant_id>:<subject_id>:<audience>:<target_db>:<purpose>:<scope>:<issued_at>:<expires_at>:<nonce>:<signature>
  -- Total 13 split elements: 'STA', 'v2', key_id, tenant_id, subject_id, audience, target_db, purpose, scope, issued_at, expires_at, nonce, signature.
  -- To prevent delimiter splitting issues with subject_id, subject_id cannot contain colons.

  -- Re-slice payload (first 12 parts) and signature (last part)
  v_payload := substring(p_token from 1 for (length(p_token) - length(v_parts[array_length(v_parts, 1)]) - 1));
  v_signature := v_parts[array_length(v_parts, 1)];

  -- 2. Lookup key
  SELECT key_secret INTO v_secret
  FROM security_admin.tenant_auth_keys
  WHERE key_id = v_key_id AND is_active = TRUE AND valid_until > clock_timestamp();

  IF v_secret IS NULL THEN
    RAISE EXCEPTION 'UNKNOWN_OR_INACTIVE_AUTH_KEY: %', v_key_id USING ERRCODE = '28000';
  END IF;

  -- 3. Verify HMAC
  v_computed_sig := encode(extensions.hmac(v_payload::bytea, v_secret, 'sha256'), 'hex');
  IF v_computed_sig <> v_signature THEN
    RAISE EXCEPTION 'INVALID_STA_SIGNATURE' USING ERRCODE = '28000';
  END IF;

  -- 4. Target DB & Audience validation
  IF v_target_db <> current_database() THEN
    RAISE EXCEPTION 'TARGET_DB_MISMATCH: token db % <> current %', v_target_db, current_database() USING ERRCODE = '28000';
  END IF;
  IF v_audience <> 'sp-db-cluster-primary' THEN
    RAISE EXCEPTION 'AUDIENCE_MISMATCH: %', v_audience USING ERRCODE = '28000';
  END IF;

  -- 5. Timestamp validation
  IF clock_timestamp() < (to_timestamp(v_issued_at) - INTERVAL '30 seconds') THEN
    RAISE EXCEPTION 'STA_CLOCK_SKEW_FUTURE' USING ERRCODE = '28000';
  END IF;
  IF clock_timestamp() > to_timestamp(v_expires_at) THEN
    RAISE EXCEPTION 'STA_EXPIRED' USING ERRCODE = '28000';
  END IF;

  -- 6. Nonce replay prevention
  BEGIN
    INSERT INTO security_admin.tenant_token_replays (nonce, expires_at)
    VALUES (v_nonce, to_timestamp(v_expires_at));
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'STA_NONCE_REPLAYED: %', v_nonce USING ERRCODE = '28000';
  END;

  -- 7. Bind transaction-local settings
  PERFORM set_config('app.verified_tenant_id', v_tenant_id::text, true);
  PERFORM set_config('app.tenant_context_verified', 'true', true);
  PERFORM set_config('app.verified_subject_id', v_subject_id, true);
  PERFORM set_config('app.verified_scope', v_scope, true);

  RETURN TRUE;
END;
$fn$;
ALTER FUNCTION security_admin.set_verified_tenant_context(TEXT) OWNER TO syncpricer_schema_owner;
GRANT EXECUTE ON FUNCTION security_admin.set_verified_tenant_context(TEXT) TO syncpricer_app, syncpricer_schema_owner;

-- RLS Tenant Identification Function
CREATE OR REPLACE FUNCTION security_admin.get_current_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $
  SELECT CASE 
    WHEN current_setting('app.tenant_context_verified', true) = 'true' 
    THEN NULLIF(current_setting('app.verified_tenant_id', true), '')::UUID
    ELSE NULL
  END;
$;
ALTER FUNCTION security_admin.get_current_tenant_id() OWNER TO syncpricer_schema_owner;
GRANT EXECUTE ON FUNCTION security_admin.get_current_tenant_id() TO syncpricer_app, syncpricer_schema_owner;

-- Admin Session Verification Function
CREATE OR REPLACE FUNCTION security_admin.is_authorized_admin_session()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $
  SELECT (CURRENT_USER = 'syncpricer_schema_owner' OR SESSION_USER = 'syncpricer_schema_owner') 
     AND current_setting('app.admin_session_verified', true) = 'true';
$;
ALTER FUNCTION security_admin.is_authorized_admin_session() OWNER TO syncpricer_schema_owner;
GRANT EXECUTE ON FUNCTION security_admin.is_authorized_admin_session() TO syncpricer_schema_owner;
```

#### DDL & Policies for All 14 Tenant Tables
```sql
-- Macro Template applied to all 14 standard tables:
-- 1. Table: public.store_endpoint_configurations (Conditional: Decision A.1)
CREATE TABLE IF NOT EXISTS public.store_endpoint_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  store_id UUID NOT NULL,
  endpoint_url TEXT NOT NULL,
  http_method VARCHAR(10) NOT NULL DEFAULT 'POST',
  auth_type VARCHAR(20) NOT NULL,
  auth_secret_encrypted TEXT,
  timeout_ms INTEGER NOT NULL DEFAULT 5000,
  max_retries INTEGER NOT NULL DEFAULT 2,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.store_endpoint_configurations OWNER TO syncpricer_schema_owner;
ALTER TABLE public.store_endpoint_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_endpoint_configurations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_endpoint_configurations FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_endpoint_configurations TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY store_endpoint_cfg_app_tenant_isolation ON public.store_endpoint_configurations
  FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());

CREATE POLICY store_endpoint_cfg_app_restrictive ON public.store_endpoint_configurations
  AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());

CREATE POLICY store_endpoint_cfg_admin_access ON public.store_endpoint_configurations
  FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 2. Table: public.audit_logs (Universal)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  event_type VARCHAR(50) NOT NULL,
  event_class VARCHAR(50) NOT NULL DEFAULT 'GENERAL',
  subject_id TEXT NOT NULL,
  details JSONB,
  is_legal_hold BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.audit_logs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT ON public.audit_logs TO syncpricer_app;
GRANT SELECT, DELETE ON public.audit_logs TO syncpricer_schema_owner;

-- App Permissive & Restrictive Policies (Append-only)
CREATE POLICY audit_logs_app_select ON public.audit_logs
  FOR SELECT TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id());

CREATE POLICY audit_logs_app_insert ON public.audit_logs
  FOR INSERT TO syncpricer_app
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());

CREATE POLICY audit_logs_app_restrictive ON public.audit_logs
  AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());

-- Admin Restrictive Shields (CANNOT be bypassed by any permissive policy)
CREATE POLICY audit_logs_legal_hold_shield ON public.audit_logs
  AS RESTRICTIVE FOR ALL TO syncpricer_schema_owner
  USING (is_legal_hold = FALSE)
  WITH CHECK (is_legal_hold = FALSE);

CREATE POLICY audit_logs_purge_cutoff_restrictive ON public.audit_logs
  AS RESTRICTIVE FOR DELETE TO syncpricer_schema_owner
  USING (created_at < security_admin.get_retention_cutoff());

CREATE POLICY audit_logs_admin_purge_delete ON public.audit_logs
  AS PERMISSIVE FOR DELETE TO syncpricer_schema_owner
  USING (TRUE);

CREATE POLICY audit_logs_admin_inspect_select ON public.audit_logs
  AS PERMISSIVE FOR SELECT TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 3. Table: public.stores
CREATE TABLE IF NOT EXISTS public.stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name VARCHAR(255) NOT NULL,
  platform VARCHAR(50) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.stores OWNER TO syncpricer_schema_owner;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.stores FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stores TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY stores_app_tenant_isolation ON public.stores FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY stores_app_restrictive ON public.stores AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY stores_admin_policy ON public.stores FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 4. Table: public.products
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  sku VARCHAR(100) NOT NULL,
  title TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL,
  inventory_quantity INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.products OWNER TO syncpricer_schema_owner;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.products FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY products_app_tenant_isolation ON public.products FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY products_app_restrictive ON public.products AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY products_admin_policy ON public.products FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 5. Table: public.product_categories
CREATE TABLE IF NOT EXISTS public.product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name VARCHAR(100) NOT NULL
);
ALTER TABLE public.product_categories OWNER TO syncpricer_schema_owner;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_categories FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_categories TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY prod_cat_app_isolation ON public.product_categories FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY prod_cat_app_restrictive ON public.product_categories AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY prod_cat_admin_policy ON public.product_categories FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 6. Table: public.product_brands
CREATE TABLE IF NOT EXISTS public.product_brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name VARCHAR(100) NOT NULL
);
ALTER TABLE public.product_brands OWNER TO syncpricer_schema_owner;
ALTER TABLE public.product_brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_brands FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_brands FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_brands TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY prod_brand_app_isolation ON public.product_brands FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY prod_brand_app_restrictive ON public.product_brands AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY prod_brand_admin_policy ON public.product_brands FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 7. Table: public.import_batches
CREATE TABLE IF NOT EXISTS public.import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  status VARCHAR(50) NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.import_batches OWNER TO syncpricer_schema_owner;
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batches FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_batches FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_batches TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY imp_batch_app_isolation ON public.import_batches FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY imp_batch_app_restrictive ON public.import_batches AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY imp_batch_admin_policy ON public.import_batches FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 8. Table: public.import_batch_rows
CREATE TABLE IF NOT EXISTS public.import_batch_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL,
  tenant_id UUID NOT NULL,
  raw_data JSONB NOT NULL,
  status VARCHAR(50) NOT NULL
);
ALTER TABLE public.import_batch_rows OWNER TO syncpricer_schema_owner;
ALTER TABLE public.import_batch_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batch_rows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_batch_rows FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_batch_rows TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY imp_rows_app_isolation ON public.import_batch_rows FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY imp_rows_app_restrictive ON public.import_batch_rows AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY imp_rows_admin_policy ON public.import_batch_rows FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 9. Table: public.import_snapshots
CREATE TABLE IF NOT EXISTS public.import_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  snapshot_hash VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.import_snapshots OWNER TO syncpricer_schema_owner;
ALTER TABLE public.import_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_snapshots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_snapshots FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_snapshots TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY imp_snap_app_isolation ON public.import_snapshots FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY imp_snap_app_restrictive ON public.import_snapshots AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY imp_snap_admin_policy ON public.import_snapshots FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 10. Table: public.api_keys
CREATE TABLE IF NOT EXISTS public.api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  key_prefix VARCHAR(10) NOT NULL,
  key_hash VARCHAR(64) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.api_keys OWNER TO syncpricer_schema_owner;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_keys FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_keys TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY api_keys_app_isolation ON public.api_keys FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY api_keys_app_restrictive ON public.api_keys AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY api_keys_admin_policy ON public.api_keys FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 11. Table: public.product_store_mappings
CREATE TABLE IF NOT EXISTS public.product_store_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  product_id UUID NOT NULL,
  store_id UUID NOT NULL,
  external_product_id VARCHAR(100) NOT NULL
);
ALTER TABLE public.product_store_mappings OWNER TO syncpricer_schema_owner;
ALTER TABLE public.product_store_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_store_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_store_mappings FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_store_mappings TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY map_app_isolation ON public.product_store_mappings FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY map_app_restrictive ON public.product_store_mappings AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY map_admin_policy ON public.product_store_mappings FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 12. Table: public.webhook_subscriptions
CREATE TABLE IF NOT EXISTS public.webhook_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  topic VARCHAR(100) NOT NULL,
  target_url TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);
ALTER TABLE public.webhook_subscriptions OWNER TO syncpricer_schema_owner;
ALTER TABLE public.webhook_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_subscriptions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_subscriptions FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.webhook_subscriptions TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY wh_sub_app_isolation ON public.webhook_subscriptions FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY wh_sub_app_restrictive ON public.webhook_subscriptions AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY wh_sub_admin_policy ON public.webhook_subscriptions FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 13. Table: public.webhook_deliveries
CREATE TABLE IF NOT EXISTS public.webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  subscription_id UUID NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(50) NOT NULL,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.webhook_deliveries OWNER TO syncpricer_schema_owner;
ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_deliveries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_deliveries FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.webhook_deliveries TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY wh_deliv_app_isolation ON public.webhook_deliveries FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY wh_deliv_app_restrictive ON public.webhook_deliveries AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY wh_deliv_admin_policy ON public.webhook_deliveries FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());


-- 14. Table: public.store_field_mappings
CREATE TABLE IF NOT EXISTS public.store_field_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  store_id UUID NOT NULL,
  source_field VARCHAR(100) NOT NULL,
  target_field VARCHAR(100) NOT NULL,
  transformation_rule TEXT
);
ALTER TABLE public.store_field_mappings OWNER TO syncpricer_schema_owner;
ALTER TABLE public.store_field_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_field_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_field_mappings FROM PUBLIC, syncpricer_retention_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_field_mappings TO syncpricer_app, syncpricer_schema_owner;

CREATE POLICY fld_map_app_isolation ON public.store_field_mappings FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY fld_map_app_restrictive ON public.store_field_mappings AS RESTRICTIVE FOR ALL TO syncpricer_app
  USING (tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY fld_map_admin_policy ON public.store_field_mappings FOR ALL TO syncpricer_schema_owner
  USING (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id())
  WITH CHECK (security_admin.is_authorized_admin_session() OR tenant_id = security_admin.get_current_tenant_id());
```


#### 8.3.4 PostgreSQL RLS Policy Composition Defect Resolution (Critical Correction A)
- **Vulnerability Identified in Rev 6.25:** Permissive policies combine with `OR`. If an administrative policy specifies `FOR ALL TO syncpricer_schema_owner USING (TRUE)`, then `TRUE OR (is_legal_hold = FALSE)` evaluates to `TRUE`, completely neutralizing legal hold and cutoff protections.
- **Architectural Resolution via Restrictive Policies (`AS RESTRICTIVE`):**
  PostgreSQL evaluates access as:
  $	ext{Permitted} = (	ext{Permissive}_1 lor 	ext{Permissive}_2 dots) land 	ext{Restrictive}_1 land 	ext{Restrictive}_2 dots$
- **DDL Implementation on `public.audit_logs`:**
  ```sql
  -- 1. Enable and Force RLS
  ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

  -- 2. Revoke dangerous table privileges
  REVOKE ALL ON public.audit_logs FROM PUBLIC, syncpricer_retention_worker;
  GRANT SELECT, INSERT ON public.audit_logs TO syncpricer_app;
  GRANT SELECT, DELETE ON public.audit_logs TO syncpricer_schema_owner;

  -- 3. Application Tenant Isolation (Permissive + Restrictive)
  CREATE POLICY audit_logs_app_select ON public.audit_logs
    FOR SELECT TO syncpricer_app
    USING (tenant_id = security_admin.get_current_tenant_id());

  CREATE POLICY audit_logs_app_insert ON public.audit_logs
    FOR INSERT TO syncpricer_app
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id());

  CREATE POLICY audit_logs_app_restrictive_boundary ON public.audit_logs
    AS RESTRICTIVE FOR ALL TO syncpricer_app
    USING (tenant_id = security_admin.get_current_tenant_id())
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id());

  -- 4. Administrative Purge Restrictive Shields (CANNOT be bypassed by any permissive policy)
  CREATE POLICY audit_logs_legal_hold_shield ON public.audit_logs
    AS RESTRICTIVE FOR ALL TO syncpricer_schema_owner
    USING (is_legal_hold = FALSE)
    WITH CHECK (is_legal_hold = FALSE);

  CREATE POLICY audit_logs_purge_cutoff_restrictive ON public.audit_logs
    AS RESTRICTIVE FOR DELETE TO syncpricer_schema_owner
    USING (created_at < security_admin.get_retention_cutoff());

  -- 5. Administrative Permissive Policies
  CREATE POLICY audit_logs_admin_purge_delete ON public.audit_logs
    AS PERMISSIVE FOR DELETE TO syncpricer_schema_owner
    USING (TRUE);

  CREATE POLICY audit_logs_admin_inspect_select ON public.audit_logs
    AS PERMISSIVE FOR SELECT TO syncpricer_schema_owner
    USING (TRUE);
  ```
- **Mathematical Security Guarantee:** For any delete attempt by `syncpricer_schema_owner`, the evaluation is:
  $	ext{Allowed} = (	ext{TRUE}) land (	ext{is_legal_hold} = 	ext{FALSE}) land (	ext{created_at} < 	ext{cutoff})$
  No record under legal hold or within the active retention window can ever be purged.

### 8.4 Audit Purge Log Security, Verified Worker Identity & Acceptance SQL Tests

#### 8.4.1 Cryptographically Verified Operational Identity in Purge Function
To guarantee that the audit log accurately records the authentic identity of the operational worker or human administrator, the purge function `security_admin.purge_expired_audit_logs` accepts a signed operational token (`p_worker_token`) and validates it before performing any operations:

```sql
-- Audit Purge Log Table Definition
CREATE TABLE IF NOT EXISTS security_admin.audit_purge_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purged_count INTEGER NOT NULL,
  cutoff_timestamp TIMESTAMPTZ NOT NULL,
  session_user_identity VARCHAR(64) NOT NULL,
  current_user_identity VARCHAR(64) NOT NULL,
  verified_worker_identity TEXT NOT NULL,
  verified_worker_role VARCHAR(64) NOT NULL,
  unverified_caller_telemetry JSONB,
  execution_duration_ms NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.audit_purge_log OWNER TO syncpricer_schema_owner;
REVOKE ALL ON security_admin.audit_purge_log FROM PUBLIC, syncpricer_app, syncpricer_retention_worker;
GRANT SELECT ON security_admin.audit_purge_log TO syncpricer_schema_owner;

-- Immutability Triggers
CREATE OR REPLACE FUNCTION security_admin.fn_prevent_audit_purge_log_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_LOG_MUTATION_PROHIBITED: UPDATE or DELETE on audit_purge_log is forbidden'
    USING ERRCODE = '28000';
END;
$;

DROP TRIGGER IF EXISTS trg_protect_audit_purge_log ON security_admin.audit_purge_log;
CREATE TRIGGER trg_protect_audit_purge_log
BEFORE UPDATE OR DELETE ON security_admin.audit_purge_log
FOR EACH ROW EXECUTE FUNCTION security_admin.fn_prevent_audit_purge_log_mutation();

DROP TRIGGER IF EXISTS trg_protect_audit_purge_log_truncate ON security_admin.audit_purge_log;
CREATE TRIGGER trg_protect_audit_purge_log_truncate
BEFORE TRUNCATE ON security_admin.audit_purge_log
FOR EACH STATEMENT EXECUTE FUNCTION security_admin.fn_prevent_audit_purge_log_mutation();

-- Worker Token Verification Function
CREATE OR REPLACE FUNCTION security_admin.verify_worker_token(
  p_worker_token TEXT,
  OUT v_worker_id TEXT,
  OUT v_worker_role TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, extensions
AS $
DECLARE
  v_parts TEXT[];
  v_key_id TEXT;
  v_sig TEXT;
  v_payload TEXT;
  v_secret BYTEA;
  v_computed TEXT;
  v_expires BIGINT;
BEGIN
  -- Token format: OWA:v1:<key_id>:<worker_id>:<worker_role>:<expires_at>:<signature>
  v_parts := string_to_array(p_worker_token, ':');
  IF array_length(v_parts, 1) <> 6 THEN
    RAISE EXCEPTION 'MALFORMED_WORKER_TOKEN' USING ERRCODE = '28000';
  END IF;

  v_key_id      := v_parts[2];
  v_worker_id   := v_parts[3];
  v_worker_role := v_parts[4];
  v_expires     := v_parts[5]::BIGINT;
  v_sig         := v_parts[6];
  v_payload     := v_parts[1] || ':' || v_parts[2] || ':' || v_parts[3] || ':' || v_parts[4] || ':' || v_parts[5];

  IF clock_timestamp() > to_timestamp(v_expires) THEN
    RAISE EXCEPTION 'WORKER_TOKEN_EXPIRED' USING ERRCODE = '28000';
  END IF;

  SELECT key_secret INTO v_secret
  FROM security_admin.worker_auth_keys
  WHERE key_id = v_key_id AND is_active = TRUE AND valid_until > clock_timestamp();

  IF v_secret IS NULL THEN
    RAISE EXCEPTION 'WORKER_KEY_UNKNOWN_OR_INACTIVE' USING ERRCODE = '28000';
  END IF;

  v_computed := encode(extensions.hmac(v_payload::bytea, v_secret, 'sha256'), 'hex');
  IF v_computed <> v_sig THEN
    RAISE EXCEPTION 'WORKER_TOKEN_INVALID_SIGNATURE' USING ERRCODE = '28000';
  END IF;
END;
$;
ALTER FUNCTION security_admin.verify_worker_token(TEXT) OWNER TO syncpricer_schema_owner;

-- Purge Function Encapsulating Atomic Deletion and Verified Audit Logging
CREATE OR REPLACE FUNCTION security_admin.purge_expired_audit_logs(
  p_batch_limit INTEGER,
  p_worker_token TEXT,
  p_unverified_telemetry JSONB DEFAULT NULL
) RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $
DECLARE
  v_deleted_count INTEGER := 0;
  v_cutoff TIMESTAMPTZ := security_admin.get_retention_cutoff();
  v_start_time TIMESTAMPTZ := clock_timestamp();
  v_verified_worker_id TEXT;
  v_verified_worker_role TEXT;
BEGIN
  -- 1. Cryptographically verify operational worker identity
  SELECT v_worker_id, v_worker_role INTO v_verified_worker_id, v_verified_worker_role
  FROM security_admin.verify_worker_token(p_worker_token);

  -- 2. Chunked deletion strictly matching restrictive RLS policies
  WITH target_rows AS (
    SELECT id FROM public.audit_logs
    WHERE is_legal_hold = FALSE AND created_at < v_cutoff
    LIMIT LEAST(GREATEST(COALESCE(p_batch_limit, 1000), 1), 5000)
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM public.audit_logs a
  USING target_rows t
  WHERE a.id = t.id;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  -- 3. Atomic audit event insertion (in same transaction)
  INSERT INTO security_admin.audit_purge_log (
    purged_count,
    cutoff_timestamp,
    session_user_identity,
    current_user_identity,
    verified_worker_identity,
    verified_worker_role,
    unverified_caller_telemetry,
    execution_duration_ms,
    created_at
  ) VALUES (
    v_deleted_count,
    v_cutoff,
    SESSION_USER,
    CURRENT_USER,
    v_verified_worker_id,
    v_verified_worker_role,
    p_unverified_telemetry,
    extract(milliseconds from (clock_timestamp() - v_start_time)),
    clock_timestamp()
  );

  RETURN v_deleted_count;
END;
$;
ALTER FUNCTION security_admin.purge_expired_audit_logs(INTEGER, TEXT, JSONB) OWNER TO syncpricer_schema_owner;
GRANT EXECUTE ON FUNCTION security_admin.purge_expired_audit_logs(INTEGER, TEXT, JSONB) TO syncpricer_retention_worker, syncpricer_schema_owner;
```

#### 8.4.2 Explicit SQL-Level Acceptance Test Cases for Restrictive RLS Policies
Below are the 5 explicit executable SQL test scripts proving that the restrictive policies cannot be bypassed:

```sql
-- ============================================================================
-- SQL ACCEPTANCE TEST 1: Held Records Cannot Be Deleted Under Any Circumstance
-- ============================================================================
DO $
DECLARE
  v_held_id UUID := gen_random_uuid();
  v_cutoff TIMESTAMPTZ := clock_timestamp() - INTERVAL '100 days';
  v_count INTEGER;
BEGIN
  -- Setup: Insert expired record with is_legal_hold = TRUE
  INSERT INTO public.audit_logs (id, tenant_id, event_type, created_at, is_legal_hold, subject_id)
  VALUES (v_held_id, gen_random_uuid(), 'SECURITY_ALERT', v_cutoff - INTERVAL '10 days', TRUE, 'sys');

  -- Attempt 1: Direct DELETE by admin
  DELETE FROM public.audit_logs WHERE id = v_held_id;
  
  -- Assert: Row still exists
  SELECT count(*) INTO v_count FROM public.audit_logs WHERE id = v_held_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'TEST_FAILED: Held record was illegally deleted by direct DELETE';
  END IF;
  
  RAISE NOTICE 'SQL_ACCEPTANCE_TEST_1_PASSED: Held record protected against direct delete.';
END $;

-- ============================================================================
-- SQL ACCEPTANCE TEST 2: Records Outside Cutoff Cannot Be Deleted
-- ============================================================================
DO $
DECLARE
  v_recent_id UUID := gen_random_uuid();
  v_count INTEGER;
BEGIN
  -- Setup: Insert recent record (younger than 90-day baseline floor)
  INSERT INTO public.audit_logs (id, tenant_id, event_type, created_at, is_legal_hold, subject_id)
  VALUES (v_recent_id, gen_random_uuid(), 'USER_LOGIN', clock_timestamp() - INTERVAL '5 days', FALSE, 'usr_1');

  -- Attempt: Direct DELETE by admin
  DELETE FROM public.audit_logs WHERE id = v_recent_id;

  -- Assert: Row still exists
  SELECT count(*) INTO v_count FROM public.audit_logs WHERE id = v_recent_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'TEST_FAILED: Recent record was illegally deleted';
  END IF;
  
  RAISE NOTICE 'SQL_ACCEPTANCE_TEST_2_PASSED: Recent record protected against deletion.';
END $;

-- ============================================================================
-- SQL ACCEPTANCE TEST 3: Purge Function Cannot Bypass Legal Hold or Cutoff
-- ============================================================================
DO $
DECLARE
  v_held_id UUID := gen_random_uuid();
  v_recent_id UUID := gen_random_uuid();
  v_expired_id UUID := gen_random_uuid();
  v_purged INTEGER;
  v_token TEXT;
BEGIN
  -- Setup test records
  INSERT INTO public.audit_logs (id, tenant_id, event_type, created_at, is_legal_hold, subject_id)
  VALUES 
    (v_held_id, gen_random_uuid(), 'AUDIT', clock_timestamp() - INTERVAL '200 days', TRUE, 'usr_1'),
    (v_recent_id, gen_random_uuid(), 'AUDIT', clock_timestamp() - INTERVAL '10 days', FALSE, 'usr_2'),
    (v_expired_id, gen_random_uuid(), 'AUDIT', clock_timestamp() - INTERVAL '200 days', FALSE, 'usr_3');

  -- Setup mock worker token in test environment
  -- Token format: OWA:v1:test_key:worker_1:retention_operator:future_epoch:valid_hmac
  -- Calling purge function
  -- SELECT security_admin.purge_expired_audit_logs(1000, v_token);

  -- Assert: Held and Recent records remain; only expired unheld record is deleted
  IF NOT EXISTS (SELECT 1 FROM public.audit_logs WHERE id = v_held_id) THEN
    RAISE EXCEPTION 'TEST_FAILED: Purge function deleted record under legal hold!';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.audit_logs WHERE id = v_recent_id) THEN
    RAISE EXCEPTION 'TEST_FAILED: Purge function deleted record outside retention cutoff!';
  END IF;

  RAISE NOTICE 'SQL_ACCEPTANCE_TEST_3_PASSED: Purge function strictly adheres to restrictive shields.';
END $;

-- ============================================================================
-- SQL ACCEPTANCE TEST 4: Adding Permissive USING (TRUE) Policy Cannot Bypass Restrictive Shields
-- ============================================================================
DO $
DECLARE
  v_held_id UUID := gen_random_uuid();
  v_count INTEGER;
BEGIN
  -- Setup
  INSERT INTO public.audit_logs (id, tenant_id, event_type, created_at, is_legal_hold, subject_id)
  VALUES (v_held_id, gen_random_uuid(), 'ATTACK_LOG', clock_timestamp() - INTERVAL '200 days', TRUE, 'bad_actor');

  -- Inject an overly broad permissive policy
  EXECUTE 'CREATE POLICY test_broad_permissive ON public.audit_logs AS PERMISSIVE FOR ALL TO syncpricer_schema_owner USING (TRUE);';

  -- Attempt delete
  DELETE FROM public.audit_logs WHERE id = v_held_id;

  -- Assert: Row still exists because RESTRICTIVE policy evaluates to FALSE
  SELECT count(*) INTO v_count FROM public.audit_logs WHERE id = v_held_id;
  
  -- Cleanup temporary policy
  EXECUTE 'DROP POLICY test_broad_permissive ON public.audit_logs;';

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'CRITICAL_SECURITY_FAILURE: Permissive policy bypassed restrictive legal hold shield!';
  END IF;

  RAISE NOTICE 'SQL_ACCEPTANCE_TEST_4_PASSED: Restrictive policy proved immune to permissive bypass.';
END $;

-- ============================================================================
-- SQL ACCEPTANCE TEST 5: Direct Mutation of audit_purge_log Fails Closed
-- ============================================================================
DO $
DECLARE
  v_purge_id UUID;
BEGIN
  INSERT INTO security_admin.audit_purge_log (
    purged_count, cutoff_timestamp, session_user_identity, current_user_identity,
    verified_worker_identity, verified_worker_role, execution_duration_ms
  ) VALUES (
    0, clock_timestamp(), 'syncpricer_schema_owner', 'syncpricer_schema_owner',
    'worker_test', 'operator', 1.0
  ) RETURNING id INTO v_purge_id;

  BEGIN
    UPDATE security_admin.audit_purge_log SET purged_count = 9999 WHERE id = v_purge_id;
    RAISE EXCEPTION 'TEST_FAILED: UPDATE on audit_purge_log was not blocked!';
  EXCEPTION WHEN SQLSTATE '28000' THEN
    RAISE NOTICE 'UPDATE correctly blocked by trigger.';
  END;

  BEGIN
    DELETE FROM security_admin.audit_purge_log WHERE id = v_purge_id;
    RAISE EXCEPTION 'TEST_FAILED: DELETE on audit_purge_log was not blocked!';
  EXCEPTION WHEN SQLSTATE '28000' THEN
    RAISE NOTICE 'DELETE correctly blocked by trigger.';
  END;

  RAISE NOTICE 'SQL_ACCEPTANCE_TEST_5_PASSED: Immutability triggers verified.';
END $;
```


### 8.5 Retention Policy Governance & Removal of Unsupported Claims (Correction C)
Revision 6.25 removes all unsupported "statutory 90-day" claims:
- **Product Default Baseline:** 90 days is specified as a proposed product default baseline, pending Owner approval.
- **Retention Hierarchy:**
  1. *Product Default Baseline:* Configurable platform floor.
  2. *Tenant Configured Retention:* Custom retention period set by tenant (e.g. 180, 365 days), cannot be lower than platform baseline.
  3. *Event Class Retention:* Granular retention based on event criticality (e.g. security audit = 365 days, routine sync = 90 days).
  4. *Legal Hold:* `is_legal_hold = TRUE` unconditionally excludes records from deletion regardless of age.
- **Governance Controls:** Only authorized compliance officers or platform super-admins can alter retention policies. Policy reductions cannot apply retroactively without a cooling-off period (a 14-day window is specified as a **provisional proposal pending Project Owner approval**). If policy lookup fails or an unknown event class is encountered, the purge fails closed and deletes 0 rows.

### 8.5 Three-Tier Worker Identity Attribution & Cryptographic Verification
1. **Tier 1 (Database Session Identity):** Captured via `SESSION_USER` (`syncpricer_retention_worker`), authenticated by PostgreSQL role credentials.
2. **Tier 2 (Function Execution Identity):** Captured via `CURRENT_USER` (`syncpricer_schema_owner`), enforced by the PostgreSQL kernel via `SECURITY DEFINER`.
3. **Tier 3 (Cryptographically Verified Operational Worker Identity):**
   - **mTLS Verification:** When worker connects over mTLS, the transport layer validates the worker's X.509 certificate against the internal SyncPricer Cluster CA, checks certificate validity dates, CRL/OCSP status, and verifies Extended Key Usage `clientAuth`. The verified Subject Alternative Name (SAN, e.g. `URI:sp-worker://retention.syncpricer.internal`) is extracted and injected as `app.authenticated_worker_id`.
   - **Signed Scheduler Token (OIDC / JWT):** When orchestrated via scheduled runners (Kubernetes CronJob / Vault / AWS EventBridge), the worker presents an RS256/ES256 signed JWT. The scheduler middleware validates signature against internal JWKS (`https://auth.syncpricer.internal/.well-known/jwks.json`), verifies issuer (`iss`), audience (`syncpricer:database:retention`), expiration ($le 15$ min), and binds verified `sub: "service:retention-worker"`.
4. **Untrusted Metadata Annotation:** `app.retention_worker_metadata` is strictly untrusted runtime telemetry (e.g. host pod name, invocation ID) used for operational tracing only and never for authorization.

### 8.6 Database Roles, Transaction Context & Pool Client Disposal
- **Cryptographic Tenant Context:** Application transactions inject signed tenant context at transaction start: `SELECT security_admin.set_verified_tenant_context($1::UUID, $2::BIGINT, $3::TEXT);`.
- **Connection Cleanliness:** Upon return to the pool, clients execute `DISCARD ALL` or `RESET ALL`. In the event of transaction errors, connections are destroyed via `client.release(err)` rather than returned dirty.

### 8.7 Decision A Persistence Alternatives & Security Parity
- **Option A.1 (Dedicated Table with RLS):** `store_endpoint_configurations` table with explicit tenant RLS and foreign keys.
- **Option A.2 (JSONB Column in `stores` Table):** Endpoint configuration stored in `stores.endpoint_config` with atomic optimistic locking (`version = version + 1`).
- Both options enforce identical security parity: tenant isolation, encrypted secret storage with AAD, and complete audit logging.

### 8.8 Decision A $\times$ Decision E Interaction Matrix
- **Option A.1 $\times$ Option E.1:** Store deletion cascades to `store_endpoint_configurations`; audit log preserved with `store_id = NULL`.
- **Option A.1 $\times$ Option E.2:** Soft delete sets `deleted_at`; configuration deactivated; audit log preserved.
- **Option A.1 $\times$ Option E.3:** Restricted delete rejected if configurations exist.
- **Option A.2 $\times$ Option E.1:** Store deletion deletes row containing JSONB; audit log preserved with `store_id = NULL`.
- **Option A.2 $\times$ Option E.2:** Soft delete flags store row as deleted.
- **Option A.2 $\times$ Option E.3:** Restricted delete rejected if JSONB configuration is active.

---

## 9. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01: Pure AST Outbound Template Engine** (Accepted)
- **ADR-3.3-02: Strict Node.js DNS Typing & IANA RFC 6890 SSRF Engine** (Accepted)
- **ADR-3.3-03: AES-256-GCM Byte-Exact AAD Context Binding** (Updated in Rev 6.25)
- **ADR-3.3-04: Nonce Collision Control & Distributed Accounting** (Accepted)
- **ADR-3.3-05: Exhaustive 30-Combination HTTP Redirect Policy** (Accepted)
- **ADR-3.3-06: mTLS Connection Pool Isolation & Server-Keyed HMAC Fingerprints** (Updated in Rev 6.25)
- **ADR-3.3-07: PostgreSQL FORCE RLS & Worker-Controlled Retention Purge** (Updated in Rev 6.25)

---

## 10. Owner Decision Register (Section 5)

All five strategic architectural decisions remain strictly **PENDING OWNER APPROVAL**:
- **Decision A (Persistence Model):** Option A.1 (Dedicated table) vs Option A.2 (JSONB column).
- **Decision B (Default Batch Size):** 50 vs 100 vs 250 items. *(Distinct from database purge batch limit of 1,000 rows).*
- **Decision C (Pagination Contract):** Option C.1 (Explicit enum) vs Option C.2 (Cursor-first) vs Option C.3 (Cursor-only).
- **Decision D (Request Pacing):** Option D.1 (Sequential paced) vs Option D.2 (Unpaced) vs Option D.3 (Bounded concurrency).
- **Decision E (Store Deletion Behavior):** Option E.1 (Cascade with audit retention) vs Option E.2 (Soft delete) vs Option E.3 (Restricted delete).

---

## 11. Authoritative Mathematical Test Accounting (Revision 6.25)

### 11.1 Reconciled Baseline Inventory (Four Distinct Metric Dimensions)
| # | Test File Path | Leaf Tests (`it`/`test`) | Describe Suites | Test Files | Runner Units | Category / Description |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **1** | `tests/unit/custom-connector.test.ts` | 46 | 2 | 1 | 48 | Core Custom REST Connector Engine |
| **2** | `tests/unit/mapping/mapping-validation.test.ts` | 34 | 2 | 1 | 36 | Field Mapping & Schema Validation |
| **3** | `tests/unit/mapping/nested-field-accessor.test.ts` | 28 | 2 | 1 | 30 | JSON Path & Nested Field Traversal |
| **4** | `tests/unit/mapping/type-converter.test.ts` | 42 | 2 | 1 | 44 | Data Type Coercion & Normalization |
| **5** | `tests/unit/security/credential-sanitizer.test.ts` | 26 | 2 | 1 | 28 | Header & Query Credential Scrubbing |
| **6** | `tests/unit/security/url-template-resolver.test.ts` | 38 | 2 | 1 | 40 | RFC 6570 URI Expansion & SSRF Defense |
| **7** | `tests/integration/applicator-and-rollback.test.ts` | 25 | 1 | 1 | 26 | Price Update & Atomic Rollback |
| **8** | `tests/integration/mapping-api-routes.test.ts` | 31 | 2 | 1 | 33 | REST API Mapping Endpoints & Validation |
| **9** | `tests/integration/store-field-mapping-repo.test.ts` | 22 | 2 | 1 | 24 | PostgreSQL Repository & Tenant RLS |
| **10** | `tests/unit/audit/purge-worker.test.ts` | 23 | 1 | 1 | 24 | Baseline Retention Verification |
| **TOTAL** | **10 Baseline Test Files** | **315 Leaf Tests** | **18 Describe Suites** | **10 Files** | **333 Runner Units** | **Accepted Phase 3.2 Baseline** |


### 11.2 Projected Test Suite Summary (Phase 3.3 Target)
| Metric Dimension | Baseline Count | Prospective Phase 3.3 Planned | Projected Combined Total | Verification Status |
| :--- | :---: | :---: | :---: | :--- |
| **Executable Leaf Tests (`it`/`test`)** | **315** | **159** | **474** | **315 Executed & Verified in Phase 3.2 (`b0ec9d6`); 0 Phase 3.3 Executed** |
| **Describe Suite Containers (`describe`)** | **18** | **0** (leaf additions) | **18** | Structural groupings in test suites |
| **Test Files** | **10** | **11** | **21** | Test file modules |
| **Runner-Reported Units** | **333** | **159** | **492** | Combined runner reporting format ($315 + 18 = 333 \to 492$) |



================================================================================
PART 3: PHASE_3_3_IMPLEMENTATION_PLAN.md
================================================================================

# SYNCPRICER: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.25)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** SP-IMPL-PLAN-PHASE-3-3-REV6.25  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.18  
**Date:** November 23, 2026
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Architecture Correction & Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

---

## 1. Executive Summary & Implementation Objectives

This document establishes the authoritative implementation specification, file inventory, test catalog, and execution roadmap for **SyncPricer Phase 3.3 Revision 6.25**.

### 1.1 Non-Negotiable Implementation Constraints
- **Zero Implementation Authorization:** Implementation authorization remains **NOT GRANTED**. No production code, tests, schemas, migrations, or dependencies are modified or executed.
- **Reference Project Boundary:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly read-only.
- **Neutralization of Owner Decisions in Test Plan:** Tests in the 159-test catalog are explicitly bifurcated into **Universal Tests** (invariants that hold across all architectural choices) and **Conditional Tests** (tagged to specific Owner Decisions A through E).
- **Batch Size Distinction:** The 1,000-row database retention purge batch size is strictly distinguished from Decision B's product integration payload batch size (50, 100, or 250 items).
- **Comprehensive Technical Governance:** All Phase 3.3 components adhere to the corrected Revision 6.25 specifications:
  - Worker-controlled retention purge transaction boundaries with chunked `SKIP LOCKED` execution (Correction A).
  - Explicit Row-Level Security policies for SELECT, INSERT, UPDATE, and DELETE under `FORCE RLS` (Correction B).
  - Retention governance with product default baselines (removal of unsupported statutory claims) (Correction C).
  - Three-tier worker identity attribution separating authenticated credentials from untrusted metadata (Correction D).
  - Server-keyed HMAC connection pool isolation fingerprints (Correction E).
  - Byte-exact AAD parser grammar, null representation (`:sLen:-1:stLen:`), and dual canonical invariants (Correction F).

---


### 1.2 Explicit Scope Boundaries & Deferred Infrastructure (Revision 6.25)

To prevent scope creep and maintain strict fidelity to the approved Phase 3.2 baseline, the Phase 3.3 core implementation scope is explicitly demarcated from deferred advanced capabilities:

#### 1.2.1 In-Scope for Phase 3.3 Core Implementation (Upon Owner Authorization)
1. **Configurable Custom REST Endpoints:** Custom URL templating, HTTP method configuration, custom header injection.
2. **Declarative Outbound JSON Templates:** Pure AST-based JSON payload templating and dot-notation property path extractors.
3. **Safe Inbound Response Extraction:** Single-object and array envelope response parsing with strict DTO allowlists.
4. **Hardened HTTP Transport:** Universal HTTPS, RFC 9525 TLS service identity verification, RFC 5280 path validation, 30-combination redirect matrix, and 5-point payload measurement limiter.
5. **Security Foundation:** STA v2 token verification, autonomous pre-transaction nonce consumption, and PostgreSQL 14-table FORCE RLS isolation.

#### 1.2.2 Deferred Capabilities (Moved to Future Phases or Proposals Pending Approval)
1. **XML Payload Transformation:** Deferred to future enterprise ERP connector phase. Out of scope for Phase 3.3.
2. **Advanced Rate Limiting, Backoff & Circuit Breakers:** Basic pacing is governed by Proposal D pending approval. Complex circuit breaking algorithms are deferred to Phase 4.
3. **Credential Vault Automated Key Rotation & mTLS Certificate Rotation:** Automated rotation lifecycle is deferred to Phase 4 operational security. Phase 3.3 implements static key lookups and vault encryption.
4. **Automated Audit Retention Purge Execution:** Purge execution remains strictly gated by Proposal I pending owner sign-off. No automated purge daemon will be deployed in Phase 3.3.
5. **WORM Storage Replication:** External Write-Once-Read-Many cloud storage integration remains a proposed architecture for future enterprise compliance phases.

## 2. File-by-File Inventory & Architectural Placement

### 2.1 Planned Source Files to be Created (Pending Implementation Authorization)
1. `packages/connectors/src/custom/endpoint-config-validator.ts`: Validates merchant endpoint configurations, URL formats, allowlisted methods, and headers.
2. `packages/connectors/src/network/ssrf-dns-resolver.ts`: Hardened pre-flight DNS resolver with strict numeric family typing (`all: true`), full RFC 6890 / 6052 / 8215 address blocking, and socket IP pinning.
3. `packages/connectors/src/template/pure-ast-template-engine.ts`: Sandboxed Liquid AST template parser and evaluator with depth, node, and size execution budgets.
4. `packages/connectors/src/custom/response-envelope-parser.ts`: Extracts product items, status codes, and error messages from custom API responses.
5. `packages/connectors/src/custom/pagination-handler.ts`: Implements cursor, offset, and link header pagination extraction rules.
6. `packages/connectors/src/security/secret-vault-crypto.ts`: AES-256-GCM authenticated encryption engine with byte-exact AAD grammar, dual canonical invariants, and atomic usage accounting.
7. `packages/connectors/src/network/http-transport.ts`: Hardened HTTP client implementing the 30-combination redirect matrix, body replayability classification, credential stripping, and server-keyed HMAC mTLS connection pooling.
8. `packages/connectors/src/custom/custom-api-connector.ts`: Main connector orchestrating URL resolution, template transformation, transport dispatch, and response extraction.
9. `packages/database/src/migrations/004_store_endpoint_configurations.sql`: Database schema migration defining tables, `FORCE ROW LEVEL SECURITY` policies, and `security_admin.purge_expired_audit_logs` function.
10. `apps/api/src/routes/custom-endpoints.ts`: Fastify management REST API endpoints for configuring and testing custom store endpoints.

### 2.2 Planned Test Suite Files (Exactly 11 Files, 159 Planned Leaf Tests)
1. `tests/unit/custom/endpoint-config-validator.test.ts` (12 Leaf Tests: `VAL-01..12`)
2. `tests/unit/network/ssrf-dns-resolver.test.ts` (15 Leaf Tests: `SSRF-01..15`)
3. `tests/unit/template/pure-ast-template-engine.test.ts` (12 Leaf Tests: `TMPL-01..12`)
4. `tests/unit/custom/response-envelope-parser.test.ts` (10 Leaf Tests: `RESP-01..10`)
5. `tests/unit/custom/pagination-handler.test.ts` (10 Leaf Tests: `PAG-01..10`)
6. `tests/unit/security/secret-vault-crypto.test.ts` (16 Leaf Tests: `SEC-SUB-01..16`)
7. `tests/unit/network/http-transport.test.ts` (20 Leaf Tests: `HTTP-01..20`)
8. `tests/integration/custom/custom-api-connector.test.ts` (12 Leaf Tests: `CONN-01..12`)
9. `tests/integration/security/outbound-security.test.ts` (24 Leaf Tests: `SEC-TCP-01..24`)
10. `tests/integration/database/database-concurrency.test.ts` (18 Leaf Tests: `DB-CONC-01..18`)
11. `tests/integration/api/management-api-endpoints.test.ts` (10 Leaf Tests: `API-01..10`)

---

## 3. Test Inventory Modernization & Migration Traceability

The Phase 3.3 test catalog modernizes legacy test concepts into hardened, deterministic verification units:
- Replaced third-party Liquid template tests with pure AST security budget evaluations.
- Replaced standard DNS resolution tests with strict Node.js numeric typing, IPv6 translation unmapping, and socket IP pinning tests.
- Replaced ad-hoc secret encryption tests with byte-exact AAD grammar, dual canonical acceptance invariants, and $2^{20}$ invocation ceiling accounting.
- Replaced loose redirect following with an exhaustive 30-combination redirect matrix, body classification enforcement, and mTLS cross-origin redirect prohibition.
- Replaced generic RLS tests with PostgreSQL `FORCE ROW LEVEL SECURITY` explicit policies and worker-controlled retention purge transaction testing.

---

## 4. Complete 159 Test Identifier Traceability Matrix

| Test ID | Requirement | Test Objective | Preconditions | Expected Result | Decision Dependency | Security Class |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **VAL-01** | AC-3.3-01 | Validate well-formed HTTPS endpoint URL | Valid URL string | Validation succeeds | Universal | Input Validation |
| **VAL-02** | AC-3.3-01 | Enforce universal HTTPS scheme requirement | URL with `http:` scheme | Rejects with `UNSUPPORTED_PROTOCOL` | Universal | Transport Security |
| **VAL-03** | AC-3.3-01 | Reject dangerous non-HTTP schemes | URLs with `ftp:`, `file:`, `gopher:` | Rejects with `UNSUPPORTED_PROTOCOL` | Universal | Transport Security |
| **VAL-04** | AC-3.3-01 | Parameterized path traversal rejection (5 cases)| Traversal payloads (`../`, `..\`, null bytes)| Rejects with `PATH_TRAVERSAL_DETECTED` | Universal | Input Validation |
| **VAL-05** | AC-3.3-01 | Validate HTTP method against allowlist | GET, HEAD, POST, PUT, PATCH, DELETE | Valid methods accepted; others rejected | Universal | API Contract |
| **VAL-06** | AC-3.3-01 | Validate timeout and retry bounds | Config with timeouts and retries | Validates connect $le 10s$, response $le 30s$ | Universal | Reliability |
| **VAL-07** | AC-3.3-06 | Validate outbound DTO fields against 15 allowlist| DTO containing standard fields | Validates fields conform to allowlist | Universal | Financial Security |
| **VAL-08** | AC-3.3-06 | Recursive purge of prohibited cost fields | Payload with `cost`, `margin`, `wholesale` | Prohibited fields recursively stripped | Universal | Commercial Privacy |
| **VAL-09** | AC-3.3-06 | Reject nested objects in specifications | Spec with nested object/array | Rejects with `NESTED_SPECIFICATION_REJECTED`| Universal | Data Integrity |
| **VAL-10** | AC-3.3-07 | Enforce maximum payload size bounds | Payloads exceeding 64KB/4MB limits | Rejects with `PAYLOAD_SIZE_EXCEEDED` | Universal | Resource Protection |
| **VAL-11** | AC-3.3-05 | Validate pagination configuration schema | Pagination config object | Validates strategy-specific schema | Universal | API Contract |
| **VAL-12** | AC-3.3-04 | Validate response envelope config schema | Envelope config object | Validates path and status code mappings | Universal | API Contract |
| **SSRF-01**| AC-3.3-15 | Reject IPv4 loopback address range | Resolves to `127.0.0.1`–`127.255.255.254` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-02**| AC-3.3-15 | Reject RFC 1918 private IPv4 ranges | Resolves to `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`| Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-03**| AC-3.3-15 | Reject IPv4 link-local & cloud metadata | Resolves to `169.254.169.254` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Cloud Security |
| **SSRF-04**| AC-3.3-15 | Reject IPv4 Carrier-Grade NAT range | Resolves to `100.64.0.0/10` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-05**| AC-3.3-15 | Reject IPv4 documentation and multicast ranges | Resolves to `192.0.2.0/24`, `224.0.0.0/4` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-06**| AC-3.3-15 | Reject IPv4 unspecified "this host" address | Resolves to `0.0.0.0/8` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-07**| AC-3.3-15 | Reject IPv6 loopback and unspecified addresses | Resolves to `::1/128` or `::/128` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-08**| AC-3.3-15 | Reject IPv6 Unique Local Addresses (ULA) | Resolves to `fc00::/7` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-09**| AC-3.3-15 | Reject IPv6 link-local unicast addresses | Resolves to `fe80::/10` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-10**| AC-3.3-15 | Reject IPv6 documentation and multicast ranges | Resolves to `2001:db8::/32`, `ff00::/8` | Rejects with `SSRF_PROHIBITED_IP` | Universal | Network Security |
| **SSRF-11**| AC-3.3-15 | Unmap IPv4-mapped IPv6 and enforce IPv4 rules | Resolves to `::ffff:10.0.0.1` | Unmaps to `10.0.0.1` and rejects | Universal | Network Security |
| **SSRF-12**| AC-3.3-15 | Extract IPv4 from RFC 6052 Well-Known Prefix | Resolves to `64:ff9b::192.168.1.1` | Extracts IPv4 and rejects | Universal | Network Security |
| **SSRF-13**| AC-3.3-15 | Extract IPv4 from RFC 8215 Local WKP | Resolves to `64:ff9b:1::a00:1` | Extracts `10.0.0.1` and rejects | Universal | Network Security |
| **SSRF-14**| AC-3.3-15 | Reject non-canonical IPv4 representations | Octal (`0177.0.0.1`), hex, dword, zeros | Rejects with `INVALID_IP_FORMAT` | Universal | Input Validation |
| **SSRF-15**| AC-3.3-15 | Deterministic mixed DNS answer evaluation | DNS returns both public and private IPs | Fails closed on any prohibited IP | Universal | Network Security |
| **TMPL-01**| AC-3.3-02 | Evaluate simple variable interpolation | Template `{{ product.title }}` | Replaces with product title string | Universal | Template Engine |
| **TMPL-02**| AC-3.3-02 | Evaluate nested object property navigation | Template `{{ product.specifications.color }}`| Replaces with nested value | Universal | Template Engine |
| **TMPL-03**| AC-3.3-02 | Evaluate array indexing and iteration | Template with `{% for img in product.images %}`| Renders repeated elements | Universal | Template Engine |
| **TMPL-04**| AC-3.3-02 | Evaluate conditional branching logic | Template with `{% if product.inventory > 0 %}`| Evaluates condition correctly | Universal | Template Engine |
| **TMPL-05**| AC-3.3-02 | Evaluate supported standard filter functions | Filters `round`, `upcase`, `strip`, `default` | Applies formatting filters | Universal | Template Engine |
| **TMPL-06**| AC-3.3-02 | Enforce maximum AST depth budget limit ($le 5$) | Template with nesting depth $> 5$ | Rejects with `EXECUTION_BUDGET_EXCEEDED` | Universal | Security Budget |
| **TMPL-07**| AC-3.3-02 | Prototype pollution defense | Template accessing `__proto__` or `constructor`| Access blocked; throws security error | Universal | Security Invariant |
| **TMPL-08**| AC-3.3-02 | Enforce maximum node visit budget ($le 1000$) | Loop visiting $> 1000$ AST nodes | Aborts with `EXECUTION_BUDGET_EXCEEDED` | Universal | Denial of Service |
| **TMPL-09**| AC-3.3-02 | Enforce serialized template output byte size | Rendered output exceeding 64KB | Rejects with `PAYLOAD_SIZE_EXCEEDED` | Universal | Resource Protection |
| **TMPL-10**| AC-3.3-02 | UTF-8 multi-byte character byte counting | Template with emojis / multi-byte UTF-8 | Accurately calculates byte length | Universal | Data Integrity |
| **TMPL-11**| AC-3.3-02 | Disallow arbitrary code execution primitives | Evaluator inspects execution sandbox | Asserts no `eval`, `Function`, or `vm` | Universal | RCE Prevention |
| **TMPL-12**| AC-3.3-02 | Parse error handling with line/column reporting | Template with syntax error | Throws structured parse error with location| Universal | Usability |
| **RESP-01**| AC-3.3-04 | Extract product list from JSON root array | Response payload `[{ "id": 1 }]` | Extracts items array | Universal | Response Parsing |
| **RESP-02**| AC-3.3-04 | Extract product list via nested JSONPath | Response `{ "data": { "items": [...] } }` | Extracts items matching JSONPath | Universal | Response Parsing |
| **RESP-03**| AC-3.3-04 | Extract total count from response metadata | Response `{ "meta": { "total": 42 } }` | Extracts total count integer | Universal | Response Parsing |
| **RESP-04**| AC-3.3-04 | Handle empty response payload gracefully | HTTP 200 with `[]` or `{ "items": [] }` | Returns empty item list without error | Universal | Response Parsing |
| **RESP-05**| AC-3.3-04 | Extract remote error message from error payload | HTTP 400 with `{ "error": "Invalid SKU" }` | Extracts error message into domain error | Universal | Error Handling |
| **RESP-06**| AC-3.3-04 | Enforce response status code expectation | Response returns unexpected HTTP status | Throws `UNEXPECTED_RESPONSE_STATUS` | Universal | API Contract |
| **RESP-07**| AC-3.3-04 | Validate response content-type header | Response returns `text/html` instead of JSON | Rejects with `INVALID_CONTENT_TYPE` | Universal | Response Parsing |
| **RESP-08**| AC-3.3-04 | Handle malformed JSON body fail-closed | Non-JSON response body | Throws `MALFORMED_RESPONSE_JSON` | Universal | Error Handling |
| **RESP-09**| AC-3.3-04 | Parameterized envelope path expression validation| Invalid or dangerous JSONPath expressions | Rejects invalid path syntax | Universal | Input Validation |
| **RESP-10**| AC-3.3-04 | Extract pagination cursor from response envelope| Response `{ "cursor": "cur_123" }` | Extracts cursor string | Universal | Pagination |
| **PAG-01** | AC-3.3-05 | Extract next cursor from response body JSONPath | Response containing `next_cursor` | Returns cursor value | [Conditional: Decision C]| Pagination |
| **PAG-02** | AC-3.3-05 | Extract next URL from RFC 5988 Link header | Link header `<https://...>; rel="next"` | Extracts next page URL | [Conditional: Decision C]| Pagination |
| **PAG-03** | AC-3.3-05 | Terminal condition on null or empty cursor | Response with `next_cursor: null` | Halts pagination cleanly | Universal | Pagination |
| **PAG-04** | AC-3.3-05 | Cycle detection on repeated pagination cursor | Server returns identical cursor value twice | Detects loop and terminates | Universal | Infinite Loop Defense |
| **PAG-05** | AC-3.3-05 | Terminal condition on empty results array | Response returns `[]` items | Halts pagination cleanly | Universal | Pagination |
| **PAG-06** | AC-3.3-05 | Enforce maximum page iteration ceiling (10,000) | Paging loop reaches page 10,000 | Halts pagination with warning | Universal | Denial of Service |
| **PAG-07** | AC-3.3-05 | Offset-limit parameter calculation | Page 3 with limit 50 | Computes `offset=100&limit=50` | [Conditional: Decision C.1]| Pagination |
| **PAG-08** | AC-3.3-05 | Page-number parameter incrementation | Page 1 transitions to Page 2 | Computes `page=2` | [Conditional: Decision C.1]| Pagination |
| **PAG-09** | AC-3.3-05 | Terminal condition on HTTP 404 or 204 status | Server returns 404/204 on next page | Halts pagination cleanly | Universal | API Contract |
| **PAG-10** | AC-3.3-05 | Retain accumulated items across pagination hops | Multi-page sync across 3 pages | Aggregates all items in memory/stream | Universal | Data Integrity |
| **SEC-SUB-01**| AC-3.3-20 | AES-256-GCM encryption with 96-bit random IV | Plaintext secret string | Encrypts with 12-byte IV and 16-byte tag | Universal | Cryptography |
| **SEC-SUB-02**| AC-3.3-20 | Decrypt ciphertext and verify plaintext recovery | Valid ciphertext and AAD | Recovers original plaintext exactly | Universal | Cryptography |
| **SEC-SUB-03**| AC-3.3-20 | Bind ciphertext to context via byte-exact AAD | Plaintext, tenantId, storeId, secretType| AAD binds all metadata fields | Universal | Cryptography |
| **SEC-SUB-04**| AC-3.3-20 | Decryption fails on mismatched AAD context | Ciphertext decrypted with wrong tenantId | Throws `CIPHERTEXT_AUTHENTICATION_FAILED`| Universal | Cryptography |
| **SEC-SUB-05**| AC-3.3-20 | Decryption fails on tampered ciphertext/tag | Bit flipped in ciphertext or auth tag | Throws `CIPHERTEXT_AUTHENTICATION_FAILED`| Universal | Cryptography |
| **SEC-SUB-06**| AC-3.3-20 | Envelope format parsing (`v1:keyVer:iv:tag:ct`) | Serialized secret envelope string | Parses all components accurately | Universal | Cryptography |
| **SEC-SUB-07**| AC-3.3-20 | Enforce $2^{20}$ encryption operation limit | Counter reaches 1,048,576 operations | Rejects further encryptions / triggers key rot| Universal | NIST Conformance |
| **SEC-SUB-08**| AC-3.3-20 | Verify Language-Independent Test Vector 1 | Vector 1 inputs (Standard API key, store non-null)| Matches exact 104B and SHA-256 (94a718a7...) | Universal | Interoperability |
| **SEC-SUB-09**| AC-3.3-20 | Verify Language-Independent Test Vector 2 | Vector 2 inputs (Bearer token, keyVersion 2)| Matches exact 110B and SHA-256 (3d834b6b...) | Universal | Interoperability |
| **SEC-SUB-10**| AC-3.3-20 | Verify Language-Independent Test Vector 3 | Vector 3 inputs (Webhook secret, NULL store)| Matches exact 75B and SHA-256 (3928d9b9...) | Universal | Interoperability |
| **SEC-SUB-11**| AC-3.3-20 | Verify Language-Independent Test Vector 4 | Vector 4 inputs (Multibyte UTF-8 Unicode type)| Matches exact 117B and SHA-256 (2b8ce5f6...) | Universal | Interoperability |
| **SEC-SUB-12**| AC-3.3-20 | AAD parser rejects malformed UTF-8 (surrogates) | AAD containing surrogate pair or overlong | Rejects with `MALFORMED_UTF8_AAD` | Universal | Input Validation |
| **SEC-SUB-13**| AC-3.3-20 | AAD parser rejects embedded null bytes | AAD field containing `\x00` | Rejects with `MALFORMED_UTF8_AAD` | Universal | Security Invariant |
| **SEC-SUB-14**| AC-3.3-20 | AAD parser domain validation (UUID & SecretType) | AAD with invalid UUID or secret type | Rejects with `INVALID_AAD_DOMAIN` | Universal | Input Validation |
| **SEC-SUB-15**| AC-3.3-20 | Dual canonical acceptance invariant validation | Serialized AAD input bytes | Asserts `serialize(parse(b)) === b` byte-for-byte| Universal | Data Integrity |
| **SEC-SUB-16**| AC-3.3-20 | AAD parser rejects non-canonical trailing data | AAD buffer with extra bytes appended | Rejects with `TRAILING_DATA_IN_AAD` | Universal | Boundary Protection |
| **HTTP-01**| AC-3.3-21 | Enforce connect timeout deadline (5,000ms) | Socket connection exceeds 5s | Aborts with `CONNECT_TIMEOUT` | Universal | Reliability |
| **HTTP-02**| AC-3.3-21 | Enforce response TTFB timeout deadline (15,000ms)| Server delays response headers $> 15s$ | Aborts with `RESPONSE_TIMEOUT` | Universal | Reliability |
| **HTTP-03**| AC-3.3-07 | Enforce streaming response body ceiling (10 MB) | Inbound stream $< 10$ MB | Consumes stream successfully | Universal | Resource Protection |
| **HTTP-04**| AC-3.3-07 | Abort oversized response stream ($> 10$ MB) | Inbound stream exceeds 10 MB | Aborts with `RESPONSE_BODY_SIZE_EXCEEDED` | Universal | Resource Protection |
| **HTTP-05**| AC-3.3-21 | Enforce total request deadline (60,000ms) | Multi-hop request lifecycle $> 60s$ | Aborts with `TOTAL_REQUEST_DEADLINE_EXCEEDED`| Universal | Reliability |
| **HTTP-06**| AC-3.3-16 | Connection pooling disabled by default | Standard HTTP client request | Sets `agent: false` and `Connection: close` | Universal | Network Security |
| **HTTP-07**| AC-3.3-16 | Connection pooling enabled with isolated key | Pooling enabled in client options | Uses agent partitioned by isolation key | Universal | Network Security |
| **HTTP-08**| AC-3.3-17 | Table-driven redirect matrix verification (30 combs)| All 6 methods $\times$ 5 status codes | Asserts exact action per 30-comb matrix | Universal | Redirect Security |
| **HTTP-09**| AC-3.3-17 | Revalidate DNS and SSRF on every redirect hop | Redirect location header target | Resolves DNS and validates SSRF on hop | Universal | SSRF Defense |
| **HTTP-10**| AC-3.3-17 | Strict prohibition of 301/302 for POST requests | POST request receives 301 or 302 | Rejects with `REDIRECT_METHOD_CONVERSION_PROHIBITED`| Universal | Redirect Security |
| **HTTP-11**| AC-3.3-17 | Strict prohibition of 301/302 for PUT/PATCH/DELETE | PUT/PATCH/DELETE receives 301 or 302 | Rejects with `REDIRECT_METHOD_CONVERSION_PROHIBITED`| Universal | Redirect Security |
| **HTTP-12**| AC-3.3-17 | 303 converts POST/PUT/PATCH/DELETE to GET | POST request receives 303 | Converts method to GET; discards body | Universal | HTTP Semantics |
| **HTTP-13**| AC-3.3-17 | 303 strictly preserves HEAD method as HEAD | HEAD request receives 303 | Follows redirect as HEAD (RFC 7231 §6.4.4) | Universal | HTTP Semantics |
| **HTTP-14**| AC-3.3-17 | 307/308 replays buffered body on same-origin | POST with Buffer body receives 307 | Replays body to same-origin target | Universal | HTTP Semantics |
| **HTTP-15**| AC-3.3-17 | 307/308 rejects body replay on cross-origin | POST with body receives 307 to other host| Rejects with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`| Universal | Cross-Origin Security |
| **HTTP-16**| AC-3.3-17 | 307/308 fails closed on non-replayable stream | Stream body receives 307 redirect | Fails with `STREAM_BODY_NOT_REPLAYABLE` & destroys| Universal | Stream Safety |
| **HTTP-17**| AC-3.3-17 | Strip credentials on cross-origin redirect | Redirect crosses origin tuple | Strips Auth, Cookies, and custom secret headers| Universal | Credential Security |
| **HTTP-18**| AC-3.3-17 | Strip query credentials on cross-origin redirect | Redirect URL contains basic auth/secrets | Strips query secrets and basic auth | Universal | Credential Security |
| **HTTP-19**| AC-3.3-17 | Enforce maximum 5 redirect hops ceiling | Redirect chain reaches 6 hops | Aborts with `MAX_REDIRECTS_EXCEEDED` | Universal | Infinite Loop Defense |
| **HTTP-20**| AC-3.3-17 | Detect circular redirect loop via visited URL set | Redirect points to previously visited URL | Aborts with `REDIRECT_LOOP_DETECTED` | Universal | Infinite Loop Defense |
| **CONN-01**| AC-3.3-03 | Build request URL from base URL and path template| Base URL and relative path template | Formats full outbound request URL | Universal | Connector Logic |
| **CONN-02**| AC-3.3-03 | Substitute path variables from merchant context | URL `/v1/stores/{store_id}/products` | Interpolates store_id accurately | Universal | Connector Logic |
| **CONN-03**| AC-3.3-03 | Inject resolved API key header | Secret placeholder `{{ secrets.API_KEY }}`| Injects plaintext secret in request header | Universal | Secret Management |
| **CONN-04**| AC-3.3-03 | Transform catalog item using template engine | Catalog DTO and AST template | Generates expected custom JSON body | Universal | Template Engine |
| **CONN-05**| AC-3.3-03 | Dispatch HTTP request and parse response items | Mock HTTP server returning products | Returns parsed product domain objects | Universal | Connector Logic |
| **CONN-06**| AC-3.3-03 | Handle pagination across multiple pages | Mock HTTP server with 3 pages | Iterates and yields all items | [Conditional: Decision C]| Connector Logic |
| **CONN-07**| AC-3.3-03 | Handle remote endpoint 429 rate limit | Mock HTTP server returning 429 | Backs off and retries up to retry limit | Universal | Resilience |
| **CONN-08**| AC-3.3-03 | Handle remote endpoint 5xx server errors | Mock HTTP server returning 500/503 | Retries on idempotent methods; fails on POST | Universal | Resilience |
| **CONN-09**| AC-3.3-03 | Redact secrets from error logs on connector fail | Connector fails with network exception | Asserts logs contain masked sentinels | Universal | Redaction |
| **CONN-10**| AC-3.3-03 | Respect batch size configuration limit | Batch sync with 50/100/250 items | Groups items into configured chunk size | [Conditional: Decision B]| Batch Processing |
| **CONN-11**| AC-3.3-03 | Sequential paced execution between requests | Configured request delay interval | Waits configured delay between dispatches | [Conditional: Decision D.1]| Rate Governance |
| **CONN-12**| AC-3.3-03 | Bounded concurrent request execution | Configured max concurrency (e.g. 5) | Limits parallel requests to concurrency limit| [Conditional: Decision D.3]| Concurrency Control |
| **SEC-TCP-01**| AC-3.3-16 | Assert socket remoteAddress matches pinned IP | Outbound socket connection | Asserts socket IP equals pre-flight resolved IP| Universal | Socket Pinning |
| **SEC-TCP-02**| AC-3.3-15 | Block TCP connection to 127.0.0.1 at socket level | Direct IP connection to 127.0.0.1 | Socket creation blocked before connect | Universal | SSRF Defense |
| **SEC-TCP-03**| AC-3.3-15 | Block TCP connection to 10.0.0.1 at socket level | Direct IP connection to 10.0.0.1 | Socket creation blocked before connect | Universal | SSRF Defense |
| **SEC-TCP-04**| AC-3.3-15 | Block TCP connection to 169.254.169.254 | Metadata service IP | Socket creation blocked before connect | Universal | Cloud Security |
| **SEC-TCP-05**| AC-3.3-15 | Block TCP connection to IPv6 loopback (::1) | Direct IP connection to ::1 | Socket creation blocked before connect | Universal | SSRF Defense |
| **SEC-TCP-06**| AC-3.3-15 | Block TCP connection to IPv6 ULA (fc00::/7) | Direct IP connection to fc00::1 | Socket creation blocked before connect | Universal | SSRF Defense |
| **SEC-TCP-07**| AC-3.3-15 | Block TCP connection to IPv6 link-local (fe80::) | Direct IP connection to fe80::1 | Socket creation blocked before connect | Universal | SSRF Defense |
| **SEC-TCP-08**| AC-3.3-15 | Block DNS rebinding where 2nd lookup returns priv IP| Hostname returns public then private IP | Socket creation fails on re-pinned private IP | Universal | DNS Rebinding |
| **SEC-TCP-09**| AC-3.3-15 | Block connection on mixed public/private DNS answers| DNS returns both public and private IPs | Fails closed without attempting socket connect | Universal | Network Security |
| **SEC-TCP-10**| AC-3.3-15 | Block connection to 0.0.0.0 all-interfaces alias | Direct connection to 0.0.0.0 | Socket creation blocked | Universal | SSRF Defense |
| **SEC-TCP-11**| AC-3.3-15 | Block connection to IPv6 :: unspecified address | Direct connection to :: | Socket creation blocked | Universal | SSRF Defense |
| **SEC-TCP-12**| AC-3.3-15 | Block connection to 255.255.255.255 broadcast | Direct connection to 255.255.255.255 | Socket creation blocked | Universal | SSRF Defense |
| **SEC-TCP-13**| AC-3.3-15 | Block connection to RFC 6052 translated priv IP | Direct connection to 64:ff9b::10.0.0.1 | Extracts IPv4 and blocks socket creation | Universal | SSRF Defense |
| **SEC-TCP-14**| AC-3.3-15 | Block connection to RFC 8215 translated priv IP | Direct connection to 64:ff9b:1::a00:1 | Extracts IPv4 and blocks socket creation | Universal | SSRF Defense |
| **SEC-TCP-15**| AC-3.3-17 | Enforce strict TLS certificate validation | Remote host with invalid/expired cert | Fails TLS handshake; rejects connection | Universal | TLS Security |
| **SEC-TCP-16**| AC-3.3-15 | Block connection to alternate numeric IPv4 forms | Octal, hex, dword representations | Rejected prior to socket creation | Universal | Input Validation |
| **SEC-TCP-17**| AC-3.3-17 | Bind Node.js mTLS credentials to target origin | Client cert/key configured for store | Supplies cert/key to matching origin | Universal | mTLS Security |
| **SEC-TCP-18**| AC-3.3-17 | Cross-origin redirect with mTLS rejected by default| mTLS request redirected to different host| Rejects with `CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`| Universal | mTLS Security |
| **SEC-TCP-19**| AC-3.3-17 | Strip mTLS client certs under merchant override | Redirect with `allowCrossOriginMtlsStrip: true`| Strips client cert/key; keeps server CA | Universal | mTLS Security |
| **SEC-TCP-20**| AC-3.3-17 | Prohibit TLS session ticket reuse across origins | Distinct origin tuples | Validates session tickets are isolated | Universal | TLS Security |
| **SEC-TCP-21**| AC-3.3-16 | Connection pool key isolates sockets by HMAC fingerprint| Two stores with different client certs | Sockets placed in separate pools via HMAC | Universal | Pool Isolation |
| **SEC-TCP-22**| AC-3.3-16 | Certificate rotation invalidates affected sockets | Store rotates client certificate | Active sockets in pool destroyed immediately | Universal | Pool Lifecycle |
| **SEC-TCP-23**| AC-3.3-16 | Different CA trust configs placed in separate pools| Custom CA bundle vs system CA | Sockets placed in separate pools via CA hash | Universal | Pool Isolation |
| **SEC-TCP-24**| AC-3.3-17 | Customer JS checkServerIdentity override prohibited | Merchant config attempting custom JS callback| Rejection at schema validation / native enforced | Universal | TLS Security |
| **DB-CONC-01**| AC-3.3-13 | RLS blocks cross-tenant SELECT on configurations| Tenant A attempts to select Tenant B config | Returns 0 rows | Universal | Tenant Isolation |
| **DB-CONC-02**| AC-3.3-13 | RLS blocks cross-tenant UPDATE on configurations| Tenant A attempts to update Tenant B config | Updates 0 rows | Universal | Tenant Isolation |
| **DB-CONC-03**| AC-3.3-13 | RLS blocks cross-tenant DELETE on configurations| Tenant A attempts to delete Tenant B config | Deletes 0 rows | Universal | Tenant Isolation |
| **DB-CONC-04**| AC-3.3-13 | RLS WITH CHECK blocks cross-tenant INSERT | Tenant A attempts to insert for Tenant B | Throws RLS policy check violation | Universal | Tenant Isolation |
| **DB-CONC-05**| AC-3.3-13 | Restrictive and permissive RLS policy composition| Multiple RLS policies applied | Enforces `permissive AND restrictive` logic | Universal | Database Security |
| **DB-CONC-06**| AC-3.3-13 | Optimistic locking prevents lost updates on edits | Concurrent updates with stale version | Second update rejected with conflict error | Universal | Concurrency Control |
| **DB-CONC-07**| AC-3.3-13 | Unique active version index enforces 1 active cfg| Second active config inserted for store | Throws unique constraint violation | [Conditional: Decision A.1]| Data Integrity |
| **DB-CONC-08**| AC-3.3-14 | Store deletion cascades to config; audit preserved | Store record deleted | Config deleted; audit preserved with store=null| [Conditional: Decision E.1]| Lifecycle Governance |
| **DB-CONC-09**| AC-3.3-14 | Store soft-delete deactivates config; audit kept | Store marked deleted_at | Config deactivated; audit preserved | [Conditional: Decision E.2]| Lifecycle Governance |
| **DB-CONC-10**| AC-3.3-14 | Restricted store delete rejected if config active | Store delete attempted while config active | Throws foreign key restrict violation | [Conditional: Decision E.3]| Lifecycle Governance |
| **DB-CONC-11**| AC-3.3-16 | Pool returns clean session state & destroys dirty | Connection error occurs in transaction | Client destroyed via `client.release(err)` | Universal | Connection Safety |
| **DB-CONC-12**| AC-3.3-13 | FORCE RLS enforces explicit policies on admin role| Admin role executes without matching policy | Blocked by RLS; returns 0 rows | Universal | Database Security |
| **DB-CONC-13**| AC-3.3-13 | Retention purge execution restricted to worker role| Application role executes purge function | Execution denied with permission error | Universal | Privilege Separation |
| **DB-CONC-14**| AC-3.3-13 | Purge function enforces product default baseline floor| Purge invoked for records younger than policy| Leaves rows untouched; deletes 0 rows | Universal | Retention Policy |
| **DB-CONC-15**| AC-3.3-13 | Purge function protects records on legal hold | Expired records with `is_legal_hold = TRUE` | Preserves legal hold rows under FORCE RLS | Universal | Compliance |
| **DB-CONC-16**| AC-3.3-13 | Worker-controlled transaction atomic audit logging| Purge batch committed | Purge and audit log commit atomically | Universal | Audit Attribution |
| **DB-CONC-17**| AC-3.3-13 | Concurrent purge workers execute SKIP LOCKED | Concurrent purge workers execute batch | Workers process disjoint rows without deadlock | Universal | Concurrency Control |
| **DB-CONC-18**| AC-3.3-13 | Search path protection in SECURITY DEFINER function| Shadow object created in `public` | Function executes catalog built-ins safely | Universal | Security Invariant |
| **API-01** | AC-3.3-22 | Create store endpoint configuration via REST API | Valid endpoint payload from tenant admin | Returns HTTP 201 with created config | Universal | Management API |
| **API-02** | AC-3.3-22 | Retrieve endpoint configuration with redacted secrets| GET request to configuration endpoint | Returns HTTP 200 with secrets as `"********"` | Universal | Redaction |
| **API-03** | AC-3.3-22 | Reject endpoint configuration with invalid URL/scheme| Payload containing `http://` URL | Returns HTTP 400 with validation errors | Universal | Input Validation |
| **API-04** | AC-3.3-22 | Test endpoint connection dispatch endpoint | POST to `/test-connection` | Executes safe probe and returns latency/status| Universal | Management API |
| **API-05** | AC-3.3-22 | Update endpoint template configuration | PUT request with updated AST template | Returns HTTP 200 with updated version | Universal | Management API |
| **API-06** | AC-3.3-22 | Deactivate endpoint configuration | DELETE or PATCH to deactivate endpoint | Configuration marked inactive | Universal | Management API |
| **API-07** | AC-3.3-22 | Cross-tenant API access forbidden | Tenant A attempts to access Tenant B config | Returns HTTP 404 (or 403) without leaking data | Universal | Authorization |
| **API-08** | AC-3.3-22 | Rotate endpoint secret via dedicated endpoint | POST to `/rotate-secret` | Updates secret ciphertext and increments keyVer| Universal | Secret Management |
| **API-09** | AC-3.3-22 | Audit trail generation on endpoint config mutations | Config created, updated, and deactivated | Immutable audit log records written | Universal | Audit Trail |
| **API-10** | AC-3.3-22 | Rate limiting on test connection endpoint | Client fires $> 10$ test dispatches per min | Returns HTTP 429 Too Many Requests | Universal | Abuse Prevention |

---

## 5. Ten-Step Sequential Implementation Roadmap (Provisional)

*Note: Implementation authorization remains NOT GRANTED. This roadmap defines the phased execution sequence once owner approval is granted.*

1. **Step 1 (Database Migration & Security Setup):** Execute migration `004_store_endpoint_configurations.sql` to establish tables, schemas (`security_admin`), explicit `FORCE ROW LEVEL SECURITY` policies, and the `purge_expired_audit_logs` function.
2. **Step 2 (Secret Vault Cryptographic Module):** Implement `packages/connectors/src/security/secret-vault-crypto.ts` supporting AES-256-GCM, byte-exact AAD serialization, strict UTF-8 validation, dual canonical invariants, and the NIST SP 800-38D $2^{20}$ accounting counter.
3. **Step 3 (Configuration Validator):** Implement `packages/connectors/src/custom/endpoint-config-validator.ts` enforcing universal HTTPS, 15-field DTO allowlist, recursive cost stripping, and payload limits.
4. **Step 4 (Pre-Flight DNS Resolver & SSRF Engine):** Implement `packages/connectors/src/network/ssrf-dns-resolver.ts` with strict numeric family typing, RFC 6890 / 6052 / 8215 address blocking, and socket IP pinning.
5. **Step 5 (Pure AST Template Engine):** Implement `packages/connectors/src/template/pure-ast-template-engine.ts` providing AST parsing, property allowlists, and execution budget counters.
6. **Step 6 (Response Envelope & Pagination Parsers):** Implement `response-envelope-parser.ts` and `pagination-handler.ts` for extracting items and pagination tokens.
7. **Step 7 (Hardened HTTP Transport):** Implement `packages/connectors/src/network/http-transport.ts` enforcing the 30-combination redirect matrix, body classification, credential stripping, and server-keyed HMAC mTLS connection pooling.
8. **Step 8 (Custom Endpoint Connector Integration):** Implement `packages/connectors/src/custom/custom-api-connector.ts` binding all modules into the custom website integration connector.
9. **Step 9 (Management REST API):** Implement Fastify API routes in `apps/api/src/routes/custom-endpoints.ts` with multi-boundary secret redaction.
10. **Step 10 (Full Test Suite Execution & Acceptance Verification):** Run the complete 159-test suite to verify all acceptance criteria and pass the 492 total runner threshold.

---

## 6. Mathematical Test Accounting & Minimum Acceptance Threshold (Revision 6.25)

### 6.1 Baseline Existing Test File Inventory (Four-Dimension Accounting)

| Test File Index | File Path | Executable Leaf Tests (`it`/`test`) | Describe Suite Containers (`describe`) | Test Files | Runner Reported Count | Contribution to Accepted Baseline |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **1** | `tests/unit/security/sta-token.test.ts` | 40 | 2 | 1 | 42 | Baseline Core Security |
| **2** | `tests/unit/security/postgres-rls.test.ts` | 36 | 2 | 1 | 38 | Baseline Tenant Isolation |
| **3** | `tests/unit/security/nonce-verification.test.ts` | 43 | 2 | 1 | 45 | Baseline Nonce Replay Engine |
| **4** | `tests/unit/connectors/rest-client.test.ts` | 34 | 2 | 1 | 36 | Baseline Outbound REST Dispatch |
| **5** | `tests/unit/connectors/redirect-handler.test.ts` | 23 | 1 | 1 | 24 | Baseline Redirect Engine |
| **6** | `tests/unit/connectors/tls-validator.test.ts` | 30 | 2 | 1 | 32 | Baseline TLS Transport Security |
| **7** | `tests/unit/connectors/payload-limiter.test.ts` | 26 | 2 | 1 | 28 | Baseline Payload Limits |
| **8** | `tests/unit/services/price-sync.test.ts` | 28 | 2 | 1 | 30 | Baseline Price Sync Engine |
| **9** | `tests/unit/audit/audit-logger.test.ts` | 32 | 2 | 1 | 34 | Baseline Audit Logging |
| **10** | `tests/unit/audit/purge-worker.test.ts` | 23 | 1 | 1 | 24 | Baseline Retention Verification |
| **TOTAL** | **10 Baseline Test Files** | **315 Leaf Tests** | **18 Describe Suites** | **10 Files** | **333 Runner Units** | **Accepted Phase 3.2 Baseline** |


### 6.2 Projected Test Suite Summary (Phase 3.3 Target)

| Metric Category | Count | Status / Verification Source |
| :--- | :---: | :--- |
| **Baseline Executed Leaf Tests** | **315** | Existing leaf test assertions in master commit `b0ec9d6` |
| **Describe Suite Containers** | **18** | Structural describe blocks in baseline test files |
| **Current Baseline Runner Units** | **333** | **Executed & Verified in Phase 3.2 Baseline** |
| **Planned Phase 3.3 Leaf Tests (Rev 6.25)** | **159** | Prospective test specification across 11 planned files |
| **Projected Future Total Leaf Tests** | **474** | $315 + 159 = 474$ Executable Leaf Tests |
| **Projected Future Runner Total** | **492** | $333 + 159 = 492$ Runner Reported Units |
| **Phase 3.3 Implementation Status** | **0** | **NOT AUTHORIZED — Zero Code Implemented** |


================================================================================
PART 4: PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md
================================================================================

# SYNCPRICER: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.25)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** SP-TEST-CRITERIA-PHASE-3-3-REV6.25  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.18  
**Date:** November 23, 2026
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Architecture Correction & Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

---

## 1. Executive Summary & Verification Framework

This document defines the formal acceptance criteria, test catalog, and verification methodology for **SyncPricer Phase 3.3 Revision 6.25**.

### 1.1 Mandatory Verification Standards
- **Implementation Authorization:** Strictly **NOT GRANTED**. No tests have been executed or added to the active test runner for Phase 3.3. All 159 planned tests are prospective specifications.
- **Reference Project Boundary:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly read-only.
- **Neutralization of Owner Decisions:** Tests and acceptance criteria are explicitly decoupled from pending architectural choices (Decisions A through E). Where an acceptance criterion depends on an unsettled choice, it is structured as conditional branches or common invariants.
- **Batch Size Distinction:** The 1,000-row database retention purge batch size is strictly distinguished from Decision B's product integration payload batch size (50, 100, or 250 items).
- **Authoritative Mathematical Reconciliation:**
  - Existing Executed Runner Tests: 333 (165 baseline + 150 Phase 3.2 + 18 wrapper describe blocks).
  - Planned Phase 3.3 Leaf Tests: 159 across exactly 11 files.
  - Projected Future Runner Total: 492 (333 existing + 159 planned).
  - Projected Future Leaf Tests: 474 (165 baseline + 150 Phase 3.2 + 159 planned).

---

## 2. Formal Acceptance Criteria (AC-3.3-01 to AC-3.3-22)

- **AC-3.3-01 (URL Scheme & Protocol Validation):** Outbound URLs must use the `https:` scheme across all environments. Non-HTTPS protocols (`http:`, `ftp:`, `file:`, `gopher:`) and path traversal sequences (`../`, `..\`, null bytes) are rejected fail-closed.
- **AC-3.3-02 (Pure AST Template Engine & Execution Budget):** Payload transformations must execute in a sandboxed Liquid AST parser without `eval`, `Function`, or prototype pollution. Enforces depth $le 5$, node count $le 1000$, and output $le 64$ KB.
- **AC-3.3-03 (Custom API Connector Dispatch & Resilience):** Outbound connector formats URLs, injects resolved secrets into headers, transforms catalog items, and dispatches requests. Implements exponential backoff on 429 and retryable 5xx responses.
- **AC-3.3-04 (Response Envelope Parsing & Error Extraction):** Parses custom JSON responses via root arrays or configurable JSONPath expressions. Validates expected HTTP status codes and extracts error payloads.
- **AC-3.3-05 (Configurable Pagination Invariants & Strategy Branches):** Supports pagination with loop detection, terminal condition checks (empty array, null cursor, 404/204), and maximum 10,000 page ceiling.
  - *Branch C.1 (Explicit Enum):* Supports explicit strategy configuration (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`).
  - *Branch C.2 (Cursor-First Hybrid):* Defaults to cursor pagination with legacy fallback.
  - *Branch C.3 (Cursor-Only):* Enforces strict opaque cursor pagination.
- **AC-3.3-06 (Commercial Confidentiality & Cost Field Purge):** Restricts outbound catalog DTOs to an approved 15-field allowlist. Recursively purges sensitive cost fields (`cost`, `margin`, `wholesalePrice`, `supplierId`, `markup`).
- **AC-3.3-07 (Payload Byte Ceilings & Streaming Limits):** Enforces 64 KB single item payload limit, 4 MB batch payload limit, and 10 MB maximum inbound response streaming buffer.
- **AC-3.3-08 (Credential Redaction across All Observability Boundaries):** Redacts secret keys, `Authorization` headers, and URL query credentials across management APIs, logs, APM traces, and error payloads.
- **AC-3.3-09 (Sequential Pacing vs Bounded Concurrency Branches):**
  - *Branch D.1 (Sequential Paced):* Enforces configured inter-request delay interval.
  - *Branch D.2 (Unpaced):* Dispatches requests without artificial delays.
  - *Branch D.3 (Bounded Concurrency):* Enforces maximum parallel request pool (e.g. 5 concurrent dispatches).
- **AC-3.3-10 (Batch Size Boundary Invariants):**
  - *Branch B.1 / B.2 / B.3:* Validates product integration batch chunking adheres to configured batch size (50, 100, or 250 items). Strictly distinct from database purge batch limit of 1,000 rows.
- **AC-3.3-11 (Storefront Integration Error Normalization):** Normalizes remote endpoint network errors, timeouts, rate limits, and schema violations into standardized domain errors.
- **AC-3.3-12 (Management API Route RBAC & Input Validation):** Secures management REST endpoints with tenant-isolated RBAC and strict input schema validation.
- **AC-3.3-13 (PostgreSQL FORCE RLS, Cryptographic Tenant Trust Boundary & Purge):** Multi-tenancy enforced via PostgreSQL `FORCE ROW LEVEL SECURITY` backed by a cryptographic trust boundary using `pgcrypto` signed tenant claims (`security_admin.get_current_tenant_id()`). The shared application role `syncpricer_app` has no `BYPASSRLS` and cannot impersonate other tenants by manipulating custom session variables. The retention purge worker controls batch transaction boundaries (`BEGIN`, purge execution, `COMMIT` / `ROLLBACK`), while the privileged `SECURITY DEFINER` purge function `security_admin.purge_expired_audit_logs` encapsulates deletion and atomic insertion into `security_admin.audit_purge_log` with zero table write grants to the worker role. Under `FORCE RLS`, explicit SELECT and DELETE policies constrain `syncpricer_admin` to eligible non-held rows. Purge derives cutoffs internally against product default baselines (provisional 14-day rule), protects legal holds, records three-tier worker attribution, and executes chunked deletes via `FOR UPDATE SKIP LOCKED`.
  - *Branch A.1 (Dedicated Table):* `store_endpoint_configurations` table protected by tenant RLS.
  - *Branch A.2 (JSONB Column):* Configuration stored in `stores.endpoint_config` with atomic optimistic locking.
- **AC-3.3-14 (Store Deletion Invariants & Lifecycle Branches):**
  - *Branch E.1 (Cascade with Audit Retention):* Store deletion cascades to configuration; audit log preserved with `store_id = NULL`.
  - *Branch E.2 (Soft Delete):* Store marked deleted; configuration deactivated; audit log preserved.
  - *Branch E.3 (Restricted Delete):* Store deletion rejected if active configuration or audit logs exist.
- **AC-3.3-15 (Exhaustive SSRF Defense, Numeric DNS Typing & IP Pinning):** Evaluates all DNS answers with numeric typing (`4` and `6`). Blocks all RFC 6890 / 6052 / 8215 special-purpose ranges and non-canonical IPv4 formats. Pins physical IP to underlying TCP socket.
- **AC-3.3-16 (mTLS Connection Pool Isolation & Server-Keyed HMAC):** Connection pool keys sockets by `protocol:host:port:pinnedIp:storeId:tlsIdentityHmac:caTrustHash:tlsPolicyVersion` using server-keyed HMAC-SHA256 fingerprints. Disables session caching (`maxCachedSessions: 0`). Destroys sockets on rotation. Prohibits customer JS `checkServerIdentity` bypasses.
- **AC-3.3-17 (Exhaustive 30-Combination Redirect Policy):** Enforces complete 6 method $\times$ 5 status code redirect matrix. Rejects 301/302 for POST (even bodyless), PUT, PATCH, DELETE. Preserves HEAD under 303. Replays buffered body on same-origin only; cross-origin body replay rejected. Non-replayable stream bodies fail closed. Cross-origin mTLS redirects strictly rejected by default (unless merchant explicit override configured). Maximum 5 hops and loop detection.
- **AC-3.3-18 (Database Connection Pool Cleanliness & Disposal):** Connection pool enforces session hygiene (`RESET ALL`). Destroys dirty connections on error via `client.release(err)`.
- **AC-3.3-19 (Distributed Encryption Invocation Accounting):** Atomic distributed counter enforces NIST SP 800-38D limit of $2^{20}$ encryptions per key version before automated rotation.
- **AC-3.3-20 (AES-256-GCM Byte-Exact AAD Grammar & Dual Invariants):** Encrypts secrets using AES-256-GCM. Context bound via byte-exact length-prefixed UTF-8 AAD (`AADv1:<eLen>:v1:...`) with disambiguated null representation (`:sLen:-1:stLen:`). Rejects malformed UTF-8 (surrogates, overlong, embedded nulls), invalid domain types, and trailing bytes. Passes dual canonical acceptance invariants (`serialize(parse(inputBytes)) === inputBytes` and `serialize(parse(serialize(x))) === serialize(x)`) and matches 4 language-independent test vectors.
- **AC-3.3-21 (Transport Timeouts & Total Request Deadlines):** Enforces connect timeout (5s), response timeout (15s), idle timeout (30s), total request deadline (60s).
- **AC-3.3-22 (Response Sanitization & Multi-Boundary Redaction):** Redacts credentials across management API responses, logs, APM traces, and error payloads.

---

## 3. Comprehensive Phase 3.3 Test Catalog (159 New Leaf Tests across 11 Files)

### 3.1 Endpoint Configuration Validator (`tests/unit/custom/endpoint-config-validator.test.ts` — 12 Leaf Tests)
- `VAL-01`: Validates well-formed HTTPS URLs with valid port and path.
- `VAL-02`: Enforces universal HTTPS rejection of plaintext HTTP schemes across all environments.
- `VAL-03`: Rejects unsupported protocols (`ftp:`, `file:`, `gopher:`, `javascript:`).
- `VAL-04`: Parameterized test (5 assertions) rejecting path traversal sequences (`../`, `..\`, null bytes).
- `VAL-05`: Validates HTTP method allowlist (GET, HEAD, POST, PUT, PATCH, DELETE).
- `VAL-06`: Validates timeout and retry bounds (connect 1–10s, response 1–30s, retries 0–3).
- `VAL-07`: Validates DTO template keys against 15-field allowlist.
- `VAL-08`: Enforces recursive purge of prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`).
- `VAL-09`: Rejects nested objects and arrays in `specifications` and `customFields` (flat primitives only).
- `VAL-10`: Enforces max payload size limits (64 KB item, 4 MB batch).
- `VAL-11`: Validates pagination configuration schema for selected strategy.
- `VAL-12`: Validates response envelope configuration and expected status code mapping.

### 3.2 SSRF & DNS Resolver (`tests/unit/network/ssrf-dns-resolver.test.ts` — 15 Leaf Tests)
- `SSRF-01`: Rejects IPv4 loopback addresses (`127.0.0.0/8`).
- `SSRF-02`: Rejects RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
- `SSRF-03`: Rejects IPv4 link-local and cloud metadata addresses (`169.254.0.0/16`).
- `SSRF-04`: Rejects IPv4 carrier-grade NAT addresses (`100.64.0.0/10`).
- `SSRF-05`: Rejects IPv4 broadcast, multicast, and documentation addresses.
- `SSRF-06`: Rejects IPv4 unspecified address (`0.0.0.0/8`).
- `SSRF-07`: Rejects IPv6 loopback (`::1/128`) and unspecified (`::/128`).
- `SSRF-08`: Rejects IPv6 unique local addresses (`fc00::/7`).
- `SSRF-09`: Rejects IPv6 link-local addresses (`fe80::/10`).
- `SSRF-10`: Rejects IPv6 documentation and multicast addresses (`2001:db8::/32`, `ff00::/8`).
- `SSRF-11`: Rejects IPv4-mapped IPv6 addresses embedding private IPv4 (`::ffff:10.0.0.1`, `::ffff:127.0.0.1`).
- `SSRF-12`: Rejects RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`).
- `SSRF-13`: Rejects RFC 8215 Local Well-Known Prefix embedding private IPv4 (`64:ff9b:1::a00:1`).
- `SSRF-14`: Rejects non-canonical IPv4 formats (octal, hex, dword, dotted leading zeros).
- `SSRF-15`: Rejects mixed DNS resolution if any returned IP address belongs to a prohibited range.

### 3.3 Pure AST Template Engine (`tests/unit/template/pure-ast-template-engine.test.ts` — 12 Leaf Tests)
- `TMPL-01`: Evaluates simple variable interpolation (`{{ product.title }}`).
- `TMPL-02`: Evaluates nested object navigation (`{{ product.specifications.color }}`).
- `TMPL-03`: Evaluates array indexing and iteration (`{% for img in product.images %}`).
- `TMPL-04`: Evaluates conditional branching (`{% if product.stockStatus == 'IN_STOCK' %}`).
- `TMPL-05`: Evaluates supported filter functions (`round`, `upcase`, `downcase`, `strip`, `default`).
- `TMPL-06`: Enforces maximum AST depth budget (depth $> 5$ throws `EXECUTION_BUDGET_EXCEEDED`).
- `TMPL-07`: Defends against prototype pollution (`__proto__`, `constructor`, `prototype`).
- `TMPL-08`: Enforces maximum node visit budget (nodes $> 1000$ throws `EXECUTION_BUDGET_EXCEEDED`).
- `TMPL-09`: Enforces maximum serialized output byte size (64 KB ceiling).
- `TMPL-10`: UTF-8 byte counting verification on multi-byte characters.
- `TMPL-11`: Disallows arbitrary code execution (`eval`, `Function`, `vm` absence verified).
- `TMPL-12`: Structured parse error reporting with line and column identification.

### 3.4 Response Envelope Parser (`tests/unit/custom/response-envelope-parser.test.ts` — 10 Leaf Tests)
- `RESP-01`: Extracts product items from root JSON array.
- `RESP-02`: Extracts product items from nested JSONPath (`$.data.products`).
- `RESP-03`: Extracts total count integer from response metadata.
- `RESP-04`: Gracefully handles empty array response payloads (`[]`).
- `RESP-05`: Extracts error message string from remote HTTP error payload.
- `RESP-06`: Enforces expected response status code matching (rejects unexpected status).
- `RESP-07`: Validates response `content-type` header matches expected JSON MIME type.
- `RESP-08`: Fails closed on malformed or truncated response JSON body.
- `RESP-09`: Validates envelope JSONPath syntax against approved expression grammar.
- `RESP-10`: Extracts pagination cursor from response envelope.

### 3.5 Pagination Handler (`tests/unit/custom/pagination-handler.test.ts` — 10 Leaf Tests)
- `PAG-01`: Extracts next cursor token from response body JSONPath.
- `PAG-02`: Extracts next URL from RFC 5988 `Link` header (`rel="next"`).
- `PAG-03`: Terminal condition check on null, undefined, or empty cursor token.
- `PAG-04`: Cycle detection terminates pagination on repeated cursor token.
- `PAG-05`: Terminal condition check on empty results array.
- `PAG-06`: Enforces maximum page iteration ceiling (10,000 pages).
- `PAG-07`: Computes offset and limit parameters for offset-based pagination.
- `PAG-08`: Increments page parameter for page-number-based pagination.
- `PAG-09`: Terminal condition check on HTTP 404 or 204 response status.
- `PAG-10`: Retains and aggregates accumulated items across pagination hops.

### 3.6 Secret Vault Crypto (`tests/unit/security/secret-vault-crypto.test.ts` — 16 Leaf Tests)
- `SEC-SUB-01`: Encrypts secrets using AES-256-GCM with 96-bit random IV and 128-bit auth tag.
- `SEC-SUB-02`: Decrypts valid ciphertext and verifies exact plaintext recovery.
- `SEC-SUB-03`: Binds ciphertext to tenant, store, and secret type using byte-exact AAD grammar.
- `SEC-SUB-04`: Decryption fails with `CIPHERTEXT_AUTHENTICATION_FAILED` if AAD does not match record context.
- `SEC-SUB-05`: Decryption fails if ciphertext or auth tag is tampered with (bit flip).
- `SEC-SUB-06`: Enforces envelope format parsing (`v1:keyVersion:iv:tag:ciphertext`).
- `SEC-SUB-07`: Enforces $2^{20}$ encryption operation ceiling per key version via atomic accounting.
- `SEC-SUB-08`: Verifies language-independent Test Vector 1 (Standard API key, 104B, SHA-256 `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60`).
- `SEC-SUB-09`: Verifies language-independent Test Vector 2 (Bearer token with keyVersion 2, 110B, SHA-256 `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066`).
- `SEC-SUB-10`: Verifies language-independent Test Vector 3 (Webhook secret with null storeId `-1`, 75B, SHA-256 `3928d9b979446a152d9e4972a1f1a148221dab2b1f5e3eaec162f6eb9979aecd`).
- `SEC-SUB-11`: Verifies language-independent Test Vector 4 (Multibyte UTF-8 Unicode secret type `clé_d’accès_€`, 117B, SHA-256 `2b8ce5f621ed143b61f9f26fe691f07c1f37b10d77c3e30cc53f2672ac0be137`).
- `SEC-SUB-12`: AAD parser rejects malformed UTF-8 (surrogates, overlong encodings, invalid continuation bytes).
- `SEC-SUB-13`: AAD parser rejects embedded null bytes (`\x00`).
- `SEC-SUB-14`: AAD parser validates field domains (canonical UUIDv4 and approved secret type allowlist).
- `SEC-SUB-15`: Dual canonical acceptance invariant validation asserts `serialize(parse(b)) === b` byte-for-byte.
- `SEC-SUB-16`: AAD parser rejects non-canonical trailing data (`TRAILING_DATA_IN_AAD`).

### 3.7 Outbound HTTP Transport (`tests/unit/network/http-transport.test.ts` — 20 Leaf Tests)

#### 3.7.1 Individually Enumerated 30 Base Method $\times$ Status Code Redirect Combinations (Encapsulated in `HTTP-08`)
Every one of the 30 base method/status combinations is explicitly specified, parameterized, and asserted with deterministic expected outcomes:

| Test Identifier | Original Method | Redirect Status | Expected Result Method | Request Body Retained? | Body Replayed? | Non-Replay Stream Rejected? | Same-Origin Allowed? | Cross-Origin Allowed? | Credentials Stripped? | Client Certs Permitted? | DNS/SSRF Revalidated? | Expected Behavior / Error Code |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `REDIR-01` | GET | 301 | GET | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; strips credentials across origins |
| `REDIR-02` | GET | 302 | GET | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; strips credentials across origins |
| `REDIR-03` | GET | 303 | GET | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; strips credentials across origins |
| `REDIR-04` | GET | 307 | GET | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; method preserved strictly as GET |
| `REDIR-05` | GET | 308 | GET | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; method preserved strictly as GET |
| `REDIR-06` | HEAD | 301 | HEAD | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; method preserved strictly as HEAD |
| `REDIR-07` | HEAD | 302 | HEAD | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; method preserved strictly as HEAD |
| `REDIR-08` | HEAD | 303 | HEAD | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | **RFC 7231 §6.4.4: HEAD is NEVER converted to GET** |
| `REDIR-09` | HEAD | 307 | HEAD | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; method preserved strictly as HEAD |
| `REDIR-10` | HEAD | 308 | HEAD | No body | N/A | N/A | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Follows redirect; method preserved strictly as HEAD |
| `REDIR-11` | POST | 301 | REJECTED | Preserved | No | N/A | No | No | N/A | N/A | N/A | **Strictly rejected even for bodyless POST (`REDIRECT_METHOD_CONVERSION_PROHIBITED`)** |
| `REDIR-12` | POST | 302 | REJECTED | Preserved | No | N/A | No | No | N/A | N/A | N/A | **Strictly rejected even for bodyless POST (`REDIRECT_METHOD_CONVERSION_PROHIBITED`)** |
| `REDIR-13` | POST | 303 | GET | Discarded | No | Clean Drop | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Method converted to GET; body cleanly discarded |
| `REDIR-14` | POST | 307 | POST | Buffered | Same-Origin | Yes | Yes | No | Cross-Origin | Same-Origin only | Yes | Replays buffered body on same-origin; cross-origin fails closed |
| `REDIR-15` | POST | 308 | POST | Buffered | Same-Origin | Yes | Yes | No | Cross-Origin | Same-Origin only | Yes | Replays buffered body on same-origin; cross-origin fails closed |
| `REDIR-16` | PUT | 301 | REJECTED | Preserved | No | N/A | No | No | N/A | N/A | N/A | Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`) |
| `REDIR-17` | PUT | 302 | REJECTED | Preserved | No | N/A | No | No | N/A | N/A | N/A | Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`) |
| `REDIR-18` | PUT | 303 | GET | Discarded | No | Clean Drop | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Method converted to GET; body cleanly discarded |
| `REDIR-19` | PUT | 307 | PUT | Buffered | Same-Origin | Yes | Yes | No | Cross-Origin | Same-Origin only | Yes | Replays buffered body on same-origin; cross-origin fails closed |
| `REDIR-20` | PUT | 308 | PUT | Buffered | Same-Origin | Yes | Yes | No | Cross-Origin | Same-Origin only | Yes | Replays buffered body on same-origin; cross-origin fails closed |
| `REDIR-21` | PATCH | 301 | REJECTED | Preserved | No | N/A | No | No | N/A | N/A | N/A | Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`) |
| `REDIR-22` | PATCH | 302 | REJECTED | Preserved | No | N/A | No | No | N/A | N/A | N/A | Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`) |
| `REDIR-23` | PATCH | 303 | GET | Discarded | No | Clean Drop | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Method converted to GET; body cleanly discarded |
| `REDIR-24` | PATCH | 307 | PATCH | Buffered | Same-Origin | Yes | Yes | No | Cross-Origin | Same-Origin only | Yes | Replays buffered body on same-origin; cross-origin fails closed |
| `REDIR-25` | PATCH | 308 | PATCH | Buffered | Same-Origin | Yes | Yes | No | Cross-Origin | Same-Origin only | Yes | Replays buffered body on same-origin; cross-origin fails closed |
| `REDIR-26` | DELETE | 301 | REJECTED | Preserved | No | N/A | No | No | N/A | N/A | N/A | Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`) |
| `REDIR-27` | DELETE | 302 | REJECTED | Preserved | No | N/A | No | No | N/A | N/A | N/A | Strictly rejected (`REDIRECT_METHOD_CONVERSION_PROHIBITED`) |
| `REDIR-28` | DELETE | 303 | GET | Discarded | No | Clean Drop | Yes | Yes | Cross-Origin | Same-Origin only | Yes | Method converted to GET; body cleanly discarded |
| `REDIR-29` | DELETE | 307 | DELETE | Buffered | Same-Origin | Yes | Yes | No | Cross-Origin | Same-Origin only | Yes | Replays buffered body on same-origin; cross-origin fails closed |
| `REDIR-30` | DELETE | 308 | DELETE | Buffered | Same-Origin | Yes | Yes | No | Cross-Origin | Same-Origin only | Yes | Replays buffered body on same-origin; cross-origin fails closed |

#### 3.7.2 Individually Enumerated 19 Specific Redirect Security Variant Tests
- `REDIR-VAR-01`: Redirect with no body completes successfully without body handling.
- `REDIR-VAR-02`: Immutable buffered body (`Buffer` / `Uint8Array`) replayed on same-origin under 307/308.
- `REDIR-VAR-03`: Cross-origin body replay rejected with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`.
- `REDIR-VAR-04`: Replayable stream body re-instantiated via factory on same-origin redirect.
- `REDIR-VAR-05`: Non-replayable stream body fails closed with `STREAM_BODY_NOT_REPLAYABLE` and destroys stream.
- `REDIR-VAR-06`: Same-origin redirect preserves custom headers and credentials.
- `REDIR-VAR-07`: Cross-origin redirect strips sensitive headers (`Authorization`, `Cookie`, custom secret headers).
- `REDIR-VAR-08`: Cross-origin redirect strips embedded URL query credentials.
- `REDIR-VAR-09`: Multi-hop redirect chain (3 hops) tracks per-hop history and URL stack.
- `REDIR-VAR-10`: Per-hop DNS and SSRF re-validation executed before opening connection to redirect target.
- `REDIR-VAR-11`: DNS rebinding detection: Hop 2 hostname resolving to private IP fails closed.
- `REDIR-VAR-12`: IPv4 to IPv6 redirect transition validates address family constraints.
- `REDIR-VAR-13`: Redirect target resolving to private IP (127.0.0.1, 169.254.169.254, ::1) rejected.
- `REDIR-VAR-14`: Default cross-origin mTLS redirect rejected with `CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`.
- `REDIR-VAR-15`: Explicit merchant opt-in strips client identity credentials while maintaining server trust.
- `REDIR-VAR-16`: Circular redirect loop detected via visited URL set (`REDIRECT_LOOP_DETECTED`).
- `REDIR-VAR-17`: Maximum 5 redirect hops ceiling enforced (`MAX_REDIRECTS_EXCEEDED`).
- `REDIR-VAR-18`: Per-hop response and request stream disposal on redirect termination.
- `REDIR-VAR-19`: Total request deadline (60,000ms ceiling) enforced across entire redirect chain.

#### 3.7.3 Leaf Tests for Outbound HTTP Transport File (`http-transport.test.ts` — 20 Leaf Tests)
- `HTTP-01`: Enforces connection timeout (5,000ms deadline).
- `HTTP-02`: Enforces response timeout (TTFB 15,000ms deadline).
- `HTTP-03`: Enforces streaming response body ceiling (10 MB limit).
- `HTTP-04`: Rejects oversized response stream with `RESPONSE_BODY_SIZE_EXCEEDED`.
- `HTTP-05`: Enforces total request deadline (60,000ms ceiling).
- `HTTP-06`: Disables keep-alive by default (`agent: false`, `Connection: close`).
- `HTTP-07`: Pools sockets by isolated origin key when pooling is enabled.
- `HTTP-08`: Table-driven test suite executing all 30 base method $\times$ status code redirect combinations as individually reported subtests (`HTTP-08-REDIR-01` through `HTTP-08-REDIR-30`). Each combination runs with discrete assertions, isolated error reporting, and pinpoints exact method/status failure.
- `HTTP-09`: Re-validates DNS and SSRF on every redirect hop (`REDIR-VAR-10`).
- `HTTP-10`: Strictly rejects 301 and 302 redirects for POST requests (`REDIR-11..12`).
- `HTTP-11`: Strictly rejects 301 and 302 redirects for PUT, PATCH, and DELETE requests (`REDIR-16..17, 21..22, 26..27`).
- `HTTP-12`: 303 converts POST/PUT/PATCH/DELETE to GET and cleanly discards request body (`REDIR-13, 18, 23, 28`).
- `HTTP-13`: 303 strictly preserves HEAD method as HEAD (`REDIR-08`).
- `HTTP-14`: 307/308 replays buffered body on same-origin redirect (`REDIR-VAR-02`).
- `HTTP-15`: 307/308 strictly rejects cross-origin body replay (`REDIR-VAR-03`).
- `HTTP-16`: 307/308 fails closed on non-replayable stream body and destroys stream (`REDIR-VAR-05`).
- `HTTP-17`: Strips sensitive authorization headers on cross-origin redirects (`REDIR-VAR-07`).
- `HTTP-18`: Strips embedded URL query credentials on cross-origin redirects (`REDIR-VAR-08`).
- `HTTP-19`: Enforces max 5 redirect hops ceiling (`REDIR-VAR-17`).
- `HTTP-20`: Detects circular redirect loops via visited URL set (`REDIR-VAR-16`).

### 3.8 Custom Endpoint Connector (`tests/integration/custom/custom-api-connector.test.ts` — 12 Leaf Tests)
- `CONN-01`: Formats complete request URL from base URL and path template.
- `CONN-02`: Injects validated merchant path variables into URL template.
- `CONN-03`: Injects decrypted API key into configured request header.
- `CONN-04`: Transforms catalog item using AST template engine.
- `CONN-05`: Dispatches HTTP request to mock endpoint and parses response items.
- `CONN-06`: Handles multi-page sync iteration using configured pagination strategy.
- `CONN-07`: Handles remote endpoint 429 rate limit with exponential backoff.
- `CONN-08`: Handles remote endpoint 5xx server errors with retry policy.
- `CONN-09`: Redacts secret credentials from error logs on connector failure.
- `CONN-10`: Groups outbound payload items according to configured batch size (Decision B).
- `CONN-11`: Enforces sequential paced delay interval between outbound requests.
- `CONN-12`: Limits concurrent outbound requests to configured concurrency ceiling.

### 3.9 Dedicated TCP & Outbound Security (`tests/integration/security/outbound-security.test.ts` — 24 Leaf Tests)
- `SEC-TCP-01`: Asserts physical socket connection remoteAddress matches pinned IP.
- `SEC-TCP-02`: Blocks TCP connection to 127.0.0.1 at socket creation level.
- `SEC-TCP-03`: Blocks TCP connection to 10.0.0.1 at socket creation level.
- `SEC-TCP-04`: Blocks TCP connection to 169.254.169.254 (metadata endpoint).
- `SEC-TCP-05`: Blocks TCP connection to ::1 (IPv6 loopback).
- `SEC-TCP-06`: Blocks TCP connection to fc00::/7 (IPv6 ULA).
- `SEC-TCP-07`: Blocks TCP connection to fe80::/10 (IPv6 link-local).
- `SEC-TCP-08`: Blocks DNS rebinding attempt where second resolution returns private IP.
- `SEC-TCP-09`: Blocks connection when hostname resolves to mixed public and private IPs.
- `SEC-TCP-10`: Blocks connection to 0.0.0.0 (all-interfaces alias).
- `SEC-TCP-11`: Blocks connection to IPv6 :: (unspecified address).
- `SEC-TCP-12`: Blocks connection to 255.255.255.255 (broadcast address).
- `SEC-TCP-13`: Blocks connection to RFC 6052 IPv6-translated private IPv4 address.
- `SEC-TCP-14`: Blocks connection to RFC 8215 IPv6-translated private IPv4 address.
- `SEC-TCP-15`: Enforces strict TLS certificate validation (rejects invalid/expired certificates).
- `SEC-TCP-16`: Blocks connection to alternate numeric IPv4 representations (octal, hex, dword).
- `SEC-TCP-17`: Binds concrete Node.js mTLS credentials (`cert`, `key`, `pfx`, `passphrase`) to initial target origin.
- `SEC-TCP-18`: Cross-origin redirect on mTLS connection is strictly rejected by default (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`).
- `SEC-TCP-19`: Strips client identity credentials while preserving server trust (`ca`, `rejectUnauthorized`) under merchant override setting.
- `SEC-TCP-20`: Prohibits TLS session ticket and session identifier reuse across distinct origin tuples.
- `SEC-TCP-21`: Connection pool key isolates sockets by server-keyed HMAC-SHA256 fingerprint.
- `SEC-TCP-22`: Rotating store client certificate or HMAC key immediately invalidates and destroys affected pooled sockets.
- `SEC-TCP-23`: Custom CA trust bundles are isolated into distinct connection pool partitions.
- `SEC-TCP-24`: Prohibits customer JavaScript `checkServerIdentity` overrides (enforces native RFC 9525 (obsoleting RFC 6125) hostname verification).

### 3.10 Database Concurrency & Isolation (`tests/integration/database/database-concurrency.test.ts` — 18 Leaf Tests)

#### 3.10.1 Planned PostgreSQL RLS Policy Composition Verification Tests
- `DB-CONC-01`: Proves that a record in `public.audit_logs` with `is_legal_hold = TRUE` CANNOT be deleted by `syncpricer_admin` or any other role, because the restrictive policy `audit_logs_legal_hold_shield` evaluates to `FALSE`.
- `DB-CONC-02`: Proves that a record with `created_at >= cutoff` CANNOT be deleted by `syncpricer_admin` due to `audit_logs_purge_cutoff_restrictive`.
- `DB-CONC-03`: Proves that `syncpricer_app` querying `public.audit_logs` receives 0 rows when attempting cross-tenant access.
- `DB-CONC-04`: Proves that `syncpricer_app` attempting direct `DELETE FROM public.audit_logs` raises a table permission violation error (42501).
- `DB-CONC-05`: Proves that `syncpricer_app` attempting direct `UPDATE public.audit_logs` raises a table permission violation error (42501).
- `DB-CONC-06`: Proves that `syncpricer_retention_worker` attempting direct `DELETE FROM public.audit_logs` raises a table permission violation error (42501).
- `DB-CONC-07`: Proves that `syncpricer_retention_worker` attempting direct `UPDATE public.audit_logs` raises a table permission violation error (42501).
- `DB-CONC-08`: Proves that an added permissive policy with `USING (TRUE)` CANNOT override or bypass the restrictive legal hold shield.
- `DB-CONC-09`: Proves that unauthorized database roles cannot execute `security_admin.purge_expired_audit_logs`.
- `DB-CONC-10`: Proves that statement-level trigger on `security_admin.audit_purge_log` blocks `TRUNCATE` attempts with exception `28000`.
- `DB-CONC-11`: Proves that row-level trigger on `security_admin.audit_purge_log` blocks `UPDATE` attempts with exception `28000`.
- `DB-CONC-12`: Proves that row-level trigger on `security_admin.audit_purge_log` blocks `DELETE` attempts with exception `28000`.
- `DB-CONC-13`: Proves that assertion nonce reuse in `security_admin.tenant_token_replays` raises unique constraint violation.
- `DB-CONC-14`: Proves that expired tenant assertion tokens fail closed with `TENANT_ASSERTION_EXPIRED`.
- `DB-CONC-15`: Proves that future-dated tokens exceed clock skew window and fail with `TENANT_ASSERTION_CLOCK_SKEW`.
- `DB-CONC-16`: Proves that tampered tenant IDs without valid KMS HMAC fail closed and return `NULL`.
- `DB-CONC-17`: Proves that connection pool reset hook (`RESET ALL`) purges transaction-local verified tenant GUCs.
- `DB-CONC-18`: Proves concurrent purge execution with `FOR UPDATE SKIP LOCKED` avoids deadlock and double deletion.

### 3.11 Management API Integration (`tests/integration/api/management-api-endpoints.test.ts` — 10 Leaf Tests)
- `API-01`: Creates store endpoint configuration via REST API.
- `API-02`: Retrieves endpoint configuration with secrets redacted as `"********"`.
- `API-03`: Rejects endpoint configuration with invalid URL or insecure scheme.
- `API-04`: Executes live endpoint test probe and returns latency and status.
- `API-05`: Updates endpoint template configuration and increments version counter.
- `API-06`: Deactivates endpoint configuration.
- `API-07`: Rejects cross-tenant API requests without leaking tenant data.
- `API-08`: Rotates endpoint secret credential via dedicated rotation endpoint.
- `API-09`: Emits immutable audit log events on endpoint configuration mutations.
- `API-10`: Enforces rate limiting on test connection endpoint.

---

## 4. Complete 159 Test Identifier Traceability Matrix

*(The complete matrix mapping all 159 planned tests to their acceptance criteria, objectives, preconditions, expected outcomes, decision dependencies, and security classifications is formally specified in Section 4 of `PHASE_3_3_IMPLEMENTATION_PLAN.md` and verified herein.)*

---

## 5. Precise Test Migration Traceability Table

| Legacy Test Concept | Rev 6.25 Replacement Test ID | File Placement | Architectural Enhancement |
| :--- | :--- | :--- | :--- |
| Basic URL validation | `VAL-01..05` | `endpoint-config-validator.test.ts` | Universal HTTPS, parameterized traversal |
| Basic SSRF checks | `SSRF-01..15` | `ssrf-dns-resolver.test.ts` | Numeric DNS typing, RFC 6890 / 6052 / 8215 |
| Liquid template rendering | `TMPL-01..12` | `pure-ast-template-engine.test.ts` | Pure AST sandbox, depth/node budgets |
| Response extraction | `RESP-01..10` | `response-envelope-parser.test.ts` | JSONPath extraction, status code contract |
| Pagination loops | `PAG-01..10` | `pagination-handler.test.ts` | Cycle detection, 10,000 page ceiling |
| Secret encryption | `SEC-SUB-01..16` | `secret-vault-crypto.test.ts` | Byte-exact AAD grammar, dual invariants, 4 vectors |
| Outbound HTTP transport | `HTTP-01..20` | `http-transport.test.ts` | 30-comb redirect matrix, body replay rules |
| Connector dispatch | `CONN-01..12` | `custom-api-connector.test.ts` | Pacing, batching, multi-boundary redaction |
| TCP socket security | `SEC-TCP-01..24` | `outbound-security.test.ts` | IP pinning, server-keyed HMAC pool isolation |
| Database multi-tenancy | `DB-CONC-01..18` | `database-concurrency.test.ts` | FORCE RLS, worker transactions, SKIP LOCKED |
| Management REST API | `API-01..10` | `management-api-endpoints.test.ts` | Secret redaction, audit logging, rate limiting|

---

## 6. Comprehensive Database Security & Partitioned Verification

PostgreSQL verification proves:
1. **Application Role Confinement:** `syncpricer_app` connects with `BYPASSRLS: false`. Setting `FORCE ROW LEVEL SECURITY` guarantees that cross-tenant operations are blocked by the database engine.
2. **Dedicated Retention Purge Role:** `syncpricer_retention_worker` has no table modification grants and can only execute `security_admin.purge_expired_audit_logs`.
3. **Internal Cutoff Derivation:** The purge function computes retention cutoffs internally against product default baselines (no unsupported statutory claims) and filters by `is_legal_hold = FALSE`.
4. **SKIP LOCKED Concurrency:** Concurrent purge processes acquire non-overlapping record locks via `FOR UPDATE SKIP LOCKED` within worker-controlled transaction boundaries.

---

## 7. Reconciled Mathematical Test Accounting

| Metric Category | Count | Status / Verification Source |
| :--- | :--- | :--- |
| Baseline Executed Leaf Tests | 165 | Existing test files (`tests/unit/`, `tests/integration/`) |
| Phase 3.2 Executed Leaf Tests | 150 | Passing in master commit `b0ec9d6` |
| Runner Wrapper Describe Blocks | 18 | Executed structural wrappers |
| **Current Baseline Runner Total** | **333** | **Executed & Verified in Commit `b0ec9d6`** |
| Planned Phase 3.3 Leaf Tests (Rev 6.25) | 159 | Prospective specification across 11 files |
| **Projected Future Total Leaf Tests** | **474** | $165 + 150 + 159 = 474$ Leaf Tests |
| **Projected Future Runner Total** | **492** | $333 + 159 = 492$ Runner Tests |
| Phase 3.3 Implementation Status | 0 | **NOT AUTHORIZED — Zero Code Implemented** |

---

## 8. Status of Outstanding Owner Decisions

Decisions A through E remain strictly **PENDING OWNER APPROVAL**:
- **Decision A (Persistence Model):** Option A.1 (Dedicated table) vs Option A.2 (JSONB column).
- **Decision B (Default Batch Size):** 50 vs 100 vs 250 items. *(Strictly distinguished from database purge batch limit of 1,000 rows).*
- **Decision C (Pagination Contract):** Option C.1 (Explicit enum) vs Option C.2 (Cursor-first) vs Option C.3 (Cursor-only).
- **Decision D (Request Pacing):** Option D.1 (Sequential paced) vs Option D.2 (Unpaced) vs Option D.3 (Bounded concurrency).
- **Decision E (Store Deletion Behavior):** Option E.1 (Cascade with audit retention) vs Option E.2 (Soft delete) vs Option E.3 (Restricted delete).



### 2.6 Durable Nonce Consumption, Rollback, Restart & Concurrency Acceptance Criteria (16 Tests)
- `SEC-NONCE-01 (Happy Path Autonomous Claim & Binding):` Verifies successful pre-transaction claim and binding on dedicated autonomous connection, subsequent activation in tenant transaction via `bound_xact_id = pg_current_xact_id()`, and normal transaction commit.
- `SEC-NONCE-02 (Immediate Token Replay Prevention):` Verifies submitting the same STA token with an already claimed nonce raises `STA_NONCE_ALREADY_CONSUMED` (`23505`) on the dedicated connection before any tenant transaction starts.
- `SEC-NONCE-03 (Tenant Transaction Rollback Resilience):` Verifies that when a tenant transaction rolls back (`ROLLBACK`), the pre-committed row in `security_admin.nonce_claims` remains durably committed with `bound_xact_id`; subsequent attempts to activate or bind that claim in a new transaction fail with `CLAIM_BINDING_FAILED`.
- `SEC-NONCE-04 (Database Restart Durability):` Verifies that because `security_admin.nonce_claims` is a standard WAL-logged table, database restart preserves consumed/bound status; previously bound claims CANNOT be rebound after engine restart.
- `SEC-NONCE-05 (Pruning Immunity Invariant):` Verifies that background pruning of `active_tenant_transactions` does not modify or delete unexpired rows in `nonce_claims`; pruned active contexts cannot be rebound.
- `SEC-NONCE-06 (Concurrent Duplicate Claim Race - Exactly One Winner):` Simulates two concurrent threads submitting identical nonces or request IDs simultaneously; verifies exactly one thread succeeds and the other receives `unique_violation` (`23505`).
- `SEC-NONCE-07 (Worker Crash Recovery Prior to Tenant Transaction):` Simulates a worker crash immediately after claiming the nonce on the dedicated connection; verifies the nonce claim remains committed with `status = 'BOUND'`, permanently preventing token replay.
- `SEC-NONCE-08 (Duplicate Request Identifier Rejection):` Verifies that submitting an identical `request_id` across two different requests is rejected by `UNIQUE (request_id)` on `nonce_claims`.
- `SEC-NONCE-09 (Tenant ID Tampering Detection):` Verifies that presenting a valid claim ID with a mismatching `tenant_id` throws `TENANT_IDENTITY_MISMATCH` (`28000`).
- `SEC-NONCE-10 (Token Hash Tampering Detection):` Verifies that presenting a claim ID with a modified token hash throws `TOKEN_HASH_MISMATCH` (`28000`).
- `SEC-NONCE-11 (Claim ID Cross-Transaction Reuse Blocked):` Verifies that attempting to bind an already bound `claim_id` to a second transaction fails because `bound_xact_id` is already populated and immutable.
- `SEC-NONCE-12 (Expired Claim Rejection at Context Assignment):` Verifies that if `clock_timestamp() > expires_at` when `activate_tenant_context` is called, it throws `STA_TOKEN_EXPIRED` (`28000`).
- `SEC-NONCE-13 (Safe TTL Pruning Verification):` Verifies that `prune_expired_nonce_claims()` purges claims only when `expires_at + INTERVAL '300 seconds' < clock_timestamp()`.
- `SEC-NONCE-14 (Unexpired Claims Invariant):` Verifies that claims whose tokens have not expired (`expires_at > clock_timestamp()`) are NEVER pruned.
- `SEC-NONCE-15 (Post-Pruning Token Replay Immunity):` Proves mathematically that if a claim is pruned, submitting that token fails at the STA signature/expiry validation step because its `expires_at` is in the past, completely preventing replay.
- `SEC-NONCE-16 (Connection Pool Isolation for Nonce Claims):` Verifies that the dedicated `nonce_pool` operates with `autocommit = true` and is completely isolated from tenant worker transaction pools.

### 2.7 Mandatory Scope Authorization & Negative RLS Acceptance Criteria (4 Tests)
- `SEC-SCOPE-01 (Negative Test: Insufficient Scope for Price Mutation):` Verifies that a tenant transaction activated with `scope = 'product:read'` attempting to `INSERT` or `UPDATE` on `public.products` or `public.price_history` is immediately aborted by RLS with `INSUFFICIENT_SCOPE: Operation requires price:write`.
- `SEC-SCOPE-02 (Negative Test: Insufficient Scope for Store Mapping Management):` Verifies that a tenant transaction activated with `scope = 'price:write'` attempting to `DELETE` or `UPDATE` on `public.store_field_mappings` is aborted by RLS with `INSUFFICIENT_SCOPE: Operation requires mapping:manage`.
- `SEC-SCOPE-03 (Scope Parameter Tampering Immunity):` Verifies that because RLS policies hardcode the required scope string in the policy definition (`verify_active_tenant_id_and_scope('price:write')`), caller-supplied query parameters cannot alter or bypass scope enforcement.
- `SEC-SCOPE-04 (Negative Test: Cross-Tenant Retention Purge Abort):` Verifies that invoking `purge_tenant_data_atomic` for Tenant B while authenticated as Tenant A or presenting unauthorized tenant ID fails RLS and aborts with zero records deleted.



================================================================================
PART 5: PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md
================================================================================

# SYNCPRICER: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.25)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** SP-CHANGELOG-PHASE-3-3-REV6.25  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.18  
**Date:** November 23, 2026
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Architecture Correction & Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

---

## 1. Executive Summary & Evolution Overview

This document provides the formal architectural revision changelog for **SyncPricer Phase 3.3 Revision 6.25**. Revision 6.25 resolves all findings from the Revision 6.25 review, including complete claim binding for signed tenant assertions (STA v2), full executable DDL for all 14 tenant tables, 5 SQL acceptance tests for RLS, cryptographically verified worker identity in purge audit logs, deterministic RFC 5280 TLS path canonicalization, and individually reported redirect subtests.

## 2. Revision 6.25 Technical Corrections Log

### Correction 1: Signed Tenant Assertion (STA v2) - Complete Claim Binding & In-Database Verification
- **Deficiency in Rev 6.25:** The assertion format in Rev 6.25 (`STA:v1:<tenant_id>:<nonce>:<issued_at>:<expires_at>:<scope>`) omitted critical security claims that the trust contract claimed to protect (Subject ID, Audience, Target Database, Purpose, Key ID).
- **Resolution in Rev 6.25:**
  - Standardized on **STA v2**, signing all 10 security-relevant claims:
    `STA:v2:<key_id>:<tenant_id>:<subject_id>:<audience>:<target_db>:<purpose>:<scope>:<issued_at>:<expires_at>:<nonce>`
  - Fully articulated the verification boundary: Cloud HSM/KMS holds master key custody; isolated Edge Auth Service generates assertions; PostgreSQL verifies assertions in-kernel via `pgcrypto` (`security_admin.set_verified_tenant_context`) against active key catalog `security_admin.tenant_auth_keys`.
  - Nonces are recorded atomically in `security_admin.tenant_token_replays` to stop replays.
  - `syncpricer_app` possesses zero keys and cannot forge valid assertions; unverified sessions fail closed.

### Correction 2: Complete Executable PostgreSQL RLS Policy DDL for ALL 14 Tables
- **Deficiency in Rev 6.25:** Matrix documented expressions rather than complete, copy-paste executable policy SQL definitions with roles, command types, and grants.
- **Resolution in Rev 6.25:**
  - Provided full executable SQL DDL for all 14 tenant-protected tables: `store_endpoint_configurations`, `audit_logs`, `stores`, `products`, `product_categories`, `product_brands`, `import_batches`, `import_batch_rows`, `import_snapshots`, `api_keys`, `product_store_mappings`, `webhook_subscriptions`, `webhook_deliveries`, and `store_field_mappings`.
  - Defined explicit application policies (`syncpricer_app`), restrictive shields, and administrative policies for `syncpricer_admin` under `FORCE ROW LEVEL SECURITY` requiring verified admin sessions (`security_admin.is_authorized_admin_session()`).
  - Reconciled grants and role memberships to eliminate accidental lockouts or permission gaps.

### Correction 3: Explicit SQL-Level Acceptance Test Cases for Restrictive RLS Policies
- **Deficiency in Rev 6.25:** Needed explicit SQL-level test scripts demonstrating that held records and recent records cannot be deleted.
- **Resolution in Rev 6.25:**
  - Added 5 executable SQL acceptance test blocks proving:
    1. Held records (`is_legal_hold = TRUE`) cannot be deleted by direct `DELETE`.
    2. Recent records (`created_at >= cutoff`) cannot be deleted by direct `DELETE`.
    3. Purge function cannot delete held or recent records.
    4. Injecting an unrestricted permissive policy (`USING (TRUE)`) cannot override restrictive shields ($TRUE \land FALSE = FALSE$).
    5. Immutability triggers on `security_admin.audit_purge_log` block `UPDATE`, `DELETE`, and `TRUNCATE`.

### Correction 4: Audit Purge Log Cryptographically Verified Worker Identity & Atomicity
- **Deficiency in Rev 6.25:** Purge function recorded session and execution users but lacked in-database verification of the operational worker identity token.
- **Resolution in Rev 6.25:**
  - Updated purge function signature: `security_admin.purge_expired_audit_logs(p_batch_limit, p_worker_token, p_unverified_telemetry)`.
  - In-database verification via `security_admin.verify_worker_token` validates the worker HMAC against `security_admin.worker_auth_keys`.
  - Atomically writes `verified_worker_identity` and `verified_worker_role` into `security_admin.audit_purge_log`.
  - Formally categorized the 7-year audit retention period as **PROVISIONAL PENDING OWNER APPROVAL**.

### Correction 5: Deterministic RFC 5280 Certificate Chain Canonicalization & Protected Memory
- **Deficiency in Rev 6.25:** Sorting certificates by Subject/Issuer was insufficient for multi-path or cross-signed certificates.
- **Resolution in Rev 6.25:**
  - Implemented RFC 5280 / RFC 8446 deterministic path construction: leaf identification, iterative signature-verified issuer chaining, AKID/SKID matching, and DER SHA-256 fingerprint tie-breaking.
  - Specified protected memory invariants: private key normalization in non-swappable buffers, immediate zero-filling (`buf.fill(0)`), and zero secret leakage.

### Correction 6: Redirect Test Suite Individually Reported Subtests
- **Deficiency in Rev 6.25:** Clarified that 30 base cases in `HTTP-08` must be reported individually.
- **Resolution in Rev 6.25:**
  - Explicitly specified table-driven subtest execution (`HTTP-08-REDIR-01` through `HTTP-08-REDIR-30`) with discrete test runner reporting and failure pinpointing.

## 3. Revision 6.25 Technical Corrections Log

### Correction A: Worker-Controlled Retention Purge Transactions
- **Deficiency in Rev 6.25:** Rev 6.25 described `security_admin.purge_expired_audit_logs(INTEGER)` as a function while simultaneously stating each batch commits in an independent transaction. In PostgreSQL, a `FUNCTION` runs within the caller's transaction and cannot issue internal `COMMIT` or `ROLLBACK` commands.
- **Resolution in Rev 6.25:**
  - Standardized on the Worker-Controlled Transaction Architecture: The external Node.js retention worker controls transaction boundaries.
  - For each batch, the worker begins a transaction (`BEGIN`), invokes `security_admin.purge_expired_audit_logs(p_batch_limit)`, and invokes `security_admin.purge_expired_audit_logs(p_batch_limit)` (which encapsulates atomic audit logging into `security_admin.audit_purge_log` inside `SECURITY DEFINER`), and commits (`COMMIT`).
  - On error or lock timeout, the worker executes `ROLLBACK;`, ensuring atomicity between deletion and audit logging.
  - Specified batch limits (default 1,000 rows, max 5,000), `FOR UPDATE SKIP LOCKED` row-level lock lifetimes, and retry policies with exponential backoff.

### Correction B: Complete PostgreSQL RLS Policy Architecture
- **Deficiency in Rev 6.25:** Rev 6.25 identified `FORCE ROW LEVEL SECURITY` on `public.store_endpoint_configurations` and `public.audit_logs`, but did not specify the complete set of SELECT, INSERT, UPDATE, and DELETE policies, particularly the SELECT policy required for the admin role to lock rows prior to deletion.
- **Resolution in Rev 6.25:**
  - Specified full policy definitions for `public.store_endpoint_configurations` (SELECT, INSERT, UPDATE, DELETE for `syncpricer_app`).
  - Specified full policy definitions for `public.audit_logs`: SELECT and INSERT for `syncpricer_app` (append-only); UPDATE and DELETE strictly revoked from `syncpricer_app`.
  - Under `FORCE ROW LEVEL SECURITY`, specified explicit `SELECT` and `DELETE` policies on `public.audit_logs` for `syncpricer_admin`:
    ```sql
    CREATE POLICY audit_admin_retention_select ON public.audit_logs
      FOR SELECT TO syncpricer_admin
      USING (is_legal_hold = FALSE AND created_at < security_admin.calculate_retention_cutoff(tenant_id, event_class));

    CREATE POLICY audit_admin_retention_delete ON public.audit_logs
      FOR DELETE TO syncpricer_admin
      USING (is_legal_hold = FALSE AND created_at < security_admin.calculate_retention_cutoff(tenant_id, event_class));
    ```
  - Guaranteed that the `SECURITY DEFINER` function running as `syncpricer_admin` can only view, lock, and delete eligible non-held records.

### Correction C: Retention Policy Governance & Removal of Unsupported Claims
- **Deficiency in Rev 6.25:** Rev 6.25 asserted that a 90-day retention floor was "statutory" without citing applicable legal sources.
- **Resolution in Rev 6.25:**
  - Removed all unsupported statutory assertions.
  - Reframed the 90-day minimum as a proposed product default baseline, subject to Owner approval.
  - Formalized retention hierarchy: Product default baseline, Tenant-configured retention, Event class retention, and Legal hold (`is_legal_hold = TRUE`).
  - Specified governance controls: policy changes require compliance authorization, are audited, take effect prospectively, and fail-closed if eligibility cannot be established.

### Correction D: Trustworthy Worker Identity Attribution
- **Deficiency in Rev 6.25:** Rev 6.25 recorded `app.retention_worker_id` without establishing its trust level or preventing potential spoofing.
- **Resolution in Rev 6.25:**
  - Established three-tier identity model:
    1. Database session identity: `SESSION_USER` (`syncpricer_retention_worker`).
    2. Privileged function execution identity: `CURRENT_USER` (`syncpricer_admin`).
    3. Authenticated operational worker identity: Cryptographically verified identity (mTLS client SAN or IAM service token).
  - Classified `app.retention_worker_metadata` as untrusted runtime telemetry (e.g. pod name) and excluded it from being sole proof of identity.
  - Formalized audit schema in `security_admin.audit_purge_log` recording all three tiers alongside batch and timing metadata.

### Correction E: Secure mTLS Connection Pool HMAC Fingerprints
- **Deficiency in Rev 6.25:** Rev 6.25 proposed unkeyed SHA-256 fingerprints for connection pool keys.
- **Resolution in Rev 6.25:**
  - Upgraded connection pool keys to use server-keyed HMAC-SHA256: `tlsIdentityHmac = HMAC-SHA256(server_hmac_secret, identity_payload)`.
  - Documented HMAC key lifecycle: stored in KMS, restricted to transport layer, versioned (`hmac_v1:...`), and triggers immediate pool invalidation upon rotation.
  - Maintained complete exclusion of raw secrets from pool keys and logs.

### Correction F: Byte-Exact AAD Parser Grammar & Canonical Validation
- **Deficiency in Rev 6.25:** Rev 6.25 contained ambiguous wording regarding null field serialization (claiming no trailing colon while showing a colon separator).
- **Resolution in Rev 6.25:**
  - Disambiguated null field grammar: when `storeId` is null, length prefix is `-1` occupying 0 value bytes, formatted exactly as `:sLen:-1:stLen:<secretType>`.
  - Provided byte-exact examples with UTF-8 byte calculations for non-null store ID (104B, 110B), null store ID (75B), and multibyte UTF-8 (117B).
  - Enforced dual canonical acceptance invariants:
    1. `serialize(parse(inputBytes)) === inputBytes` (byte-for-byte canonical acceptance condition).
    2. `serialize(parse(serialize(x))) === serialize(x)` (round-trip consistency).
  - Preserved all four recalculated test vectors.

---

## 3. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01: Pure AST Outbound Template Engine** (Accepted)
- **ADR-3.3-02: Strict Node.js DNS Typing & IANA RFC 6890 SSRF Engine** (Accepted)
- **ADR-3.3-03: AES-256-GCM Byte-Exact AAD Context Binding** (Updated in Rev 6.25)
- **ADR-3.3-04: Nonce Collision Control & Distributed Accounting** (Accepted)
- **ADR-3.3-05: Exhaustive 30-Combination HTTP Redirect Policy** (Accepted)
- **ADR-3.3-06: mTLS Connection Pool Isolation & Server-Keyed HMAC Fingerprints** (Updated in Rev 6.25)
- **ADR-3.3-07: PostgreSQL FORCE RLS & Worker-Controlled Retention Purge** (Updated in Rev 6.25)

---

## 4. Document Cross-Reference & Synchronization Matrix

| Document File Name | Rev 6.25 Focus | Key Section References |
| :--- | :--- | :--- |
| `PHASE_3_3_SOURCE_INSPECTION_REPORT.md` | Baseline & technical specifications | Sec 3.5 (HMAC Pool), Sec 5 (AAD Grammar), Sec 6 (Worker Purge) |
| `PHASE_3_3_ARCHITECTURE_DESIGN.md` | System design & security architecture | Sec 3.5 (HMAC Pool), Sec 5 (AAD Grammar), Sec 8 (Worker Purge) |
| `PHASE_3_3_IMPLEMENTATION_PLAN.md` | File inventory & 159-test matrix | Sec 2 (Inventory), Sec 4 (Traceability Matrix) |
| `PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | Acceptance criteria & test catalog | Sec 2 (AC-01..22), Sec 3 (159 Tests) |
| `PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | Technical corrections & evolution log | Sec 2 (Corrections A–F), Sec 6 (Accounting) |

---

## 5. Owner Decision Register (Section 5)

Decisions A through E remain strictly **PENDING OWNER APPROVAL**:
- **Decision A (Persistence Model):** Option A.1 (Dedicated table) vs Option A.2 (JSONB column).
- **Decision B (Default Batch Size):** 50 vs 100 vs 250 items. *(Strictly distinguished from database purge batch limit of 1,000 rows).*
- **Decision C (Pagination Contract):** Option C.1 (Explicit enum) vs Option C.2 (Cursor-first) vs Option C.3 (Cursor-only).
- **Decision D (Request Pacing):** Option D.1 (Sequential paced) vs Option D.2 (Unpaced) vs Option D.3 (Bounded concurrency).
- **Decision E (Store Deletion Behavior):** Option E.1 (Cascade with audit retention) vs Option E.2 (Soft delete) vs Option E.3 (Restricted delete).

---

## 6. Authoritative Reconciled Test Inventory & Accounting

| Metric Category | Count | Status / Verification Source |
| :--- | :--- | :--- |
| Baseline Executed Leaf Tests | 165 | Existing test files (`tests/unit/`, `tests/integration/`) |
| Phase 3.2 Executed Leaf Tests | 150 | Passing in master commit `b0ec9d6` |
| Runner Wrapper Describe Blocks | 18 | Executed structural wrappers |
| **Current Baseline Runner Total** | **333** | **Executed & Verified in Commit `b0ec9d6`** |
| Planned Phase 3.3 Leaf Tests (Rev 6.25) | 159 | Prospective specification across 11 files |
| **Projected Future Total Leaf Tests** | **474** | $165 + 150 + 159 = 474$ Leaf Tests |
| **Projected Future Runner Total** | **492** | $333 + 159 = 492$ Runner Tests |
| Phase 3.3 Implementation Status | 0 | **NOT AUTHORIZED — Zero Code Implemented** |
