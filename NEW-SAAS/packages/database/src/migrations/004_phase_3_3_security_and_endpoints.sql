-- ============================================================================
-- Migration: 004_phase_3_3_security_and_endpoints.sql
-- SyncPricer Phase 3.3 — Hardened Security Kernel, Extended ACL Audit,
-- Legacy Stage 1-3.2 Schema Upgrade & Configurable Endpoints (A.1 / E.2 / L.1)
--
-- Approved Decisions Reflected:
--   - D1.A: PostgreSQL 15+ minimum (15, 16, 17, 18)
--   - D2.A: Strict fail-closed ban on FDWs, Foreign Servers & Large Objects
--   - D3.A: Revoke PUBLIC USAGE on custom types/ENUMs; least-privilege USAGE
--   - D4:   AWS RDS compatible (handles NOSUPERUSER CREATEROLE ownership & pg_auth_members)
--   - A.1:  Dedicated relational public.store_endpoint_configurations (FORCE RLS)
--   - E.2:  Soft delete via deleted_at on stores & store_endpoint_configurations
--   - E-Audit-Off: syncpricer_audit_reader stays NOLOGIN with 0 grants & 0 policies
--   - L.1:  syncpricer_governance_admin + SECURITY DEFINER + active_retention_approvals
--
-- Safeguards Incorporated from Native PG 15-18 Verification:
--   1. Single atomic transaction (BEGIN ... COMMIT) with non-destructive ALTER
--      upgrades preserving all 16 existing Stage 1-3.2 tables and rows.
--   2. Extended 13-catalog fail-closed ACL audit (ALL ROUTINES, ON TYPES loop,
--      explicit ::text casts on "char", and v_bad.obj IS NOT NULL on EXECUTE INTO).
--   3. Safe temporary ownership delegation for non-superuser CREATEROLE (AWS RDS),
--      revoked cleanly prior to strict bidirectional pg_auth_members assertions.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS security_admin;

-- ============================================================================
-- 0. PRE-FLIGHT SCHEMA & ROLE CONTRACT GUARD + RDS OWNERSHIP DELEGATION
-- ============================================================================
DO $$
DECLARE
    v_unexpected_schema text;
    v_bad_member RECORD;
    v_role_spec RECORD;
    v_existing_role RECORD;
    v_is_super boolean := false;
    v_ver_num integer := current_setting('server_version_num')::integer;
BEGIN
    IF v_ver_num < 150000 THEN
        RAISE EXCEPTION 'PG_VERSION_UNSUPPORTED: Phase 3.3 requires PostgreSQL 15+ (detected %)',
            current_setting('server_version') USING ERRCODE = '0A000';
    END IF;

    SELECT nspname INTO v_unexpected_schema
    FROM pg_namespace
    WHERE nspname NOT IN ('public', 'security_admin', 'pg_catalog', 'information_schema')
      AND nspname NOT LIKE 'pg\_%' ESCAPE '\'
    ORDER BY nspname
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_SCHEMA_CONTRACT_VIOLATION: Unexpected custom schema % must be audited and remediated before Phase 3.3 rollout',
            v_unexpected_schema USING ERRCODE = '42501';
    END IF;

    SELECT c.relname INTO v_unexpected_schema
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND c.relname NOT IN (
          'tenants', 'users', 'tenant_memberships', 'stores',
          'product_categories', 'product_brands', 'products',
          'import_batches', 'import_batch_rows', 'import_snapshots',
          'audit_logs', 'api_keys', 'product_store_mappings',
          'webhook_subscriptions', 'webhook_deliveries', 'store_field_mappings',
          'store_endpoint_configurations', 'price_history', 'competitor_urls',
          'scrape_jobs', 'sync_jobs', 'system_audit_logs', 'retention_policies'
      )
    ORDER BY c.relname
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_SCHEMA_CONTRACT_VIOLATION: Unexpected relation public.% must be audited and remediated before Phase 3.3 rollout',
            v_unexpected_schema USING ERRCODE = '42501';
    END IF;

    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;

    -- Idempotent creation, fail-closed elevation guard, & attribute hardening for all 6 managed roles
    -- Avoid passing NOSUPERUSER/NOREPLICATION/NOBYPASSRLS to ALTER ROLE so non-superuser AWS RDS migrators succeed cleanly.
    FOR v_role_spec IN
        SELECT * FROM (VALUES
            ('syncpricer_schema_owner',     false, -1),
            ('syncpricer_auth_service',     true,  10),
            ('syncpricer_app_user',         true, 100),
            ('syncpricer_retention_worker', true,   5),
            ('syncpricer_audit_reader',     false, -1),
            ('syncpricer_governance_admin', false, -1)
        ) AS t(rolname, canlogin, connlimit)
    LOOP
        SELECT rolsuper, rolbypassrls, rolreplication
        INTO v_existing_role
        FROM pg_roles
        WHERE rolname = v_role_spec.rolname;

        IF NOT FOUND THEN
            EXECUTE format(
                'CREATE ROLE %I WITH %s NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT %s',
                v_role_spec.rolname,
                CASE WHEN v_role_spec.canlogin THEN 'LOGIN' ELSE 'NOLOGIN' END,
                v_role_spec.connlimit
            );
        ELSE
            IF v_existing_role.rolsuper OR v_existing_role.rolbypassrls OR v_existing_role.rolreplication THEN
                RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Pre-existing role % holds prohibited cluster privilege (SUPERUSER/BYPASSRLS/REPLICATION)',
                    v_role_spec.rolname USING ERRCODE = '42501';
            END IF;
            EXECUTE format(
                'ALTER ROLE %I WITH %s NOCREATEDB NOCREATEROLE NOINHERIT CONNECTION LIMIT %s',
                v_role_spec.rolname,
                CASE WHEN v_role_spec.canlogin THEN 'LOGIN' ELSE 'NOLOGIN' END,
                v_role_spec.connlimit
            );
        END IF;
    END LOOP;

    -- Pre-flight outgoing membership check: managed roles must never hold membership in other roles
    SELECT r.rolname AS member_role, g.rolname AS parent_role
    INTO v_bad_member
    FROM pg_auth_members m
    JOIN pg_roles r ON r.oid = m.member
    JOIN pg_roles g ON g.oid = m.roleid
    WHERE r.rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_governance_admin'
    )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Managed role holds unexpected membership (% -> %)',
            v_bad_member.member_role, v_bad_member.parent_role USING ERRCODE = '42501';
    END IF;

    -- Safeguard 3: For non-superuser CREATEROLE migrators (e.g. AWS RDS master user),
    -- grant temporary SET/membership in syncpricer_schema_owner so ALTER ... OWNER TO succeeds,
    -- then explicitly revoke it in Phase 5 before final membership verification.
    IF NOT v_is_super THEN
        IF v_ver_num >= 160000 THEN
            EXECUTE format('GRANT syncpricer_schema_owner TO %I WITH SET TRUE', CURRENT_USER);
        ELSE
            EXECUTE format('GRANT syncpricer_schema_owner TO %I', CURRENT_USER);
        END IF;
    END IF;
END $$;

ALTER SCHEMA public OWNER TO syncpricer_schema_owner;
ALTER SCHEMA security_admin OWNER TO syncpricer_schema_owner;

-- ============================================================================
-- 1. LEGACY PRIVILEGE SWEEP (DB, SCHEMAS, ROUTINES, TABLES, SEQUENCES, TYPES)
-- ============================================================================
DO $$
DECLARE
    v_db_name text := current_database();
    v_type RECORD;
BEGIN
    EXECUTE format('REVOKE CREATE ON DATABASE %I FROM PUBLIC', v_db_name);
    EXECUTE format(
        'REVOKE ALL ON DATABASE %I FROM syncpricer_schema_owner, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin',
        v_db_name
    );

    -- Decision D3.A: Revoke default PUBLIC USAGE on all existing custom ENUMs/domains/composites/ranges
    -- and re-grant least-privilege USAGE to schema owner + app user only.
    FOR v_type IN
        SELECT n.nspname, t.typname
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname IN ('public', 'security_admin')
          AND t.typtype IN ('e', 'd', 'c', 'r', 'm')
          AND (t.typrelid = 0 OR EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = t.typrelid AND c.relkind = 'c'))
    LOOP
        EXECUTE format('REVOKE ALL ON TYPE %I.%I FROM PUBLIC', v_type.nspname, v_type.typname);
        EXECUTE format('GRANT USAGE ON TYPE %I.%I TO syncpricer_schema_owner, syncpricer_app_user', v_type.nspname, v_type.typname);
    END LOOP;
END $$;

REVOKE ALL ON SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
REVOKE ALL ON ALL TABLES IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;

DO $$
DECLARE
    v_is_super boolean := false;
    v_proc RECORD;
BEGIN
    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
    FOR v_proc IN
        SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args, p.prokind
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname IN ('public', 'security_admin')
          AND (
              v_is_super
              OR pg_has_role(CURRENT_USER, p.proowner, 'USAGE')
          )
    LOOP
        EXECUTE format(
            'REVOKE ALL ON %s %I.%I(%s) FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin',
            CASE WHEN v_proc.prokind = 'p' THEN 'PROCEDURE' WHEN v_proc.prokind = 'a' THEN 'AGGREGATE' ELSE 'FUNCTION' END,
            v_proc.nspname, v_proc.proname, v_proc.args
        );
    END LOOP;
END $$;

GRANT EXECUTE ON FUNCTION public.hmac(bytea, bytea, text), public.digest(bytea, text), public.gen_random_bytes(integer) TO syncpricer_schema_owner;
GRANT USAGE ON SCHEMA public TO syncpricer_app_user, syncpricer_retention_worker, syncpricer_auth_service, syncpricer_schema_owner;
GRANT USAGE ON SCHEMA security_admin TO syncpricer_app_user, syncpricer_retention_worker, syncpricer_auth_service, syncpricer_schema_owner, syncpricer_governance_admin;
GRANT ALL ON SCHEMA public, security_admin TO syncpricer_schema_owner;

ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON ROUTINES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON TYPES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON ROUTINES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON TYPES FROM PUBLIC;

-- ============================================================================
-- 2. SECURITY_ADMIN TABLES (STA v2, TOMBSTONES, CONTEXTS, AUTH LOOKUPS, L.1)
-- ============================================================================
CREATE TABLE IF NOT EXISTS security_admin.sta_signing_keys (
    key_id text PRIMARY KEY,
    key_secret bytea NOT NULL,
    algorithm text NOT NULL DEFAULT 'sha256',
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retiring', 'retired')),
    activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    retire_after timestamptz,
    retired_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT chk_sta_key_retire_deadline CHECK (status <> 'retiring' OR retire_after IS NOT NULL)
);
ALTER TABLE security_admin.sta_signing_keys OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.sta_signing_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.sta_signing_keys FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.sta_signing_keys FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT ON TABLE security_admin.sta_signing_keys TO syncpricer_schema_owner;
DROP POLICY IF EXISTS sta_keys_owner_select ON security_admin.sta_signing_keys;
CREATE POLICY sta_keys_owner_select ON security_admin.sta_signing_keys FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service');

CREATE TABLE IF NOT EXISTS security_admin.nonce_tombstones (
    nonce text PRIMARY KEY,
    claim_id uuid UNIQUE NOT NULL,
    request_id uuid UNIQUE NOT NULL,
    key_id text NOT NULL,
    tenant_id uuid NOT NULL,
    worker_subject text NOT NULL,
    operation_class text NOT NULL CHECK (operation_class IN ('app_transaction', 'background_job', 'retention_purge')),
    granted_scopes text[] NOT NULL,
    token_hash text NOT NULL,
    secret_hash bytea NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    activated_xact_id xid8 UNIQUE,
    activated_at timestamptz
);
ALTER TABLE security_admin.nonce_tombstones OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.nonce_tombstones ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.nonce_tombstones FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.nonce_tombstones FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE ON TABLE security_admin.nonce_tombstones TO syncpricer_schema_owner;
DROP POLICY IF EXISTS tombstones_owner_select ON security_admin.nonce_tombstones;
DROP POLICY IF EXISTS tombstones_owner_insert ON security_admin.nonce_tombstones;
DROP POLICY IF EXISTS tombstones_owner_update ON security_admin.nonce_tombstones;
CREATE POLICY tombstones_owner_select ON security_admin.nonce_tombstones FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker'));
CREATE POLICY tombstones_owner_insert ON security_admin.nonce_tombstones FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER = 'syncpricer_auth_service');
CREATE POLICY tombstones_owner_update ON security_admin.nonce_tombstones FOR UPDATE TO syncpricer_schema_owner
    USING (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker'))
    WITH CHECK (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker') AND activated_xact_id IS NOT NULL);

CREATE OR REPLACE FUNCTION security_admin.fn_protect_nonce_tombstones()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
        RAISE EXCEPTION 'TOMBSTONE_DELETION_PROHIBITED: security_admin.nonce_tombstones is permanently append-only'
            USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' THEN
        IF OLD.activated_xact_id IS NOT NULL OR OLD.activated_at IS NOT NULL THEN
            RAISE EXCEPTION 'TOMBSTONE_ALREADY_ACTIVATED: Single-use activation fields are immutable once stamped'
                USING ERRCODE = '42501';
        END IF;
        IF NEW.nonce IS DISTINCT FROM OLD.nonce
           OR NEW.claim_id IS DISTINCT FROM OLD.claim_id
           OR NEW.request_id IS DISTINCT FROM OLD.request_id
           OR NEW.key_id IS DISTINCT FROM OLD.key_id
           OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
           OR NEW.worker_subject IS DISTINCT FROM OLD.worker_subject
           OR NEW.operation_class IS DISTINCT FROM OLD.operation_class
           OR NEW.granted_scopes IS DISTINCT FROM OLD.granted_scopes
           OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
           OR NEW.secret_hash IS DISTINCT FROM OLD.secret_hash
           OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
           OR NEW.consumed_at IS DISTINCT FROM OLD.consumed_at
           OR NEW.activated_xact_id IS NULL
           OR NEW.activated_at IS NULL THEN
            RAISE EXCEPTION 'TOMBSTONE_TAMPERING_PROHIBITED: Immutable tombstone claim attributes cannot be altered'
                USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.fn_protect_nonce_tombstones() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.fn_protect_nonce_tombstones() FROM PUBLIC;
DROP TRIGGER IF EXISTS trg_protect_tombstones_dml ON security_admin.nonce_tombstones;
DROP TRIGGER IF EXISTS trg_protect_tombstones_truncate ON security_admin.nonce_tombstones;
CREATE TRIGGER trg_protect_tombstones_dml BEFORE UPDATE OR DELETE ON security_admin.nonce_tombstones
    FOR EACH ROW EXECUTE FUNCTION security_admin.fn_protect_nonce_tombstones();
CREATE TRIGGER trg_protect_tombstones_truncate BEFORE TRUNCATE ON security_admin.nonce_tombstones
    FOR EACH STATEMENT EXECUTE FUNCTION security_admin.fn_protect_nonce_tombstones();

CREATE UNLOGGED TABLE IF NOT EXISTS security_admin.active_tenant_transactions (
    xact_id xid8 PRIMARY KEY,
    claim_id uuid UNIQUE NOT NULL,
    backend_pid integer NOT NULL,
    tenant_id uuid NOT NULL,
    worker_subject text NOT NULL,
    operation_class text NOT NULL CHECK (operation_class IN ('app_transaction', 'background_job', 'retention_purge')),
    granted_scopes text[] NOT NULL,
    registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL
);
ALTER TABLE security_admin.active_tenant_transactions OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_tenant_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_tenant_transactions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_tenant_transactions FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE security_admin.active_tenant_transactions TO syncpricer_schema_owner;
DROP POLICY IF EXISTS active_tx_owner_select ON security_admin.active_tenant_transactions;
DROP POLICY IF EXISTS active_tx_owner_insert ON security_admin.active_tenant_transactions;
DROP POLICY IF EXISTS active_tx_owner_update_lock ON security_admin.active_tenant_transactions;
DROP POLICY IF EXISTS active_tx_owner_delete ON security_admin.active_tenant_transactions;
CREATE POLICY active_tx_owner_select ON security_admin.active_tenant_transactions FOR SELECT TO syncpricer_schema_owner
    USING (xact_id = pg_current_xact_id_if_assigned() OR (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0));
CREATE POLICY active_tx_owner_insert ON security_admin.active_tenant_transactions FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker') AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY active_tx_owner_update_lock ON security_admin.active_tenant_transactions FOR UPDATE TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0)
    WITH CHECK (false);
CREATE POLICY active_tx_owner_delete ON security_admin.active_tenant_transactions FOR DELETE TO syncpricer_schema_owner
    USING ((SESSION_USER = 'syncpricer_app_user' AND xact_id = pg_current_xact_id_if_assigned()) OR (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0));

CREATE UNLOGGED TABLE IF NOT EXISTS security_admin.active_auth_lookups (
    xact_id xid8 PRIMARY KEY,
    backend_pid integer NOT NULL,
    normalized_email text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_auth_lookups OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_auth_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_auth_lookups FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_auth_lookups FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, DELETE ON TABLE security_admin.active_auth_lookups TO syncpricer_schema_owner;
DROP POLICY IF EXISTS auth_lookup_owner_select ON security_admin.active_auth_lookups;
DROP POLICY IF EXISTS auth_lookup_owner_insert ON security_admin.active_auth_lookups;
DROP POLICY IF EXISTS auth_lookup_owner_delete ON security_admin.active_auth_lookups;
CREATE POLICY auth_lookup_owner_select ON security_admin.active_auth_lookups FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY auth_lookup_owner_insert ON security_admin.active_auth_lookups FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY auth_lookup_owner_delete ON security_admin.active_auth_lookups FOR DELETE TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());

-- Decision L.1 Approved: Transaction- and PID-bound governance approval tracker
CREATE UNLOGGED TABLE IF NOT EXISTS security_admin.active_retention_approvals (
    xact_id xid8 PRIMARY KEY,
    pg_backend_pid integer NOT NULL,
    tenant_id uuid NOT NULL,
    governance_actor text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_retention_approvals OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_retention_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_retention_approvals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_retention_approvals FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE security_admin.active_retention_approvals TO syncpricer_schema_owner;
DROP POLICY IF EXISTS active_retention_approvals_owner_select ON security_admin.active_retention_approvals;
DROP POLICY IF EXISTS active_retention_approvals_owner_insert ON security_admin.active_retention_approvals;
DROP POLICY IF EXISTS active_retention_approvals_owner_update ON security_admin.active_retention_approvals;
DROP POLICY IF EXISTS active_retention_approvals_owner_delete ON security_admin.active_retention_approvals;
CREATE POLICY active_retention_approvals_owner_select ON security_admin.active_retention_approvals FOR SELECT TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id_if_assigned()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_insert ON security_admin.active_retention_approvals FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id_if_assigned()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_update ON security_admin.active_retention_approvals FOR UPDATE TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id_if_assigned()
        AND pg_backend_pid = pg_backend_pid()
    )
    WITH CHECK (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id_if_assigned()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_delete ON security_admin.active_retention_approvals FOR DELETE TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id_if_assigned()
        AND pg_backend_pid = pg_backend_pid()
    );

-- ============================================================================
-- 3. CORE HELPER FUNCTIONS, CRYPTO, AUTH LOOKUP & STA v2 LIFECYCLE
-- ============================================================================
CREATE OR REPLACE FUNCTION security_admin.constant_time_bytea_equals(p_a bytea, p_b bytea)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE STRICT
SET search_path = pg_catalog
AS $$
DECLARE
    v_len integer;
    v_diff integer := 0;
    i integer;
BEGIN
    v_len := octet_length(p_a);
    IF v_len <> octet_length(p_b) THEN
        RETURN false;
    END IF;
    FOR i IN 0 .. (v_len - 1) LOOP
        v_diff := v_diff | (get_byte(p_a, i) # get_byte(p_b, i));
    END LOOP;
    RETURN v_diff = 0;
END;
$$;
ALTER FUNCTION security_admin.constant_time_bytea_equals(bytea, bytea) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.constant_time_bytea_equals(bytea, bytea) FROM PUBLIC;

CREATE OR REPLACE FUNCTION security_admin.get_current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT tenant_id
    FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND operation_class IN ('app_transaction', 'background_job')
      AND expires_at >= clock_timestamp();
$$;
ALTER FUNCTION security_admin.get_current_tenant_id() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_current_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_current_tenant_id() TO syncpricer_app_user, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.has_current_scope(p_scope text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM security_admin.active_tenant_transactions
        WHERE xact_id = pg_current_xact_id_if_assigned()
          AND operation_class IN ('app_transaction', 'background_job')
          AND expires_at >= clock_timestamp()
          AND p_scope = ANY(granted_scopes)
    );
$$;
ALTER FUNCTION security_admin.has_current_scope(text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.has_current_scope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.has_current_scope(text) TO syncpricer_app_user, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.get_retention_purge_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT tenant_id
    FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND operation_class = 'retention_purge'
      AND 'retention:purge' = ANY(granted_scopes)
      AND expires_at >= clock_timestamp();
$$;
ALTER FUNCTION security_admin.get_retention_purge_tenant_id() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_retention_purge_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_retention_purge_tenant_id() TO syncpricer_retention_worker, syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.get_auth_lookup_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
    SELECT normalized_email
    FROM security_admin.active_auth_lookups
    WHERE xact_id = pg_current_xact_id_if_assigned()
      AND SESSION_USER = 'syncpricer_auth_service';
$$;
ALTER FUNCTION security_admin.get_auth_lookup_email() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.get_auth_lookup_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.get_auth_lookup_email() TO syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.authenticate_user_lookup(p_email text)
RETURNS TABLE (
    out_user_id uuid,
    out_email text,
    out_password_hash text,
    out_is_email_verified boolean,
    out_memberships jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_norm_email text;
    v_xact xid8;
    v_user RECORD;
    v_memberships jsonb;
BEGIN
    IF SESSION_USER <> 'syncpricer_auth_service' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot perform authentication lookup', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_email IS NULL OR btrim(p_email) = '' THEN
        RAISE EXCEPTION 'AUTH_INVALID_EMAIL' USING ERRCODE = '22023';
    END IF;

    v_norm_email := lower(btrim(p_email));
    v_xact := pg_current_xact_id();

    INSERT INTO security_admin.active_auth_lookups (xact_id, backend_pid, normalized_email)
    VALUES (v_xact, pg_backend_pid(), v_norm_email)
    ON CONFLICT (xact_id) DO UPDATE SET normalized_email = EXCLUDED.normalized_email;

    SELECT u.id, u.email::text, u.password_hash::text, COALESCE(u.is_email_verified, false) AS is_email_verified
    INTO v_user
    FROM public.users u
    WHERE lower(u.email) = v_norm_email;

    IF FOUND THEN
        SELECT COALESCE(
            jsonb_agg(jsonb_build_object('tenant_id', tm.tenant_id, 'role', tm.role::text) ORDER BY tm.tenant_id),
            '[]'::jsonb
        )
        INTO v_memberships
        FROM public.tenant_memberships tm
        WHERE tm.user_id = v_user.id AND tm.is_active = true;
    END IF;

    DELETE FROM security_admin.active_auth_lookups WHERE xact_id = v_xact;

    IF v_user.id IS NOT NULL THEN
        RETURN QUERY SELECT v_user.id, v_user.email, v_user.password_hash, v_user.is_email_verified, v_memberships;
    END IF;
END;
$$;
ALTER FUNCTION security_admin.authenticate_user_lookup(text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.authenticate_user_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.authenticate_user_lookup(text) TO syncpricer_auth_service;

CREATE OR REPLACE FUNCTION security_admin.consume_sta_token(
    p_sta_token text,
    p_request_id uuid
)
RETURNS TABLE (
    out_claim_id uuid,
    out_tenant_id uuid,
    out_scope text,
    out_authorization_secret bytea,
    out_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_parts text[];
    v_prefix text;
    v_version text;
    v_key_id text;
    v_tenant_id uuid;
    v_subject text;
    v_cluster text;
    v_db_name text;
    v_op_class text;
    v_scope_csv text;
    v_scopes text[];
    v_issued_at bigint;
    v_expires_at bigint;
    v_nonce text;
    v_received_sig text;
    v_payload text;
    v_key_rec RECORD;
    v_computed_sig bytea;
    v_received_sig_bytes bytea;
    v_claim_id uuid;
    v_auth_secret bytea;
    v_secret_hash bytea;
    v_token_hash text;
    v_constraint text;
    v_allowed_scopes text[] := ARRAY[
        'tenant:read', 'user:read', 'user:admin',
        'product:read', 'product:create', 'price:write', 'stock:write', 'product:update', 'product:delete',
        'store:read', 'store:write', 'mapping:read', 'mapping:manage',
        'competitor:read', 'competitor:write', 'job:read', 'job:manage',
        'audit:read', 'audit:write', 'retention:read', 'retention:admin', 'retention:purge'
    ];
    i integer;
BEGIN
    IF SESSION_USER <> 'syncpricer_auth_service' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % is not authorized to consume STA tokens', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_sta_token IS NULL OR p_request_id IS NULL THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Token and request_id are required' USING ERRCODE = '22023';
    END IF;
    IF p_sta_token ~ '[[:cntrl:][:space:]]' THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Control characters or whitespace prohibited' USING ERRCODE = '22023';
    END IF;

    v_parts := string_to_array(p_sta_token, '|');
    IF array_length(v_parts, 1) IS DISTINCT FROM 13 THEN
        RAISE EXCEPTION 'STA_MALFORMED_ENVELOPE: Expected 13 pipe-delimited fields' USING ERRCODE = '22023';
    END IF;

    v_prefix       := v_parts[1];
    v_version      := v_parts[2];
    v_key_id       := v_parts[3];
    v_subject      := v_parts[5];
    v_cluster      := v_parts[6];
    v_db_name      := v_parts[7];
    v_op_class     := v_parts[8];
    v_scope_csv    := v_parts[9];
    v_nonce        := v_parts[12];
    v_received_sig := v_parts[13];

    IF v_prefix <> 'STA' OR v_version <> 'v2' THEN
        RAISE EXCEPTION 'STA_UNSUPPORTED_VERSION: Expected STA|v2' USING ERRCODE = '22023';
    END IF;
    IF v_key_id !~ '^[a-zA-Z0-9_-]{3,64}$' THEN
        RAISE EXCEPTION 'STA_MALFORMED_KEY_ID' USING ERRCODE = '22023';
    END IF;
    IF v_parts[4] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_TENANT_UUID' USING ERRCODE = '22023';
    END IF;
    v_tenant_id := v_parts[4]::uuid;
    IF v_subject !~ '^[a-zA-Z0-9_.:@-]{1,128}$' THEN
        RAISE EXCEPTION 'STA_INVALID_SUBJECT' USING ERRCODE = '22023';
    END IF;
    IF v_cluster !~ '^[a-zA-Z0-9._-]{1,64}$' THEN
        RAISE EXCEPTION 'STA_INVALID_CLUSTER_FIELD' USING ERRCODE = '22023';
    END IF;
    IF v_db_name !~ '^[a-zA-Z0-9_-]{1,63}$' THEN
        RAISE EXCEPTION 'STA_INVALID_DATABASE_FIELD' USING ERRCODE = '22023';
    END IF;
    IF v_nonce !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_NONCE' USING ERRCODE = '22023';
    END IF;
    IF v_parts[10] !~ '^[1-9][0-9]{8,12}$' OR v_parts[11] !~ '^[1-9][0-9]{8,12}$' THEN
        RAISE EXCEPTION 'STA_INVALID_TIMESTAMPS' USING ERRCODE = '22023';
    END IF;
    v_issued_at := v_parts[10]::bigint;
    v_expires_at := v_parts[11]::bigint;
    IF v_expires_at <= v_issued_at OR (v_expires_at - v_issued_at) > 300 THEN
        RAISE EXCEPTION 'STA_INVALID_TTL_BOUNDS' USING ERRCODE = '22023';
    END IF;
    IF v_received_sig !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'STA_MALFORMED_SIGNATURE' USING ERRCODE = '28000';
    END IF;

    v_payload := substring(p_sta_token FROM 1 FOR (char_length(p_sta_token) - 65));

    IF v_scope_csv IS NULL OR v_scope_csv = '' THEN
        RAISE EXCEPTION 'STA_EMPTY_SCOPE' USING ERRCODE = '22023';
    END IF;
    v_scopes := string_to_array(v_scope_csv, ',');
    FOR i IN 1 .. array_length(v_scopes, 1) LOOP
        IF NOT (v_scopes[i] = ANY(v_allowed_scopes)) THEN
            RAISE EXCEPTION 'STA_PROHIBITED_SCOPE: %', v_scopes[i] USING ERRCODE = '42501';
        END IF;
        IF i > 1 AND NOT (convert_to(v_scopes[i-1], 'UTF8') < convert_to(v_scopes[i], 'UTF8')) THEN
            RAISE EXCEPTION 'STA_NON_CANONICAL_SCOPE: Scopes must be strictly sorted and deduplicated' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    IF v_op_class = 'retention_purge' THEN
        IF v_scopes <> ARRAY['retention:purge'] THEN
            RAISE EXCEPTION 'STA_SCOPE_CLASS_MISMATCH: retention_purge may only hold retention:purge' USING ERRCODE = '42501';
        END IF;
    ELSIF v_op_class IN ('app_transaction', 'background_job') THEN
        IF 'retention:purge' = ANY(v_scopes) THEN
            RAISE EXCEPTION 'STA_SCOPE_CLASS_MISMATCH: operational tokens cannot carry retention:purge' USING ERRCODE = '42501';
        END IF;
    ELSE
        RAISE EXCEPTION 'STA_INVALID_OP_CLASS: %', v_op_class USING ERRCODE = '22023';
    END IF;

    SELECT key_secret, status, activated_at, retire_after INTO v_key_rec
    FROM security_admin.sta_signing_keys
    WHERE key_id = v_key_id;

    IF NOT FOUND
       OR v_key_rec.activated_at IS NULL
       OR v_key_rec.activated_at > clock_timestamp()
       OR NOT (
           v_key_rec.status = 'active'
           OR (
               v_key_rec.status = 'retiring'
               AND v_key_rec.retire_after IS NOT NULL
               AND clock_timestamp() <= v_key_rec.retire_after
           )
       ) THEN
        RAISE EXCEPTION 'UNKNOWN_OR_INACTIVE_AUTH_KEY: %', v_key_id USING ERRCODE = '28000';
    END IF;

    v_computed_sig := public.hmac(convert_to(v_payload, 'UTF8'), v_key_rec.key_secret, 'sha256');
    v_received_sig_bytes := decode(v_received_sig, 'hex');
    IF NOT security_admin.constant_time_bytea_equals(v_computed_sig, v_received_sig_bytes) THEN
        RAISE EXCEPTION 'INVALID_STA_SIGNATURE' USING ERRCODE = '28000';
    END IF;

    IF v_cluster <> 'sp-db-cluster-primary' THEN
        RAISE EXCEPTION 'TARGET_CLUSTER_MISMATCH: %', v_cluster USING ERRCODE = '28000';
    END IF;
    IF v_db_name <> current_database() THEN
        RAISE EXCEPTION 'TARGET_DATABASE_MISMATCH: % <> %', v_db_name, current_database() USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() < (to_timestamp(v_issued_at) - INTERVAL '5 seconds') THEN
        RAISE EXCEPTION 'STA_CLOCK_SKEW_FUTURE' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > (to_timestamp(v_issued_at) + INTERVAL '305 seconds') THEN
        RAISE EXCEPTION 'STA_MAX_AGE_EXCEEDED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > (to_timestamp(v_expires_at) + INTERVAL '5 seconds') THEN
        RAISE EXCEPTION 'STA_TOKEN_EXPIRED' USING ERRCODE = '28000';
    END IF;

    v_claim_id := gen_random_uuid();
    v_auth_secret := public.gen_random_bytes(32);
    v_secret_hash := public.digest(v_auth_secret, 'sha256');
    v_token_hash := encode(public.digest(convert_to(p_sta_token, 'UTF8'), 'sha256'), 'hex');

    BEGIN
        INSERT INTO security_admin.nonce_tombstones (
            nonce, claim_id, request_id, key_id, tenant_id, worker_subject,
            operation_class, granted_scopes, token_hash, secret_hash, expires_at
        ) VALUES (
            v_nonce, v_claim_id, p_request_id, v_key_id, v_tenant_id, v_subject,
            v_op_class, v_scopes, v_token_hash, v_secret_hash, to_timestamp(v_expires_at)
        );
    EXCEPTION WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
        IF v_constraint LIKE '%request_id%' THEN
            RAISE EXCEPTION 'STA_REQUEST_ID_ALREADY_USED' USING ERRCODE = '23505';
        ELSE
            RAISE EXCEPTION 'STA_NONCE_ALREADY_CONSUMED' USING ERRCODE = '23505';
        END IF;
    END;

    RETURN QUERY SELECT v_claim_id, v_tenant_id, v_scope_csv, v_auth_secret, to_timestamp(v_expires_at);
END;
$$;
ALTER FUNCTION security_admin.consume_sta_token(text, uuid) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.consume_sta_token(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.consume_sta_token(text, uuid) TO syncpricer_auth_service;

CREATE OR REPLACE FUNCTION security_admin.activate_tenant_context(
    p_claim_id uuid,
    p_authorization_secret bytea,
    p_required_scope text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_rec RECORD;
    v_current_xact xid8;
    v_secret_digest bytea;
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot activate tenant context', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_claim_id IS NULL OR p_authorization_secret IS NULL THEN
        RAISE EXCEPTION 'STA_INVALID_ACTIVATION_PARAMS' USING ERRCODE = '22023';
    END IF;

    v_current_xact := pg_current_xact_id();
    IF EXISTS (SELECT 1 FROM security_admin.active_tenant_transactions WHERE xact_id = v_current_xact) THEN
        RAISE EXCEPTION 'TENANT_SWITCHING_PROHIBITED' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_rec
    FROM security_admin.nonce_tombstones
    WHERE claim_id = p_claim_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'STA_CLAIM_NOT_FOUND' USING ERRCODE = '28000';
    END IF;
    IF v_rec.activated_xact_id IS NOT NULL THEN
        RAISE EXCEPTION 'STA_CLAIM_ALREADY_ACTIVATED' USING ERRCODE = '28000';
    END IF;
    IF v_rec.operation_class NOT IN ('app_transaction', 'background_job') THEN
        RAISE EXCEPTION 'STA_ROLE_OPERATION_MISMATCH' USING ERRCODE = '42501';
    END IF;
    IF array_length(v_rec.granted_scopes, 1) IS NULL OR array_length(v_rec.granted_scopes, 1) < 1 THEN
        RAISE EXCEPTION 'STA_EMPTY_SCOPE' USING ERRCODE = '22023';
    END IF;
    IF p_required_scope IS NOT NULL AND NOT (p_required_scope = ANY(v_rec.granted_scopes)) THEN
        RAISE EXCEPTION 'STA_MISSING_REQUIRED_SCOPE: Claim lacks required scope %', p_required_scope
            USING ERRCODE = '42501';
    END IF;

    v_secret_digest := public.digest(p_authorization_secret, 'sha256');
    IF NOT security_admin.constant_time_bytea_equals(v_secret_digest, v_rec.secret_hash) THEN
        RAISE EXCEPTION 'STA_PROOF_FAILED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > v_rec.expires_at THEN
        RAISE EXCEPTION 'STA_CLAIM_EXPIRED' USING ERRCODE = '28000';
    END IF;

    UPDATE security_admin.nonce_tombstones
    SET activated_xact_id = v_current_xact,
        activated_at = clock_timestamp()
    WHERE claim_id = p_claim_id;

    INSERT INTO security_admin.active_tenant_transactions (
        xact_id, claim_id, backend_pid, tenant_id, worker_subject, operation_class, granted_scopes, expires_at
    ) VALUES (
        v_current_xact, v_rec.claim_id, pg_backend_pid(), v_rec.tenant_id, v_rec.worker_subject,
        v_rec.operation_class, v_rec.granted_scopes, v_rec.expires_at
    );

    RETURN true;
END;
$$;
ALTER FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.activate_tenant_context(uuid, bytea, text) TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.end_tenant_transaction()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
BEGIN
    DELETE FROM security_admin.active_tenant_transactions
    WHERE xact_id = pg_current_xact_id_if_assigned();
END;
$$;
ALTER FUNCTION security_admin.end_tenant_transaction() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.end_tenant_transaction() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.end_tenant_transaction() TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.prune_abandoned_tenant_contexts()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
DECLARE
    v_pruned integer := 0;
BEGIN
    IF SESSION_USER <> 'syncpricer_retention_worker' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Unauthorized caller %', SESSION_USER USING ERRCODE = '42501';
    END IF;
    IF current_setting('max_prepared_transactions')::integer <> 0 THEN
        RAISE EXCEPTION 'PREPARED_TRANSACTIONS_ENABLED: Unsafe configuration, aborting pruning' USING ERRCODE = '55000';
    END IF;

    WITH dead AS (
        SELECT att.xact_id
        FROM security_admin.active_tenant_transactions att
        LEFT JOIN pg_stat_activity psa ON att.backend_pid = psa.pid
        WHERE (
            pg_xact_status(att.xact_id) IN ('committed', 'aborted')
            OR (
                pg_xact_status(att.xact_id) IS NULL
                AND psa.pid IS NULL
                AND att.registered_at < (clock_timestamp() - INTERVAL '24 hours')
            )
        )
        FOR UPDATE OF att SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM security_admin.active_tenant_transactions att
        USING dead d
        WHERE att.xact_id = d.xact_id
        RETURNING att.xact_id
    )
    SELECT count(*) INTO v_pruned FROM deleted;
    RETURN v_pruned;
END;
$$;
ALTER FUNCTION security_admin.prune_abandoned_tenant_contexts() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.prune_abandoned_tenant_contexts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.prune_abandoned_tenant_contexts() TO syncpricer_retention_worker;

-- ============================================================================
-- 4. UPGRADE ALL 16 EXISTING STAGE 1-3.2 TABLES + ADD 7 PHASE 3.3 TABLES
-- ============================================================================

-- Helper sweep: drop all legacy FOR ALL GUC policies from the 16 existing tables
DO $$
DECLARE
    p RECORD;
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

-- 4.1 public.tenants (Existing; enable FORCE RLS)
ALTER TABLE public.tenants OWNER TO syncpricer_schema_owner;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenants FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT ON public.tenants TO syncpricer_app_user, syncpricer_schema_owner;
CREATE POLICY tenants_select_app ON public.tenants FOR SELECT TO syncpricer_app_user
    USING (id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('tenant:read'));

-- 4.2 public.users (Existing; column-level SELECT excludes password_hash; FORCE RLS)
ALTER TABLE public.users OWNER TO syncpricer_schema_owner;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.users FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT (id, email, first_name, last_name, phone, is_email_verified, created_at, updated_at) ON public.users TO syncpricer_app_user;
GRANT SELECT, INSERT, UPDATE ON public.users TO syncpricer_schema_owner;

-- 4.3 public.tenant_memberships (Existing with membership_role ENUM; enable FORCE RLS)
ALTER TABLE public.tenant_memberships OWNER TO syncpricer_schema_owner;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenant_memberships FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_memberships TO syncpricer_app_user, syncpricer_schema_owner;

CREATE POLICY users_tenant_members_select ON public.users FOR SELECT TO syncpricer_app_user
    USING (
        security_admin.has_current_scope('user:read')
        AND EXISTS (
            SELECT 1 FROM public.tenant_memberships tm
            WHERE tm.user_id = users.id
              AND tm.tenant_id = security_admin.get_current_tenant_id()
              AND tm.is_active = true
        )
    );
CREATE POLICY users_auth_lookup_owner ON public.users FOR SELECT TO syncpricer_schema_owner
    USING (lower(email) = security_admin.get_auth_lookup_email());

CREATE POLICY memberships_select ON public.tenant_memberships FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:read'));
CREATE POLICY memberships_insert ON public.tenant_memberships FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_update ON public.tenant_memberships FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_delete ON public.tenant_memberships FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY memberships_auth_lookup_owner ON public.tenant_memberships FOR SELECT TO syncpricer_schema_owner
    USING (user_id IN (SELECT u.id FROM public.users u WHERE lower(u.email) = security_admin.get_auth_lookup_email()));

-- 4.4 public.stores (Existing; Decision E.2 soft delete deleted_at)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_stores_tenant_id') THEN
        ALTER TABLE public.stores ADD CONSTRAINT uq_stores_tenant_id UNIQUE (tenant_id, id);
    END IF;
END $$;
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_stores_tenant_active_not_deleted ON public.stores (tenant_id, id) WHERE deleted_at IS NULL;
ALTER TABLE public.stores OWNER TO syncpricer_schema_owner;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.stores FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stores TO syncpricer_app_user;
CREATE POLICY stores_select ON public.stores FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:read'));
CREATE POLICY stores_insert ON public.stores FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));
CREATE POLICY stores_update ON public.stores FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));
CREATE POLICY stores_delete ON public.stores FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));

-- 4.5 public.product_categories & public.product_brands (Upgraded Stage 1 tables)
ALTER TABLE public.product_categories OWNER TO syncpricer_schema_owner;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_categories FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_categories TO syncpricer_app_user;
CREATE POLICY categories_select ON public.product_categories FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:read'));
CREATE POLICY categories_insert ON public.product_categories FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:create'));
CREATE POLICY categories_update ON public.product_categories FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:update'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:update'));
CREATE POLICY categories_delete ON public.product_categories FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:delete'));

ALTER TABLE public.product_brands OWNER TO syncpricer_schema_owner;
ALTER TABLE public.product_brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_brands FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_brands FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_brands TO syncpricer_app_user;
CREATE POLICY brands_select ON public.product_brands FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:read'));
CREATE POLICY brands_insert ON public.product_brands FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:create'));
CREATE POLICY brands_update ON public.product_brands FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:update'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:update'));
CREATE POLICY brands_delete ON public.product_brands FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:delete'));

-- 4.6 public.products (Reconcile retail_price DEFAULT 0.00 + value-based INSERT/UPDATE scope trigger)
ALTER TABLE public.products ALTER COLUMN retail_price SET DEFAULT 0.00;
ALTER TABLE public.products ALTER COLUMN cost_price SET DEFAULT 0.00;
ALTER TABLE public.products ALTER COLUMN currency SET DEFAULT 'USD';
ALTER TABLE public.products ALTER COLUMN stock_quantity SET DEFAULT 0;
ALTER TABLE public.products ALTER COLUMN stock_status SET DEFAULT 'in_stock';
ALTER TABLE public.products OWNER TO syncpricer_schema_owner;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.products FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, DELETE ON public.products TO syncpricer_app_user;
GRANT UPDATE (
    retail_price, cost_price, compare_at_price, currency,
    stock_quantity, stock_status,
    name, slug, brand_id, category_id, short_description, description,
    specifications, image_url, custom_fields, is_active, updated_at
) ON public.products TO syncpricer_app_user;

CREATE OR REPLACE FUNCTION security_admin.enforce_product_column_scopes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT security_admin.has_current_scope('product:create') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Product creation requires product:create' USING ERRCODE = '42501';
        END IF;
        IF (NEW.retail_price IS DISTINCT FROM 0.00
            OR NEW.cost_price IS DISTINCT FROM 0.00
            OR NEW.compare_at_price IS NOT NULL
            OR NEW.currency IS DISTINCT FROM 'USD')
           AND NOT security_admin.has_current_scope('price:write') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Price column initialization requires price:write' USING ERRCODE = '42501';
        END IF;
        IF (NEW.stock_quantity IS DISTINCT FROM 0
            OR NEW.stock_status IS DISTINCT FROM 'in_stock')
           AND NOT security_admin.has_current_scope('stock:write') THEN
            RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Stock column initialization requires stock:write' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.sku IS DISTINCT FROM OLD.sku OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'IMMUTABLE_COLUMN_MODIFICATION_PROHIBITED' USING ERRCODE = '42501';
    END IF;
    IF (NEW.retail_price IS DISTINCT FROM OLD.retail_price
        OR NEW.cost_price IS DISTINCT FROM OLD.cost_price
        OR NEW.compare_at_price IS DISTINCT FROM OLD.compare_at_price
        OR NEW.currency IS DISTINCT FROM OLD.currency)
       AND NOT security_admin.has_current_scope('price:write') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Price column mutation requires price:write' USING ERRCODE = '42501';
    END IF;
    IF (NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity
        OR NEW.stock_status IS DISTINCT FROM OLD.stock_status)
       AND NOT security_admin.has_current_scope('stock:write') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Stock column mutation requires stock:write' USING ERRCODE = '42501';
    END IF;
    IF (NEW.name IS DISTINCT FROM OLD.name
        OR NEW.slug IS DISTINCT FROM OLD.slug
        OR NEW.brand_id IS DISTINCT FROM OLD.brand_id
        OR NEW.category_id IS DISTINCT FROM OLD.category_id
        OR NEW.short_description IS DISTINCT FROM OLD.short_description
        OR NEW.description IS DISTINCT FROM OLD.description
        OR NEW.specifications IS DISTINCT FROM OLD.specifications
        OR NEW.image_url IS DISTINCT FROM OLD.image_url
        OR NEW.custom_fields IS DISTINCT FROM OLD.custom_fields
        OR NEW.is_active IS DISTINCT FROM OLD.is_active)
       AND NOT security_admin.has_current_scope('product:update') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Product metadata mutation requires product:update' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.enforce_product_column_scopes() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.enforce_product_column_scopes() FROM PUBLIC;
DROP TRIGGER IF EXISTS trg_enforce_product_column_scopes ON public.products;
CREATE TRIGGER trg_enforce_product_column_scopes BEFORE INSERT OR UPDATE ON public.products
    FOR EACH ROW EXECUTE FUNCTION security_admin.enforce_product_column_scopes();

CREATE POLICY products_select ON public.products FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:read'));
CREATE POLICY products_insert ON public.products FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:create'));
CREATE POLICY products_update ON public.products FOR UPDATE TO syncpricer_app_user
    USING (
        tenant_id = security_admin.get_current_tenant_id()
        AND (
            security_admin.has_current_scope('price:write')
            OR security_admin.has_current_scope('stock:write')
            OR security_admin.has_current_scope('product:update')
        )
    )
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id());
CREATE POLICY products_delete ON public.products FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:delete'));

-- 4.7 Remaining 7 existing Stage 1-3.2 operational/integration tables
ALTER TABLE public.import_batches OWNER TO syncpricer_schema_owner;
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batches FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_batches FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_batches TO syncpricer_app_user;
CREATE POLICY import_batches_select ON public.import_batches FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('product:read')));
CREATE POLICY import_batches_insert ON public.import_batches FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:manage') OR security_admin.has_current_scope('product:create') OR security_admin.has_current_scope('price:write') OR security_admin.has_current_scope('stock:write') OR security_admin.has_current_scope('product:update')));
CREATE POLICY import_batches_update ON public.import_batches FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY import_batches_delete ON public.import_batches FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));

ALTER TABLE public.import_batch_rows OWNER TO syncpricer_schema_owner;
ALTER TABLE public.import_batch_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batch_rows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_batch_rows FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_batch_rows TO syncpricer_app_user;
CREATE POLICY import_rows_select ON public.import_batch_rows FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('product:read')));
CREATE POLICY import_rows_insert ON public.import_batch_rows FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:manage') OR security_admin.has_current_scope('product:create') OR security_admin.has_current_scope('price:write') OR security_admin.has_current_scope('stock:write') OR security_admin.has_current_scope('product:update')));
CREATE POLICY import_rows_update ON public.import_batch_rows FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY import_rows_delete ON public.import_batch_rows FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));

ALTER TABLE public.import_snapshots OWNER TO syncpricer_schema_owner;
ALTER TABLE public.import_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_snapshots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_snapshots FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE ON public.import_snapshots TO syncpricer_app_user;
CREATE POLICY import_snapshots_select ON public.import_snapshots FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('product:read')));
CREATE POLICY import_snapshots_insert ON public.import_snapshots FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:manage') OR security_admin.has_current_scope('price:write') OR security_admin.has_current_scope('stock:write') OR security_admin.has_current_scope('product:update')));
CREATE POLICY import_snapshots_update ON public.import_snapshots FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));

ALTER TABLE public.api_keys OWNER TO syncpricer_schema_owner;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_keys FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_keys TO syncpricer_app_user;
CREATE POLICY api_keys_select ON public.api_keys FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY api_keys_insert ON public.api_keys FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY api_keys_update ON public.api_keys FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));
CREATE POLICY api_keys_delete ON public.api_keys FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('user:admin'));

ALTER TABLE public.product_store_mappings OWNER TO syncpricer_schema_owner;
ALTER TABLE public.product_store_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_store_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_store_mappings FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_store_mappings TO syncpricer_app_user;
CREATE POLICY product_store_mappings_select ON public.product_store_mappings FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('mapping:read') OR security_admin.has_current_scope('store:read')));
CREATE POLICY product_store_mappings_insert ON public.product_store_mappings FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('mapping:manage') OR security_admin.has_current_scope('store:write')));
CREATE POLICY product_store_mappings_update ON public.product_store_mappings FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('mapping:manage') OR security_admin.has_current_scope('store:write')))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('mapping:manage') OR security_admin.has_current_scope('store:write')));
CREATE POLICY product_store_mappings_delete ON public.product_store_mappings FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('mapping:manage') OR security_admin.has_current_scope('store:write')));

ALTER TABLE public.webhook_subscriptions OWNER TO syncpricer_schema_owner;
ALTER TABLE public.webhook_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_subscriptions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_subscriptions FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.webhook_subscriptions TO syncpricer_app_user;
CREATE POLICY webhook_subs_select ON public.webhook_subscriptions FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:read'));
CREATE POLICY webhook_subs_insert ON public.webhook_subscriptions FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));
CREATE POLICY webhook_subs_update ON public.webhook_subscriptions FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));
CREATE POLICY webhook_subs_delete ON public.webhook_subscriptions FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('store:write'));

ALTER TABLE public.webhook_deliveries OWNER TO syncpricer_schema_owner;
ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_deliveries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_deliveries FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE ON public.webhook_deliveries TO syncpricer_app_user;
CREATE POLICY webhook_deliveries_select ON public.webhook_deliveries FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('store:read')));
CREATE POLICY webhook_deliveries_insert ON public.webhook_deliveries FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:manage') OR security_admin.has_current_scope('store:write')));
CREATE POLICY webhook_deliveries_update ON public.webhook_deliveries FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:manage') OR security_admin.has_current_scope('store:write')))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:manage') OR security_admin.has_current_scope('store:write')));

-- 4.8 public.store_field_mappings (Existing Stage 3.2 table)
ALTER TABLE public.store_field_mappings OWNER TO syncpricer_schema_owner;
ALTER TABLE public.store_field_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_field_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_field_mappings FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_field_mappings TO syncpricer_app_user;
CREATE POLICY mappings_select ON public.store_field_mappings FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:read'));
CREATE POLICY mappings_insert ON public.store_field_mappings FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));
CREATE POLICY mappings_update ON public.store_field_mappings FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));
CREATE POLICY mappings_delete ON public.store_field_mappings FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('mapping:manage'));

-- 4.9 public.audit_logs (Existing Stage 1 table; non-destructive additive reconciliation)
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS event_type text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS payload jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS is_legal_hold boolean NOT NULL DEFAULT false;
ALTER TABLE public.audit_logs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT ON public.audit_logs TO syncpricer_app_user;
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:read'));
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:write'));

-- 4.10 New Phase 3.3 Tables (6 Core + Decision A.1 store_endpoint_configurations)
CREATE TABLE IF NOT EXISTS public.store_endpoint_configurations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    store_id uuid NOT NULL,
    operation_type varchar(50) NOT NULL CHECK (operation_type IN ('catalog_fetch', 'price_push', 'inventory_push', 'product_push', 'health_check')),
    http_method varchar(10) NOT NULL CHECK (http_method IN ('GET', 'POST', 'PUT', 'PATCH')),
    url_template varchar(1000) NOT NULL,
    headers_encrypted bytea,
    payload_template jsonb,
    pagination_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    version integer NOT NULL DEFAULT 1,
    is_active boolean NOT NULL DEFAULT true,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT fk_store_endpoint_configs_store_tenant
        FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE CASCADE,
    UNIQUE (store_id, operation_type, version)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_endpoint_configs_single_active
    ON public.store_endpoint_configurations (tenant_id, store_id, operation_type)
    WHERE is_active = true AND deleted_at IS NULL;
ALTER TABLE public.store_endpoint_configurations OWNER TO syncpricer_schema_owner;
ALTER TABLE public.store_endpoint_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_endpoint_configurations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_endpoint_configurations FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_endpoint_configurations TO syncpricer_app_user;
CREATE POLICY endpoint_configs_select ON public.store_endpoint_configurations FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('store:read') OR security_admin.has_current_scope('mapping:read')));
CREATE POLICY endpoint_configs_insert ON public.store_endpoint_configurations FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('store:write') OR security_admin.has_current_scope('mapping:manage')));
CREATE POLICY endpoint_configs_update ON public.store_endpoint_configurations FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('store:write') OR security_admin.has_current_scope('mapping:manage')))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('store:write') OR security_admin.has_current_scope('mapping:manage')));
CREATE POLICY endpoint_configs_delete ON public.store_endpoint_configurations FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('store:write') OR security_admin.has_current_scope('mapping:manage')));

CREATE TABLE IF NOT EXISTS public.price_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    old_price numeric(15,2) NOT NULL,
    new_price numeric(15,2) NOT NULL,
    is_legal_hold boolean NOT NULL DEFAULT false,
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.price_history OWNER TO syncpricer_schema_owner;
ALTER TABLE public.price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_history FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.price_history FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT ON public.price_history TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.price_history TO syncpricer_schema_owner;
CREATE POLICY price_history_select_app ON public.price_history FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('product:read'));
CREATE POLICY price_history_insert_app ON public.price_history FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('price:write'));
CREATE POLICY price_history_purge_select_owner ON public.price_history FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY price_history_purge_update_lock_owner ON public.price_history FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY price_history_purge_delete_owner ON public.price_history FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE IF NOT EXISTS public.competitor_urls (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    url text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.competitor_urls OWNER TO syncpricer_schema_owner;
ALTER TABLE public.competitor_urls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_urls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.competitor_urls FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.competitor_urls TO syncpricer_app_user;
CREATE POLICY competitor_select ON public.competitor_urls FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:read'));
CREATE POLICY competitor_insert ON public.competitor_urls FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));
CREATE POLICY competitor_update ON public.competitor_urls FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));
CREATE POLICY competitor_delete ON public.competitor_urls FOR DELETE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('competitor:write'));

CREATE TABLE IF NOT EXISTS public.scrape_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'PENDING',
    is_legal_hold boolean NOT NULL DEFAULT false,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.scrape_jobs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.scrape_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrape_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.scrape_jobs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE ON public.scrape_jobs TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.scrape_jobs TO syncpricer_schema_owner;
CREATE POLICY scrape_jobs_select ON public.scrape_jobs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('job:manage')));
CREATE POLICY scrape_jobs_insert ON public.scrape_jobs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY scrape_jobs_update ON public.scrape_jobs FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY scrape_jobs_purge_select_owner ON public.scrape_jobs FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY scrape_jobs_purge_update_lock_owner ON public.scrape_jobs FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY scrape_jobs_purge_delete_owner ON public.scrape_jobs FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE IF NOT EXISTS public.sync_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'PENDING',
    is_legal_hold boolean NOT NULL DEFAULT false,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.sync_jobs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.sync_jobs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE ON public.sync_jobs TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.sync_jobs TO syncpricer_schema_owner;
CREATE POLICY sync_jobs_select ON public.sync_jobs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('job:manage')));
CREATE POLICY sync_jobs_insert ON public.sync_jobs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY sync_jobs_update ON public.sync_jobs FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('job:manage'));
CREATE POLICY sync_jobs_purge_select_owner ON public.sync_jobs FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);
CREATE POLICY sync_jobs_purge_update_lock_owner ON public.sync_jobs FOR UPDATE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false)
    WITH CHECK (false);
CREATE POLICY sync_jobs_purge_delete_owner ON public.sync_jobs FOR DELETE TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id() AND is_legal_hold = false);

CREATE TABLE IF NOT EXISTS public.system_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid,
    event_type text NOT NULL,
    actor_role text NOT NULL,
    worker_subject text,
    payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.system_audit_logs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.system_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_audit_logs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT INSERT ON public.system_audit_logs TO syncpricer_app_user, syncpricer_schema_owner;
CREATE POLICY system_audit_insert_app ON public.system_audit_logs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:write'));
CREATE POLICY system_audit_insert_owner ON public.system_audit_logs FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        tenant_id = security_admin.get_retention_purge_tenant_id()
        OR EXISTS (
            SELECT 1 FROM security_admin.active_retention_approvals a
            WHERE a.xact_id = pg_current_xact_id_if_assigned()
              AND a.pg_backend_pid = pg_backend_pid()
              AND a.tenant_id = system_audit_logs.tenant_id
        )
    );

CREATE OR REPLACE FUNCTION public.fn_protect_system_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    RAISE EXCEPTION 'AUDIT_IMMUTABILITY_VIOLATION: public.system_audit_logs is append-only (% prohibited)', TG_OP
        USING ERRCODE = '42501';
END;
$$;
ALTER FUNCTION public.fn_protect_system_audit_logs() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.fn_protect_system_audit_logs() FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
DROP TRIGGER IF EXISTS trg_protect_system_audit_logs ON public.system_audit_logs;
CREATE TRIGGER trg_protect_system_audit_logs
    BEFORE UPDATE OR DELETE OR TRUNCATE ON public.system_audit_logs
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.fn_protect_system_audit_logs();

CREATE TABLE IF NOT EXISTS public.retention_policies (
    tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
    operational_retention_days integer NOT NULL DEFAULT 90 CHECK (operational_retention_days >= 14),
    is_purge_authorized boolean NOT NULL DEFAULT false,
    authorized_by text,
    authorized_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT chk_retention_auth_metadata CHECK (
        (NOT is_purge_authorized AND authorized_by IS NULL AND authorized_at IS NULL)
        OR (
            is_purge_authorized
            AND authorized_by IS NOT NULL
            AND btrim(authorized_by) <> ''
            AND authorized_at IS NOT NULL
            AND authorized_at <= clock_timestamp()
        )
    )
);
ALTER TABLE public.retention_policies OWNER TO syncpricer_schema_owner;
ALTER TABLE public.retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retention_policies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.retention_policies FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT ON public.retention_policies TO syncpricer_app_user;
GRANT INSERT (tenant_id, operational_retention_days) ON public.retention_policies TO syncpricer_app_user;
GRANT UPDATE (operational_retention_days, updated_at) ON public.retention_policies TO syncpricer_app_user;
GRANT SELECT, INSERT, UPDATE ON public.retention_policies TO syncpricer_schema_owner;

CREATE OR REPLACE FUNCTION security_admin.protect_retention_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
    IF SESSION_USER IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker') THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.is_purge_authorized IS DISTINCT FROM false
               OR NEW.authorized_by IS NOT NULL
               OR NEW.authorized_at IS NOT NULL THEN
                RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED' USING ERRCODE = '42501';
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            IF NEW.is_purge_authorized IS DISTINCT FROM OLD.is_purge_authorized
               OR NEW.authorized_by IS DISTINCT FROM OLD.authorized_by
               OR NEW.authorized_at IS DISTINCT FROM OLD.authorized_at THEN
                RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED' USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.protect_retention_authorization() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.protect_retention_authorization() FROM PUBLIC;
DROP TRIGGER IF EXISTS trg_protect_retention_authorization ON public.retention_policies;
CREATE TRIGGER trg_protect_retention_authorization BEFORE INSERT OR UPDATE ON public.retention_policies
    FOR EACH ROW EXECUTE FUNCTION security_admin.protect_retention_authorization();

CREATE POLICY retention_policies_app_select ON public.retention_policies FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:read'));
CREATE POLICY retention_policies_app_insert ON public.retention_policies FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'));
CREATE POLICY retention_policies_app_update ON public.retention_policies FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'));
CREATE POLICY retention_policies_owner_purge_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id());
CREATE POLICY retention_policies_owner_gov_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id_if_assigned()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));
CREATE POLICY retention_policies_owner_gov_insert ON public.retention_policies FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id_if_assigned()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));
CREATE POLICY retention_policies_owner_gov_update ON public.retention_policies FOR UPDATE TO syncpricer_schema_owner
    USING (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id_if_assigned()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id_if_assigned()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));

-- Decision L.1 Governance Function
CREATE OR REPLACE FUNCTION security_admin.set_retention_purge_authorization(
    p_tenant_id uuid,
    p_authorized boolean,
    p_authorized_by text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_prev RECORD;
    v_has_prev boolean := false;
    v_actor text := btrim(p_authorized_by);
    v_now timestamptz := clock_timestamp();
BEGIN
    IF NOT pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
       OR SESSION_USER IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner') THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED: Role % cannot authorize tenant purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_tenant_id IS NULL OR p_authorized IS NULL THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PARAMS_REQUIRED' USING ERRCODE = '22023';
    END IF;
    IF p_authorized_by IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_METADATA_REQUIRED' USING ERRCODE = '22023';
    END IF;

    INSERT INTO security_admin.active_retention_approvals (xact_id, pg_backend_pid, tenant_id, governance_actor)
    VALUES (v_xact, v_pid, p_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET
        pg_backend_pid = EXCLUDED.pg_backend_pid,
        tenant_id = EXCLUDED.tenant_id,
        governance_actor = EXCLUDED.governance_actor;

    SELECT is_purge_authorized, authorized_by, authorized_at
    INTO v_prev
    FROM public.retention_policies
    WHERE tenant_id = p_tenant_id
    FOR UPDATE;
    v_has_prev := FOUND;

    INSERT INTO public.retention_policies (tenant_id, is_purge_authorized, authorized_by, authorized_at, updated_at)
    VALUES (
        p_tenant_id,
        p_authorized,
        CASE WHEN p_authorized THEN v_actor ELSE NULL END,
        CASE WHEN p_authorized THEN v_now ELSE NULL END,
        v_now
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
        is_purge_authorized = EXCLUDED.is_purge_authorized,
        authorized_by = EXCLUDED.authorized_by,
        authorized_at = EXCLUDED.authorized_at,
        updated_at = v_now;

    INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
    VALUES (
        p_tenant_id,
        CASE WHEN p_authorized THEN 'RETENTION_PURGE_AUTHORIZATION_GRANTED' ELSE 'RETENTION_PURGE_AUTHORIZATION_REVOKED' END,
        SESSION_USER,
        v_actor,
        jsonb_build_object(
            'authorized', p_authorized,
            'authorized_by', v_actor,
            'recorded_at', v_now,
            'previous_authorized', CASE WHEN v_has_prev THEN v_prev.is_purge_authorized ELSE NULL END,
            'previous_authorized_by', CASE WHEN v_has_prev THEN v_prev.authorized_by ELSE NULL END,
            'previous_authorized_at', CASE WHEN v_has_prev THEN v_prev.authorized_at ELSE NULL END
        )
    );

    DELETE FROM security_admin.active_retention_approvals WHERE xact_id = v_xact;
END;
$$;
ALTER FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT EXECUTE ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) TO syncpricer_governance_admin;

-- Controlled Retention Purge Function
CREATE OR REPLACE FUNCTION public.purge_tenant_data_atomic(
    p_claim_id uuid,
    p_authorization_secret bytea,
    p_older_than timestamptz,
    p_batch_limit integer DEFAULT 1000
)
RETURNS TABLE (purged_tenant_id uuid, deleted_history bigint, deleted_scrape_jobs bigint, deleted_sync_jobs bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_rec RECORD;
    v_current_xact xid8;
    v_secret_digest bytea;
    v_policy RECORD;
    v_safe_limit integer;
    v_hist_del bigint := 0;
    v_scrape_del bigint := 0;
    v_sync_del bigint := 0;
BEGIN
    IF SESSION_USER <> 'syncpricer_retention_worker' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % is not authorized to execute purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_claim_id IS NULL OR p_authorization_secret IS NULL OR p_older_than IS NULL THEN
        RAISE EXCEPTION 'RETENTION_INVALID_PARAMS' USING ERRCODE = '22023';
    END IF;
    IF p_batch_limit IS NOT NULL AND (p_batch_limit < 1 OR p_batch_limit > 5000) THEN
        RAISE EXCEPTION 'RETENTION_INVALID_BATCH_LIMIT: Batch limit % must be between 1 and 5000', p_batch_limit
            USING ERRCODE = '22023';
    END IF;
    v_safe_limit := COALESCE(p_batch_limit, 1000);

    v_current_xact := pg_current_xact_id();
    IF EXISTS (SELECT 1 FROM security_admin.active_tenant_transactions WHERE xact_id = v_current_xact) THEN
        RAISE EXCEPTION 'TENANT_SWITCHING_PROHIBITED' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_rec
    FROM security_admin.nonce_tombstones
    WHERE claim_id = p_claim_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'STA_CLAIM_NOT_FOUND' USING ERRCODE = '28000';
    END IF;
    IF v_rec.activated_xact_id IS NOT NULL THEN
        RAISE EXCEPTION 'STA_CLAIM_ALREADY_ACTIVATED' USING ERRCODE = '28000';
    END IF;
    IF v_rec.operation_class <> 'retention_purge' OR NOT ('retention:purge' = ANY(v_rec.granted_scopes)) THEN
        RAISE EXCEPTION 'STA_ROLE_OPERATION_MISMATCH' USING ERRCODE = '42501';
    END IF;

    v_secret_digest := public.digest(p_authorization_secret, 'sha256');
    IF NOT security_admin.constant_time_bytea_equals(v_secret_digest, v_rec.secret_hash) THEN
        RAISE EXCEPTION 'STA_PROOF_FAILED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > v_rec.expires_at THEN
        RAISE EXCEPTION 'STA_CLAIM_EXPIRED' USING ERRCODE = '28000';
    END IF;

    UPDATE security_admin.nonce_tombstones
    SET activated_xact_id = v_current_xact,
        activated_at = clock_timestamp()
    WHERE claim_id = p_claim_id;

    INSERT INTO security_admin.active_tenant_transactions (
        xact_id, claim_id, backend_pid, tenant_id, worker_subject, operation_class, granted_scopes, expires_at
    ) VALUES (
        v_current_xact, v_rec.claim_id, pg_backend_pid(), v_rec.tenant_id, v_rec.worker_subject,
        v_rec.operation_class, v_rec.granted_scopes, v_rec.expires_at
    );

    SELECT * INTO v_policy
    FROM public.retention_policies
    WHERE tenant_id = v_rec.tenant_id;

    IF NOT FOUND OR NOT v_policy.is_purge_authorized THEN
        RAISE EXCEPTION 'RETENTION_UNAUTHORIZED: Tenant % lacks approved purge authorization', v_rec.tenant_id
            USING ERRCODE = '42501';
    END IF;
    IF p_older_than > (clock_timestamp() - (v_policy.operational_retention_days || ' days')::interval) THEN
        RAISE EXCEPTION 'RETENTION_POLICY_VIOLATION: Cutoff violates minimum % day horizon', v_policy.operational_retention_days
            USING ERRCODE = '22023';
    END IF;

    WITH to_del AS (
        SELECT id FROM public.price_history
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND changed_at < p_older_than
        ORDER BY changed_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.price_history ph
        USING to_del d
        WHERE ph.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_hist_del FROM deleted;

    WITH to_del AS (
        SELECT id FROM public.scrape_jobs
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND created_at < p_older_than
        ORDER BY created_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.scrape_jobs sj
        USING to_del d
        WHERE sj.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_scrape_del FROM deleted;

    WITH to_del AS (
        SELECT id FROM public.sync_jobs
        WHERE tenant_id = v_rec.tenant_id AND is_legal_hold = false AND created_at < p_older_than
        ORDER BY created_at ASC
        LIMIT v_safe_limit
        FOR UPDATE SKIP LOCKED
    ),
    deleted AS (
        DELETE FROM public.sync_jobs sy
        USING to_del d
        WHERE sy.id = d.id
        RETURNING 1
    )
    SELECT count(*) INTO v_sync_del FROM deleted;

    INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
    VALUES (
        v_rec.tenant_id,
        'RETENTION_PURGE',
        SESSION_USER,
        v_rec.worker_subject,
        jsonb_build_object(
            'claim_id', p_claim_id,
            'deleted_price_history', v_hist_del,
            'deleted_scrape_jobs', v_scrape_del,
            'deleted_sync_jobs', v_sync_del,
            'older_than', p_older_than
        )
    );

    RETURN QUERY SELECT v_rec.tenant_id, v_hist_del, v_scrape_del, v_sync_del;
END;
$$;
ALTER FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_tenant_data_atomic(uuid, bytea, timestamptz, integer) TO syncpricer_retention_worker;

-- Ensure any newly created sequences (if any) belong to syncpricer_schema_owner & stay revoked from PUBLIC
DO $$
DECLARE seq RECORD;
BEGIN
    FOR seq IN
        SELECT n.nspname, c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('public', 'security_admin') AND c.relkind = 'S'
    LOOP
        EXECUTE format('ALTER SEQUENCE %I.%I OWNER TO syncpricer_schema_owner', seq.nspname, seq.relname);
        EXECUTE format('REVOKE ALL ON SEQUENCE %I.%I FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin', seq.nspname, seq.relname);
    END LOOP;
END $$;

-- ============================================================================
-- 5. POST-HARDENING REVOKE OF TEMPORARY MIGRATOR SET GRANT & FAIL-CLOSED AUDITS
-- ============================================================================
DO $$
DECLARE
    v_is_super boolean := false;
    v_ver_num integer := current_setting('server_version_num')::integer;
    v_bad_member RECORD;
    v_bad_role RECORD;
    v_bad_acl RECORD;
BEGIN
    -- Revoke temporary SET grant created for non-superuser RDS-style migrator
    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
    IF NOT v_is_super THEN
        EXECUTE format('REVOKE syncpricer_schema_owner FROM %I', CURRENT_USER);
    END IF;

    -- Bidirectional membership fail-closed verification (PG 15-18 + RDS CREATEROLE aware)
    IF v_ver_num >= 160000 THEN
        EXECUTE '
            SELECT r.rolname AS member_role, g.rolname AS parent_role, m.inherit_option, m.set_option, m.admin_option
            FROM pg_auth_members m
            JOIN pg_roles r ON r.oid = m.member
            JOIN pg_roles g ON g.oid = m.roleid
            WHERE r.rolname IN (
                ''syncpricer_schema_owner'', ''syncpricer_auth_service'', ''syncpricer_app_user'',
                ''syncpricer_retention_worker'', ''syncpricer_audit_reader'', ''syncpricer_governance_admin''
            )
            OR (
                g.rolname IN (
                    ''syncpricer_schema_owner'', ''syncpricer_auth_service'', ''syncpricer_app_user'',
                    ''syncpricer_retention_worker'', ''syncpricer_audit_reader''
                )
                AND NOT (
                    NOT ' || quote_literal(v_is_super::text) || '::boolean
                    AND r.rolname = ' || quote_literal(CURRENT_USER) || '
                    AND m.admin_option = true
                    AND m.inherit_option = false
                    AND m.set_option = false
                )
            )
            OR (
                g.rolname = ''syncpricer_governance_admin''
                AND (
                    r.rolname IN (
                        ''syncpricer_schema_owner'', ''syncpricer_auth_service'', ''syncpricer_app_user'',
                        ''syncpricer_retention_worker'', ''syncpricer_audit_reader''
                    )
                    OR (
                        (m.inherit_option OR m.set_option)
                        AND r.rolname = ' || quote_literal(CURRENT_USER) || '
                        AND ' || quote_literal((NOT v_is_super)::text) || '::boolean
                    )
                    OR NOT (
                        NOT ' || quote_literal(v_is_super::text) || '::boolean
                        AND r.rolname = ' || quote_literal(CURRENT_USER) || '
                        AND m.admin_option = true
                        AND m.inherit_option = false
                        AND m.set_option = false
                    )
                )
            )
            LIMIT 1' INTO v_bad_member;
        IF v_bad_member.member_role IS NOT NULL THEN
            RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Unexpected role membership (% -> %)',
                v_bad_member.member_role, v_bad_member.parent_role USING ERRCODE = '42501';
        END IF;
    ELSE
        SELECT r.rolname AS member_role, g.rolname AS parent_role
        INTO v_bad_member
        FROM pg_auth_members m
        JOIN pg_roles r ON r.oid = m.member
        JOIN pg_roles g ON g.oid = m.roleid
        WHERE r.rolname IN (
            'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
            'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_governance_admin'
        )
        OR g.rolname IN (
            'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
            'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_governance_admin'
        )
        LIMIT 1;
        IF FOUND THEN
            RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Unexpected role membership (% -> %)',
                v_bad_member.member_role, v_bad_member.parent_role USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Verify attributes across all 6 managed roles
    SELECT rolname INTO v_bad_role
    FROM pg_roles
    WHERE rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_governance_admin'
    )
    AND (
        rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls
        OR (rolname IN ('syncpricer_schema_owner', 'syncpricer_audit_reader', 'syncpricer_governance_admin') AND rolcanlogin)
        OR (rolname IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker') AND NOT rolcanlogin)
        OR (rolname = 'syncpricer_auth_service' AND rolconnlimit <> 10)
        OR (rolname = 'syncpricer_app_user' AND rolconnlimit <> 100)
        OR (rolname = 'syncpricer_retention_worker' AND rolconnlimit <> 5)
    )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Post-hardening check failed for role %', v_bad_role.rolname
            USING ERRCODE = '42501';
    END IF;

    -- Comprehensive 13-Catalog Fail-Closed ACL Audit (PG 15+)
    -- Note: pg_init_privs.initprivs is explicitly excluded because it stores initdb/extension
    -- historical metadata for pg_dump only and is not consulted for runtime authorization.

    -- 1. Database ACL
    SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_database d
    CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) a
    WHERE d.datname = current_database()
      AND ((a.grantee = 0 AND a.privilege_type NOT IN ('CONNECT', 'TEMPORARY')) OR (a.grantee <> 0 AND a.grantee <> d.datdba))
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Database % has unexpected ACL grant (% on DATABASE) to %',
            current_database(), v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 2. Schema ACL (Decision L.1 allows syncpricer_governance_admin USAGE on security_admin only)
    SELECT n.nspname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_namespace n
    CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND (
          a.grantee = 0
          OR (
              pg_get_userbyid(a.grantee) NOT IN (
                  'syncpricer_schema_owner', 'syncpricer_auth_service',
                  'syncpricer_app_user', 'syncpricer_retention_worker', 'syncpricer_governance_admin'
              )
              AND a.grantee <> n.nspowner
              AND pg_get_userbyid(a.grantee) <> 'pg_database_owner'
          )
          OR (
              pg_get_userbyid(a.grantee) IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker', 'syncpricer_governance_admin')
              AND a.privilege_type <> 'USAGE'
          )
          OR (
              pg_get_userbyid(a.grantee) = 'syncpricer_governance_admin'
              AND n.nspname <> 'security_admin'
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Schema % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 3. Relation & Sequence ACL (must match exact matrix for app_user and schema_owner only)
    SELECT n.nspname || '.' || c.relname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault(CASE WHEN c.relkind = 'S' THEN 's'::"char" ELSE 'r'::"char" END, c.relowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')
      AND (
          a.grantee = 0
          OR (
              a.grantee <> c.relowner
              AND pg_get_userbyid(a.grantee) NOT IN ('syncpricer_schema_owner', 'syncpricer_app_user')
          )
          OR (pg_get_userbyid(a.grantee) = 'syncpricer_app_user' AND n.nspname = 'security_admin')
          OR (pg_get_userbyid(a.grantee) = 'syncpricer_app_user' AND c.relkind = 'S')
          OR (pg_get_userbyid(a.grantee) = 'syncpricer_app_user' AND c.relname IN ('price_history', 'scrape_jobs', 'sync_jobs', 'audit_logs', 'system_audit_logs', 'retention_policies', 'tenants', 'users', 'import_snapshots', 'webhook_deliveries') AND a.privilege_type = 'DELETE')
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Relation/Sequence % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 4. Column ACL (pg_attribute.attacl): only approved app_user columns on users, products, retention_policies
    SELECT n.nspname || '.' || c.relname || '(' || att.attname || ')' AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_attribute att
    JOIN pg_class c ON c.oid = att.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(att.attacl, acldefault('c', c.relowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND att.attnum > 0 AND NOT att.attisdropped
      AND (
          a.grantee = 0
          OR (
              a.grantee <> c.relowner
              AND NOT (
                  pg_get_userbyid(a.grantee) = 'syncpricer_app_user'
                  AND n.nspname = 'public'
                  AND (
                      (c.relname = 'users' AND a.privilege_type = 'SELECT' AND att.attname IN ('id', 'email', 'first_name', 'last_name', 'phone', 'is_email_verified', 'created_at', 'updated_at'))
                      OR (c.relname = 'products' AND a.privilege_type = 'UPDATE' AND att.attname IN ('retail_price', 'cost_price', 'compare_at_price', 'currency', 'stock_quantity', 'stock_status', 'name', 'slug', 'brand_id', 'category_id', 'short_description', 'description', 'specifications', 'image_url', 'custom_fields', 'is_active', 'updated_at'))
                      OR (c.relname = 'retention_policies' AND a.privilege_type = 'INSERT' AND att.attname IN ('tenant_id', 'operational_retention_days'))
                      OR (c.relname = 'retention_policies' AND a.privilege_type = 'UPDATE' AND att.attname IN ('operational_retention_days', 'updated_at'))
                  )
              )
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Column % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 5. Routine ACL (all functions + procedures + aggregates)
    -- Note: Under non-superuser AWS RDS runners, pgcrypto C functions owned by bootstrap rdsadmin/superuser
    -- cannot have default PUBLIC EXECUTE revoked; permit ONLY that exact extension-owned case when NOT v_is_super.
    SELECT n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND (
          (
              a.grantee = 0
              AND NOT (
                  NOT v_is_super
                  AND a.privilege_type = 'EXECUTE'
                  AND n.nspname = 'public'
                  AND NOT pg_has_role(CURRENT_USER, p.proowner, 'USAGE')
                  AND pg_get_userbyid(p.proowner) NOT LIKE 'syncpricer_%'
                  AND EXISTS (
                      SELECT 1
                      FROM pg_depend dep
                      JOIN pg_extension ext ON ext.oid = dep.refobjid
                      WHERE dep.classid = 'pg_proc'::regclass
                        AND dep.objid = p.oid
                        AND dep.deptype = 'e'
                        AND ext.extname = 'pgcrypto'
                  )
              )
          )
          OR (
              a.grantee <> 0
              AND a.grantee <> p.proowner
              AND NOT (pg_get_userbyid(a.grantee) = 'syncpricer_schema_owner' AND n.nspname = 'public' AND p.proname IN ('hmac', 'digest', 'gen_random_bytes'))
              AND NOT (pg_get_userbyid(a.grantee) = 'syncpricer_schema_owner' AND n.nspname = 'security_admin' AND p.proname IN ('get_current_tenant_id', 'has_current_scope', 'get_retention_purge_tenant_id', 'get_auth_lookup_email'))
              AND NOT (pg_get_userbyid(a.grantee) = 'syncpricer_auth_service' AND n.nspname = 'security_admin' AND p.proname IN ('consume_sta_token', 'authenticate_user_lookup'))
              AND NOT (pg_get_userbyid(a.grantee) = 'syncpricer_app_user' AND n.nspname = 'security_admin' AND p.proname IN ('activate_tenant_context', 'end_tenant_transaction', 'get_current_tenant_id', 'has_current_scope'))
              AND NOT (pg_get_userbyid(a.grantee) = 'syncpricer_retention_worker' AND n.nspname = 'security_admin' AND p.proname IN ('prune_abandoned_tenant_contexts', 'get_retention_purge_tenant_id'))
              AND NOT (pg_get_userbyid(a.grantee) = 'syncpricer_retention_worker' AND n.nspname = 'public' AND p.proname = 'purge_tenant_data_atomic')
              AND NOT (pg_get_userbyid(a.grantee) = 'syncpricer_governance_admin' AND n.nspname = 'security_admin' AND p.proname = 'set_retention_purge_authorization')
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Routine % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 6. Custom Type & ENUM ACL (Decision D3.A)
    SELECT n.nspname || '.' || t.typname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(t.typacl, acldefault('T', t.typowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND t.typtype IN ('e', 'd', 'c', 'r', 'm')
      AND (t.typrelid = 0 OR EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = t.typrelid AND c.relkind = 'c'))
      AND (a.grantee = 0 OR (a.grantee <> t.typowner AND pg_get_userbyid(a.grantee) NOT IN ('syncpricer_schema_owner', 'syncpricer_app_user')))
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Type % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 7. Language ACL
    SELECT l.lanname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_language l
    CROSS JOIN LATERAL aclexplode(COALESCE(l.lanacl, acldefault('l', l.lanowner))) a
    WHERE (l.lanname NOT IN ('internal', 'c', 'sql', 'plpgsql') AND (a.grantee = 0 OR a.grantee <> l.lanowner))
       OR (l.lanacl IS NOT NULL AND a.grantee <> 0 AND a.grantee <> l.lanowner)
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Language % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 8. Large Object ACL (Decision D2.A strict fail-closed)
    SELECT lom.oid::text AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_largeobject_metadata lom
    CROSS JOIN LATERAL aclexplode(COALESCE(lom.lomacl, acldefault('L', lom.lomowner))) a
    WHERE a.grantee = 0 OR a.grantee <> lom.lomowner OR pg_get_userbyid(lom.lomowner) LIKE 'syncpricer_%'
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Large Object % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 9 & 10. Foreign Data Wrappers & Foreign Servers (Decision D2.A fail-closed ban)
    SELECT f.fdwname AS object_name INTO v_bad_acl FROM pg_foreign_data_wrapper f LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Foreign Data Wrapper prohibited (% present)',
            v_bad_acl.object_name USING ERRCODE = '42501';
    END IF;
    SELECT s.srvname AS object_name INTO v_bad_acl FROM pg_foreign_server s LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Foreign Server prohibited (% present)',
            v_bad_acl.object_name USING ERRCODE = '42501';
    END IF;

    -- 11. Tablespace ACL
    SELECT t.spcname AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_tablespace t
    CROSS JOIN LATERAL aclexplode(COALESCE(t.spcacl, acldefault('t', t.spcowner))) a
    WHERE a.grantee = 0 OR a.grantee <> t.spcowner
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Tablespace % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 12. Default Privileges ACL (with explicit ::text cast on "char" defaclobjtype)
    SELECT COALESCE(n.nspname, '<GLOBAL>') || ' [for=' || pg_get_userbyid(d.defaclrole) || ', type=' || d.defaclobjtype::text || ']' AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE (d.defaclnamespace = 0 OR n.nspname IN ('public', 'security_admin'))
      AND a.grantee <> d.defaclrole
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Residual default privilege in % (% granted to %)',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
    END IF;

    -- 13. Parameter ACL (PG 15+, checking v_bad_acl.object_name IS NOT NULL because EXECUTE INTO does not set FOUND)
    IF to_regclass('pg_catalog.pg_parameter_acl') IS NOT NULL THEN
        v_bad_acl := NULL;
        EXECUTE '
            SELECT p.parname AS object_name,
                   CASE WHEN a.grantee = 0 THEN ''PUBLIC'' ELSE pg_get_userbyid(a.grantee) END AS grantee,
                   a.privilege_type
            FROM pg_parameter_acl p
            CROSS JOIN LATERAL aclexplode(COALESCE(p.paracl, acldefault(''p'', 10::oid))) a
            WHERE a.grantee = 0
               OR pg_get_userbyid(a.grantee) LIKE ''syncpricer_%''
               OR (pg_get_userbyid(a.grantee) NOT IN (''postgres'', ''rdsadmin'', ''sp_staging_admin'') AND a.grantee <> 10::oid)
            LIMIT 1' INTO v_bad_acl;
        IF v_bad_acl.object_name IS NOT NULL THEN
            RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Parameter % has unexpected ACL grant (%) to %',
                v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee USING ERRCODE = '42501';
        END IF;
    END IF;

    -- 14. Post-Migration Table Ownership & FORCE RLS Completeness Assertion
    SELECT n.nspname || '.' || c.relname AS object_name,
           pg_get_userbyid(c.relowner) AS grantee,
           'FORCE_RLS=' || c.relforcerowsecurity::text AS privilege_type
    INTO v_bad_acl
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'security_admin')
      AND c.relkind IN ('r', 'p')
      AND (
          pg_get_userbyid(c.relowner) <> 'syncpricer_schema_owner'
          OR NOT c.relrowsecurity
          OR NOT c.relforcerowsecurity
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_SCHEMA_CONTRACT_VIOLATION: Table % failed owner/FORCE RLS check (owner=%, %)',
            v_bad_acl.object_name, v_bad_acl.grantee, v_bad_acl.privilege_type USING ERRCODE = '42501';
    END IF;
END $$;

COMMIT;
