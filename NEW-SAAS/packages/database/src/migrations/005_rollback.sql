-- ============================================================================
-- Rollback: 005_rollback.sql
-- Reverses Migration 005 (Issue L Worker Leases, Fencing & Reaper).
--
-- Rollback Safety Rules:
--   1. Refuses rollback if ANY active ('CLAIMED' or 'RUNNING') lease exists across
--      scrape_jobs, sync_jobs, or import_batches so live workers cannot lose leases.
--   2. Refuses rollback if unacknowledged 'DEAD_LETTER' jobs exist unless resolved.
--   3. Preserves all business rows in scrape_jobs, sync_jobs, import_batches, and
--      immutable audit records in system_audit_logs.
-- ============================================================================

BEGIN;

DO $$
DECLARE
    v_ver_num integer := current_setting('server_version_num')::integer;
    v_is_super boolean := false;
    v_active_count bigint := 0;
    v_dlq_count bigint := 0;
BEGIN
    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
    IF NOT v_is_super AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_schema_owner') THEN
        IF v_ver_num >= 160000 THEN
            EXECUTE format('GRANT syncpricer_schema_owner TO %I WITH SET TRUE', CURRENT_USER);
        ELSE
            EXECUTE format('GRANT syncpricer_schema_owner TO %I', CURRENT_USER);
        END IF;
    END IF;

    IF to_regclass('public.scrape_jobs') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scrape_jobs' AND column_name = 'lease_token') THEN
        SELECT count(*) INTO v_active_count FROM public.scrape_jobs WHERE status IN ('CLAIMED', 'RUNNING');
        IF v_active_count > 0 THEN
            RAISE EXCEPTION 'MIGRATION_005_ROLLBACK_BLOCKED: % active lease(s) in public.scrape_jobs', v_active_count
                USING ERRCODE = '55000';
        END IF;
        SELECT count(*) INTO v_dlq_count FROM public.scrape_jobs WHERE status = 'DEAD_LETTER';
        IF v_dlq_count > 0 THEN
            RAISE EXCEPTION 'MIGRATION_005_ROLLBACK_BLOCKED: % DEAD_LETTER job(s) in public.scrape_jobs', v_dlq_count
                USING ERRCODE = '55000';
        END IF;
    END IF;

    IF to_regclass('public.sync_jobs') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'sync_jobs' AND column_name = 'lease_token') THEN
        SELECT count(*) INTO v_active_count FROM public.sync_jobs WHERE status IN ('CLAIMED', 'RUNNING');
        IF v_active_count > 0 THEN
            RAISE EXCEPTION 'MIGRATION_005_ROLLBACK_BLOCKED: % active lease(s) in public.sync_jobs', v_active_count
                USING ERRCODE = '55000';
        END IF;
        SELECT count(*) INTO v_dlq_count FROM public.sync_jobs WHERE status = 'DEAD_LETTER';
        IF v_dlq_count > 0 THEN
            RAISE EXCEPTION 'MIGRATION_005_ROLLBACK_BLOCKED: % DEAD_LETTER job(s) in public.sync_jobs', v_dlq_count
                USING ERRCODE = '55000';
        END IF;
    END IF;

    IF to_regclass('public.import_batches') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'import_batches' AND column_name = 'lease_status') THEN
        SELECT count(*) INTO v_active_count FROM public.import_batches WHERE lease_status IN ('CLAIMED', 'RUNNING');
        IF v_active_count > 0 THEN
            RAISE EXCEPTION 'MIGRATION_005_ROLLBACK_BLOCKED: % active lease(s) in public.import_batches', v_active_count
                USING ERRCODE = '55000';
        END IF;
        SELECT count(*) INTO v_dlq_count FROM public.import_batches WHERE lease_status = 'DEAD_LETTER';
        IF v_dlq_count > 0 THEN
            RAISE EXCEPTION 'MIGRATION_005_ROLLBACK_BLOCKED: % DEAD_LETTER batch(es) in public.import_batches', v_dlq_count
                USING ERRCODE = '55000';
        END IF;
    END IF;
END $$;

-- 1. Drop Migration 005 functions & triggers
DROP TRIGGER IF EXISTS trg_protect_scrape_jobs_lease ON public.scrape_jobs;
DROP TRIGGER IF EXISTS trg_protect_sync_jobs_lease ON public.sync_jobs;
DROP TRIGGER IF EXISTS trg_protect_import_batches_lease ON public.import_batches;

DROP FUNCTION IF EXISTS security_admin.reap_expired_worker_leases(text, integer);
DROP FUNCTION IF EXISTS public.fail_worker_job(text, uuid, uuid, text, boolean);
DROP FUNCTION IF EXISTS public.complete_worker_job(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.record_sync_job_chunk(uuid, uuid, integer, text, integer, integer, integer, text);
DROP FUNCTION IF EXISTS public.heartbeat_worker_job_lease(text, uuid, uuid, integer);
DROP FUNCTION IF EXISTS public.start_worker_job(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.claim_next_worker_job(text, text, integer, uuid);
DROP FUNCTION IF EXISTS security_admin.protect_worker_lease_columns();

-- 2. Drop Migration 005 policies & owner grants added specifically by Migration 005
DROP POLICY IF EXISTS system_audit_insert_lease_events_owner ON public.system_audit_logs;
DROP POLICY IF EXISTS scrape_jobs_lease_owner_rw ON public.scrape_jobs;
DROP POLICY IF EXISTS sync_jobs_lease_owner_rw ON public.sync_jobs;
DROP POLICY IF EXISTS import_batches_lease_owner_rw ON public.import_batches;
REVOKE INSERT ON public.scrape_jobs, public.sync_jobs FROM syncpricer_schema_owner;
REVOKE SELECT, INSERT, UPDATE ON public.import_batches FROM syncpricer_schema_owner;

-- 3. Drop sync_job_chunks & active_lease_ops
DROP TABLE IF EXISTS public.sync_job_chunks;
DROP TABLE IF EXISTS security_admin.active_lease_ops;

-- 4. Drop Migration 005 indexes, constraints & columns on scrape_jobs, sync_jobs, import_batches
DROP INDEX IF EXISTS public.idx_scrape_jobs_pending_claim;
DROP INDEX IF EXISTS public.idx_scrape_jobs_expired_lease;
DROP INDEX IF EXISTS public.uq_scrape_jobs_tenant_idempotency;
ALTER TABLE public.scrape_jobs
    DROP CONSTRAINT IF EXISTS chk_scrape_jobs_lease_invariant,
    DROP CONSTRAINT IF EXISTS chk_scrape_jobs_attempts,
    DROP CONSTRAINT IF EXISTS chk_scrape_jobs_status,
    DROP COLUMN IF EXISTS lease_owner,
    DROP COLUMN IF EXISTS lease_token,
    DROP COLUMN IF EXISTS lease_claimed_at,
    DROP COLUMN IF EXISTS heartbeat_at,
    DROP COLUMN IF EXISTS lease_expires_at,
    DROP COLUMN IF EXISTS attempt_count,
    DROP COLUMN IF EXISTS max_attempts,
    DROP COLUMN IF EXISTS idempotency_key,
    DROP COLUMN IF EXISTS last_error,
    DROP COLUMN IF EXISTS payload,
    DROP COLUMN IF EXISTS updated_at;

DROP INDEX IF EXISTS public.idx_sync_jobs_pending_claim;
DROP INDEX IF EXISTS public.idx_sync_jobs_expired_lease;
DROP INDEX IF EXISTS public.uq_sync_jobs_tenant_idempotency;
ALTER TABLE public.sync_jobs
    DROP CONSTRAINT IF EXISTS chk_sync_jobs_lease_invariant,
    DROP CONSTRAINT IF EXISTS chk_sync_jobs_attempts,
    DROP CONSTRAINT IF EXISTS chk_sync_jobs_status,
    DROP CONSTRAINT IF EXISTS uq_sync_jobs_tenant_id,
    DROP COLUMN IF EXISTS lease_owner,
    DROP COLUMN IF EXISTS lease_token,
    DROP COLUMN IF EXISTS lease_claimed_at,
    DROP COLUMN IF EXISTS heartbeat_at,
    DROP COLUMN IF EXISTS lease_expires_at,
    DROP COLUMN IF EXISTS attempt_count,
    DROP COLUMN IF EXISTS max_attempts,
    DROP COLUMN IF EXISTS idempotency_key,
    DROP COLUMN IF EXISTS last_error,
    DROP COLUMN IF EXISTS payload,
    DROP COLUMN IF EXISTS updated_at;

DROP INDEX IF EXISTS public.idx_import_batches_pending_claim;
DROP INDEX IF EXISTS public.idx_import_batches_expired_lease;
DROP INDEX IF EXISTS public.uq_import_batches_tenant_idempotency;
ALTER TABLE public.import_batches
    DROP CONSTRAINT IF EXISTS chk_import_batches_lease_invariant,
    DROP CONSTRAINT IF EXISTS chk_import_batches_attempts,
    DROP CONSTRAINT IF EXISTS chk_import_batches_lease_status,
    DROP COLUMN IF EXISTS lease_status,
    DROP COLUMN IF EXISTS lease_owner,
    DROP COLUMN IF EXISTS lease_token,
    DROP COLUMN IF EXISTS lease_claimed_at,
    DROP COLUMN IF EXISTS heartbeat_at,
    DROP COLUMN IF EXISTS lease_expires_at,
    DROP COLUMN IF EXISTS attempt_count,
    DROP COLUMN IF EXISTS max_attempts,
    DROP COLUMN IF EXISTS idempotency_key,
    DROP COLUMN IF EXISTS last_error;

DO $$
DECLARE
    v_is_super boolean := false;
BEGIN
    SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
    IF NOT v_is_super AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_schema_owner') THEN
        EXECUTE format('REVOKE syncpricer_schema_owner FROM %I', CURRENT_USER);
    END IF;
END $$;

COMMIT;
