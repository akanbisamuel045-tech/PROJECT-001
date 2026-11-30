# SYNCPRICER: PHASE 3.2 PRE-IMPLEMENTATION INSPECTION REPORT

**Checkpoint:** Checkpoint 1 — Preflight Source Inspection  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Branch / Commit:** `master` @ `b0ec9d6fed9b54622f73f50ec9b531257a96545d`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`main` @ `afabd77` — clean, untouched)  
**Date:** November 18, 2026  

---

## 1. Environment & Dependency Verification
- **Node.js Runtime:** `v26.13.0` (`npm 11.20.0`, Windows x64).
- **TypeScript Compiler:** `typescript ^5.6.0` (`tsconfig.json`: `target: ES2022`, `module: NodeNext`, `strict: true`, `allowImportingTsExtensions: true`, `noEmit: true`).
- **Node Native TS Execution:** `npm test` executes `node --test --experimental-test-coverage tests/**/*.test.js tests/**/*.test.ts`. All new `.ts` modules must use erasable TypeScript syntax (explicit class field declarations rather than constructor parameter properties; `.ts` extensions on relative imports).
- **Native Google RE2 (`re2`):** Installed `re2@1.27.1` (satisfies `^1.21.4`; declares `engines.node: "^22.22.2 || ^24.15.0 || >=26.0.0"`; bundles `re2.d.ts`). Verified prebuilt native binary `build/Release/re2.node` loads directly on Node `v26.13.0` (`RE2 loaded: true match: ABC-990`) without fallback to V8 `RegExp`.
- **PostgreSQL 16 Test Engine:** `@electric-sql/pglite ^0.5.16` already present in `devDependencies`, enabling real PostgreSQL 16 execution of `schema.sql`, migrations, composite foreign keys, RLS policies, partial unique indexes, `FOR UPDATE` row locks, and `23505` concurrency tests in isolation.

## 2. Starting Repository State
- **Tracked Source Modifications:** Zero (`git diff --stat` empty prior to Phase 3.2).
- **Untracked Files:** Seven Phase 3.1/3.2 Markdown planning and audit documents under `docs/`.
- **Existing Baseline Tests (`npm test`):** **179 / 179 passing**, 0 failed, **87.81% line coverage**.
- **Existing Baseline TypeScript Diagnostics (`npx tsc --noEmit`):** **28 diagnostics across 10 non-Phase 3.1 files** (unchanged from tracked baseline `AC-3.2-01B`):
  1. `apps/api/src/index.ts` (1)
  2. `apps/api/src/routes/products.ts` (2)
  3. `packages/database/src/repository.ts` (1)
  4. `packages/engine/src/applicator.ts` (1)
  5. `packages/engine/src/importer.ts` (2)
  6. `tests/integration/api-routes.test.ts` (2)
  7. `tests/integration/applicator-and-rollback.test.ts` (1)
  8. `tests/integration/webhooks.test.ts` (16)
  9. `tests/integration/workers-and-idempotency.test.ts` (1)
  10. `tests/unit/importer.test.ts` (1)

## 3. Existing Codebase Alignment
- **`packages/connectors/src/custom-api-connector.ts`:** Confirmed hardcoded JSON field lookups (`item.price || item.retailPrice`, `item.stockQuantity || item.quantity`), `batchPushProducts` passing raw `ProductPushItem[]` (including `costPrice`), and Phase 3.1 `SecureHttpClient` wiring.
- **`packages/database/src/schema.sql`:** Confirmed `stores` table currently has `UNIQUE (tenant_id, url)` and does not yet have `uq_stores_tenant_id UNIQUE (tenant_id, id)` or `store_field_mappings`. Ready for idempotent `003_store_field_mappings.sql` migration and `schema.sql` update.
- **`packages/engine/src/`:** Confirmed `normalizeSku`, `normalizeHeader`, `COLUMN_ALIASES`, and `sanitizeCellText` ready for reuse.
- **`apps/api/src/server.ts` & `router.ts`:** Confirmed modular `register*Routes(router, repository)` pattern for wiring Phase 3.2 mapping/preview/discovery routes cleanly.
- **Discrepancies Requiring Stop:** None. Repository matches accepted Phase 3.2 specifications. Proceeding to Checkpoint 2.
