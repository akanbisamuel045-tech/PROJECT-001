-- =========================================================================
-- SYNCPRICER MIGRATION 002 ROLLBACK: INTEGRATIONS, API KEYS & WEBHOOKS
-- =========================================================================

DROP TABLE IF EXISTS webhook_deliveries CASCADE;
DROP TABLE IF EXISTS webhook_subscriptions CASCADE;
DROP TABLE IF EXISTS product_store_mappings CASCADE;
DROP TABLE IF EXISTS api_keys CASCADE;

