-- ============================================================================
-- Migration: 005_issue_l_worker_leases.sql
-- SyncPricer Phase 3.3 Issue L — Durable Multi-Process Worker Leases,
-- Fencing Tokens, Sync Chunk Checkpoints & Fenced Lease Reaper
--
-- Preconditions:
--   - Migrations 001..004 applied (byte-for-byte unmodified)
--   - PostgreSQL 15+ (15, 16, 17, 18) with max_prepared_transactions = 0
--   - FORCE RLS & least-privilege role separation preserved
-- ============================================================================

BEGIN;

DO $$
DECLARE
    v_ver_num integer := current_setting('server_version_num')::integer;
    v_is_super boolean := false;
    v_role text;
BEGIN
    IF v_ver_num < 150000 THEN
        RAISE EXCEPTION 'PG_VERSION_UNSUPPORTED: Migration 005 requires PostgreSQL 15+ (detected %)',
            current_setting('server_version') USING ERRCODE = '0A000';
    END IF;

    IF to_regclass('security_admin.active_tenant_transactions') IS NULL
       OR to_regclass('public.scrape_jobs') IS NULL
       OR to_regclass('public.sync_jobs') IS NULL
       OR to_regclass('public.import_batches') IS NULL
       OR to_regclass('public.system_audit_logs') IS NULL THEN
        RAISE EXCEPTION 'MIGRATION_004_PREREQUISITE_MISSING: Apply Migration 004 before Migration 005'
            USING ERRCODE = '42501';
    END IF;

    FOR v_role IN
        SELECT unnest(ARRAY['syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker'])
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
            RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Required Migration 004 role % does not exist', v_role
                USING ERRCODE = '42501';
        END IF;
    END LOOP;

    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
    IF NOT v_is_super THEN
        IF v_ver_num >= 160000 THEN
            EXECUTE format('GRANT syncpricer_schema_owner TO %I WITH SET TRUE', CURRENT_USER);
        ELSE
            EXECUTE format('GRANT syncpricer_schema_owner TO %I', CURRENT_USER);
        END IF;
    END IF;
END $$;

-- ============================================================================
-- 1. TRANSACTION-BOUND LEASE OPERATION TRACKER & AUDIT POLICY
-- ============================================================================
CREATE UNLOGGED TABLE IF NOT EXISTS security_admin.active_lease_ops (
    xact_id xid8 PRIMARY KEY,
    pg_backend_pid integer NOT NULL,
    tenant_id uuid,
    actor_role text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_lease_ops OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_lease_ops ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_lease_ops FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_lease_ops
    FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, DELETE ON TABLE security_admin.active_lease_ops TO syncpricer_schema_owner;

DROP POLICY IF EXISTS active_lease_ops_owner_select ON security_admin.active_lease_ops;
DROP POLICY IF EXISTS active_lease_ops_owner_insert ON security_admin.active_lease_ops;
DROP POLICY IF EXISTS active_lease_ops_owner_delete ON security_admin.active_lease_ops;
CREATE POLICY active_lease_ops_owner_select ON security_admin.active_lease_ops FOR SELECT TO syncpricer_schema_owner
    USING (
        SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker')
        AND xact_id = pg_current_xact_id_if_assigned()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_lease_ops_owner_insert ON security_admin.active_lease_ops FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker')
        AND xact_id = pg_current_xact_id_if_assigned()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_lease_ops_owner_delete ON security_admin.active_lease_ops FOR DELETE TO syncpricer_schema_owner
    USING (
        SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker')
        AND xact_id = pg_current_xact_id_if_assigned()
        AND pg_backend_pid = pg_backend_pid()
    );

-- Narrow additive audit policy for fenced JOB_LEASE_REAPED / JOB_DEAD_LETTERED events
DROP POLICY IF EXISTS system_audit_insert_lease_events_owner ON public.system_audit_logs;
CREATE POLICY system_audit_insert_lease_events_owner ON public.system_audit_logs FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        event_type IN ('JOB_LEASE_REAPED', 'JOB_DEAD_LETTERED')
        AND EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND o.actor_role IN ('syncpricer_app_user', 'syncpricer_retention_worker')
              AND (o.tenant_id IS NULL OR o.tenant_id = system_audit_logs.tenant_id)
        )
    );

-- ============================================================================
-- 2. DURABLE LEASE & IDEMPOTENCY COLUMNS ON EXECUTABLE WORK TABLES
--    Note: public.import_batch_rows (child rows) intentionally omits lease state.
-- ============================================================================

-- 2.1 public.scrape_jobs
ALTER TABLE public.scrape_jobs
    ADD COLUMN IF NOT EXISTS lease_owner text,
    ADD COLUMN IF NOT EXISTS lease_token uuid,
    ADD COLUMN IF NOT EXISTS lease_claimed_at timestamptz,
    ADD COLUMN IF NOT EXISTS heartbeat_at timestamptz,
    ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS idempotency_key text,
    ADD COLUMN IF NOT EXISTS last_error text,
    ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT clock_timestamp();

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_scrape_jobs_status') THEN
        ALTER TABLE public.scrape_jobs
            ADD CONSTRAINT chk_scrape_jobs_status
            CHECK (status IN ('PENDING', 'CLAIMED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_scrape_jobs_attempts') THEN
        ALTER TABLE public.scrape_jobs
            ADD CONSTRAINT chk_scrape_jobs_attempts
            CHECK (attempt_count >= 0 AND max_attempts BETWEEN 1 AND 20);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_scrape_jobs_lease_invariant') THEN
        ALTER TABLE public.scrape_jobs
            ADD CONSTRAINT chk_scrape_jobs_lease_invariant
            CHECK (
                (
                    status IN ('CLAIMED', 'RUNNING')
                    AND lease_owner IS NOT NULL
                    AND btrim(lease_owner) <> ''
                    AND lease_token IS NOT NULL
                    AND lease_claimed_at IS NOT NULL
                    AND lease_expires_at IS NOT NULL
                    AND attempt_count >= 1
                )
                OR (
                    status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER')
                    AND lease_owner IS NULL
                    AND lease_token IS NULL
                    AND lease_expires_at IS NULL
                )
            );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_scrape_jobs_pending_claim
    ON public.scrape_jobs (created_at ASC, id ASC)
    WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_scrape_jobs_expired_lease
    ON public.scrape_jobs (lease_expires_at ASC, id ASC)
    WHERE status IN ('CLAIMED', 'RUNNING');
CREATE UNIQUE INDEX IF NOT EXISTS uq_scrape_jobs_tenant_idempotency
    ON public.scrape_jobs (tenant_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- 2.2 public.sync_jobs
ALTER TABLE public.sync_jobs
    ADD COLUMN IF NOT EXISTS lease_owner text,
    ADD COLUMN IF NOT EXISTS lease_token uuid,
    ADD COLUMN IF NOT EXISTS lease_claimed_at timestamptz,
    ADD COLUMN IF NOT EXISTS heartbeat_at timestamptz,
    ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS idempotency_key text,
    ADD COLUMN IF NOT EXISTS last_error text,
    ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT clock_timestamp();

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_sync_jobs_tenant_id') THEN
        ALTER TABLE public.sync_jobs ADD CONSTRAINT uq_sync_jobs_tenant_id UNIQUE (tenant_id, id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sync_jobs_status') THEN
        ALTER TABLE public.sync_jobs
            ADD CONSTRAINT chk_sync_jobs_status
            CHECK (status IN ('PENDING', 'CLAIMED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sync_jobs_attempts') THEN
        ALTER TABLE public.sync_jobs
            ADD CONSTRAINT chk_sync_jobs_attempts
            CHECK (attempt_count >= 0 AND max_attempts BETWEEN 1 AND 20);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sync_jobs_lease_invariant') THEN
        ALTER TABLE public.sync_jobs
            ADD CONSTRAINT chk_sync_jobs_lease_invariant
            CHECK (
                (
                    status IN ('CLAIMED', 'RUNNING')
                    AND lease_owner IS NOT NULL
                    AND btrim(lease_owner) <> ''
                    AND lease_token IS NOT NULL
                    AND lease_claimed_at IS NOT NULL
                    AND lease_expires_at IS NOT NULL
                    AND attempt_count >= 1
                )
                OR (
                    status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER')
                    AND lease_owner IS NULL
                    AND lease_token IS NULL
                    AND lease_expires_at IS NULL
                )
            );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sync_jobs_pending_claim
    ON public.sync_jobs (created_at ASC, id ASC)
    WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_sync_jobs_expired_lease
    ON public.sync_jobs (lease_expires_at ASC, id ASC)
    WHERE status IN ('CLAIMED', 'RUNNING');
CREATE UNIQUE INDEX IF NOT EXISTS uq_sync_jobs_tenant_idempotency
    ON public.sync_jobs (tenant_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- 2.3 public.import_batches (separate execution lease_status preserves UI import_status ENUM)
ALTER TABLE public.import_batches
    ADD COLUMN IF NOT EXISTS lease_status text NOT NULL DEFAULT 'NONE',
    ADD COLUMN IF NOT EXISTS lease_owner text,
    ADD COLUMN IF NOT EXISTS lease_token uuid,
    ADD COLUMN IF NOT EXISTS lease_claimed_at timestamptz,
    ADD COLUMN IF NOT EXISTS heartbeat_at timestamptz,
    ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS idempotency_key text,
    ADD COLUMN IF NOT EXISTS last_error text;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_import_batches_lease_status') THEN
        ALTER TABLE public.import_batches
            ADD CONSTRAINT chk_import_batches_lease_status
            CHECK (lease_status IN ('NONE', 'PENDING', 'CLAIMED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_import_batches_attempts') THEN
        ALTER TABLE public.import_batches
            ADD CONSTRAINT chk_import_batches_attempts
            CHECK (attempt_count >= 0 AND max_attempts BETWEEN 1 AND 20);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_import_batches_lease_invariant') THEN
        ALTER TABLE public.import_batches
            ADD CONSTRAINT chk_import_batches_lease_invariant
            CHECK (
                (
                    lease_status IN ('CLAIMED', 'RUNNING')
                    AND lease_owner IS NOT NULL
                    AND btrim(lease_owner) <> ''
                    AND lease_token IS NOT NULL
                    AND lease_claimed_at IS NOT NULL
                    AND lease_expires_at IS NOT NULL
                    AND attempt_count >= 1
                )
                OR (
                    lease_status IN ('NONE', 'PENDING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER')
                    AND lease_owner IS NULL
                    AND lease_token IS NULL
                    AND lease_expires_at IS NULL
                )
            );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_import_batches_pending_claim
    ON public.import_batches (created_at ASC, id ASC)
    WHERE lease_status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_import_batches_expired_lease
    ON public.import_batches (lease_expires_at ASC, id ASC)
    WHERE lease_status IN ('CLAIMED', 'RUNNING');
CREATE UNIQUE INDEX IF NOT EXISTS uq_import_batches_tenant_idempotency
    ON public.import_batches (tenant_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- 2.4 public.sync_job_chunks (per-chunk idempotent checkpoints, composite FK + FORCE RLS)
CREATE TABLE IF NOT EXISTS public.sync_job_chunks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    sync_job_id uuid NOT NULL,
    chunk_index integer NOT NULL CHECK (chunk_index >= 0),
    idempotency_key text NOT NULL,
    item_count integer NOT NULL CHECK (item_count >= 0),
    synced_count integer NOT NULL DEFAULT 0 CHECK (synced_count >= 0),
    failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
    status text NOT NULL DEFAULT 'SUCCEEDED' CHECK (status IN ('SUCCEEDED', 'FAILED')),
    lease_token uuid NOT NULL,
    completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT fk_sync_job_chunks_tenant_job
        FOREIGN KEY (tenant_id, sync_job_id) REFERENCES public.sync_jobs(tenant_id, id) ON DELETE CASCADE,
    CONSTRAINT uq_sync_job_chunks_index UNIQUE (tenant_id, sync_job_id, chunk_index),
    CONSTRAINT uq_sync_job_chunks_idempotency UNIQUE (tenant_id, idempotency_key)
);
ALTER TABLE public.sync_job_chunks OWNER TO syncpricer_schema_owner;
ALTER TABLE public.sync_job_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_job_chunks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sync_job_chunks
    FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;
GRANT SELECT, INSERT, UPDATE ON TABLE public.sync_job_chunks TO syncpricer_app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sync_job_chunks TO syncpricer_schema_owner;

DROP POLICY IF EXISTS sync_job_chunks_select ON public.sync_job_chunks;
DROP POLICY IF EXISTS sync_job_chunks_insert ON public.sync_job_chunks;
DROP POLICY IF EXISTS sync_job_chunks_update ON public.sync_job_chunks;
CREATE POLICY sync_job_chunks_select ON public.sync_job_chunks FOR SELECT TO syncpricer_app_user
    USING (
        tenant_id = security_admin.get_current_tenant_id()
        AND (security_admin.has_current_scope('job:read') OR security_admin.has_current_scope('job:manage'))
    );
CREATE POLICY sync_job_chunks_insert ON public.sync_job_chunks FOR INSERT TO syncpricer_app_user
    WITH CHECK (
        tenant_id = security_admin.get_current_tenant_id()
        AND security_admin.has_current_scope('job:manage')
        AND EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND o.tenant_id = sync_job_chunks.tenant_id
        )
    );
CREATE POLICY sync_job_chunks_update ON public.sync_job_chunks FOR UPDATE TO syncpricer_app_user
    USING (
        tenant_id = security_admin.get_current_tenant_id()
        AND security_admin.has_current_scope('job:manage')
        AND EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND o.tenant_id = sync_job_chunks.tenant_id
        )
    )
    WITH CHECK (
        tenant_id = security_admin.get_current_tenant_id()
        AND security_admin.has_current_scope('job:manage')
    );

DROP POLICY IF EXISTS sync_job_chunks_owner_rw ON public.sync_job_chunks;
CREATE POLICY sync_job_chunks_owner_rw ON public.sync_job_chunks FOR ALL TO syncpricer_schema_owner
    USING (
        EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND o.tenant_id = sync_job_chunks.tenant_id
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND o.tenant_id = sync_job_chunks.tenant_id
        )
    );

-- ============================================================================
-- 3. LEASE TAMPER PROTECTION TRIGGERS (NO BYPASS OF FENCING TOKENS)
-- ============================================================================
CREATE OR REPLACE FUNCTION security_admin.protect_worker_lease_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin
AS $$
DECLARE
    v_has_lease_op boolean := false;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM security_admin.active_lease_ops
        WHERE xact_id = pg_current_xact_id_if_assigned()
          AND pg_backend_pid = pg_backend_pid()
    ) INTO v_has_lease_op;

    IF TG_OP = 'INSERT' THEN
        IF NOT v_has_lease_op THEN
            IF TG_TABLE_NAME = 'import_batches' THEN
                IF NEW.lease_status NOT IN ('NONE', 'PENDING')
                   OR NEW.lease_owner IS NOT NULL OR NEW.lease_token IS NOT NULL
                   OR NEW.lease_claimed_at IS NOT NULL OR NEW.lease_expires_at IS NOT NULL
                   OR NEW.attempt_count <> 0 THEN
                    RAISE EXCEPTION 'LEASE_DIRECT_INSERT_PROHIBITED: Cannot forge active lease on insert'
                        USING ERRCODE = '42501';
                END IF;
            ELSE
                IF NEW.status <> 'PENDING'
                   OR NEW.lease_owner IS NOT NULL OR NEW.lease_token IS NOT NULL
                   OR NEW.lease_claimed_at IS NOT NULL OR NEW.lease_expires_at IS NOT NULL
                   OR NEW.attempt_count <> 0 THEN
                    RAISE EXCEPTION 'LEASE_DIRECT_INSERT_PROHIBITED: Jobs must enqueue as PENDING without active lease'
                        USING ERRCODE = '42501';
                END IF;
            END IF;
        END IF;
        RETURN NEW;
    END IF;

    IF NOT v_has_lease_op THEN
        IF TG_TABLE_NAME = 'import_batches' THEN
            IF NEW.lease_status IS DISTINCT FROM OLD.lease_status
               OR NEW.lease_owner IS DISTINCT FROM OLD.lease_owner
               OR NEW.lease_token IS DISTINCT FROM OLD.lease_token
               OR NEW.lease_claimed_at IS DISTINCT FROM OLD.lease_claimed_at
               OR NEW.heartbeat_at IS DISTINCT FROM OLD.heartbeat_at
               OR NEW.lease_expires_at IS DISTINCT FROM OLD.lease_expires_at
               OR NEW.attempt_count IS DISTINCT FROM OLD.attempt_count
               OR NEW.max_attempts IS DISTINCT FROM OLD.max_attempts
               OR NEW.last_error IS DISTINCT FROM OLD.last_error THEN
                IF NOT (
                    OLD.lease_status = 'NONE' AND NEW.lease_status = 'PENDING'
                    AND NEW.lease_token IS NULL AND NEW.lease_owner IS NULL AND NEW.attempt_count = 0
                ) THEN
                    RAISE EXCEPTION 'LEASE_FENCING_VIOLATION: Lease columns must transition via fenced lease RPCs'
                        USING ERRCODE = '42501';
                END IF;
            END IF;
        ELSE
            IF NEW.status IS DISTINCT FROM OLD.status
               OR NEW.lease_owner IS DISTINCT FROM OLD.lease_owner
               OR NEW.lease_token IS DISTINCT FROM OLD.lease_token
               OR NEW.lease_claimed_at IS DISTINCT FROM OLD.lease_claimed_at
               OR NEW.heartbeat_at IS DISTINCT FROM OLD.heartbeat_at
               OR NEW.lease_expires_at IS DISTINCT FROM OLD.lease_expires_at
               OR NEW.attempt_count IS DISTINCT FROM OLD.attempt_count
               OR NEW.max_attempts IS DISTINCT FROM OLD.max_attempts
               OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
               OR NEW.last_error IS DISTINCT FROM OLD.last_error THEN
                RAISE EXCEPTION 'LEASE_FENCING_VIOLATION: Job lease state must transition via fenced lease RPCs'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.protect_worker_lease_columns() OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.protect_worker_lease_columns() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_protect_scrape_jobs_lease ON public.scrape_jobs;
CREATE TRIGGER trg_protect_scrape_jobs_lease
    BEFORE INSERT OR UPDATE ON public.scrape_jobs
    FOR EACH ROW EXECUTE FUNCTION security_admin.protect_worker_lease_columns();

DROP TRIGGER IF EXISTS trg_protect_sync_jobs_lease ON public.sync_jobs;
CREATE TRIGGER trg_protect_sync_jobs_lease
    BEFORE INSERT OR UPDATE ON public.sync_jobs
    FOR EACH ROW EXECUTE FUNCTION security_admin.protect_worker_lease_columns();

DROP TRIGGER IF EXISTS trg_protect_import_batches_lease ON public.import_batches;
CREATE TRIGGER trg_protect_import_batches_lease
    BEFORE INSERT OR UPDATE ON public.import_batches
    FOR EACH ROW EXECUTE FUNCTION security_admin.protect_worker_lease_columns();

-- Note: allow syncpricer_schema_owner to update lease-protected tables cleanly inside SECURITY DEFINER RPCs
GRANT SELECT, INSERT, UPDATE ON public.scrape_jobs, public.sync_jobs, public.import_batches TO syncpricer_schema_owner;
DROP POLICY IF EXISTS scrape_jobs_lease_owner_rw ON public.scrape_jobs;
DROP POLICY IF EXISTS sync_jobs_lease_owner_rw ON public.sync_jobs;
DROP POLICY IF EXISTS import_batches_lease_owner_rw ON public.import_batches;

CREATE POLICY scrape_jobs_lease_owner_rw ON public.scrape_jobs FOR ALL TO syncpricer_schema_owner
    USING (
        EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND (o.tenant_id IS NULL OR o.tenant_id = scrape_jobs.tenant_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND (o.tenant_id IS NULL OR o.tenant_id = scrape_jobs.tenant_id)
        )
    );

CREATE POLICY sync_jobs_lease_owner_rw ON public.sync_jobs FOR ALL TO syncpricer_schema_owner
    USING (
        EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND (o.tenant_id IS NULL OR o.tenant_id = sync_jobs.tenant_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND (o.tenant_id IS NULL OR o.tenant_id = sync_jobs.tenant_id)
        )
    );

CREATE POLICY import_batches_lease_owner_rw ON public.import_batches FOR ALL TO syncpricer_schema_owner
    USING (
        EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND (o.tenant_id IS NULL OR o.tenant_id = import_batches.tenant_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM security_admin.active_lease_ops o
            WHERE o.xact_id = pg_current_xact_id_if_assigned()
              AND o.pg_backend_pid = pg_backend_pid()
              AND (o.tenant_id IS NULL OR o.tenant_id = import_batches.tenant_id)
        )
    );

-- ============================================================================
-- 4. ATOMIC FOR UPDATE SKIP LOCKED WORKER LEASE & REAPER RPCs
-- ============================================================================

-- 4.1 Atomic single-job claim with FOR UPDATE SKIP LOCKED
CREATE OR REPLACE FUNCTION public.claim_next_worker_job(
    p_job_type text,
    p_worker_id text,
    p_lease_seconds integer DEFAULT 60,
    p_tenant_id uuid DEFAULT NULL
)
RETURNS TABLE (
    out_job_id uuid,
    out_job_type text,
    out_tenant_id uuid,
    out_store_id uuid,
    out_lease_token uuid,
    out_attempt_count integer,
    out_max_attempts integer,
    out_lease_expires_at timestamptz,
    out_idempotency_key text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_worker text := btrim(p_worker_id);
    v_now timestamptz := clock_timestamp();
    v_exp timestamptz;
    v_token uuid := gen_random_uuid();
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot claim worker jobs', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF current_setting('max_prepared_transactions')::integer <> 0 THEN
        RAISE EXCEPTION 'PREPARED_TRANSACTIONS_ENABLED: Unsafe cluster configuration' USING ERRCODE = '55000';
    END IF;
    IF p_job_type IS NULL OR p_job_type NOT IN ('scrape', 'sync', 'import') THEN
        RAISE EXCEPTION 'WORKER_INVALID_JOB_TYPE: Unsupported job type %', COALESCE(p_job_type, 'NULL')
            USING ERRCODE = '22023';
    END IF;
    IF p_worker_id IS NULL OR v_worker = '' OR char_length(v_worker) > 128 THEN
        RAISE EXCEPTION 'WORKER_INVALID_ID: worker_id must be 1..128 non-blank characters' USING ERRCODE = '22023';
    END IF;
    IF p_lease_seconds IS NULL OR p_lease_seconds < 5 OR p_lease_seconds > 300 THEN
        RAISE EXCEPTION 'WORKER_INVALID_LEASE_TTL: lease_seconds must be between 5 and 300' USING ERRCODE = '22023';
    END IF;

    v_exp := v_now + make_interval(secs => p_lease_seconds);

    INSERT INTO security_admin.active_lease_ops (xact_id, pg_backend_pid, tenant_id, actor_role)
    VALUES (v_xact, v_pid, p_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET
        pg_backend_pid = EXCLUDED.pg_backend_pid,
        tenant_id = EXCLUDED.tenant_id,
        actor_role = EXCLUDED.actor_role;

    IF p_job_type = 'scrape' THEN
        RETURN QUERY
        WITH candidate AS (
            SELECT sj.id
            FROM public.scrape_jobs sj
            WHERE sj.status = 'PENDING'
              AND (p_tenant_id IS NULL OR sj.tenant_id = p_tenant_id)
            ORDER BY sj.created_at ASC, sj.id ASC
            LIMIT 1
            FOR UPDATE OF sj SKIP LOCKED
        ),
        claimed AS (
            UPDATE public.scrape_jobs sj
            SET status = 'CLAIMED',
                lease_owner = v_worker,
                lease_token = v_token,
                lease_claimed_at = v_now,
                heartbeat_at = v_now,
                lease_expires_at = v_exp,
                attempt_count = sj.attempt_count + 1,
                updated_at = v_now
            FROM candidate c
            WHERE sj.id = c.id
            RETURNING sj.id, 'scrape'::text, sj.tenant_id, NULL::uuid, sj.lease_token,
                      sj.attempt_count, sj.max_attempts, sj.lease_expires_at, sj.idempotency_key
        )
        SELECT * FROM claimed;
    ELSIF p_job_type = 'sync' THEN
        RETURN QUERY
        WITH candidate AS (
            SELECT sy.id
            FROM public.sync_jobs sy
            WHERE sy.status = 'PENDING'
              AND (p_tenant_id IS NULL OR sy.tenant_id = p_tenant_id)
            ORDER BY sy.created_at ASC, sy.id ASC
            LIMIT 1
            FOR UPDATE OF sy SKIP LOCKED
        ),
        claimed AS (
            UPDATE public.sync_jobs sy
            SET status = 'CLAIMED',
                lease_owner = v_worker,
                lease_token = v_token,
                lease_claimed_at = v_now,
                heartbeat_at = v_now,
                lease_expires_at = v_exp,
                attempt_count = sy.attempt_count + 1,
                updated_at = v_now
            FROM candidate c
            WHERE sy.id = c.id
            RETURNING sy.id, 'sync'::text, sy.tenant_id, sy.store_id, sy.lease_token,
                      sy.attempt_count, sy.max_attempts, sy.lease_expires_at, sy.idempotency_key
        )
        SELECT * FROM claimed;
    ELSE
        RETURN QUERY
        WITH candidate AS (
            SELECT ib.id
            FROM public.import_batches ib
            WHERE ib.lease_status = 'PENDING'
              AND (p_tenant_id IS NULL OR ib.tenant_id = p_tenant_id)
            ORDER BY ib.created_at ASC, ib.id ASC
            LIMIT 1
            FOR UPDATE OF ib SKIP LOCKED
        ),
        claimed AS (
            UPDATE public.import_batches ib
            SET lease_status = 'CLAIMED',
                lease_owner = v_worker,
                lease_token = v_token,
                lease_claimed_at = v_now,
                heartbeat_at = v_now,
                lease_expires_at = v_exp,
                attempt_count = ib.attempt_count + 1,
                updated_at = v_now
            FROM candidate c
            WHERE ib.id = c.id
            RETURNING ib.id, 'import'::text, ib.tenant_id, NULL::uuid, ib.lease_token,
                      ib.attempt_count, ib.max_attempts, ib.lease_expires_at, ib.idempotency_key
        )
        SELECT * FROM claimed;
    END IF;

    DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
END;
$$;
ALTER FUNCTION public.claim_next_worker_job(text, text, integer, uuid) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.claim_next_worker_job(text, text, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_next_worker_job(text, text, integer, uuid) TO syncpricer_app_user;

-- 4.2 Transition CLAIMED -> RUNNING (STA tenant-scoped + fenced)
CREATE OR REPLACE FUNCTION public.start_worker_job(
    p_job_type text,
    p_job_id uuid,
    p_lease_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_tenant_id uuid := security_admin.get_current_tenant_id();
    v_now timestamptz := clock_timestamp();
    v_updated integer := 0;
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot start worker jobs', SESSION_USER USING ERRCODE = '42501';
    END IF;
    IF v_tenant_id IS NULL OR NOT security_admin.has_current_scope('job:manage') THEN
        RAISE EXCEPTION 'STA_MISSING_REQUIRED_SCOPE: Starting worker job requires STA tenant context and job:manage scope'
            USING ERRCODE = '42501';
    END IF;
    IF p_job_type IS NULL OR p_job_type NOT IN ('scrape', 'sync', 'import') OR p_job_id IS NULL OR p_lease_token IS NULL THEN
        RAISE EXCEPTION 'WORKER_INVALID_PARAMS' USING ERRCODE = '22023';
    END IF;

    INSERT INTO security_admin.active_lease_ops (xact_id, pg_backend_pid, tenant_id, actor_role)
    VALUES (v_xact, v_pid, v_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET pg_backend_pid = EXCLUDED.pg_backend_pid, tenant_id = EXCLUDED.tenant_id;

    IF p_job_type = 'scrape' THEN
        UPDATE public.scrape_jobs
        SET status = 'RUNNING', heartbeat_at = v_now, updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id AND lease_token = p_lease_token
          AND status = 'CLAIMED' AND lease_expires_at > v_now;
    ELSIF p_job_type = 'sync' THEN
        UPDATE public.sync_jobs
        SET status = 'RUNNING', heartbeat_at = v_now, updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id AND lease_token = p_lease_token
          AND status = 'CLAIMED' AND lease_expires_at > v_now;
    ELSE
        UPDATE public.import_batches
        SET lease_status = 'RUNNING', heartbeat_at = v_now, updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id AND lease_token = p_lease_token
          AND lease_status = 'CLAIMED' AND lease_expires_at > v_now;
    END IF;

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
    RETURN v_updated = 1;
END;
$$;
ALTER FUNCTION public.start_worker_job(text, uuid, uuid) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.start_worker_job(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_worker_job(text, uuid, uuid) TO syncpricer_app_user;

-- 4.3 Fenced lease heartbeat renewal
CREATE OR REPLACE FUNCTION public.heartbeat_worker_job_lease(
    p_job_type text,
    p_job_id uuid,
    p_lease_token uuid,
    p_lease_seconds integer DEFAULT 60
)
RETURNS TABLE (out_renewed boolean, out_lease_expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_tenant_id uuid := security_admin.get_current_tenant_id();
    v_now timestamptz := clock_timestamp();
    v_exp timestamptz;
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot renew leases', SESSION_USER USING ERRCODE = '42501';
    END IF;
    IF v_tenant_id IS NULL OR NOT security_admin.has_current_scope('job:manage') THEN
        RAISE EXCEPTION 'STA_MISSING_REQUIRED_SCOPE: Lease heartbeat requires STA tenant context and job:manage scope'
            USING ERRCODE = '42501';
    END IF;
    IF p_job_type IS NULL OR p_job_type NOT IN ('scrape', 'sync', 'import') OR p_job_id IS NULL OR p_lease_token IS NULL THEN
        RAISE EXCEPTION 'WORKER_INVALID_PARAMS' USING ERRCODE = '22023';
    END IF;
    IF p_lease_seconds IS NULL OR p_lease_seconds < 5 OR p_lease_seconds > 300 THEN
        RAISE EXCEPTION 'WORKER_INVALID_LEASE_TTL: lease_seconds must be between 5 and 300' USING ERRCODE = '22023';
    END IF;

    v_exp := v_now + make_interval(secs => p_lease_seconds);

    INSERT INTO security_admin.active_lease_ops (xact_id, pg_backend_pid, tenant_id, actor_role)
    VALUES (v_xact, v_pid, v_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET pg_backend_pid = EXCLUDED.pg_backend_pid, tenant_id = EXCLUDED.tenant_id;

    IF p_job_type = 'scrape' THEN
        UPDATE public.scrape_jobs sj
        SET heartbeat_at = v_now, lease_expires_at = v_exp, updated_at = v_now
        WHERE sj.id = p_job_id AND sj.tenant_id = v_tenant_id AND sj.lease_token = p_lease_token
          AND sj.status IN ('CLAIMED', 'RUNNING') AND sj.lease_expires_at > v_now;
    ELSIF p_job_type = 'sync' THEN
        UPDATE public.sync_jobs sy
        SET heartbeat_at = v_now, lease_expires_at = v_exp, updated_at = v_now
        WHERE sy.id = p_job_id AND sy.tenant_id = v_tenant_id AND sy.lease_token = p_lease_token
          AND sy.status IN ('CLAIMED', 'RUNNING') AND sy.lease_expires_at > v_now;
    ELSE
        UPDATE public.import_batches ib
        SET heartbeat_at = v_now, lease_expires_at = v_exp, updated_at = v_now
        WHERE ib.id = p_job_id AND ib.tenant_id = v_tenant_id AND ib.lease_token = p_lease_token
          AND ib.lease_status IN ('CLAIMED', 'RUNNING') AND ib.lease_expires_at > v_now;
    END IF;

    IF FOUND THEN
        DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
        RETURN QUERY SELECT true, v_exp;
    ELSE
        DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
        RETURN QUERY SELECT false, NULL::timestamptz;
    END IF;
END;
$$;
ALTER FUNCTION public.heartbeat_worker_job_lease(text, uuid, uuid, integer) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.heartbeat_worker_job_lease(text, uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.heartbeat_worker_job_lease(text, uuid, uuid, integer) TO syncpricer_app_user;

-- 4.4 Fenced sync chunk idempotency checkpoint
CREATE OR REPLACE FUNCTION public.record_sync_job_chunk(
    p_sync_job_id uuid,
    p_lease_token uuid,
    p_chunk_index integer,
    p_idempotency_key text,
    p_item_count integer,
    p_synced_count integer,
    p_failed_count integer,
    p_status text DEFAULT 'SUCCEEDED'
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_tenant_id uuid := security_admin.get_current_tenant_id();
    v_now timestamptz := clock_timestamp();
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot record sync chunks', SESSION_USER USING ERRCODE = '42501';
    END IF;
    IF v_tenant_id IS NULL OR NOT security_admin.has_current_scope('job:manage') THEN
        RAISE EXCEPTION 'STA_MISSING_REQUIRED_SCOPE: Recording sync chunks requires STA tenant context and job:manage'
            USING ERRCODE = '42501';
    END IF;
    IF p_sync_job_id IS NULL OR p_lease_token IS NULL OR p_chunk_index < 0
       OR p_idempotency_key IS NULL OR btrim(p_idempotency_key) = ''
       OR p_status NOT IN ('SUCCEEDED', 'FAILED') THEN
        RAISE EXCEPTION 'WORKER_INVALID_PARAMS' USING ERRCODE = '22023';
    END IF;

    INSERT INTO security_admin.active_lease_ops (xact_id, pg_backend_pid, tenant_id, actor_role)
    VALUES (v_xact, v_pid, v_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET pg_backend_pid = EXCLUDED.pg_backend_pid, tenant_id = EXCLUDED.tenant_id;

    PERFORM 1
    FROM public.sync_jobs sy
    WHERE sy.id = p_sync_job_id AND sy.tenant_id = v_tenant_id
      AND sy.lease_token = p_lease_token
      AND sy.status IN ('CLAIMED', 'RUNNING')
      AND sy.lease_expires_at > v_now
    FOR UPDATE OF sy;

    IF NOT FOUND THEN
        DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
        RETURN false;
    END IF;

    INSERT INTO public.sync_job_chunks (
        tenant_id, sync_job_id, chunk_index, idempotency_key,
        item_count, synced_count, failed_count, status, lease_token, completed_at
    ) VALUES (
        v_tenant_id, p_sync_job_id, p_chunk_index, p_idempotency_key,
        p_item_count, p_synced_count, p_failed_count, p_status, p_lease_token, v_now
    )
    ON CONFLICT (tenant_id, sync_job_id, chunk_index) DO UPDATE SET
        synced_count = EXCLUDED.synced_count,
        failed_count = EXCLUDED.failed_count,
        status = EXCLUDED.status,
        lease_token = EXCLUDED.lease_token,
        completed_at = v_now
    WHERE public.sync_job_chunks.status = 'FAILED';

    DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
    RETURN true;
END;
$$;
ALTER FUNCTION public.record_sync_job_chunk(uuid, uuid, integer, text, integer, integer, integer, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.record_sync_job_chunk(uuid, uuid, integer, text, integer, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_sync_job_chunk(uuid, uuid, integer, text, integer, integer, integer, text) TO syncpricer_app_user;

-- 4.5 Fenced job completion
CREATE OR REPLACE FUNCTION public.complete_worker_job(
    p_job_type text,
    p_job_id uuid,
    p_lease_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_tenant_id uuid := security_admin.get_current_tenant_id();
    v_now timestamptz := clock_timestamp();
    v_updated integer := 0;
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot complete worker jobs', SESSION_USER USING ERRCODE = '42501';
    END IF;
    IF v_tenant_id IS NULL OR NOT security_admin.has_current_scope('job:manage') THEN
        RAISE EXCEPTION 'STA_MISSING_REQUIRED_SCOPE: Completing worker job requires STA tenant context and job:manage scope'
            USING ERRCODE = '42501';
    END IF;
    IF p_job_type IS NULL OR p_job_type NOT IN ('scrape', 'sync', 'import') OR p_job_id IS NULL OR p_lease_token IS NULL THEN
        RAISE EXCEPTION 'WORKER_INVALID_PARAMS' USING ERRCODE = '22023';
    END IF;

    INSERT INTO security_admin.active_lease_ops (xact_id, pg_backend_pid, tenant_id, actor_role)
    VALUES (v_xact, v_pid, v_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET pg_backend_pid = EXCLUDED.pg_backend_pid, tenant_id = EXCLUDED.tenant_id;

    IF p_job_type = 'scrape' THEN
        UPDATE public.scrape_jobs
        SET status = 'SUCCEEDED',
            completed_at = v_now,
            lease_owner = NULL,
            lease_token = NULL,
            lease_claimed_at = NULL,
            heartbeat_at = NULL,
            lease_expires_at = NULL,
            last_error = NULL,
            updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id AND lease_token = p_lease_token
          AND status IN ('CLAIMED', 'RUNNING') AND lease_expires_at > v_now;
    ELSIF p_job_type = 'sync' THEN
        UPDATE public.sync_jobs
        SET status = 'SUCCEEDED',
            completed_at = v_now,
            lease_owner = NULL,
            lease_token = NULL,
            lease_claimed_at = NULL,
            heartbeat_at = NULL,
            lease_expires_at = NULL,
            last_error = NULL,
            updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id AND lease_token = p_lease_token
          AND status IN ('CLAIMED', 'RUNNING') AND lease_expires_at > v_now;
    ELSE
        UPDATE public.import_batches
        SET lease_status = 'SUCCEEDED',
            lease_owner = NULL,
            lease_token = NULL,
            lease_claimed_at = NULL,
            heartbeat_at = NULL,
            lease_expires_at = NULL,
            last_error = NULL,
            updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id AND lease_token = p_lease_token
          AND lease_status IN ('CLAIMED', 'RUNNING') AND lease_expires_at > v_now;
    END IF;

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
    RETURN v_updated = 1;
END;
$$;
ALTER FUNCTION public.complete_worker_job(text, uuid, uuid) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.complete_worker_job(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_worker_job(text, uuid, uuid) TO syncpricer_app_user;

-- 4.6 Fenced failure -> retry (PENDING) or terminal FAILED / DEAD_LETTER
CREATE OR REPLACE FUNCTION public.fail_worker_job(
    p_job_type text,
    p_job_id uuid,
    p_lease_token uuid,
    p_error_message text,
    p_retryable boolean DEFAULT true
)
RETURNS TABLE (out_outcome text, out_attempt_count integer, out_max_attempts integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_tenant_id uuid := security_admin.get_current_tenant_id();
    v_now timestamptz := clock_timestamp();
    v_safe_err text := left(COALESCE(p_error_message, 'Worker execution failed'), 1000);
    v_att integer;
    v_max integer;
    v_next_status text;
BEGIN
    IF SESSION_USER <> 'syncpricer_app_user' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % cannot fail worker jobs', SESSION_USER USING ERRCODE = '42501';
    END IF;
    IF v_tenant_id IS NULL OR NOT security_admin.has_current_scope('job:manage') THEN
        RAISE EXCEPTION 'STA_MISSING_REQUIRED_SCOPE: Failing worker job requires STA tenant context and job:manage scope'
            USING ERRCODE = '42501';
    END IF;
    IF p_job_type IS NULL OR p_job_type NOT IN ('scrape', 'sync', 'import') OR p_job_id IS NULL OR p_lease_token IS NULL THEN
        RAISE EXCEPTION 'WORKER_INVALID_PARAMS' USING ERRCODE = '22023';
    END IF;

    INSERT INTO security_admin.active_lease_ops (xact_id, pg_backend_pid, tenant_id, actor_role)
    VALUES (v_xact, v_pid, v_tenant_id, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET pg_backend_pid = EXCLUDED.pg_backend_pid, tenant_id = EXCLUDED.tenant_id;

    IF p_job_type = 'scrape' THEN
        SELECT sj.attempt_count, sj.max_attempts INTO v_att, v_max
        FROM public.scrape_jobs sj
        WHERE sj.id = p_job_id AND sj.tenant_id = v_tenant_id AND sj.lease_token = p_lease_token
          AND sj.status IN ('CLAIMED', 'RUNNING') AND sj.lease_expires_at > v_now
        FOR UPDATE OF sj;
    ELSIF p_job_type = 'sync' THEN
        SELECT sy.attempt_count, sy.max_attempts INTO v_att, v_max
        FROM public.sync_jobs sy
        WHERE sy.id = p_job_id AND sy.tenant_id = v_tenant_id AND sy.lease_token = p_lease_token
          AND sy.status IN ('CLAIMED', 'RUNNING') AND sy.lease_expires_at > v_now
        FOR UPDATE OF sy;
    ELSE
        SELECT ib.attempt_count, ib.max_attempts INTO v_att, v_max
        FROM public.import_batches ib
        WHERE ib.id = p_job_id AND ib.tenant_id = v_tenant_id AND ib.lease_token = p_lease_token
          AND ib.lease_status IN ('CLAIMED', 'RUNNING') AND ib.lease_expires_at > v_now
        FOR UPDATE OF ib;
    END IF;

    IF NOT FOUND THEN
        DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
        RETURN QUERY SELECT 'STALE_LEASE'::text, 0, 0;
        RETURN;
    END IF;

    IF COALESCE(p_retryable, true) AND v_att < v_max THEN
        v_next_status := 'PENDING';
    ELSIF COALESCE(p_retryable, true) THEN
        v_next_status := 'DEAD_LETTER';
    ELSE
        v_next_status := 'FAILED';
    END IF;

    IF p_job_type = 'scrape' THEN
        UPDATE public.scrape_jobs
        SET status = v_next_status,
            lease_owner = NULL, lease_token = NULL, lease_claimed_at = NULL,
            heartbeat_at = NULL, lease_expires_at = NULL,
            last_error = v_safe_err, updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id;
    ELSIF p_job_type = 'sync' THEN
        UPDATE public.sync_jobs
        SET status = v_next_status,
            lease_owner = NULL, lease_token = NULL, lease_claimed_at = NULL,
            heartbeat_at = NULL, lease_expires_at = NULL,
            last_error = v_safe_err, updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id;
    ELSE
        UPDATE public.import_batches
        SET lease_status = v_next_status,
            lease_owner = NULL, lease_token = NULL, lease_claimed_at = NULL,
            heartbeat_at = NULL, lease_expires_at = NULL,
            last_error = v_safe_err, updated_at = v_now
        WHERE id = p_job_id AND tenant_id = v_tenant_id;
    END IF;

    IF v_next_status = 'DEAD_LETTER' THEN
        INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
        VALUES (
            v_tenant_id,
            'JOB_DEAD_LETTERED',
            SESSION_USER,
            'worker_fail_rpc',
            jsonb_build_object(
                'job_type', p_job_type,
                'job_id', p_job_id,
                'attempt_count', v_att,
                'max_attempts', v_max,
                'last_error', v_safe_err
            )
        );
    END IF;

    DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
    RETURN QUERY SELECT
        CASE WHEN v_next_status = 'PENDING' THEN 'REQUEUED' ELSE v_next_status END,
        v_att,
        v_max;
END;
$$;
ALTER FUNCTION public.fail_worker_job(text, uuid, uuid, text, boolean) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION public.fail_worker_job(text, uuid, uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fail_worker_job(text, uuid, uuid, text, boolean) TO syncpricer_app_user;

-- 4.7 Concurrent FOR UPDATE SKIP LOCKED OS-SIGKILL Lease Reaper
CREATE OR REPLACE FUNCTION security_admin.reap_expired_worker_leases(
    p_reaper_id text,
    p_batch_limit integer DEFAULT 100
)
RETURNS TABLE (
    out_job_type text,
    out_job_id uuid,
    out_tenant_id uuid,
    out_outcome text,
    out_attempt_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_xact xid8 := pg_current_xact_id();
    v_pid integer := pg_backend_pid();
    v_reaper text := btrim(p_reaper_id);
    v_now timestamptz := clock_timestamp();
    v_remaining integer;
    v_rec RECORD;
    v_next text;
BEGIN
    IF SESSION_USER <> 'syncpricer_retention_worker' THEN
        RAISE EXCEPTION 'SECURITY_VIOLATION: Role % is not authorized to reap expired leases', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF current_setting('max_prepared_transactions')::integer <> 0 THEN
        RAISE EXCEPTION 'PREPARED_TRANSACTIONS_ENABLED: Unsafe cluster configuration' USING ERRCODE = '55000';
    END IF;
    IF p_reaper_id IS NULL OR v_reaper = '' OR char_length(v_reaper) > 128 THEN
        RAISE EXCEPTION 'REAPER_INVALID_ID: reaper_id must be 1..128 non-blank characters' USING ERRCODE = '22023';
    END IF;
    IF p_batch_limit IS NULL OR p_batch_limit < 1 OR p_batch_limit > 1000 THEN
        RAISE EXCEPTION 'REAPER_INVALID_BATCH_LIMIT: p_batch_limit must be between 1 and 1000' USING ERRCODE = '22023';
    END IF;

    v_remaining := p_batch_limit;

    INSERT INTO security_admin.active_lease_ops (xact_id, pg_backend_pid, tenant_id, actor_role)
    VALUES (v_xact, v_pid, NULL, SESSION_USER)
    ON CONFLICT (xact_id) DO UPDATE SET pg_backend_pid = EXCLUDED.pg_backend_pid, tenant_id = NULL, actor_role = EXCLUDED.actor_role;

    -- 1. Reap expired scrape_jobs
    FOR v_rec IN
        SELECT sj.id, sj.tenant_id, sj.lease_owner, sj.lease_token, sj.lease_expires_at, sj.attempt_count, sj.max_attempts
        FROM public.scrape_jobs sj
        WHERE sj.status IN ('CLAIMED', 'RUNNING')
          AND sj.lease_expires_at < v_now
        ORDER BY sj.lease_expires_at ASC, sj.id ASC
        LIMIT v_remaining
        FOR UPDATE OF sj SKIP LOCKED
    LOOP
        v_next := CASE WHEN v_rec.attempt_count < v_rec.max_attempts THEN 'PENDING' ELSE 'DEAD_LETTER' END;
        UPDATE public.scrape_jobs
        SET status = v_next,
            lease_owner = NULL, lease_token = NULL, lease_claimed_at = NULL,
            heartbeat_at = NULL, lease_expires_at = NULL,
            last_error = CASE WHEN v_next = 'DEAD_LETTER' THEN 'LEASE_EXPIRED_MAX_ATTEMPTS' ELSE 'LEASE_EXPIRED_REAPED' END,
            updated_at = v_now
        WHERE id = v_rec.id;

        INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
        VALUES (
            v_rec.tenant_id,
            CASE WHEN v_next = 'DEAD_LETTER' THEN 'JOB_DEAD_LETTERED' ELSE 'JOB_LEASE_REAPED' END,
            SESSION_USER,
            v_reaper,
            jsonb_build_object(
                'job_type', 'scrape',
                'job_id', v_rec.id,
                'previous_lease_owner', v_rec.lease_owner,
                'previous_lease_token', v_rec.lease_token,
                'expired_at', v_rec.lease_expires_at,
                'attempt_count', v_rec.attempt_count,
                'max_attempts', v_rec.max_attempts,
                'next_status', v_next
            )
        );

        out_job_type := 'scrape';
        out_job_id := v_rec.id;
        out_tenant_id := v_rec.tenant_id;
        out_outcome := CASE WHEN v_next = 'PENDING' THEN 'REAPED' ELSE 'DEAD_LETTERED' END;
        out_attempt_count := v_rec.attempt_count;
        RETURN NEXT;
        v_remaining := v_remaining - 1;
    END LOOP;

    -- 2. Reap expired sync_jobs
    IF v_remaining > 0 THEN
        FOR v_rec IN
            SELECT sy.id, sy.tenant_id, sy.lease_owner, sy.lease_token, sy.lease_expires_at, sy.attempt_count, sy.max_attempts
            FROM public.sync_jobs sy
            WHERE sy.status IN ('CLAIMED', 'RUNNING')
              AND sy.lease_expires_at < v_now
            ORDER BY sy.lease_expires_at ASC, sy.id ASC
            LIMIT v_remaining
            FOR UPDATE OF sy SKIP LOCKED
        LOOP
            v_next := CASE WHEN v_rec.attempt_count < v_rec.max_attempts THEN 'PENDING' ELSE 'DEAD_LETTER' END;
            UPDATE public.sync_jobs
            SET status = v_next,
                lease_owner = NULL, lease_token = NULL, lease_claimed_at = NULL,
                heartbeat_at = NULL, lease_expires_at = NULL,
                last_error = CASE WHEN v_next = 'DEAD_LETTER' THEN 'LEASE_EXPIRED_MAX_ATTEMPTS' ELSE 'LEASE_EXPIRED_REAPED' END,
                updated_at = v_now
            WHERE id = v_rec.id;

            INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
            VALUES (
                v_rec.tenant_id,
                CASE WHEN v_next = 'DEAD_LETTER' THEN 'JOB_DEAD_LETTERED' ELSE 'JOB_LEASE_REAPED' END,
                SESSION_USER,
                v_reaper,
                jsonb_build_object(
                    'job_type', 'sync',
                    'job_id', v_rec.id,
                    'previous_lease_owner', v_rec.lease_owner,
                    'previous_lease_token', v_rec.lease_token,
                    'expired_at', v_rec.lease_expires_at,
                    'attempt_count', v_rec.attempt_count,
                    'max_attempts', v_rec.max_attempts,
                    'next_status', v_next
                )
            );

            out_job_type := 'sync';
            out_job_id := v_rec.id;
            out_tenant_id := v_rec.tenant_id;
            out_outcome := CASE WHEN v_next = 'PENDING' THEN 'REAPED' ELSE 'DEAD_LETTERED' END;
            out_attempt_count := v_rec.attempt_count;
            RETURN NEXT;
            v_remaining := v_remaining - 1;
        END LOOP;
    END IF;

    -- 3. Reap expired import_batches execution leases
    IF v_remaining > 0 THEN
        FOR v_rec IN
            SELECT ib.id, ib.tenant_id, ib.lease_owner, ib.lease_token, ib.lease_expires_at, ib.attempt_count, ib.max_attempts
            FROM public.import_batches ib
            WHERE ib.lease_status IN ('CLAIMED', 'RUNNING')
              AND ib.lease_expires_at < v_now
            ORDER BY ib.lease_expires_at ASC, ib.id ASC
            LIMIT v_remaining
            FOR UPDATE OF ib SKIP LOCKED
        LOOP
            v_next := CASE WHEN v_rec.attempt_count < v_rec.max_attempts THEN 'PENDING' ELSE 'DEAD_LETTER' END;
            UPDATE public.import_batches
            SET lease_status = v_next,
                lease_owner = NULL, lease_token = NULL, lease_claimed_at = NULL,
                heartbeat_at = NULL, lease_expires_at = NULL,
                last_error = CASE WHEN v_next = 'DEAD_LETTER' THEN 'LEASE_EXPIRED_MAX_ATTEMPTS' ELSE 'LEASE_EXPIRED_REAPED' END,
                updated_at = v_now
            WHERE id = v_rec.id;

            INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
            VALUES (
                v_rec.tenant_id,
                CASE WHEN v_next = 'DEAD_LETTER' THEN 'JOB_DEAD_LETTERED' ELSE 'JOB_LEASE_REAPED' END,
                SESSION_USER,
                v_reaper,
                jsonb_build_object(
                    'job_type', 'import',
                    'job_id', v_rec.id,
                    'previous_lease_owner', v_rec.lease_owner,
                    'previous_lease_token', v_rec.lease_token,
                    'expired_at', v_rec.lease_expires_at,
                    'attempt_count', v_rec.attempt_count,
                    'max_attempts', v_rec.max_attempts,
                    'next_status', v_next
                )
            );

            out_job_type := 'import';
            out_job_id := v_rec.id;
            out_tenant_id := v_rec.tenant_id;
            out_outcome := CASE WHEN v_next = 'PENDING' THEN 'REAPED' ELSE 'DEAD_LETTERED' END;
            out_attempt_count := v_rec.attempt_count;
            RETURN NEXT;
            v_remaining := v_remaining - 1;
        END LOOP;
    END IF;

    DELETE FROM security_admin.active_lease_ops WHERE xact_id = v_xact;
END;
$$;
ALTER FUNCTION security_admin.reap_expired_worker_leases(text, integer) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.reap_expired_worker_leases(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_admin.reap_expired_worker_leases(text, integer) TO syncpricer_retention_worker;

-- ============================================================================
-- 5. POST-MIGRATION ACL AUDIT & REVOKE TEMPORARY RDS OWNER MEMBERSHIP
-- ============================================================================
DO $$
DECLARE
    v_is_super boolean := false;
    v_bad RECORD;
BEGIN
    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
    IF NOT v_is_super THEN
        EXECUTE format('REVOKE syncpricer_schema_owner FROM %I', CURRENT_USER);
    END IF;

    SELECT p.proname AS obj INTO v_bad
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND p.proname IN (
          'claim_next_worker_job', 'start_worker_job', 'heartbeat_worker_job_lease',
          'record_sync_job_chunk', 'complete_worker_job', 'fail_worker_job',
          'reap_expired_worker_leases', 'protect_worker_lease_columns'
      )
      AND (a.grantee = 0 OR pg_get_userbyid(a.grantee) IN ('syncpricer_audit_reader', 'syncpricer_auth_service'))
    LIMIT 1;
    IF v_bad.obj IS NOT NULL THEN
        RAISE EXCEPTION 'MIGRATION_005_ACL_VIOLATION: Function % has unexpected ACL grant', v_bad.obj
            USING ERRCODE = '42501';
    END IF;
END $$;

COMMIT;
