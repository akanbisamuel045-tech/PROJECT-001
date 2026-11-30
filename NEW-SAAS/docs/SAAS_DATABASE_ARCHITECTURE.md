# MULTI-TENANT SAAS DATABASE ARCHITECTURE & SCHEMA SPECIFICATION

**Document Code**: DB-SP-002  
**Product**: SyncPricer Platform  
**Target Engine**: PostgreSQL 16 (AWS RDS Aurora / Supabase Enterprise)  
**Security Paradigm**: Row-Level Security (RLS) with Application-Enforced Context  
**Status**: Stage 1 Architecture Specification  

---

## 1. Architectural Strategy: Relational vs. Document Selection

While the audited DEVICE PRO project uses MongoDB Atlas with Mongoose for single-store operations, **SyncPricer will utilize PostgreSQL 16 as its primary database engine**.

### Technical Justification for PostgreSQL in Commercial SaaS:
1. **Bulletproof Tenant Isolation**: PostgreSQL native **Row-Level Security (RLS)** enforces database-level boundaries. If an application developer forgets a `WHERE tenant_id = ?` clause in a complex query, the database engine itself rejects access.
2. **ACID Transaction Guarantees**: Essential for billing status mutations, subscription quota decrements, and complex bulk inventory allocations.
3. **Structured Relational Integrity**: Strict foreign key cascades prevent orphaned product variants, severed store mappings, or unlinked audit trails.
4. **JSONB Flexibility**: Provides the exact schema flexibility of document databases for dynamic spreadsheet headers, custom product attributes, and store-specific metadata, while retaining relational speed and indexing (`GIN` indexes).

---

## 2. Tenant Isolation & Row-Level Security (RLS) Model

Every tenant-owned table includes a non-nullable `tenant_id UUID` foreign key referencing `tenants(id)`.

```sql
-- Enable RLS on a table
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

-- Create policy enforcing tenant boundary based on session context
CREATE POLICY tenant_isolation_policy ON products
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
```

When a database connection is borrowed from the connection pool, the application middleware immediately executes:
```sql
SET LOCAL app.current_tenant_id = '123e4567-e89b-12d3-a456-426614174000';
```
Any query executed within that transaction is physically bounded to that workspace.

---

## 3. Complete Relational Database Schema (DDL)

```sql
-- =========================================================================
-- EXTENSIONS & CUSTOM TYPES
-- =========================================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE membership_role AS ENUM ('owner', 'admin', 'operator', 'viewer');
CREATE TYPE subscription_status AS ENUM ('trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused');
CREATE TYPE subscription_plan_tier AS ENUM ('free_trial', 'starter', 'professional', 'enterprise');
CREATE TYPE billing_interval AS ENUM ('monthly', 'annually');
CREATE TYPE store_platform AS ENUM ('shopify', 'woocommerce', 'custom_api');
CREATE TYPE store_status AS ENUM ('active', 'disconnected', 'error', 'syncing');
CREATE TYPE import_status AS ENUM (
    'uploaded',
    'analysed',
    'awaiting_approval',
    'approved_for_application',
    'applying',
    'successfully_applied',
    'partially_applied',
    'failed',
    'cancelled',
    'rolled_back'
);
CREATE TYPE import_mode AS ENUM ('all', 'create_only', 'update_only');
CREATE TYPE row_action AS ENUM ('CREATE_NEW', 'UPDATE_EXISTING', 'VALIDATION_ERROR', 'SKIPPED');
CREATE TYPE row_approval_status AS ENUM ('unapproved', 'approved', 'rejected', 'ineligible');
CREATE TYPE row_application_status AS ENUM ('pending', 'applied', 'failed', 'skipped', 'rolled_back');
CREATE TYPE sync_job_status AS ENUM ('pending', 'processing', 'completed', 'partially_failed', 'failed');

-- =========================================================================
-- 1. TENANTS & WORKSPACES
-- =========================================================================
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    company_email VARCHAR(255) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    timezone VARCHAR(64) DEFAULT 'UTC',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_tenants_slug ON tenants(slug);

-- =========================================================================
-- 2. USERS & MEMBERSHIPS
-- =========================================================================
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    phone VARCHAR(32),
    is_email_verified BOOLEAN DEFAULT FALSE,
    email_verification_token VARCHAR(255),
    reset_password_token VARCHAR(255),
    reset_password_expires_at TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users(email);

CREATE TABLE tenant_memberships (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role membership_role NOT NULL DEFAULT 'operator',
    is_active BOOLEAN DEFAULT TRUE,
    invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, user_id)
);

CREATE INDEX idx_memberships_tenant_user ON tenant_memberships(tenant_id, user_id);

-- =========================================================================
-- 3. SUBSCRIPTIONS & PAYSTACK BILLING
-- =========================================================================
CREATE TABLE subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID UNIQUE NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    plan_tier subscription_plan_tier NOT NULL DEFAULT 'free_trial',
    billing_interval billing_interval NOT NULL DEFAULT 'monthly',
    status subscription_status NOT NULL DEFAULT 'trialing',
    paystack_customer_code VARCHAR(100),
    paystack_plan_code VARCHAR(100),
    paystack_subscription_code VARCHAR(100),
    paystack_email_token VARCHAR(100),
    paystack_authorization_code VARCHAR(100),
    currency VARCHAR(3) DEFAULT 'NGN',
    amount_kobo BIGINT NOT NULL DEFAULT 0,
    current_period_start TIMESTAMPTZ,
    current_period_end TIMESTAMPTZ,
    trial_start TIMESTAMPTZ DEFAULT NOW(),
    trial_end TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '14 days'),
    cancel_at_period_end BOOLEAN DEFAULT FALSE,
    canceled_at TIMESTAMPTZ,
    -- Quota limits per plan
    max_products_limit INT DEFAULT 500,
    max_monthly_rows_limit INT DEFAULT 2000,
    max_stores_limit INT DEFAULT 1,
    max_team_seats INT DEFAULT 2,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_subscriptions_tenant ON subscriptions(tenant_id);
CREATE INDEX idx_subscriptions_paystack_sub ON subscriptions(paystack_subscription_code);

CREATE TABLE payment_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
    paystack_reference VARCHAR(150) UNIQUE NOT NULL,
    paystack_transaction_id VARCHAR(100),
    amount_kobo BIGINT NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'NGN',
    channel VARCHAR(50),
    status VARCHAR(50) NOT NULL, -- 'success', 'failed', 'pending'
    gateway_response TEXT,
    paid_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pay_txn_tenant_ref ON payment_transactions(tenant_id, paystack_reference);

-- =========================================================================
-- 4. CONNECTED STORES / INTEGRATIONS
-- =========================================================================
CREATE TABLE stores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    platform store_platform NOT NULL,
    name VARCHAR(255) NOT NULL,
    url VARCHAR(500) NOT NULL,
    status store_status NOT NULL DEFAULT 'active',
    -- Encrypted Credentials (AES-256-GCM)
    encrypted_credentials JSONB NOT NULL,
    -- Configuration settings
    is_sync_enabled BOOLEAN DEFAULT TRUE,
    sync_direction VARCHAR(32) DEFAULT 'outbound_only', -- 'outbound_only', 'bidirectional'
    sync_prices BOOLEAN DEFAULT TRUE,
    sync_inventory BOOLEAN DEFAULT TRUE,
    last_synced_at TIMESTAMPTZ,
    last_error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, url)
);

CREATE INDEX idx_stores_tenant ON stores(tenant_id);

-- =========================================================================
-- 5. MASTER CATALOG: CATEGORIES, BRANDS & PRODUCTS
-- =========================================================================
CREATE TABLE product_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    parent_id UUID REFERENCES product_categories(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, slug)
);

CREATE INDEX idx_categories_tenant_slug ON product_categories(tenant_id, slug);

CREATE TABLE product_brands (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, slug)
);

CREATE INDEX idx_brands_tenant_slug ON product_brands(tenant_id, slug);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    sku VARCHAR(100) NOT NULL,
    name VARCHAR(500) NOT NULL,
    slug VARCHAR(500) NOT NULL,
    brand_id UUID REFERENCES product_brands(id) ON DELETE SET NULL,
    category_id UUID REFERENCES product_categories(id) ON DELETE SET NULL,
    -- Pricing (stored in integer minor units / cents / kobo or decimal)
    retail_price NUMERIC(15, 2) NOT NULL,
    cost_price NUMERIC(15, 2) DEFAULT 0.00,
    compare_at_price NUMERIC(15, 2),
    currency VARCHAR(3) DEFAULT 'USD',
    -- Stock & Inventory
    stock_quantity INT DEFAULT 0,
    stock_status VARCHAR(32) DEFAULT 'in_stock', -- 'in_stock', 'low_stock', 'out_of_stock'
    low_stock_threshold INT DEFAULT 5,
    -- Content & Attributes
    short_description TEXT,
    description TEXT,
    specifications JSONB DEFAULT '{}'::jsonb,
    image_url TEXT,
    gallery_urls JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN DEFAULT TRUE,
    custom_fields JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tenant_id, sku)
);

CREATE INDEX idx_products_tenant_sku ON products(tenant_id, sku);
CREATE INDEX idx_products_tenant_active ON products(tenant_id, is_active);
CREATE INDEX idx_products_specifications ON products USING gin(specifications);
CREATE INDEX idx_products_custom_fields ON products USING gin(custom_fields);

-- Store Mapping: links internal product to external WooCommerce / Shopify ID
CREATE TABLE product_store_mappings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    external_product_id VARCHAR(150) NOT NULL,
    external_variant_id VARCHAR(150),
    last_pushed_at TIMESTAMPTZ,
    last_sync_status VARCHAR(32) DEFAULT 'synced',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (store_id, external_product_id, external_variant_id)
);

CREATE INDEX idx_store_mappings_product ON product_store_mappings(product_id);

-- =========================================================================
-- 6. IMPORT BATCHES & STAGED REVIEW ENGINE
-- =========================================================================
CREATE TABLE import_batches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    batch_number BIGSERIAL,
    filename VARCHAR(255) NOT NULL,
    file_format VARCHAR(16) NOT NULL, -- 'xlsx', 'xls', 'csv'
    file_size_bytes BIGINT NOT NULL,
    storage_url TEXT NOT NULL, -- S3 / R2 URL
    import_mode import_mode NOT NULL DEFAULT 'all',
    status import_status NOT NULL DEFAULT 'uploaded',
    -- Header mapping configuration
    column_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Reconciled summary statistics
    summary JSONB NOT NULL DEFAULT '{
        "total_rows": 0,
        "valid_rows": 0,
        "new_products_count": 0,
        "update_products_count": 0,
        "error_rows_count": 0,
        "approved_rows_count": 0,
        "applied_rows_count": 0,
        "failed_rows_count": 0,
        "high_variance_count": 0
    }'::jsonb,
    -- Lifecycle Actors
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    approval_notes TEXT,
    applied_by UUID REFERENCES users(id) ON DELETE SET NULL,
    applied_at TIMESTAMPTZ,
    application_notes TEXT,
    cancelled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_imports_tenant_status ON import_batches(tenant_id, status);

CREATE TABLE import_batch_rows (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    import_batch_id UUID NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
    row_number INT NOT NULL,
    raw_sku VARCHAR(255),
    normalized_sku VARCHAR(255),
    raw_name VARCHAR(500),
    raw_data JSONB NOT NULL,
    action row_action NOT NULL,
    is_valid BOOLEAN NOT NULL DEFAULT TRUE,
    validation_errors JSONB DEFAULT '[]'::jsonb,
    warnings JSONB DEFAULT '[]'::jsonb,
    -- SKU Diffing against Catalog
    matched_product_id UUID REFERENCES products(id) ON DELETE SET NULL,
    old_retail_price NUMERIC(15, 2),
    new_retail_price NUMERIC(15, 2),
    price_diff_amount NUMERIC(15, 2),
    price_diff_percent NUMERIC(8, 2),
    old_stock_quantity INT,
    new_stock_quantity INT,
    variance_warning VARCHAR(32) DEFAULT 'NONE', -- 'NONE', 'HIGH', 'SEVERE'
    -- Staged Approval & Application
    approval_status row_approval_status NOT NULL DEFAULT 'unapproved',
    approved_at TIMESTAMPTZ,
    application_status row_application_status NOT NULL DEFAULT 'pending',
    applied_at TIMESTAMPTZ,
    application_error TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (import_batch_id, row_number)
);

CREATE INDEX idx_import_rows_batch_row ON import_batch_rows(import_batch_id, row_number);
CREATE INDEX idx_import_rows_approval ON import_batch_rows(import_batch_id, approval_status);

-- =========================================================================
-- 7. 1-CLICK BATCH SNAPSHOTS & ROLLBACK (ENGINEERED ENHANCEMENT)
-- =========================================================================
CREATE TABLE import_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    import_batch_id UUID UNIQUE NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
    product_count INT NOT NULL,
    -- Pre-import state snapshot of all affected products stored as JSONB array
    snapshot_payload JSONB NOT NULL,
    is_rolled_back BOOLEAN DEFAULT FALSE,
    rolled_back_at TIMESTAMPTZ,
    rolled_back_by UUID REFERENCES users(id) ON DELETE SET NULL,
    rollback_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_snapshots_tenant_batch ON import_snapshots(tenant_id, import_batch_id);

-- =========================================================================
-- 8. OUTBOUND STORE SYNC QUEUE & AUDIT LOGS
-- =========================================================================
CREATE TABLE sync_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    import_batch_id UUID REFERENCES import_batches(id) ON DELETE SET NULL,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    status sync_job_status NOT NULL DEFAULT 'pending',
    total_items INT DEFAULT 0,
    synced_items INT DEFAULT 0,
    failed_items INT DEFAULT 0,
    payload JSONB NOT NULL,
    error_summary TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sync_jobs_tenant_store ON sync_jobs(tenant_id, store_id, status);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id VARCHAR(150) NOT NULL,
    details TEXT NOT NULL,
    diff_payload JSONB DEFAULT '{}'::jsonb,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_tenant_entity ON audit_logs(tenant_id, entity_type, entity_id);
CREATE INDEX idx_audit_logs_tenant_created ON audit_logs(tenant_id, created_at DESC);
```

---

## 4. Performance Indexing & Partitioning Strategy

1. **Composite Tenant Indexes**: All core queries hit composite indexes starting with `tenant_id` (e.g., `(tenant_id, sku)`, `(tenant_id, is_active)`).
2. **Table Partitioning for High-Volume Tables**:
   - `import_batch_rows` and `audit_logs` are partitioned by range (`created_at`) on monthly intervals to maintain lightning-fast query performance even when tracking millions of historical row mutations.
3. **Optimistic Concurrency Control**:
   - `products` and `import_batches` leverage `updated_at` timestamps or version counters to prevent race conditions during concurrent user operations.

