# SYNCPRICER PHASE 3.3 — COMPLETE MASTER PLANNING PACKAGE (REVISION 6.30)
## Consolidated Source Inspection, Security Architecture, Implementation Plan, Testing Criteria & Revision Changelog

**Package Reference:** SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE (Revision 6.30)  
**Versioned Alias:** SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_30.md  
**Date:** November 26, 2026  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Implementation Authorization:** STRICTLY NOT GRANTED — PLANNING SPECIFICATION ONLY  

> [!CAUTION]
> **DOCUMENTATION & ARCHITECTURE SPECIFICATION ONLY — IMPLEMENTATION NOT AUTHORIZED**  
> Phase 3.3 implementation has **NOT** been authorized. Zero application source files, tests, database schemas, or migrations in `NEW-SAAS` have been implemented or executed. `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly untouched and read-only.

---

# PART 1: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.30)

# SYNCPRICER: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.30)
## Baseline Verification, Boundary Integrity, and Complete Security Reconciliation

**Document Reference:** SP-SOURCE-INSPECTION-PHASE-3-3-REV6.30  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.30  
**Date:** November 26, 2026  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Architecture Correction & Isolated SQL Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

> [!CAUTION]
> **DOCUMENTATION & ARCHITECTURE SPECIFICATION ONLY — IMPLEMENTATION NOT AUTHORIZED**  
> Phase 3.3 implementation has **NOT** been authorized. Zero application source files, tests, database schemas, or migrations in `NEW-SAAS` have been implemented or executed. `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly untouched and read-only.

---

## 1. Executive Summary & Repository Guardrails

This report provides the authoritative source inspection, boundary verification, and reconciled security architecture for **SyncPricer Phase 3.3 Revision 6.30**. It resolves every security, SQL privilege, legacy ACL audit, governance membership semantics, audit immutability, HTTP redirect, payload accounting, test inventory, and decision-register finding identified across the Revision 6.20–6.29 reviews:

1. **Zero Direct DML on Security Control Tables + Full Fail-Closed Catalog ACL Audit:** `syncpricer_app_user` holds ZERO `INSERT/UPDATE/DELETE` privileges on `security_admin.active_tenant_transactions`; all runtime roles hold ZERO direct DML privileges on `security_admin.nonce_tombstones`. Migration `004` unconditionally reconciles role attributes, fails closed (`ROLE_CONTRACT_VIOLATION`) on both outgoing and reverse memberships, strips `PUBLIC` and managed-role grants across database/schemas/tables/sequences/functions, fails closed (`LEGACY_SCHEMA_CONTRACT_VIOLATION`) on unexpected custom schemas, and runs a complete fail-closed `aclexplode` audit (`LEGACY_ACL_CONTRACT_VIOLATION`) over `pg_database`, `pg_namespace`, `pg_class`, `pg_proc`, and `pg_default_acl` catching any arbitrary rogue grantee or residual default privilege.
2. **Hardened Key Rotation & Positive STA v2 Verification:** `security_admin.sta_signing_keys` enforces `chk_sta_key_retire_deadline`, and `consume_sta_token` requires `activated_at <= clock_timestamp()` plus positive active or unexpired retiring state (`status = 'active' OR (status = 'retiring' AND retire_after IS NOT NULL AND clock_timestamp() <= retire_after)`).
3. **Retention Worker Redesign, Governance Boundary & Append-Only Audit:** `syncpricer_retention_worker` has ZERO direct table privileges; `purge_tenant_data_atomic()` derives tenant from signed `retention_purge` claim, rejects invalid batch limits outside `1..5000`, and checks `retention_policies`. Bidirectional `chk_retention_auth_metadata` enforces NULLs when unauthorized and non-future timestamps when authorized; `set_retention_purge_authorization` requires non-empty `p_authorized_by` on both grant and revocation and logs immutable `GRANTED`/`REVOKED` events to append-only `public.system_audit_logs` (`trg_protect_system_audit_logs`). Decision L registers `syncpricer_governance_admin` (`L.1`) as Preferred Proposal pending Owner approval while retaining `rolsuper` (`L.2`) as provisional baseline.
4. **Locked-In Value-Based Product `INSERT` Contract & `users` Isolation:** Separates pre-tenant authentication lookup (`authenticate_user_lookup`, blocking `password_hash` exposure) from tenant-scoped member queries; eliminates all `FOR ALL` policies; and locks in the value-based `INSERT`/`UPDATE` contract on `public.products` (`product:create` allows post-default catalog shells without a `SECURITY DEFINER` RPC).
5. **`syncpricer_audit_reader` Remains `NOLOGIN`:** Zero schema usage, zero table grants, and zero active policies in default DDL pending Decision E owner approval.
6. **`max_prepared_transactions = 0` Without Narrowing Casts:** Eliminates `xid8 -> xid` casts on `pg_prepared_xacts`, enforcing `max_prepared_transactions = 0` via startup checks, in-function pruning guards, and monitoring.
7. **HTTP Redirect & Test Accounting Reconciliation:** Reconciles the 30-row HTTP redirect matrix with `packages/connectors/src/security/secure-transport.ts` L318–337, unifies the 7-counter payload + worker concurrent memory bounds, and strictly distinguishes the **333 existing Stage 1–3.2 baseline tests** from the **0 executed Phase 3.3 tests**.

### 1.1 Mandatory Engineering Guardrails
- **Zero Implementation Authorization:** Implementation authorization remains **NOT GRANTED**. Zero `NEW-SAAS` source files, test files, migrations, or package dependencies were altered or executed.
- **Reference Project Boundary:** `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly untouched and read-only.
- **Custom-First Architecture:** SyncPricer's universal custom REST connector remains the primary Phase 3.3 architecture.
- **Owner Decisions Preserved:** Decisions A–E, L and Proposals F–K remain strictly `PENDING OWNER APPROVAL`.

---

## 2. Baseline Architecture & Connector Inventory

### 2.1 Repository Structure & Package Topology
`C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` is a TypeScript monorepo managed via npm workspaces:
- `apps/api`: Fastify REST API service (routes including `products.ts`, `stores.ts`, `audit-logs.ts`, `webhooks.ts`, `middleware/auth.ts`). *(Inspection finding: legacy `Auth.hasScope` allows `'admin'` substring matching, which Phase 3.3 STA v2 explicitly prohibits at both token validator and DB policy layers.)*
- `packages/connectors`: Outbound integrations including `custom`, `shopify`, `woocommerce`, and `security/secure-transport.ts`.
- `packages/database`: PostgreSQL schema (`src/schema.sql`, migrations `001–003`), AsyncLocalStorage tenant context (`src/tenant-context.ts`), and repository layer (`src/repository.ts`, `src/types.ts`).
- `packages/shared`: Shared validation, sanitization, mapping, and cryptographic primitives.

### 2.2 Baseline Test Execution Evidence (Real Disk Inventory)
The actual baseline repository test suite at `NEW-SAAS/tests/` was inspected directly on disk and reconciled across **five exact metric dimensions** (eliminating earlier fabricated 10-file placeholder tables):

| # | Real Test File Path (`NEW-SAAS/tests/...`) | Origin Stage | `describe` Suites | Parent `test()` Wrappers | Executable Leaf Tests (`it` / `t.test`) | Runner Units (`node --test`) | Focus Area |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | `tests/integration/api-routes.test.ts` | Stage 1–3.1 | 0 | 1 | 10 | 11 | API route CRUD & auth |
| **2** | `tests/integration/applicator-and-rollback.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Price applicator & rollback |
| **3** | `tests/integration/postgres-rls.test.ts` | Stage 1–3.1 | 1 | 0 | 8 | 8 | Baseline PostgreSQL RLS isolation |
| **4** | `tests/integration/tenant-isolation.test.ts` | Stage 1–3.1 | 0 | 1 | 5 | 6 | Multi-tenant repository isolation |
| **5** | `tests/integration/webhooks.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Webhook delivery & HMAC signing |
| **6** | `tests/integration/workers-and-idempotency.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Background workers & idempotency |
| **7** | `tests/unit/api-keys.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | API key generation & scopes |
| **8** | `tests/unit/connector-factory.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Connector factory routing |
| **9** | `tests/unit/connectors-crypto.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Connector secret encryption |
| **10** | `tests/unit/custom-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Baseline custom REST connector |
| **11** | `tests/unit/importer.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Catalog feed importer |
| **12** | `tests/unit/phase-3-1-audit.test.ts` | Stage 1–3.1 | 0 | 1 | 26 | 27 | Phase 3.1 security audit checks |
| **13** | `tests/unit/repository.test.ts` | Stage 1–3.1 | 0 | 1 | 2 | 3 | Repository CRUD basics |
| **14** | `tests/unit/sanitizer.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Input/log sanitization |
| **15** | `tests/unit/security-ssrf.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | SSRF & DNS baseline checks |
| **16** | `tests/unit/shopify-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 16 | 17 | Shopify adapter |
| **17** | `tests/unit/validators.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | Shared validators |
| **18** | `tests/unit/woocommerce-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | WooCommerce adapter |
| **—** | **Stage 1–3.1 Baseline Subtotal (18 Files)** | **Baseline** | **1** | **17** | **165** | **182** | **Verified Baseline Suite** |
| **19** | `tests/integration/mapping-api-routes.test.ts` | Phase 3.2 | 0 | 1 | 7 | 8 | Mapping API REST endpoints |
| **20** | `tests/integration/store-field-mapping-repo.test.ts` | Phase 3.2 | 1 | 0 | 7 | 7 | Store field mapping PG repo |
| **21** | `tests/unit/mapping/custom-fixtures.test.ts` | Phase 3.2 | 1 | 0 | 4 | 4 | Custom fixture mapping |
| **22** | `tests/unit/mapping/financial-key-matcher.test.ts` | Phase 3.2 | 1 | 0 | 12 | 12 | Financial confidentiality matcher |
| **23** | `tests/unit/mapping/nested-sanitizer.test.ts` | Phase 3.2 | 1 | 0 | 20 | 20 | Nested payload sanitizer |
| **24** | `tests/unit/mapping/path-extractor.test.ts` | Phase 3.2 | 1 | 0 | 8 | 8 | Safe dot/bracket path extractor |
| **25** | `tests/unit/mapping/redos-guard.test.ts` | Phase 3.2 | 1 | 0 | 9 | 9 | ReDoS regex guard |
| **26** | `tests/unit/mapping/schema-discovery-and-preview.test.ts` | Phase 3.2 | 1 | 0 | 3 | 3 | Schema discovery & preview |
| **27** | `tests/unit/mapping/storefront-dto.test.ts` | Phase 3.2 | 6 | 0 | 43 | 43 | Storefront 15-field DTO |
| **28** | `tests/unit/mapping/transformer-operators.test.ts` | Phase 3.2 | 5 | 0 | 37 | 37 | Mapping transform operators |
| **—** | **Phase 3.2 Subtotal (10 Files)** | **Phase 3.2** | **18** | **1** | **150** | **151** | **Verified Phase 3.2 Suite** |
| **TOTAL** | **28 Existing Baseline Test Files** | **Accepted** | **19** | **18** | **315** | **333** | **$315 + 18 = 333$ Runner Units** |

### Projected Phase 3.3 Suite Arithmetic (Prospective Only — 0 Implemented)

| Metric Dimension | Existing Verified Baseline | Prospective Phase 3.3 Planned | Projected Future Total | Current Execution Status |
| :--- | :---: | :---: | :---: | :--- |
| **Test Files on Disk** | **28** | **11** | **39** | 28 existing baseline files; **0** Phase 3.3 files created |
| **Executable Leaf Tests (`it` / `t.test`)** | **315** | **159** | **474** | 315 Stage 1–3.2 baseline leaf tests; **0** Phase 3.3 tests implemented or run |
| **Parent `test()` Wrappers** | **18** | **0** (all new suites use `describe/it`) | **18** | Counted as runner units by `node --test` |
| **`describe()` Suite Containers** | **19** | **11** (1+ per planned file) | **30** | Observed live in baseline `npm test`: 19 suites |
| **Runner-Reported `tests` (`node --test`)** | **333** | **159** | **492** | **Baseline-only live read-only `npm test`: tests 333, suites 19, pass 333, fail 0 (`19,123.57 ms`) — NOT Phase 3.3 acceptance evidence; 0 Phase 3.3 tests run** |

> [!NOTE]
> Inside the 159 planned Phase 3.3 leaf tests across 11 files: `HTTP-08` (`http-transport.test.ts`) executes **30 parameterized subtests** (`HTTP-08-REDIR-01..30`), and `DB-CONC-12..18` (`database-concurrency.test.ts`) parameterize **24 security assertions** (`SEC-TOMB-01..12`, `SEC-SCOPE-01..06`, `SEC-RET-01..06`) plus key-rotation and `public.users` column-privilege checks without inflating the 159 top-level leaf test count.

---

## 3. Network Boundary, SSRF Defense & mTLS Connection Pool Architecture

### 3.1 Strict Node.js DNS Typing & RFC 6890 / 6052 / 8215 SSRF Engine
- `dns.promises.lookup` with mandatory `all: true` checking every returned record; Node.js numeric family typing (`4` / `6`).
- Exhaustive RFC 6890 IPv4/IPv6 blocklist (`0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`; `::1/128`, `::/128`, `::ffff:0:0/96`, `64:ff9b::/96`, `64:ff9b:1::/48`, `100::/64`, `2001:db8::/32`, `2002::/16`, `fc00::/7`, `fe80::/10`, `ff00::/8`).
- Strict canonical decimal IPv4 validation (`INVALID_IP_FORMAT`) + physical TCP socket pinning (`SOCKET_IP_PINNING_MISMATCH`).

### 3.2 Reconciled 30-Combination HTTP Redirect Policy Matrix
SyncPricer enforces an exhaustive 30-combination HTTP redirect matrix across 6 methods (`GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`) $\times$ 5 redirect status codes (`301`, `302`, `303`, `307`, `308`), **reconciled 100% against existing Phase 3.1/3.2 implementation in `packages/connectors/src/security/secure-transport.ts` (lines 318–337)** and RFC 9110 §15.4:

1. **Pre-Rewrite Cross-Origin Guard (`secure-transport.ts` L318–323):** Whenever `isCrossOrigin` is true (`nextUrl.origin !== initialOrigin || nextUrl.origin !== parsedUrl.origin`) and the current request is either **state-changing** (`POST`, `PUT`, `PATCH`, `DELETE`) **OR** carries a non-undefined request body (`currentBody !== undefined`), the redirect is **BLOCKED IMMEDIATELY** (`Security Block: Prohibited cross-origin redirect` / `CROSS_ORIGIN_STATE_REDIRECT_PROHIBITED`), even on `301`, `302`, `303`, `307`, or `308`.
2. **RFC 9110 §15.4.2 (301) & §15.4.3 (302) vs SyncPricer Same-Origin Rewrite Policy (`secure-transport.ts` L326–330):** RFC 9110 documents historical `POST -> GET` conversion and does not mandate rewriting `PUT/PATCH/DELETE`. For **same-origin** `301` and `302` responses on non-`HEAD` requests (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`), SyncPricer deliberately rewrites the followed method to `GET`, drops `currentBody`, and strips body-specific headers (`Content-Type`, `Content-Length`, `Content-Encoding`, `Content-Language`, `Content-Location`, `Content-Range`, `Digest`, `Transfer-Encoding`).
3. **RFC 9110 §15.4.4 (303 See Other):** `HEAD` ALWAYS remains `HEAD` (`RFC 9110 §15.4.4`); `GET` remains `GET`; **same-origin** `POST`, `PUT`, `PATCH`, and `DELETE` transition to `GET`, drop the request body, and strip content headers. (Cross-origin state-changing/body `303` is blocked by Rule 1 above.)
4. **RFC 9110 §15.4.8 (307) & §15.4.9 (308):** Strictly preserves original method and replays buffered request body on **same-origin only**; cross-origin state-changing/body redirects are blocked; non-replayable streams fail closed (`STREAM_BODY_NOT_REPLAYABLE`).
5. **Cross-Origin Safe Methods (`GET` / bodyless `HEAD`) & mTLS Isolation:** Bodyless `GET` and `HEAD` may follow cross-origin `301/302/303/307/308` (up to max **5 hops** per SyncPricer policy, with cycle detection) ONLY after passing 8-step DNS/SSRF validation, applying `CROSS_ORIGIN_ALLOWED_HEADERS` allowlist filtering, stripping URL/query credentials, and strictly withholding client mTLS certs (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED` unless explicitly configured).

| Row # | Initial Method | Status | Same-Origin Result Method & Body | Cross-Origin Outcome | Headers & Security Handling |
| :---: | :--- | :---: | :--- | :--- | :--- |
| **1–3** | `GET` | **301, 302, 303** | `GET`, no body | Allowed if SSRF/DNS pass | Cross-origin applies safe header allowlist |
| **4–5** | `GET` | **307, 308** | `GET`, no body | Allowed (bodyless GET only) | Cross-origin strips credentials & client certs |
| **6–10** | `HEAD` | **301, 302, 303, 307, 308** | **`HEAD` preserved** (never GET) | Allowed if bodyless & SSRF pass | RFC 9110 §15.4.4 preserves `HEAD`; mTLS withheld |
| **11–12** | `POST` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **13** | `POST` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **14–15** | `POST` | **307, 308** | **Preserve `POST`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **16–17** | `PUT` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **18** | `PUT` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **19–20** | `PUT` | **307, 308** | **Preserve `PUT`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **21–22** | `DELETE` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **23** | `DELETE` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **24–25** | `DELETE` | **307, 308** | **Preserve `DELETE`**, replay if body | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **26–27** | `PATCH` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **28** | `PATCH` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **29–30** | `PATCH` | **307, 308** | **Preserve `PATCH`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |

### 3.3 Secure mTLS Connection Pool HMAC Fingerprints & TLS Identity Verification (`TLS_PEM_v2` / RFC 9525 / RFC 5280)
- Pool isolation key: `${protocol}://${hostname}:${port}:${pinnedIp}:${storeId}:${tlsIdentityHmac}:${caTrustHash}:${tlsPolicyVersion}` with server-keyed HMAC-SHA256 over binary length-prefixed canonical payloads (`TLS_PEM_v2:` / `TLS_PFX_v1:` / `TLS_NONE_v1`), `maxCachedSessions: 0`, hardcoded `rejectUnauthorized: true`, zero JS `checkServerIdentity` overrides.
- **RFC 9525 Service Identity (obsoleting RFC 6125):** Mandatory SAN (`dNSName` / `iPAddress`), zero Common Name fallback, strict leftmost wildcard rules, PFS cipher suites only (`TLS_AES_256_GCM_SHA384`, `TLS_CHACHA20_POLY1305_SHA256`, `TLS_AES_128_GCM_SHA256`, `ECDHE-RSA-AES256-GCM-SHA384`, `ECDHE-ECDSA-AES256-GCM-SHA384`), Key Usage `digitalSignature` + EKU `id-kp-serverAuth`, max 5 intermediates.
- **OCSP / AIA / CRL 13 SSRF Controls & 13-Condition Fail-Closed Matrix:** HTTP-only revocation fetch (`maxRedirects = 0`, 2s/5s timeouts, 64 KB OCSP / 1 MB CRL ceilings, MIME validation, RFC 6890 blocking + socket IP pinning, cache caps 1h/6h); definitive `revoked` or invalid signature fails immediately without fallback; indeterminate fails closed (`CERTIFICATE_REVOCATION_INDETERMINATE`).

### 3.4 Seven-Counter Payload Accounting & Concurrent Worker Memory Ceilings
1. `Payload_App_Outbound_Serialized` (64 KB single / 4 MB batch), 2. `Payload_Entity_Outbound_Compressed` (4 MB), 3. `Telemetry_Socket_Wire` (telemetry only), 4. `Payload_Entity_Inbound_Compressed` (10 MB), 5. `Payload_Entity_Inbound_Decompressed` (10 MB + 100:1 bomb defense after >= 64 KB compressed input), 6. `Payload_Batch_Item_Serialized` (64 KB/item), 7. `Buffer_Stream_Accumulation_Max` (10 MB inbound & outbound). **Worker Memory Bound (Assumption pending Decision D):** 14 MB max HTTP buffer payload footprint under Decision D.1 sequential; 70 MB under Decision D.3 (max 5 concurrent $\times$ 14 MB).

---

## 4. Pure AST Outbound Payload Template Engine
- Restricted pure Liquid-like AST parser (no `eval`, `Function`, `vm`, `require`; blocks `__proto__`, `constructor`, `prototype`).
- Execution budgets: max AST depth $<= 5$, max node visits $<= 1,000$, max UTF-8 output $<= 64$ KB.
- 15-field storefront DTO allowlist + recursive purge of confidential cost fields (`cost`, `margin`, `wholesalePrice`, `supplierId`, `markup`).

---

## 5. Secret Vault Cryptographic Contract & Exact AADv1 Grammar
- AES-256-GCM with 96-bit random IVs, 128-bit tags, NIST SP 800-38D $2^{20}$ (1,048,576) encryption ceiling per key version.
- Grammar: `AADv1:<eLen>:<envelopeVersion>:<kLen>:<keyVersion>:<tLen>:<tenantId>:<sLen>:<storeId>:<stLen>:<secretType>`; null `storeId` serialized as `:sLen:-1:stLen:<secretType>` (0 value bytes).
- Dual canonical invariants: `serialize(parse(inputBytes)) === inputBytes` and `serialize(parse(serialize(x))) === serialize(x)`.

| Vector | Length (UTF-8 Bytes) | Canonical String | SHA-256 Digest |
| :---: | :---: | :--- | :--- |
| **AAD-1** | 104 | `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key` | `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60` |
| **AAD-2** | 110 | `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token` | `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066` |
| **AAD-3** | 75 | `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:-1:14:webhook_secret` | `3928d9b979446a152d9e4972a1f1a148221dab2b1f5e3eaec162f6eb9979aecd` |
| **AAD-4** | 117 | `AADv1:2:v1:1:3:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:19:clé_d’accès_€` | `2b8ce5f621ed143b61f9f26fe691f07c1f37b10d77c3e30cc53f2672ac0be137` |

---

## 6. Comprehensive PostgreSQL Security Model & Retention Purge (Revision 6.30 Reconciled)

### 8.1 PostgreSQL Engine Version, Prepared Transactions & PgBouncer Transaction Pooling
- **Target Engine:** PostgreSQL 14+ (`xid8`, `pg_current_xact_id()`, `pg_current_xact_id_if_assigned()`, `pg_xact_status(xid8)` native signatures). Isolated SQL DDL & adversarial tests executed in **PostgreSQL 18.6 WASM (PGlite 0.5.16)** with `pgcrypto`.
- **`max_prepared_transactions = 0` Mandate & Elimination of `xid8 -> xid` Narrowing:** Prepared two-phase transactions (`PREPARE TRANSACTION`) are strictly forbidden because `pg_prepared_xacts.transaction` is `xid` (32-bit) whereas active context binding uses `xid8` (64-bit). Rather than introducing unsafe wraparound narrowing casts, SyncPricer requires `max_prepared_transactions = 0` (`postmaster` startup parameter) enforced via three layers:
  1. **Startup / Pool Initialization Assertion:** API and worker DB pools assert `SELECT current_setting('max_prepared_transactions')::integer = 0` before accepting traffic (fail closed on mismatch).
  2. **In-Database Fail-Closed Pruning Guard:** `security_admin.prune_abandoned_tenant_contexts()` asserts `current_setting('max_prepared_transactions')::integer = 0` (`SQLSTATE 55000`) prior to deleting committed/aborted rows.
  3. **Continuous Health Monitoring:** Production health checks alert immediately if `pg_settings WHERE name = 'max_prepared_transactions'` deviates from `0`.
- **PgBouncer Transaction Mode (`pool_mode = transaction`) vs Session Pooling:**
  - In PgBouncer transaction mode, `server_reset_query` is **NOT** executed between transactions. SyncPricer does **NOT** rely on `DISCARD TEMP`, `RESET ALL`, or session GUCs for tenant isolation. Every query checks `security_admin.active_tenant_transactions WHERE xact_id = pg_current_xact_id_if_assigned()`; when Transaction A finishes (`COMMIT`/`ROLLBACK`), Transaction B receives a brand-new 64-bit `xid8` and cannot inherit Transaction A's context even on the exact same physical backend connection.
  - Session pooling (dedicated client mode) still executes `DISCARD ALL` on checkout/checkin and destroys errored connections via `client.release(err)`.

### 8.2 Two-Phase Cryptographic Claim Lifecycle (No Direct Runtime DML)
1. **Phase 1 (`syncpricer_auth_service`, autocommit):** Calls `security_admin.consume_sta_token(p_sta_token, p_request_id)` (`SECURITY DEFINER`). Direct `INSERT/UPDATE/DELETE/SELECT` on `security_admin.nonce_tombstones` is revoked from all runtime roles.
   - **STA v2 13-Field Pipe-Delimited Grammar:** `STA|v2|<key_id>|<tenant_id>|<subject>|<cluster>|<db>|<op_class>|<sorted_csv_scopes>|<issued_at>|<expires_at>|<nonce>|<sig_hex>`. Pipe (`|`) delimiter prevents collisions with colons in permission scopes (e.g., `price:write`). Rejects control/whitespace characters (`[[:cntrl:][:space:]]`) and non-13-part envelopes; scopes must be strictly sorted/deduplicated in UTF-8 byte order; wildcards and `'admin'` are rejected; `retention:purge` is valid ONLY with `op_class = 'retention_purge'`.
   - **12-Point Contract:** Format/regex -> allowlist & canonical sort -> operation class match -> key lookup by `key_id` enforcing positive state check (`activated_at <= clock_timestamp()` AND (`status = 'active'` OR (`status = 'retiring'` AND `retire_after IS NOT NULL` AND `clock_timestamp() <= retire_after`)), backed by table constraint `chk_sta_key_retire_deadline`) -> constant-time HMAC-SHA256 (`constant_time_bytea_equals`) -> cluster match -> `current_database()` match -> clock window (`±5s` future skew `STA_CLOCK_SKEW_FUTURE`, max age `<= 305s` from `issued_at` `STA_MAX_AGE_EXCEEDED`, expiry `STA_TOKEN_EXPIRED`, TTL `1..300s` `STA_INVALID_TTL_BOUNDS`) -> 256-bit `gen_random_bytes(32)` secret generation -> permanent append-only tombstone insert enforcing unique `nonce` (`STA_NONCE_ALREADY_CONSUMED`) & unique `request_id` (`STA_REQUEST_ID_ALREADY_USED`, `activated_xact_id NULL`, protected by `BEFORE UPDATE OR DELETE` + `BEFORE TRUNCATE` trigger `fn_protect_nonce_tombstones`).
2. **Phase 2 (`syncpricer_app_user`, inside explicit `BEGIN ... COMMIT`):** Calls `security_admin.activate_tenant_context(p_claim_id, p_authorization_secret, p_required_scope DEFAULT NULL)` (`SECURITY DEFINER`). Direct DML on `security_admin.active_tenant_transactions` is revoked from `syncpricer_app_user`.
   - Verifies `SESSION_USER = 'syncpricer_app_user'`, asserts `xact_id` is not already active (`TENANT_SWITCHING_PROHIBITED`), locks tombstone `FOR UPDATE`, rejects `activated_xact_id IS NOT NULL` (`STA_CLAIM_ALREADY_ACTIVATED`), rejects `retention_purge` tokens (`STA_ROLE_OPERATION_MISMATCH`), enforces non-empty `granted_scopes` & optional `p_required_scope` (`STA_MISSING_REQUIRED_SCOPE`), verifies SHA-256 secret hash in constant time (`STA_PROOF_FAILED`), enforces strict claim expiry without skew grace (`STA_CLAIM_EXPIRED`), stamps `activated_xact_id = pg_current_xact_id()`, and inserts authoritative claims into `security_admin.active_tenant_transactions`. Even if Phase 2 rolls back, Phase 1's signed STA nonce remains permanently consumed in `nonce_tombstones`.
3. **Retention Purge (`syncpricer_retention_worker`) & Governance Boundary:** Calls `public.purge_tenant_data_atomic(p_claim_id, p_authorization_secret, p_older_than, p_batch_limit DEFAULT 1000)` (`SECURITY DEFINER`). Strictly rejects out-of-range `p_batch_limit` outside `1..5000` (`RETENTION_INVALID_BATCH_LIMIT`, no silent clamping); derives `tenant_id` exclusively from the single-use `retention_purge` claim (zero caller `p_tenant_id`, zero GUC trust); validates `retention_policies.is_purge_authorized` and `operational_retention_days` under RLS; and deletes bounded batches via `WITH to_del AS (SELECT id ... LIMIT v_safe_limit FOR UPDATE SKIP LOCKED), deleted AS (DELETE FROM ... USING to_del d ...)` across `price_history`, `scrape_jobs`, and `sync_jobs`.
   - **Independent Owner Approval Boundary & Immutable Governance Audit (`public.retention_policies` & `public.system_audit_logs`):** Tenant administrators holding `retention:admin` can ONLY `INSERT (tenant_id, operational_retention_days)` and `UPDATE (operational_retention_days, updated_at)` (>= 14 days). `is_purge_authorized`, `authorized_by`, and `authorized_at` are column-revoked from `syncpricer_app_user`, enforced immutable by `protect_retention_authorization()`, and validated by bidirectional `chk_retention_auth_metadata` (`is_purge_authorized = false` requires `authorized_by IS NULL AND authorized_at IS NULL`; `true` requires non-empty `authorized_by` and `authorized_at <= clock_timestamp()`). `security_admin.set_retention_purge_authorization(p_tenant_id, p_authorized, p_authorized_by)` requires non-empty `p_authorized_by` on **both** grant and revocation, records authenticated `SESSION_USER` (`actor_role`) + prior state, and appends immutable `RETENTION_PURGE_AUTHORIZATION_GRANTED` / `RETENTION_PURGE_AUTHORIZATION_REVOKED` events to `public.system_audit_logs` (protected by `BEFORE UPDATE OR DELETE OR TRUNCATE` trigger `trg_protect_system_audit_logs`).
   - **Governance Identity Model (Decision L — Provisional Default vs Preferred Proposal Pending Owner Approval):** Default Revision 6.30 DDL keeps **Decision L.2** (`SECURITY INVOKER` requiring self-hosted `rolsuper`) as provisional baseline without locking in unapproved architecture, while registering **Decision L.1** (`syncpricer_governance_admin` `NOLOGIN` + `SECURITY DEFINER` + `xid8`-bound `security_admin.active_retention_approvals` under `FORCE RLS`, working without `rolsuper` on RDS, Cloud SQL & self-hosted PostgreSQL) as the **Preferred Proposal** in a segregated block strictly `PENDING OWNER APPROVAL`. In Proposal L.1, PostgreSQL's `GRANT EXECUTE ... TO syncpricer_governance_admin` ACL enforces active role activation (either `INHERIT` operator login OR explicit `SET ROLE syncpricer_governance_admin` under `NOINHERIT`), while the internal `pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')` + runtime-role blocklist supports both modes while logging `SESSION_USER`. Real operator login sessions, `NOINHERIT`/`INHERIT` grants, and `SET ROLE` behavior remain required native PostgreSQL staging checks.

### 8.3 Five-Role Hardened Upgrade Contract, Comprehensive Legacy ACL Audit & Disabled `syncpricer_audit_reader`
Migration `004` does **not** rely solely on `CREATE ROLE IF NOT EXISTS` or `PUBLIC`-only revokes: on both fresh and pre-existing dirty legacy databases, it unconditionally executes `ALTER ROLE` across all five roles (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS`, exact `NOLOGIN`/`LOGIN` & `CONNECTION LIMIT`), fails closed (`ROLE_CONTRACT_VIOLATION`) on **both** unexpected outgoing (`m.member`) and reverse (`m.roleid`) memberships, revokes `CREATE ON DATABASE` from `PUBLIC` and `ALL ON DATABASE` from all five roles, sweeps `ALL TABLES`, `ALL SEQUENCES`, and `ALL FUNCTIONS` across `public` & `security_admin` (re-granting execute ONLY on `hmac`, `digest`, and `gen_random_bytes` to `syncpricer_schema_owner`), fails closed (`LEGACY_SCHEMA_CONTRACT_VIOLATION`) on unexpected custom schemas, and then executes a **comprehensive fail-closed catalog ACL audit (`LEGACY_ACL_CONTRACT_VIOLATION`)** across `pg_database.datacl`, `pg_namespace.nspacl`, `pg_class.relacl`, `pg_proc.proacl`, and `pg_default_acl.defaclacl` so any residual direct grant to `PUBLIC` or any arbitrary pre-existing role—including legacy default privileges for non-`PUBLIC` roles—halts migration immediately before asserting the final `pg_roles` state.

| Role Name | Connection Mode | Superuser / BypassRLS | Interactive Human Shell? | Schema & Object Privileges |
| :--- | :--- | :---: | :---: | :--- |
| `syncpricer_schema_owner` | `NOLOGIN NOINHERIT` | `NOSUPERUSER NOBYPASSRLS` | N/A (`NOLOGIN`) | Owns all schemas, tables, triggers, and `SECURITY DEFINER` functions. Holds explicit execute only on required `pgcrypto` primitives. Zero broad `USING (true)` RLS policies. |
| `syncpricer_auth_service` | `LOGIN NOINHERIT` (`CONN LIMIT 10`) | `NOSUPERUSER NOBYPASSRLS` | **No** (Non-interactive service account; short-lived IAM/mTLS auth; HBA host-restricted) | `USAGE` on `public, security_admin`; `EXECUTE` ONLY on `consume_sta_token` and `authenticate_user_lookup`. Zero direct table grants. |
| `syncpricer_app_user` | `LOGIN NOINHERIT` (`CONN LIMIT 100`) | `NOSUPERUSER NOBYPASSRLS` | **No** (Non-interactive PgBouncer pool account) | `USAGE` on `public, security_admin`; `EXECUTE` on `activate_tenant_context`, `end_tenant_transaction`, RLS helpers; granular table & column grants (excludes `users.password_hash`, `products.id/tenant_id/sku/created_at`, and `retention_policies.is_purge_authorized/authorized_by/authorized_at`). Zero direct DML on `security_admin.*` or `DELETE` on history/logs. |
| `syncpricer_retention_worker` | `LOGIN NOINHERIT` (`CONN LIMIT 5`) | `NOSUPERUSER NOBYPASSRLS` | **No** (Non-interactive batch service account) | `USAGE` on `public, security_admin`; `EXECUTE` ONLY on `purge_tenant_data_atomic`, `prune_abandoned_tenant_contexts`, `get_retention_purge_tenant_id`. **Zero** direct `DELETE/SELECT/UPDATE/INSERT` on tenant tables or `retention_policies`. |
| `syncpricer_audit_reader` | **`NOLOGIN NOINHERIT`** | `NOSUPERUSER NOBYPASSRLS` | **No** (`NOLOGIN` pending Decision E) | **ZERO** schema `USAGE`, **ZERO** table grants, **ZERO** active RLS policies in default DDL. Activation proposal segregated in commented block pending Owner approval under Decision E. |

*Clarification on Service `LOGIN` vs Interactive Human Shells:* Service accounts (`auth_service`, `app_user`, `retention_worker`) carry PostgreSQL `LOGIN` attribute strictly so backend application pods/poolers can establish TLS/mTLS DB connections via rotated secrets manager credentials; host-based auth (`pg_hba.conf`), bastion segmentation, and organizational policy strictly prohibit interactive human shell / ad-hoc `psql` logins under any runtime role.

### 8.4 Global `public.users` vs Tenant-Scoped `tenant_memberships`, Granular Policies & Column Trigger
- **Schema Alignment (`NEW-SAAS/packages/database/src/schema.sql`):** `public.users` stores global identity records (`id, email, password_hash, first_name, last_name, is_email_verified, created_at`) linked to tenants via `public.tenant_memberships (tenant_id, user_id, role, is_active)`. Note: Stage 1–3.2 `schema.sql` currently lacks RLS/column-restrictions on `users` and `tenant_memberships`; Phase 3.3 migration specifies both:
  1. **Pre-Tenant Auth Lookup (`syncpricer_auth_service`):** Calls `security_admin.authenticate_user_lookup(p_email)`, which records the single normalized lookup email in `security_admin.active_auth_lookups` for the current `xid8`, evaluates `users_auth_lookup_owner` (`lower(email) = get_auth_lookup_email()`) and `memberships_auth_lookup_owner`, deletes the lookup record, and returns `password_hash` + active memberships ONLY to `syncpricer_auth_service`. Zero `USING (true)` policies needed!
  2. **Tenant-Scoped Runtime User Reads (`syncpricer_app_user`):** Granted **column-level** `SELECT (id, email, first_name, last_name, is_email_verified, created_at) ON public.users` (`password_hash` physically inaccessible -> SQLSTATE `42501`) + RLS requiring `has_current_scope('user:read') AND EXISTS (... FROM tenant_memberships WHERE tenant_id = get_current_tenant_id() AND is_active)`. Direct `INSERT/UPDATE/DELETE` on `public.users` is revoked from `syncpricer_app_user`; membership changes go through `public.tenant_memberships` (`user:read` / `user:admin`).
- **Strictly Separated Command Policies & Value-Based `BEFORE INSERT OR UPDATE` Column Trigger on `public.products`:** Zero `FOR ALL` policies exist. On `public.products`, `syncpricer_app_user` holds `SELECT`, `INSERT` (`product:create`), `DELETE` (`product:delete`), and column-level `UPDATE (retail_price, cost_price, compare_at_price, currency, stock_quantity, stock_status, name, description, is_active, updated_at)` protected by `BEFORE INSERT OR UPDATE` trigger `security_admin.enforce_product_column_scopes()`:
  - **On `INSERT` (Locked-In Value-Based Contract):** `product:create` alone permits catalog shell inserts whose post-default `NEW` row matches database defaults (`retail_price = 0.00`, `cost_price = 0.00`, `compare_at_price IS NULL`, `currency = 'USD'`, `stock_quantity = 0`, `stock_status = 'in_stock'`). Initializing non-default price fields requires `price:write` (`INSUFFICIENT_SCOPE: Price column initialization requires price:write`); initializing non-default stock fields requires `stock:write` (`INSUFFICIENT_SCOPE: Stock column initialization requires stock:write`). Explicit caller literals equal to defaults are permitted under this value-based contract because PostgreSQL `BEFORE INSERT` triggers evaluate `NEW` after defaults are applied; no `SECURITY DEFINER` wrapper RPC is introduced unless the Owner explicitly requires forbidding caller-supplied default literals. Cross-tenant `INSERT` is blocked by RLS `WITH CHECK`.
  - **On `UPDATE`:** `price:write` allows changing `retail_price`, `cost_price`, `compare_at_price`, `currency`, `updated_at` ONLY.
  - `stock:write` allows changing `stock_quantity`, `stock_status`, `updated_at` ONLY; changing `retail_price`, `cost_price`, `compare_at_price`, or `currency` without `price:write` fails (`INSUFFICIENT_SCOPE: Price column mutation requires price:write`).
  - Changing `stock_quantity` / `stock_status` without `stock:write` fails (`INSUFFICIENT_SCOPE: Stock column mutation requires stock:write`).
  - Changing `name` / `description` / `is_active` without `product:update` fails (`INSUFFICIENT_SCOPE: Product metadata mutation requires product:update`).
  - Changing `id` / `tenant_id` / `sku` / `created_at` fails at privilege check (`42501`).

### 8.5 Complete 17-Table DDL Inventory & Reconciliation with Stage 1–3.2 `schema.sql`
The executable Revision 6.29 default security DDL defines **17 tables** (covering all 13 core domain/operational tables in `public` plus 4 internal control tables in `security_admin`; Decision L.1 proposal additionally drafts `security_admin.active_retention_approvals` pending Owner approval):
- **`security_admin` (4 default internal control tables):** `sta_signing_keys`, `nonce_tombstones`, `active_tenant_transactions`, `active_auth_lookups`. *(Plus segregated Proposal L.1 `active_retention_approvals`, pending approval.)*
- **`public` (13 core multi-tenant/operational tables):** `tenants`, `users`, `tenant_memberships`, `stores`, `products`, `price_history`, `competitor_urls`, `scrape_jobs`, `sync_jobs`, `store_field_mappings`, `audit_logs`, `system_audit_logs`, `retention_policies`.
- **Stage 1–3.2 Existing `schema.sql` Migration Note:** Nine additional tables present in baseline `packages/database/src/schema.sql` (`product_categories`, `product_brands`, `import_batches`, `import_batch_rows`, `import_snapshots`, `api_keys`, `product_store_mappings`, `webhook_subscriptions`, `webhook_deliveries`) currently use `current_setting('app.current_tenant_id', true)` in `schema.sql`; upon Phase 3.3 implementation authorization, migration `004` will upgrade all nine to `security_admin.get_current_tenant_id()` + granular command policies (and add Decision A.1 `store_endpoint_configurations` or Decision A.2 `stores.endpoint_config` per Owner decision).

### 8.6 Authoritative Verified SQL Schema, Functions, Grants & RLS DDL (Default Decision L.2)
```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS security_admin;

-- 1. ROLES (Hardened Idempotent Create + Attribute Reconciliation + Membership Fail-Closed)
DO $$
DECLARE
    v_bad_member RECORD;
    v_bad_role RECORD;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_schema_owner') THEN
        CREATE ROLE syncpricer_schema_owner WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_schema_owner WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_auth_service') THEN
        CREATE ROLE syncpricer_auth_service WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
    END IF;
    ALTER ROLE syncpricer_auth_service WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_app_user') THEN
        CREATE ROLE syncpricer_app_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 100;
    END IF;
    ALTER ROLE syncpricer_app_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 100;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_retention_worker') THEN
        CREATE ROLE syncpricer_retention_worker WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;
    END IF;
    ALTER ROLE syncpricer_retention_worker WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_audit_reader') THEN
        CREATE ROLE syncpricer_audit_reader WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_audit_reader WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

    -- Fail closed if any managed role holds unexpected membership OR has unexpected members granted into it
    SELECT r.rolname AS member_role, g.rolname AS parent_role
    INTO v_bad_member
    FROM pg_auth_members m
    JOIN pg_roles r ON r.oid = m.member
    JOIN pg_roles g ON g.oid = m.roleid
    WHERE r.rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    OR g.rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Unexpected role membership (% -> %)',
            v_bad_member.member_role, v_bad_member.parent_role
            USING ERRCODE = '42501';
    END IF;

    -- Post-reconciliation contract verification across all 5 managed roles
    SELECT rolname INTO v_bad_role
    FROM pg_roles
    WHERE rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    AND (
        rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls
        OR (rolname IN ('syncpricer_schema_owner', 'syncpricer_audit_reader') AND rolcanlogin)
        OR (rolname IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker') AND NOT rolcanlogin)
        OR (rolname = 'syncpricer_auth_service' AND rolconnlimit <> 10)
        OR (rolname = 'syncpricer_app_user' AND rolconnlimit <> 100)
        OR (rolname = 'syncpricer_retention_worker' AND rolconnlimit <> 5)
    )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Post-hardening check failed for role %', v_bad_role.rolname
            USING ERRCODE = '42501';
    END IF;
END $$;

-- 1b. DATABASE, SCHEMA & LEGACY OBJECT PRIVS SWEEP (Fail-Closed on Unexpected Custom Schemas)
DO $$
DECLARE
    v_db_name text := current_database();
    v_unexpected_schema text;
BEGIN
    EXECUTE format(
        'REVOKE CREATE ON DATABASE %I FROM PUBLIC',
        v_db_name
    );
    EXECUTE format(
        'REVOKE ALL ON DATABASE %I FROM syncpricer_schema_owner, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader',
        v_db_name
    );

    SELECT nspname INTO v_unexpected_schema
    FROM pg_namespace
    WHERE nspname NOT IN ('public', 'security_admin', 'pg_catalog', 'information_schema')
      AND nspname NOT LIKE 'pg\_%' ESCAPE '\'
    ORDER BY nspname
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_SCHEMA_CONTRACT_VIOLATION: Unexpected custom schema % must be audited and remediated before Phase 3.3 rollout',
            v_unexpected_schema
            USING ERRCODE = '42501';
    END IF;
END $$;

REVOKE ALL ON SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT EXECUTE ON FUNCTION public.hmac(bytea, bytea, text), public.digest(bytea, text), public.gen_random_bytes(integer) TO syncpricer_schema_owner;
GRANT USAGE ON SCHEMA public TO syncpricer_app_user, syncpricer_retention_worker, syncpricer_auth_service, syncpricer_schema_owner;
GRANT USAGE ON SCHEMA security_admin TO syncpricer_app_user, syncpricer_retention_worker, syncpricer_auth_service, syncpricer_schema_owner;
GRANT ALL ON SCHEMA public, security_admin TO syncpricer_schema_owner;

ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON FUNCTIONS FROM PUBLIC;

-- 1c. FAIL-CLOSED RESIDUAL ACL AUDIT (Database, Schemas, Tables/Sequences, Functions & Default Privileges)
DO $$
DECLARE
    v_bad_acl RECORD;
BEGIN
    -- Database ACL: disallow PUBLIC CREATE and any non-owner direct database grantee
    SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_database d
    CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) a
    WHERE d.datname = current_database()
      AND (
          (a.grantee = 0 AND a.privilege_type NOT IN ('CONNECT', 'TEMPORARY'))
          OR (a.grantee <> 0 AND a.grantee <> d.datdba)
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Database % has unexpected ACL grant (% on %) to %',
            current_database(), v_bad_acl.privilege_type, 'DATABASE', v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Schema ACL (public, security_admin): disallow PUBLIC, arbitrary grantees, audit_reader, or CREATE on runtime roles
    SELECT n.nspname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_namespace n
    CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND (
          a.grantee = 0
          OR (
              pg_get_userbyid(a.grantee) NOT IN (
                  'syncpricer_schema_owner', 'syncpricer_auth_service',
                  'syncpricer_app_user', 'syncpricer_retention_worker'
              )
              AND a.grantee <> n.nspowner
              AND pg_get_userbyid(a.grantee) <> 'pg_database_owner'
          )
          OR (
              pg_get_userbyid(a.grantee) IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker')
              AND a.privilege_type <> 'USAGE'
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Schema % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Relation & Sequence ACL (public, security_admin): fail closed on PUBLIC or any non-owner residual grantee
    SELECT n.nspname || '.' || c.relname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault(CASE WHEN c.relkind = 'S' THEN 's'::"char" ELSE 'r'::"char" END, c.relowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')
      AND (
          a.grantee = 0
          OR (a.grantee <> c.relowner AND pg_get_userbyid(a.grantee) <> 'syncpricer_schema_owner')
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Object % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Function & Procedure ACL (public, security_admin): fail closed on PUBLIC or any residual grantee (except pgcrypto owner grants)
    SELECT n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND (
          a.grantee = 0
          OR (
              a.grantee <> p.proowner
              AND NOT (
                  pg_get_userbyid(a.grantee) = 'syncpricer_schema_owner'
                  AND n.nspname = 'public'
                  AND p.proname IN ('hmac', 'digest', 'gen_random_bytes')
              )
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Routine % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Default Privileges ACL (pg_default_acl): fail closed on any non-grantor entry (PUBLIC or any role across tables/sequences/functions/types)
    SELECT COALESCE(n.nspname, '<GLOBAL>') || ' [for=' || pg_get_userbyid(d.defaclrole) || ', type=' || d.defaclobjtype::text || ']' AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE (d.defaclnamespace = 0 OR n.nspname IN ('public', 'security_admin'))
      AND a.grantee <> d.defaclrole
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Residual default privilege in % (% granted to %)',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;
END $$;

-- 2. SECURITY_ADMIN INFRASTRUCTURE TABLES
CREATE TABLE security_admin.sta_signing_keys (
    key_id text PRIMARY KEY,
    key_secret bytea NOT NULL,
    algorithm text NOT NULL DEFAULT 'sha256',
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retiring', 'retired')),
    activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    retire_after timestamptz,
    retired_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT chk_sta_key_retire_deadline CHECK (status <> 'retiring' OR retire_after IS NOT NULL)
);
ALTER TABLE security_admin.sta_signing_keys OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.sta_signing_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.sta_signing_keys FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.sta_signing_keys FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT ON TABLE security_admin.sta_signing_keys TO syncpricer_schema_owner;
CREATE POLICY sta_keys_owner_select ON security_admin.sta_signing_keys FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service');

CREATE TABLE security_admin.nonce_tombstones (
    nonce text PRIMARY KEY,
    claim_id uuid UNIQUE NOT NULL,
    request_id uuid UNIQUE NOT NULL,
    key_id text NOT NULL,
    tenant_id uuid NOT NULL,
    worker_subject text NOT NULL,
    operation_class text NOT NULL CHECK (operation_class IN ('app_transaction', 'background_job', 'retention_purge')),
    granted_scopes text[] NOT NULL,
    token_hash text NOT NULL,
    secret_hash bytea NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    activated_xact_id xid8 UNIQUE,
    activated_at timestamptz
);
ALTER TABLE security_admin.nonce_tombstones OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.nonce_tombstones ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.nonce_tombstones FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.nonce_tombstones FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE ON TABLE security_admin.nonce_tombstones TO syncpricer_schema_owner;
CREATE POLICY tombstones_owner_select ON security_admin.nonce_tombstones FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker'));
CREATE POLICY tombstones_owner_insert ON security_admin.nonce_tombstones FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER = 'syncpricer_auth_service');
CREATE POLICY tombstones_owner_update ON security_admin.nonce_tombstones FOR UPDATE TO syncpricer_schema_owner
    USING (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker'))
    WITH CHECK (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker') AND activated_xact_id IS NOT NULL);

CREATE OR REPLACE FUNCTION security_admin.fn_protect_nonce_tombstones()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
        RAISE EXCEPTION 'TOMBSTONE_DELETION_PROHIBITED: security_admin.nonce_tombstones is permanently append-only'
            USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' THEN
        IF OLD.activated_xact_id IS NOT NULL OR OLD.activated_at IS NOT NULL THEN
            RAISE EXCEPTION 'TOMBSTONE_ALREADY_ACTIVATED: Single-use activation fields are immutable once stamped'
                USING ERRCODE = '42501';
        END IF;
        IF NEW.nonce IS DISTINCT FROM OLD.nonce
           OR NEW.claim_id IS DISTINCT FROM OLD.claim_id
           OR NEW.request_id IS DISTINCT FROM OLD.request_id
           OR NEW.key_id IS DISTINCT FROM OLD.key_id
           OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
           OR NEW.worker_subject IS DISTINCT FROM OLD.worker_subject
           OR NEW.operation_class IS DISTINCT FROM OLD.operation_class
           OR NEW.granted_scopes IS DISTINCT FROM OLD.granted_scopes
           OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
           OR NEW.secret_hash IS DISTINCT FROM OLD.secret_hash
           OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
           OR NEW.consumed_at IS DISTINCT FROM OLD.consumed_at
           OR NEW.activated_xact_id IS NULL
           OR NEW.activated_at IS NULL THEN
            RAISE EXCEPTION 'TOMBSTONE_TAMPERING_PROHIBITED: Immutable tombstone claim attributes cannot be altered'
                USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.fn_protect_nonce_tombstones() OWNER TO syncpricer_schema_owner;
CREATE TRIGGER trg_protect_tombstones_dml BEFORE UPDATE OR DELETE ON security_admin.nonce_tombstones
    FOR EACH ROW EXECUTE FUNCTION security_admin.fn_protect_nonce_tombstones();
CREATE TRIGGER trg_protect_tombstones_truncate BEFORE TRUNCATE ON security_admin.nonce_tombstones
    FOR EACH STATEMENT EXECUTE FUNCTION security_admin.fn_protect_nonce_tombstones();

CREATE UNLOGGED TABLE security_admin.active_tenant_transactions (
    xact_id xid8 PRIMARY KEY,
    claim_id uuid UNIQUE NOT NULL,
    backend_pid integer NOT NULL,
    tenant_id uuid NOT NULL,
    worker_subject text NOT NULL,
    operation_class text NOT NULL CHECK (operation_class IN ('app_transaction', 'background_job', 'retention_purge')),
    granted_scopes text[] NOT NULL,
    registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL
);
ALTER TABLE security_admin.active_tenant_transactions OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_tenant_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_tenant_transactions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_tenant_transactions FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE security_admin.active_tenant_transactions TO syncpricer_schema_owner;
CREATE POLICY active_tx_owner_select ON security_admin.active_tenant_transactions FOR SELECT TO syncpricer_schema_owner
    USING (xact_id = pg_current_xact_id_if_assigned() OR (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0));
CREATE POLICY active_tx_owner_insert ON security_admin.active_tenant_transactions FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker') AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY active_tx_owner_update_lock ON security_admin.active_tenant_transactions FOR UPDATE TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0)
    WITH CHECK (false);
CREATE POLICY active_tx_owner_delete ON security_admin.active_tenant_transactions FOR DELETE TO syncpricer_schema_owner
    USING ((SESSION_USER = 'syncpricer_app_user' AND xact_id = pg_current_xact_id_if_assigned()) OR (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0));

CREATE UNLOGGED TABLE security_admin.active_auth_lookups (
    xact_id xid8 PRIMARY KEY,
    backend_pid integer NOT NULL,
    normalized_email text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_auth_lookups OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_auth_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_auth_lookups FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_auth_lookups FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, DELETE ON TABLE security_admin.active_auth_lookups TO syncpricer_schema_owner;
CREATE POLICY auth_lookup_owner_select ON security_admin.active_auth_lookups FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY auth_lookup_owner_insert ON security_admin.active_auth_lookups FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY auth_lookup_owner_delete ON security_admin.active_auth_lookups FOR DELETE TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());

-- 3. CORE HELPER & CRYPTO FUNCTIONS
CREATE OR REPLACE FUNCTION security_admin.constant_time_bytea_equals(p_a bytea, p_b bytea)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE STRICT
SET search_path = pg_catalog
AS $$
DECLARE
    v_len integer;
    v_diff integer := 0;
    i integer;
BEGIN
    v_len := octet_length(p_a);
    IF v_len <> octet_length(p_b) THEN
        RETURN false;
    END IF;
    FOR i IN 0 .. (v_len - 1) LOOP
        v_diff := v_diff | (get_byte(p_a, i) # get_byte(p_b, i));
    END LOOP;
    RETURN v_diff = 0;
END;
$$;
ALTER FUNCTION security_admin.constant_time_bytea_equals(bytea, bytea) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.constant_time_bytea_equals(bytea, bytea) FROM PUBLIC;

CREATE OR REPLACE FUNCTION security_admin.get_current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT tenant_id
    FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND operation_class IN ('app_transaction', 'background_job')
      AND expires_at >= clock_timestamp();
$$;
ALTER FUNCTION security_admin.get_current_tenant_id() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_current_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_current_tenant_id() TO syncpricer_app_user, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.has_current_scope(p_scope text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM security_admin.active_tenant_transactions
        WHERE xact_id = pg_current_xact_id_if_assigned()
          AND operation_class IN ('app_transaction', 'background_job')
          AND expires_at >= clock_timestamp()
          AND p_scope = ANY(granted_scopes)
    );
$$;
ALTER FUNCTION security_admin.has_current_scope(text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.has_current_scope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.has_current_scope(text) TO syncpricer_app_user, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.get_retention_purge_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT tenant_id
    FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND operation_class = 'retention_purge'
      AND 'retention:purge' = ANY(granted_scopes)
      AND expires_at >= clock_timestamp();
$$;
ALTER FUNCTION security_admin.get_retention_purge_tenant_id() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_retention_purge_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_retention_purge_tenant_id() TO syncpricer_retention_worker, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.get_auth_lookup_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT normalized_email
    FROM security_admin.active_auth_lookups
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND SESSION_USER = 'syncpricer_auth_service';
$$;
ALTER FUNCTION security_admin.get_auth_lookup_email() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_auth_lookup_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_auth_lookup_email() TO syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.authenticate_user_lookup(p_email text)
RETURNS TABLE (
    out_user_id uuid,
    out_email text,
    out_password_hash text,
    out_is_email_verified boolean,
    out_memberships jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_norm_email text;
    v_xact xid8;
    v_user RECORD;
    v_memberships jsonb;
BEGIN
    IF SESSION_USER <> 'syncpricer_auth_service' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot perform authentication lookup', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_email IS NULL OR btrim(p_email) = '' THEN
        RAISE EXCEPTION 'AUTH_INVALID_EMAIL' USING ERRCODE = '22023';
    END IF;

    v_norm_email := lower(btrim(p_email));
    v_xact := pg_current_xact_id();

    INSERT INTO security_admin.active_auth_lookups (xact_id, backend_pid, normalized_email)
    VALUES (v_xact, pg_backend_pid(), v_norm_email)
    ON CONFLICT (xact_id) DO UPDATE SET normalized_email = EXCLUDED.normalized_email;

    SELECT u.id, u.email::text, u.password_hash::text, u.is_email_verified
    INTO v_user
    FROM public.users u
    WHERE lower(u.email) = v_norm_email;

    IF FOUND THEN
        SELECT COALESCE(
            jsonb_agg(jsonb_build_object('tenant_id', tm.tenant_id, 'role', tm.role) ORDER BY tm.tenant_id),
            '[]'::jsonb
        )
        INTO v_memberships
        FROM public.tenant_memberships tm
        WHERE tm.user_id = v_user.id AND tm.is_active = true;
    END IF;

    DELETE FROM security_admin.active_auth_lookups WHERE xact_id = v_xact;

    IF v_user.id IS NOT NULL THEN
        RETURN QUERY SELECT v_user.id, v_user.email, v_user.password_hash, v_user.is_email_verified, v_memberships;
    END IF;
END;
$$;
ALTER FUNCTION security_admin.authenticate_user_lookup(text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.authenticate_user_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.authenticate_user_lookup(text) TO syncpricer_auth_service;

-- 4. PHASE 1: TOKEN CONSUMPTION & TOMBSTONE CREATION
CREATE OR REPLACE FUNCTION security_admin.consume_sta_token(
    p_sta_token text,
    p_request_id uuid
)
RETURNS TABLE (
    out_claim_id uuid,
    out_tenant_id uuid,
    out_scope text,
    out_authorization_secret bytea,
    out_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_parts text[];
    v_prefix text;
    v_version text;
    v_key_id text;
    v_tenant_id uuid;
    v_subject text;
    v_cluster text;
    v_db_name text;
    v_op_class text;
    v_scope_csv text;
    v_scopes text[];
    v_issued_at bigint;
    v_expires_at bigint;
    v_nonce text;
    v_received_sig text;
    v_payload text;
    v_key_rec RECORD;
    v_computed_sig bytea;
    v_received_sig_bytes bytea;
    v_claim_id uuid;
    v_auth_secret bytea;
    v_secret_hash bytea;
    v_token_hash text;
    v_constraint text;
    v_allowed_scopes text[] := ARRAY[
        'tenant:read', 'user:read', 'user:admin',
        'product:read', 'product:create', 'price:write', 'stock:write', 'product:update', 'product:delete',
        'store:read', 'store:write', 'mapping:read', 'mapping:manage',
        'competitor:read', 'competitor:write', 'job:read', 'job:manage',
        'audit:read', 'audit:write', 'retention:read', 'retention:admin', 'retention:purge'
    ];
    i integer;
BEGIN
    IF SESSION_USER <> 'syncpricer_auth_service' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % is not authorized to consume STA tokens', SESSION_USER
            USING ERRCODE = '42501';
    END IF;

    IF p_sta_token IS NULL OR p_request_id IS NULL THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Token and request_id are required' USING ERRCODE = '22023';
    END IF;
    IF p_sta_token ~ '[[:cntrl:][:space:]]' THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Control characters or whitespace prohibited' USING ERRCODE = '22023';
    END IF;

    -- Format: STA|v2|key_id|tenant_id|subject|cluster|db|op_class|scopes|issued_at|expires_at|nonce|sig_hex
    v_parts := string_to_array(p_sta_token, '|');
    IF array_length(v_parts, 1) IS DISTINCT FROM 13 THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Expected 13 pipe-delimited fields' USING ERRCODE = '22023';
    END IF;

    v_prefix       := v_parts[1];
    v_version      := v_parts[2];
    v_key_id       := v_parts[3];
    v_subject      := v_parts[5];
    v_cluster      := v_parts[6];
    v_db_name      := v_parts[7];
    v_op_class     := v_parts[8];
    v_scope_csv    := v_parts[9];
    v_nonce        := v_parts[12];
    v_received_sig := v_parts[13];

    IF v_prefix <> 'STA' OR v_version <> 'v2' THEN
        RAISE EXCEPTION 'STA_UNSUPPORTED_VERSION: Expected STA|v2' USING ERRCODE = '22023';
    END IF;
    IF v_key_id !~ '^[a-zA-Z0-9_-]{3,64}$' THEN
        RAISE EXCEPTION 'STA_MALFORMED_KEY_ID' USING ERRCODE = '22023';
    END IF;
    IF v_parts[4] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_TENANT_UUID' USING ERRCODE = '22023';
    END IF;
    v_tenant_id := v_parts[4]::uuid;
    IF v_subject !~ '^[a-zA-Z0-9_.:@-]{1,128}$' THEN
        RAISE EXCEPTION 'STA_INVALID_SUBJECT' USING ERRCODE = '22023';
    END IF;
    IF v_cluster !~ '^[a-zA-Z0-9._-]{1,64}$' THEN
        RAISE EXCEPTION 'STA_INVALID_CLUSTER_FIELD' USING ERRCODE = '22023';
    END IF;
    IF v_db_name !~ '^[a-zA-Z0-9_-]{1,63}$' THEN
        RAISE EXCEPTION 'STA_INVALID_DATABASE_FIELD' USING ERRCODE = '22023';
    END IF;
    IF v_nonce !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_NONCE' USING ERRCODE = '22023';
    END IF;
    IF v_parts[10] !~ '^[1-9][0-9]{8,12}$' OR v_parts[11] !~ '^[1-9][0-9]{8,12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_TIMESTAMPS' USING ERRCODE = '22023';
    END IF;
    v_issued_at := v_parts[10]::bigint;
    v_expires_at := v_parts[11]::bigint;
    IF v_expires_at <= v_issued_at OR (v_expires_at - v_issued_at) > 300 THEN
        RAISE EXCEPTION 'STA_INVALID_TTL_BOUNDS' USING ERRCODE = '22023';
    END IF;
    IF v_received_sig !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'STA_MALFORMED_SIGNATURE' USING ERRCODE = '28000';
    END IF;

    -- Signed bytes = exact UTF-8 representation prior to final '|sig_hex' (length - 65)
    v_payload := substring(p_sta_token FROM 1 FOR (char_length(p_sta_token) - 65));

    -- Scope canonicalization & allowlist validation
    IF v_scope_csv IS NULL OR v_scope_csv = '' THEN
        RAISE EXCEPTION 'STA_EMPTY_SCOPE' USING ERRCODE = '22023';
    END IF;
    v_scopes := string_to_array(v_scope_csv, ',');
    FOR i IN 1 .. array_length(v_scopes, 1) LOOP
        IF NOT (v_scopes[i] = ANY(v_allowed_scopes)) THEN
            RAISE EXCEPTION 'STA_PROHIBITED_SCOPE: %', v_scopes[i] USING ERRCODE = '42501';
        END IF;
        IF i > 1 AND NOT (convert_to(v_scopes[i-1], 'UTF8') < convert_to(v_scopes[i], 'UTF8')) THEN
            RAISE EXCEPTION 'STA_NON_CANONICAL_SCOPE: Scopes must be strictly sorted and deduplicated' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    -- Operation class binding check
    IF v_op_class = 'retention_purge' THEN
        IF v_scopes <> ARRAY['retention:purge'] THEN
            RAISE EXCEPTION 'STA_SCOPE_CLASS_MISMATCH: retention_purge may only hold retention:purge' USING ERRCODE = '42501';
        END IF;
    ELSIF v_op_class IN ('app_transaction', 'background_job') THEN
        IF 'retention:purge' = ANY(v_scopes) THEN
            RAISE EXCEPTION 'STA_SCOPE_CLASS_MISMATCH: operational tokens cannot carry retention:purge' USING ERRCODE = '42501';
        END IF;
    ELSE
        RAISE EXCEPTION 'STA_INVALID_OP_CLASS: %', v_op_class USING ERRCODE = '22023';
    END IF;

    -- Signing key retrieval with positive state & activation window checks
    SELECT key_secret, status, activated_at, retire_after INTO v_key_rec
    FROM security_admin.sta_signing_keys
    WHERE key_id = v_key_id;

    IF NOT FOUND
       OR v_key_rec.activated_at IS NULL
       OR v_key_rec.activated_at > clock_timestamp()
       OR NOT (
           v_key_rec.status = 'active'
           OR (
               v_key_rec.status = 'retiring'
               AND v_key_rec.retire_after IS NOT NULL
               AND clock_timestamp() <= v_key_rec.retire_after
           )
       ) THEN
        RAISE EXCEPTION 'UNKNOWN_OR_INACTIVE_AUTH_KEY: %', v_key_id USING ERRCODE = '28000';
    END IF;

    -- Constant-time HMAC-SHA256 verification
    v_computed_sig := hmac(convert_to(v_payload, 'UTF8'), v_key_rec.key_secret, 'sha256');
    v_received_sig_bytes := decode(v_received_sig, 'hex');
    IF NOT security_admin.constant_time_bytea_equals(v_computed_sig, v_received_sig_bytes) THEN
        RAISE EXCEPTION 'INVALID_STA_SIGNATURE' USING ERRCODE = '28000';
    END IF;

    -- Cluster, DB, and Timestamp checks AFTER cryptographic verification
    IF v_cluster <> 'sp-db-cluster-primary' THEN
        RAISE EXCEPTION 'TARGET_CLUSTER_MISMATCH: %', v_cluster USING ERRCODE = '28000';
    END IF;
    IF v_db_name <> current_database() THEN
        RAISE EXCEPTION 'TARGET_DATABASE_MISMATCH: % <> %', v_db_name, current_database() USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() < (to_timestamp(v_issued_at) - INTERVAL '5 seconds') THEN
        RAISE EXCEPTION 'STA_CLOCK_SKEW_FUTURE' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > (to_timestamp(v_issued_at) + INTERVAL '305 seconds') THEN
        RAISE EXCEPTION 'STA_MAX_AGE_EXCEEDED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > (to_timestamp(v_expires_at) + INTERVAL '5 seconds') THEN
        RAISE EXCEPTION 'STA_TOKEN_EXPIRED' USING ERRCODE = '28000';
    END IF;

    -- Generate 256-bit proof-of-possession secret & permanent tombstone
    v_claim_id := gen_random_uuid();
    v_auth_secret := gen_random_bytes(32);
    v_secret_hash := digest(v_auth_secret, 'sha256');
    v_token_hash := encode(digest(convert_to(p_sta_token, 'UTF8'), 'sha256'), 'hex');

    BEGIN
        INSERT INTO security_admin.nonce_tombstones (
            nonce, claim_id, request_id, key_id, tenant_id, worker_subject,
            operation_class, granted_scopes, token_hash, secret_hash, expires_at
        ) VALUES (
            v_nonce, v_claim_id, p_request_id, v_key_id, v_tenant_id, v_subject,
            v_op_class, v_scopes, v_token_hash, v_secret_hash, to_timestamp(v_expires_at)
        );
    EXCEPTION WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
        IF v_constraint LIKE '%request_id%' THEN
            RAISE EXCEPTION 'STA_REQUEST_ID_ALREADY_USED' USING ERRCODE = '23505';
        ELSE
            RAISE EXCEPTION 'STA_NONCE_ALREADY_CONSUMED' USING ERRCODE = '23505';
        END IF;
    END;

    RETURN QUERY SELECT v_claim_id, v_tenant_id, v_scope_csv, v_auth_secret, to_timestamp(v_expires_at);
END;
$$;
ALTER FUNCTION security_admin.consume_sta_token(text, uuid) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.consume_sta_token(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.consume_sta_token(text, uuid) TO syncpricer_auth_service;

-- 5. PHASE 2: CONTEXT ACTIVATION & LIFECYCLE
CREATE OR REPLACE FUNCTION security_admin.activate_tenant_context(
    p_claim_id uuid,
    p_authorization_secret bytea,
    p_required_scope text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_rec RECORD;
    v_current_xact xid8;
    v_secret_digest bytea;
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot activate tenant context', SESSION_USER
            USING ERRCODE = '42501';
    END IF;

    IF p_claim_id IS NULL OR p_authorization_secret IS NULL THEN
        RAISE EXCEPTION 'STA_INVALID_ACTIVATION_PARAMS' USING ERRCODE = '22023';
    END IF;

    v_current_xact := pg_current_xact_id();
    IF EXISTS (SELECT 1 FROM security_admin.active_tenant_transactions WHERE xact_id = v_current_xact) THEN
        RAISE EXCEPTION 'TENANT_SWITCHING_PROHIBITED' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_rec
    FROM security_admin.nonce_tombstones
    WHERE claim_id = p_claim_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'STA_CLAIM_NOT_FOUND' USING ERRCODE = '28000';
    END IF;
    IF v_rec.activated_xact_id IS NOT NULL THEN
        RAISE EXCEPTION 'STA_CLAIM_ALREADY_ACTIVATED' USING ERRCODE = '28000';
    END IF;
    IF v_rec.operation_class NOT IN ('app_transaction', 'background_job') THEN
        RAISE EXCEPTION 'STA_ROLE_OPERATION_MISMATCH' USING ERRCODE = '42501';
    END IF;
    IF array_length(v_rec.granted_scopes, 1) IS NULL OR array_length(v_rec.granted_scopes, 1) < 1 THEN
        RAISE EXCEPTION 'STA_EMPTY_SCOPE' USING ERRCODE = '22023';
    END IF;
    IF p_required_scope IS NOT NULL AND NOT (p_required_scope = ANY(v_rec.granted_scopes)) THEN
        RAISE EXCEPTION 'STA_MISSING_REQUIRED_SCOPE: Claim lacks required scope %', p_required_scope
            USING ERRCODE = '42501';
    END IF;

    v_secret_digest := digest(p_authorization_secret, 'sha256');
    IF NOT security_admin.constant_time_bytea_equals(v_secret_digest, v_rec.secret_hash) THEN
        RAISE EXCEPTION 'STA_PROOF_FAILED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > v_rec.expires_at THEN
        RAISE EXCEPTION 'STA_CLAIM_EXPIRED' USING ERRCODE = '28000';
    END IF;

    UPDATE security_admin.nonce_tombstones
    SET activated_xact_id = v_current_xact,
        activated_at = clock_timestamp()
    WHERE claim_id = p_claim_id;

    INSERT INTO security_admin.active_tenant_transactions (
        xact_id, claim_id, backend_pid, tenant_id, worker_subject, operation_class, granted_scopes, expires_at
    ) VALUES (
        v_current_xact, v_rec.claim_id, pg_backend_pid(), v_rec.tenant_id, v_rec.worker_subject,
        v_rec.operation_class, v_rec.granted_scopes, v_rec.expires_at
    );

    RETURN true;
END;
$$;
ALTER FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.end_tenant_transaction()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
BEGIN
    DELETE FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned();
END;
$$;
ALTER FUNCTION security_admin.end_tenant_transaction() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.end_tenant_transaction() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.end_tenant_transaction() TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.prune_abandoned_tenant_contexts()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
DECLARE
    v_pruned integer := 0;
BEGIN
    IF SESSION_USER <> 'syncpricer_retention_worker' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Unauthorized caller %', SESSION_USER USING ERRCODE = '42501';
    END IF;
    IF current_setting('max_prepared_transactions')::integer <> 0 THEN
        RAISE EXCEPTION 'PREPARED_TRANSACTIONS_ENABLED: Unsafe configuration, aborting pruning' USING ERRCODE = '55000';
    END IF;

    WITH dead AS (
        SELECT att.xact_id
        FROM security_admin.active_tenant_transactions att
        LEFT JOIN pg_stat_activity psa ON att.backend_pid = psa.pid
        WHERE (
            pg_xact_status(att.xact_id) IN ('committed', 'aborted')
            OR (
                pg_xact_status(att.xact_id) IS NULL
                AND psa.pid IS NULL
                AND att.registered_at < (clock_timestamp() - INTERVAL '24 hours')
            )
        )
        FOR UPDATE OF att SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM security_admin.active_tenant_transactions att
        USING dead d
        WHERE att.xact_id = d.xact_id
        RETURNING att.xact_id
    )
    SELECT count(*) INTO v_pruned FROM deleted;
    RETURN v_pruned;
END;
$$;
ALTER FUNCTION security_admin.prune_abandoned_tenant_contexts() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.prune_abandoned_tenant_contexts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.prune_abandoned_tenant_contexts() TO syncpricer_retention_worker;

-- 6. ALL TENANT & SECURITY TABLES UNDER FORCE ROW LEVEL SECURITY
CREATE TABLE public.tenants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug varchar(64) UNIQUE NOT NULL,
    name varchar(255) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.tenants OWNER TO syncpricer_schema_owner;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenants FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT ON public.tenants TO syncpricer_app_user, syncpricer_schema_owner;
CREATE POLICY tenants_select_app ON public.tenants FOR SELECT TO syncpricer_app_user
    USING (id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('tenant:read'));

CREATE TABLE public.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email varchar(255) UNIQUE NOT NULL,
    password_hash varchar(255) NOT NULL,
    first_name varchar(100),
    last_name varchar(100),
    is_email_verified boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.users OWNER TO syncpricer_schema_owner;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.users FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
-- Column-level SELECT on non-credential columns ONLY (password_hash excluded!)
GRANT SELECT (id, email, first_name, last_name, is_email_verified, created_at) ON public.users TO syncpricer_app_user;
GRANT SELECT, INSERT, UPDATE ON public.users TO syncpricer_schema_owner;

CREATE TABLE public.tenant_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('owner', 'admin', 'operator', 'viewer')),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, user_id)
);
ALTER TABLE public.tenant_memberships OWNER TO syncpricer_schema_owner;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenant_memberships FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_memberships TO syncpricer_app_user, syncpricer_schema_owner;

CREATE POLICY users_tenant_members_select ON public.users FOR SELECT TO syncpricer_app_user
    USING (
        security_admin.has_current_scope('user:read')
        AND EXISTS (
            SELECT 1 FROM public.tenant_memberships tm
            WHERE tm.user_id = users.id
              AND tm.tenant_id = security_admin.get_current_tenant_id()
              AND tm.is_active = true
        )
    );
-- Narrow, transaction-scoped global auth lookup policy ONLY for active lookup email (zero USING (true))
CREATE POLICY users_auth_lookup_owner ON public.users FOR SELECT TO syncpricer_schema_owner
    USING (lower(email) = security_admin.get_auth_lookup_email());

CREATE POLICY memberships_select ON public.tenant_memberships FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:read'));
CREATE POLICY memberships_insert ON public.tenant_memberships FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_update ON public.tenant_memberships FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_delete ON public.tenant_memberships FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_auth_lookup_owner ON public.tenant_memberships FOR SELECT TO syncpricer_schema_owner
    USING (user_id IN (SELECT u.id FROM public.users u WHERE lower(u.email) = security_admin.get_auth_lookup_email()));

CREATE TABLE public.stores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name varchar(255) NOT NULL,
    platform varchar(50) NOT NULL,
    url varchar(500) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id)
);
ALTER TABLE public.stores OWNER TO syncpricer_schema_owner;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.stores FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stores TO syncpricer_app_user;
CREATE POLICY stores_select ON public.stores FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:read'));
CREATE POLICY stores_insert ON public.stores FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));
CREATE POLICY stores_update ON public.stores FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));
CREATE POLICY stores_delete ON public.stores FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));

CREATE TABLE public.products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    sku varchar(100) NOT NULL,
    name varchar(500) NOT NULL,
    retail_price numeric(15,2) NOT NULL DEFAULT 0.00,
    cost_price numeric(15,2) NOT NULL DEFAULT 0.00,
    compare_at_price numeric(15,2),
    currency varchar(3) NOT NULL DEFAULT 'USD',
    stock_quantity integer NOT NULL DEFAULT 0,
    stock_status varchar(32) NOT NULL DEFAULT 'in_stock',
    description text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, sku)
);
ALTER TABLE public.products OWNER TO syncpricer_schema_owner;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.products FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, DELETE ON public.products TO syncpricer_app_user;
-- Column-level UPDATE grant excludes id, tenant_id, sku, created_at
GRANT UPDATE (retail_price, cost_price, compare_at_price, currency, stock_quantity, stock_status, name, description, is_active, updated_at) ON public.products TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.enforce_product_column_scopes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT security_admin.has_current_scope('product:create') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Product creation requires product:create' USING ERRCODE = '42501';
        END IF;
        IF (NEW.retail_price IS DISTINCT FROM 0.00
            OR NEW.cost_price IS DISTINCT FROM 0.00
            OR NEW.compare_at_price IS NOT NULL
            OR NEW.currency IS DISTINCT FROM 'USD')
           AND NOT security_admin.has_current_scope('price:write') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Price column initialization requires price:write' USING ERRCODE = '42501';
        END IF;
        IF (NEW.stock_quantity IS DISTINCT FROM 0
            OR NEW.stock_status IS DISTINCT FROM 'in_stock')
           AND NOT security_admin.has_current_scope('stock:write') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Stock column initialization requires stock:write' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.sku IS DISTINCT FROM OLD.sku OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'IMMUTABLE_COLUMN_MODIFICATION_PROHIBITED' USING ERRCODE = '42501';
    END IF;
    IF (NEW.retail_price IS DISTINCT FROM OLD.retail_price
        OR NEW.cost_price IS DISTINCT FROM OLD.cost_price
        OR NEW.compare_at_price IS DISTINCT FROM OLD.compare_at_price
        OR NEW.currency IS DISTINCT FROM OLD.currency)
       AND NOT security_admin.has_current_scope('price:write') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Price column mutation requires price:write' USING ERRCODE = '42501';
    END IF;
    IF (NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity
        OR NEW.stock_status IS DISTINCT FROM OLD.stock_status)
       AND NOT security_admin.has_current_scope('stock:write') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Stock column mutation requires stock:write' USING ERRCODE = '42501';
    END IF;
    IF (NEW.name IS DISTINCT FROM OLD.name
        OR NEW.description IS DISTINCT FROM OLD.description
        OR NEW.is_active IS DISTINCT FROM OLD.is_active)
       AND NOT security_admin.has_current_scope('product:update') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Product metadata mutation requires product:update' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.enforce_product_column_scopes() OWNER TO syncpricer_schema_owner;
CREATE TRIGGER trg_enforce_product_column_scopes BEFORE INSERT OR UPDATE ON public.products
    FOR EACH ROW EXECUTE FUNCTION security_admin.enforce_product_column_scopes();

CREATE POLICY products_select ON public.products FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:read'));
CREATE POLICY products_insert ON public.products FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:create'));
CREATE POLICY products_update ON public.products FOR UPDATE TO syncpricer_app_user
    USING (
        tenant_id = security_admin.get_current_tenant_id()
        AND (
            security_admin.has_current_scope('price:write')
            OR security_admin.has_current_scope('stock:write')
            OR security_admin.has_current_scope('product:update')
        )
    )
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY products_delete ON public.products FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:delete'));

CREATE TABLE public.price_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    old_price numeric(15,2) NOT NULL,
    new_price numeric(15,2) NOT NULL,
    is_legal_hold boolean NOT NULL DEFAULT false,
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.price_history OWNER TO syncpricer_schema_owner;
ALTER TABLE public.price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_history FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.price_history FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT ON public.price_history TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.price_history TO syncpricer_schema_owner;
-- Note: syncpricer_retention_worker has ZERO direct DELETE or SELECT privileges on price_history!

CREATE POLICY price_history_select_app ON public.price_history FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:read'));
CREATE POLICY price_history_insert_app ON public.price_history FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('price:write'));
CREATE POLICY price_history_purge_select_owner ON public.price_history FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY price_history_purge_update_lock_owner ON public.price_history FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY price_history_purge_delete_owner ON public.price_history FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE public.competitor_urls (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    url text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.competitor_urls OWNER TO syncpricer_schema_owner;
ALTER TABLE public.competitor_urls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_urls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.competitor_urls FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.competitor_urls TO syncpricer_app_user;
CREATE POLICY competitor_select ON public.competitor_urls FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:read'));
CREATE POLICY competitor_insert ON public.competitor_urls FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));
CREATE POLICY competitor_update ON public.competitor_urls FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));
CREATE POLICY competitor_delete ON public.competitor_urls FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));

CREATE TABLE public.scrape_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'PENDING',
    is_legal_hold boolean NOT NULL DEFAULT false,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.scrape_jobs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.scrape_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrape_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.scrape_jobs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE ON public.scrape_jobs TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.scrape_jobs TO syncpricer_schema_owner;
CREATE POLICY scrape_jobs_select ON public.scrape_jobs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('job:manage')));
CREATE POLICY scrape_jobs_insert ON public.scrape_jobs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY scrape_jobs_update ON public.scrape_jobs FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY scrape_jobs_purge_select_owner ON public.scrape_jobs FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY scrape_jobs_purge_update_lock_owner ON public.scrape_jobs FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY scrape_jobs_purge_delete_owner ON public.scrape_jobs FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE public.sync_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'PENDING',
    is_legal_hold boolean NOT NULL DEFAULT false,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.sync_jobs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sync_jobs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE ON public.sync_jobs TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.sync_jobs TO syncpricer_schema_owner;
CREATE POLICY sync_jobs_select ON public.sync_jobs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('job:manage')));
CREATE POLICY sync_jobs_insert ON public.sync_jobs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY sync_jobs_update ON public.sync_jobs FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY sync_jobs_purge_select_owner ON public.sync_jobs FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY sync_jobs_purge_update_lock_owner ON public.sync_jobs FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY sync_jobs_purge_delete_owner ON public.sync_jobs FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE public.store_field_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    store_id uuid NOT NULL,
    mapping_type varchar(50) NOT NULL,
    version integer NOT NULL DEFAULT 1,
    is_active boolean NOT NULL DEFAULT true,
    config jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE CASCADE
);
ALTER TABLE public.store_field_mappings OWNER TO syncpricer_schema_owner;
ALTER TABLE public.store_field_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_field_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_field_mappings FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_field_mappings TO syncpricer_app_user;
CREATE POLICY mappings_select ON public.store_field_mappings FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:read'));
CREATE POLICY mappings_insert ON public.store_field_mappings FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));
CREATE POLICY mappings_update ON public.store_field_mappings FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));
CREATE POLICY mappings_delete ON public.store_field_mappings FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));

CREATE TABLE public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    is_legal_hold boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.audit_logs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT ON public.audit_logs TO syncpricer_app_user;
-- Note: syncpricer_audit_reader has ZERO grants & ZERO active policies pending Decision E!
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:read'));
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:write'));

CREATE TABLE public.system_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid,
    event_type text NOT NULL,
    actor_role text NOT NULL,
    worker_subject text,
    payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.system_audit_logs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.system_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_audit_logs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT INSERT ON public.system_audit_logs TO syncpricer_app_user, syncpricer_schema_owner;
-- Zero SELECT grants on system_audit_logs for runtime roles and zero USING (true) owner policies!
-- Application role can insert system audit events scoped strictly to its verified active tenant; cannot read/update/delete.
CREATE POLICY system_audit_insert_app ON public.system_audit_logs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:write'));
CREATE POLICY system_audit_insert_owner ON public.system_audit_logs FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (tenant_id = security_admin.get_retention_purge_tenant_id());

CREATE OR REPLACE FUNCTION public.fn_protect_system_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    RAISE EXCEPTION 'AUDIT_IMMUTABILITY_VIOLATION: public.system_audit_logs is append-only (% prohibited)', TG_OP
        USING ERRCODE = '42501';
END;
$$;
ALTER FUNCTION public.fn_protect_system_audit_logs() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.fn_protect_system_audit_logs() FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;

CREATE TRIGGER trg_protect_system_audit_logs
    BEFORE UPDATE OR DELETE OR TRUNCATE ON public.system_audit_logs
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.fn_protect_system_audit_logs();

CREATE TABLE public.retention_policies (
    tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
    operational_retention_days integer NOT NULL DEFAULT 90 CHECK (operational_retention_days >= 14),
    is_purge_authorized boolean NOT NULL DEFAULT false,
    authorized_by text,
    authorized_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT chk_retention_auth_metadata CHECK (
        (NOT is_purge_authorized AND authorized_by IS NULL AND authorized_at IS NULL)
        OR (
            is_purge_authorized
            AND authorized_by IS NOT NULL
            AND btrim(authorized_by) <> ''
            AND authorized_at IS NOT NULL
            AND authorized_at <= clock_timestamp()
        )
    )
);
ALTER TABLE public.retention_policies OWNER TO syncpricer_schema_owner;
ALTER TABLE public.retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retention_policies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.retention_policies FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
-- Tenant admin may manage operational_retention_days ONLY; is_purge_authorized / authorized_by / authorized_at are strictly governance-only
GRANT SELECT ON public.retention_policies TO syncpricer_app_user;
GRANT INSERT (tenant_id, operational_retention_days) ON public.retention_policies TO syncpricer_app_user;
GRANT UPDATE (operational_retention_days, updated_at) ON public.retention_policies TO syncpricer_app_user;
GRANT SELECT ON public.retention_policies TO syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.protect_retention_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
    IF SESSION_USER IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker') THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.is_purge_authorized IS DISTINCT FROM false
               OR NEW.authorized_by IS NOT NULL
               OR NEW.authorized_at IS NOT NULL THEN
                RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED' USING ERRCODE = '42501';
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            IF NEW.is_purge_authorized IS DISTINCT FROM OLD.is_purge_authorized
               OR NEW.authorized_by IS DISTINCT FROM OLD.authorized_by
               OR NEW.authorized_at IS DISTINCT FROM OLD.authorized_at THEN
                RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED' USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.protect_retention_authorization() OWNER TO syncpricer_schema_owner;
CREATE TRIGGER trg_protect_retention_authorization BEFORE INSERT OR UPDATE ON public.retention_policies
    FOR EACH ROW EXECUTE FUNCTION security_admin.protect_retention_authorization();

CREATE POLICY retention_policies_app_select ON public.retention_policies FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:read'));
CREATE POLICY retention_policies_app_insert ON public.retention_policies FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'));
CREATE POLICY retention_policies_app_update ON public.retention_policies FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'));
-- Owner select strictly bounded to active retention purge transaction tenant (zero USING (true))
CREATE POLICY retention_policies_owner_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id());

CREATE OR REPLACE FUNCTION security_admin.set_retention_purge_authorization(
    p_tenant_id uuid,
    p_authorized boolean,
    p_authorized_by text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_prev RECORD;
    v_has_prev boolean := false;
    v_actor text := btrim(p_authorized_by);
    v_now timestamptz := clock_timestamp();
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = SESSION_USER AND rolsuper) THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED: Role % cannot authorize tenant purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_tenant_id IS NULL OR p_authorized IS NULL THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PARAMS_REQUIRED' USING ERRCODE = '22023';
    END IF;
    IF p_authorized_by IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_METADATA_REQUIRED' USING ERRCODE = '22023';
    END IF;

    SELECT is_purge_authorized, authorized_by, authorized_at
    INTO v_prev
    FROM public.retention_policies
    WHERE tenant_id = p_tenant_id
    FOR UPDATE;
    v_has_prev := FOUND;

    INSERT INTO public.retention_policies (tenant_id, is_purge_authorized, authorized_by, authorized_at, updated_at)
    VALUES (
        p_tenant_id,
        p_authorized,
        CASE WHEN p_authorized THEN v_actor ELSE NULL END,
        CASE WHEN p_authorized THEN v_now ELSE NULL END,
        v_now
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
        is_purge_authorized = EXCLUDED.is_purge_authorized,
        authorized_by = EXCLUDED.authorized_by,
        authorized_at = EXCLUDED.authorized_at,
        updated_at = v_now;

    INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
    VALUES (
        p_tenant_id,
        CASE WHEN p_authorized THEN 'RETENTION_PURGE_AUTHORIZATION_GRANTED' ELSE 'RETENTION_PURGE_AUTHORIZATION_REVOKED' END,
        SESSION_USER,
        v_actor,
        jsonb_build_object(
            'authorized', p_authorized,
            'authorized_by', v_actor,
            'recorded_at', v_now,
            'previous_authorized', CASE WHEN v_has_prev THEN v_prev.is_purge_authorized ELSE NULL END,
            'previous_authorized_by', CASE WHEN v_has_prev THEN v_prev.authorized_by ELSE NULL END,
            'previous_authorized_at', CASE WHEN v_has_prev THEN v_prev.authorized_at ELSE NULL END
        )
    );
END;
$$;
ALTER FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;

-- 7. CONTROLLED RETENTION PURGE FUNCTION (Zero Direct Delete, Zero GUC Authorization)
CREATE OR REPLACE FUNCTION public.purge_tenant_data_atomic(
    p_claim_id uuid,
    p_authorization_secret bytea,
    p_older_than timestamptz,
    p_batch_limit integer DEFAULT 1000
)
RETURNS TABLE (purged_tenant_id uuid, deleted_history bigint, deleted_scrape_jobs bigint, deleted_sync_jobs bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_rec RECORD;
    v_current_xact xid8;
    v_secret_digest bytea;
    v_policy RECORD;
    v_safe_limit integer;
    v_hist_del bigint := 0;
    v_scrape_del bigint := 0;
    v_sync_del bigint := 0;
BEGIN
    IF SESSION_USER <> 'syncpricer_retention_worker' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % is not authorized to execute purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_claim_id IS NULL OR p_authorization_secret IS NULL OR p_older_than IS NULL THEN
        RAISE EXCEPTION 'RETENTION_INVALID_PARAMS' USING ERRCODE = '22023';
    END IF;
    IF p_batch_limit IS NOT NULL AND (p_batch_limit < 1 OR p_batch_limit > 5000) THEN
        RAISE EXCEPTION 'RETENTION_INVALID_BATCH_LIMIT: Batch limit % must be between 1 and 5000', p_batch_limit
            USING ERRCODE = '22023';
    END IF;
    v_safe_limit := COALESCE(p_batch_limit, 1000);

    v_current_xact := pg_current_xact_id();
    IF EXISTS (SELECT 1 FROM security_admin.active_tenant_transactions WHERE xact_id = v_current_xact) THEN
        RAISE EXCEPTION 'TENANT_SWITCHING_PROHIBITED' USING ERRCODE = '42501';
    END IF;

    -- Verify single-use cryptographic retention claim & derive authoritative tenant_id
    SELECT * INTO v_rec
    FROM security_admin.nonce_tombstones
    WHERE claim_id = p_claim_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'STA_CLAIM_NOT_FOUND' USING ERRCODE = '28000';
    END IF;
    IF v_rec.activated_xact_id IS NOT NULL THEN
        RAISE EXCEPTION 'STA_CLAIM_ALREADY_ACTIVATED' USING ERRCODE = '28000';
    END IF;
    IF v_rec.operation_class <> 'retention_purge' OR NOT ('retention:purge' = ANY(v_rec.granted_scopes)) THEN
        RAISE EXCEPTION 'STA_ROLE_OPERATION_MISMATCH' USING ERRCODE = '42501';
    END IF;

    v_secret_digest := digest(p_authorization_secret, 'sha256');
    IF NOT security_admin.constant_time_bytea_equals(v_secret_digest, v_rec.secret_hash) THEN
        RAISE EXCEPTION 'STA_PROOF_FAILED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > v_rec.expires_at THEN
        RAISE EXCEPTION 'STA_CLAIM_EXPIRED' USING ERRCODE = '28000';
    END IF;

    -- Burn claim & bind retention transaction identity BEFORE reading retention_policies (enables RLS without USING (true)!)
    UPDATE security_admin.nonce_tombstones
    SET activated_xact_id = v_current_xact,
        activated_at = clock_timestamp()
    WHERE claim_id = p_claim_id;

    INSERT INTO security_admin.active_tenant_transactions (
        xact_id, claim_id, backend_pid, tenant_id, worker_subject, operation_class, granted_scopes, expires_at
    ) VALUES (
        v_current_xact, v_rec.claim_id, pg_backend_pid(), v_rec.tenant_id, v_rec.worker_subject,
        v_rec.operation_class, v_rec.granted_scopes, v_rec.expires_at
    );

    -- Independent tenant policy & horizon validation under RLS (tenant_id = get_retention_purge_tenant_id())
    SELECT * INTO v_policy
    FROM public.retention_policies
    WHERE tenant_id = v_rec.tenant_id;

    IF NOT FOUND OR NOT v_policy.is_purge_authorized THEN
        RAISE EXCEPTION 'RETENTION_UNAUTHORIZED: Tenant % lacks approved purge authorization', v_rec.tenant_id
            USING ERRCODE = '42501';
    END IF;
    IF p_older_than > (clock_timestamp() - (v_policy.operational_retention_days || ' days')::interval) THEN
        RAISE EXCEPTION 'RETENTION_POLICY_VIOLATION: Cutoff violates minimum % day horizon', v_policy.operational_retention_days
            USING ERRCODE = '22023';
    END IF;

    WITH to_del AS (
        SELECT id FROM public.price_history
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND changed_at < p_older_than
        ORDER BY changed_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.price_history ph
        USING to_del d
        WHERE ph.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_hist_del FROM deleted;

    WITH to_del AS (
        SELECT id FROM public.scrape_jobs
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND created_at < p_older_than
        ORDER BY created_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.scrape_jobs sj
        USING to_del d
        WHERE sj.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_scrape_del FROM deleted;

    WITH to_del AS (
        SELECT id FROM public.sync_jobs
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND created_at < p_older_than
        ORDER BY created_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.sync_jobs sy
        USING to_del d
        WHERE sy.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_sync_del FROM deleted;

    INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
    VALUES (
        v_rec.tenant_id,
        'RETENTION_PURGE',
        SESSION_USER,
        v_rec.worker_subject,
        jsonb_build_object(
            'claim_id', p_claim_id,
            'deleted_price_history', v_hist_del,
            'deleted_scrape_jobs', v_scrape_del,
            'deleted_sync_jobs', v_sync_del,
            'older_than', p_older_than
        )
    );

    RETURN QUERY SELECT v_rec.tenant_id, v_hist_del, v_scrape_del, v_sync_del;
END;
$$;
ALTER FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) TO syncpricer_retention_worker;
```

### 8.6.1 Segregated Proposal SQL: Decision L.1 Non-`rolsuper` Governance Role (PENDING OWNER APPROVAL — NOT LOCKED IN)
```sql
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_governance_admin') THEN
        CREATE ROLE syncpricer_governance_admin WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_governance_admin WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
END $$;

GRANT USAGE ON SCHEMA security_admin TO syncpricer_governance_admin;

CREATE TABLE IF NOT EXISTS security_admin.active_retention_approvals (
    xact_id xid8 PRIMARY KEY,
    pg_backend_pid integer NOT NULL,
    tenant_id uuid NOT NULL,
    governance_actor text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_retention_approvals OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_retention_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_retention_approvals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON security_admin.active_retention_approvals FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;

-- Note: Function EXECUTE ACL requires active privilege (INHERIT or SET ROLE syncpricer_governance_admin);
-- internal MEMBER check inside SECURITY DEFINER allows both INHERIT operators and hardened NOINHERIT + SET ROLE operators while still barring managed runtime/owner roles.
CREATE POLICY active_retention_approvals_owner_select ON security_admin.active_retention_approvals
    FOR SELECT TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_insert ON security_admin.active_retention_approvals
    FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_update ON security_admin.active_retention_approvals
    FOR UPDATE TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    )
    WITH CHECK (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_delete ON security_admin.active_retention_approvals
    FOR DELETE TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );

GRANT INSERT (tenant_id, is_purge_authorized, authorized_by, authorized_at, updated_at),
      UPDATE (is_purge_authorized, authorized_by, authorized_at, updated_at)
   ON public.retention_policies TO syncpricer_schema_owner;

DROP POLICY IF EXISTS retention_policies_owner_select ON public.retention_policies;
CREATE POLICY retention_policies_owner_purge_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id());
CREATE POLICY retention_policies_owner_gov_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));
CREATE POLICY retention_policies_owner_gov_insert ON public.retention_policies FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));
CREATE POLICY retention_policies_owner_gov_update ON public.retention_policies FOR UPDATE TO syncpricer_schema_owner
    USING (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));

DROP POLICY IF EXISTS system_audit_insert_owner ON public.system_audit_logs;
CREATE POLICY system_audit_insert_owner ON public.system_audit_logs FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        tenant_id = security_admin.get_retention_purge_tenant_id()
        OR EXISTS (
            SELECT 1 FROM security_admin.active_retention_approvals a
            WHERE a.xact_id = pg_current_xact_id()
              AND a.pg_backend_pid = pg_backend_pid()
              AND a.tenant_id = system_audit_logs.tenant_id
        )
    );

CREATE OR REPLACE FUNCTION security_admin.set_retention_purge_authorization(
    p_tenant_id uuid,
    p_authorized boolean,
    p_authorized_by text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_prev RECORD;
    v_has_prev boolean := false;
    v_actor text := btrim(p_authorized_by);
    v_now timestamptz := clock_timestamp();
BEGIN
    IF NOT pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
       OR SESSION_USER IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner') THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED: Role % cannot authorize tenant purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_tenant_id IS NULL OR p_authorized IS NULL THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PARAMS_REQUIRED' USING ERRCODE = '22023';
    END IF;
    IF p_authorized_by IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_METADATA_REQUIRED' USING ERRCODE = '22023';
    END IF;

    INSERT INTO security_admin.active_retention_approvals (xact_id, pg_backend_pid, tenant_id, governance_actor)
    VALUES (v_xact, v_pid, p_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET
        pg_backend_pid = EXCLUDED.pg_backend_pid,
        tenant_id = EXCLUDED.tenant_id,
        governance_actor = EXCLUDED.governance_actor;

    SELECT is_purge_authorized, authorized_by, authorized_at
    INTO v_prev
    FROM public.retention_policies
    WHERE tenant_id = p_tenant_id
    FOR UPDATE;
    v_has_prev := FOUND;

    INSERT INTO public.retention_policies (tenant_id, is_purge_authorized, authorized_by, authorized_at, updated_at)
    VALUES (
        p_tenant_id,
        p_authorized,
        CASE WHEN p_authorized THEN v_actor ELSE NULL END,
        CASE WHEN p_authorized THEN v_now ELSE NULL END,
        v_now
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
        is_purge_authorized = EXCLUDED.is_purge_authorized,
        authorized_by = EXCLUDED.authorized_by,
        authorized_at = EXCLUDED.authorized_at,
        updated_at = v_now;

    INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
    VALUES (
        p_tenant_id,
        CASE WHEN p_authorized THEN 'RETENTION_PURGE_AUTHORIZATION_GRANTED' ELSE 'RETENTION_PURGE_AUTHORIZATION_REVOKED' END,
        SESSION_USER,
        v_actor,
        jsonb_build_object(
            'authorized', p_authorized,
            'authorized_by', v_actor,
            'recorded_at', v_now,
            'previous_authorized', CASE WHEN v_has_prev THEN v_prev.is_purge_authorized ELSE NULL END,
            'previous_authorized_by', CASE WHEN v_has_prev THEN v_prev.authorized_by ELSE NULL END,
            'previous_authorized_at', CASE WHEN v_has_prev THEN v_prev.authorized_at ELSE NULL END
        )
    );

    DELETE FROM security_admin.active_retention_approvals WHERE xact_id = v_xact;
END;
$$;
ALTER FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT EXECUTE ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) TO syncpricer_governance_admin;
```

### 8.6.2 Segregated Proposal SQL: Decision E Global Audit Reader (`syncpricer_audit_reader` — Disabled)
/* ============================================================================
 * OPTIONAL PROPOSAL ONLY — DO NOT EXECUTE WITHOUT EXPLICIT OWNER APPROVAL (DECISION E)
 * Default Revision 6.30 DDL keeps syncpricer_audit_reader strictly NOLOGIN with
 * ZERO schema USAGE, ZERO table SELECT grants, and ZERO active RLS policies.
 * Enabling global/cross-tenant audit reads requires:
 *   1. Explicit Project Owner sign-off on Decision E (and audit reader scope).
 *   2. Dedicated compliance authentication & MFA/mTLS onboarding design.
 *   3. Explicit activation migration reviewed by security engineering.
 *
 * -- ALTER ROLE syncpricer_audit_reader WITH LOGIN CONNECTION LIMIT 2;
 * -- GRANT USAGE ON SCHEMA public TO syncpricer_audit_reader;
 * -- GRANT SELECT ON public.audit_logs, public.system_audit_logs TO syncpricer_audit_reader;
 * -- CREATE POLICY audit_logs_compliance_select ON public.audit_logs
 * --     FOR SELECT TO syncpricer_audit_reader USING (tenant_id = security_admin.get_approved_audit_scope_tenant());
 * ============================================================================ */

### 8.7 Deterministically Computed & PGlite-Verified STA v2 HMAC-SHA256 Test Vectors
Key `k2026_01` hex: `0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef` (Cluster: `sp-db-cluster-primary`, DB: `postgres`). Verified identical between Node.js `crypto.createHmac` and PostgreSQL 18.6 `pgcrypto::hmac`:

| Vector ID | Operation Class | Scopes | Canonical Token (Verified Live in PGlite `pgcrypto`) |
| :---: | :--- | :--- | :--- |
| **VEC-01** | `app_transaction` | `price:write,product:read` | `STA|v2|k2026_01|a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11|svc_worker|sp-db-cluster-primary|postgres|app_transaction|price:write,product:read|1795600000|1795600120|00000000-0000-4000-8000-000000000001|ce0954da44be460dcad06f22fcfdcd750f8baf54988bc75cfecb29e3386de372` |
| **VEC-02** | `retention_purge` | `retention:purge` | `STA|v2|k2026_01|b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22|svc_worker|sp-db-cluster-primary|postgres|retention_purge|retention:purge|1795600000|1795600300|00000000-0000-4000-8000-000000000002|a30eb65c238922a3c7ddce40ef33d366f2c220d2139c0e45d49259566308291b` |
| **VEC-03** | `background_job` | `job:manage,price:write,product:read` | `STA|v2|k2026_01|a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11|svc_worker|sp-db-cluster-primary|postgres|background_job|job:manage,price:write,product:read|1795600000|1795600180|00000000-0000-4000-8000-000000000003|762f6f01dc71145b08609ae79c0f6aa48726327536db0710e54346cd395f8ea0` |

---

## 7. Status of Outstanding Owner Decisions (Canonical Register)

All six core/governance architectural decisions (**Decisions A–E, L**) and six forward-looking proposals (**Proposals F–K**) remain strictly **PENDING OWNER APPROVAL**. Neither specification authoring nor technical review grants authority to approve or unilaterally adopt any option.

| ID | Category | Title / Scope | Defined Alternatives | Default / Proposed Option | Scope Boundary & Notes | Status |
| :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **A** | Core Decision | Persistence Model | **(A.1)** Dedicated relational `store_endpoint_configurations` table with RLS<br>**(A.2)** Versioned JSONB column `stores.endpoint_config` with optimistic locking | **A.1** (Dedicated table) | Both enforce identical tenant RLS, AADv1 encryption, and audit logging | **PENDING OWNER APPROVAL** |
| **B** | Core Decision | Outbound Push Batch Size | **(B.1)** 50 items/batch<br>**(B.2)** 100 items/batch<br>**(B.3)** 250 items/batch | **B.2** (100 items/batch) | Integration push batching; strictly separate from 1,000-row DB retention purge limit and Proposal K | **PENDING OWNER APPROVAL** |
| **C** | Core Decision | Pagination Contract | **(C.1)** Explicit configurable enum (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`)<br>**(C.2)** Cursor-first hybrid<br>**(C.3)** Cursor-only strict contract | **C.1** (Explicit enum) | Custom REST pagination extraction; bounded at 10,000 pages max with cycle detection | **PENDING OWNER APPROVAL** |
| **D** | Core Decision | Request Pacing & Concurrency | **(D.1)** Sequential paced requests<br>**(D.2)** Unpaced sequential requests<br>**(D.3)** Bounded parallel pool (e.g., max 5 concurrent requests) | **D.1** (Sequential paced) | Governs worst-case worker HTTP payload buffer footprint (14 MB under D.1 vs 70 MB under D.3) | **PENDING OWNER APPROVAL** |
| **E** | Core Decision | Store Deletion, Audit Retention & Global Audit Reader | **(E.1)** Cascade delete with nullable audit FK<br>**(E.2)** Soft delete (`deleted_at`)<br>**(E.3)** Restricted delete while active config exists<br>Plus audit retention baseline & `syncpricer_audit_reader` activation | **E.1 / E.2** & default disabled reader | `syncpricer_audit_reader` remains `NOLOGIN` with ZERO grants/policies until approved | **PENDING OWNER APPROVAL** |
| **F** | Proposal | Async Webhook Outbox Delivery | **(F.1)** In-process HTTP dispatch<br>**(F.2)** Transactional outbox table + worker<br>**(F.3)** Managed external broker | **F.2** (Transactional outbox) | Post-Phase 3.3 webhook reliability enhancement | **PENDING OWNER APPROVAL** |
| **G** | Proposal | Multi-Instance Rate Limiting & Rollback Policy | **(G.1)** Per-instance token bucket<br>**(G.2)** Redis distributed bucket<br>**(G.3)** PG advisory lock limiter | **G.2** (Redis distributed) | Phase 3.3 uses per-worker pacing/limits only | **PENDING OWNER APPROVAL** |
| **H** | Proposal | Upstream Circuit Breaker Policy | **(H.1)** 5 failures/30s -> 60s open<br>**(H.2)** 10 failures/60s -> 120s open<br>**(H.3)** Adaptive error-rate breaker | **H.1** (5 failures / 30s / 60s) | Deferred upstream isolation; Phase 3.3 uses timeouts + bounded retries | **PENDING OWNER APPROVAL** |
| **I** | Proposal | Retention Governance & Dynamic Mapping Rules | Retention floor baseline (provisional 90d default / >=14d floor / 14d reduction notice) & AST vs JSONPath mapping extensions | 90d default / 14d floor; Pure AST | No unsupported statutory claims; retention purge workers remain disabled until approved | **PENDING OWNER APPROVAL** |
| **J** | Proposal | Automated KMS/mTLS Key Rotation & Break-Glass | **(J.1)** Manual rotation via API<br>**(J.2)** ACME renewal<br>**(J.3)** Vault dynamic leasing & emergency break-glass | **J.3** (Vault dynamic leasing) | Phase 3.3 specifies static/rotated key table (`sta_signing_keys`) lookup only | **PENDING OWNER APPROVAL** |
| **K** | Proposal | Large Payload Chunking Ceilings | **(K.1)** 1,000 items (16 MB buffer)<br>**(K.2)** 5,000 items (64 MB buffer)<br>**(K.3)** 500 items (8 MB buffer) | **K.1** (1,000 items / 16 MB) | Bulk import chunking; strictly distinct from Decision B (50/100/250) and DB purge (1,000/5,000) | **PENDING OWNER APPROVAL** |
| **L** | Governance Decision | Retention Purge Authorization Identity Model | **(L.1) Preferred Proposal:** Managed-cloud-compatible `syncpricer_governance_admin` (`NOLOGIN` role granted to dedicated non-service operator) + `SECURITY DEFINER` RPC + `xid8`-bound `active_retention_approvals` (no `rolsuper` required; works on RDS/Cloud SQL/self-hosted)<br>**(L.2) Provisional Default:** Self-hosted `rolsuper` DBA invoking `SECURITY INVOKER` `set_retention_purge_authorization()` | **L.1** (**Preferred Proposal — Pending Owner Approval**; L.2 retained in default DDL) | Segregated in `PROPOSAL_L1_GOVERNANCE_SQL`; NOT locked in as approved architecture until Owner accepts added complexity & independent RLS review | **PENDING OWNER APPROVAL** |


---

# PART 2: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.30)

# SYNCPRICER: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.30)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** SP-ARCH-DESIGN-PHASE-3-3-REV6.30  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.30  
**Date:** November 26, 2026  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Architecture Correction & Isolated SQL Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

> [!CAUTION]
> **DOCUMENTATION & ARCHITECTURE SPECIFICATION ONLY — IMPLEMENTATION NOT AUTHORIZED**  
> Phase 3.3 implementation has **NOT** been authorized. Zero application source files, tests, database schemas, or migrations in `NEW-SAAS` have been implemented or executed. `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly untouched and read-only.

---

## 1. Architectural Vision & Scope

SyncPricer is an independent, multi-tenant B2B pricing and catalog synchronization SaaS enabling merchants with custom ecommerce platforms (PHP, Laravel, Node.js, Next.js, Django, Spring, ASP.NET) to configure outbound REST endpoints and declarative JSON templates without custom connector code.

Phase 3.3 specifies:
1. Configurable merchant outbound REST endpoints with pre-flight DNS SSRF validation and physical TCP socket IP pinning.
2. Declarative, sandboxed pure-AST payload transformation templates with strict execution budgets.
3. AES-256-GCM secret encryption bound via byte-exact `AADv1` grammar and dual canonical invariants.
4. Reconciled 30-combination HTTP redirect matrix (`secure-transport.ts` + RFC 9110), RFC 9525 / RFC 5280 TLS path validation, 13-control OCSP/AIA/CRL SSRF defense, and server-keyed HMAC mTLS pool isolation (`TLS_PEM_v2`).
5. Multi-tenant PostgreSQL security kernel using `xid8` transaction-scoped claims, STA v2 single-use non-bypassable tombstones, `FORCE ROW LEVEL SECURITY` with zero `USING (true)` owner policies, column/trigger scope separation on `products` and `users`, and capability-gated atomic retention purge.

### 1.1 Non-Negotiable Engineering Guardrails
- **Implementation Authorization:** Strictly **NOT GRANTED**. Planning and verification only.
- **Reference Project Boundary:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly read-only.
- **Custom-First Architecture:** Custom REST connectors remain the architectural center; Shopify and WooCommerce are secondary adapters.
- **Owner Decisions Preserved:** Decisions A–E, L and Proposals F–K remain strictly `PENDING OWNER APPROVAL`.

---

## 2. Core Architectural Principles & Boundaries

1. **Defense-in-Depth Network Security:** Every outbound TCP connection validates DNS answers (`all: true`, numeric `4 | 6`), enforces IANA RFC 6890 / 6052 / 8215 blocking, pins socket IPs, and validates TLS natively via RFC 9525 / RFC 5280.
2. **Deterministic Cryptographic Binding:** Secret ciphertext binds tenant/store/type context via UTF-8 length-prefixed `AADv1`.
3. **Fail-Closed Execution:** Unknown auth keys, signature errors, SSRF targets, non-canonical AAD, AST budget overflows, indeterminate revocations, and missing SQL tenant claims abort cleanly.
4. **Zero-Trust Database Kernel:** Runtime roles have zero `SUPERUSER`, zero `BYPASSRLS`, zero direct DML on `security_admin` control tables, zero broad `FOR ALL` or owner `USING (true)` policies, and `max_prepared_transactions = 0`.

---

## 3. Network Transport, SSRF, Redirects, TLS & Payload Accounting

### 3.1 Strict Node.js DNS Typing & IANA RFC 6890 SSRF Registry
- `dns.promises.lookup` MUST use `{ all: true }`; inspects integer `family` (`4` or `6`).
- Blocks all IPv4 ranges (`0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`) and IPv6 ranges (`::1/128`, `::/128`, `::ffff:0:0/96`, `64:ff9b::/96`, `64:ff9b:1::/48`, `100::/64`, `2001:db8::/32`, `2002::/16`, `fc00::/7`, `fe80::/10`, `ff00::/8`).

### 3.2 Canonical IPv4 Parsing & Physical Socket IP Pinning
- Rejects octal, hex, dword, and leading-zero IPv4 literals (`INVALID_IP_FORMAT`).
- Connects via `net.createConnection({ host: pinnedIp, port })` and asserts `socket.remoteAddress === pinnedIp` (`SOCKET_IP_PINNING_MISMATCH`).

### 3.3 Reconciled 30-Combination HTTP Redirect Matrix & 8-Step Per-Hop SSRF
SyncPricer enforces an exhaustive 30-combination HTTP redirect matrix across 6 methods (`GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`) $\times$ 5 redirect status codes (`301`, `302`, `303`, `307`, `308`), **reconciled 100% against existing Phase 3.1/3.2 implementation in `packages/connectors/src/security/secure-transport.ts` (lines 318–337)** and RFC 9110 §15.4:

1. **Pre-Rewrite Cross-Origin Guard (`secure-transport.ts` L318–323):** Whenever `isCrossOrigin` is true (`nextUrl.origin !== initialOrigin || nextUrl.origin !== parsedUrl.origin`) and the current request is either **state-changing** (`POST`, `PUT`, `PATCH`, `DELETE`) **OR** carries a non-undefined request body (`currentBody !== undefined`), the redirect is **BLOCKED IMMEDIATELY** (`Security Block: Prohibited cross-origin redirect` / `CROSS_ORIGIN_STATE_REDIRECT_PROHIBITED`), even on `301`, `302`, `303`, `307`, or `308`.
2. **RFC 9110 §15.4.2 (301) & §15.4.3 (302) vs SyncPricer Same-Origin Rewrite Policy (`secure-transport.ts` L326–330):** RFC 9110 documents historical `POST -> GET` conversion and does not mandate rewriting `PUT/PATCH/DELETE`. For **same-origin** `301` and `302` responses on non-`HEAD` requests (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`), SyncPricer deliberately rewrites the followed method to `GET`, drops `currentBody`, and strips body-specific headers (`Content-Type`, `Content-Length`, `Content-Encoding`, `Content-Language`, `Content-Location`, `Content-Range`, `Digest`, `Transfer-Encoding`).
3. **RFC 9110 §15.4.4 (303 See Other):** `HEAD` ALWAYS remains `HEAD` (`RFC 9110 §15.4.4`); `GET` remains `GET`; **same-origin** `POST`, `PUT`, `PATCH`, and `DELETE` transition to `GET`, drop the request body, and strip content headers. (Cross-origin state-changing/body `303` is blocked by Rule 1 above.)
4. **RFC 9110 §15.4.8 (307) & §15.4.9 (308):** Strictly preserves original method and replays buffered request body on **same-origin only**; cross-origin state-changing/body redirects are blocked; non-replayable streams fail closed (`STREAM_BODY_NOT_REPLAYABLE`).
5. **Cross-Origin Safe Methods (`GET` / bodyless `HEAD`) & mTLS Isolation:** Bodyless `GET` and `HEAD` may follow cross-origin `301/302/303/307/308` (up to max **5 hops** per SyncPricer policy, with cycle detection) ONLY after passing 8-step DNS/SSRF validation, applying `CROSS_ORIGIN_ALLOWED_HEADERS` allowlist filtering, stripping URL/query credentials, and strictly withholding client mTLS certs (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED` unless explicitly configured).

| Row # | Initial Method | Status | Same-Origin Result Method & Body | Cross-Origin Outcome | Headers & Security Handling |
| :---: | :--- | :---: | :--- | :--- | :--- |
| **1–3** | `GET` | **301, 302, 303** | `GET`, no body | Allowed if SSRF/DNS pass | Cross-origin applies safe header allowlist |
| **4–5** | `GET` | **307, 308** | `GET`, no body | Allowed (bodyless GET only) | Cross-origin strips credentials & client certs |
| **6–10** | `HEAD` | **301, 302, 303, 307, 308** | **`HEAD` preserved** (never GET) | Allowed if bodyless & SSRF pass | RFC 9110 §15.4.4 preserves `HEAD`; mTLS withheld |
| **11–12** | `POST` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **13** | `POST` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **14–15** | `POST` | **307, 308** | **Preserve `POST`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **16–17** | `PUT` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **18** | `PUT` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **19–20** | `PUT` | **307, 308** | **Preserve `PUT`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **21–22** | `DELETE` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **23** | `DELETE` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **24–25** | `DELETE` | **307, 308** | **Preserve `DELETE`**, replay if body | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **26–27** | `PATCH` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **28** | `PATCH` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **29–30** | `PATCH` | **307, 308** | **Preserve `PATCH`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |

#### 3.3.1 Content-Specific Header Hygiene & 8-Step Per-Hop Validation
- Strips `Content-Type`, `Content-Length`, `Content-Encoding`, `Content-Language`, `Content-Location`, `Content-Range`, `Digest`, `Transfer-Encoding` when rewriting method to `GET`.
- Every redirect hop (max 5 hops, visited-URL cycle check) repeats: (1) HTTPS scheme check, (2) pre-DNS literal IP check, (3) DNS `all: true`, (4) post-DNS RFC 6890 check across ALL answers, (5) TCP socket IP pinning, (6) SNI binding to target hostname, (7) TLS RFC 9525 / RFC 5280 validation, (8) hop counter & loop tracking.

### 3.4 Secure mTLS Connection Pool HMAC Fingerprints (`TLS_PEM_v2` / `TLS_PFX_v1`)
- Extracts PEM blocks strictly via BEGIN/END markers, normalizes LF line endings and 64-char base64 folding, orders chains deterministically (leaf -> intermediate subject/issuer chain -> AKID/SKID -> DER SHA-256 tie-breaker, root excluded), strips key passphrases in non-swappable buffers (`buf.fill(0)` after use).
- Encodes binary length-prefixed payload: `'TLS_PEM_v2:' || uint32BE(certLen) || certBytes || uint32BE(keyLen) || keyBytes` (or `'TLS_PFX_v1:' || uint32BE(pfxLen) || pfxBytes || uint32BE(passLen) || passBytes`, or `'TLS_NONE_v1'`).
- Computes `tlsIdentityHmac = HMAC-SHA256(kms_server_hmac_secret, canonicalPayload)` into pool key `${protocol}://${hostname}:${port}:${pinnedIp}:${storeId}:${tlsIdentityHmac}:${caTrustHash}:${tlsPolicyVersion}`. Enforces `maxCachedSessions: 0`, `rejectUnauthorized: true`, zero JS `checkServerIdentity` callbacks, and immediate `socket.destroy()` on key/cert rotation.

### 3.5 RFC 9525 Service Identity, RFC 5280 Path Validation & 13-Control Revocation Defense
- **RFC 9525 Service Identity (obsoleting RFC 6125):** Matches exclusively `subjectAltName` (`dNSName` or `iPAddress`), prohibits CN fallback, allows leftmost-label wildcards only (never IDN partial or public suffixes).
- **PFS Cipher Suites & Key Usage:** TLS 1.3 (`TLS_AES_256_GCM_SHA384`, `TLS_CHACHA20_POLY1305_SHA256`, `TLS_AES_128_GCM_SHA256`) and TLS 1.2 (`ECDHE-RSA-AES256-GCM-SHA384`, `ECDHE-ECDSA-AES256-GCM-SHA384`). Requires Key Usage `digitalSignature` (NOT `keyEncipherment`) and EKU `id-kp-serverAuth`; mTLS worker requires `id-kp-clientAuth`.
- **RFC 5280 Path Validation:** Managed Mozilla CA / store custom CA trust anchor, depth <= 5 intermediates, `cA=TRUE` + `pathLenConstraint`, `nameConstraints`, critical extensions, >= 2048-bit RSA / >= SHA-256 signatures, injectable `p_validation_clock`.
- **OCSP / AIA / CRL 13 SSRF Controls:** (1) `http://` only (prevents recursive TLS), (2) 2s DNS lookup, (3) RFC 6890 IP rejection (`REVOCATION_SSRF_PROHIBITED`), (4) socket IP pinning with `Host` header, (5) `maxRedirects = 0`, (6) 2s connect / 5s total timeout, (7) 64 KB OCSP / 1 MB CRL size cap, (8) `application/ocsp-response` / `application/pkix-crl` MIME check, (9) issuer/responder signature verification, (10) cache bounded to `nextUpdate` (max 1h OCSP / 6h CRL), (11) definitive `revoked` non-overridable, (12) invalid signature = immediate tamper abort without fallback, (13) structured audit logging.
- **13-Condition Revocation Decision Matrix:** (1) Missing OCSP staple -> AIA fallback, else abort `TLS_OCSP_STAPLE_MISSING`; (2) Invalid OCSP sig -> immediate abort `TLS_OCSP_INVALID_SIGNATURE`; (3) Revoked OCSP -> immediate abort `TLS_CERT_REVOKED`; (4) Unknown OCSP -> CRL fallback, else abort `TLS_OCSP_STATUS_UNKNOWN`; (5) Expired OCSP -> refresh or abort `TLS_OCSP_RESPONSE_EXPIRED`; (6) Future `thisUpdate` -> abort `TLS_OCSP_FUTURE_UPDATE`; (7) Missing `nextUpdate` -> allow only if `thisUpdate` < 24h else `TLS_OCSP_NEXTUPDATE_MISSING`; (8) Unavailable AIA -> CRL fallback else `TLS_OCSP_RESPONDER_UNAVAILABLE`; (9) Missing CRL -> require valid OCSP else `TLS_CRL_MISSING`; (10) Expired CRL -> refresh or abort `TLS_CRL_EXPIRED`; (11) Invalid CRL sig -> immediate abort `TLS_CRL_INVALID_SIGNATURE`; (12) Unavailable CRL DP -> require valid OCSP else `TLS_CRL_DP_UNAVAILABLE`; (13) No mechanism -> fail closed `TLS_REVOCATION_NO_MECHANISM` unless explicitly exempted in store trust policy.

### 3.6 Universal HTTPS Enforcement & Timeouts
- Universal `https:` across all environments (`http:`, `file:`, `ftp:`, `gopher:` rejected via `UNSUPPORTED_PROTOCOL`).
- **Default Transport Timeouts:** Connect **5,000 ms**, Response TTFB **15,000 ms**, Idle socket **30,000 ms**, Total multi-hop request deadline **60,000 ms** (Revocation sub-requests use dedicated 2s/5s budget).

### 3.7 Seven-Counter Payload Measurement & Worker Concurrent Memory Ceilings
1. `Payload_App_Outbound_Serialized`: UTF-8 bytes pre-compression (64 KB single / 4 MB batch).
2. `Payload_Entity_Outbound_Compressed`: compressed outbound entity bytes (4 MB hard limit).
3. `Telemetry_Socket_Wire`: `tlsSocket.bytesRead/Written` (telemetry only; NEVER quota/ratio input).
4. `Payload_Entity_Inbound_Compressed`: inbound compressed entity bytes (10 MB wire limit).
5. `Payload_Entity_Inbound_Decompressed`: decompressed entity bytes (10 MB hard ceiling; **100:1 expansion ratio** evaluated only after >= 64 KB compressed input; 0-byte responses skip ratio check -> `DECOMPRESSION_BOMB_DETECTED`).
6. `Payload_Batch_Item_Serialized`: 64 KB max per single batch element.
7. `Buffer_Stream_Accumulation_Max`: 10 MB hard ceiling for both inbound and outbound streams (64-bit `BigInt` counters; premature abort closes socket).
- **Worker Process Memory Ceiling (Sizing Assumption pending Decision D):** Worst-case HTTP payload buffer memory per in-flight dispatch = **14 MB** (`4 MB` buffered outbound replay copy + `10 MB` inbound buffer). Under Decision D.1 sequential dispatch: **14 MB/worker**. Under Decision D.3 bounded concurrency (`MAX_CONCURRENT_REQUESTS = 5`): **70 MB/worker** payload buffers within a 512 MB worker heap budget.

---

## 4. URL Template Resolver & Declarative AST Payload Engine
- URL path parameter substitution validated against strict regex allowlist; header/query secrets (`{{ secrets.API_KEY }}`) resolved cleanly and redacted across logs, APM spans, API GETs (`"********"`), and error messages.
- Sandboxed Liquid-like AST parser: ZERO `eval`, `Function`, `vm`, `require`; blocks `__proto__`, `constructor`, `prototype`. Execution budgets: AST depth $<= 5$, node visits $<= 1,000$, rendered UTF-8 output $<= 64$ KB.

---

## 5. Secret Vault Cryptographic Contract & Byte-Exact AADv1 Grammar
- AES-256-GCM (96-bit random IV, 128-bit tag), $2^{20}$ (1,048,576) encryption ceiling per key version (NIST SP 800-38D).
- Grammar: `AADv1:<eLen>:<envelopeVersion>:<kLen>:<keyVersion>:<tLen>:<tenantId>:<sLen>:<storeId>:<stLen>:<secretType>` (UTF-8 byte lengths without leading zeros; null `storeId` serialized as `:sLen:-1:stLen:<secretType>`).
- Dual canonical invariants: `serialize(parse(inputBytes)) === inputBytes` and `serialize(parse(serialize(x))) === serialize(x)`.

| Vector | Length (UTF-8 Bytes) | Canonical String | SHA-256 Digest |
| :---: | :---: | :--- | :--- |
| **AAD-1** | 104 | `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key` | `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60` |
| **AAD-2** | 110 | `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token` | `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066` |
| **AAD-3** | 75 | `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:-1:14:webhook_secret` | `3928d9b979446a152d9e4972a1f1a148221dab2b1f5e3eaec162f6eb9979aecd` |
| **AAD-4** | 117 | `AADv1:2:v1:1:3:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:19:clé_d’accès_€` | `2b8ce5f621ed143b61f9f26fe691f07c1f37b10d77c3e30cc53f2672ac0be137` |

---

## 6. Financial Confidentiality & Storefront DTO Constraints
- 15-field DTO allowlist: `id`, `sku`, `title`, `description`, `price`, `compareAtPrice`, `currency`, `inventory`, `status`, `barcode`, `weight`, `weightUnit`, `images`, `specifications`, `customFields`.
- Recursive purge of `cost`, `margin`, `wholesalePrice`, `supplierId`, `markup`; `specifications`/`customFields` reject nested objects/arrays (`NESTED_SPECIFICATION_REJECTED`).

---

## 7. Pagination Extraction & Strategy Selection (Provisional Pending Decision C)
- Supports Decision C options: `C.1` Explicit enum (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`), `C.2` Cursor-first hybrid, `C.3` Cursor-only.
- Cycle detection on repeated cursor, terminal condition checks (empty cursor, empty array, HTTP 404/204), hard ceiling 10,000 pages.

---

## 8. Comprehensive PostgreSQL Security Model & Atomic Retention Purge (Revision 6.30)

### 8.1 PostgreSQL Engine Version, Prepared Transactions & PgBouncer Transaction Pooling
- **Target Engine:** PostgreSQL 14+ (`xid8`, `pg_current_xact_id()`, `pg_current_xact_id_if_assigned()`, `pg_xact_status(xid8)` native signatures). Isolated SQL DDL & adversarial tests executed in **PostgreSQL 18.6 WASM (PGlite 0.5.16)** with `pgcrypto`.
- **`max_prepared_transactions = 0` Mandate & Elimination of `xid8 -> xid` Narrowing:** Prepared two-phase transactions (`PREPARE TRANSACTION`) are strictly forbidden because `pg_prepared_xacts.transaction` is `xid` (32-bit) whereas active context binding uses `xid8` (64-bit). Rather than introducing unsafe wraparound narrowing casts, SyncPricer requires `max_prepared_transactions = 0` (`postmaster` startup parameter) enforced via three layers:
  1. **Startup / Pool Initialization Assertion:** API and worker DB pools assert `SELECT current_setting('max_prepared_transactions')::integer = 0` before accepting traffic (fail closed on mismatch).
  2. **In-Database Fail-Closed Pruning Guard:** `security_admin.prune_abandoned_tenant_contexts()` asserts `current_setting('max_prepared_transactions')::integer = 0` (`SQLSTATE 55000`) prior to deleting committed/aborted rows.
  3. **Continuous Health Monitoring:** Production health checks alert immediately if `pg_settings WHERE name = 'max_prepared_transactions'` deviates from `0`.
- **PgBouncer Transaction Mode (`pool_mode = transaction`) vs Session Pooling:**
  - In PgBouncer transaction mode, `server_reset_query` is **NOT** executed between transactions. SyncPricer does **NOT** rely on `DISCARD TEMP`, `RESET ALL`, or session GUCs for tenant isolation. Every query checks `security_admin.active_tenant_transactions WHERE xact_id = pg_current_xact_id_if_assigned()`; when Transaction A finishes (`COMMIT`/`ROLLBACK`), Transaction B receives a brand-new 64-bit `xid8` and cannot inherit Transaction A's context even on the exact same physical backend connection.
  - Session pooling (dedicated client mode) still executes `DISCARD ALL` on checkout/checkin and destroys errored connections via `client.release(err)`.

### 8.2 Two-Phase Cryptographic Claim Lifecycle (No Direct Runtime DML)
1. **Phase 1 (`syncpricer_auth_service`, autocommit):** Calls `security_admin.consume_sta_token(p_sta_token, p_request_id)` (`SECURITY DEFINER`). Direct `INSERT/UPDATE/DELETE/SELECT` on `security_admin.nonce_tombstones` is revoked from all runtime roles.
   - **STA v2 13-Field Pipe-Delimited Grammar:** `STA|v2|<key_id>|<tenant_id>|<subject>|<cluster>|<db>|<op_class>|<sorted_csv_scopes>|<issued_at>|<expires_at>|<nonce>|<sig_hex>`. Pipe (`|`) delimiter prevents collisions with colons in permission scopes (e.g., `price:write`). Rejects control/whitespace characters (`[[:cntrl:][:space:]]`) and non-13-part envelopes; scopes must be strictly sorted/deduplicated in UTF-8 byte order; wildcards and `'admin'` are rejected; `retention:purge` is valid ONLY with `op_class = 'retention_purge'`.
   - **12-Point Contract:** Format/regex -> allowlist & canonical sort -> operation class match -> key lookup by `key_id` enforcing positive state check (`activated_at <= clock_timestamp()` AND (`status = 'active'` OR (`status = 'retiring'` AND `retire_after IS NOT NULL` AND `clock_timestamp() <= retire_after`)), backed by table constraint `chk_sta_key_retire_deadline`) -> constant-time HMAC-SHA256 (`constant_time_bytea_equals`) -> cluster match -> `current_database()` match -> clock window (`±5s` future skew `STA_CLOCK_SKEW_FUTURE`, max age `<= 305s` from `issued_at` `STA_MAX_AGE_EXCEEDED`, expiry `STA_TOKEN_EXPIRED`, TTL `1..300s` `STA_INVALID_TTL_BOUNDS`) -> 256-bit `gen_random_bytes(32)` secret generation -> permanent append-only tombstone insert enforcing unique `nonce` (`STA_NONCE_ALREADY_CONSUMED`) & unique `request_id` (`STA_REQUEST_ID_ALREADY_USED`, `activated_xact_id NULL`, protected by `BEFORE UPDATE OR DELETE` + `BEFORE TRUNCATE` trigger `fn_protect_nonce_tombstones`).
2. **Phase 2 (`syncpricer_app_user`, inside explicit `BEGIN ... COMMIT`):** Calls `security_admin.activate_tenant_context(p_claim_id, p_authorization_secret, p_required_scope DEFAULT NULL)` (`SECURITY DEFINER`). Direct DML on `security_admin.active_tenant_transactions` is revoked from `syncpricer_app_user`.
   - Verifies `SESSION_USER = 'syncpricer_app_user'`, asserts `xact_id` is not already active (`TENANT_SWITCHING_PROHIBITED`), locks tombstone `FOR UPDATE`, rejects `activated_xact_id IS NOT NULL` (`STA_CLAIM_ALREADY_ACTIVATED`), rejects `retention_purge` tokens (`STA_ROLE_OPERATION_MISMATCH`), enforces non-empty `granted_scopes` & optional `p_required_scope` (`STA_MISSING_REQUIRED_SCOPE`), verifies SHA-256 secret hash in constant time (`STA_PROOF_FAILED`), enforces strict claim expiry without skew grace (`STA_CLAIM_EXPIRED`), stamps `activated_xact_id = pg_current_xact_id()`, and inserts authoritative claims into `security_admin.active_tenant_transactions`. Even if Phase 2 rolls back, Phase 1's signed STA nonce remains permanently consumed in `nonce_tombstones`.
3. **Retention Purge (`syncpricer_retention_worker`) & Governance Boundary:** Calls `public.purge_tenant_data_atomic(p_claim_id, p_authorization_secret, p_older_than, p_batch_limit DEFAULT 1000)` (`SECURITY DEFINER`). Strictly rejects out-of-range `p_batch_limit` outside `1..5000` (`RETENTION_INVALID_BATCH_LIMIT`, no silent clamping); derives `tenant_id` exclusively from the single-use `retention_purge` claim (zero caller `p_tenant_id`, zero GUC trust); validates `retention_policies.is_purge_authorized` and `operational_retention_days` under RLS; and deletes bounded batches via `WITH to_del AS (SELECT id ... LIMIT v_safe_limit FOR UPDATE SKIP LOCKED), deleted AS (DELETE FROM ... USING to_del d ...)` across `price_history`, `scrape_jobs`, and `sync_jobs`.
   - **Independent Owner Approval Boundary & Immutable Governance Audit (`public.retention_policies` & `public.system_audit_logs`):** Tenant administrators holding `retention:admin` can ONLY `INSERT (tenant_id, operational_retention_days)` and `UPDATE (operational_retention_days, updated_at)` (>= 14 days). `is_purge_authorized`, `authorized_by`, and `authorized_at` are column-revoked from `syncpricer_app_user`, enforced immutable by `protect_retention_authorization()`, and validated by bidirectional `chk_retention_auth_metadata` (`is_purge_authorized = false` requires `authorized_by IS NULL AND authorized_at IS NULL`; `true` requires non-empty `authorized_by` and `authorized_at <= clock_timestamp()`). `security_admin.set_retention_purge_authorization(p_tenant_id, p_authorized, p_authorized_by)` requires non-empty `p_authorized_by` on **both** grant and revocation, records authenticated `SESSION_USER` (`actor_role`) + prior state, and appends immutable `RETENTION_PURGE_AUTHORIZATION_GRANTED` / `RETENTION_PURGE_AUTHORIZATION_REVOKED` events to `public.system_audit_logs` (protected by `BEFORE UPDATE OR DELETE OR TRUNCATE` trigger `trg_protect_system_audit_logs`).
   - **Governance Identity Model (Decision L — Provisional Default vs Preferred Proposal Pending Owner Approval):** Default Revision 6.30 DDL keeps **Decision L.2** (`SECURITY INVOKER` requiring self-hosted `rolsuper`) as provisional baseline without locking in unapproved architecture, while registering **Decision L.1** (`syncpricer_governance_admin` `NOLOGIN` + `SECURITY DEFINER` + `xid8`-bound `security_admin.active_retention_approvals` under `FORCE RLS`, working without `rolsuper` on RDS, Cloud SQL & self-hosted PostgreSQL) as the **Preferred Proposal** in a segregated block strictly `PENDING OWNER APPROVAL`. In Proposal L.1, PostgreSQL's `GRANT EXECUTE ... TO syncpricer_governance_admin` ACL enforces active role activation (either `INHERIT` operator login OR explicit `SET ROLE syncpricer_governance_admin` under `NOINHERIT`), while the internal `pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')` + runtime-role blocklist supports both modes while logging `SESSION_USER`. Real operator login sessions, `NOINHERIT`/`INHERIT` grants, and `SET ROLE` behavior remain required native PostgreSQL staging checks.

### 8.3 Five-Role Hardened Upgrade Contract, Comprehensive Legacy ACL Audit & Disabled `syncpricer_audit_reader`
Migration `004` does **not** rely solely on `CREATE ROLE IF NOT EXISTS` or `PUBLIC`-only revokes: on both fresh and pre-existing dirty legacy databases, it unconditionally executes `ALTER ROLE` across all five roles (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS`, exact `NOLOGIN`/`LOGIN` & `CONNECTION LIMIT`), fails closed (`ROLE_CONTRACT_VIOLATION`) on **both** unexpected outgoing (`m.member`) and reverse (`m.roleid`) memberships, revokes `CREATE ON DATABASE` from `PUBLIC` and `ALL ON DATABASE` from all five roles, sweeps `ALL TABLES`, `ALL SEQUENCES`, and `ALL FUNCTIONS` across `public` & `security_admin` (re-granting execute ONLY on `hmac`, `digest`, and `gen_random_bytes` to `syncpricer_schema_owner`), fails closed (`LEGACY_SCHEMA_CONTRACT_VIOLATION`) on unexpected custom schemas, and then executes a **comprehensive fail-closed catalog ACL audit (`LEGACY_ACL_CONTRACT_VIOLATION`)** across `pg_database.datacl`, `pg_namespace.nspacl`, `pg_class.relacl`, `pg_proc.proacl`, and `pg_default_acl.defaclacl` so any residual direct grant to `PUBLIC` or any arbitrary pre-existing role—including legacy default privileges for non-`PUBLIC` roles—halts migration immediately before asserting the final `pg_roles` state.

| Role Name | Connection Mode | Superuser / BypassRLS | Interactive Human Shell? | Schema & Object Privileges |
| :--- | :--- | :---: | :---: | :--- |
| `syncpricer_schema_owner` | `NOLOGIN NOINHERIT` | `NOSUPERUSER NOBYPASSRLS` | N/A (`NOLOGIN`) | Owns all schemas, tables, triggers, and `SECURITY DEFINER` functions. Holds explicit execute only on required `pgcrypto` primitives. Zero broad `USING (true)` RLS policies. |
| `syncpricer_auth_service` | `LOGIN NOINHERIT` (`CONN LIMIT 10`) | `NOSUPERUSER NOBYPASSRLS` | **No** (Non-interactive service account; short-lived IAM/mTLS auth; HBA host-restricted) | `USAGE` on `public, security_admin`; `EXECUTE` ONLY on `consume_sta_token` and `authenticate_user_lookup`. Zero direct table grants. |
| `syncpricer_app_user` | `LOGIN NOINHERIT` (`CONN LIMIT 100`) | `NOSUPERUSER NOBYPASSRLS` | **No** (Non-interactive PgBouncer pool account) | `USAGE` on `public, security_admin`; `EXECUTE` on `activate_tenant_context`, `end_tenant_transaction`, RLS helpers; granular table & column grants (excludes `users.password_hash`, `products.id/tenant_id/sku/created_at`, and `retention_policies.is_purge_authorized/authorized_by/authorized_at`). Zero direct DML on `security_admin.*` or `DELETE` on history/logs. |
| `syncpricer_retention_worker` | `LOGIN NOINHERIT` (`CONN LIMIT 5`) | `NOSUPERUSER NOBYPASSRLS` | **No** (Non-interactive batch service account) | `USAGE` on `public, security_admin`; `EXECUTE` ONLY on `purge_tenant_data_atomic`, `prune_abandoned_tenant_contexts`, `get_retention_purge_tenant_id`. **Zero** direct `DELETE/SELECT/UPDATE/INSERT` on tenant tables or `retention_policies`. |
| `syncpricer_audit_reader` | **`NOLOGIN NOINHERIT`** | `NOSUPERUSER NOBYPASSRLS` | **No** (`NOLOGIN` pending Decision E) | **ZERO** schema `USAGE`, **ZERO** table grants, **ZERO** active RLS policies in default DDL. Activation proposal segregated in commented block pending Owner approval under Decision E. |

*Clarification on Service `LOGIN` vs Interactive Human Shells:* Service accounts (`auth_service`, `app_user`, `retention_worker`) carry PostgreSQL `LOGIN` attribute strictly so backend application pods/poolers can establish TLS/mTLS DB connections via rotated secrets manager credentials; host-based auth (`pg_hba.conf`), bastion segmentation, and organizational policy strictly prohibit interactive human shell / ad-hoc `psql` logins under any runtime role.

### 8.4 Global `public.users` vs Tenant-Scoped `tenant_memberships`, Granular Policies & Column Trigger
- **Schema Alignment (`NEW-SAAS/packages/database/src/schema.sql`):** `public.users` stores global identity records (`id, email, password_hash, first_name, last_name, is_email_verified, created_at`) linked to tenants via `public.tenant_memberships (tenant_id, user_id, role, is_active)`. Note: Stage 1–3.2 `schema.sql` currently lacks RLS/column-restrictions on `users` and `tenant_memberships`; Phase 3.3 migration specifies both:
  1. **Pre-Tenant Auth Lookup (`syncpricer_auth_service`):** Calls `security_admin.authenticate_user_lookup(p_email)`, which records the single normalized lookup email in `security_admin.active_auth_lookups` for the current `xid8`, evaluates `users_auth_lookup_owner` (`lower(email) = get_auth_lookup_email()`) and `memberships_auth_lookup_owner`, deletes the lookup record, and returns `password_hash` + active memberships ONLY to `syncpricer_auth_service`. Zero `USING (true)` policies needed!
  2. **Tenant-Scoped Runtime User Reads (`syncpricer_app_user`):** Granted **column-level** `SELECT (id, email, first_name, last_name, is_email_verified, created_at) ON public.users` (`password_hash` physically inaccessible -> SQLSTATE `42501`) + RLS requiring `has_current_scope('user:read') AND EXISTS (... FROM tenant_memberships WHERE tenant_id = get_current_tenant_id() AND is_active)`. Direct `INSERT/UPDATE/DELETE` on `public.users` is revoked from `syncpricer_app_user`; membership changes go through `public.tenant_memberships` (`user:read` / `user:admin`).
- **Strictly Separated Command Policies & Value-Based `BEFORE INSERT OR UPDATE` Column Trigger on `public.products`:** Zero `FOR ALL` policies exist. On `public.products`, `syncpricer_app_user` holds `SELECT`, `INSERT` (`product:create`), `DELETE` (`product:delete`), and column-level `UPDATE (retail_price, cost_price, compare_at_price, currency, stock_quantity, stock_status, name, description, is_active, updated_at)` protected by `BEFORE INSERT OR UPDATE` trigger `security_admin.enforce_product_column_scopes()`:
  - **On `INSERT` (Locked-In Value-Based Contract):** `product:create` alone permits catalog shell inserts whose post-default `NEW` row matches database defaults (`retail_price = 0.00`, `cost_price = 0.00`, `compare_at_price IS NULL`, `currency = 'USD'`, `stock_quantity = 0`, `stock_status = 'in_stock'`). Initializing non-default price fields requires `price:write` (`INSUFFICIENT_SCOPE: Price column initialization requires price:write`); initializing non-default stock fields requires `stock:write` (`INSUFFICIENT_SCOPE: Stock column initialization requires stock:write`). Explicit caller literals equal to defaults are permitted under this value-based contract because PostgreSQL `BEFORE INSERT` triggers evaluate `NEW` after defaults are applied; no `SECURITY DEFINER` wrapper RPC is introduced unless the Owner explicitly requires forbidding caller-supplied default literals. Cross-tenant `INSERT` is blocked by RLS `WITH CHECK`.
  - **On `UPDATE`:** `price:write` allows changing `retail_price`, `cost_price`, `compare_at_price`, `currency`, `updated_at` ONLY.
  - `stock:write` allows changing `stock_quantity`, `stock_status`, `updated_at` ONLY; changing `retail_price`, `cost_price`, `compare_at_price`, or `currency` without `price:write` fails (`INSUFFICIENT_SCOPE: Price column mutation requires price:write`).
  - Changing `stock_quantity` / `stock_status` without `stock:write` fails (`INSUFFICIENT_SCOPE: Stock column mutation requires stock:write`).
  - Changing `name` / `description` / `is_active` without `product:update` fails (`INSUFFICIENT_SCOPE: Product metadata mutation requires product:update`).
  - Changing `id` / `tenant_id` / `sku` / `created_at` fails at privilege check (`42501`).

### 8.5 Complete 17-Table DDL Inventory & Reconciliation with Stage 1–3.2 `schema.sql`
The executable Revision 6.29 default security DDL defines **17 tables** (covering all 13 core domain/operational tables in `public` plus 4 internal control tables in `security_admin`; Decision L.1 proposal additionally drafts `security_admin.active_retention_approvals` pending Owner approval):
- **`security_admin` (4 default internal control tables):** `sta_signing_keys`, `nonce_tombstones`, `active_tenant_transactions`, `active_auth_lookups`. *(Plus segregated Proposal L.1 `active_retention_approvals`, pending approval.)*
- **`public` (13 core multi-tenant/operational tables):** `tenants`, `users`, `tenant_memberships`, `stores`, `products`, `price_history`, `competitor_urls`, `scrape_jobs`, `sync_jobs`, `store_field_mappings`, `audit_logs`, `system_audit_logs`, `retention_policies`.
- **Stage 1–3.2 Existing `schema.sql` Migration Note:** Nine additional tables present in baseline `packages/database/src/schema.sql` (`product_categories`, `product_brands`, `import_batches`, `import_batch_rows`, `import_snapshots`, `api_keys`, `product_store_mappings`, `webhook_subscriptions`, `webhook_deliveries`) currently use `current_setting('app.current_tenant_id', true)` in `schema.sql`; upon Phase 3.3 implementation authorization, migration `004` will upgrade all nine to `security_admin.get_current_tenant_id()` + granular command policies (and add Decision A.1 `store_endpoint_configurations` or Decision A.2 `stores.endpoint_config` per Owner decision).

### 8.6 Authoritative Verified SQL Schema, Functions, Grants & RLS DDL (Default Decision L.2)
```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS security_admin;

-- 1. ROLES (Hardened Idempotent Create + Attribute Reconciliation + Membership Fail-Closed)
DO $$
DECLARE
    v_bad_member RECORD;
    v_bad_role RECORD;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_schema_owner') THEN
        CREATE ROLE syncpricer_schema_owner WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_schema_owner WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_auth_service') THEN
        CREATE ROLE syncpricer_auth_service WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
    END IF;
    ALTER ROLE syncpricer_auth_service WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_app_user') THEN
        CREATE ROLE syncpricer_app_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 100;
    END IF;
    ALTER ROLE syncpricer_app_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 100;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_retention_worker') THEN
        CREATE ROLE syncpricer_retention_worker WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;
    END IF;
    ALTER ROLE syncpricer_retention_worker WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_audit_reader') THEN
        CREATE ROLE syncpricer_audit_reader WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_audit_reader WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

    -- Fail closed if any managed role holds unexpected membership OR has unexpected members granted into it
    SELECT r.rolname AS member_role, g.rolname AS parent_role
    INTO v_bad_member
    FROM pg_auth_members m
    JOIN pg_roles r ON r.oid = m.member
    JOIN pg_roles g ON g.oid = m.roleid
    WHERE r.rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    OR g.rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Unexpected role membership (% -> %)',
            v_bad_member.member_role, v_bad_member.parent_role
            USING ERRCODE = '42501';
    END IF;

    -- Post-reconciliation contract verification across all 5 managed roles
    SELECT rolname INTO v_bad_role
    FROM pg_roles
    WHERE rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    AND (
        rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls
        OR (rolname IN ('syncpricer_schema_owner', 'syncpricer_audit_reader') AND rolcanlogin)
        OR (rolname IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker') AND NOT rolcanlogin)
        OR (rolname = 'syncpricer_auth_service' AND rolconnlimit <> 10)
        OR (rolname = 'syncpricer_app_user' AND rolconnlimit <> 100)
        OR (rolname = 'syncpricer_retention_worker' AND rolconnlimit <> 5)
    )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Post-hardening check failed for role %', v_bad_role.rolname
            USING ERRCODE = '42501';
    END IF;
END $$;

-- 1b. DATABASE, SCHEMA & LEGACY OBJECT PRIVS SWEEP (Fail-Closed on Unexpected Custom Schemas)
DO $$
DECLARE
    v_db_name text := current_database();
    v_unexpected_schema text;
BEGIN
    EXECUTE format(
        'REVOKE CREATE ON DATABASE %I FROM PUBLIC',
        v_db_name
    );
    EXECUTE format(
        'REVOKE ALL ON DATABASE %I FROM syncpricer_schema_owner, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader',
        v_db_name
    );

    SELECT nspname INTO v_unexpected_schema
    FROM pg_namespace
    WHERE nspname NOT IN ('public', 'security_admin', 'pg_catalog', 'information_schema')
      AND nspname NOT LIKE 'pg\_%' ESCAPE '\'
    ORDER BY nspname
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_SCHEMA_CONTRACT_VIOLATION: Unexpected custom schema % must be audited and remediated before Phase 3.3 rollout',
            v_unexpected_schema
            USING ERRCODE = '42501';
    END IF;
END $$;

REVOKE ALL ON SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT EXECUTE ON FUNCTION public.hmac(bytea, bytea, text), public.digest(bytea, text), public.gen_random_bytes(integer) TO syncpricer_schema_owner;
GRANT USAGE ON SCHEMA public TO syncpricer_app_user, syncpricer_retention_worker, syncpricer_auth_service, syncpricer_schema_owner;
GRANT USAGE ON SCHEMA security_admin TO syncpricer_app_user, syncpricer_retention_worker, syncpricer_auth_service, syncpricer_schema_owner;
GRANT ALL ON SCHEMA public, security_admin TO syncpricer_schema_owner;

ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON FUNCTIONS FROM PUBLIC;

-- 1c. FAIL-CLOSED RESIDUAL ACL AUDIT (Database, Schemas, Tables/Sequences, Functions & Default Privileges)
DO $$
DECLARE
    v_bad_acl RECORD;
BEGIN
    -- Database ACL: disallow PUBLIC CREATE and any non-owner direct database grantee
    SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_database d
    CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) a
    WHERE d.datname = current_database()
      AND (
          (a.grantee = 0 AND a.privilege_type NOT IN ('CONNECT', 'TEMPORARY'))
          OR (a.grantee <> 0 AND a.grantee <> d.datdba)
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Database % has unexpected ACL grant (% on %) to %',
            current_database(), v_bad_acl.privilege_type, 'DATABASE', v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Schema ACL (public, security_admin): disallow PUBLIC, arbitrary grantees, audit_reader, or CREATE on runtime roles
    SELECT n.nspname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_namespace n
    CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND (
          a.grantee = 0
          OR (
              pg_get_userbyid(a.grantee) NOT IN (
                  'syncpricer_schema_owner', 'syncpricer_auth_service',
                  'syncpricer_app_user', 'syncpricer_retention_worker'
              )
              AND a.grantee <> n.nspowner
              AND pg_get_userbyid(a.grantee) <> 'pg_database_owner'
          )
          OR (
              pg_get_userbyid(a.grantee) IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker')
              AND a.privilege_type <> 'USAGE'
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Schema % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Relation & Sequence ACL (public, security_admin): fail closed on PUBLIC or any non-owner residual grantee
    SELECT n.nspname || '.' || c.relname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault(CASE WHEN c.relkind = 'S' THEN 's'::"char" ELSE 'r'::"char" END, c.relowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')
      AND (
          a.grantee = 0
          OR (a.grantee <> c.relowner AND pg_get_userbyid(a.grantee) <> 'syncpricer_schema_owner')
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Object % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Function & Procedure ACL (public, security_admin): fail closed on PUBLIC or any residual grantee (except pgcrypto owner grants)
    SELECT n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND (
          a.grantee = 0
          OR (
              a.grantee <> p.proowner
              AND NOT (
                  pg_get_userbyid(a.grantee) = 'syncpricer_schema_owner'
                  AND n.nspname = 'public'
                  AND p.proname IN ('hmac', 'digest', 'gen_random_bytes')
              )
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Routine % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Default Privileges ACL (pg_default_acl): fail closed on any non-grantor entry (PUBLIC or any role across tables/sequences/functions/types)
    SELECT COALESCE(n.nspname, '<GLOBAL>') || ' [for=' || pg_get_userbyid(d.defaclrole) || ', type=' || d.defaclobjtype::text || ']' AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE (d.defaclnamespace = 0 OR n.nspname IN ('public', 'security_admin'))
      AND a.grantee <> d.defaclrole
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Residual default privilege in % (% granted to %)',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;
END $$;

-- 2. SECURITY_ADMIN INFRASTRUCTURE TABLES
CREATE TABLE security_admin.sta_signing_keys (
    key_id text PRIMARY KEY,
    key_secret bytea NOT NULL,
    algorithm text NOT NULL DEFAULT 'sha256',
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retiring', 'retired')),
    activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    retire_after timestamptz,
    retired_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT chk_sta_key_retire_deadline CHECK (status <> 'retiring' OR retire_after IS NOT NULL)
);
ALTER TABLE security_admin.sta_signing_keys OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.sta_signing_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.sta_signing_keys FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.sta_signing_keys FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT ON TABLE security_admin.sta_signing_keys TO syncpricer_schema_owner;
CREATE POLICY sta_keys_owner_select ON security_admin.sta_signing_keys FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service');

CREATE TABLE security_admin.nonce_tombstones (
    nonce text PRIMARY KEY,
    claim_id uuid UNIQUE NOT NULL,
    request_id uuid UNIQUE NOT NULL,
    key_id text NOT NULL,
    tenant_id uuid NOT NULL,
    worker_subject text NOT NULL,
    operation_class text NOT NULL CHECK (operation_class IN ('app_transaction', 'background_job', 'retention_purge')),
    granted_scopes text[] NOT NULL,
    token_hash text NOT NULL,
    secret_hash bytea NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    activated_xact_id xid8 UNIQUE,
    activated_at timestamptz
);
ALTER TABLE security_admin.nonce_tombstones OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.nonce_tombstones ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.nonce_tombstones FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.nonce_tombstones FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE ON TABLE security_admin.nonce_tombstones TO syncpricer_schema_owner;
CREATE POLICY tombstones_owner_select ON security_admin.nonce_tombstones FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker'));
CREATE POLICY tombstones_owner_insert ON security_admin.nonce_tombstones FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER = 'syncpricer_auth_service');
CREATE POLICY tombstones_owner_update ON security_admin.nonce_tombstones FOR UPDATE TO syncpricer_schema_owner
    USING (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker'))
    WITH CHECK (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker') AND activated_xact_id IS NOT NULL);

CREATE OR REPLACE FUNCTION security_admin.fn_protect_nonce_tombstones()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
        RAISE EXCEPTION 'TOMBSTONE_DELETION_PROHIBITED: security_admin.nonce_tombstones is permanently append-only'
            USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' THEN
        IF OLD.activated_xact_id IS NOT NULL OR OLD.activated_at IS NOT NULL THEN
            RAISE EXCEPTION 'TOMBSTONE_ALREADY_ACTIVATED: Single-use activation fields are immutable once stamped'
                USING ERRCODE = '42501';
        END IF;
        IF NEW.nonce IS DISTINCT FROM OLD.nonce
           OR NEW.claim_id IS DISTINCT FROM OLD.claim_id
           OR NEW.request_id IS DISTINCT FROM OLD.request_id
           OR NEW.key_id IS DISTINCT FROM OLD.key_id
           OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
           OR NEW.worker_subject IS DISTINCT FROM OLD.worker_subject
           OR NEW.operation_class IS DISTINCT FROM OLD.operation_class
           OR NEW.granted_scopes IS DISTINCT FROM OLD.granted_scopes
           OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
           OR NEW.secret_hash IS DISTINCT FROM OLD.secret_hash
           OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
           OR NEW.consumed_at IS DISTINCT FROM OLD.consumed_at
           OR NEW.activated_xact_id IS NULL
           OR NEW.activated_at IS NULL THEN
            RAISE EXCEPTION 'TOMBSTONE_TAMPERING_PROHIBITED: Immutable tombstone claim attributes cannot be altered'
                USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.fn_protect_nonce_tombstones() OWNER TO syncpricer_schema_owner;
CREATE TRIGGER trg_protect_tombstones_dml BEFORE UPDATE OR DELETE ON security_admin.nonce_tombstones
    FOR EACH ROW EXECUTE FUNCTION security_admin.fn_protect_nonce_tombstones();
CREATE TRIGGER trg_protect_tombstones_truncate BEFORE TRUNCATE ON security_admin.nonce_tombstones
    FOR EACH STATEMENT EXECUTE FUNCTION security_admin.fn_protect_nonce_tombstones();

CREATE UNLOGGED TABLE security_admin.active_tenant_transactions (
    xact_id xid8 PRIMARY KEY,
    claim_id uuid UNIQUE NOT NULL,
    backend_pid integer NOT NULL,
    tenant_id uuid NOT NULL,
    worker_subject text NOT NULL,
    operation_class text NOT NULL CHECK (operation_class IN ('app_transaction', 'background_job', 'retention_purge')),
    granted_scopes text[] NOT NULL,
    registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL
);
ALTER TABLE security_admin.active_tenant_transactions OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_tenant_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_tenant_transactions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_tenant_transactions FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE security_admin.active_tenant_transactions TO syncpricer_schema_owner;
CREATE POLICY active_tx_owner_select ON security_admin.active_tenant_transactions FOR SELECT TO syncpricer_schema_owner
    USING (xact_id = pg_current_xact_id_if_assigned() OR (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0));
CREATE POLICY active_tx_owner_insert ON security_admin.active_tenant_transactions FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker') AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY active_tx_owner_update_lock ON security_admin.active_tenant_transactions FOR UPDATE TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0)
    WITH CHECK (false);
CREATE POLICY active_tx_owner_delete ON security_admin.active_tenant_transactions FOR DELETE TO syncpricer_schema_owner
    USING ((SESSION_USER = 'syncpricer_app_user' AND xact_id = pg_current_xact_id_if_assigned()) OR (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0));

CREATE UNLOGGED TABLE security_admin.active_auth_lookups (
    xact_id xid8 PRIMARY KEY,
    backend_pid integer NOT NULL,
    normalized_email text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_auth_lookups OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_auth_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_auth_lookups FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_auth_lookups FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, DELETE ON TABLE security_admin.active_auth_lookups TO syncpricer_schema_owner;
CREATE POLICY auth_lookup_owner_select ON security_admin.active_auth_lookups FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY auth_lookup_owner_insert ON security_admin.active_auth_lookups FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY auth_lookup_owner_delete ON security_admin.active_auth_lookups FOR DELETE TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());

-- 3. CORE HELPER & CRYPTO FUNCTIONS
CREATE OR REPLACE FUNCTION security_admin.constant_time_bytea_equals(p_a bytea, p_b bytea)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE STRICT
SET search_path = pg_catalog
AS $$
DECLARE
    v_len integer;
    v_diff integer := 0;
    i integer;
BEGIN
    v_len := octet_length(p_a);
    IF v_len <> octet_length(p_b) THEN
        RETURN false;
    END IF;
    FOR i IN 0 .. (v_len - 1) LOOP
        v_diff := v_diff | (get_byte(p_a, i) # get_byte(p_b, i));
    END LOOP;
    RETURN v_diff = 0;
END;
$$;
ALTER FUNCTION security_admin.constant_time_bytea_equals(bytea, bytea) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.constant_time_bytea_equals(bytea, bytea) FROM PUBLIC;

CREATE OR REPLACE FUNCTION security_admin.get_current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT tenant_id
    FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND operation_class IN ('app_transaction', 'background_job')
      AND expires_at >= clock_timestamp();
$$;
ALTER FUNCTION security_admin.get_current_tenant_id() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_current_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_current_tenant_id() TO syncpricer_app_user, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.has_current_scope(p_scope text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM security_admin.active_tenant_transactions
        WHERE xact_id = pg_current_xact_id_if_assigned()
          AND operation_class IN ('app_transaction', 'background_job')
          AND expires_at >= clock_timestamp()
          AND p_scope = ANY(granted_scopes)
    );
$$;
ALTER FUNCTION security_admin.has_current_scope(text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.has_current_scope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.has_current_scope(text) TO syncpricer_app_user, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.get_retention_purge_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT tenant_id
    FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND operation_class = 'retention_purge'
      AND 'retention:purge' = ANY(granted_scopes)
      AND expires_at >= clock_timestamp();
$$;
ALTER FUNCTION security_admin.get_retention_purge_tenant_id() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_retention_purge_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_retention_purge_tenant_id() TO syncpricer_retention_worker, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.get_auth_lookup_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT normalized_email
    FROM security_admin.active_auth_lookups
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND SESSION_USER = 'syncpricer_auth_service';
$$;
ALTER FUNCTION security_admin.get_auth_lookup_email() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_auth_lookup_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_auth_lookup_email() TO syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.authenticate_user_lookup(p_email text)
RETURNS TABLE (
    out_user_id uuid,
    out_email text,
    out_password_hash text,
    out_is_email_verified boolean,
    out_memberships jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_norm_email text;
    v_xact xid8;
    v_user RECORD;
    v_memberships jsonb;
BEGIN
    IF SESSION_USER <> 'syncpricer_auth_service' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot perform authentication lookup', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_email IS NULL OR btrim(p_email) = '' THEN
        RAISE EXCEPTION 'AUTH_INVALID_EMAIL' USING ERRCODE = '22023';
    END IF;

    v_norm_email := lower(btrim(p_email));
    v_xact := pg_current_xact_id();

    INSERT INTO security_admin.active_auth_lookups (xact_id, backend_pid, normalized_email)
    VALUES (v_xact, pg_backend_pid(), v_norm_email)
    ON CONFLICT (xact_id) DO UPDATE SET normalized_email = EXCLUDED.normalized_email;

    SELECT u.id, u.email::text, u.password_hash::text, u.is_email_verified
    INTO v_user
    FROM public.users u
    WHERE lower(u.email) = v_norm_email;

    IF FOUND THEN
        SELECT COALESCE(
            jsonb_agg(jsonb_build_object('tenant_id', tm.tenant_id, 'role', tm.role) ORDER BY tm.tenant_id),
            '[]'::jsonb
        )
        INTO v_memberships
        FROM public.tenant_memberships tm
        WHERE tm.user_id = v_user.id AND tm.is_active = true;
    END IF;

    DELETE FROM security_admin.active_auth_lookups WHERE xact_id = v_xact;

    IF v_user.id IS NOT NULL THEN
        RETURN QUERY SELECT v_user.id, v_user.email, v_user.password_hash, v_user.is_email_verified, v_memberships;
    END IF;
END;
$$;
ALTER FUNCTION security_admin.authenticate_user_lookup(text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.authenticate_user_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.authenticate_user_lookup(text) TO syncpricer_auth_service;

-- 4. PHASE 1: TOKEN CONSUMPTION & TOMBSTONE CREATION
CREATE OR REPLACE FUNCTION security_admin.consume_sta_token(
    p_sta_token text,
    p_request_id uuid
)
RETURNS TABLE (
    out_claim_id uuid,
    out_tenant_id uuid,
    out_scope text,
    out_authorization_secret bytea,
    out_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_parts text[];
    v_prefix text;
    v_version text;
    v_key_id text;
    v_tenant_id uuid;
    v_subject text;
    v_cluster text;
    v_db_name text;
    v_op_class text;
    v_scope_csv text;
    v_scopes text[];
    v_issued_at bigint;
    v_expires_at bigint;
    v_nonce text;
    v_received_sig text;
    v_payload text;
    v_key_rec RECORD;
    v_computed_sig bytea;
    v_received_sig_bytes bytea;
    v_claim_id uuid;
    v_auth_secret bytea;
    v_secret_hash bytea;
    v_token_hash text;
    v_constraint text;
    v_allowed_scopes text[] := ARRAY[
        'tenant:read', 'user:read', 'user:admin',
        'product:read', 'product:create', 'price:write', 'stock:write', 'product:update', 'product:delete',
        'store:read', 'store:write', 'mapping:read', 'mapping:manage',
        'competitor:read', 'competitor:write', 'job:read', 'job:manage',
        'audit:read', 'audit:write', 'retention:read', 'retention:admin', 'retention:purge'
    ];
    i integer;
BEGIN
    IF SESSION_USER <> 'syncpricer_auth_service' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % is not authorized to consume STA tokens', SESSION_USER
            USING ERRCODE = '42501';
    END IF;

    IF p_sta_token IS NULL OR p_request_id IS NULL THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Token and request_id are required' USING ERRCODE = '22023';
    END IF;
    IF p_sta_token ~ '[[:cntrl:][:space:]]' THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Control characters or whitespace prohibited' USING ERRCODE = '22023';
    END IF;

    -- Format: STA|v2|key_id|tenant_id|subject|cluster|db|op_class|scopes|issued_at|expires_at|nonce|sig_hex
    v_parts := string_to_array(p_sta_token, '|');
    IF array_length(v_parts, 1) IS DISTINCT FROM 13 THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Expected 13 pipe-delimited fields' USING ERRCODE = '22023';
    END IF;

    v_prefix       := v_parts[1];
    v_version      := v_parts[2];
    v_key_id       := v_parts[3];
    v_subject      := v_parts[5];
    v_cluster      := v_parts[6];
    v_db_name      := v_parts[7];
    v_op_class     := v_parts[8];
    v_scope_csv    := v_parts[9];
    v_nonce        := v_parts[12];
    v_received_sig := v_parts[13];

    IF v_prefix <> 'STA' OR v_version <> 'v2' THEN
        RAISE EXCEPTION 'STA_UNSUPPORTED_VERSION: Expected STA|v2' USING ERRCODE = '22023';
    END IF;
    IF v_key_id !~ '^[a-zA-Z0-9_-]{3,64}$' THEN
        RAISE EXCEPTION 'STA_MALFORMED_KEY_ID' USING ERRCODE = '22023';
    END IF;
    IF v_parts[4] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_TENANT_UUID' USING ERRCODE = '22023';
    END IF;
    v_tenant_id := v_parts[4]::uuid;
    IF v_subject !~ '^[a-zA-Z0-9_.:@-]{1,128}$' THEN
        RAISE EXCEPTION 'STA_INVALID_SUBJECT' USING ERRCODE = '22023';
    END IF;
    IF v_cluster !~ '^[a-zA-Z0-9._-]{1,64}$' THEN
        RAISE EXCEPTION 'STA_INVALID_CLUSTER_FIELD' USING ERRCODE = '22023';
    END IF;
    IF v_db_name !~ '^[a-zA-Z0-9_-]{1,63}$' THEN
        RAISE EXCEPTION 'STA_INVALID_DATABASE_FIELD' USING ERRCODE = '22023';
    END IF;
    IF v_nonce !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_NONCE' USING ERRCODE = '22023';
    END IF;
    IF v_parts[10] !~ '^[1-9][0-9]{8,12}$' OR v_parts[11] !~ '^[1-9][0-9]{8,12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_TIMESTAMPS' USING ERRCODE = '22023';
    END IF;
    v_issued_at := v_parts[10]::bigint;
    v_expires_at := v_parts[11]::bigint;
    IF v_expires_at <= v_issued_at OR (v_expires_at - v_issued_at) > 300 THEN
        RAISE EXCEPTION 'STA_INVALID_TTL_BOUNDS' USING ERRCODE = '22023';
    END IF;
    IF v_received_sig !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'STA_MALFORMED_SIGNATURE' USING ERRCODE = '28000';
    END IF;

    -- Signed bytes = exact UTF-8 representation prior to final '|sig_hex' (length - 65)
    v_payload := substring(p_sta_token FROM 1 FOR (char_length(p_sta_token) - 65));

    -- Scope canonicalization & allowlist validation
    IF v_scope_csv IS NULL OR v_scope_csv = '' THEN
        RAISE EXCEPTION 'STA_EMPTY_SCOPE' USING ERRCODE = '22023';
    END IF;
    v_scopes := string_to_array(v_scope_csv, ',');
    FOR i IN 1 .. array_length(v_scopes, 1) LOOP
        IF NOT (v_scopes[i] = ANY(v_allowed_scopes)) THEN
            RAISE EXCEPTION 'STA_PROHIBITED_SCOPE: %', v_scopes[i] USING ERRCODE = '42501';
        END IF;
        IF i > 1 AND NOT (convert_to(v_scopes[i-1], 'UTF8') < convert_to(v_scopes[i], 'UTF8')) THEN
            RAISE EXCEPTION 'STA_NON_CANONICAL_SCOPE: Scopes must be strictly sorted and deduplicated' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    -- Operation class binding check
    IF v_op_class = 'retention_purge' THEN
        IF v_scopes <> ARRAY['retention:purge'] THEN
            RAISE EXCEPTION 'STA_SCOPE_CLASS_MISMATCH: retention_purge may only hold retention:purge' USING ERRCODE = '42501';
        END IF;
    ELSIF v_op_class IN ('app_transaction', 'background_job') THEN
        IF 'retention:purge' = ANY(v_scopes) THEN
            RAISE EXCEPTION 'STA_SCOPE_CLASS_MISMATCH: operational tokens cannot carry retention:purge' USING ERRCODE = '42501';
        END IF;
    ELSE
        RAISE EXCEPTION 'STA_INVALID_OP_CLASS: %', v_op_class USING ERRCODE = '22023';
    END IF;

    -- Signing key retrieval with positive state & activation window checks
    SELECT key_secret, status, activated_at, retire_after INTO v_key_rec
    FROM security_admin.sta_signing_keys
    WHERE key_id = v_key_id;

    IF NOT FOUND
       OR v_key_rec.activated_at IS NULL
       OR v_key_rec.activated_at > clock_timestamp()
       OR NOT (
           v_key_rec.status = 'active'
           OR (
               v_key_rec.status = 'retiring'
               AND v_key_rec.retire_after IS NOT NULL
               AND clock_timestamp() <= v_key_rec.retire_after
           )
       ) THEN
        RAISE EXCEPTION 'UNKNOWN_OR_INACTIVE_AUTH_KEY: %', v_key_id USING ERRCODE = '28000';
    END IF;

    -- Constant-time HMAC-SHA256 verification
    v_computed_sig := hmac(convert_to(v_payload, 'UTF8'), v_key_rec.key_secret, 'sha256');
    v_received_sig_bytes := decode(v_received_sig, 'hex');
    IF NOT security_admin.constant_time_bytea_equals(v_computed_sig, v_received_sig_bytes) THEN
        RAISE EXCEPTION 'INVALID_STA_SIGNATURE' USING ERRCODE = '28000';
    END IF;

    -- Cluster, DB, and Timestamp checks AFTER cryptographic verification
    IF v_cluster <> 'sp-db-cluster-primary' THEN
        RAISE EXCEPTION 'TARGET_CLUSTER_MISMATCH: %', v_cluster USING ERRCODE = '28000';
    END IF;
    IF v_db_name <> current_database() THEN
        RAISE EXCEPTION 'TARGET_DATABASE_MISMATCH: % <> %', v_db_name, current_database() USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() < (to_timestamp(v_issued_at) - INTERVAL '5 seconds') THEN
        RAISE EXCEPTION 'STA_CLOCK_SKEW_FUTURE' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > (to_timestamp(v_issued_at) + INTERVAL '305 seconds') THEN
        RAISE EXCEPTION 'STA_MAX_AGE_EXCEEDED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > (to_timestamp(v_expires_at) + INTERVAL '5 seconds') THEN
        RAISE EXCEPTION 'STA_TOKEN_EXPIRED' USING ERRCODE = '28000';
    END IF;

    -- Generate 256-bit proof-of-possession secret & permanent tombstone
    v_claim_id := gen_random_uuid();
    v_auth_secret := gen_random_bytes(32);
    v_secret_hash := digest(v_auth_secret, 'sha256');
    v_token_hash := encode(digest(convert_to(p_sta_token, 'UTF8'), 'sha256'), 'hex');

    BEGIN
        INSERT INTO security_admin.nonce_tombstones (
            nonce, claim_id, request_id, key_id, tenant_id, worker_subject,
            operation_class, granted_scopes, token_hash, secret_hash, expires_at
        ) VALUES (
            v_nonce, v_claim_id, p_request_id, v_key_id, v_tenant_id, v_subject,
            v_op_class, v_scopes, v_token_hash, v_secret_hash, to_timestamp(v_expires_at)
        );
    EXCEPTION WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
        IF v_constraint LIKE '%request_id%' THEN
            RAISE EXCEPTION 'STA_REQUEST_ID_ALREADY_USED' USING ERRCODE = '23505';
        ELSE
            RAISE EXCEPTION 'STA_NONCE_ALREADY_CONSUMED' USING ERRCODE = '23505';
        END IF;
    END;

    RETURN QUERY SELECT v_claim_id, v_tenant_id, v_scope_csv, v_auth_secret, to_timestamp(v_expires_at);
END;
$$;
ALTER FUNCTION security_admin.consume_sta_token(text, uuid) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.consume_sta_token(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.consume_sta_token(text, uuid) TO syncpricer_auth_service;

-- 5. PHASE 2: CONTEXT ACTIVATION & LIFECYCLE
CREATE OR REPLACE FUNCTION security_admin.activate_tenant_context(
    p_claim_id uuid,
    p_authorization_secret bytea,
    p_required_scope text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_rec RECORD;
    v_current_xact xid8;
    v_secret_digest bytea;
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot activate tenant context', SESSION_USER
            USING ERRCODE = '42501';
    END IF;

    IF p_claim_id IS NULL OR p_authorization_secret IS NULL THEN
        RAISE EXCEPTION 'STA_INVALID_ACTIVATION_PARAMS' USING ERRCODE = '22023';
    END IF;

    v_current_xact := pg_current_xact_id();
    IF EXISTS (SELECT 1 FROM security_admin.active_tenant_transactions WHERE xact_id = v_current_xact) THEN
        RAISE EXCEPTION 'TENANT_SWITCHING_PROHIBITED' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_rec
    FROM security_admin.nonce_tombstones
    WHERE claim_id = p_claim_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'STA_CLAIM_NOT_FOUND' USING ERRCODE = '28000';
    END IF;
    IF v_rec.activated_xact_id IS NOT NULL THEN
        RAISE EXCEPTION 'STA_CLAIM_ALREADY_ACTIVATED' USING ERRCODE = '28000';
    END IF;
    IF v_rec.operation_class NOT IN ('app_transaction', 'background_job') THEN
        RAISE EXCEPTION 'STA_ROLE_OPERATION_MISMATCH' USING ERRCODE = '42501';
    END IF;
    IF array_length(v_rec.granted_scopes, 1) IS NULL OR array_length(v_rec.granted_scopes, 1) < 1 THEN
        RAISE EXCEPTION 'STA_EMPTY_SCOPE' USING ERRCODE = '22023';
    END IF;
    IF p_required_scope IS NOT NULL AND NOT (p_required_scope = ANY(v_rec.granted_scopes)) THEN
        RAISE EXCEPTION 'STA_MISSING_REQUIRED_SCOPE: Claim lacks required scope %', p_required_scope
            USING ERRCODE = '42501';
    END IF;

    v_secret_digest := digest(p_authorization_secret, 'sha256');
    IF NOT security_admin.constant_time_bytea_equals(v_secret_digest, v_rec.secret_hash) THEN
        RAISE EXCEPTION 'STA_PROOF_FAILED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > v_rec.expires_at THEN
        RAISE EXCEPTION 'STA_CLAIM_EXPIRED' USING ERRCODE = '28000';
    END IF;

    UPDATE security_admin.nonce_tombstones
    SET activated_xact_id = v_current_xact,
        activated_at = clock_timestamp()
    WHERE claim_id = p_claim_id;

    INSERT INTO security_admin.active_tenant_transactions (
        xact_id, claim_id, backend_pid, tenant_id, worker_subject, operation_class, granted_scopes, expires_at
    ) VALUES (
        v_current_xact, v_rec.claim_id, pg_backend_pid(), v_rec.tenant_id, v_rec.worker_subject,
        v_rec.operation_class, v_rec.granted_scopes, v_rec.expires_at
    );

    RETURN true;
END;
$$;
ALTER FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.end_tenant_transaction()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
BEGIN
    DELETE FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned();
END;
$$;
ALTER FUNCTION security_admin.end_tenant_transaction() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.end_tenant_transaction() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.end_tenant_transaction() TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.prune_abandoned_tenant_contexts()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
DECLARE
    v_pruned integer := 0;
BEGIN
    IF SESSION_USER <> 'syncpricer_retention_worker' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Unauthorized caller %', SESSION_USER USING ERRCODE = '42501';
    END IF;
    IF current_setting('max_prepared_transactions')::integer <> 0 THEN
        RAISE EXCEPTION 'PREPARED_TRANSACTIONS_ENABLED: Unsafe configuration, aborting pruning' USING ERRCODE = '55000';
    END IF;

    WITH dead AS (
        SELECT att.xact_id
        FROM security_admin.active_tenant_transactions att
        LEFT JOIN pg_stat_activity psa ON att.backend_pid = psa.pid
        WHERE (
            pg_xact_status(att.xact_id) IN ('committed', 'aborted')
            OR (
                pg_xact_status(att.xact_id) IS NULL
                AND psa.pid IS NULL
                AND att.registered_at < (clock_timestamp() - INTERVAL '24 hours')
            )
        )
        FOR UPDATE OF att SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM security_admin.active_tenant_transactions att
        USING dead d
        WHERE att.xact_id = d.xact_id
        RETURNING att.xact_id
    )
    SELECT count(*) INTO v_pruned FROM deleted;
    RETURN v_pruned;
END;
$$;
ALTER FUNCTION security_admin.prune_abandoned_tenant_contexts() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.prune_abandoned_tenant_contexts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.prune_abandoned_tenant_contexts() TO syncpricer_retention_worker;

-- 6. ALL TENANT & SECURITY TABLES UNDER FORCE ROW LEVEL SECURITY
CREATE TABLE public.tenants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug varchar(64) UNIQUE NOT NULL,
    name varchar(255) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.tenants OWNER TO syncpricer_schema_owner;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenants FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT ON public.tenants TO syncpricer_app_user, syncpricer_schema_owner;
CREATE POLICY tenants_select_app ON public.tenants FOR SELECT TO syncpricer_app_user
    USING (id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('tenant:read'));

CREATE TABLE public.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email varchar(255) UNIQUE NOT NULL,
    password_hash varchar(255) NOT NULL,
    first_name varchar(100),
    last_name varchar(100),
    is_email_verified boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.users OWNER TO syncpricer_schema_owner;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.users FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
-- Column-level SELECT on non-credential columns ONLY (password_hash excluded!)
GRANT SELECT (id, email, first_name, last_name, is_email_verified, created_at) ON public.users TO syncpricer_app_user;
GRANT SELECT, INSERT, UPDATE ON public.users TO syncpricer_schema_owner;

CREATE TABLE public.tenant_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('owner', 'admin', 'operator', 'viewer')),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, user_id)
);
ALTER TABLE public.tenant_memberships OWNER TO syncpricer_schema_owner;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenant_memberships FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_memberships TO syncpricer_app_user, syncpricer_schema_owner;

CREATE POLICY users_tenant_members_select ON public.users FOR SELECT TO syncpricer_app_user
    USING (
        security_admin.has_current_scope('user:read')
        AND EXISTS (
            SELECT 1 FROM public.tenant_memberships tm
            WHERE tm.user_id = users.id
              AND tm.tenant_id = security_admin.get_current_tenant_id()
              AND tm.is_active = true
        )
    );
-- Narrow, transaction-scoped global auth lookup policy ONLY for active lookup email (zero USING (true))
CREATE POLICY users_auth_lookup_owner ON public.users FOR SELECT TO syncpricer_schema_owner
    USING (lower(email) = security_admin.get_auth_lookup_email());

CREATE POLICY memberships_select ON public.tenant_memberships FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:read'));
CREATE POLICY memberships_insert ON public.tenant_memberships FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_update ON public.tenant_memberships FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_delete ON public.tenant_memberships FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_auth_lookup_owner ON public.tenant_memberships FOR SELECT TO syncpricer_schema_owner
    USING (user_id IN (SELECT u.id FROM public.users u WHERE lower(u.email) = security_admin.get_auth_lookup_email()));

CREATE TABLE public.stores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name varchar(255) NOT NULL,
    platform varchar(50) NOT NULL,
    url varchar(500) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id)
);
ALTER TABLE public.stores OWNER TO syncpricer_schema_owner;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.stores FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stores TO syncpricer_app_user;
CREATE POLICY stores_select ON public.stores FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:read'));
CREATE POLICY stores_insert ON public.stores FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));
CREATE POLICY stores_update ON public.stores FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));
CREATE POLICY stores_delete ON public.stores FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));

CREATE TABLE public.products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    sku varchar(100) NOT NULL,
    name varchar(500) NOT NULL,
    retail_price numeric(15,2) NOT NULL DEFAULT 0.00,
    cost_price numeric(15,2) NOT NULL DEFAULT 0.00,
    compare_at_price numeric(15,2),
    currency varchar(3) NOT NULL DEFAULT 'USD',
    stock_quantity integer NOT NULL DEFAULT 0,
    stock_status varchar(32) NOT NULL DEFAULT 'in_stock',
    description text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, sku)
);
ALTER TABLE public.products OWNER TO syncpricer_schema_owner;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.products FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, DELETE ON public.products TO syncpricer_app_user;
-- Column-level UPDATE grant excludes id, tenant_id, sku, created_at
GRANT UPDATE (retail_price, cost_price, compare_at_price, currency, stock_quantity, stock_status, name, description, is_active, updated_at) ON public.products TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.enforce_product_column_scopes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT security_admin.has_current_scope('product:create') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Product creation requires product:create' USING ERRCODE = '42501';
        END IF;
        IF (NEW.retail_price IS DISTINCT FROM 0.00
            OR NEW.cost_price IS DISTINCT FROM 0.00
            OR NEW.compare_at_price IS NOT NULL
            OR NEW.currency IS DISTINCT FROM 'USD')
           AND NOT security_admin.has_current_scope('price:write') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Price column initialization requires price:write' USING ERRCODE = '42501';
        END IF;
        IF (NEW.stock_quantity IS DISTINCT FROM 0
            OR NEW.stock_status IS DISTINCT FROM 'in_stock')
           AND NOT security_admin.has_current_scope('stock:write') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Stock column initialization requires stock:write' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.sku IS DISTINCT FROM OLD.sku OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'IMMUTABLE_COLUMN_MODIFICATION_PROHIBITED' USING ERRCODE = '42501';
    END IF;
    IF (NEW.retail_price IS DISTINCT FROM OLD.retail_price
        OR NEW.cost_price IS DISTINCT FROM OLD.cost_price
        OR NEW.compare_at_price IS DISTINCT FROM OLD.compare_at_price
        OR NEW.currency IS DISTINCT FROM OLD.currency)
       AND NOT security_admin.has_current_scope('price:write') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Price column mutation requires price:write' USING ERRCODE = '42501';
    END IF;
    IF (NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity
        OR NEW.stock_status IS DISTINCT FROM OLD.stock_status)
       AND NOT security_admin.has_current_scope('stock:write') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Stock column mutation requires stock:write' USING ERRCODE = '42501';
    END IF;
    IF (NEW.name IS DISTINCT FROM OLD.name
        OR NEW.description IS DISTINCT FROM OLD.description
        OR NEW.is_active IS DISTINCT FROM OLD.is_active)
       AND NOT security_admin.has_current_scope('product:update') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Product metadata mutation requires product:update' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.enforce_product_column_scopes() OWNER TO syncpricer_schema_owner;
CREATE TRIGGER trg_enforce_product_column_scopes BEFORE INSERT OR UPDATE ON public.products
    FOR EACH ROW EXECUTE FUNCTION security_admin.enforce_product_column_scopes();

CREATE POLICY products_select ON public.products FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:read'));
CREATE POLICY products_insert ON public.products FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:create'));
CREATE POLICY products_update ON public.products FOR UPDATE TO syncpricer_app_user
    USING (
        tenant_id = security_admin.get_current_tenant_id()
        AND (
            security_admin.has_current_scope('price:write')
            OR security_admin.has_current_scope('stock:write')
            OR security_admin.has_current_scope('product:update')
        )
    )
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY products_delete ON public.products FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:delete'));

CREATE TABLE public.price_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    old_price numeric(15,2) NOT NULL,
    new_price numeric(15,2) NOT NULL,
    is_legal_hold boolean NOT NULL DEFAULT false,
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.price_history OWNER TO syncpricer_schema_owner;
ALTER TABLE public.price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_history FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.price_history FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT ON public.price_history TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.price_history TO syncpricer_schema_owner;
-- Note: syncpricer_retention_worker has ZERO direct DELETE or SELECT privileges on price_history!

CREATE POLICY price_history_select_app ON public.price_history FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:read'));
CREATE POLICY price_history_insert_app ON public.price_history FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('price:write'));
CREATE POLICY price_history_purge_select_owner ON public.price_history FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY price_history_purge_update_lock_owner ON public.price_history FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY price_history_purge_delete_owner ON public.price_history FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE public.competitor_urls (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    url text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.competitor_urls OWNER TO syncpricer_schema_owner;
ALTER TABLE public.competitor_urls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_urls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.competitor_urls FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.competitor_urls TO syncpricer_app_user;
CREATE POLICY competitor_select ON public.competitor_urls FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:read'));
CREATE POLICY competitor_insert ON public.competitor_urls FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));
CREATE POLICY competitor_update ON public.competitor_urls FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));
CREATE POLICY competitor_delete ON public.competitor_urls FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));

CREATE TABLE public.scrape_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'PENDING',
    is_legal_hold boolean NOT NULL DEFAULT false,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.scrape_jobs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.scrape_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrape_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.scrape_jobs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE ON public.scrape_jobs TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.scrape_jobs TO syncpricer_schema_owner;
CREATE POLICY scrape_jobs_select ON public.scrape_jobs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('job:manage')));
CREATE POLICY scrape_jobs_insert ON public.scrape_jobs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY scrape_jobs_update ON public.scrape_jobs FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY scrape_jobs_purge_select_owner ON public.scrape_jobs FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY scrape_jobs_purge_update_lock_owner ON public.scrape_jobs FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY scrape_jobs_purge_delete_owner ON public.scrape_jobs FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE public.sync_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'PENDING',
    is_legal_hold boolean NOT NULL DEFAULT false,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.sync_jobs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sync_jobs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE ON public.sync_jobs TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.sync_jobs TO syncpricer_schema_owner;
CREATE POLICY sync_jobs_select ON public.sync_jobs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('job:manage')));
CREATE POLICY sync_jobs_insert ON public.sync_jobs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY sync_jobs_update ON public.sync_jobs FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY sync_jobs_purge_select_owner ON public.sync_jobs FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY sync_jobs_purge_update_lock_owner ON public.sync_jobs FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY sync_jobs_purge_delete_owner ON public.sync_jobs FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE public.store_field_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    store_id uuid NOT NULL,
    mapping_type varchar(50) NOT NULL,
    version integer NOT NULL DEFAULT 1,
    is_active boolean NOT NULL DEFAULT true,
    config jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE CASCADE
);
ALTER TABLE public.store_field_mappings OWNER TO syncpricer_schema_owner;
ALTER TABLE public.store_field_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_field_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_field_mappings FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_field_mappings TO syncpricer_app_user;
CREATE POLICY mappings_select ON public.store_field_mappings FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:read'));
CREATE POLICY mappings_insert ON public.store_field_mappings FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));
CREATE POLICY mappings_update ON public.store_field_mappings FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));
CREATE POLICY mappings_delete ON public.store_field_mappings FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));

CREATE TABLE public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    is_legal_hold boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.audit_logs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT ON public.audit_logs TO syncpricer_app_user;
-- Note: syncpricer_audit_reader has ZERO grants & ZERO active policies pending Decision E!
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:read'));
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:write'));

CREATE TABLE public.system_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid,
    event_type text NOT NULL,
    actor_role text NOT NULL,
    worker_subject text,
    payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.system_audit_logs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.system_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_audit_logs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT INSERT ON public.system_audit_logs TO syncpricer_app_user, syncpricer_schema_owner;
-- Zero SELECT grants on system_audit_logs for runtime roles and zero USING (true) owner policies!
-- Application role can insert system audit events scoped strictly to its verified active tenant; cannot read/update/delete.
CREATE POLICY system_audit_insert_app ON public.system_audit_logs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:write'));
CREATE POLICY system_audit_insert_owner ON public.system_audit_logs FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (tenant_id = security_admin.get_retention_purge_tenant_id());

CREATE OR REPLACE FUNCTION public.fn_protect_system_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    RAISE EXCEPTION 'AUDIT_IMMUTABILITY_VIOLATION: public.system_audit_logs is append-only (% prohibited)', TG_OP
        USING ERRCODE = '42501';
END;
$$;
ALTER FUNCTION public.fn_protect_system_audit_logs() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.fn_protect_system_audit_logs() FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;

CREATE TRIGGER trg_protect_system_audit_logs
    BEFORE UPDATE OR DELETE OR TRUNCATE ON public.system_audit_logs
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.fn_protect_system_audit_logs();

CREATE TABLE public.retention_policies (
    tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
    operational_retention_days integer NOT NULL DEFAULT 90 CHECK (operational_retention_days >= 14),
    is_purge_authorized boolean NOT NULL DEFAULT false,
    authorized_by text,
    authorized_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT chk_retention_auth_metadata CHECK (
        (NOT is_purge_authorized AND authorized_by IS NULL AND authorized_at IS NULL)
        OR (
            is_purge_authorized
            AND authorized_by IS NOT NULL
            AND btrim(authorized_by) <> ''
            AND authorized_at IS NOT NULL
            AND authorized_at <= clock_timestamp()
        )
    )
);
ALTER TABLE public.retention_policies OWNER TO syncpricer_schema_owner;
ALTER TABLE public.retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retention_policies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.retention_policies FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
-- Tenant admin may manage operational_retention_days ONLY; is_purge_authorized / authorized_by / authorized_at are strictly governance-only
GRANT SELECT ON public.retention_policies TO syncpricer_app_user;
GRANT INSERT (tenant_id, operational_retention_days) ON public.retention_policies TO syncpricer_app_user;
GRANT UPDATE (operational_retention_days, updated_at) ON public.retention_policies TO syncpricer_app_user;
GRANT SELECT ON public.retention_policies TO syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.protect_retention_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
    IF SESSION_USER IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker') THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.is_purge_authorized IS DISTINCT FROM false
               OR NEW.authorized_by IS NOT NULL
               OR NEW.authorized_at IS NOT NULL THEN
                RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED' USING ERRCODE = '42501';
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            IF NEW.is_purge_authorized IS DISTINCT FROM OLD.is_purge_authorized
               OR NEW.authorized_by IS DISTINCT FROM OLD.authorized_by
               OR NEW.authorized_at IS DISTINCT FROM OLD.authorized_at THEN
                RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED' USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.protect_retention_authorization() OWNER TO syncpricer_schema_owner;
CREATE TRIGGER trg_protect_retention_authorization BEFORE INSERT OR UPDATE ON public.retention_policies
    FOR EACH ROW EXECUTE FUNCTION security_admin.protect_retention_authorization();

CREATE POLICY retention_policies_app_select ON public.retention_policies FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:read'));
CREATE POLICY retention_policies_app_insert ON public.retention_policies FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'));
CREATE POLICY retention_policies_app_update ON public.retention_policies FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'));
-- Owner select strictly bounded to active retention purge transaction tenant (zero USING (true))
CREATE POLICY retention_policies_owner_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id());

CREATE OR REPLACE FUNCTION security_admin.set_retention_purge_authorization(
    p_tenant_id uuid,
    p_authorized boolean,
    p_authorized_by text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_prev RECORD;
    v_has_prev boolean := false;
    v_actor text := btrim(p_authorized_by);
    v_now timestamptz := clock_timestamp();
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = SESSION_USER AND rolsuper) THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED: Role % cannot authorize tenant purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_tenant_id IS NULL OR p_authorized IS NULL THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PARAMS_REQUIRED' USING ERRCODE = '22023';
    END IF;
    IF p_authorized_by IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_METADATA_REQUIRED' USING ERRCODE = '22023';
    END IF;

    SELECT is_purge_authorized, authorized_by, authorized_at
    INTO v_prev
    FROM public.retention_policies
    WHERE tenant_id = p_tenant_id
    FOR UPDATE;
    v_has_prev := FOUND;

    INSERT INTO public.retention_policies (tenant_id, is_purge_authorized, authorized_by, authorized_at, updated_at)
    VALUES (
        p_tenant_id,
        p_authorized,
        CASE WHEN p_authorized THEN v_actor ELSE NULL END,
        CASE WHEN p_authorized THEN v_now ELSE NULL END,
        v_now
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
        is_purge_authorized = EXCLUDED.is_purge_authorized,
        authorized_by = EXCLUDED.authorized_by,
        authorized_at = EXCLUDED.authorized_at,
        updated_at = v_now;

    INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
    VALUES (
        p_tenant_id,
        CASE WHEN p_authorized THEN 'RETENTION_PURGE_AUTHORIZATION_GRANTED' ELSE 'RETENTION_PURGE_AUTHORIZATION_REVOKED' END,
        SESSION_USER,
        v_actor,
        jsonb_build_object(
            'authorized', p_authorized,
            'authorized_by', v_actor,
            'recorded_at', v_now,
            'previous_authorized', CASE WHEN v_has_prev THEN v_prev.is_purge_authorized ELSE NULL END,
            'previous_authorized_by', CASE WHEN v_has_prev THEN v_prev.authorized_by ELSE NULL END,
            'previous_authorized_at', CASE WHEN v_has_prev THEN v_prev.authorized_at ELSE NULL END
        )
    );
END;
$$;
ALTER FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;

-- 7. CONTROLLED RETENTION PURGE FUNCTION (Zero Direct Delete, Zero GUC Authorization)
CREATE OR REPLACE FUNCTION public.purge_tenant_data_atomic(
    p_claim_id uuid,
    p_authorization_secret bytea,
    p_older_than timestamptz,
    p_batch_limit integer DEFAULT 1000
)
RETURNS TABLE (purged_tenant_id uuid, deleted_history bigint, deleted_scrape_jobs bigint, deleted_sync_jobs bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_rec RECORD;
    v_current_xact xid8;
    v_secret_digest bytea;
    v_policy RECORD;
    v_safe_limit integer;
    v_hist_del bigint := 0;
    v_scrape_del bigint := 0;
    v_sync_del bigint := 0;
BEGIN
    IF SESSION_USER <> 'syncpricer_retention_worker' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % is not authorized to execute purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_claim_id IS NULL OR p_authorization_secret IS NULL OR p_older_than IS NULL THEN
        RAISE EXCEPTION 'RETENTION_INVALID_PARAMS' USING ERRCODE = '22023';
    END IF;
    IF p_batch_limit IS NOT NULL AND (p_batch_limit < 1 OR p_batch_limit > 5000) THEN
        RAISE EXCEPTION 'RETENTION_INVALID_BATCH_LIMIT: Batch limit % must be between 1 and 5000', p_batch_limit
            USING ERRCODE = '22023';
    END IF;
    v_safe_limit := COALESCE(p_batch_limit, 1000);

    v_current_xact := pg_current_xact_id();
    IF EXISTS (SELECT 1 FROM security_admin.active_tenant_transactions WHERE xact_id = v_current_xact) THEN
        RAISE EXCEPTION 'TENANT_SWITCHING_PROHIBITED' USING ERRCODE = '42501';
    END IF;

    -- Verify single-use cryptographic retention claim & derive authoritative tenant_id
    SELECT * INTO v_rec
    FROM security_admin.nonce_tombstones
    WHERE claim_id = p_claim_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'STA_CLAIM_NOT_FOUND' USING ERRCODE = '28000';
    END IF;
    IF v_rec.activated_xact_id IS NOT NULL THEN
        RAISE EXCEPTION 'STA_CLAIM_ALREADY_ACTIVATED' USING ERRCODE = '28000';
    END IF;
    IF v_rec.operation_class <> 'retention_purge' OR NOT ('retention:purge' = ANY(v_rec.granted_scopes)) THEN
        RAISE EXCEPTION 'STA_ROLE_OPERATION_MISMATCH' USING ERRCODE = '42501';
    END IF;

    v_secret_digest := digest(p_authorization_secret, 'sha256');
    IF NOT security_admin.constant_time_bytea_equals(v_secret_digest, v_rec.secret_hash) THEN
        RAISE EXCEPTION 'STA_PROOF_FAILED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > v_rec.expires_at THEN
        RAISE EXCEPTION 'STA_CLAIM_EXPIRED' USING ERRCODE = '28000';
    END IF;

    -- Burn claim & bind retention transaction identity BEFORE reading retention_policies (enables RLS without USING (true)!)
    UPDATE security_admin.nonce_tombstones
    SET activated_xact_id = v_current_xact,
        activated_at = clock_timestamp()
    WHERE claim_id = p_claim_id;

    INSERT INTO security_admin.active_tenant_transactions (
        xact_id, claim_id, backend_pid, tenant_id, worker_subject, operation_class, granted_scopes, expires_at
    ) VALUES (
        v_current_xact, v_rec.claim_id, pg_backend_pid(), v_rec.tenant_id, v_rec.worker_subject,
        v_rec.operation_class, v_rec.granted_scopes, v_rec.expires_at
    );

    -- Independent tenant policy & horizon validation under RLS (tenant_id = get_retention_purge_tenant_id())
    SELECT * INTO v_policy
    FROM public.retention_policies
    WHERE tenant_id = v_rec.tenant_id;

    IF NOT FOUND OR NOT v_policy.is_purge_authorized THEN
        RAISE EXCEPTION 'RETENTION_UNAUTHORIZED: Tenant % lacks approved purge authorization', v_rec.tenant_id
            USING ERRCODE = '42501';
    END IF;
    IF p_older_than > (clock_timestamp() - (v_policy.operational_retention_days || ' days')::interval) THEN
        RAISE EXCEPTION 'RETENTION_POLICY_VIOLATION: Cutoff violates minimum % day horizon', v_policy.operational_retention_days
            USING ERRCODE = '22023';
    END IF;

    WITH to_del AS (
        SELECT id FROM public.price_history
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND changed_at < p_older_than
        ORDER BY changed_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.price_history ph
        USING to_del d
        WHERE ph.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_hist_del FROM deleted;

    WITH to_del AS (
        SELECT id FROM public.scrape_jobs
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND created_at < p_older_than
        ORDER BY created_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.scrape_jobs sj
        USING to_del d
        WHERE sj.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_scrape_del FROM deleted;

    WITH to_del AS (
        SELECT id FROM public.sync_jobs
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND created_at < p_older_than
        ORDER BY created_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.sync_jobs sy
        USING to_del d
        WHERE sy.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_sync_del FROM deleted;

    INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
    VALUES (
        v_rec.tenant_id,
        'RETENTION_PURGE',
        SESSION_USER,
        v_rec.worker_subject,
        jsonb_build_object(
            'claim_id', p_claim_id,
            'deleted_price_history', v_hist_del,
            'deleted_scrape_jobs', v_scrape_del,
            'deleted_sync_jobs', v_sync_del,
            'older_than', p_older_than
        )
    );

    RETURN QUERY SELECT v_rec.tenant_id, v_hist_del, v_scrape_del, v_sync_del;
END;
$$;
ALTER FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) TO syncpricer_retention_worker;
```

### 8.6.1 Segregated Proposal SQL: Decision L.1 Non-`rolsuper` Governance Role (PENDING OWNER APPROVAL — NOT LOCKED IN)
```sql
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_governance_admin') THEN
        CREATE ROLE syncpricer_governance_admin WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_governance_admin WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
END $$;

GRANT USAGE ON SCHEMA security_admin TO syncpricer_governance_admin;

CREATE TABLE IF NOT EXISTS security_admin.active_retention_approvals (
    xact_id xid8 PRIMARY KEY,
    pg_backend_pid integer NOT NULL,
    tenant_id uuid NOT NULL,
    governance_actor text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_retention_approvals OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_retention_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_retention_approvals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON security_admin.active_retention_approvals FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;

-- Note: Function EXECUTE ACL requires active privilege (INHERIT or SET ROLE syncpricer_governance_admin);
-- internal MEMBER check inside SECURITY DEFINER allows both INHERIT operators and hardened NOINHERIT + SET ROLE operators while still barring managed runtime/owner roles.
CREATE POLICY active_retention_approvals_owner_select ON security_admin.active_retention_approvals
    FOR SELECT TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_insert ON security_admin.active_retention_approvals
    FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_update ON security_admin.active_retention_approvals
    FOR UPDATE TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    )
    WITH CHECK (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_delete ON security_admin.active_retention_approvals
    FOR DELETE TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );

GRANT INSERT (tenant_id, is_purge_authorized, authorized_by, authorized_at, updated_at),
      UPDATE (is_purge_authorized, authorized_by, authorized_at, updated_at)
   ON public.retention_policies TO syncpricer_schema_owner;

DROP POLICY IF EXISTS retention_policies_owner_select ON public.retention_policies;
CREATE POLICY retention_policies_owner_purge_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id());
CREATE POLICY retention_policies_owner_gov_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));
CREATE POLICY retention_policies_owner_gov_insert ON public.retention_policies FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));
CREATE POLICY retention_policies_owner_gov_update ON public.retention_policies FOR UPDATE TO syncpricer_schema_owner
    USING (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));

DROP POLICY IF EXISTS system_audit_insert_owner ON public.system_audit_logs;
CREATE POLICY system_audit_insert_owner ON public.system_audit_logs FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        tenant_id = security_admin.get_retention_purge_tenant_id()
        OR EXISTS (
            SELECT 1 FROM security_admin.active_retention_approvals a
            WHERE a.xact_id = pg_current_xact_id()
              AND a.pg_backend_pid = pg_backend_pid()
              AND a.tenant_id = system_audit_logs.tenant_id
        )
    );

CREATE OR REPLACE FUNCTION security_admin.set_retention_purge_authorization(
    p_tenant_id uuid,
    p_authorized boolean,
    p_authorized_by text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_prev RECORD;
    v_has_prev boolean := false;
    v_actor text := btrim(p_authorized_by);
    v_now timestamptz := clock_timestamp();
BEGIN
    IF NOT pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
       OR SESSION_USER IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner') THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED: Role % cannot authorize tenant purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_tenant_id IS NULL OR p_authorized IS NULL THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PARAMS_REQUIRED' USING ERRCODE = '22023';
    END IF;
    IF p_authorized_by IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_METADATA_REQUIRED' USING ERRCODE = '22023';
    END IF;

    INSERT INTO security_admin.active_retention_approvals (xact_id, pg_backend_pid, tenant_id, governance_actor)
    VALUES (v_xact, v_pid, p_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET
        pg_backend_pid = EXCLUDED.pg_backend_pid,
        tenant_id = EXCLUDED.tenant_id,
        governance_actor = EXCLUDED.governance_actor;

    SELECT is_purge_authorized, authorized_by, authorized_at
    INTO v_prev
    FROM public.retention_policies
    WHERE tenant_id = p_tenant_id
    FOR UPDATE;
    v_has_prev := FOUND;

    INSERT INTO public.retention_policies (tenant_id, is_purge_authorized, authorized_by, authorized_at, updated_at)
    VALUES (
        p_tenant_id,
        p_authorized,
        CASE WHEN p_authorized THEN v_actor ELSE NULL END,
        CASE WHEN p_authorized THEN v_now ELSE NULL END,
        v_now
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
        is_purge_authorized = EXCLUDED.is_purge_authorized,
        authorized_by = EXCLUDED.authorized_by,
        authorized_at = EXCLUDED.authorized_at,
        updated_at = v_now;

    INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
    VALUES (
        p_tenant_id,
        CASE WHEN p_authorized THEN 'RETENTION_PURGE_AUTHORIZATION_GRANTED' ELSE 'RETENTION_PURGE_AUTHORIZATION_REVOKED' END,
        SESSION_USER,
        v_actor,
        jsonb_build_object(
            'authorized', p_authorized,
            'authorized_by', v_actor,
            'recorded_at', v_now,
            'previous_authorized', CASE WHEN v_has_prev THEN v_prev.is_purge_authorized ELSE NULL END,
            'previous_authorized_by', CASE WHEN v_has_prev THEN v_prev.authorized_by ELSE NULL END,
            'previous_authorized_at', CASE WHEN v_has_prev THEN v_prev.authorized_at ELSE NULL END
        )
    );

    DELETE FROM security_admin.active_retention_approvals WHERE xact_id = v_xact;
END;
$$;
ALTER FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT EXECUTE ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) TO syncpricer_governance_admin;
```

### 8.6.2 Segregated Proposal SQL: Decision E Global Audit Reader (`syncpricer_audit_reader` — Disabled)
/* ============================================================================
 * OPTIONAL PROPOSAL ONLY — DO NOT EXECUTE WITHOUT EXPLICIT OWNER APPROVAL (DECISION E)
 * Default Revision 6.30 DDL keeps syncpricer_audit_reader strictly NOLOGIN with
 * ZERO schema USAGE, ZERO table SELECT grants, and ZERO active RLS policies.
 * Enabling global/cross-tenant audit reads requires:
 *   1. Explicit Project Owner sign-off on Decision E (and audit reader scope).
 *   2. Dedicated compliance authentication & MFA/mTLS onboarding design.
 *   3. Explicit activation migration reviewed by security engineering.
 *
 * -- ALTER ROLE syncpricer_audit_reader WITH LOGIN CONNECTION LIMIT 2;
 * -- GRANT USAGE ON SCHEMA public TO syncpricer_audit_reader;
 * -- GRANT SELECT ON public.audit_logs, public.system_audit_logs TO syncpricer_audit_reader;
 * -- CREATE POLICY audit_logs_compliance_select ON public.audit_logs
 * --     FOR SELECT TO syncpricer_audit_reader USING (tenant_id = security_admin.get_approved_audit_scope_tenant());
 * ============================================================================ */

### 8.7 Deterministically Computed & PGlite-Verified STA v2 HMAC-SHA256 Test Vectors
Key `k2026_01` hex: `0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef` (Cluster: `sp-db-cluster-primary`, DB: `postgres`). Verified identical between Node.js `crypto.createHmac` and PostgreSQL 18.6 `pgcrypto::hmac`:

| Vector ID | Operation Class | Scopes | Canonical Token (Verified Live in PGlite `pgcrypto`) |
| :---: | :--- | :--- | :--- |
| **VEC-01** | `app_transaction` | `price:write,product:read` | `STA|v2|k2026_01|a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11|svc_worker|sp-db-cluster-primary|postgres|app_transaction|price:write,product:read|1795600000|1795600120|00000000-0000-4000-8000-000000000001|ce0954da44be460dcad06f22fcfdcd750f8baf54988bc75cfecb29e3386de372` |
| **VEC-02** | `retention_purge` | `retention:purge` | `STA|v2|k2026_01|b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22|svc_worker|sp-db-cluster-primary|postgres|retention_purge|retention:purge|1795600000|1795600300|00000000-0000-4000-8000-000000000002|a30eb65c238922a3c7ddce40ef33d366f2c220d2139c0e45d49259566308291b` |
| **VEC-03** | `background_job` | `job:manage,price:write,product:read` | `STA|v2|k2026_01|a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11|svc_worker|sp-db-cluster-primary|postgres|background_job|job:manage,price:write,product:read|1795600000|1795600180|00000000-0000-4000-8000-000000000003|762f6f01dc71145b08609ae79c0f6aa48726327536db0710e54346cd395f8ea0` |

### 8.8 Decision A $\times$ Decision E Matrix (Provisional Pending Approval)
- **A.1 (Dedicated table) $\times$ E.1:** Store delete cascades to `store_endpoint_configurations`; `audit_logs` preserved with nullable `store_id`.
- **A.1 $\times$ E.2:** Soft delete marks `stores.deleted_at`; endpoint deactivated; audit logs preserved.
- **A.1 $\times$ E.3:** Restricted delete rejects store deletion while active endpoint config exists.
- **A.2 (`stores.endpoint_config` JSONB) $\times$ E.1 / E.2 / E.3:** Symmetric cascade / soft-delete / restrict semantics with identical tenant RLS & `AADv1` secret binding.

---

## 9. Formal Architectural Decision Records (ADRs)
- **ADR-3.3-01:** Pure AST Outbound Template Engine (Accepted for Phase 3.3 spec)
- **ADR-3.3-02:** Numeric DNS Typing & RFC 6890 / 6052 / 8215 Socket IP Pinning (Accepted for Phase 3.3 spec)
- **ADR-3.3-03:** AES-256-GCM Byte-Exact `AADv1` Grammar & Dual Canonical Invariants (Verified)
- **ADR-3.3-04:** Reconciled 30-Row HTTP Redirect Policy Matching `secure-transport.ts` & RFC 9110 (Updated Rev 6.27)
- **ADR-3.3-05:** `TLS_PEM_v2` Length-Prefixed HMAC Pool Isolation, RFC 9525, RFC 5280 & 13-Control OCSP/CRL SSRF (Updated Rev 6.27)
- **ADR-3.3-06:** STA v2 Pipe-Delimited Tokens, Autonomous Phase-1 Tombstones & Zero-DML `active_tenant_transactions` (Re-engineered Rev 6.27)
- **ADR-3.3-07:** Zero-`USING(true)` `FORCE RLS`, Value-Based `INSERT`/`UPDATE` Column Contract, Full Catalog ACL Audit (`LEGACY_ACL_CONTRACT_VIOLATION`) & Append-Only Governance Audit (Updated Rev 6.30; `Decision L.1` `syncpricer_governance_admin` registered pending Owner approval)

---

## 10. Canonical Owner Decision & Proposal Register

All six core/governance architectural decisions (**Decisions A–E, L**) and six forward-looking proposals (**Proposals F–K**) remain strictly **PENDING OWNER APPROVAL**. Neither specification authoring nor technical review grants authority to approve or unilaterally adopt any option.

| ID | Category | Title / Scope | Defined Alternatives | Default / Proposed Option | Scope Boundary & Notes | Status |
| :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **A** | Core Decision | Persistence Model | **(A.1)** Dedicated relational `store_endpoint_configurations` table with RLS<br>**(A.2)** Versioned JSONB column `stores.endpoint_config` with optimistic locking | **A.1** (Dedicated table) | Both enforce identical tenant RLS, AADv1 encryption, and audit logging | **PENDING OWNER APPROVAL** |
| **B** | Core Decision | Outbound Push Batch Size | **(B.1)** 50 items/batch<br>**(B.2)** 100 items/batch<br>**(B.3)** 250 items/batch | **B.2** (100 items/batch) | Integration push batching; strictly separate from 1,000-row DB retention purge limit and Proposal K | **PENDING OWNER APPROVAL** |
| **C** | Core Decision | Pagination Contract | **(C.1)** Explicit configurable enum (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`)<br>**(C.2)** Cursor-first hybrid<br>**(C.3)** Cursor-only strict contract | **C.1** (Explicit enum) | Custom REST pagination extraction; bounded at 10,000 pages max with cycle detection | **PENDING OWNER APPROVAL** |
| **D** | Core Decision | Request Pacing & Concurrency | **(D.1)** Sequential paced requests<br>**(D.2)** Unpaced sequential requests<br>**(D.3)** Bounded parallel pool (e.g., max 5 concurrent requests) | **D.1** (Sequential paced) | Governs worst-case worker HTTP payload buffer footprint (14 MB under D.1 vs 70 MB under D.3) | **PENDING OWNER APPROVAL** |
| **E** | Core Decision | Store Deletion, Audit Retention & Global Audit Reader | **(E.1)** Cascade delete with nullable audit FK<br>**(E.2)** Soft delete (`deleted_at`)<br>**(E.3)** Restricted delete while active config exists<br>Plus audit retention baseline & `syncpricer_audit_reader` activation | **E.1 / E.2** & default disabled reader | `syncpricer_audit_reader` remains `NOLOGIN` with ZERO grants/policies until approved | **PENDING OWNER APPROVAL** |
| **F** | Proposal | Async Webhook Outbox Delivery | **(F.1)** In-process HTTP dispatch<br>**(F.2)** Transactional outbox table + worker<br>**(F.3)** Managed external broker | **F.2** (Transactional outbox) | Post-Phase 3.3 webhook reliability enhancement | **PENDING OWNER APPROVAL** |
| **G** | Proposal | Multi-Instance Rate Limiting & Rollback Policy | **(G.1)** Per-instance token bucket<br>**(G.2)** Redis distributed bucket<br>**(G.3)** PG advisory lock limiter | **G.2** (Redis distributed) | Phase 3.3 uses per-worker pacing/limits only | **PENDING OWNER APPROVAL** |
| **H** | Proposal | Upstream Circuit Breaker Policy | **(H.1)** 5 failures/30s -> 60s open<br>**(H.2)** 10 failures/60s -> 120s open<br>**(H.3)** Adaptive error-rate breaker | **H.1** (5 failures / 30s / 60s) | Deferred upstream isolation; Phase 3.3 uses timeouts + bounded retries | **PENDING OWNER APPROVAL** |
| **I** | Proposal | Retention Governance & Dynamic Mapping Rules | Retention floor baseline (provisional 90d default / >=14d floor / 14d reduction notice) & AST vs JSONPath mapping extensions | 90d default / 14d floor; Pure AST | No unsupported statutory claims; retention purge workers remain disabled until approved | **PENDING OWNER APPROVAL** |
| **J** | Proposal | Automated KMS/mTLS Key Rotation & Break-Glass | **(J.1)** Manual rotation via API<br>**(J.2)** ACME renewal<br>**(J.3)** Vault dynamic leasing & emergency break-glass | **J.3** (Vault dynamic leasing) | Phase 3.3 specifies static/rotated key table (`sta_signing_keys`) lookup only | **PENDING OWNER APPROVAL** |
| **K** | Proposal | Large Payload Chunking Ceilings | **(K.1)** 1,000 items (16 MB buffer)<br>**(K.2)** 5,000 items (64 MB buffer)<br>**(K.3)** 500 items (8 MB buffer) | **K.1** (1,000 items / 16 MB) | Bulk import chunking; strictly distinct from Decision B (50/100/250) and DB purge (1,000/5,000) | **PENDING OWNER APPROVAL** |
| **L** | Governance Decision | Retention Purge Authorization Identity Model | **(L.1) Preferred Proposal:** Managed-cloud-compatible `syncpricer_governance_admin` (`NOLOGIN` role granted to dedicated non-service operator) + `SECURITY DEFINER` RPC + `xid8`-bound `active_retention_approvals` (no `rolsuper` required; works on RDS/Cloud SQL/self-hosted)<br>**(L.2) Provisional Default:** Self-hosted `rolsuper` DBA invoking `SECURITY INVOKER` `set_retention_purge_authorization()` | **L.1** (**Preferred Proposal — Pending Owner Approval**; L.2 retained in default DDL) | Segregated in `PROPOSAL_L1_GOVERNANCE_SQL`; NOT locked in as approved architecture until Owner accepts added complexity & independent RLS review | **PENDING OWNER APPROVAL** |

---

## 11. Reconciled Baseline & Projected Test Suite Accounting

The actual baseline repository test suite at `NEW-SAAS/tests/` was inspected directly on disk and reconciled across **five exact metric dimensions** (eliminating earlier fabricated 10-file placeholder tables):

| # | Real Test File Path (`NEW-SAAS/tests/...`) | Origin Stage | `describe` Suites | Parent `test()` Wrappers | Executable Leaf Tests (`it` / `t.test`) | Runner Units (`node --test`) | Focus Area |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | `tests/integration/api-routes.test.ts` | Stage 1–3.1 | 0 | 1 | 10 | 11 | API route CRUD & auth |
| **2** | `tests/integration/applicator-and-rollback.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Price applicator & rollback |
| **3** | `tests/integration/postgres-rls.test.ts` | Stage 1–3.1 | 1 | 0 | 8 | 8 | Baseline PostgreSQL RLS isolation |
| **4** | `tests/integration/tenant-isolation.test.ts` | Stage 1–3.1 | 0 | 1 | 5 | 6 | Multi-tenant repository isolation |
| **5** | `tests/integration/webhooks.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Webhook delivery & HMAC signing |
| **6** | `tests/integration/workers-and-idempotency.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Background workers & idempotency |
| **7** | `tests/unit/api-keys.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | API key generation & scopes |
| **8** | `tests/unit/connector-factory.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Connector factory routing |
| **9** | `tests/unit/connectors-crypto.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Connector secret encryption |
| **10** | `tests/unit/custom-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Baseline custom REST connector |
| **11** | `tests/unit/importer.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Catalog feed importer |
| **12** | `tests/unit/phase-3-1-audit.test.ts` | Stage 1–3.1 | 0 | 1 | 26 | 27 | Phase 3.1 security audit checks |
| **13** | `tests/unit/repository.test.ts` | Stage 1–3.1 | 0 | 1 | 2 | 3 | Repository CRUD basics |
| **14** | `tests/unit/sanitizer.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Input/log sanitization |
| **15** | `tests/unit/security-ssrf.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | SSRF & DNS baseline checks |
| **16** | `tests/unit/shopify-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 16 | 17 | Shopify adapter |
| **17** | `tests/unit/validators.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | Shared validators |
| **18** | `tests/unit/woocommerce-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | WooCommerce adapter |
| **—** | **Stage 1–3.1 Baseline Subtotal (18 Files)** | **Baseline** | **1** | **17** | **165** | **182** | **Verified Baseline Suite** |
| **19** | `tests/integration/mapping-api-routes.test.ts` | Phase 3.2 | 0 | 1 | 7 | 8 | Mapping API REST endpoints |
| **20** | `tests/integration/store-field-mapping-repo.test.ts` | Phase 3.2 | 1 | 0 | 7 | 7 | Store field mapping PG repo |
| **21** | `tests/unit/mapping/custom-fixtures.test.ts` | Phase 3.2 | 1 | 0 | 4 | 4 | Custom fixture mapping |
| **22** | `tests/unit/mapping/financial-key-matcher.test.ts` | Phase 3.2 | 1 | 0 | 12 | 12 | Financial confidentiality matcher |
| **23** | `tests/unit/mapping/nested-sanitizer.test.ts` | Phase 3.2 | 1 | 0 | 20 | 20 | Nested payload sanitizer |
| **24** | `tests/unit/mapping/path-extractor.test.ts` | Phase 3.2 | 1 | 0 | 8 | 8 | Safe dot/bracket path extractor |
| **25** | `tests/unit/mapping/redos-guard.test.ts` | Phase 3.2 | 1 | 0 | 9 | 9 | ReDoS regex guard |
| **26** | `tests/unit/mapping/schema-discovery-and-preview.test.ts` | Phase 3.2 | 1 | 0 | 3 | 3 | Schema discovery & preview |
| **27** | `tests/unit/mapping/storefront-dto.test.ts` | Phase 3.2 | 6 | 0 | 43 | 43 | Storefront 15-field DTO |
| **28** | `tests/unit/mapping/transformer-operators.test.ts` | Phase 3.2 | 5 | 0 | 37 | 37 | Mapping transform operators |
| **—** | **Phase 3.2 Subtotal (10 Files)** | **Phase 3.2** | **18** | **1** | **150** | **151** | **Verified Phase 3.2 Suite** |
| **TOTAL** | **28 Existing Baseline Test Files** | **Accepted** | **19** | **18** | **315** | **333** | **$315 + 18 = 333$ Runner Units** |

### Projected Phase 3.3 Suite Arithmetic (Prospective Only — 0 Implemented)

| Metric Dimension | Existing Verified Baseline | Prospective Phase 3.3 Planned | Projected Future Total | Current Execution Status |
| :--- | :---: | :---: | :---: | :--- |
| **Test Files on Disk** | **28** | **11** | **39** | 28 existing baseline files; **0** Phase 3.3 files created |
| **Executable Leaf Tests (`it` / `t.test`)** | **315** | **159** | **474** | 315 Stage 1–3.2 baseline leaf tests; **0** Phase 3.3 tests implemented or run |
| **Parent `test()` Wrappers** | **18** | **0** (all new suites use `describe/it`) | **18** | Counted as runner units by `node --test` |
| **`describe()` Suite Containers** | **19** | **11** (1+ per planned file) | **30** | Observed live in baseline `npm test`: 19 suites |
| **Runner-Reported `tests` (`node --test`)** | **333** | **159** | **492** | **Baseline-only live read-only `npm test`: tests 333, suites 19, pass 333, fail 0 (`19,123.57 ms`) — NOT Phase 3.3 acceptance evidence; 0 Phase 3.3 tests run** |

> [!NOTE]
> Inside the 159 planned Phase 3.3 leaf tests across 11 files: `HTTP-08` (`http-transport.test.ts`) executes **30 parameterized subtests** (`HTTP-08-REDIR-01..30`), and `DB-CONC-12..18` (`database-concurrency.test.ts`) parameterize **24 security assertions** (`SEC-TOMB-01..12`, `SEC-SCOPE-01..06`, `SEC-RET-01..06`) plus key-rotation and `public.users` column-privilege checks without inflating the 159 top-level leaf test count.


---

# PART 3: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.30)

# SYNCPRICER: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.30)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** SP-IMPL-PLAN-PHASE-3-3-REV6.30  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.30  
**Date:** November 26, 2026  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation & Planning Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

> [!CAUTION]
> **DOCUMENTATION & ARCHITECTURE SPECIFICATION ONLY — IMPLEMENTATION NOT AUTHORIZED**  
> Phase 3.3 implementation has **NOT** been authorized. Zero application source files, tests, database schemas, or migrations in `NEW-SAAS` have been implemented or executed. `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly untouched and read-only.

---

## 1. Executive Summary & Scope Demarcation

This document specifies the provisional implementation inventory, 159-test traceability matrix, and phased execution plan for **SyncPricer Phase 3.3 Revision 6.30**. No files listed in §2 have been created or modified.

### 1.1 In-Scope Capabilities (Upon Explicit Owner Authorization)
1. **Configurable Custom REST Endpoints:** Validated HTTPS URLs, allowed HTTP methods, header/secret injection.
2. **Declarative Outbound JSON Templates:** Pure AST engine (depth <= 5, nodes <= 1,000, output <= 64 KB).
3. **Response & Pagination Parsers:** Root/JSONPath extraction, 15-field DTO allowlist, recursive cost purge, Decision C pagination branches.
4. **Hardened Outbound HTTP Transport:** Reconciled 30-row redirect matrix (`secure-transport.ts` + RFC 9110), RFC 9525 / RFC 5280 TLS + 13-control OCSP/AIA/CRL SSRF defense, `TLS_PEM_v2` HMAC pooling, and 7-counter payload + worker concurrent memory limits.
5. **Re-Engineered PostgreSQL Security Kernel (Migration `004`):** Dirty-legacy role/membership/database/sequence/schema/default-privilege fail-closed catalog ACL audit (`ROLE_CONTRACT_VIOLATION`, `LEGACY_SCHEMA_CONTRACT_VIOLATION`, `LEGACY_ACL_CONTRACT_VIOLATION`), 5-role least-privilege model (plus segregated `syncpricer_governance_admin` Decision L.1 proposal pending approval), pipe-delimited STA v2 `consume_sta_token()`, secret-verified `activate_tenant_context()`, `authenticate_user_lookup()` + `password_hash` column block, value-based `products` `INSERT`/`UPDATE` trigger isolation, append-only `system_audit_logs` + bidirectional retention metadata checks, `purge_tenant_data_atomic()`, zero `USING (true)`, `max_prepared_transactions = 0`, and `syncpricer_audit_reader` `NOLOGIN`.

### 1.2 Deferred Capabilities (Proposals F–K Pending Owner Approval)
- Webhook outbox dispatch (Proposal F), distributed Redis rate limiting (Proposal G), upstream circuit breakers (Proposal H), automated retention purge scheduler activation & cooling-off UI (Proposal I), automated Vault/ACME mTLS rotation (Proposal J), and large bulk chunking 1,000 vs 5,000 items (Proposal K).

---

## 2. Planned Source & Test File Inventory (0 Implemented)

### 2.1 Planned Source Files (Pending Owner Implementation Authorization)
1. `packages/connectors/src/custom/endpoint-config-validator.ts`
2. `packages/connectors/src/network/ssrf-dns-resolver.ts`
3. `packages/connectors/src/template/pure-ast-template-engine.ts`
4. `packages/connectors/src/custom/response-envelope-parser.ts`
5. `packages/connectors/src/custom/pagination-handler.ts`
6. `packages/connectors/src/security/secret-vault-crypto.ts`
7. `packages/connectors/src/network/http-transport.ts` *(extending/aligning `secure-transport.ts`)*
8. `packages/connectors/src/custom/custom-api-connector.ts`
9. `packages/database/src/migrations/004_phase_3_3_security_and_endpoints.sql` *(replaces prior `004_store_endpoint_configurations` draft; upgrades all Stage 1–3.2 `schema.sql` tables + adds Revision 6.27 roles, STA v2 functions, `public.users`/`tenant_memberships` RLS, `products` trigger, and `purge_tenant_data_atomic`; Decision A.1/A.2 & Decision E audit reader remain conditional pending Owner sign-off)*
10. `apps/api/src/routes/custom-endpoints.ts` *(plus updating legacy `apps/api/src/middleware/auth.ts` to eliminate wildcard `'admin'` scope bypass)*

### 2.2 Planned Phase 3.3 Test Files (11 Files — 159 Prospective Leaf Tests, 0 Executed)
1. `tests/unit/custom/endpoint-config-validator.test.ts` (12 Leaf Tests: `VAL-01..12`)
2. `tests/unit/network/ssrf-dns-resolver.test.ts` (15 Leaf Tests: `SSRF-01..15`)
3. `tests/unit/template/pure-ast-template-engine.test.ts` (12 Leaf Tests: `TMPL-01..12`)
4. `tests/unit/custom/response-envelope-parser.test.ts` (10 Leaf Tests: `RESP-01..10`)
5. `tests/unit/custom/pagination-handler.test.ts` (10 Leaf Tests: `PAG-01..10`)
6. `tests/unit/security/secret-vault-crypto.test.ts` (16 Leaf Tests: `SEC-SUB-01..16`)
7. `tests/unit/network/http-transport.test.ts` (20 Leaf Tests: `HTTP-01..20`; `HTTP-08` runs 30 discrete `HTTP-08-REDIR-01..30` subtests)
8. `tests/integration/custom/custom-api-connector.test.ts` (12 Leaf Tests: `CONN-01..12`)
9. `tests/integration/security/outbound-security.test.ts` (24 Leaf Tests: `SEC-TCP-01..24`)
10. `tests/integration/database/database-concurrency.test.ts` (18 Leaf Tests: `DB-CONC-01..18`, parameterizing `SEC-TOMB-01..12`, `SEC-SCOPE-01..06`, `SEC-RET-01..06`)
11. `tests/integration/api/management-api-endpoints.test.ts` (10 Leaf Tests: `API-01..10`)

---

## 3. Complete 159 Planned Test Traceability Matrix

| Test ID Range | Requirement | Summary of Reconciled Revision 6.27 Verification Objectives | Decision Tag |
| :--- | :--- | :--- | :--- |
| `VAL-01..12` (12) | AC-3.3-01, 06, 07 | Universal HTTPS, traversal blocking, 15-field DTO allowlist, recursive cost purge, flat specs, 64 KB / 4 MB payload schema bounds | Universal (C conditional for PAG schema) |
| `SSRF-01..15` (15) | AC-3.3-15 | RFC 6890 / 6052 / 8215 blocking, non-canonical IPv4 rejection, numeric `4 | 6` mixed DNS answer fail-closed | Universal |
| `TMPL-01..12` (12) | AC-3.3-02 | Pure AST evaluation, depth <= 5, nodes <= 1,000, 64 KB UTF-8 ceiling, zero `eval/Function/vm`, prototype pollution defense | Universal |
| `RESP-01..10` (10) | AC-3.3-04 | Root/JSONPath array extraction, status/MIME verification, malformed JSON fail-closed, cursor extraction | Universal |
| `PAG-01..10` (10) | AC-3.3-05 | Cursor/Link/offset/page strategies, cycle detection, 404/204/empty termination, 10,000-page ceiling | `PAG-01,02,07,08` Conditional C |
| `SEC-SUB-01..16` (16)| AC-3.3-19, 20 | AES-256-GCM 96b IV / 128b tag, $2^{20}$ counter, all 4 `AADv1` test vectors (104/110/75/117B), UTF-8 / null / domain / canonical round-trip invariants | Universal |
| `HTTP-01..09` (9) | AC-3.3-07, 16, 17, 21 | 5s/15s/60s timeouts, 10 MB stream cap + 100:1 decompression bomb defense after >= 64 KB, isolated pooling, per-hop DNS/SSRF; `HTTP-08` runs 30 discrete `HTTP-08-REDIR-01..30` subtests matching `secure-transport.ts` | Universal |
| `HTTP-10` (1) | AC-3.3-17 | **Reconciled:** Same-origin `POST` `301/302` rewrites to `GET`, drops body, strips content headers; cross-origin `POST` `301/302/303` is blocked (`secure-transport.ts` L318–330) | Universal |
| `HTTP-11` (1) | AC-3.3-17 | **Reconciled:** Same-origin `PUT/PATCH/DELETE` `301/302` rewrites to `GET` and drops body; cross-origin state-changing/body redirect is blocked | Universal |
| `HTTP-12..20` (9) | AC-3.3-17 | Same-origin `303 -> GET`; `HEAD` always `HEAD`; `307/308` same-origin buffered replay vs cross-origin block vs non-replayable stream close; header/query redaction; 5-hop & cycle bounds | Universal |
| `CONN-01..12` (12) | AC-3.3-03, 09, 10 | Connector formatting, secret injection/redaction, retries, Decision B batches (50/100/250), Decision C pagination, Decision D pacing/concurrency | `CONN-06` (C), `10` (B), `11..12` (D) |
| `SEC-TCP-01..24` (24)| AC-3.3-15, 16, 17 | Physical IP pinning, direct socket SSRF blocks, RFC 9525 / RFC 5280 validation, 13-control OCSP/AIA/CRL SSRF, `TLS_PEM_v2` HMAC pooling & key/cert socket destruction | Universal |
| `DB-CONC-01..03` (3)| AC-3.3-13 | Cross-tenant `SELECT`/`UPDATE`/`DELETE` blocked under `FORCE RLS` (returns 0 rows) without `BYPASSRLS` | Universal |
| `DB-CONC-04..07` (4)| AC-3.3-13 | Cross-tenant `INSERT` `WITH CHECK` block; `users` pre-tenant `authenticate_user_lookup` vs tenant-scoped membership access & `password_hash` column privilege denial (`42501`); `products` `price:write` column/trigger block vs `stock:write` / `product:update` / immutable `sku`; Decision A.1 unique active index | `DB-CONC-07` Conditional A.1 |
| `DB-CONC-08..11` (4)| AC-3.3-14, 18 | Store deletion Decision E branches (`E.1`, `E.2`, `E.3`); session pooling `DISCARD ALL` vs PgBouncer transaction-mode `xid8` isolation (zero `server_reset_query` reliance) & dirty `client.release(err)` | `DB-CONC-08..10` Conditional E |
| `DB-CONC-12..15` (4)| AC-3.3-13 | **`SEC-TOMB-01..12` & `SEC-SCOPE-01..06`:** Direct DML revoked on `active_tenant_transactions` & `nonce_tombstones`; STA v2 11-point check (envelope, `issued_at` future/max-age, `request_id` uniqueness, constant-time HMAC, `key_id` lookup, `'admin'` banned), `activate_tenant_context(..., p_required_scope)`, key rotation (`active/retiring/retired`), Phase-2 rollback preserves Phase-1 tombstone burn, trigger blocks tombstone `DELETE/UPDATE/TRUNCATE`, `tenant_id` switching prohibited | Universal |
| `DB-CONC-16..18` (3)| AC-3.3-13 | **`SEC-RET-01..06`:** `syncpricer_retention_worker` zero direct `SELECT/DELETE`, `purge_tenant_data_atomic` strict `1..5000` batch limit (`RETENTION_INVALID_BATCH_LIMIT`), derives tenant from verified claim, enforces `retention_policies` + `is_legal_hold = false` via bounded CTEs across `price_history`, `scrape_jobs`, `sync_jobs`, `FOR UPDATE SKIP LOCKED` lock policy, zero `USING (true)`, `max_prepared_transactions = 0` guard on `prune_abandoned_tenant_contexts`, `syncpricer_audit_reader` `NOLOGIN` zero grants/policies | Universal |
| `API-01..10` (10) | AC-3.3-12, 22 | CRUD endpoints, secret masking (`"********"`), SSRF/HTTPS rejection, secret rotation, audit logs, test-probe rate limits | Universal |

---

## 4. Ten-Step Provisional Execution Roadmap (Gated on Owner Authorization)
1. **Owner Approval Gate:** Obtain signed decisions on Decisions A–E, L and Proposals F–K.
2. **Migration `004`:** Apply hardened 5-role + legacy database/sequence/schema/default-privilege catalog ACL audit, 17-table + Stage 1–3.2 upgrade DDL in isolated staging DB first; run `verify_rev6_30_sql.mjs` and staging tests against native PG 14+ & PgBouncer transaction pool.
3. **Secret Vault (`secret-vault-crypto.ts`):** Implement AES-256-GCM + byte-exact `AADv1` parser + $2^{20}$ atomic counter.
4. **Config & DTO Validator (`endpoint-config-validator.ts`):** Enforce HTTPS, 15-field allowlist, flat specs, payload bounds.
5. **Pre-Flight DNS & Socket Pinning (`ssrf-dns-resolver.ts`):** Enforce numeric `4 | 6`, RFC 6890/6052/8215, IP pinning.
6. **Pure AST Engine & Parsers:** Implement sandboxed AST evaluator, response extractor, Decision C pagination handler.
7. **HTTP Transport (`http-transport.ts` / `secure-transport.ts`):** Implement 7-counter limits, `TLS_PEM_v2` pooling, RFC 9525/5280, OCSP/CRL SSRF, reconciled 30-row redirects.
8. **Auth Service & API Route Hardening:** Deploy `consume_sta_token` + `authenticate_user_lookup` RPCs, eliminate legacy `'admin'` scope check in `middleware/auth.ts`.
9. **Custom API Connector & Routes:** Wire custom connector, pacing/batching per Owner decisions, and management REST routes.
10. **Verification Gate:** Execute all 28 baseline files (333 runner units) + all 11 new Phase 3.3 files (159 leaf tests -> 492 projected runner units).

---

## 5. Mathematical Test Accounting & Minimum Acceptance Threshold

The actual baseline repository test suite at `NEW-SAAS/tests/` was inspected directly on disk and reconciled across **five exact metric dimensions** (eliminating earlier fabricated 10-file placeholder tables):

| # | Real Test File Path (`NEW-SAAS/tests/...`) | Origin Stage | `describe` Suites | Parent `test()` Wrappers | Executable Leaf Tests (`it` / `t.test`) | Runner Units (`node --test`) | Focus Area |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | `tests/integration/api-routes.test.ts` | Stage 1–3.1 | 0 | 1 | 10 | 11 | API route CRUD & auth |
| **2** | `tests/integration/applicator-and-rollback.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Price applicator & rollback |
| **3** | `tests/integration/postgres-rls.test.ts` | Stage 1–3.1 | 1 | 0 | 8 | 8 | Baseline PostgreSQL RLS isolation |
| **4** | `tests/integration/tenant-isolation.test.ts` | Stage 1–3.1 | 0 | 1 | 5 | 6 | Multi-tenant repository isolation |
| **5** | `tests/integration/webhooks.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Webhook delivery & HMAC signing |
| **6** | `tests/integration/workers-and-idempotency.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Background workers & idempotency |
| **7** | `tests/unit/api-keys.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | API key generation & scopes |
| **8** | `tests/unit/connector-factory.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Connector factory routing |
| **9** | `tests/unit/connectors-crypto.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Connector secret encryption |
| **10** | `tests/unit/custom-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Baseline custom REST connector |
| **11** | `tests/unit/importer.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Catalog feed importer |
| **12** | `tests/unit/phase-3-1-audit.test.ts` | Stage 1–3.1 | 0 | 1 | 26 | 27 | Phase 3.1 security audit checks |
| **13** | `tests/unit/repository.test.ts` | Stage 1–3.1 | 0 | 1 | 2 | 3 | Repository CRUD basics |
| **14** | `tests/unit/sanitizer.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Input/log sanitization |
| **15** | `tests/unit/security-ssrf.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | SSRF & DNS baseline checks |
| **16** | `tests/unit/shopify-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 16 | 17 | Shopify adapter |
| **17** | `tests/unit/validators.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | Shared validators |
| **18** | `tests/unit/woocommerce-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | WooCommerce adapter |
| **—** | **Stage 1–3.1 Baseline Subtotal (18 Files)** | **Baseline** | **1** | **17** | **165** | **182** | **Verified Baseline Suite** |
| **19** | `tests/integration/mapping-api-routes.test.ts` | Phase 3.2 | 0 | 1 | 7 | 8 | Mapping API REST endpoints |
| **20** | `tests/integration/store-field-mapping-repo.test.ts` | Phase 3.2 | 1 | 0 | 7 | 7 | Store field mapping PG repo |
| **21** | `tests/unit/mapping/custom-fixtures.test.ts` | Phase 3.2 | 1 | 0 | 4 | 4 | Custom fixture mapping |
| **22** | `tests/unit/mapping/financial-key-matcher.test.ts` | Phase 3.2 | 1 | 0 | 12 | 12 | Financial confidentiality matcher |
| **23** | `tests/unit/mapping/nested-sanitizer.test.ts` | Phase 3.2 | 1 | 0 | 20 | 20 | Nested payload sanitizer |
| **24** | `tests/unit/mapping/path-extractor.test.ts` | Phase 3.2 | 1 | 0 | 8 | 8 | Safe dot/bracket path extractor |
| **25** | `tests/unit/mapping/redos-guard.test.ts` | Phase 3.2 | 1 | 0 | 9 | 9 | ReDoS regex guard |
| **26** | `tests/unit/mapping/schema-discovery-and-preview.test.ts` | Phase 3.2 | 1 | 0 | 3 | 3 | Schema discovery & preview |
| **27** | `tests/unit/mapping/storefront-dto.test.ts` | Phase 3.2 | 6 | 0 | 43 | 43 | Storefront 15-field DTO |
| **28** | `tests/unit/mapping/transformer-operators.test.ts` | Phase 3.2 | 5 | 0 | 37 | 37 | Mapping transform operators |
| **—** | **Phase 3.2 Subtotal (10 Files)** | **Phase 3.2** | **18** | **1** | **150** | **151** | **Verified Phase 3.2 Suite** |
| **TOTAL** | **28 Existing Baseline Test Files** | **Accepted** | **19** | **18** | **315** | **333** | **$315 + 18 = 333$ Runner Units** |

### Projected Phase 3.3 Suite Arithmetic (Prospective Only — 0 Implemented)

| Metric Dimension | Existing Verified Baseline | Prospective Phase 3.3 Planned | Projected Future Total | Current Execution Status |
| :--- | :---: | :---: | :---: | :--- |
| **Test Files on Disk** | **28** | **11** | **39** | 28 existing baseline files; **0** Phase 3.3 files created |
| **Executable Leaf Tests (`it` / `t.test`)** | **315** | **159** | **474** | 315 Stage 1–3.2 baseline leaf tests; **0** Phase 3.3 tests implemented or run |
| **Parent `test()` Wrappers** | **18** | **0** (all new suites use `describe/it`) | **18** | Counted as runner units by `node --test` |
| **`describe()` Suite Containers** | **19** | **11** (1+ per planned file) | **30** | Observed live in baseline `npm test`: 19 suites |
| **Runner-Reported `tests` (`node --test`)** | **333** | **159** | **492** | **Baseline-only live read-only `npm test`: tests 333, suites 19, pass 333, fail 0 (`19,123.57 ms`) — NOT Phase 3.3 acceptance evidence; 0 Phase 3.3 tests run** |

> [!NOTE]
> Inside the 159 planned Phase 3.3 leaf tests across 11 files: `HTTP-08` (`http-transport.test.ts`) executes **30 parameterized subtests** (`HTTP-08-REDIR-01..30`), and `DB-CONC-12..18` (`database-concurrency.test.ts`) parameterize **24 security assertions** (`SEC-TOMB-01..12`, `SEC-SCOPE-01..06`, `SEC-RET-01..06`) plus key-rotation and `public.users` column-privilege checks without inflating the 159 top-level leaf test count.

---

## 6. Canonical Owner Decision & Proposal Register

All six core/governance architectural decisions (**Decisions A–E, L**) and six forward-looking proposals (**Proposals F–K**) remain strictly **PENDING OWNER APPROVAL**. Neither specification authoring nor technical review grants authority to approve or unilaterally adopt any option.

| ID | Category | Title / Scope | Defined Alternatives | Default / Proposed Option | Scope Boundary & Notes | Status |
| :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **A** | Core Decision | Persistence Model | **(A.1)** Dedicated relational `store_endpoint_configurations` table with RLS<br>**(A.2)** Versioned JSONB column `stores.endpoint_config` with optimistic locking | **A.1** (Dedicated table) | Both enforce identical tenant RLS, AADv1 encryption, and audit logging | **PENDING OWNER APPROVAL** |
| **B** | Core Decision | Outbound Push Batch Size | **(B.1)** 50 items/batch<br>**(B.2)** 100 items/batch<br>**(B.3)** 250 items/batch | **B.2** (100 items/batch) | Integration push batching; strictly separate from 1,000-row DB retention purge limit and Proposal K | **PENDING OWNER APPROVAL** |
| **C** | Core Decision | Pagination Contract | **(C.1)** Explicit configurable enum (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`)<br>**(C.2)** Cursor-first hybrid<br>**(C.3)** Cursor-only strict contract | **C.1** (Explicit enum) | Custom REST pagination extraction; bounded at 10,000 pages max with cycle detection | **PENDING OWNER APPROVAL** |
| **D** | Core Decision | Request Pacing & Concurrency | **(D.1)** Sequential paced requests<br>**(D.2)** Unpaced sequential requests<br>**(D.3)** Bounded parallel pool (e.g., max 5 concurrent requests) | **D.1** (Sequential paced) | Governs worst-case worker HTTP payload buffer footprint (14 MB under D.1 vs 70 MB under D.3) | **PENDING OWNER APPROVAL** |
| **E** | Core Decision | Store Deletion, Audit Retention & Global Audit Reader | **(E.1)** Cascade delete with nullable audit FK<br>**(E.2)** Soft delete (`deleted_at`)<br>**(E.3)** Restricted delete while active config exists<br>Plus audit retention baseline & `syncpricer_audit_reader` activation | **E.1 / E.2** & default disabled reader | `syncpricer_audit_reader` remains `NOLOGIN` with ZERO grants/policies until approved | **PENDING OWNER APPROVAL** |
| **F** | Proposal | Async Webhook Outbox Delivery | **(F.1)** In-process HTTP dispatch<br>**(F.2)** Transactional outbox table + worker<br>**(F.3)** Managed external broker | **F.2** (Transactional outbox) | Post-Phase 3.3 webhook reliability enhancement | **PENDING OWNER APPROVAL** |
| **G** | Proposal | Multi-Instance Rate Limiting & Rollback Policy | **(G.1)** Per-instance token bucket<br>**(G.2)** Redis distributed bucket<br>**(G.3)** PG advisory lock limiter | **G.2** (Redis distributed) | Phase 3.3 uses per-worker pacing/limits only | **PENDING OWNER APPROVAL** |
| **H** | Proposal | Upstream Circuit Breaker Policy | **(H.1)** 5 failures/30s -> 60s open<br>**(H.2)** 10 failures/60s -> 120s open<br>**(H.3)** Adaptive error-rate breaker | **H.1** (5 failures / 30s / 60s) | Deferred upstream isolation; Phase 3.3 uses timeouts + bounded retries | **PENDING OWNER APPROVAL** |
| **I** | Proposal | Retention Governance & Dynamic Mapping Rules | Retention floor baseline (provisional 90d default / >=14d floor / 14d reduction notice) & AST vs JSONPath mapping extensions | 90d default / 14d floor; Pure AST | No unsupported statutory claims; retention purge workers remain disabled until approved | **PENDING OWNER APPROVAL** |
| **J** | Proposal | Automated KMS/mTLS Key Rotation & Break-Glass | **(J.1)** Manual rotation via API<br>**(J.2)** ACME renewal<br>**(J.3)** Vault dynamic leasing & emergency break-glass | **J.3** (Vault dynamic leasing) | Phase 3.3 specifies static/rotated key table (`sta_signing_keys`) lookup only | **PENDING OWNER APPROVAL** |
| **K** | Proposal | Large Payload Chunking Ceilings | **(K.1)** 1,000 items (16 MB buffer)<br>**(K.2)** 5,000 items (64 MB buffer)<br>**(K.3)** 500 items (8 MB buffer) | **K.1** (1,000 items / 16 MB) | Bulk import chunking; strictly distinct from Decision B (50/100/250) and DB purge (1,000/5,000) | **PENDING OWNER APPROVAL** |
| **L** | Governance Decision | Retention Purge Authorization Identity Model | **(L.1) Preferred Proposal:** Managed-cloud-compatible `syncpricer_governance_admin` (`NOLOGIN` role granted to dedicated non-service operator) + `SECURITY DEFINER` RPC + `xid8`-bound `active_retention_approvals` (no `rolsuper` required; works on RDS/Cloud SQL/self-hosted)<br>**(L.2) Provisional Default:** Self-hosted `rolsuper` DBA invoking `SECURITY INVOKER` `set_retention_purge_authorization()` | **L.1** (**Preferred Proposal — Pending Owner Approval**; L.2 retained in default DDL) | Segregated in `PROPOSAL_L1_GOVERNANCE_SQL`; NOT locked in as approved architecture until Owner accepts added complexity & independent RLS review | **PENDING OWNER APPROVAL** |


---

# PART 4: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.30)

# SYNCPRICER: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.30)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** SP-TEST-CRITERIA-PHASE-3-3-REV6.30  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.30  
**Date:** November 26, 2026  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Acceptance Specification & Isolated SQL Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

> [!CAUTION]
> **DOCUMENTATION & ARCHITECTURE SPECIFICATION ONLY — IMPLEMENTATION NOT AUTHORIZED**  
> Phase 3.3 implementation has **NOT** been authorized. Zero application source files, tests, database schemas, or migrations in `NEW-SAAS` have been implemented or executed. `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly untouched and read-only.

---

## 1. Executive Summary & Verification Framework

This document defines formal acceptance criteria `AC-3.3-01` through `AC-3.3-22`, the prospective 159-leaf-test Phase 3.3 verification suite across 11 files, and reconciled security subtests for **Revision 6.30**. Zero Phase 3.3 tests exist or have been executed in `NEW-SAAS/tests/`. Read-only `npm test` verified only the **333 existing Stage 1–3.2 baseline runner units** across 28 existing files (NOT Phase 3.3 acceptance evidence); isolated SQL verification covered single-process DDL behavior in in-memory PostgreSQL 18.6 WASM (`PGlite 0.5.16`), while multi-PID contention, live PgBouncer transaction pooling, `SIGKILL`/WAL `pg_xact_status` recovery, and real native operator logins testing `Decision L.1` `NOINHERIT`/`INHERIT` + `SET ROLE` behavior remain required staging gates.

---

## 2. Formal Acceptance Criteria (`AC-3.3-01` to `AC-3.3-22`)

- **AC-3.3-01 (URL Scheme & Protocol Validation):** Universal `https:` required across all environments; plaintext `http:`, `ftp:`, `file:`, `gopher:` and path traversal fail closed.
- **AC-3.3-02 (Pure AST Template Engine & Budgets):** No `eval`/`Function`/`vm`; prototype keys blocked; AST depth $<= 5$, node visits $<= 1,000$, rendered UTF-8 output $<= 64$ KB.
- **AC-3.3-03 (Custom API Connector Dispatch & Resilience):** URL/header secret injection, AST payload transform, backoff on 429/retryable 5xx.
- **AC-3.3-04 (Response Envelope Parsing):** Root/JSONPath item extraction, expected status & JSON MIME verification, malformed body fail-closed.
- **AC-3.3-05 (Pagination Invariants — Decision C Conditional):** Cycle detection, empty/null/404/204 termination, 10,000-page ceiling across Decision C branches (`C.1` / `C.2` / `C.3`).
- **AC-3.3-06 (Financial Confidentiality & Storefront DTO):** 15-field allowlist, recursive strip of `cost`/`margin`/`wholesalePrice`/`supplierId`/`markup`, flat primitive `specifications`/`customFields`.
- **AC-3.3-07 (7-Counter Payload & Concurrent Memory Bounds):** Counter 1 (64 KB single / 4 MB batch), Counter 2 (4 MB), Counter 3 (wire telemetry only), Counter 4 (10 MB), Counter 5 (10 MB & 100:1 bomb defense after >= 64 KB compressed), Counter 6 (64 KB item), Counter 7 (10 MB stream buffer); worker payload ceiling <= 14 MB (D.1) / 70 MB (D.3 @ 5 concurrent).
- **AC-3.3-08 (Multi-Boundary Secret Redaction):** Masked API GET (`"********"`), scrubbed logs, APM spans, and error messages.
- **AC-3.3-09 (Pacing & Concurrency — Decision D Conditional):** `D.1` sequential paced vs `D.2` unpaced vs `D.3` bounded parallel pool.
- **AC-3.3-10 (Batch Size — Decision B Conditional):** 50 / 100 / 250 outbound push batch size (distinct from 1,000/5,000 DB purge and Proposal K bulk chunks).
- **AC-3.3-11 (Normalized Errors):** Deterministic domain error normalization for transport/timeout/validation failures.
- **AC-3.3-12 (Management API RBAC):** Tenant-isolated REST CRUD with schema validation and rate limiting; zero `'admin'` wildcard bypass.
- **AC-3.3-13 (Zero-Trust PostgreSQL Security Kernel & Retention Purge):** `xid8` transaction binding, `consume_sta_token` + `activate_tenant_context` without direct runtime table DML, `FORCE RLS` on all tables with zero `BYPASSRLS` and zero `USING (true)`, separated `users` global auth lookup (`password_hash` column denied to `syncpricer_app_user`), `products` `price:write` column/trigger isolation, `purge_tenant_data_atomic` zero direct `DELETE` + `retention_policies` + `FOR UPDATE SKIP LOCKED` lock policy + legal hold protection, `max_prepared_transactions = 0`, `syncpricer_audit_reader` `NOLOGIN` disabled in default DDL.
- **AC-3.3-14 (Store Deletion — Decision E Conditional):** Branches `E.1` (cascade with nullable audit FK), `E.2` (soft delete), `E.3` (restrict).
- **AC-3.3-15 (SSRF Defense & Socket Pinning):** Numeric `4 | 6` DNS `all: true`, RFC 6890 / 6052 / 8215, canonical IPv4 only, physical socket IP pinning.
- **AC-3.3-16 (mTLS HMAC Pool Isolation):** `TLS_PEM_v2` / `TLS_PFX_v1` binary length-prefixed HMAC-SHA256 fingerprints, `maxCachedSessions: 0`, native RFC 9525/5280 validation, 13-control OCSP/AIA/CRL SSRF defense, immediate socket destruction on rotation.
- **AC-3.3-17 (Reconciled 30-Combination Redirect Policy):** Exact parity with `secure-transport.ts` L318–337 and RFC 9110: same-origin `301/302/303` rewrite non-`HEAD` to `GET` & drop body & strip content headers; `HEAD` always preserved as `HEAD`; **all** cross-origin state-changing or body redirects blocked before rewrite; `307/308` same-origin buffered replay only (non-replayable stream fails closed); cross-origin mTLS withheld; max 5 hops & loop detection.
- **AC-3.3-18 (DB Pool Hygiene):** PgBouncer transaction mode uses pure `xid8` isolation (zero `server_reset_query` reliance); session mode runs `DISCARD ALL` and destroys errored clients via `client.release(err)`.
- **AC-3.3-19 ($2^{20}$ Encryption Accounting):** NIST SP 800-38D per-key encryption cap tracked atomically.
- **AC-3.3-20 (Byte-Exact `AADv1` Grammar):** UTF-8 length prefixes, `-1` null `storeId`, 4 verified test vectors, dual canonical invariants.
- **AC-3.3-21 (Timeouts):** Connect 5s, response TTFB 15s, idle 30s, total deadline 60s (revocation sub-fetch 2s/5s).
- **AC-3.3-22 (Management API Security):** Secret redaction, rate limits, immutable audit logs.

---

## 3. Comprehensive Phase 3.3 Planned Test Catalog (159 Leaf Tests Across 11 Files)

### 3.1–3.6 Unit Test Suites (`VAL`, `SSRF`, `TMPL`, `RESP`, `PAG`, `SEC-SUB` — 75 Leaf Tests)
- `tests/unit/custom/endpoint-config-validator.test.ts` (`VAL-01..12`, 12 leaf): HTTPS, traversal, methods, timeouts, 15-field DTO, cost strip, flat specs, 64 KB/4 MB payload limits, pagination/envelope schema.
- `tests/unit/network/ssrf-dns-resolver.test.ts` (`SSRF-01..15`, 15 leaf): IPv4/IPv6 RFC 6890, 6052, 8215, non-canonical IPv4, mixed DNS fail-closed.
- `tests/unit/template/pure-ast-template-engine.test.ts` (`TMPL-01..12`, 12 leaf): Interpolation, nesting, loops, conditionals, filters, AST depth <= 5, nodes <= 1,000, 64 KB UTF-8 ceiling, zero `eval/Function/vm`, prototype defense.
- `tests/unit/custom/response-envelope-parser.test.ts` (`RESP-01..10`, 10 leaf): Root/nested extraction, total count, empty array, error extract, status/MIME validation, malformed JSON, cursor extraction.
- `tests/unit/custom/pagination-handler.test.ts` (`PAG-01..10`, 10 leaf): Body/Link cursors, cycle detection, empty/404/204 stop, 10,000-page cap, Decision C offset/page branches.
- `tests/unit/security/secret-vault-crypto.test.ts` (`SEC-SUB-01..16`, 16 leaf): AES-256-GCM encrypt/decrypt/tamper, $2^{20}$ counter, `AAD-1..4` vectors (104/110/75/117B), malformed UTF-8, embedded null, invalid domain, canonical round-trip.

### 3.7 Outbound HTTP Transport (`tests/unit/network/http-transport.test.ts` — 20 Leaf Tests)
SyncPricer enforces an exhaustive 30-combination HTTP redirect matrix across 6 methods (`GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`) $\times$ 5 redirect status codes (`301`, `302`, `303`, `307`, `308`), **reconciled 100% against existing Phase 3.1/3.2 implementation in `packages/connectors/src/security/secure-transport.ts` (lines 318–337)** and RFC 9110 §15.4:

1. **Pre-Rewrite Cross-Origin Guard (`secure-transport.ts` L318–323):** Whenever `isCrossOrigin` is true (`nextUrl.origin !== initialOrigin || nextUrl.origin !== parsedUrl.origin`) and the current request is either **state-changing** (`POST`, `PUT`, `PATCH`, `DELETE`) **OR** carries a non-undefined request body (`currentBody !== undefined`), the redirect is **BLOCKED IMMEDIATELY** (`Security Block: Prohibited cross-origin redirect` / `CROSS_ORIGIN_STATE_REDIRECT_PROHIBITED`), even on `301`, `302`, `303`, `307`, or `308`.
2. **RFC 9110 §15.4.2 (301) & §15.4.3 (302) vs SyncPricer Same-Origin Rewrite Policy (`secure-transport.ts` L326–330):** RFC 9110 documents historical `POST -> GET` conversion and does not mandate rewriting `PUT/PATCH/DELETE`. For **same-origin** `301` and `302` responses on non-`HEAD` requests (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`), SyncPricer deliberately rewrites the followed method to `GET`, drops `currentBody`, and strips body-specific headers (`Content-Type`, `Content-Length`, `Content-Encoding`, `Content-Language`, `Content-Location`, `Content-Range`, `Digest`, `Transfer-Encoding`).
3. **RFC 9110 §15.4.4 (303 See Other):** `HEAD` ALWAYS remains `HEAD` (`RFC 9110 §15.4.4`); `GET` remains `GET`; **same-origin** `POST`, `PUT`, `PATCH`, and `DELETE` transition to `GET`, drop the request body, and strip content headers. (Cross-origin state-changing/body `303` is blocked by Rule 1 above.)
4. **RFC 9110 §15.4.8 (307) & §15.4.9 (308):** Strictly preserves original method and replays buffered request body on **same-origin only**; cross-origin state-changing/body redirects are blocked; non-replayable streams fail closed (`STREAM_BODY_NOT_REPLAYABLE`).
5. **Cross-Origin Safe Methods (`GET` / bodyless `HEAD`) & mTLS Isolation:** Bodyless `GET` and `HEAD` may follow cross-origin `301/302/303/307/308` (up to max **5 hops** per SyncPricer policy, with cycle detection) ONLY after passing 8-step DNS/SSRF validation, applying `CROSS_ORIGIN_ALLOWED_HEADERS` allowlist filtering, stripping URL/query credentials, and strictly withholding client mTLS certs (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED` unless explicitly configured).

| Row # | Initial Method | Status | Same-Origin Result Method & Body | Cross-Origin Outcome | Headers & Security Handling |
| :---: | :--- | :---: | :--- | :--- | :--- |
| **1–3** | `GET` | **301, 302, 303** | `GET`, no body | Allowed if SSRF/DNS pass | Cross-origin applies safe header allowlist |
| **4–5** | `GET` | **307, 308** | `GET`, no body | Allowed (bodyless GET only) | Cross-origin strips credentials & client certs |
| **6–10** | `HEAD` | **301, 302, 303, 307, 308** | **`HEAD` preserved** (never GET) | Allowed if bodyless & SSRF pass | RFC 9110 §15.4.4 preserves `HEAD`; mTLS withheld |
| **11–12** | `POST` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **13** | `POST` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **14–15** | `POST` | **307, 308** | **Preserve `POST`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **16–17** | `PUT` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **18** | `PUT` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **19–20** | `PUT` | **307, 308** | **Preserve `PUT`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **21–22** | `DELETE` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **23** | `DELETE` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **24–25** | `DELETE` | **307, 308** | **Preserve `DELETE`**, replay if body | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |
| **26–27** | `PATCH` | **301, 302** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | SyncPricer same-origin mutation-prevention policy |
| **28** | `PATCH` | **303** | **Rewrite -> `GET`**, drop body | **BLOCKED** (cross-origin state-changing) | Strips body-specific headers on same-origin GET |
| **29–30** | `PATCH` | **307, 308** | **Preserve `PATCH`**, replay buffered | **BLOCKED** (cross-origin state/body) | Fails closed if unbuffered stream |

- `HTTP-01..07`: Connect 5s timeout, TTFB 15s timeout, 10 MB stream ceiling, decompression bomb > 100:1 after >= 64 KB, 60s total deadline, pooling disabled/enabled partitioned by `TLS_PEM_v2` HMAC key.
- `HTTP-08`: Executes **30 parameterized subtests** (`HTTP-08-REDIR-01..30`) asserting every row of the reconciled redirect matrix above (and covers the 19 edge behaviors `REDIR-VAR-01..19` across `HTTP-09..20`).
- `HTTP-09`: Per-hop DNS/SSRF re-validation across redirects.
- `HTTP-10`: **Reconciled `POST` Redirects:** Same-origin `301/302` rewrites `POST -> GET`, drops body, strips content headers; cross-origin `POST` `301/302/303` fails closed (`CROSS_ORIGIN_STATE_REDIRECT_PROHIBITED`).
- `HTTP-11`: **Reconciled `PUT/PATCH/DELETE` Redirects:** Same-origin `301/302` rewrites to `GET` and drops body; cross-origin state-changing/body redirect fails closed.
- `HTTP-12..20`: Same-origin `303 -> GET` drop body; `HEAD` preserved on `303`; `307/308` same-origin buffered replay vs cross-origin reject vs non-replayable stream close; header/query credential strip; 5-hop cap; cycle loop abort.

### 3.8–3.9 Custom Connector & Outbound TCP/TLS Security (`CONN-01..12`, `SEC-TCP-01..24` — 36 Leaf Tests)
- `tests/integration/custom/custom-api-connector.test.ts` (`CONN-01..12`, 12 leaf): URL/path/secret formatting, AST transform, HTTP dispatch, Decision C pagination, 429/5xx backoff, error redaction, Decision B batching (50/100/250), Decision D pacing & bounded concurrency.
- `tests/integration/security/outbound-security.test.ts` (`SEC-TCP-01..24`, 24 leaf): Socket IP pinning assertion, kernel/socket SSRF blocks (`127.0.0.1`, `10/8`, `169.254.169.254`, `::1`, `fc00::/7`, `fe80::/10`, `0/8`, `::`, `255.255.255.255`, RFC 6052/8215, alternate IPv4, DNS rebinding, mixed DNS), strict TLS + RFC 9525 SAN/wildcard checks, mTLS binding & cross-origin cert withholding, `maxCachedSessions: 0`, `TLS_PEM_v2` HMAC pool isolation, rotation socket destruction, CA partition isolation, zero JS `checkServerIdentity`, and 13-control OCSP/AIA/CRL SSRF + 13-condition fail-closed revocation checks.

### 3.10 Database Security, Concurrency & Privilege Isolation (`tests/integration/database/database-concurrency.test.ts` — 18 Leaf Tests Parameterizing 24+ Security Subtests)

#### 3.10.1 Primary Leaf Tests (`DB-CONC-01..18`)
- `DB-CONC-01..03`: Cross-tenant `SELECT`, `UPDATE`, `DELETE` return 0 rows under `FORCE RLS` with zero `BYPASSRLS`.
- `DB-CONC-04..05`: Cross-tenant `INSERT` `WITH CHECK` fails (`42501`); `public.users` pre-tenant `authenticate_user_lookup` works ONLY for `syncpricer_auth_service`, while `syncpricer_app_user` sees only active tenant members and receives `permission denied` on `password_hash`.
- `DB-CONC-06`: `public.products` `BEFORE INSERT OR UPDATE` column/trigger enforcement proves `product:create` alone only permits default price/stock shells (requiring `price:write` / `stock:write` to initialize non-default values on `INSERT`), `price:write` mutates price columns ONLY, `stock:write` cannot alter price columns, and immutable columns (`id`, `tenant_id`, `sku`, `created_at`) are blocked.
- `DB-CONC-07`: `[Decision A.1]` Unique active version index enforces single active config per store.
- `DB-CONC-08..10`: `[Decision E.1/E.2/E.3]` Cascade, soft-delete, and restrict store deletion semantics.
- `DB-CONC-11`: PgBouncer transaction pooling `xid8` isolation across sequential transactions on same backend (zero `server_reset_query` reliance) + session pooling `DISCARD ALL` & dirty `client.release(err)`.
- `DB-CONC-12..15` *(parameterizing `SEC-TOMB-01..12` & `SEC-SCOPE-01..06`)*: Zero direct runtime DML on `active_tenant_transactions` & `nonce_tombstones`, hardened idempotent role attribute reconciliation & fail-closed membership barrier, STA v2 12-point check (envelope, `issued_at` future/305s max-age, constant-time HMAC, `key_id` lookup with `activated_at <= clock_timestamp()` & positive active/retiring deadline check + `chk_sta_key_retire_deadline`, `request_id` uniqueness), `activate_tenant_context(..., p_required_scope)`, `'admin'` scope rejection, `retiring` vs `retired` signing keys, Phase-2 rollback preserves Phase-1 tombstone burn, trigger blocks tombstone `DELETE/UPDATE/TRUNCATE`, tenant-switching rejection.
- `DB-CONC-16..18` *(parameterizing `SEC-RET-01..06`)*: `syncpricer_retention_worker` zero direct `DELETE` / `SELECT`, `retention:admin` blocked from self-authorizing `is_purge_authorized` (column privileges + `protect_retention_authorization()` trigger; exclusive governance RPC `set_retention_purge_authorization`), `purge_tenant_data_atomic` strict `1..5000` `p_batch_limit` validation (`RETENTION_INVALID_BATCH_LIMIT`) + claim-derived tenant + `retention_policies` + `is_legal_hold = false` via bounded CTEs across `price_history`, `scrape_jobs`, and `sync_jobs` + `FOR UPDATE SKIP LOCKED` lock policy, zero `USING (true)` owner policies, `max_prepared_transactions = 0` guard on `prune_abandoned_tenant_contexts`, `syncpricer_audit_reader` `NOLOGIN` zero grants/policies.

#### 3.10.2 Mapped Detailed Security Subtests (`SEC-TOMB-01..12`, `SEC-SCOPE-01..06`, `SEC-RET-01..06`)
- **Tombstone & Replay (`SEC-TOMB-01..12`, mapped to `DB-CONC-12..14`):** (01) happy-path STA v2 consume; (02) immediate nonce replay `23505`; (03) duplicate `request_id` `23505` (`STA_REQUEST_ID_ALREADY_USED`); (04) invalid HMAC signature `28000`; (05) expired / future `issued_at` / >305s max-age token `28000`; (06) caller param / `p_required_scope` / wrong secret tamper immunity; (07) `syncpricer_app_user` denied `consume_sta_token` `42501`; (08) Phase-2 rollback keeps Phase-1 tombstone burned; (09) DB restart WAL durability of tombstones; (10) trigger blocks `DELETE/UPDATE/TRUNCATE` on `nonce_tombstones`; (11) concurrent duplicate consume race single winner; (12) worker crash between Phase 1 & Phase 2 burns token safely.
- **Granular Scope Separation (`SEC-SCOPE-01..06`, mapped to `DB-CONC-05..06, 15`):** (01) `product:read` cannot mutate products/price_history; (02) `price:write` cannot mutate `store_field_mappings` or stock/metadata/SKU and `stock:write` cannot mutate price columns; (03) hardcoded policy scope lookup immunity; (04) literal `'admin'` scope rejected by both STA parser and DB policies; (05) strict read vs write policy separation across all 11 business permission families; (06) empty/unsorted/duplicate scope rejection.
- **Retention & Privilege Audit (`SEC-RET-01..06`, mapped to `DB-CONC-16..18`):** (01) authorized purge deletes only eligible expired rows across `price_history`, `scrape_jobs`, and `sync_jobs` for claim tenant while preserving legal-hold and recent (<90d) rows; (02) zero cross-tenant deletions even when Tenant B has older rows; (03) unauthorized roles blocked from `purge_tenant_data_atomic` (`42501`), worker blocked from direct `SELECT/DELETE`, and invalid `p_batch_limit` (<1 or >5000) rejected (`22023`); (04) `RETENTION_POLICY_VIOLATION` on horizon younger than `operational_retention_days`; (05) `RETENTION_UNAUTHORIZED` when `is_purge_authorized = false`; (06) `pg_roles` asserts zero `SUPERUSER`, zero `BYPASSRLS`, zero `USING (true)`, `max_prepared_transactions = 0`, and `syncpricer_audit_reader` `NOLOGIN`.

### 3.11 Management API Integration (`tests/integration/api/management-api-endpoints.test.ts` — `API-01..10`, 10 Leaf Tests)
- CRUD endpoints, `"********"` redaction, HTTPS/SSRF rejection, test-connection probe, secret rotation, immutable audit logs, rate limiting.

---

## 4. Test Migration Traceability & Mathematical Accounting

The actual baseline repository test suite at `NEW-SAAS/tests/` was inspected directly on disk and reconciled across **five exact metric dimensions** (eliminating earlier fabricated 10-file placeholder tables):

| # | Real Test File Path (`NEW-SAAS/tests/...`) | Origin Stage | `describe` Suites | Parent `test()` Wrappers | Executable Leaf Tests (`it` / `t.test`) | Runner Units (`node --test`) | Focus Area |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | `tests/integration/api-routes.test.ts` | Stage 1–3.1 | 0 | 1 | 10 | 11 | API route CRUD & auth |
| **2** | `tests/integration/applicator-and-rollback.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Price applicator & rollback |
| **3** | `tests/integration/postgres-rls.test.ts` | Stage 1–3.1 | 1 | 0 | 8 | 8 | Baseline PostgreSQL RLS isolation |
| **4** | `tests/integration/tenant-isolation.test.ts` | Stage 1–3.1 | 0 | 1 | 5 | 6 | Multi-tenant repository isolation |
| **5** | `tests/integration/webhooks.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Webhook delivery & HMAC signing |
| **6** | `tests/integration/workers-and-idempotency.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Background workers & idempotency |
| **7** | `tests/unit/api-keys.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | API key generation & scopes |
| **8** | `tests/unit/connector-factory.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Connector factory routing |
| **9** | `tests/unit/connectors-crypto.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Connector secret encryption |
| **10** | `tests/unit/custom-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Baseline custom REST connector |
| **11** | `tests/unit/importer.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Catalog feed importer |
| **12** | `tests/unit/phase-3-1-audit.test.ts` | Stage 1–3.1 | 0 | 1 | 26 | 27 | Phase 3.1 security audit checks |
| **13** | `tests/unit/repository.test.ts` | Stage 1–3.1 | 0 | 1 | 2 | 3 | Repository CRUD basics |
| **14** | `tests/unit/sanitizer.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Input/log sanitization |
| **15** | `tests/unit/security-ssrf.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | SSRF & DNS baseline checks |
| **16** | `tests/unit/shopify-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 16 | 17 | Shopify adapter |
| **17** | `tests/unit/validators.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | Shared validators |
| **18** | `tests/unit/woocommerce-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | WooCommerce adapter |
| **—** | **Stage 1–3.1 Baseline Subtotal (18 Files)** | **Baseline** | **1** | **17** | **165** | **182** | **Verified Baseline Suite** |
| **19** | `tests/integration/mapping-api-routes.test.ts` | Phase 3.2 | 0 | 1 | 7 | 8 | Mapping API REST endpoints |
| **20** | `tests/integration/store-field-mapping-repo.test.ts` | Phase 3.2 | 1 | 0 | 7 | 7 | Store field mapping PG repo |
| **21** | `tests/unit/mapping/custom-fixtures.test.ts` | Phase 3.2 | 1 | 0 | 4 | 4 | Custom fixture mapping |
| **22** | `tests/unit/mapping/financial-key-matcher.test.ts` | Phase 3.2 | 1 | 0 | 12 | 12 | Financial confidentiality matcher |
| **23** | `tests/unit/mapping/nested-sanitizer.test.ts` | Phase 3.2 | 1 | 0 | 20 | 20 | Nested payload sanitizer |
| **24** | `tests/unit/mapping/path-extractor.test.ts` | Phase 3.2 | 1 | 0 | 8 | 8 | Safe dot/bracket path extractor |
| **25** | `tests/unit/mapping/redos-guard.test.ts` | Phase 3.2 | 1 | 0 | 9 | 9 | ReDoS regex guard |
| **26** | `tests/unit/mapping/schema-discovery-and-preview.test.ts` | Phase 3.2 | 1 | 0 | 3 | 3 | Schema discovery & preview |
| **27** | `tests/unit/mapping/storefront-dto.test.ts` | Phase 3.2 | 6 | 0 | 43 | 43 | Storefront 15-field DTO |
| **28** | `tests/unit/mapping/transformer-operators.test.ts` | Phase 3.2 | 5 | 0 | 37 | 37 | Mapping transform operators |
| **—** | **Phase 3.2 Subtotal (10 Files)** | **Phase 3.2** | **18** | **1** | **150** | **151** | **Verified Phase 3.2 Suite** |
| **TOTAL** | **28 Existing Baseline Test Files** | **Accepted** | **19** | **18** | **315** | **333** | **$315 + 18 = 333$ Runner Units** |

### Projected Phase 3.3 Suite Arithmetic (Prospective Only — 0 Implemented)

| Metric Dimension | Existing Verified Baseline | Prospective Phase 3.3 Planned | Projected Future Total | Current Execution Status |
| :--- | :---: | :---: | :---: | :--- |
| **Test Files on Disk** | **28** | **11** | **39** | 28 existing baseline files; **0** Phase 3.3 files created |
| **Executable Leaf Tests (`it` / `t.test`)** | **315** | **159** | **474** | 315 Stage 1–3.2 baseline leaf tests; **0** Phase 3.3 tests implemented or run |
| **Parent `test()` Wrappers** | **18** | **0** (all new suites use `describe/it`) | **18** | Counted as runner units by `node --test` |
| **`describe()` Suite Containers** | **19** | **11** (1+ per planned file) | **30** | Observed live in baseline `npm test`: 19 suites |
| **Runner-Reported `tests` (`node --test`)** | **333** | **159** | **492** | **Baseline-only live read-only `npm test`: tests 333, suites 19, pass 333, fail 0 (`19,123.57 ms`) — NOT Phase 3.3 acceptance evidence; 0 Phase 3.3 tests run** |

> [!NOTE]
> Inside the 159 planned Phase 3.3 leaf tests across 11 files: `HTTP-08` (`http-transport.test.ts`) executes **30 parameterized subtests** (`HTTP-08-REDIR-01..30`), and `DB-CONC-12..18` (`database-concurrency.test.ts`) parameterize **24 security assertions** (`SEC-TOMB-01..12`, `SEC-SCOPE-01..06`, `SEC-RET-01..06`) plus key-rotation and `public.users` column-privilege checks without inflating the 159 top-level leaf test count.

---

## 5. Status of Outstanding Owner Decisions

All six core/governance architectural decisions (**Decisions A–E, L**) and six forward-looking proposals (**Proposals F–K**) remain strictly **PENDING OWNER APPROVAL**. Neither specification authoring nor technical review grants authority to approve or unilaterally adopt any option.

| ID | Category | Title / Scope | Defined Alternatives | Default / Proposed Option | Scope Boundary & Notes | Status |
| :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **A** | Core Decision | Persistence Model | **(A.1)** Dedicated relational `store_endpoint_configurations` table with RLS<br>**(A.2)** Versioned JSONB column `stores.endpoint_config` with optimistic locking | **A.1** (Dedicated table) | Both enforce identical tenant RLS, AADv1 encryption, and audit logging | **PENDING OWNER APPROVAL** |
| **B** | Core Decision | Outbound Push Batch Size | **(B.1)** 50 items/batch<br>**(B.2)** 100 items/batch<br>**(B.3)** 250 items/batch | **B.2** (100 items/batch) | Integration push batching; strictly separate from 1,000-row DB retention purge limit and Proposal K | **PENDING OWNER APPROVAL** |
| **C** | Core Decision | Pagination Contract | **(C.1)** Explicit configurable enum (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`)<br>**(C.2)** Cursor-first hybrid<br>**(C.3)** Cursor-only strict contract | **C.1** (Explicit enum) | Custom REST pagination extraction; bounded at 10,000 pages max with cycle detection | **PENDING OWNER APPROVAL** |
| **D** | Core Decision | Request Pacing & Concurrency | **(D.1)** Sequential paced requests<br>**(D.2)** Unpaced sequential requests<br>**(D.3)** Bounded parallel pool (e.g., max 5 concurrent requests) | **D.1** (Sequential paced) | Governs worst-case worker HTTP payload buffer footprint (14 MB under D.1 vs 70 MB under D.3) | **PENDING OWNER APPROVAL** |
| **E** | Core Decision | Store Deletion, Audit Retention & Global Audit Reader | **(E.1)** Cascade delete with nullable audit FK<br>**(E.2)** Soft delete (`deleted_at`)<br>**(E.3)** Restricted delete while active config exists<br>Plus audit retention baseline & `syncpricer_audit_reader` activation | **E.1 / E.2** & default disabled reader | `syncpricer_audit_reader` remains `NOLOGIN` with ZERO grants/policies until approved | **PENDING OWNER APPROVAL** |
| **F** | Proposal | Async Webhook Outbox Delivery | **(F.1)** In-process HTTP dispatch<br>**(F.2)** Transactional outbox table + worker<br>**(F.3)** Managed external broker | **F.2** (Transactional outbox) | Post-Phase 3.3 webhook reliability enhancement | **PENDING OWNER APPROVAL** |
| **G** | Proposal | Multi-Instance Rate Limiting & Rollback Policy | **(G.1)** Per-instance token bucket<br>**(G.2)** Redis distributed bucket<br>**(G.3)** PG advisory lock limiter | **G.2** (Redis distributed) | Phase 3.3 uses per-worker pacing/limits only | **PENDING OWNER APPROVAL** |
| **H** | Proposal | Upstream Circuit Breaker Policy | **(H.1)** 5 failures/30s -> 60s open<br>**(H.2)** 10 failures/60s -> 120s open<br>**(H.3)** Adaptive error-rate breaker | **H.1** (5 failures / 30s / 60s) | Deferred upstream isolation; Phase 3.3 uses timeouts + bounded retries | **PENDING OWNER APPROVAL** |
| **I** | Proposal | Retention Governance & Dynamic Mapping Rules | Retention floor baseline (provisional 90d default / >=14d floor / 14d reduction notice) & AST vs JSONPath mapping extensions | 90d default / 14d floor; Pure AST | No unsupported statutory claims; retention purge workers remain disabled until approved | **PENDING OWNER APPROVAL** |
| **J** | Proposal | Automated KMS/mTLS Key Rotation & Break-Glass | **(J.1)** Manual rotation via API<br>**(J.2)** ACME renewal<br>**(J.3)** Vault dynamic leasing & emergency break-glass | **J.3** (Vault dynamic leasing) | Phase 3.3 specifies static/rotated key table (`sta_signing_keys`) lookup only | **PENDING OWNER APPROVAL** |
| **K** | Proposal | Large Payload Chunking Ceilings | **(K.1)** 1,000 items (16 MB buffer)<br>**(K.2)** 5,000 items (64 MB buffer)<br>**(K.3)** 500 items (8 MB buffer) | **K.1** (1,000 items / 16 MB) | Bulk import chunking; strictly distinct from Decision B (50/100/250) and DB purge (1,000/5,000) | **PENDING OWNER APPROVAL** |
| **L** | Governance Decision | Retention Purge Authorization Identity Model | **(L.1) Preferred Proposal:** Managed-cloud-compatible `syncpricer_governance_admin` (`NOLOGIN` role granted to dedicated non-service operator) + `SECURITY DEFINER` RPC + `xid8`-bound `active_retention_approvals` (no `rolsuper` required; works on RDS/Cloud SQL/self-hosted)<br>**(L.2) Provisional Default:** Self-hosted `rolsuper` DBA invoking `SECURITY INVOKER` `set_retention_purge_authorization()` | **L.1** (**Preferred Proposal — Pending Owner Approval**; L.2 retained in default DDL) | Segregated in `PROPOSAL_L1_GOVERNANCE_SQL`; NOT locked in as approved architecture until Owner accepts added complexity & independent RLS review | **PENDING OWNER APPROVAL** |


---

# PART 5: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.30)

# SYNCPRICER: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.30)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** SP-CHANGELOG-PHASE-3-3-REV6.30  
**Phase:** Phase 3.3 — Configurable Endpoints and Outbound Payload Templates  
**Revision:** 6.30  
**Date:** November 26, 2026  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (master @ b0ec9d6)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (main @ d0c8c3e / 51955fa — Strictly Read-Only)  
**Execution Mode:** Pure Documentation, Architecture Reconciliation & Isolated SQL Verification Only  
**Implementation Authorization:** NOT GRANTED — PLANNING ONLY  

> [!CAUTION]
> **DOCUMENTATION & ARCHITECTURE SPECIFICATION ONLY — IMPLEMENTATION NOT AUTHORIZED**  
> Phase 3.3 implementation has **NOT** been authorized. Zero application source files, tests, database schemas, or migrations in `NEW-SAAS` have been implemented or executed. `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly untouched and read-only.

---

## 1. Revision 6.30 Catalog ACL Hardening & Decision L.1 Membership Semantics (Closing Rev 6.29 Conditional Review)

1. **REV-30-01 — Full Fail-Closed Catalog ACL Inspection (`LEGACY_ACL_CONTRACT_VIOLATION`) Across Database, Schemas, Objects, Routines & Default Privileges:** Upgraded dirty-legacy hardening with `-- 1b` (`REVOKE CREATE ON DATABASE ... FROM PUBLIC` + `REVOKE ALL ON DATABASE ... FROM <5 managed roles>`) and `-- 1c` comprehensive `aclexplode` catalog audit over `pg_database.datacl`, `pg_namespace.nspacl`, `pg_class.relacl` (tables, views, sequences), `pg_proc.proacl`, and `pg_default_acl.defaclacl` (both schema-scoped and `<GLOBAL>`). Fails closed immediately if *any* arbitrary pre-existing rogue role retains direct `CREATE`/DB privileges, schema/table/sequence/function grants, or residual `ALTER DEFAULT PRIVILEGES` grants (whether to `PUBLIC` or a non-`PUBLIC` role). Verified against rogue direct DB `CREATE`, schema `USAGE`, `public.legacy_seq`, `public.digest`, and `ALTER DEFAULT PRIVILEGES` for both `rogue_user` and `PUBLIC` in `dbUpgrade`.
2. **REV-30-02 — Decision L.1 `INHERIT` vs `NOINHERIT` + `SET ROLE` Semantics & Native Staging Gate:** Reconciled internal guard in `PROPOSAL_L1_GOVERNANCE_SQL` (`pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')` + runtime/owner role blocklist) paired with `GRANT EXECUTE ... TO syncpricer_governance_admin`, so `NOINHERIT` operators cannot call `set_retention_purge_authorization()` until explicitly executing `SET ROLE syncpricer_governance_admin`, while both `INHERIT` and `NOINHERIT + SET ROLE` calls succeed and record authenticated `SESSION_USER`. Preserved `Decision L.1` strictly as `PENDING OWNER APPROVAL` and flagged native PostgreSQL operator-login + `NOINHERIT`/`SET ROLE` verification alongside PGlite.

## 2. Revision 6.29 Architecture Lock-In, Legacy Hardening & Governance Reconciliation

1. **REV-29-01 — Locked-In Value-Based Product `INSERT` Contract:** Explicitly locked in the value-based `INSERT` contract on `public.products`: `product:create` alone permits catalog shells whose post-default `NEW` values match `{retail_price: 0.00, cost_price: 0.00, compare_at_price: NULL, currency: 'USD', stock_quantity: 0, stock_status: 'in_stock'}`; non-default price requires `price:write` and non-default stock requires `stock:write`. Documented why explicit caller literals equal to defaults are permitted under PostgreSQL trigger timing without introducing a `SECURITY DEFINER` RPC, and added explicit default-literal verification in `PGlite`.
2. **REV-29-02 — Comprehensive Dirty-Legacy Role, Membership, Database, Sequence & Custom-Schema Hardening:** Expanded `pg_auth_members` fail-closed checks (`ROLE_CONTRACT_VIOLATION`) to catch **both** outgoing memberships (`m.member`) **and** reverse third-party memberships (`m.roleid`); added dynamic `REVOKE CREATE ON DATABASE ...` from `PUBLIC` and all five roles; swept `ALL SEQUENCES` across `public` & `security_admin` + `ALTER DEFAULT PRIVILEGES ... REVOKE ALL ON SEQUENCES FROM PUBLIC`; preserved explicit `pgcrypto` owner grants; and added fail-closed `LEGACY_SCHEMA_CONTRACT_VIOLATION` rejection for unexpected pre-existing custom schemas.
3. **REV-29-03 — Governance Identity Model Registered Pending Owner Approval (`Decision L`):** Retained self-hosted `rolsuper` `SECURITY INVOKER` `set_retention_purge_authorization()` (`Decision L.2`) as provisional baseline without locking in unapproved architecture, while registering **`syncpricer_governance_admin`** (`Decision L.1`, `SECURITY DEFINER` + `xid8`-bound `security_admin.active_retention_approvals` under `FORCE RLS`, working without `rolsuper` on RDS, Cloud SQL & self-hosted PG) as the **Preferred Proposal** in segregated `PROPOSAL_L1_GOVERNANCE_SQL`, independently verified in dedicated `dbGovProposal` `PGlite` instance.
4. **REV-29-04 — Retention Metadata Consistency & Append-Only Governance Audit Trail:** Replaced one-way metadata check with bidirectional `chk_retention_auth_metadata` requiring `authorized_by IS NULL AND authorized_at IS NULL` when `is_purge_authorized = false` and `authorized_at <= clock_timestamp()` when `true`; enforced non-empty `p_authorized_by` on **both** grant and revocation; added `trg_protect_system_audit_logs` (`BEFORE UPDATE OR DELETE OR TRUNCATE` -> `AUDIT_IMMUTABILITY_VIOLATION`); and recorded immutable `RETENTION_PURGE_AUTHORIZATION_GRANTED` / `RETENTION_PURGE_AUTHORIZATION_REVOKED` events storing authenticated `SESSION_USER` + prior authorization fields.

## 2. Revision 6.28 Security Corrections (Resolving All Rev 6.27 Review Blockers)

1. **REV-28-01 — Key Rotation Positive State Check & Activation Timestamp Enforcement:** Added table constraint `chk_sta_key_retire_deadline` (`status <> 'retiring' OR retire_after IS NOT NULL`) on `security_admin.sta_signing_keys`, and updated `consume_sta_token()` to require `activated_at IS NOT NULL AND activated_at <= clock_timestamp()` plus positive active or unexpired retiring state (`status = 'active' OR (status = 'retiring' AND retire_after IS NOT NULL AND clock_timestamp() <= retire_after)`). Verified against `retiring + retire_after IS NULL`, future `activated_at`, expired `retiring`, and `retired` keys.
2. **REV-28-02 — Full `INSERT` & `UPDATE` Column-Scope Enforcement on `public.products`:** Replaced `BEFORE UPDATE`-only trigger with `BEFORE INSERT OR UPDATE` trigger `security_admin.enforce_product_column_scopes()`. On `INSERT`, `product:create` alone only permits default price/stock columns (`retail_price = 0.00`, `cost_price = 0.00`, `compare_at_price IS NULL`, `currency = 'USD'`, `stock_quantity = 0`, `stock_status = 'in_stock'`); initializing non-default price fields requires `price:write`, and initializing non-default stock fields requires `stock:write`.
3. **REV-28-03 — Hardened Idempotent Role Upgrade & Fail-Closed Membership Barrier:** Replaced passive `CREATE ROLE IF NOT EXISTS` with unconditional `ALTER ROLE` reconciliation across all five roles (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS`, exact `NOLOGIN`/`LOGIN`, exact `CONNECTION LIMIT`), explicit stale table/function privilege revocation (re-granting only required `pgcrypto` functions to `syncpricer_schema_owner`), fail-closed `ROLE_CONTRACT_VIOLATION` check on unexpected `pg_auth_members` memberships, and post-reconciliation `pg_roles` contract validation.
4. **REV-28-04 — Explicit Retention Ownership Boundary (`is_purge_authorized`):** Restricted `syncpricer_app_user` (`retention:admin`) to column-level `INSERT (tenant_id, operational_retention_days)` and `UPDATE (operational_retention_days, updated_at)` on `public.retention_policies`; excluded `is_purge_authorized`, `authorized_by`, and `authorized_at` from app grants; enforced immutability via `protect_retention_authorization()` trigger and `chk_retention_auth_metadata`; and isolated purge authorization changes to governance/superuser-only `security_admin.set_retention_purge_authorization()`. Also explicitly distinguished the **333 baseline Stage 1–3.2 tests** from **0 executed Phase 3.3 tests** and preserved staging verification gates.

## 3. Revision 6.27 Reconciliation Log (Resolving All Rev 6.26 Blockers)

1. **REV-27-01 — Zero Direct Application Control Over `security_admin.active_tenant_transactions`:** Revoked all direct privileges from `syncpricer_app_user`. Context activation executes solely through `security_admin.activate_tenant_context(claim_id, secret, required_scope DEFAULT NULL)` deriving `tenant_id`, `worker_subject`, `operation_class`, and `granted_scopes` exclusively from verified `nonce_tombstones`, verifying optional required scope, wrong secret, claim expiry, and tenant-switching barriers.
2. **REV-27-02 — Zero Direct Runtime DML on `security_admin.nonce_tombstones`:** Revoked direct `INSERT/UPDATE/DELETE` from `syncpricer_auth_service` and all runtime roles. Creation executes exclusively via `security_admin.consume_sta_token(sta_token, request_id)` using 13-part pipe-delimited `STA|v2|...` tokens (preventing `:` scope delimiter collision), control/whitespace rejection, `issued_at` future & 305s max-age validation, sorted/deduplicated scopes, `'admin'` rejection, `key_id` rotation validation, constant-time HMAC comparison, unique `nonce`/`request_id` enforcement, and immutable append-only triggers.
3. **REV-27-03 — Redesigned Retention Purge (Zero Direct `DELETE`, Zero GUC Authorization, Zero `USING (true)`):** Revoked direct `SELECT/DELETE` on `price_history`, `scrape_jobs`, `sync_jobs`, and `retention_policies` from `syncpricer_retention_worker`; removed caller-settable `active_purge_tenant` GUC; channeled purges through `public.purge_tenant_data_atomic()` strictly validating `1 <= p_batch_limit <= 5000` (`RETENTION_INVALID_BATCH_LIMIT`), verifying a `retention_purge` claim and `public.retention_policies`, and purging via bounded `FOR UPDATE SKIP LOCKED` CTEs + `DELETE ... USING to_del` across `price_history`, `scrape_jobs`, and `sync_jobs`. Added explicit `FOR UPDATE (WITH CHECK (false))` owner policies discovered during PGlite execution so `FOR UPDATE SKIP LOCKED` succeeds under `FORCE RLS` without dropping rows, and eliminated **every** `USING (true)` / `WITH CHECK (true)` policy across the entire DDL.
4. **REV-27-04 — Real Schema Reconciliation for `public.users` & `public.tenant_memberships`:** Aligned SQL model with `NEW-SAAS/packages/database/src/schema.sql`, separating global pre-tenant auth lookup (`security_admin.authenticate_user_lookup` backed by `security_admin.active_auth_lookups`) from tenant-scoped member queries, and physically blocking `password_hash` from `syncpricer_app_user` via column-level `GRANT SELECT`.
5. **REV-27-05 — Strict Separation of Permissions & `public.products` Column/Trigger Enforcement:** Eliminated all `FOR ALL` policies; enforced per-command scope separation across all domain tables plus column-level `GRANT UPDATE` and `BEFORE UPDATE` trigger `enforce_product_update_column_scopes()` ensuring `price:write` cannot alter stock, metadata, or SKU.
6. **REV-27-06 — `syncpricer_audit_reader` `NOLOGIN` & Disabled Proposal Block:** Removed active grants/policies for `syncpricer_audit_reader` from default DDL; isolated global audit reader SQL into a clearly commented optional proposal pending Owner Decision E.
7. **REV-27-07 — Elimination of `xid8 -> xid` Narrowing Cast:** Removed unnecessary `pg_prepared_xacts` narrowing cast; enforced `max_prepared_transactions = 0` via startup/pool checks, in-function fail-closed guard, and monitoring; cleanly separated PgBouncer transaction mode (`xid8` isolation) from session mode (`DISCARD ALL`).
8. **REV-27-08 — Cross-Document HTTP Redirect, TLS, Memory & Test Inventory Reconciliation:** Reconciled the 30-row HTTP redirect matrix across all documents to match `packages/connectors/src/security/secure-transport.ts` L318–337 and RFC 9110; unified 7-counter limits + concurrent worker memory ceilings; restored canonical Decision Register `A–E` + Proposals `F–K` (all `PENDING OWNER APPROVAL`); replaced fabricated 10-file baseline test tables with the exact 28-file / 315-leaf / 18-parent-wrapper / 19-describe / 333-runner inventory on disk; removed duplicate headings and legacy Rev 6.18–6.26 DDL artifacts.

---

## 4. Preserved Prior Revision Milestones (Rev 6.20 – 6.26)
- **Byte-Exact `AADv1` Grammar & 4 Test Vectors:** Preserved UTF-8 byte lengths (104B, 110B, 75B, 117B), `:sLen:-1:stLen:` null serialization, dual canonical invariants, and NIST SP 800-38D $2^{20}$ invocation cap.
- **RFC 9525 / RFC 5280 TLS & 13-Control OCSP/AIA/CRL SSRF:** Preserved SAN-only identity verification, PFS cipher mandates, `digitalSignature` key usage, deterministic `TLS_PEM_v2` chain encoding, and fail-closed revocation decision matrix.
- **Pure AST Payload Engine:** Preserved depth <= 5, nodes <= 1,000, 64 KB output ceiling, zero `eval/Function/vm`, and 15-field DTO allowlist.

---

## 5. Document Synchronization & Accounting Verification

| Document File | Rev 6.30 Role | Key Reconciled Sections |
| :--- | :--- | :--- |
| `PHASE_3_3_SOURCE_INSPECTION_REPORT.md` | Baseline code & security reconciliation | Real 28-file baseline (distinct from Phase 3.3), Redirect matrix, `AADv1`, PGlite-verified DDL, Decisions A–E, L & Proposals F–K |
| `PHASE_3_3_ARCHITECTURE_DESIGN.md` | Complete architecture & executable DDL | Transport/TLS/Redirects/7-Counter, AST/Vault, Complete 17-table + full `aclexplode` legacy ACL audit + value-based `INSERT`/`UPDATE` product contract + append-only governance audit + segregated `Decision L.1` SQL, STA v2 vectors |
| `PHASE_3_3_IMPLEMENTATION_PLAN.md` | File & test traceability roadmap | Migration `004`, 11 planned files / 159 leaf tests, 10-step roadmap, real 28-file baseline |
| `PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | Acceptance criteria & security subtests | `AC-3.3-01..22`, reconciled `HTTP-08..11`, `DB-CONC-01..18` + `SEC-TOMB/SCOPE/RET` subtests |
| `PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | Revision 6.30 changelog | Complete `REV-30-01..02` & `REV-29-01..04` delta log & baseline/planned math |

The actual baseline repository test suite at `NEW-SAAS/tests/` was inspected directly on disk and reconciled across **five exact metric dimensions** (eliminating earlier fabricated 10-file placeholder tables):

| # | Real Test File Path (`NEW-SAAS/tests/...`) | Origin Stage | `describe` Suites | Parent `test()` Wrappers | Executable Leaf Tests (`it` / `t.test`) | Runner Units (`node --test`) | Focus Area |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | `tests/integration/api-routes.test.ts` | Stage 1–3.1 | 0 | 1 | 10 | 11 | API route CRUD & auth |
| **2** | `tests/integration/applicator-and-rollback.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Price applicator & rollback |
| **3** | `tests/integration/postgres-rls.test.ts` | Stage 1–3.1 | 1 | 0 | 8 | 8 | Baseline PostgreSQL RLS isolation |
| **4** | `tests/integration/tenant-isolation.test.ts` | Stage 1–3.1 | 0 | 1 | 5 | 6 | Multi-tenant repository isolation |
| **5** | `tests/integration/webhooks.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Webhook delivery & HMAC signing |
| **6** | `tests/integration/workers-and-idempotency.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Background workers & idempotency |
| **7** | `tests/unit/api-keys.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | API key generation & scopes |
| **8** | `tests/unit/connector-factory.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Connector factory routing |
| **9** | `tests/unit/connectors-crypto.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Connector secret encryption |
| **10** | `tests/unit/custom-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Baseline custom REST connector |
| **11** | `tests/unit/importer.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Catalog feed importer |
| **12** | `tests/unit/phase-3-1-audit.test.ts` | Stage 1–3.1 | 0 | 1 | 26 | 27 | Phase 3.1 security audit checks |
| **13** | `tests/unit/repository.test.ts` | Stage 1–3.1 | 0 | 1 | 2 | 3 | Repository CRUD basics |
| **14** | `tests/unit/sanitizer.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Input/log sanitization |
| **15** | `tests/unit/security-ssrf.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | SSRF & DNS baseline checks |
| **16** | `tests/unit/shopify-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 16 | 17 | Shopify adapter |
| **17** | `tests/unit/validators.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | Shared validators |
| **18** | `tests/unit/woocommerce-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | WooCommerce adapter |
| **—** | **Stage 1–3.1 Baseline Subtotal (18 Files)** | **Baseline** | **1** | **17** | **165** | **182** | **Verified Baseline Suite** |
| **19** | `tests/integration/mapping-api-routes.test.ts` | Phase 3.2 | 0 | 1 | 7 | 8 | Mapping API REST endpoints |
| **20** | `tests/integration/store-field-mapping-repo.test.ts` | Phase 3.2 | 1 | 0 | 7 | 7 | Store field mapping PG repo |
| **21** | `tests/unit/mapping/custom-fixtures.test.ts` | Phase 3.2 | 1 | 0 | 4 | 4 | Custom fixture mapping |
| **22** | `tests/unit/mapping/financial-key-matcher.test.ts` | Phase 3.2 | 1 | 0 | 12 | 12 | Financial confidentiality matcher |
| **23** | `tests/unit/mapping/nested-sanitizer.test.ts` | Phase 3.2 | 1 | 0 | 20 | 20 | Nested payload sanitizer |
| **24** | `tests/unit/mapping/path-extractor.test.ts` | Phase 3.2 | 1 | 0 | 8 | 8 | Safe dot/bracket path extractor |
| **25** | `tests/unit/mapping/redos-guard.test.ts` | Phase 3.2 | 1 | 0 | 9 | 9 | ReDoS regex guard |
| **26** | `tests/unit/mapping/schema-discovery-and-preview.test.ts` | Phase 3.2 | 1 | 0 | 3 | 3 | Schema discovery & preview |
| **27** | `tests/unit/mapping/storefront-dto.test.ts` | Phase 3.2 | 6 | 0 | 43 | 43 | Storefront 15-field DTO |
| **28** | `tests/unit/mapping/transformer-operators.test.ts` | Phase 3.2 | 5 | 0 | 37 | 37 | Mapping transform operators |
| **—** | **Phase 3.2 Subtotal (10 Files)** | **Phase 3.2** | **18** | **1** | **150** | **151** | **Verified Phase 3.2 Suite** |
| **TOTAL** | **28 Existing Baseline Test Files** | **Accepted** | **19** | **18** | **315** | **333** | **$315 + 18 = 333$ Runner Units** |

### Projected Phase 3.3 Suite Arithmetic (Prospective Only — 0 Implemented)

| Metric Dimension | Existing Verified Baseline | Prospective Phase 3.3 Planned | Projected Future Total | Current Execution Status |
| :--- | :---: | :---: | :---: | :--- |
| **Test Files on Disk** | **28** | **11** | **39** | 28 existing baseline files; **0** Phase 3.3 files created |
| **Executable Leaf Tests (`it` / `t.test`)** | **315** | **159** | **474** | 315 Stage 1–3.2 baseline leaf tests; **0** Phase 3.3 tests implemented or run |
| **Parent `test()` Wrappers** | **18** | **0** (all new suites use `describe/it`) | **18** | Counted as runner units by `node --test` |
| **`describe()` Suite Containers** | **19** | **11** (1+ per planned file) | **30** | Observed live in baseline `npm test`: 19 suites |
| **Runner-Reported `tests` (`node --test`)** | **333** | **159** | **492** | **Baseline-only live read-only `npm test`: tests 333, suites 19, pass 333, fail 0 (`19,123.57 ms`) — NOT Phase 3.3 acceptance evidence; 0 Phase 3.3 tests run** |

> [!NOTE]
> Inside the 159 planned Phase 3.3 leaf tests across 11 files: `HTTP-08` (`http-transport.test.ts`) executes **30 parameterized subtests** (`HTTP-08-REDIR-01..30`), and `DB-CONC-12..18` (`database-concurrency.test.ts`) parameterize **24 security assertions** (`SEC-TOMB-01..12`, `SEC-SCOPE-01..06`, `SEC-RET-01..06`) plus key-rotation and `public.users` column-privilege checks without inflating the 159 top-level leaf test count.

---

## 6. Canonical Owner Decision & Proposal Register

All six core/governance architectural decisions (**Decisions A–E, L**) and six forward-looking proposals (**Proposals F–K**) remain strictly **PENDING OWNER APPROVAL**. Neither specification authoring nor technical review grants authority to approve or unilaterally adopt any option.

| ID | Category | Title / Scope | Defined Alternatives | Default / Proposed Option | Scope Boundary & Notes | Status |
| :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **A** | Core Decision | Persistence Model | **(A.1)** Dedicated relational `store_endpoint_configurations` table with RLS<br>**(A.2)** Versioned JSONB column `stores.endpoint_config` with optimistic locking | **A.1** (Dedicated table) | Both enforce identical tenant RLS, AADv1 encryption, and audit logging | **PENDING OWNER APPROVAL** |
| **B** | Core Decision | Outbound Push Batch Size | **(B.1)** 50 items/batch<br>**(B.2)** 100 items/batch<br>**(B.3)** 250 items/batch | **B.2** (100 items/batch) | Integration push batching; strictly separate from 1,000-row DB retention purge limit and Proposal K | **PENDING OWNER APPROVAL** |
| **C** | Core Decision | Pagination Contract | **(C.1)** Explicit configurable enum (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`)<br>**(C.2)** Cursor-first hybrid<br>**(C.3)** Cursor-only strict contract | **C.1** (Explicit enum) | Custom REST pagination extraction; bounded at 10,000 pages max with cycle detection | **PENDING OWNER APPROVAL** |
| **D** | Core Decision | Request Pacing & Concurrency | **(D.1)** Sequential paced requests<br>**(D.2)** Unpaced sequential requests<br>**(D.3)** Bounded parallel pool (e.g., max 5 concurrent requests) | **D.1** (Sequential paced) | Governs worst-case worker HTTP payload buffer footprint (14 MB under D.1 vs 70 MB under D.3) | **PENDING OWNER APPROVAL** |
| **E** | Core Decision | Store Deletion, Audit Retention & Global Audit Reader | **(E.1)** Cascade delete with nullable audit FK<br>**(E.2)** Soft delete (`deleted_at`)<br>**(E.3)** Restricted delete while active config exists<br>Plus audit retention baseline & `syncpricer_audit_reader` activation | **E.1 / E.2** & default disabled reader | `syncpricer_audit_reader` remains `NOLOGIN` with ZERO grants/policies until approved | **PENDING OWNER APPROVAL** |
| **F** | Proposal | Async Webhook Outbox Delivery | **(F.1)** In-process HTTP dispatch<br>**(F.2)** Transactional outbox table + worker<br>**(F.3)** Managed external broker | **F.2** (Transactional outbox) | Post-Phase 3.3 webhook reliability enhancement | **PENDING OWNER APPROVAL** |
| **G** | Proposal | Multi-Instance Rate Limiting & Rollback Policy | **(G.1)** Per-instance token bucket<br>**(G.2)** Redis distributed bucket<br>**(G.3)** PG advisory lock limiter | **G.2** (Redis distributed) | Phase 3.3 uses per-worker pacing/limits only | **PENDING OWNER APPROVAL** |
| **H** | Proposal | Upstream Circuit Breaker Policy | **(H.1)** 5 failures/30s -> 60s open<br>**(H.2)** 10 failures/60s -> 120s open<br>**(H.3)** Adaptive error-rate breaker | **H.1** (5 failures / 30s / 60s) | Deferred upstream isolation; Phase 3.3 uses timeouts + bounded retries | **PENDING OWNER APPROVAL** |
| **I** | Proposal | Retention Governance & Dynamic Mapping Rules | Retention floor baseline (provisional 90d default / >=14d floor / 14d reduction notice) & AST vs JSONPath mapping extensions | 90d default / 14d floor; Pure AST | No unsupported statutory claims; retention purge workers remain disabled until approved | **PENDING OWNER APPROVAL** |
| **J** | Proposal | Automated KMS/mTLS Key Rotation & Break-Glass | **(J.1)** Manual rotation via API<br>**(J.2)** ACME renewal<br>**(J.3)** Vault dynamic leasing & emergency break-glass | **J.3** (Vault dynamic leasing) | Phase 3.3 specifies static/rotated key table (`sta_signing_keys`) lookup only | **PENDING OWNER APPROVAL** |
| **K** | Proposal | Large Payload Chunking Ceilings | **(K.1)** 1,000 items (16 MB buffer)<br>**(K.2)** 5,000 items (64 MB buffer)<br>**(K.3)** 500 items (8 MB buffer) | **K.1** (1,000 items / 16 MB) | Bulk import chunking; strictly distinct from Decision B (50/100/250) and DB purge (1,000/5,000) | **PENDING OWNER APPROVAL** |
| **L** | Governance Decision | Retention Purge Authorization Identity Model | **(L.1) Preferred Proposal:** Managed-cloud-compatible `syncpricer_governance_admin` (`NOLOGIN` role granted to dedicated non-service operator) + `SECURITY DEFINER` RPC + `xid8`-bound `active_retention_approvals` (no `rolsuper` required; works on RDS/Cloud SQL/self-hosted)<br>**(L.2) Provisional Default:** Self-hosted `rolsuper` DBA invoking `SECURITY INVOKER` `set_retention_purge_authorization()` | **L.1** (**Preferred Proposal — Pending Owner Approval**; L.2 retained in default DDL) | Segregated in `PROPOSAL_L1_GOVERNANCE_SQL`; NOT locked in as approved architecture until Owner accepts added complexity & independent RLS review | **PENDING OWNER APPROVAL** |

