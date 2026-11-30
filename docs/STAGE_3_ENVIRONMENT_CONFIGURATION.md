# SYNCPRICER — STAGE 3 ENVIRONMENT CONFIGURATION GUIDE

**Document ID:** SP-CFG-S3-001  
**Scope:** Stage 3 Environment Template (`.env.example`) & Configuration Reference  

---

## 1. Environment Template (`.env.example`)

Below is the complete, non-sensitive environment configuration template required for local development and integration testing:

```ini
# ==============================================================================
# SYNCPRICER ENVIRONMENT CONFIGURATION (STAGE 3)
# Note: Never commit production credentials, live master keys, or secrets to Git.
# ==============================================================================

# Node Environment & Server Ports
NODE_ENV=development
APP_PORT=4000
API_BASE_URL=http://127.0.0.1:4000

# PostgreSQL 16 Database Configuration
DATABASE_URL=postgresql://syncpricer_user:syncpricer_password@localhost:5432/syncpricer_dev
DATABASE_SSL=false
DATABASE_POOL_MIN=2
DATABASE_POOL_MAX=20

# Credential Encryption Master Key (AES-256-GCM)
# Must be exactly 32 bytes (64 hex characters). 
# Generate locally via: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
CONNECTOR_MASTER_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef

# Redis / BullMQ Background Worker Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0

# Rate Limiter Policy
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=120

# Shopify App Credentials (Development Sandbox)
SHOPIFY_API_KEY=shpa_sample_app_key
SHOPIFY_API_SECRET=shpss_sample_app_secret
SHOPIFY_APP_URL=http://localhost:4000
SHOPIFY_API_VERSION=2026-10

# WooCommerce Shared Webhook Secret (Development Sandbox)
WOOCOMMERCE_WEBHOOK_SECRET=whsec_sample_wc_secret

# Custom API Webhook Secret (Development Sandbox)
CUSTOM_WEBHOOK_SECRET=whsec_sample_custom_secret

# Storage & File Limits
MAX_UPLOAD_SIZE_BYTES=26214400 # 25 MB
MAX_SPREADSHEET_ROWS=50000

# JWT Auth Secret (For UI Session tokens)
JWT_SECRET=super_secret_jwt_signing_key_min_32_characters_long
```

---

## 2. Configuration Parameters Reference

| Variable | Type | Description | Default |
|---|---|---|---|
| `APP_PORT` | Integer | HTTP port for the public SaaS REST API server. | `4000` |
| `CONNECTOR_MASTER_KEY` | String (Hex) | 256-bit symmetric key for encrypting merchant store credentials at rest with AES-256-GCM. | *Must be set* |
| `SHOPIFY_API_VERSION` | String | Shopify GraphQL Admin API version string. Standardized to `2026-10`. | `2026-10` |
| `RATE_LIMIT_WINDOW_MS` | Integer | Sliding window duration in milliseconds for rate limiter. | `60000` (1 min) |
| `RATE_LIMIT_MAX_REQUESTS` | Integer | Maximum API requests permitted per sliding window per key/IP. | `120` |
| `WOOCOMMERCE_WEBHOOK_SECRET`| String | Shared secret used to verify incoming WooCommerce HMAC signatures. | *Per store* |
| `CUSTOM_WEBHOOK_SECRET` | String | Shared secret used to sign outbound and verify inbound custom webhooks. | *Per store* |

