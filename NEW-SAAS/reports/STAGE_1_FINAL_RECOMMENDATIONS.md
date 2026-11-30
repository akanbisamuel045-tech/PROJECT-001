# STAGE 1: FINAL ARCHITECTURAL RECOMMENDATIONS & IMPLEMENTATION ROADMAP

**Document Code**: REC-SP-005  
**Product**: SyncPricer Platform (Commercial Bulk Catalog & Pricing SaaS)  
**Reference Source**: `SOURCE-REFERENCE/DEVICE-PRO/` (Physical: `C:\Users\BigSam\Documents\DEVICE-PRO`)  
**Target SaaS Directory**: `NEW-SAAS/` (Stage 2 Target: `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`)  
**Date**: November 14, 2026  
**Status**: Stage 1 Final Deliverable — Mandatory Stop Gate Declaration  

---

## 1. Verified Facts vs. Recommendations vs. Assumptions

To maintain absolute transparency and engineering rigor, all findings in this document are strictly classified into three tiers:

### 1.1 Verified Facts (From Code Audit)
- `lib/product-catalog-importer.js` and `lib/price-import-engine.js` in `SOURCE-REFERENCE/DEVICE-PRO/` contain production-proven algorithms for Excel/CSV parsing, fuzzy header alias matching, SKU normalization, duplicate detection, price variance calculations, and staged approval workflows.
- DEVICE PRO has transactional atomicity per row using MongoDB replica set transactions (`session.startTransaction()`), but **lacks an application-level batch rollback mechanism** once an import is applied.
- DEVICE PRO uses hardcoded Nigerian Naira (`NGN`), single-tenant session authentication, and solar equipment domain entities (`bom-engine.js`, `calculator-engine.js`, `CATEGORY_MAP`).
- DEVICE PRO uses Paystack strictly for one-off ecommerce retail order checkout, not for recurring B2B SaaS subscriptions.
- The reference codebase (`SOURCE-REFERENCE/DEVICE-PRO/`) remained 100% untouched during Stage 1. Git comparison (`git diff`) confirms zero modifications.

### 1.2 Architectural Recommendations
- **Recommended Extraction Strategy**: Implement **Option 3 (Clean Reimplementation of Proven Business Rules in a Dedicated Multi-Tenant TypeScript Codebase inside `NEW-SAAS/`)**. Direct copy-pasting of legacy code carries severe technical debt, tightly couples the system to MongoDB, and introduces solar-specific edge cases.
- **Database Engine**: Adopt **PostgreSQL 16 with native Row-Level Security (RLS)** rather than MongoDB. RLS guarantees complete multi-tenant isolation at the engine level.
- **Rollback Engine**: Introduce an automated pre-import JSON snapshot mechanism (`import_snapshots`) to give merchants a 1-click batch rollback capability.
- **Asynchronous Workers**: Offload spreadsheet parsing and store synchronization to BullMQ background workers backed by Redis, eliminating HTTP request timeout risks.

### 1.3 Assumptions (Pending Owner Confirmation)
- The initial target market is Nigeria and West Africa with Paystack recurring billing in NGN, with USD expansion planned for international merchants.
- Proposed subscription price points (Starter: ₦25,000/mo, Professional: ₦65,000/mo, Enterprise: ₦180,000/mo) are commercial placeholders subject to owner adjustment.
- The commercial product brand name will be **SyncPricer** (unless the owner prefers an alternative brand).

---

## 2. Extraction Strategy Evaluation & Selection

We rigorously evaluated three potential strategies for extracting the bulk catalog functionality:

```mermaid
graph TD
    subgraph Strategy_Options [Extraction Strategy Evaluation]
        O1[Option 1: Direct Module Copy-Paste]
        O2[Option 2: Partial Reimplementation]
        O3[Option 3: Standalone Clean Reimplementation - RECOMMENDED]
    end

    O1 -.->|High Risk| R1[Tightly coupled to Mongoose, Single-Tenant Models, & Solar Logic]
    O2 -.->|Moderate Risk| R2[Inconsistent code standards, mixed paradigms]
    O3 ==>|Maximum Quality| R3[Decoupled, Type-Safe, Multi-Tenant, Cloud-Native, Zero Debt]
```

| Evaluation Dimension | Option 1: Direct Module Extraction | Option 2: Partial Reimplementation | Option 3: Clean Reimplementation of Business Rules (RECOMMENDED) |
| :--- | :--- | :--- | :--- |
| **Separation Safety** | ⚠️ Moderate: Legacy assumptions leak into SaaS | ⚠️ Moderate: Risk of partial code debt | ✅ **Absolute**: Zero dependencies on DEVICE PRO codebase |
| **Multi-Tenant Fit** | ❌ Poor: Requires heavy patching of Mongoose models | ⚠️ Moderate: Incomplete isolation abstractions | ✅ **Native**: Architected from Day 1 with PostgreSQL RLS |
| **Maintainability** | ❌ Low: Carries over 2,300 lines of legacy single-tenant JS | ⚠️ Moderate: Mixed coding paradigms | ✅ **High**: 100% modern TypeScript with strict interfaces |
| **Performance** | ⚠️ Bounded: Synchronous 1,000-row limit in HTTP loop | ⚠️ Moderate | ✅ **Enterprise**: Streaming parser + BullMQ worker queue |
| **Commercial Readiness**| ❌ Low: Solar-specific fields and hardcoded NGN currency | ⚠️ Moderate | ✅ **High**: Multi-currency, generic ecommerce taxonomy |

### Recommendation Rationale:
**Option 3 is overwhelmingly superior.** The real intellectual property inside DEVICE PRO consists of its **algorithms, validation rules, alias dictionaries, diffing mathematics, and staged lifecycle state machine**. Reimplementing these business rules cleanly in TypeScript inside `NEW-SAAS/` takes advantage of the proven domain logic while delivering an enterprise-grade SaaS architecture free of technical debt.

---

## 3. Four-Tier Component Extraction Classification

Every audited component from the reference codebase has been classified according to the 4-tier taxonomy:

### 1. Reusable with Minimal Changes
- Header normalizer utility (`normalizeHeader`)
- Fuzzy alias resolution dictionary (`COLUMN_ALIASES`, `matchFieldKey`)
- SKU normalization algorithm (`normalizeSku`)
- Formula injection sanitizer (`sanitizeCellText`)
- In-file duplicate detection algorithm (`seenSkusInFile`)
- Price diffing and variance mathematics (`price_diff_ngn`, `price_diff_percent`)
- Variance threshold rules (30% and 100% alert boundaries)
- Date ambiguity parser (`parseDate`)

### 2. Reusable After Refactoring
- Spreadsheet parser routines (`parseProductCatalogFile`, `parseExcel`, `parseCsv`) — refactor to streaming chunks.
- Official template generator (`generateProductImportTemplate`) — refactor to tenant-configurable attributes.
- Tripartite execution routing (`all`, `create_only`, `update_only`) — decouple from Mongoose.
- Staged approval state machine (`analysed` -> `approved` -> `applied`) — abstract for multi-channel dispatch.
- Concurrency locking and stale-lock recovery — refactor from Mongo doc lock to Redis distributed lock.
- Row-level transactional write loop — adapt from Mongoose session to PostgreSQL ACID transaction.

### 3. Must Be Independently Reimplemented
- Multi-tenant PostgreSQL database layer with native Row-Level Security (RLS).
- Multi-tenant JWT & Bearer API key (`sk_live_...`) authentication and workspace RBAC.
- 1-Click batch snapshot and rollback engine (`import_snapshots`).
- Asynchronous BullMQ background worker pipeline for large spreadsheets and store sync.
- Multichannel ecommerce connectors (WooCommerce REST Batch API & Shopify GraphQL Admin API).
- Paystack recurring B2B subscription billing, webhook event handlers, dunning, and quota meters.
- Cloud object storage integration (Cloudflare R2 / AWS S3) for spreadsheet archives.

### 4. DEVICE PRO Specific and Excluded
- Solar package bill of materials engine (`lib/bom-engine.js`).
- Solar system load and sizing calculator (`lib/calculator-engine.js`).
- Hardcoded solar equipment category map (`CATEGORY_MAP`).
- Solar distributor RFQ and procurement outreach (`stage30_1_procurement_outreach.test.js`).
- Supplier cost baseline reconciliation (`stage27`, `stage30`).
- DEVICE PRO brand identity, themes, and default hardware image paths.
- Single-store monolithic roles (`engineer`, `sales`, `staff`).

---

## 4. Proposed Independent Project Location & Structure (`NEW-SAAS/`)

All future implementation will be strictly confined to the independent `NEW-SAAS/` project directory:
- **Designated Location**: `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`

```
NEW-SAAS/
├── apps/
│   ├── web/                    # Next.js 15 Merchant Dashboard & Marketing Portal
│   └── api/                    # Node.js 22 LTS Fastify / Express TypeScript REST API
├── packages/
│   ├── database/               # PostgreSQL schema, migrations, and RLS policies
│   ├── engine/                 # Core spreadsheet parsing, validation, and diffing algorithms
│   ├── connectors/             # Shopify, WooCommerce, and Custom Store adapters
│   └── billing/                # Paystack subscription billing and webhook processors
├── workers/
│   ├── import-worker/          # Background worker for large spreadsheet processing
│   └── sync-worker/            # Background worker for outbound store dispatch
└── docker-compose.yml          # Local containerized infrastructure (PostgreSQL, Redis, MinIO)
```

---

## 5. Development Complexity, Phases & Timeline

| Phase | Description | Estimated Effort | Key Deliverables |
| :--- | :--- | :---: | :--- |
| **Stage 1 (Completed)** | Architecture, Extraction Audit & Specifications | Done | 7 Complete Planning Documents |
| **Stage 2** | Project Scaffolding in `NEW-SAAS/`, Database & Core Engine | 2 Weeks | Monorepo setup, PostgreSQL DDL, BullMQ, Ingestion Engine |
| **Stage 3** | Staged Approval Workflow, Previews & Rollback | 2 Weeks | Diffing logic, variance alerts, snapshot rollback engine |
| **Stage 4** | WooCommerce & Shopify Connectors | 2 Weeks | WooCommerce REST adapter, Shopify GraphQL adapter |
| **Stage 5** | Merchant Dashboard & Public REST API | 2 Weeks | Next.js 15 UI, preview tables, API key authentication |
| **Stage 6** | Paystack Recurring Billing & SuperAdmin | 1.5 Weeks | Paystack plans, webhooks, dunning, platform admin console |
| **Stage 7** | End-to-End Testing & Production Deployment | 1.5 Weeks | Security audit, load testing (50k rows), CI/CD deploy |

---

## 6. Key Decisions Requiring Product Owner Approval

Before commencing Stage 2, the Product Owner must review and approve the following decisions:

1. **Commercial Brand Name Confirmation**: Confirm approval of **SyncPricer** as the brand name, or provide an alternate commercial name.
2. **Extraction Strategy Selection**: Confirm selection of **Option 3 (Clean Reimplementation in Multi-Tenant TypeScript inside `NEW-SAAS/`)**.
3. **Database Selection**: Confirm adoption of **PostgreSQL 16 with Row-Level Security (RLS)** as the primary SaaS database.
4. **Subscription Pricing Tiers**: Approve or revise the proposed placeholder subscription tiers:
   - Starter: ₦25,000 / month ($25 / month)
   - Professional: ₦65,000 / month ($65 / month)
   - Enterprise: ₦180,000 / month ($180 / month)
5. **Stage 2 Implementation Authorization**: Formally authorize the initialization of `NEW-SAAS/` and commencement of Stage 2.

---

## 7. Stage 1 Verification & Mandatory Stop Gate

### Verification Checklist:
- [x] **Reference Directory Unchanged**: `SOURCE-REFERENCE/DEVICE-PRO/` (`C:\Users\BigSam\Documents\DEVICE-PRO`) working tree comparison (`git diff`) produces zero changes.
- [x] **No Modifications to Config/DB**: Zero `.env`, schema, or runtime changes to DEVICE PRO.
- [x] **Zero Code in `NEW-SAAS/`**: Implementation directory has not been initialized or populated.
- [x] **All 7 Architecture Documents Delivered**: Complete, detailed, and validated in `docs/` and `reports/`.

---

> [!CAUTION]
> ### 🛑 MANDATORY STOP GATE
> **Stage 1 (Discovery & Architecture Design) is now 100% COMPLETE.**  
> In strict accordance with the Stage 1 restrictions, **no SaaS implementation code has been written, no files have been placed in `NEW-SAAS/`, and `SOURCE-REFERENCE/DEVICE-PRO/` remains completely untouched.**  
> 
> **The system is now halted. Awaiting explicit Owner approval before beginning Stage 2.**
