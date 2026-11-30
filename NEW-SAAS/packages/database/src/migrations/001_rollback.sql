-- Rollback: 001_rollback.sql
-- Description: Completely tears down all tables, policies, and custom types for 001

DROP POLICY IF EXISTS tenant_isolation_audit ON audit_logs;
DROP POLICY IF EXISTS tenant_isolation_snapshots ON import_snapshots;
DROP POLICY IF EXISTS tenant_isolation_import_rows ON import_batch_rows;
DROP POLICY IF EXISTS tenant_isolation_imports ON import_batches;
DROP POLICY IF EXISTS tenant_isolation_products ON products;
DROP POLICY IF EXISTS tenant_isolation_brands ON product_brands;
DROP POLICY IF EXISTS tenant_isolation_categories ON product_categories;
DROP POLICY IF EXISTS tenant_isolation_stores ON stores;

DROP TABLE IF EXISTS audit_logs CASCADE;
DROP TABLE IF EXISTS import_snapshots CASCADE;
DROP TABLE IF EXISTS import_batch_rows CASCADE;
DROP TABLE IF EXISTS import_batches CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS product_brands CASCADE;
DROP TABLE IF EXISTS product_categories CASCADE;
DROP TABLE IF EXISTS stores CASCADE;
DROP TABLE IF EXISTS tenant_memberships CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS tenants CASCADE;

DROP TYPE IF EXISTS sync_job_status;
DROP TYPE IF EXISTS row_application_status;
DROP TYPE IF EXISTS row_approval_status;
DROP TYPE IF EXISTS row_action;
DROP TYPE IF EXISTS import_mode;
DROP TYPE IF EXISTS import_status;
DROP TYPE IF EXISTS store_status;
DROP TYPE IF EXISTS store_platform;
DROP TYPE IF EXISTS billing_interval;
DROP TYPE IF EXISTS subscription_plan_tier;
DROP TYPE IF EXISTS subscription_status;
DROP TYPE IF EXISTS membership_role;

