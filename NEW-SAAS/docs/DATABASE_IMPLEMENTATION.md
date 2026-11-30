# SYNCPRICER DATABASE IMPLEMENTATION & MIGRATION GUIDE

**Document Code**: DB-IMP-001  
**Target Engine**: PostgreSQL 16 (AWS Aurora / Supabase Enterprise)  
**Implementation Source**: `NEW-SAAS/packages/database/src/schema.sql`  
**Migration Scripts**: `001_initial_schema.sql` & `001_rollback.sql`  
**Status**: Stage 2 Implementation Verified  

---

## 1. Schema Architecture & Entity Relationship Model

The SyncPricer database architecture is designed specifically for multi-tenant B2B commerce. Every workspace resource is partitioned by a non-nullable `tenant_id UUID`.

```mermaid
erDiagram
    TENANTS ||--o{ USERS : "has members via"
    TENANTS ||--o{ TENANT_MEMBERSHIPS : "owns"
    USERS ||--o{ TENANT_MEMBERSHIPS : "belongs to"
    TENANTS ||--o{ STORES : "manages"
    TENANTS ||--o{ PRODUCT_CATEGORIES : "defines"
    TENANTS ||--o{ PRODUCT_BRANDS : "defines"
    TENANTS ||--o{ PRODUCTS : "owns catalog"
    PRODUCTS }o--|| PRODUCT_CATEGORIES : "categorized under"
    PRODUCTS }o--|| PRODUCT_BRANDS : "manufactured by"
    TENANTS ||--o{ IMPORT_BATCHES : "submits"
    IMPORT_BATCHES ||--o{ IMPORT_BATCH_ROWS : "contains"
    IMPORT_BATCHES ||--o| IMPORT_SNAPSHOTS : "snapshots for rollback"
    TENANTS ||--o{ AUDIT_LOGS : "logs actions"

    TENANTS {
        uuid id PK
        string slug UK
        string name
        string currency
        boolean is_active
    }

    PRODUCTS {
        uuid id PK
        uuid tenant_id FK
        string sku
        string name
        numeric retail_price
        numeric cost_price
        int stock_quantity
        string stock_status
        jsonb specifications
        boolean is_active
    }

    IMPORT_BATCHES {
        uuid id PK
        uuid tenant_id FK
        string filename
        string status
        jsonb summary
        jsonb column_mapping
    }

    IMPORT_SNAPSHOTS {
        uuid id PK
        uuid tenant_id FK
        uuid import_batch_id FK
        int product_count
        jsonb snapshot_payload
        boolean is_rolled_back
    }
```

---

## 2. Table Definitions & Relational Integrity

### 2.1 Workspace & User Hierarchy
- `tenants`: Primary commercial account entity. Stores workspace slug, company email, and base currency.
- `users`: Global authentication records.
- `tenant_memberships`: Join table linking users to workspaces with strict RBAC (`owner`, `admin`, `operator`, `viewer`).

### 2.2 Master Catalog
- `products`: Master product catalog. Enforces a compound unique constraint `UNIQUE (tenant_id, sku)`. This allows different tenants to use identical SKUs (e.g., `PROD-001`) without database collision.
- `product_categories` & `product_brands`: Tenant-scoped taxonomies enforcing `UNIQUE (tenant_id, slug)`.

### 2.3 Staged Ingestion & Audit
- `import_batches`: Tracks spreadsheet file metadata, storage location, mapping config, and lifecycle status (`uploaded` → `analysed` → `approved_for_application` → `applying` → `successfully_applied` / `partially_applied` / `failed` / `cancelled` / `rolled_back`).
- `import_batch_rows`: High-volume table recording raw uploaded values, normalized values, validation errors, matched catalog products, price diffs, and approval/application state per row.
- `import_snapshots`: Dedicated rollback table capturing pre-import state of all affected products.
- `audit_logs`: Immutable append-only audit trail recording user, action, diffs, and IP address.

---

## 3. PostgreSQL Row-Level Security (RLS) Implementation

Native PostgreSQL 16 RLS policies are enabled across all tenant-owned tables:

```sql
-- 1. Enable RLS
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_batch_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- 2. Define Dynamic Session Boundary Policies
CREATE POLICY tenant_isolation_products ON products
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_imports ON import_batches
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
```

### Application Connection Lifecycle:
When a connection is checked out from the pool for an incoming HTTP request, the middleware executes:
```sql
SET LOCAL app.current_tenant_id = 'c1234567-89ab-cdef-0123-456789abcdef';
```
Any query executed within that transaction physically cannot read or write records outside that `tenant_id`.

---

## 4. Migration & Rollback Procedures

### Executing Forward Migration:
```powershell
psql -U postgres -d syncpricer_dev -f packages/database/src/migrations/001_initial_schema.sql
```
- Creates all custom enums (`membership_role`, `import_status`, etc.).
- Creates all 11 tables with foreign keys and cascade rules.
- Creates composite tenant indexes (`(tenant_id, sku)`, `(tenant_id, status)`).
- Enables Row-Level Security and binds isolation policies.

### Executing Rollback:
```powershell
psql -U postgres -d syncpricer_dev -f packages/database/src/migrations/001_rollback.sql
```
- Drops all RLS policies.
- Drops all tables with `CASCADE` to avoid foreign key dependency errors.
- Drops all custom enums.
- Restores database to a completely clean baseline.

