# SYNCPRICER PHASE 3.3 — REVISION 6.30 SECURITY & ARCHITECTURE RECONCILIATION EVIDENCE REPORT

**Report ID:** SP-REPORT-PHASE-3-3-REV6.30  
**Date:** November 26, 2026  
**Authorization Mode:** Documentation & Architecture Specification Correction Only (**Implementation NOT Authorized**)  
**Target Repo:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (`master @ b0ec9d6`)  
**Read-Only Reference Repo:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`main @ d0c8c3e` — Untouched)  

> [!CAUTION]
> **DOCUMENTATION & ARCHITECTURE SPECIFICATION ONLY — IMPLEMENTATION NOT AUTHORIZED**  
> Phase 3.3 implementation has **NOT** been authorized. Zero application source files, tests, database schemas, or migrations in `NEW-SAAS` have been implemented or executed. `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly untouched and read-only.

---

## 1. Executive Summary & Revision 6.30 Scope Status

Revision 6.30 closes the remaining **dirty-legacy catalog ACL inspection** finding from the conditional Revision 6.29 review and verifies **`INHERIT` vs `NOINHERIT` + `SET ROLE`** membership semantics for the segregated **Decision L.1** governance proposal across **8 synchronized Markdown documents** in **3 active mirror directories** (24 synchronized file instances; `Downloads` excluded per owner instruction). All core SQL DDL, full catalog `aclexplode` fail-closed checks (`pg_database`, `pg_namespace`, `pg_class`, `pg_proc`, `pg_default_acl`), rogue pre-existing grantee & non-`PUBLIC` default privilege tests, value-based product `INSERT`/`UPDATE` checks, append-only retention audit checks, and `NOINHERIT`/`INHERIT` `Decision L.1` tests were executed in isolated in-memory **PostgreSQL 18.6 WASM (`PGlite 0.5.16`)** instances with `pgcrypto` (`scratch/verify_rev6_30_sql.mjs`). Separately, a read-only `npm test` run confirmed only the **existing Stage 1–3.2 baseline suite** (**333 passing, 0 failing across 19 suites** in 28 existing files); **zero** Phase 3.3 TypeScript tests exist or have been run.

| Rev 6.30 Item | Design Scope & Closure Mechanism | Revision 6.30 Verification & Status |
| :--- | :--- | :--- |
| **1. Comprehensive Dirty-Legacy Catalog ACL Audit** | `-- 1b` revokes `CREATE` on DB from `PUBLIC` and `ALL` on DB from the 5 managed roles plus tables/sequences/functions/schemas; `-- 1c` inspects full `aclexplode` ACLs across `pg_database.datacl`, `pg_namespace.nspacl`, `pg_class.relacl`, `pg_proc.proacl`, and `pg_default_acl.defaclacl`, failing closed (`LEGACY_ACL_CONTRACT_VIOLATION`) on any unexpected grantee or residual default privilege | Verified in `dbUpgrade` `PGlite` instance against rogue pre-existing grantees on `DATABASE` (`CREATE`), `SCHEMA public`, `public.legacy_seq`, `public.digest`, and `ALTER DEFAULT PRIVILEGES` for both `rogue_user` and `PUBLIC` |
| **2. Decision L.1 `INHERIT` / `NOINHERIT` + `SET ROLE` Semantics** | `GRANT EXECUTE ... TO syncpricer_governance_admin` enforces active privilege at call time (blocking `NOINHERIT` before `SET ROLE`); internal `pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')` + runtime-role blocklist supports both `INHERIT` logins and hardened `NOINHERIT + SET ROLE` sessions while auditing authenticated `SESSION_USER` | **Strictly `PENDING OWNER APPROVAL`**; both `compliance_officer` (`INHERIT`) and `compliance_officer_noinherit` (blocked before `SET ROLE`, succeeding after `SET ROLE syncpricer_governance_admin`) verified in `dbGovProposal` `PGlite` instance; native PG operator login test remains a required staging gate |
| **3. Value-Based Product `INSERT`, Bidirectional Membership & Retention Audit** | Locked-in value-based `public.products` `INSERT` contract, outgoing/reverse `pg_auth_members` checks, custom schema fail-closed (`LEGACY_SCHEMA_CONTRACT_VIOLATION`), bidirectional `chk_retention_auth_metadata`, and append-only `public.system_audit_logs` trigger preserved intact | All preserved assertions re-executed and passed in `PGlite` 18.6 |

---

## 2. Re-Engineered PostgreSQL Security Model & Privilege Matrices

### 2.1 Five-Role Hardened Architecture & Non-Interactive Service Login Clarification
*(Directly reconciled between Architecture §8.3, Source §6.3, and executable DDL.)*
- `syncpricer_schema_owner`: `NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS`. Owns schemas, tables, triggers, and `SECURITY DEFINER` functions. Holds execute only on `hmac`, `digest`, `gen_random_bytes`. Holds zero broad `USING (true)` policies; outside an active `retention_purge` or `auth_lookup` transaction, `SET ROLE syncpricer_schema_owner` sees **0 rows** in `price_history`, `retention_policies`, `users`, and `tenant_memberships`.
- `syncpricer_auth_service`: `LOGIN NOSUPERUSER ... NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10`. Non-interactive backend service account. Only holds `EXECUTE` on `consume_sta_token` and `authenticate_user_lookup`.
- `syncpricer_app_user`: `LOGIN NOSUPERUSER ... NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 100`. Non-interactive PgBouncer pool role. Holds zero direct DML on `security_admin.*` and zero `DELETE` on history/audit tables.
- `syncpricer_retention_worker`: `LOGIN NOSUPERUSER ... NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5`. Non-interactive worker role. Holds zero direct table privileges; only holds `EXECUTE` on `purge_tenant_data_atomic`, `prune_abandoned_tenant_contexts`, and `get_retention_purge_tenant_id`.
- `syncpricer_audit_reader`: **`NOLOGIN NOSUPERUSER ... NOINHERIT NOREPLICATION NOBYPASSRLS`**. Zero schema `USAGE`, zero table grants, zero active RLS policies pending Owner Decision E.

### 2.2 Complete Table & Command Privilege Matrix (All 17 Physical DDL Tables)
| Schema & Table | `syncpricer_auth_service` | `syncpricer_app_user` | `syncpricer_retention_worker` | `syncpricer_audit_reader` | `syncpricer_schema_owner` (Only via `SECURITY DEFINER`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `security_admin.sta_signing_keys` | **NONE** | **NONE** | **NONE** | **NONE** | `SELECT` (gated by `SESSION_USER = 'syncpricer_auth_service'`) |
| `security_admin.nonce_tombstones` | **NONE** | **NONE** | **NONE** | **NONE** | `SELECT, INSERT, UPDATE` (role-gated + immutable trigger) |
| `security_admin.active_tenant_transactions` | **NONE** | **NONE** | **NONE** | **NONE** | `SELECT, INSERT, UPDATE (WITH CHECK false), DELETE` (role/xid8-gated) |
| `security_admin.active_auth_lookups` | **NONE** | **NONE** | **NONE** | **NONE** | `SELECT, INSERT, DELETE` (`auth_service + xid8` gated) |
| `public.tenants` | **NONE** | `SELECT` (`tenant:read`) | **NONE** | **NONE** | Owner (`FORCE RLS`, 0 policies) |
| `public.users` | **NONE** (via `authenticate_user_lookup`) | `SELECT (id,email,first_name,last_name,is_email_verified,created_at)` (`user:read` + active membership) | **NONE** | **NONE** | `SELECT` (gated strictly by `get_auth_lookup_email()`) |
| `public.tenant_memberships` | **NONE** | `SELECT` (`user:read`), `INSERT/UPDATE/DELETE` (`user:admin`) | **NONE** | **NONE** | `SELECT` (gated strictly by `get_auth_lookup_email()`) |
| `public.stores` | **NONE** | `SELECT` (`store:read`), `INSERT/UPDATE/DELETE` (`store:write`) | **NONE** | **NONE** | Owner (`FORCE RLS`) |
| `public.products` | **NONE** | `SELECT`, `INSERT` (`product:create` + `INSERT` price/stock trigger), `DELETE` (`product:delete`), Col `UPDATE` + `UPDATE` trigger | **NONE** | **NONE** | Owner (`FORCE RLS`) |
| `public.price_history` | **NONE** | `SELECT` (`product:read`), `INSERT` (`price:write`) | **NONE** | **NONE** | `SELECT, UPDATE (WITH CHECK false), DELETE` (gated by `get_retention_purge_tenant_id()` & `!is_legal_hold`) |
| `public.competitor_urls` | **NONE** | `SELECT` (`competitor:read`), `INSERT/UPDATE/DELETE` (`competitor:write`) | **NONE** | **NONE** | Owner (`FORCE RLS`) |
| `public.scrape_jobs` | **NONE** | `SELECT` (`job:read` OR `job:manage`), `INSERT/UPDATE` (`job:manage`) | **NONE** | **NONE** | `SELECT, UPDATE (WITH CHECK false), DELETE` (gated by `get_retention_purge_tenant_id()` & `!is_legal_hold`) |
| `public.sync_jobs` | **NONE** | `SELECT` (`job:read` OR `job:manage`), `INSERT/UPDATE` (`job:manage`) | **NONE** | **NONE** | `SELECT, UPDATE (WITH CHECK false), DELETE` (gated by `get_retention_purge_tenant_id()` & `!is_legal_hold`) |
| `public.store_field_mappings` | **NONE** | `SELECT` (`mapping:read`), `INSERT/UPDATE/DELETE` (`mapping:manage`) | **NONE** | **NONE** | Owner (`FORCE RLS`) |
| `public.audit_logs` | **NONE** | `SELECT` (`audit:read`), `INSERT` (`audit:write`) | **NONE** | **NONE** | Owner (`FORCE RLS`) |
| `public.system_audit_logs` | **NONE** | `INSERT` (`audit:write`) | **NONE** | **NONE** | `INSERT` (gated `tenant_id = get_retention_purge_tenant_id()`) |
| `public.retention_policies` | **NONE** | `SELECT`, Col `INSERT/UPDATE` (`operational_retention_days` ONLY via `retention:admin`; zero access to `is_purge_authorized`) | **NONE** | **NONE** | `SELECT` (gated `tenant_id = get_retention_purge_tenant_id()`) |

*(Note: All remaining 9 baseline Stage 1–3.2 `schema.sql` tables — `product_categories`, `product_brands`, `import_batches`, `import_batch_rows`, `import_snapshots`, `api_keys`, `product_store_mappings`, `webhook_subscriptions`, `webhook_deliveries` — plus Decision A.1 provisional `store_endpoint_configurations` are explicitly scheduled for upgrade in Migration `004` upon implementation authorization.)*

---

## 3. Complete Executable SQL Schema, Roles, Functions & RLS Specification

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS security_admin;

-- 1. ROLES (Hardened Idempotent Create + Attribute Reconciliation + Membership Fail-Closed)
DO $$
DECLARE
    v_bad_member RECORD;
    v_bad_role RECORD;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_schema_owner') THEN
        CREATE ROLE syncpricer_schema_owner WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_schema_owner WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_auth_service') THEN
        CREATE ROLE syncpricer_auth_service WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
    END IF;
    ALTER ROLE syncpricer_auth_service WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_app_user') THEN
        CREATE ROLE syncpricer_app_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 100;
    END IF;
    ALTER ROLE syncpricer_app_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 100;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_retention_worker') THEN
        CREATE ROLE syncpricer_retention_worker WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;
    END IF;
    ALTER ROLE syncpricer_retention_worker WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_audit_reader') THEN
        CREATE ROLE syncpricer_audit_reader WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_audit_reader WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

    -- Fail closed if any managed role holds unexpected membership OR has unexpected members granted into it
    SELECT r.rolname AS member_role, g.rolname AS parent_role
    INTO v_bad_member
    FROM pg_auth_members m
    JOIN pg_roles r ON r.oid = m.member
    JOIN pg_roles g ON g.oid = m.roleid
    WHERE r.rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    OR g.rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'ROLE_CONTRACT_VIOLATION: Unexpected role membership (% -> %)',
            v_bad_member.member_role, v_bad_member.parent_role
            USING ERRCODE = '42501';
    END IF;

    -- Post-reconciliation contract verification across all 5 managed roles
    SELECT rolname INTO v_bad_role
    FROM pg_roles
    WHERE rolname IN (
        'syncpricer_schema_owner', 'syncpricer_auth_service', 'syncpricer_app_user',
        'syncpricer_retention_worker', 'syncpricer_audit_reader'
    )
    AND (
        rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls
        OR (rolname IN ('syncpricer_schema_owner', 'syncpricer_audit_reader') AND rolcanlogin)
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
END $$;

-- 1b. DATABASE, SCHEMA & LEGACY OBJECT PRIVS SWEEP (Fail-Closed on Unexpected Custom Schemas)
DO $$
DECLARE
    v_db_name text := current_database();
    v_unexpected_schema text;
BEGIN
    EXECUTE format(
        'REVOKE CREATE ON DATABASE %I FROM PUBLIC',
        v_db_name
    );
    EXECUTE format(
        'REVOKE ALL ON DATABASE %I FROM syncpricer_schema_owner, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader',
        v_db_name
    );

    SELECT nspname INTO v_unexpected_schema
    FROM pg_namespace
    WHERE nspname NOT IN ('public', 'security_admin', 'pg_catalog', 'information_schema')
      AND nspname NOT LIKE 'pg\_%' ESCAPE '\'
    ORDER BY nspname
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_SCHEMA_CONTRACT_VIOLATION: Unexpected custom schema % must be audited and remediated before Phase 3.3 rollout',
            v_unexpected_schema
            USING ERRCODE = '42501';
    END IF;
END $$;

REVOKE ALL ON SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public, security_admin FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT EXECUTE ON FUNCTION public.hmac(bytea, bytea, text), public.digest(bytea, text), public.gen_random_bytes(integer) TO syncpricer_schema_owner;
GRANT USAGE ON SCHEMA public TO syncpricer_app_user, syncpricer_retention_worker, syncpricer_auth_service, syncpricer_schema_owner;
GRANT USAGE ON SCHEMA security_admin TO syncpricer_app_user, syncpricer_retention_worker, syncpricer_auth_service, syncpricer_schema_owner;
GRANT ALL ON SCHEMA public, security_admin TO syncpricer_schema_owner;

ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE syncpricer_schema_owner IN SCHEMA security_admin REVOKE ALL ON FUNCTIONS FROM PUBLIC;

-- 1c. FAIL-CLOSED RESIDUAL ACL AUDIT (Database, Schemas, Tables/Sequences, Functions & Default Privileges)
DO $$
DECLARE
    v_bad_acl RECORD;
BEGIN
    -- Database ACL: disallow PUBLIC CREATE and any non-owner direct database grantee
    SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_database d
    CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) a
    WHERE d.datname = current_database()
      AND (
          (a.grantee = 0 AND a.privilege_type NOT IN ('CONNECT', 'TEMPORARY'))
          OR (a.grantee <> 0 AND a.grantee <> d.datdba)
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Database % has unexpected ACL grant (% on %) to %',
            current_database(), v_bad_acl.privilege_type, 'DATABASE', v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Schema ACL (public, security_admin): disallow PUBLIC, arbitrary grantees, audit_reader, or CREATE on runtime roles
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
                  'syncpricer_app_user', 'syncpricer_retention_worker'
              )
              AND a.grantee <> n.nspowner
              AND pg_get_userbyid(a.grantee) <> 'pg_database_owner'
          )
          OR (
              pg_get_userbyid(a.grantee) IN ('syncpricer_auth_service', 'syncpricer_app_user', 'syncpricer_retention_worker')
              AND a.privilege_type <> 'USAGE'
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Schema % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Relation & Sequence ACL (public, security_admin): fail closed on PUBLIC or any non-owner residual grantee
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
          OR (a.grantee <> c.relowner AND pg_get_userbyid(a.grantee) <> 'syncpricer_schema_owner')
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Object % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Function & Procedure ACL (public, security_admin): fail closed on PUBLIC or any residual grantee (except pgcrypto owner grants)
    SELECT n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS object_name,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
           a.privilege_type
    INTO v_bad_acl
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE n.nspname IN ('public', 'security_admin')
      AND (
          a.grantee = 0
          OR (
              a.grantee <> p.proowner
              AND NOT (
                  pg_get_userbyid(a.grantee) = 'syncpricer_schema_owner'
                  AND n.nspname = 'public'
                  AND p.proname IN ('hmac', 'digest', 'gen_random_bytes')
              )
          )
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'LEGACY_ACL_CONTRACT_VIOLATION: Routine % has unexpected ACL grant (%) to %',
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;

    -- Default Privileges ACL (pg_default_acl): fail closed on any non-grantor entry (PUBLIC or any role across tables/sequences/functions/types)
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
            v_bad_acl.object_name, v_bad_acl.privilege_type, v_bad_acl.grantee
            USING ERRCODE = '42501';
    END IF;
END $$;

-- 2. SECURITY_ADMIN INFRASTRUCTURE TABLES
CREATE TABLE security_admin.sta_signing_keys (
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
REVOKE ALL ON TABLE security_admin.sta_signing_keys FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT ON TABLE security_admin.sta_signing_keys TO syncpricer_schema_owner;
CREATE POLICY sta_keys_owner_select ON security_admin.sta_signing_keys FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service');

CREATE TABLE security_admin.nonce_tombstones (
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
REVOKE ALL ON TABLE security_admin.nonce_tombstones FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE ON TABLE security_admin.nonce_tombstones TO syncpricer_schema_owner;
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
CREATE TRIGGER trg_protect_tombstones_dml BEFORE UPDATE OR DELETE ON security_admin.nonce_tombstones
    FOR EACH ROW EXECUTE FUNCTION security_admin.fn_protect_nonce_tombstones();
CREATE TRIGGER trg_protect_tombstones_truncate BEFORE TRUNCATE ON security_admin.nonce_tombstones
    FOR EACH STATEMENT EXECUTE FUNCTION security_admin.fn_protect_nonce_tombstones();

CREATE UNLOGGED TABLE security_admin.active_tenant_transactions (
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
REVOKE ALL ON TABLE security_admin.active_tenant_transactions FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE security_admin.active_tenant_transactions TO syncpricer_schema_owner;
CREATE POLICY active_tx_owner_select ON security_admin.active_tenant_transactions FOR SELECT TO syncpricer_schema_owner
    USING (xact_id = pg_current_xact_id_if_assigned() OR (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0));
CREATE POLICY active_tx_owner_insert ON security_admin.active_tenant_transactions FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER IN ('syncpricer_app_user', 'syncpricer_retention_worker') AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY active_tx_owner_update_lock ON security_admin.active_tenant_transactions FOR UPDATE TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0)
    WITH CHECK (false);
CREATE POLICY active_tx_owner_delete ON security_admin.active_tenant_transactions FOR DELETE TO syncpricer_schema_owner
    USING ((SESSION_USER = 'syncpricer_app_user' AND xact_id = pg_current_xact_id_if_assigned()) OR (SESSION_USER = 'syncpricer_retention_worker' AND current_setting('max_prepared_transactions')::integer = 0));

CREATE UNLOGGED TABLE security_admin.active_auth_lookups (
    xact_id xid8 PRIMARY KEY,
    backend_pid integer NOT NULL,
    normalized_email text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_auth_lookups OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_auth_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_auth_lookups FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security_admin.active_auth_lookups FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, DELETE ON TABLE security_admin.active_auth_lookups TO syncpricer_schema_owner;
CREATE POLICY auth_lookup_owner_select ON security_admin.active_auth_lookups FOR SELECT TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY auth_lookup_owner_insert ON security_admin.active_auth_lookups FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());
CREATE POLICY auth_lookup_owner_delete ON security_admin.active_auth_lookups FOR DELETE TO syncpricer_schema_owner
    USING (SESSION_USER = 'syncpricer_auth_service' AND xact_id = pg_current_xact_id_if_assigned());

-- 3. CORE HELPER & CRYPTO FUNCTIONS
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

    SELECT u.id, u.email::text, u.password_hash::text, u.is_email_verified
    INTO v_user
    FROM public.users u
    WHERE lower(u.email) = v_norm_email;

    IF FOUND THEN
        SELECT COALESCE(
            jsonb_agg(jsonb_build_object('tenant_id', tm.tenant_id, 'role', tm.role) ORDER BY tm.tenant_id),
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

-- 4. PHASE 1: TOKEN CONSUMPTION & TOMBSTONE CREATION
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

    -- Format: STA|v2|key_id|tenant_id|subject|cluster|db|op_class|scopes|issued_at|expires_at|nonce|sig_hex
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

    -- Signed bytes = exact UTF-8 representation prior to final '|sig_hex' (length - 65)
    v_payload := substring(p_sta_token FROM 1 FOR (char_length(p_sta_token) - 65));

    -- Scope canonicalization & allowlist validation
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

    -- Operation class binding check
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

    -- Signing key retrieval with positive state & activation window checks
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

    -- Constant-time HMAC-SHA256 verification
    v_computed_sig := hmac(convert_to(v_payload, 'UTF8'), v_key_rec.key_secret, 'sha256');
    v_received_sig_bytes := decode(v_received_sig, 'hex');
    IF NOT security_admin.constant_time_bytea_equals(v_computed_sig, v_received_sig_bytes) THEN
        RAISE EXCEPTION 'INVALID_STA_SIGNATURE' USING ERRCODE = '28000';
    END IF;

    -- Cluster, DB, and Timestamp checks AFTER cryptographic verification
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

    -- Generate 256-bit proof-of-possession secret & permanent tombstone
    v_claim_id := gen_random_uuid();
    v_auth_secret := gen_random_bytes(32);
    v_secret_hash := digest(v_auth_secret, 'sha256');
    v_token_hash := encode(digest(convert_to(p_sta_token, 'UTF8'), 'sha256'), 'hex');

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

-- 5. PHASE 2: CONTEXT ACTIVATION & LIFECYCLE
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

    v_secret_digest := digest(p_authorization_secret, 'sha256');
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

-- 6. ALL TENANT & SECURITY TABLES UNDER FORCE ROW LEVEL SECURITY
CREATE TABLE public.tenants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug varchar(64) UNIQUE NOT NULL,
    name varchar(255) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.tenants OWNER TO syncpricer_schema_owner;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenants FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT ON public.tenants TO syncpricer_app_user, syncpricer_schema_owner;
CREATE POLICY tenants_select_app ON public.tenants FOR SELECT TO syncpricer_app_user
    USING (id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('tenant:read'));

CREATE TABLE public.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email varchar(255) UNIQUE NOT NULL,
    password_hash varchar(255) NOT NULL,
    first_name varchar(100),
    last_name varchar(100),
    is_email_verified boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.users OWNER TO syncpricer_schema_owner;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.users FROM PUBLIC, syncpricer_app_user, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
-- Column-level SELECT on non-credential columns ONLY (password_hash excluded!)
GRANT SELECT (id, email, first_name, last_name, is_email_verified, created_at) ON public.users TO syncpricer_app_user;
GRANT SELECT, INSERT, UPDATE ON public.users TO syncpricer_schema_owner;

CREATE TABLE public.tenant_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('owner', 'admin', 'operator', 'viewer')),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, user_id)
);
ALTER TABLE public.tenant_memberships OWNER TO syncpricer_schema_owner;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenant_memberships FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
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
-- Narrow, transaction-scoped global auth lookup policy ONLY for active lookup email (zero USING (true))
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

CREATE TABLE public.stores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name varchar(255) NOT NULL,
    platform varchar(50) NOT NULL,
    url varchar(500) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id)
);
ALTER TABLE public.stores OWNER TO syncpricer_schema_owner;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.stores FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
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

CREATE TABLE public.products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    sku varchar(100) NOT NULL,
    name varchar(500) NOT NULL,
    retail_price numeric(15,2) NOT NULL DEFAULT 0.00,
    cost_price numeric(15,2) NOT NULL DEFAULT 0.00,
    compare_at_price numeric(15,2),
    currency varchar(3) NOT NULL DEFAULT 'USD',
    stock_quantity integer NOT NULL DEFAULT 0,
    stock_status varchar(32) NOT NULL DEFAULT 'in_stock',
    description text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, sku)
);
ALTER TABLE public.products OWNER TO syncpricer_schema_owner;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.products FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT, DELETE ON public.products TO syncpricer_app_user;
-- Column-level UPDATE grant excludes id, tenant_id, sku, created_at
GRANT UPDATE (retail_price, cost_price, compare_at_price, currency, stock_quantity, stock_status, name, description, is_active, updated_at) ON public.products TO syncpricer_app_user;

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
        OR NEW.description IS DISTINCT FROM OLD.description
        OR NEW.is_active IS DISTINCT FROM OLD.is_active)
       AND NOT security_admin.has_current_scope('product:update') THEN
        RAISE EXCEPTION 'INSUFFICIENT_SCOPE: Product metadata mutation requires product:update' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION security_admin.enforce_product_column_scopes() OWNER TO syncpricer_schema_owner;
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

CREATE TABLE public.price_history (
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
REVOKE ALL ON public.price_history FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT ON public.price_history TO syncpricer_app_user;
GRANT SELECT, UPDATE, DELETE ON public.price_history TO syncpricer_schema_owner;
-- Note: syncpricer_retention_worker has ZERO direct DELETE or SELECT privileges on price_history!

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

CREATE TABLE public.competitor_urls (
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
REVOKE ALL ON public.competitor_urls FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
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

CREATE TABLE public.scrape_jobs (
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
REVOKE ALL ON public.scrape_jobs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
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

CREATE TABLE public.sync_jobs (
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
REVOKE ALL ON public.sync_jobs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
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

CREATE TABLE public.store_field_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    store_id uuid NOT NULL,
    mapping_type varchar(50) NOT NULL,
    version integer NOT NULL DEFAULT 1,
    is_active boolean NOT NULL DEFAULT true,
    config jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE CASCADE
);
ALTER TABLE public.store_field_mappings OWNER TO syncpricer_schema_owner;
ALTER TABLE public.store_field_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_field_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_field_mappings FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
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

CREATE TABLE public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    is_legal_hold boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.audit_logs OWNER TO syncpricer_schema_owner;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT SELECT, INSERT ON public.audit_logs TO syncpricer_app_user;
-- Note: syncpricer_audit_reader has ZERO grants & ZERO active policies pending Decision E!
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:read'));
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:write'));

CREATE TABLE public.system_audit_logs (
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
REVOKE ALL ON public.system_audit_logs FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
GRANT INSERT ON public.system_audit_logs TO syncpricer_app_user, syncpricer_schema_owner;
-- Zero SELECT grants on system_audit_logs for runtime roles and zero USING (true) owner policies!
-- Application role can insert system audit events scoped strictly to its verified active tenant; cannot read/update/delete.
CREATE POLICY system_audit_insert_app ON public.system_audit_logs FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('audit:write'));
CREATE POLICY system_audit_insert_owner ON public.system_audit_logs FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (tenant_id = security_admin.get_retention_purge_tenant_id());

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
REVOKE ALL ON FUNCTION public.fn_protect_system_audit_logs() FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;

CREATE TRIGGER trg_protect_system_audit_logs
    BEFORE UPDATE OR DELETE OR TRUNCATE ON public.system_audit_logs
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.fn_protect_system_audit_logs();

CREATE TABLE public.retention_policies (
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
REVOKE ALL ON public.retention_policies FROM PUBLIC, syncpricer_auth_service, syncpricer_retention_worker, syncpricer_audit_reader;
-- Tenant admin may manage operational_retention_days ONLY; is_purge_authorized / authorized_by / authorized_at are strictly governance-only
GRANT SELECT ON public.retention_policies TO syncpricer_app_user;
GRANT INSERT (tenant_id, operational_retention_days) ON public.retention_policies TO syncpricer_app_user;
GRANT UPDATE (operational_retention_days, updated_at) ON public.retention_policies TO syncpricer_app_user;
GRANT SELECT ON public.retention_policies TO syncpricer_schema_owner;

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
CREATE TRIGGER trg_protect_retention_authorization BEFORE INSERT OR UPDATE ON public.retention_policies
    FOR EACH ROW EXECUTE FUNCTION security_admin.protect_retention_authorization();

CREATE POLICY retention_policies_app_select ON public.retention_policies FOR SELECT TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:read'));
CREATE POLICY retention_policies_app_insert ON public.retention_policies FOR INSERT TO syncpricer_app_user
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'));
CREATE POLICY retention_policies_app_update ON public.retention_policies FOR UPDATE TO syncpricer_app_user
    USING (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'))
    WITH CHECK (tenant_id = security_admin.get_current_tenant_id() AND security_admin.has_current_scope('retention:admin'));
-- Owner select strictly bounded to active retention purge transaction tenant (zero USING (true))
CREATE POLICY retention_policies_owner_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id());

CREATE OR REPLACE FUNCTION security_admin.set_retention_purge_authorization(
    p_tenant_id uuid,
    p_authorized boolean,
    p_authorized_by text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, security_admin, public
AS $$
DECLARE
    v_prev RECORD;
    v_has_prev boolean := false;
    v_actor text := btrim(p_authorized_by);
    v_now timestamptz := clock_timestamp();
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = SESSION_USER AND rolsuper) THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PRIVILEGE_REQUIRED: Role % cannot authorize tenant purge', SESSION_USER
            USING ERRCODE = '42501';
    END IF;
    IF p_tenant_id IS NULL OR p_authorized IS NULL THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_PARAMS_REQUIRED' USING ERRCODE = '22023';
    END IF;
    IF p_authorized_by IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'RETENTION_AUTHORIZATION_METADATA_REQUIRED' USING ERRCODE = '22023';
    END IF;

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
END;
$$;
ALTER FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) OWNER TO syncpricer_schema_owner;
REVOKE ALL ON FUNCTION security_admin.set_retention_purge_authorization(uuid, boolean, text) FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader;

-- 7. CONTROLLED RETENTION PURGE FUNCTION (Zero Direct Delete, Zero GUC Authorization)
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

    -- Verify single-use cryptographic retention claim & derive authoritative tenant_id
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

    v_secret_digest := digest(p_authorization_secret, 'sha256');
    IF NOT security_admin.constant_time_bytea_equals(v_secret_digest, v_rec.secret_hash) THEN
        RAISE EXCEPTION 'STA_PROOF_FAILED' USING ERRCODE = '28000';
    END IF;
    IF clock_timestamp() > v_rec.expires_at THEN
        RAISE EXCEPTION 'STA_CLAIM_EXPIRED' USING ERRCODE = '28000';
    END IF;

    -- Burn claim & bind retention transaction identity BEFORE reading retention_policies (enables RLS without USING (true)!)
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

    -- Independent tenant policy & horizon validation under RLS (tenant_id = get_retention_purge_tenant_id())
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
```

### 3.1 Segregated Optional Proposal for Decision L.1 (`syncpricer_governance_admin` — Pending Owner Approval)
```sql
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'syncpricer_governance_admin') THEN
        CREATE ROLE syncpricer_governance_admin WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
    ALTER ROLE syncpricer_governance_admin WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
END $$;

GRANT USAGE ON SCHEMA security_admin TO syncpricer_governance_admin;

CREATE TABLE IF NOT EXISTS security_admin.active_retention_approvals (
    xact_id xid8 PRIMARY KEY,
    pg_backend_pid integer NOT NULL,
    tenant_id uuid NOT NULL,
    governance_actor text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE security_admin.active_retention_approvals OWNER TO syncpricer_schema_owner;
ALTER TABLE security_admin.active_retention_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_admin.active_retention_approvals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON security_admin.active_retention_approvals FROM PUBLIC, syncpricer_auth_service, syncpricer_app_user, syncpricer_retention_worker, syncpricer_audit_reader, syncpricer_governance_admin;

-- Note: Function EXECUTE ACL requires active privilege (INHERIT or SET ROLE syncpricer_governance_admin);
-- internal MEMBER check inside SECURITY DEFINER allows both INHERIT operators and hardened NOINHERIT + SET ROLE operators while still barring managed runtime/owner roles.
CREATE POLICY active_retention_approvals_owner_select ON security_admin.active_retention_approvals
    FOR SELECT TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_insert ON security_admin.active_retention_approvals
    FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_update ON security_admin.active_retention_approvals
    FOR UPDATE TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    )
    WITH CHECK (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );
CREATE POLICY active_retention_approvals_owner_delete ON security_admin.active_retention_approvals
    FOR DELETE TO syncpricer_schema_owner
    USING (
        pg_has_role(SESSION_USER, 'syncpricer_governance_admin', 'MEMBER')
        AND SESSION_USER NOT IN ('syncpricer_app_user', 'syncpricer_auth_service', 'syncpricer_retention_worker', 'syncpricer_audit_reader', 'syncpricer_schema_owner')
        AND xact_id = pg_current_xact_id()
        AND pg_backend_pid = pg_backend_pid()
    );

GRANT INSERT (tenant_id, is_purge_authorized, authorized_by, authorized_at, updated_at),
      UPDATE (is_purge_authorized, authorized_by, authorized_at, updated_at)
   ON public.retention_policies TO syncpricer_schema_owner;

DROP POLICY IF EXISTS retention_policies_owner_select ON public.retention_policies;
CREATE POLICY retention_policies_owner_purge_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (tenant_id = security_admin.get_retention_purge_tenant_id());
CREATE POLICY retention_policies_owner_gov_select ON public.retention_policies FOR SELECT TO syncpricer_schema_owner
    USING (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));
CREATE POLICY retention_policies_owner_gov_insert ON public.retention_policies FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));
CREATE POLICY retention_policies_owner_gov_update ON public.retention_policies FOR UPDATE TO syncpricer_schema_owner
    USING (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM security_admin.active_retention_approvals a
        WHERE a.xact_id = pg_current_xact_id()
          AND a.pg_backend_pid = pg_backend_pid()
          AND a.tenant_id = retention_policies.tenant_id
    ));

DROP POLICY IF EXISTS system_audit_insert_owner ON public.system_audit_logs;
CREATE POLICY system_audit_insert_owner ON public.system_audit_logs FOR INSERT TO syncpricer_schema_owner
    WITH CHECK (
        tenant_id = security_admin.get_retention_purge_tenant_id()
        OR EXISTS (
            SELECT 1 FROM security_admin.active_retention_approvals a
            WHERE a.xact_id = pg_current_xact_id()
              AND a.pg_backend_pid = pg_backend_pid()
              AND a.tenant_id = system_audit_logs.tenant_id
        )
    );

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
```

### 3.2 Segregated Optional Proposal for Decision E (`syncpricer_audit_reader` — Disabled by Default)
```sql
/* ============================================================================
 * OPTIONAL PROPOSAL ONLY — DO NOT EXECUTE WITHOUT EXPLICIT OWNER APPROVAL (DECISION E)
 * Default Revision 6.30 DDL keeps syncpricer_audit_reader strictly NOLOGIN with
 * ZERO schema USAGE, ZERO table SELECT grants, and ZERO active RLS policies.
 * Enabling global/cross-tenant audit reads requires:
 *   1. Explicit Project Owner sign-off on Decision E (and audit reader scope).
 *   2. Dedicated compliance authentication & MFA/mTLS onboarding design.
 *   3. Explicit activation migration reviewed by security engineering.
 *
 * -- ALTER ROLE syncpricer_audit_reader WITH LOGIN CONNECTION LIMIT 2;
 * -- GRANT USAGE ON SCHEMA public TO syncpricer_audit_reader;
 * -- GRANT SELECT ON public.audit_logs, public.system_audit_logs TO syncpricer_audit_reader;
 * -- CREATE POLICY audit_logs_compliance_select ON public.audit_logs
 * --     FOR SELECT TO syncpricer_audit_reader USING (tenant_id = security_admin.get_approved_audit_scope_tenant());
 * ============================================================================ */
```

---

## 4. Isolated PostgreSQL 18.6 (`PGlite 0.5.16`) Execution Evidence & Verification Separation

### 4.1 What Was Executed and Observed in Isolated PGlite
Because native `psql` / `docker` binaries are absent from the Windows host PATH, the complete Revision 6.30 SQL DDL, full catalog `aclexplode` fail-closed audit, dirty-legacy role/membership/database/sequence/routine/default-privilege/custom-schema checks, negative abuse suite, append-only retention governance & purge tests, value-based `INSERT`/`UPDATE` product column trigger tests, STA v2 vector verification, key rotation state checks, pruning tests, and both `INHERIT` and `NOINHERIT` + `SET ROLE` cases for the segregated **Decision L.1** governance role proposal were executed in disposable in-memory **PostgreSQL 18.6 WASM (`PGlite 0.5.16`)** instances loaded with `pgcrypto` (`scratch/verify_rev6_30_sql.mjs`, zero changes to `NEW-SAAS`):

1. **DDL Compilation, Zero `USING (true)` Check & Comprehensive Dirty-Legacy Catalog ACL Audit:** Entire schema, 5 roles, 4 `security_admin` tables, 13 `public` tables, 12 functions/triggers, and all explicit RLS policies compiled cleanly with zero `USING (true)`, `WITH CHECK (true)`, or broad `FOR ALL` policies. On a separate pre-populated `PGlite` upgrade instance (`dbUpgrade`), unsafe `syncpricer_app_user` and `syncpricer_audit_reader` attributes were reconciled, legacy `DATABASE CREATE` and `ALL ON DATABASE` + `public.legacy_seq` `USAGE` privileges were revoked from `PUBLIC` and managed roles, both **outgoing** (`GRANT syncpricer_schema_owner TO syncpricer_app_user`) and **reverse** (`GRANT syncpricer_app_user TO rogue_user`) memberships failed closed (`ROLE_CONTRACT_VIOLATION`), unexpected custom schema `legacy_rogue` failed closed (`LEGACY_SCHEMA_CONTRACT_VIOLATION`), and `aclexplode` (`LEGACY_ACL_CONTRACT_VIOLATION`) failed closed on rogue pre-existing grantees on `DATABASE` (`CREATE`), `SCHEMA public`, `public.legacy_seq`, `public.digest`, and `ALTER DEFAULT PRIVILEGES` grants to `rogue_user` and `PUBLIC`.
2. **Governance Identity Model (`Decision L`) & `NOINHERIT` / `SET ROLE` Verification:** In the primary default instance, `Decision L.2` (`SECURITY INVOKER`, `rolsuper`) was verified cleanly; in a third isolated `PGlite` instance (`dbGovProposal`), segregated `PROPOSAL_L1_GOVERNANCE_SQL` (`syncpricer_governance_admin`) blocked `random_dba` and `syncpricer_app_user` (`permission denied`), blocked `compliance_officer_noinherit` (`NOINHERIT`, `USAGE=false, MEMBER=true`) prior to `SET ROLE` (`permission denied`), succeeded once `compliance_officer_noinherit` executed `SET ROLE syncpricer_governance_admin;` (logging `actor_role = 'compliance_officer_noinherit'`), succeeded directly for `compliance_officer` (`INHERIT`), and ensured `SET ROLE syncpricer_schema_owner` still saw **0 rows** after completion.
3. **Positive & Adversarial SQL Checks Verified Passing (`scratch/verify_rev6_30_sql.mjs`):**
   - **Signing Key Rotation & Positive Check:** `status = 'retiring', retire_after = NULL` rejected (`chk_sta_key_retire_deadline`) and rejected at runtime (`UNKNOWN_OR_INACTIVE_AUTH_KEY`); future `activated_at` rejected; unexpired `retiring` succeeded; expired `retiring` and `retired` rejected.
   - **Locked-In Value-Based Product `INSERT` & `UPDATE` Contract:** `product:create`-only `INSERT` succeeded for both omitted-default and explicit-default-literal (`0.00`/`NULL`/`'USD'`/`0`/`'in_stock'`) catalog shells and rejected non-default price/stock or cross-tenant `INSERT`.
   - **Retention Metadata & Append-Only Audit:** Bidirectional `chk_retention_auth_metadata` rejected non-null metadata when `is_purge_authorized = false` and future `authorized_at`; empty `p_authorized_by` rejected on revocation; `RETENTION_PURGE_AUTHORIZATION_GRANTED` / `RETENTION_PURGE_AUTHORIZATION_REVOKED` + `RETENTION_PURGE` persisted cleanly while `UPDATE/DELETE/TRUNCATE` on `public.system_audit_logs` failed with `AUDIT_IMMUTABILITY_VIOLATION`.
   - **STA v2, Activation, Purge & Pruning:** All malformed envelopes, future/max-age/expired tokens, duplicate `request_id`, nonce replay, `p_required_scope`, tenant switch, wrong secret, direct DML denials, `RETENTION_INVALID_BATCH_LIMIT` (`0`, `-1`, `5001`), Tenant A purge (`deleted_history: 1`, `deleted_scrape_jobs: 1`, `deleted_sync_jobs: 1`, `3` surviving rows each), zero-row `SET ROLE syncpricer_schema_owner`, shared `public.users` auth lookup, immutable tombstones, `syncpricer_audit_reader` denial, `prune_abandoned_tenant_contexts()` (**7** rows), and `max_prepared_transactions = 0` verified passing.

### 4.2 Baseline Suite Separation & Staging Verification Still Required
- **Existing Baseline Tests ONLY (NOT Phase 3.3 Evidence):** Read-only `npm test` (`node --test --experimental-test-coverage tests/**/*.test.js tests/**/*.test.ts`) in `NEW-SAAS` passed **333 / 333 runner units** (`suites 19`, `fail 0`, `skipped 0`, `duration_ms 19123.57`, `83.62%` lines) across the **28 existing Stage 1–3.2 files**. **Zero** Phase 3.3 TypeScript source or test files exist or have run; the baseline run proves existing functionality did not regress and is NOT Phase 3.3 acceptance evidence.
- **Required Staging Verification Before Production Approval (Remaining Unverified in PGlite):**
  1. Native PostgreSQL 14+ multi-process `FOR UPDATE SKIP LOCKED` contention across separate OS backend PIDs;
  2. Live PgBouncer `pool_mode = transaction` pooling behavior across multiplexed backend sockets;
  3. Actual OS `SIGKILL` crash recovery and WAL restart behavior involving `pg_xact_status`;
  4. Native PostgreSQL verification of `Decision L.1` (if approved by Owner) with real operator login sessions, `NOINHERIT` vs `INHERIT` role membership, `SET ROLE syncpricer_governance_admin`, and procedure execution;
  5. Full execution of the **11 planned Phase 3.3 TypeScript test suites (159 leaf tests)** once Owner implementation authorization is granted.

---

## 5. Offline Verified Cryptographic Vectors

### 5.1 STA v2 Pipe-Delimited Test Vectors (Computed in Node `crypto` & Cross-Verified Live in PGlite `pgcrypto`)
- Key `k2026_01`: `0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`

| Vector ID | Length / Op Class | Full Verified Token String |
| :---: | :--- | :--- |
| **VEC-01** | `app_transaction` | `STA|v2|k2026_01|a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11|svc_worker|sp-db-cluster-primary|postgres|app_transaction|price:write,product:read|1795600000|1795600120|00000000-0000-4000-8000-000000000001|ce0954da44be460dcad06f22fcfdcd750f8baf54988bc75cfecb29e3386de372` |
| **VEC-02** | `retention_purge` | `STA|v2|k2026_01|b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22|svc_worker|sp-db-cluster-primary|postgres|retention_purge|retention:purge|1795600000|1795600300|00000000-0000-4000-8000-000000000002|a30eb65c238922a3c7ddce40ef33d366f2c220d2139c0e45d49259566308291b` |
| **VEC-03** | `background_job` | `STA|v2|k2026_01|a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11|svc_worker|sp-db-cluster-primary|postgres|background_job|job:manage,price:write,product:read|1795600000|1795600180|00000000-0000-4000-8000-000000000003|762f6f01dc71145b08609ae79c0f6aa48726327536db0710e54346cd395f8ea0` |

### 5.2 Secret Vault `AADv1` Test Vectors
| Vector | Bytes | Canonical String | SHA-256 Digest |
| :---: | :---: | :--- | :--- |
| **AAD-1** | 104 | `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key` | `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60` |
| **AAD-2** | 110 | `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token` | `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066` |
| **AAD-3** | 75 | `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:-1:14:webhook_secret` | `3928d9b979446a152d9e4972a1f1a148221dab2b1f5e3eaec162f6eb9979aecd` |
| **AAD-4** | 117 | `AADv1:2:v1:1:3:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:19:clé_d’accès_€` | `2b8ce5f621ed143b61f9f26fe691f07c1f37b10d77c3e30cc53f2672ac0be137` |

---

## 6. Reconciled HTTP Redirect Matrix, TLS & Payload Memory Bounds
- **HTTP Redirects:** Architecture §3.3, Source §3.2, Implementation §3 (`HTTP-10..11`), and Testing §3.7 (`HTTP-08-REDIR-01..30`) are now 100% aligned with `packages/connectors/src/security/secure-transport.ts` L318–337 and RFC 9110. Same-origin `301/302/303` for `POST/PUT/PATCH/DELETE` rewrites to `GET`, drops body, strips content headers; `HEAD` always stays `HEAD`; **all** cross-origin state-changing or body redirects fail closed before rewrite; `307/308` replays buffered body same-origin only.
- **Payloads & Memory:** All 7 counters preserved cleanly (64 KB single / 4 MB batch outbound, 10 MB inbound compressed/decompressed + 100:1 bomb defense after >= 64 KB, 10 MB stream cap), plus explicit worker payload memory assumptions (**14 MB** sequential Decision D.1; **70 MB** at 5 concurrent Decision D.3).

---

## 7. Complete Baseline vs Planned Test Suite Inventory

The actual baseline repository test suite at `NEW-SAAS/tests/` was inspected directly on disk and reconciled across **five exact metric dimensions** (eliminating earlier fabricated 10-file placeholder tables):

| # | Real Test File Path (`NEW-SAAS/tests/...`) | Origin Stage | `describe` Suites | Parent `test()` Wrappers | Executable Leaf Tests (`it` / `t.test`) | Runner Units (`node --test`) | Focus Area |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | `tests/integration/api-routes.test.ts` | Stage 1–3.1 | 0 | 1 | 10 | 11 | API route CRUD & auth |
| **2** | `tests/integration/applicator-and-rollback.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Price applicator & rollback |
| **3** | `tests/integration/postgres-rls.test.ts` | Stage 1–3.1 | 1 | 0 | 8 | 8 | Baseline PostgreSQL RLS isolation |
| **4** | `tests/integration/tenant-isolation.test.ts` | Stage 1–3.1 | 0 | 1 | 5 | 6 | Multi-tenant repository isolation |
| **5** | `tests/integration/webhooks.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Webhook delivery & HMAC signing |
| **6** | `tests/integration/workers-and-idempotency.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | Background workers & idempotency |
| **7** | `tests/unit/api-keys.test.ts` | Stage 1–3.1 | 0 | 1 | 6 | 7 | API key generation & scopes |
| **8** | `tests/unit/connector-factory.test.ts` | Stage 1–3.1 | 0 | 1 | 4 | 5 | Connector factory routing |
| **9** | `tests/unit/connectors-crypto.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Connector secret encryption |
| **10** | `tests/unit/custom-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Baseline custom REST connector |
| **11** | `tests/unit/importer.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | Catalog feed importer |
| **12** | `tests/unit/phase-3-1-audit.test.ts` | Stage 1–3.1 | 0 | 1 | 26 | 27 | Phase 3.1 security audit checks |
| **13** | `tests/unit/repository.test.ts` | Stage 1–3.1 | 0 | 1 | 2 | 3 | Repository CRUD basics |
| **14** | `tests/unit/sanitizer.test.ts` | Stage 1–3.1 | 0 | 1 | 7 | 8 | Input/log sanitization |
| **15** | `tests/unit/security-ssrf.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | SSRF & DNS baseline checks |
| **16** | `tests/unit/shopify-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 16 | 17 | Shopify adapter |
| **17** | `tests/unit/validators.test.ts` | Stage 1–3.1 | 0 | 1 | 8 | 9 | Shared validators |
| **18** | `tests/unit/woocommerce-connector.test.ts` | Stage 1–3.1 | 0 | 1 | 14 | 15 | WooCommerce adapter |
| **—** | **Stage 1–3.1 Baseline Subtotal (18 Files)** | **Baseline** | **1** | **17** | **165** | **182** | **Verified Baseline Suite** |
| **19** | `tests/integration/mapping-api-routes.test.ts` | Phase 3.2 | 0 | 1 | 7 | 8 | Mapping API REST endpoints |
| **20** | `tests/integration/store-field-mapping-repo.test.ts` | Phase 3.2 | 1 | 0 | 7 | 7 | Store field mapping PG repo |
| **21** | `tests/unit/mapping/custom-fixtures.test.ts` | Phase 3.2 | 1 | 0 | 4 | 4 | Custom fixture mapping |
| **22** | `tests/unit/mapping/financial-key-matcher.test.ts` | Phase 3.2 | 1 | 0 | 12 | 12 | Financial confidentiality matcher |
| **23** | `tests/unit/mapping/nested-sanitizer.test.ts` | Phase 3.2 | 1 | 0 | 20 | 20 | Nested payload sanitizer |
| **24** | `tests/unit/mapping/path-extractor.test.ts` | Phase 3.2 | 1 | 0 | 8 | 8 | Safe dot/bracket path extractor |
| **25** | `tests/unit/mapping/redos-guard.test.ts` | Phase 3.2 | 1 | 0 | 9 | 9 | ReDoS regex guard |
| **26** | `tests/unit/mapping/schema-discovery-and-preview.test.ts` | Phase 3.2 | 1 | 0 | 3 | 3 | Schema discovery & preview |
| **27** | `tests/unit/mapping/storefront-dto.test.ts` | Phase 3.2 | 6 | 0 | 43 | 43 | Storefront 15-field DTO |
| **28** | `tests/unit/mapping/transformer-operators.test.ts` | Phase 3.2 | 5 | 0 | 37 | 37 | Mapping transform operators |
| **—** | **Phase 3.2 Subtotal (10 Files)** | **Phase 3.2** | **18** | **1** | **150** | **151** | **Verified Phase 3.2 Suite** |
| **TOTAL** | **28 Existing Baseline Test Files** | **Accepted** | **19** | **18** | **315** | **333** | **$315 + 18 = 333$ Runner Units** |

### Projected Phase 3.3 Suite Arithmetic (Prospective Only — 0 Implemented)

| Metric Dimension | Existing Verified Baseline | Prospective Phase 3.3 Planned | Projected Future Total | Current Execution Status |
| :--- | :---: | :---: | :---: | :--- |
| **Test Files on Disk** | **28** | **11** | **39** | 28 existing baseline files; **0** Phase 3.3 files created |
| **Executable Leaf Tests (`it` / `t.test`)** | **315** | **159** | **474** | 315 Stage 1–3.2 baseline leaf tests; **0** Phase 3.3 tests implemented or run |
| **Parent `test()` Wrappers** | **18** | **0** (all new suites use `describe/it`) | **18** | Counted as runner units by `node --test` |
| **`describe()` Suite Containers** | **19** | **11** (1+ per planned file) | **30** | Observed live in baseline `npm test`: 19 suites |
| **Runner-Reported `tests` (`node --test`)** | **333** | **159** | **492** | **Baseline-only live read-only `npm test`: tests 333, suites 19, pass 333, fail 0 (`19,123.57 ms`) — NOT Phase 3.3 acceptance evidence; 0 Phase 3.3 tests run** |

> [!NOTE]
> Inside the 159 planned Phase 3.3 leaf tests across 11 files: `HTTP-08` (`http-transport.test.ts`) executes **30 parameterized subtests** (`HTTP-08-REDIR-01..30`), and `DB-CONC-12..18` (`database-concurrency.test.ts`) parameterize **24 security assertions** (`SEC-TOMB-01..12`, `SEC-SCOPE-01..06`, `SEC-RET-01..06`) plus key-rotation and `public.users` column-privilege checks without inflating the 159 top-level leaf test count.

---

## 8. Canonical Owner Decision & Proposal Register (All Pending)

All six core/governance architectural decisions (**Decisions A–E, L**) and six forward-looking proposals (**Proposals F–K**) remain strictly **PENDING OWNER APPROVAL**. Neither specification authoring nor technical review grants authority to approve or unilaterally adopt any option.

| ID | Category | Title / Scope | Defined Alternatives | Default / Proposed Option | Scope Boundary & Notes | Status |
| :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **A** | Core Decision | Persistence Model | **(A.1)** Dedicated relational `store_endpoint_configurations` table with RLS<br>**(A.2)** Versioned JSONB column `stores.endpoint_config` with optimistic locking | **A.1** (Dedicated table) | Both enforce identical tenant RLS, AADv1 encryption, and audit logging | **PENDING OWNER APPROVAL** |
| **B** | Core Decision | Outbound Push Batch Size | **(B.1)** 50 items/batch<br>**(B.2)** 100 items/batch<br>**(B.3)** 250 items/batch | **B.2** (100 items/batch) | Integration push batching; strictly separate from 1,000-row DB retention purge limit and Proposal K | **PENDING OWNER APPROVAL** |
| **C** | Core Decision | Pagination Contract | **(C.1)** Explicit configurable enum (`CURSOR`, `OFFSET_LIMIT`, `PAGE_NUMBER`, `LINK_HEADER`)<br>**(C.2)** Cursor-first hybrid<br>**(C.3)** Cursor-only strict contract | **C.1** (Explicit enum) | Custom REST pagination extraction; bounded at 10,000 pages max with cycle detection | **PENDING OWNER APPROVAL** |
| **D** | Core Decision | Request Pacing & Concurrency | **(D.1)** Sequential paced requests<br>**(D.2)** Unpaced sequential requests<br>**(D.3)** Bounded parallel pool (e.g., max 5 concurrent requests) | **D.1** (Sequential paced) | Governs worst-case worker HTTP payload buffer footprint (14 MB under D.1 vs 70 MB under D.3) | **PENDING OWNER APPROVAL** |
| **E** | Core Decision | Store Deletion, Audit Retention & Global Audit Reader | **(E.1)** Cascade delete with nullable audit FK<br>**(E.2)** Soft delete (`deleted_at`)<br>**(E.3)** Restricted delete while active config exists<br>Plus audit retention baseline & `syncpricer_audit_reader` activation | **E.1 / E.2** & default disabled reader | `syncpricer_audit_reader` remains `NOLOGIN` with ZERO grants/policies until approved | **PENDING OWNER APPROVAL** |
| **F** | Proposal | Async Webhook Outbox Delivery | **(F.1)** In-process HTTP dispatch<br>**(F.2)** Transactional outbox table + worker<br>**(F.3)** Managed external broker | **F.2** (Transactional outbox) | Post-Phase 3.3 webhook reliability enhancement | **PENDING OWNER APPROVAL** |
| **G** | Proposal | Multi-Instance Rate Limiting & Rollback Policy | **(G.1)** Per-instance token bucket<br>**(G.2)** Redis distributed bucket<br>**(G.3)** PG advisory lock limiter | **G.2** (Redis distributed) | Phase 3.3 uses per-worker pacing/limits only | **PENDING OWNER APPROVAL** |
| **H** | Proposal | Upstream Circuit Breaker Policy | **(H.1)** 5 failures/30s -> 60s open<br>**(H.2)** 10 failures/60s -> 120s open<br>**(H.3)** Adaptive error-rate breaker | **H.1** (5 failures / 30s / 60s) | Deferred upstream isolation; Phase 3.3 uses timeouts + bounded retries | **PENDING OWNER APPROVAL** |
| **I** | Proposal | Retention Governance & Dynamic Mapping Rules | Retention floor baseline (provisional 90d default / >=14d floor / 14d reduction notice) & AST vs JSONPath mapping extensions | 90d default / 14d floor; Pure AST | No unsupported statutory claims; retention purge workers remain disabled until approved | **PENDING OWNER APPROVAL** |
| **J** | Proposal | Automated KMS/mTLS Key Rotation & Break-Glass | **(J.1)** Manual rotation via API<br>**(J.2)** ACME renewal<br>**(J.3)** Vault dynamic leasing & emergency break-glass | **J.3** (Vault dynamic leasing) | Phase 3.3 specifies static/rotated key table (`sta_signing_keys`) lookup only | **PENDING OWNER APPROVAL** |
| **K** | Proposal | Large Payload Chunking Ceilings | **(K.1)** 1,000 items (16 MB buffer)<br>**(K.2)** 5,000 items (64 MB buffer)<br>**(K.3)** 500 items (8 MB buffer) | **K.1** (1,000 items / 16 MB) | Bulk import chunking; strictly distinct from Decision B (50/100/250) and DB purge (1,000/5,000) | **PENDING OWNER APPROVAL** |
| **L** | Governance Decision | Retention Purge Authorization Identity Model | **(L.1) Preferred Proposal:** Managed-cloud-compatible `syncpricer_governance_admin` (`NOLOGIN` role granted to dedicated non-service operator) + `SECURITY DEFINER` RPC + `xid8`-bound `active_retention_approvals` (no `rolsuper` required; works on RDS/Cloud SQL/self-hosted)<br>**(L.2) Provisional Default:** Self-hosted `rolsuper` DBA invoking `SECURITY INVOKER` `set_retention_purge_authorization()` | **L.1** (**Preferred Proposal — Pending Owner Approval**; L.2 retained in default DDL) | Segregated in `PROPOSAL_L1_GOVERNANCE_SQL`; NOT locked in as approved architecture until Owner accepts added complexity & independent RLS review | **PENDING OWNER APPROVAL** |

---

## 9. Synchronized File Inventory & Exact SHA-256 Hashes Across All 3 Mirrors

Mirrors synchronized (**8 documents x 3 active mirrors = 24 synchronized file instances**; `Downloads` excluded per owner instruction; superseded draft artifacts absent from mirror manifest):
1. `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS\docs\`
2. `C:\Users\BigSam\Documents\PROJECT 001\reports\`
3. `C:\Users\BigSam\.gemini\antigravity\brain\9c380e7c-367f-403c-bfb0-fa7cc72d2942\`

| File Name | Size (Bytes) | SHA-256 Digest | Mirror Parity |
| :--- | :---: | :--- | :---: |
| `PHASE_3_3_SOURCE_INSPECTION_REPORT.md` | 136471 | `1683cd66fc074c581fe28d1a505a10ec3f488341e757244e484ea9d455435609` | 3 / 3 Identical |
| `PHASE_3_3_ARCHITECTURE_DESIGN.md` | 140324 | `9af234a096426b40709be33ee7b15588fbcf33a56b69269d55451636e5e32d50` | 3 / 3 Identical |
| `PHASE_3_3_IMPLEMENTATION_PLAN.md` | 22512 | `b2cd45d21bb156cb6f256941d53b224fa75ed7af37e7592c1acfdde9a80bb94d` | 3 / 3 Identical |
| `PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | 31157 | `fd4ec14b0519879b2af63666d5f5674414dc199ba52b1fac3e59fe0b08fd1e67` | 3 / 3 Identical |
| `PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | 24823 | `cdc9ebceb57f837f730bd9a9124480a9d696404f43e17e44ddb20bf3e4f038c6` | 3 / 3 Identical |
| `SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE.md` | 356688 | `89a3326db4d37d9634b29e376a596a10f7bd98866d01d0a8a794dfdfe246bb42` | 3 / 3 Identical |
| `SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_30.md` | 356688 | `89a3326db4d37d9634b29e376a596a10f7bd98866d01d0a8a794dfdfe246bb42` | 3 / 3 Identical |
| `SP-REPORT-PHASE-3-3-REV6.30.md` | *(computed post-write; recorded in `final_verification_rev6_30.json`)* | *(verified post-write)* | 3 / 3 Synced |

---

## 10. Cleanliness & Non-Implementation Attestation
- **`NEW-SAAS` Source / Tests / Migrations / DBs:** Zero source files, zero test files, zero migrations, zero dependencies, and zero live project databases were modified. Only planning markdown files in `NEW-SAAS/docs/` were updated.
- **`DEVICE-PRO`:** Completely untouched (`git status` clean).
- **Phase 3.3 Implementation Authorization:** Strictly **NOT AUTHORIZED**.
