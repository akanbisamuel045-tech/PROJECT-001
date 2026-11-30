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
