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
