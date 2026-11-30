# INDEPENDENT COMMERCIAL SAAS PRODUCT ARCHITECTURE: SYNCPRICER

**Document Code**: ARCH-SP-001  
**Version**: 1.0.0-PROPOSAL  
**Date**: November 14, 2026  
**Commercial Brand**: **SyncPricer** (Tagline: *Enterprise Bulk Product & Price Automation for Modern Ecommerce*)  
**Status**: Final Stage 1 Architectural Proposal — Awaiting Owner Approval  

---

## 1. Commercial Product Identity & Vision

**SyncPricer** is an independent, cloud-native B2B SaaS platform designed to solve the single largest operational bottleneck faced by multichannel ecommerce merchants: **the chaotic, error-prone, and time-consuming task of creating and updating thousands of products, prices, and inventory levels across multiple stores.**

Derived from the battle-tested bulk catalog and pricing engine in the DEVICE PRO project, SyncPricer abstracts that proven business logic into a multi-tenant commercial engine capable of syncing seamlessly with **WooCommerce, Shopify, and custom ecommerce backends via a high-performance REST API.**

### 1.1 The Strict Separation Covenant
To protect the integrity and commercial continuity of both products:
- **Zero Coupling**: SyncPricer has zero network, runtime, database, file system, or authentication coupling to DEVICE PRO.
- **Separate Identity**: SyncPricer operates under its own legal entity, brand identity, domain (`syncpricer.io`), and hosting infrastructure.
- **Separate Finances**: SyncPricer utilizes its own dedicated Paystack merchant account. DEVICE PRO does not process, receive, or route any SaaS subscription payments.
- **Independent Operability**: If DEVICE PRO is offline, maintained, or decommissioned, SyncPricer continues operating without interruption.

---

## 2. High-Level System Architecture

SyncPricer utilizes a modular, event-driven, cloud-native architecture optimized for high-throughput spreadsheet parsing, concurrent multi-tenant isolation, and resilient outbound store synchronization.

```mermaid
graph TD
    subgraph Client_Layer [Client & Store Frontends]
        A1[Web Browser / Dashboard - Next.js 15]
        A2[WooCommerce Store via SyncPricer Plugin]
        A3[Shopify Store via SyncPricer App]
        A4[Custom ERP / POS via SyncPricer REST API]
    end

    subgraph Edge_Security [Edge & Ingestion Layer]
        B1[Cloudflare Edge / WAF / CDN / SSL]
        B2[API Gateway / Reverse Proxy - Rate Limiting & Auth]
    end

    subgraph SaaS_Application_Core [SyncPricer SaaS Application Core]
        C1[Auth & Workspace Service - JWT, RBAC, API Keys]
        C2[Billing Service - Paystack Subscriptions & Webhooks]
        C3[Catalog Core Service - Products, Categories, Stock]
        C4[Universal Import & Diffing Engine]
        C5[Review, Approval & Rollback Engine]
        C6[Store Sync Dispatcher]
    end

    subgraph Asynchronous_Workers [Background Processing Pipeline]
        D1[Redis / Dragonfly Cache & Message Broker]
        D2[BullMQ Spreadsheet Ingestion Worker]
        D3[BullMQ Outbound Store Sync Worker]
        D4[BullMQ Snapshot & Rollback Worker]
    end

    subgraph Data_Storage [Dedicated Cloud Storage & Databases]
        E1[(PostgreSQL Primary Database - RLS Multi-Tenant)]
        E2[Cloudflare R2 / AWS S3 - Encrypted Spreadsheet Storage]
        E3[(Audit Trail & Sync Log Archive)]
    end

    A1 --> B1
    A2 --> B1
    A3 --> B1
    A4 --> B1
    B1 --> B2
    B2 --> C1
    B2 --> C2
    B2 --> C3
    B2 --> C4
    B2 --> C5
    B2 --> C6

    C4 --> D1
    C6 --> D1
    C5 --> D1
    D1 --> D2
    D1 --> D3
    D1 --> D4

    C1 --> E1
    C2 --> E1
    C3 --> E1
    D2 --> E1
    D2 --> E2
    D3 --> E1
    D4 --> E1
```

---

## 3. Multi-Tenant Isolation & Security Model

In multi-tenant SaaS, preventing cross-tenant data contamination is the supreme security mandate. SyncPricer implements a **Logical Tenant Isolation Model with Row-Level Security (RLS)** backed by application-level guardrails.

### 3.1 Workspace / Tenant Hierarchy
- **Organization / Workspace (`tenants`)**: The root commercial account entity owning all stores, products, import jobs, and billing subscriptions.
- **Users (`users`)**: Individuals with secure credentials who belong to one or more workspaces.
- **Tenant Memberships (`tenant_memberships`)**: Junction table establishing granular Role-Based Access Control (RBAC):
  - `Owner`: Full access, workspace billing, delete workspace, API key management.
  - `Admin`: Manage stores, approve imports, trigger catalog changes, manage team members.
  - `Operator`: Upload spreadsheets, review previews, edit product drafts (cannot approve or apply changes without Admin sign-off).
  - `Read-Only Viewer`: View analytics, catalog, and import history.

### 3.2 Row-Level Security (RLS) Enforcement
Every query executed against tenant-owned resources strictly enforces `tenant_id` filtering:
1. In PostgreSQL, native Row-Level Security policies evaluate `tenant_id = current_setting('app.current_tenant_id')`.
2. In the application ORM / repository layer, all queries inject `tenant_id` automatically from the authenticated session context.
3. API requests without a verified `tenant_id` context fail fast with HTTP 403 Forbidden.

### 3.3 Credential & Secret Encryption
External ecommerce credentials (e.g., Shopify Access Tokens, WooCommerce Consumer Secrets, Webhook Secrets) are encrypted at rest using **AES-256-GCM** with tenant-unique salt vectors stored in a dedicated KMS (Key Management Service).

---

## 4. Functional Subsystems

SyncPricer is structured into 10 decoupled functional subsystems:

### 4.1 Marketing & Public Experience
- **Marketing Site**: Static-generated pages explaining features, integration guides, interactive ROI calculator, transparent pricing tiers, and API documentation.
- **Customer Onboarding**: Self-service signup, email verification, workspace naming, initial store connection wizard, and sample spreadsheet generator.

### 4.2 Workspace & Store Management
- Connect multiple stores per workspace (e.g., Merchant's Shopify main store + WooCommerce wholesale store).
- Store connection health checks, webhook ping monitoring, and credential validation.

### 4.3 Universal Import & Ingestion Engine
- Supports `.xlsx`, `.xls`, and `.csv`.
- Resilient fuzzy header matching mapping to merchant catalog schemas.
- Formula stripping, cell cleaning, and CSV injection neutralization.
- Automatic SKU matching, duplicate detection, and execution modes (`all`, `create_only`, `update_only`).
- Streaming parsing using Node.js streams to support massive files (up to 100,000 rows) without memory spikes.

### 4.4 Staging, Diffing & Preview Subsystem
- Ingested files enter the `analysed` stage.
- Calculates SKU match rate, new products found, price variances, stock discrepancies, and formatting errors.
- Visual preview table with pagination, search, category filters, and error sorting.

### 4.5 Approval & Controlled Application Subsystem
- Strict human-in-the-loop sign-off.
- Multi-row selection for selective batch approvals.
- High variance safeguard: Any price adjustment exceeding 30% or 100% requires explicit checkbox acknowledgement.
- Concurrency locks prevent duplicate simultaneous application runs.

### 4.6 1-Click Batch Snapshot & Rollback Engine (Enhancement over DEVICE PRO)
- Prior to applying an approved import, SyncPricer captures a lightweight, delta-compressed JSON snapshot of all targeted product records (`import_snapshots`).
- If a merchant realizes an applied pricelist contained vendor errors, they can trigger `/v1/imports/:id/rollback`.
- The rollback worker restores prior values across the master catalog and automatically pushes compensating update events to connected WooCommerce and Shopify stores.

### 4.7 Store Sync Dispatcher (WooCommerce & Shopify)
- Outbound queue-based sync engine.
- Normalizes internal product updates into platform-specific payload formats:
  - WooCommerce: Batches up to 100 products per request using `POST /wp-json/wc/v3/products/batch`.
  - Shopify: Batches updates using the GraphQL `productSet` and `inventoryBulkToggleAccess` mutations.
- Exponential backoff with jitter for API rate-limit resilience (HTTP 429 Retry-After).

### 4.8 Billing, Metering & Paystack Subscriptions
- Automated subscription lifecycles powered by Paystack.
- Tiered quotas: maximum active products, monthly import rows, number of connected stores, and API rate limits.
- Automated dunning workflows, grace period banners, and downgrade enforcement for lapsed accounts.

### 4.9 Audit Trail & Observability
- Immutable, append-only audit trail recording every user action, IP address, payload diff, and outbound sync attempt.
- Detailed exportable audit logs in CSV/JSON format for enterprise compliance.

### 4.10 SuperAdmin Platform Management
- Platform-wide administrative console for SyncPricer operators:
  - View global active tenants, MRR, churn, and Paystack subscription statuses.
  - Inspect background queue health and worker job latency.
  - Impersonate tenant accounts (with strict read-only audit logging) for customer support.
  - Feature flag management.

---

## 5. Technology Stack Specification

| Component | Selected Technology | Technical Justification |
| :--- | :--- | :--- |
| **Frontend & Marketing** | **Next.js 15 (React 19, App Router, TypeScript)** | High performance, server-side rendering for marketing SEO, static dashboard shells, fast edge rendering. |
| **UI Component Library** | **Tailwind CSS + Shadcn UI + Lucide Icons** | Clean, accessible, modern design system optimized for dense enterprise data tables. |
| **Backend API Runtime** | **Node.js 22 LTS (TypeScript, Express.js / Fastify)** | Native compatibility with streaming parsers, asynchronous queues, and rich npm ecommerce SDKs. |
| **Primary Database** | **PostgreSQL 16 (AWS RDS / Supabase Enterprise)** | ACID compliance, robust Row-Level Security (RLS), relational integrity for billing and multi-tenant hierarchies. |
| **Object Storage** | **Cloudflare R2 / AWS S3** | S3-compatible, zero egress fees (Cloudflare R2), private bucket storage for merchant spreadsheets. |
| **Queue & Cache** | **Redis 7 / Dragonfly + BullMQ** | Reliable asynchronous distributed job processing for heavy parsing, validation, and multi-store dispatch. |
| **Payment Gateway** | **Paystack Subscription & Charges API** | Native support for recurring cards, banks, and mobile money with robust webhook signatures. |
| **Hosting & Infrastructure**| **Vercel (Frontend) + AWS ECS / Railway (Backend & Workers)** | Zero-devops frontend scaling combined with long-running, containerized background queue workers. |

---

## 6. Target Project Repository Structure

When Stage 2 begins, the independent project will be initialized in a dedicated directory completely outside the DEVICE PRO codebase. Proposed structure:

```
syncpricer-platform/
├── .github/
│   └── workflows/              # CI/CD pipelines (Lint, Test, Docker Build, Deploy)
├── apps/
│   ├── web/                    # Next.js 15 Merchant Dashboard & Marketing Site
│   └── api/                    # Node.js/TypeScript REST API Backend
├── packages/
│   ├── database/               # Prisma/Drizzle schema, migrations, RLS policies
│   ├── import-engine/          # Extracted & modernized Excel/CSV parsing & diffing engine
│   ├── connectors/             # Shopify, WooCommerce, and Custom Store adapters
│   ├── billing/                # Paystack subscription management & webhook handlers
│   ├── logger/                 # Structured JSON logging & audit trail utility
│   └── tsconfig/               # Shared TypeScript configurations
├── workers/
│   ├── import-worker/          # BullMQ worker for heavy spreadsheet processing
│   ├── sync-worker/            # BullMQ worker for outbound store dispatch
│   └── rollback-worker/        # BullMQ worker for executing batch snapshots & rollbacks
├── docker-compose.yml          # Local developer environment (PostgreSQL, Redis, MinIO)
└── README.md                   # Setup, environment, and development documentation
```

---

## 7. Security, Compliance & Data Governance

1. **Zero Production Credential Sharing**: SyncPricer will run in separate AWS/Cloudflare accounts with unique VPCs, IAM roles, and SSL certificates.
2. **Encrypted At Rest & In Transit**: TLS 1.3 for all endpoints; AES-256-GCM for third-party ecommerce API keys.
3. **Data Retention & Hygiene**: Ingested raw spreadsheets are archived for 90 days before automated lifecycle purging; processed import audit records are retained indefinitely.
4. **Rate Limiting & DDoS Shield**: Cloudflare Managed Rulesets and token-bucket API rate limits per workspace plan.

