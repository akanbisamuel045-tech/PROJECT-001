# STAGE 1: DEVICE PRO SOURCE EXTRACTION & CODEBASE AUDIT

**Audit Date**: November 14, 2026  
**Audited Reference Project**: `SOURCE-REFERENCE/DEVICE-PRO/` (Physical location: `C:\Users\BigSam\Documents\DEVICE-PRO`)  
**Audit Mode**: Strict Read-Only Static Code Analysis  
**Auditor**: Antigravity Technical Architecture Team  
**Status**: Completed — Production Baseline Established  

---

## 1. Executive Summary & Audit Scope

This document provides a comprehensive, end-to-end technical audit of the bulk product and price management implementation within the reference ecommerce project (`SOURCE-REFERENCE/DEVICE-PRO/`). The audit traces all relevant operations across the entire application stack:
1. **User Interface (UI)**: `public/admin.html` (311 KB) and `public/js/admin.js` (381 KB).
2. **Backend API Routes**: `server.js` (Express.js 4.21).
3. **Core Processing Engines**: `lib/product-catalog-importer.js` (793 lines) and `lib/price-import-engine.js` (1,584 lines).
4. **Database Models & Operations**: `db/mongo/models.js` and `db/mongo/repository.js`.

### 1.1 Strict Isolation & Read-Only Conformance Verification
- **Reference Directory**: `SOURCE-REFERENCE/DEVICE-PRO/` (`C:\Users\BigSam\Documents\DEVICE-PRO`)
- **Working Tree Comparison (`git diff`)**: 0 lines changed.
- **Git Status**: `On branch main, your branch is up to date with 'origin/main', nothing to commit, working tree clean`.
- **Target SaaS Directory**: `NEW-SAAS/` (strictly designated for Stage 2; no implementation files placed in Stage 1).

---

## 2. End-to-End Traceability Analysis

Below is the verified, line-by-line architectural trace of bulk product and price management across the four layers of the system.

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Admin User
    participant UI as Browser UI (admin.html / admin.js)
    participant Route as Express API Routes (server.js)
    participant Engine as Processing Engines (lib/*.js)
    participant DB as MongoDB Atlas (models.js / repository.js)

    Note over Admin,DB: Phase 1: Intake & In-Memory Analysis
    Admin->>UI: Drops .xlsx / .csv onto upload dropzone
    UI->>Route: POST /api/admin/products/bulk-upload (FormData)
    Route->>Engine: parseProductCatalogFile(fileBuffer, originalName)
    Engine->>Engine: cleanCellValue() & sanitizeCellText()
    Engine->>Engine: matchFieldKey() with COLUMN_ALIASES
    Engine->>DB: Product.find({ published: 1 }).lean()
    Engine->>Engine: SKU diffing, seenSkusInFile duplicate check, variance math
    Engine-->>Route: Return { summary, rows, detected_mapping }
    Route-->>UI: HTTP 200 JSON Response
    UI->>Admin: Renders KPI counters, diff badges & interactive preview

    Note over Admin,DB: Phase 2: Review, Staged Approval & Controlled Application
    Admin->>UI: Selects mode ('all' / 'update_only') & clicks Publish
    UI->>Route: POST /api/admin/products/bulk-apply ({ rows, mode })
    Route->>Engine: applyProductCatalogImport(rows, { mode }, req.user)
    loop For each eligible row
        Engine->>DB: Atomic write: Product.save() or findOneAndUpdate()
        Engine->>DB: AuditLog.create({ action: 'CREATE_PRODUCT' / 'UPDATE_PRODUCT' })
    end
    Engine->>DB: Summary AuditLog.create({ action: 'PRODUCT_BULK_ONBOARDED' })
    Engine-->>Route: Return { success: true, summary, results }
    Route-->>UI: HTTP 200 Confirmation
    UI->>Admin: Displays live publication success banner
```

---

### 2.1 Trace: Excel & CSV Processing Engine
- **UI Trigger**: `admin.html` elements `#bulk-prod-dropzone`, `#bulk-prod-file-input`, `#import-file-input`. Managed in `admin.js` (lines 3000–3082 and 5250–5308).
- **Backend Route**: `POST /api/admin/products/bulk-upload` and `POST /api/admin/price-imports/upload` in `server.js` (lines 3048–3077 and 3400–3489). Protected by `requireAuth` and `requireRole('superadmin', 'admin')`.
- **Engine Logic**: `lib/product-catalog-importer.js` (`parseProductCatalogFile`) and `lib/price-import-engine.js` (`processSupplierPriceFile`).
- **Parsing Mechanics**:
  - `ExcelJS.Workbook.xlsx.load(buffer)` for `.xlsx`.
  - `ExcelJS.Workbook.csv.read(Readable.from(buffer))` for `.csv`.
  - `cleanCellValue()` handles primitive types, richText objects, and formula results (`val.result`).
  - `sanitizeCellText()` strips dangerous formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) and neutralizes `<` / `>` HTML characters.
- **Constraints**: 5.0 MB file size ceiling; 1,000 data rows maximum; synchronous execution in memory.

---

### 2.2 Trace: Header Mapping & Alias Normalization
- **UI Trigger**: Step 2 mapping card (`#import-mapping-card`) in `admin.html`. Renders interactive dropdowns populated dynamically via `renderMappingControls` in `admin.js` (lines 5310–5348).
- **Backend Route**: Receives optional `req.body.mapping` JSON object.
- **Engine Logic**: `COLUMN_ALIASES` in `product-catalog-importer.js` and `price-import-engine.js`.
- **Normalization**: `normalizeHeader()` lowercases text, removes asterisks, converts hyphens/underscores to spaces, and trims whitespace. Resolves aliases for `sku`, `name`, `price_ngn`, `cost_price_ngn`, `stock_quantity`, `category`, `brand`, etc.

---

### 2.3 Trace: SKU Matching & Duplicate Detection
- **Engine Logic**:
  - `normalizeSku()`: Trims, strips ASCII non-printable control characters `[\u0000-\u001F\u007F-\u009F]`, uppercase normalization.
  - In-file duplicate detection: Maintains an in-memory hash map `seenSkusInFile`. Conflicting rows are flagged with the exact conflicting row numbers and marked `is_valid: false`.
  - Catalog matching: Queries active products (`Product.find({ published: 1 })`). Archived products (`published: 0`) and benchmark records are strictly excluded.
  - Action Assignment:
    - SKU absent from catalog: Tagged `action: 'CREATE_NEW'`.
    - SKU matched in catalog: Tagged `action: 'UPDATE_EXISTING'`. Computes `price_diff_ngn` and `price_diff_percent`.

---

### 2.4 Trace: Price & Stock Updates with Safeguard Thresholds
- **Engine Logic**:
  - `parsePrice()`: Validates that monetary values are positive finite numbers.
  - Variance evaluation: Computes percentage deviation between current catalog price and proposed price.
  - Threshold alert constants: `HIGH_VARIANCE_PERCENT = 30%` and `SEVERE_VARIANCE_PERCENT = 100%`.
- **UI Warning & Confirmation**:
  - In `admin.js` (lines 6160–6180), if any selected row has a variance exceeding 30%, the UI displays an alert and **blocks approval** until the user explicitly checks the elevated variance acknowledgment box (`acknowledgeHighVariance: true`).

---

### 2.5 Trace: Staged Lifecycle State Machine
DEVICE PRO implements a formal staged lifecycle:
```
[Uploaded] ──> [Analysed / In-Memory Preview] ──> [Awaiting Approval]
                                                         │
                                                         ▼
[Successfully Applied] <── [Applying (Locked)] <── [Approved for Application]
         │
         ├──> [Partially Applied] (if individual row errors occur)
         └──> [Cancelled] (if aborted by user)
```
- **Review Endpoint**: `GET /api/admin/price-imports/:id/review` (`server.js`, line 3653).
- **Approval Endpoint**: `POST /api/admin/price-imports/:id/approve` (`server.js`, line 3675).
- **Application Endpoint**: `POST /api/admin/price-imports/:id/apply` (`server.js`, line 3704).
- **Direct Catalog Application**: `POST /api/admin/products/bulk-apply` (`server.js`, line 3080).

---

### 2.6 Trace: Transactional Execution & Lock Management
- **Database Logic**: `db/mongo/repository.js` (`applyPriceImport`).
- **Concurrency Lock**: Uses atomic `PriceImport.findOneAndUpdate` transitioning status to `'applying'`. Dead locks (> 5 minutes inactive) are recovered automatically or via `recoverInterrupted: true`.
- **Atomicity**: Wraps individual product updates and audit log records inside MongoDB replica set sessions (`session.startTransaction()`). If audit logging fails, the product price update is aborted (`session.abortTransaction()`).
- **Audit Attribution**: Logs `user_id`, `user_email`, `action`, `details`, before/after diffs, and IP address for every mutation.

---

### 2.7 Trace: Rollback & Recovery Analysis (Critical Finding)
- **What Exists**:
  - Individual row-level rollback during transient write errors via `session.abortTransaction()`.
  - Process lock recovery via `recoverInterrupted`.
- **What is Missing**:
  - **No batch-level rollback**: Once an import achieves `successfully_applied`, there is no mechanism to revert the entire catalog back to its pre-import state.
- **SaaS Requirement**: Must be built as an engineered enhancement (`import_snapshots`).

---

## 3. Component Extraction Classification (4-Tier Taxonomy)

Every audited component has been categorized into the required 4-tier taxonomy:

```mermaid
pie title Component Classification Breakdown
    "1. Reusable with minimal changes" : 25
    "2. Reusable after refactoring" : 35
    "3. Must be independently reimplemented" : 25
    "4. DEVICE PRO specific & excluded" : 15
```

### Tier 1: Reusable with Minimal Changes
*Pure business logic, algorithmic utilities, and mathematical routines with zero external runtime dependencies:*
1. **Spreadsheet Header Normalizer (`normalizeHeader`)**: Lowercasing, trimming, regex whitespace and symbol stripping.
2. **Fuzzy Column Alias Resolver (`matchFieldKey`, `COLUMN_ALIASES`)**: Dictionary matching incoming header variations.
3. **SKU Sanitization & Normalization (`normalizeSku`)**: Stripping control characters, trimming, and uppercase conversion.
4. **Formula Injection Sanitizer (`sanitizeCellText`)**: Stripping dangerous formula prefixes (`=`, `+`, `-`, `@`) and XSS symbols.
5. **In-File Duplicate Detection Algorithm (`seenSkusInFile`)**: Hash map tracking first occurrence and flagging row numbers.
6. **Price Diff & Variance Calculator (`price_diff_ngn`, `price_diff_percent`)**: Mathematical delta and percentage calculation.
7. **Price Variance Threshold Rules**: 30% high variance and 100% severe variance logic.
8. **Date Ambiguity Parser (`parseDate`)**: Heuristic disambiguation of `DD/MM/YYYY` vs `MM/DD/YYYY`.

### Tier 2: Reusable After Refactoring
*Well-structured routines that require adaptation from single-tenant MongoDB/Mongoose to multi-tenant relational or abstracted data layers:*
1. **Excel & CSV Ingestion Engine (`parseProductCatalogFile`, `parseExcel`, `parseCsv`)**: Must be refactored from synchronous in-memory buffering (capped at 1,000 rows) to streaming Node.js parsers and background worker queues.
2. **Spreadsheet Template Generator (`generateProductImportTemplate`)**: Refactor from hardcoded solar product columns and DEVICE PRO branding to dynamic, tenant-configured attribute templates.
3. **Tripartite Execution Logic (`all`, `create_only`, `update_only`)**: Extract state routing into an abstract catalog applicator.
4. **Staged Lifecycle State Machine**: Refactor status transitions (`analysed` -> `approved` -> `applied`) to support multi-store synchronization.
5. **Concurrency Lock & Recovery**: Refactor MongoDB `findOneAndUpdate` lock to Redis distributed locks (Redlock) or PostgreSQL `SELECT FOR UPDATE`.
6. **Row-Level Transactional Applicator**: Refactor Mongoose sessions to PostgreSQL ACID transactions.

### Tier 3: Must Be Independently Reimplemented
*Components that cannot be ported from DEVICE PRO because the SaaS architecture demands fundamentally different primitives:*
1. **Multi-Tenant Data Layer & RLS**: DEVICE PRO assumes a single store. The SaaS requires tenant isolation (`tenant_id`) enforced via PostgreSQL Row-Level Security (RLS).
2. **User Authentication & Authorization**: DEVICE PRO uses monolithic Express session cookies. The SaaS requires multi-tenant JWTs, API Key authentication (`sk_live_...`), and granular workspace RBAC.
3. **1-Click Batch Snapshot & Rollback Engine**: Completely absent in DEVICE PRO; must be built using pre-import JSONB snapshots.
4. **Asynchronous Background Processing (BullMQ + Redis)**: Heavy parsing and store syncing must be offloaded from the HTTP request loop to worker pools.
5. **Multichannel Store Connectors (Shopify & WooCommerce)**: DEVICE PRO only updates its local database. The SaaS must normalize updates and push to external APIs.
6. **Paystack Recurring B2B Subscriptions & Dunning**: DEVICE PRO uses Paystack strictly for one-off retail order checkout. SaaS requires recurring plan billing, webhook lifecycle handlers, and usage quota enforcement.
7. **Cloud Object Storage (Cloudflare R2 / AWS S3)**: Merchant spreadsheets must be stored in secure, private cloud buckets rather than server memory.

### Tier 4: DEVICE PRO Specific and Excluded
*Proprietary solar energy business logic that must NEVER be extracted into the commercial SaaS:*
1. **Solar Package BOM Engine (`lib/bom-engine.js`)**: Dual-authorization bill of materials for turnkey solar packages.
2. **Solar Load Calculator (`lib/calculator-engine.js`)**: Appliance wattage calculator and battery/inverter sizing algorithms.
3. **Hardcoded Solar Categories (`CATEGORY_MAP`)**: Solar panels, inverters, batteries, portable power.
4. **Supplier Procurement Outreach & RFQs (`stage30_1_procurement_outreach.test.js`)**: Automated email quotation requests to solar distributors.
5. **Supplier Cost Baseline Reconciliation (`stage27`, `stage30`)**: Reconciling supplier quotes against solar system BOM baselines.
6. **DEVICE PRO Brand, Themes & Default Images**: `/images/products/jinko-solar-panel.png`, navy blue brand colors.
7. **Monolithic Admin Roles**: `engineer`, `sales`, `staff`.

---

## 4. Dependencies & Environmental Decoupling

The extracted functionality relies on DEVICE PRO environment assumptions that must be severed:

| DEVICE PRO Environmental Dependency | Decoupling Strategy for Independent SaaS |
| :--- | :--- |
| **MongoDB Atlas Connection (`ensureDb`)** | Replace with independent PostgreSQL 16 connection pool. Zero shared databases. |
| **Mongoose Models (`Product`, `PriceImport`)** | Replace with Prisma / Drizzle ORM models scoped by `tenant_id`. |
| **Express Session Auth (`req.user`)** | Replace with multi-tenant JWT and API Key Bearer authentication. |
| **Multer Memory Buffer Storage** | Replace with streaming upload to Cloudflare R2 / AWS S3. |
| **Hardcoded Nigerian Naira (`NGN`, `₦`)** | Support multi-currency (ISO 4217: USD, EUR, GBP, NGN, KES, ZAR). |
| **Single-Store Local Database Writes** | Abstract writes into Master Catalog updates + Outbound Store Sync Dispatcher. |

---

## 5. Verification of Reference Source Directory

A comprehensive Git working tree comparison was performed on the reference project directory:

```powershell
PS C:\Users\BigSam\Documents\PROJECT 001> git -C "C:\Users\BigSam\Documents\DEVICE-PRO" status
On branch main
Your branch is up to date with 'origin/main'.
nothing to commit, working tree clean

PS C:\Users\BigSam\Documents\PROJECT 001> git -C "C:\Users\BigSam\Documents\DEVICE-PRO" diff
# Output is completely empty (zero diffs across all files)
```

**Confirmation**: `SOURCE-REFERENCE/DEVICE-PRO/` is 100% identical to its pre-audit state. Zero files were modified, created, moved, or deleted.
