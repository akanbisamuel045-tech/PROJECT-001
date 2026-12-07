-- ============================================================================
-- Migration Rollback: 004_rollback.sql
-- SyncPricer Phase 3.3 -> Restores Stage 1-3.2 (001-003) Schema & Policies
--
-- WARNING:
--   Rolling back drops NEW Phase 3.3 tables (security_admin.*, price_history,
--   competitor_urls, scrape_jobs, sync_jobs, system_audit_logs, retention_policies,
--   store_endpoint_configurations) and Phase 3.3 columns (stores.deleted_at,
--   audit_logs.event_type/payload/is_legal_hold). Take a pg_dump backup before
--   running against non-disposable databases.
--   All 16 Stage 1-3.2 tables and their existing rows are preserved cleanly.
-- ============================================================================

BEGIN;

-- Safeguard: Allow non-superuser CREATEROLE (AWS RDS) to reassign owned objects & drop roles
DO $$
DECLARE
    v_is_super boolean := false;
    v_ver_num integer := current_setting('server_version_num')::integer;
BEGIN
    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
    IF NOT v_is_super AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_schema_owner') THEN
        IF v_ver_num >= 160000 THEN
            EXECUTE format('GRANT syncpricer_schema_owner TO %I WITH SET TRUE', CURRENT_USER);
        ELSE
            EXECUTE format('GRANT syncpricer_schema_owner TO %I', CURRENT_USER);
        END IF;
    END IF;
END $$;

-- 1. Drop Phase 3.3 triggers, routines, and NEW Phase 3.3 tables (preserving all 16 Stage 1-3.2 tables)
DROP TRIGGER IF EXISTS trg_enforce_product_column_scopes ON public.products;
DROP TRIGGER IF EXISTS trg_protect_system_audit_logs ON public.system_audit_logs;
DROP TRIGGER IF EXISTS trg_protect_retention_authorization ON public.retention_policies;

DROP FUNCTION IF EXISTS public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer);
DROP FUNCTION IF EXISTS public.fn_protect_system_audit_logs();

DROP TABLE IF EXISTS public.store_endpoint_configurations CASCADE;
DROP TABLE IF EXISTS public.retention_policies CASCADE;
DROP TABLE IF EXISTS public.system_audit_logs CASCADE;
DROP TABLE IF EXISTS public.sync_jobs CASCADE;
DROP TABLE IF EXISTS public.scrape_jobs CASCADE;
DROP TABLE IF EXISTS public.competitor_urls CASCADE;
DROP TABLE IF EXISTS public.price_history CASCADE;

DROP SCHEMA IF EXISTS security_admin CASCADE;

-- 2. Drop Phase 3.3 additive columns & drop Phase 3.3 per-command policies on 16 Stage 1-3.2 tables
DROP INDEX IF EXISTS idx_stores_tenant_active_not_deleted;
ALTER TABLE public.stores DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE public.audit_logs DROP COLUMN IF EXISTS event_type;
ALTER TABLE public.audit_logs DROP COLUMN IF EXISTS payload;
ALTER TABLE public.audit_logs DROP COLUMN IF EXISTS is_legal_hold;
ALTER TABLE public.products ALTER COLUMN retail_price DROP DEFAULT;

DO $$
DECLARE p RECORD;
BEGIN
    FOR p IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN (
              'tenants', 'users', 'tenant_memberships', 'stores',
              'product_categories', 'product_brands', 'products',
              'import_batches', 'import_batch_rows', 'import_snapshots',
              'audit_logs', 'api_keys', 'product_store_mappings',
              'webhook_subscriptions', 'webhook_deliveries', 'store_field_mappings'
          )
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
    END LOOP;
END $$;

-- 3. Reassign ownership & clean default privileges / grants back to CURRENT_USER baseline
DO $$
DECLARE
    v_db_name text := current_database();
    v_is_super boolean := false;
    v_ver_num integer := current_setting('server_version_num')::integer;
    v_type RECORD;
    v_proc RECORD;
    r text;
BEGIN
    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_schema_owner') THEN
        EXECUTE 'REASSIGN OWNED BY syncpricer_schema_owner TO ' || quote_ident(CURRENT_USER);
    END IF;

    EXECUTE format('ALTER SCHEMA public OWNER TO %I', CURRENT_USER);
    EXECUTE format('GRANT USAGE, CREATE ON SCHEMA public TO %I', CURRENT_USER);
    EXECUTE format('GRANT USAGE ON SCHEMA public TO PUBLIC');

    -- Restore PUBLIC default privileges matching Stage 1-3.2 baseline
    FOR v_type IN
        SELECT n.nspname, t.typname
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typtype IN ('e', 'd', 'c', 'r', 'm')
          AND (t.typrelid = 0 OR EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = t.typrelid AND c.relkind = 'c'))
    LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_app_user') THEN
            EXECUTE format('REVOKE ALL ON TYPE %I.%I FROM syncpricer_app_user', v_type.nspname, v_type.typname);
        END IF;
        EXECUTE format('GRANT USAGE ON TYPE %I.%I TO PUBLIC', v_type.nspname, v_type.typname);
    END LOOP;

    -- Revoke all Phase 3.3 role privileges before dropping roles
    FOREACH r IN ARRAY ARRAY[
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_governance_admin'
    ] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            IF NOT v_is_super THEN
                IF v_ver_num >= 160000 THEN
                    EXECUTE format('GRANT %I TO %I WITH SET TRUE', r, CURRENT_USER);
                ELSE
                    EXECUTE format('GRANT %I TO %I', r, CURRENT_USER);
                END IF;
            END IF;
            EXECUTE format('REVOKE ALL ON DATABASE %I FROM %I', v_db_name, r);
            EXECUTE format('REVOKE ALL ON SCHEMA public FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
            FOR v_proc IN
                SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args, p.prokind
                FROM pg_proc p
                JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = 'public'
                  AND (v_is_super OR pg_has_role(CURRENT_USER, p.proowner, 'USAGE'))
            LOOP
                EXECUTE format(
                    'REVOKE ALL ON %s %I.%I(%s) FROM %I',
                    CASE WHEN v_proc.prokind = 'p' THEN 'PROCEDURE' WHEN v_proc.prokind = 'a' THEN 'AGGREGATE' ELSE 'FUNCTION' END,
                    v_proc.nspname, v_proc.proname, v_proc.args, r
                );
            END LOOP;
            EXECUTE format('DROP OWNED BY %I CASCADE', r);
            EXECUTE format('DROP ROLE %I', r);
        END IF;
    END LOOP;
END $$;

-- 4. Restore Stage 1-3.2 RLS baseline (disabled on tenants/users/tenant_memberships; FOR ALL GUC policies on 13 tenant tables)
ALTER TABLE public.tenants NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenants DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.users NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.users DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships DISABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_stores ON public.stores
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_categories ON public.product_categories
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_brands ON public.product_brands
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_products ON public.products
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_imports ON public.import_batches
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_import_rows ON public.import_batch_rows
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_snapshots ON public.import_snapshots
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_audit ON public.audit_logs
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_api_keys ON public.api_keys
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_store_mappings ON public.product_store_mappings
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_webhook_subs ON public.webhook_subscriptions
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_webhook_deliveries ON public.webhook_deliveries
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
CREATE POLICY tenant_isolation_store_field_mappings ON public.store_field_mappings
    FOR ALL USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);

COMMIT;
