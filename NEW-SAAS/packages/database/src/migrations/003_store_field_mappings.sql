-- =========================================================================
-- SYNCPRICER MIGRATION 003: STORE FIELD MAPPINGS (PHASE 3.2)
-- Composite Foreign Key Tenant Isolation, Partial Unique Active Version Index & RLS
-- =========================================================================

-- Step 1: Ensure stores table has composite unique constraint (idempotent)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_stores_tenant_id'
    ) THEN
        ALTER TABLE stores ADD CONSTRAINT uq_stores_tenant_id UNIQUE (tenant_id, id);
    END IF;
END $$;

-- Step 2: Create store_field_mappings with composite foreign key to stores(tenant_id, id)
CREATE TABLE IF NOT EXISTS store_field_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    store_id UUID NOT NULL,
    mapping_type VARCHAR(50) NOT NULL, -- 'inbound_catalog', 'outbound_price', 'outbound_inventory'
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT fk_store_field_mappings_store_tenant
        FOREIGN KEY (tenant_id, store_id)
        REFERENCES stores (tenant_id, id)
        ON DELETE CASCADE,
    UNIQUE (store_id, mapping_type, version)
);

-- Step 3: Database-enforced single active version per (tenant_id, store_id, mapping_type)
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_field_mappings_single_active
ON store_field_mappings (tenant_id, store_id, mapping_type)
WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_store_field_mappings_lookup
ON store_field_mappings (tenant_id, store_id, mapping_type, is_active);

-- Step 4: Row-Level Security (RLS) Enablement & Tenant Isolation Policy
ALTER TABLE store_field_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_field_mappings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_store_field_mappings ON store_field_mappings;
CREATE POLICY tenant_isolation_store_field_mappings ON store_field_mappings
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
