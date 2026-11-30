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
