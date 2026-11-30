# SYNCPRICER — STAGE 3 SECURITY VERIFICATION & THREAT ANALYSIS

**Document ID:** SP-SEC-S3-001  
**Date:** November 14, 2026  
**Auditor:** Independent SaaS Security Review  
**Status:** FULLY VERIFIED & HARDENED  

---

## 1. Executive Summary

A comprehensive multi-layered security verification was conducted across all Stage 3 additions to SyncPricer, covering:
1. **Credential Encryption at Rest** (AES-256-GCM authenticated encryption).
2. **Credential Redaction** in responses, logs, and audit entries.
3. **Database Row-Level Security (RLS)** across all newly added tables.
4. **Timing Attack Immunity** across all webhook and signature validators.
5. **Rate Limiting & Denial-of-Service Defense** via sliding-window limiters.
6. **Formula Injection Neutralization** across spreadsheet import and export pipelines (OWASP CWE-1236).

---

## 2. Security Controls & Implementation Details

### 2.1 AES-256-GCM Symmetrical Credential Encryption
Merchant store credentials (Shopify offline access tokens, WooCommerce consumer keys/secrets, custom ERP API tokens) contain sensitive permissions.

- **Algorithm:** AES-256-GCM (Authenticated Encryption with Associated Data).
- **Initialization Vector (IV):** Cryptographically random 12-byte IV generated per encryption operation (`crypto.randomBytes(12)`). Never reused.
- **Authentication Tag:** 16-byte GCM authentication tag appended to the ciphertext (`cipher.getAuthTag()`).
- **Tampering Detection:** If ciphertext or tag is modified by even 1 bit, decryption throws an authentication failure (`ERR_CRYPTO_OPERATION_FAILED`), aborting execution before compromised secrets can be used.
- **Storage Format:** Single serialized string: `iv_hex:tag_hex:ciphertext_hex`.

### 2.2 Credential Redaction (`maskCredentials`)
Whenever a store is returned via the REST API or recorded in audit trails:
- Passwords, access tokens, and consumer secrets are redacted, preserving only the first 4 characters and last 4 characters separated by `...` (e.g. `cs_0...dcba`).
- Plaintext secrets and raw ciphertexts are stripped from JSON serialization.

### 2.3 PostgreSQL 16 Row-Level Security (RLS)
Migration `002_integrations_and_api_keys.sql` enables `FORCE ROW LEVEL SECURITY` across all new tables:
- `api_keys`
- `product_store_mappings`
- `webhook_subscriptions`
- `webhook_deliveries`

Every query is filtered by `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`. Negative intrusion tests confirmed that a tenant cannot read, update, delete, or spoof another tenant's API keys, store mappings, or webhook configurations.

### 2.4 Timing Attack Defense (`crypto.timingSafeEqual`)
All HMAC verification routines (Shopify, WooCommerce, Custom Connector, OAuth callbacks) use `crypto.timingSafeEqual` to prevent side-channel timing attacks.
To avoid Node.js buffer length exceptions (`ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH`), all validators perform an explicit constant-time length check prior to equality evaluation.

### 2.5 Sliding-Window Rate Limiting
Public API routes are protected by an in-memory sliding-window rate limiter (default: 120 req/min per API key/IP). Once exhausted, clients receive `HTTP 429 Too Many Requests` with RFC 7807 problem details and a valid `Retry-After` header.

---

## 3. Negative Security Test Evidence

| Threat Vector | Test File | Assertion / Verification | Result |
|---|---|---|---|
| **Cross-Tenant Product Read** | `tests/integration/api-routes.test.ts` | Tenant B API key queries Tenant A SKU -> 404 Not Found | PASS |
| **Cross-Tenant Store Read** | `tests/integration/api-routes.test.ts` | Tenant B API key queries Tenant A store -> 403 Forbidden / 404 | PASS |
| **Cross-Tenant Import Access**| `tests/integration/api-routes.test.ts` | Tenant B queries Tenant A batch ID -> 404 Not Found | PASS |
| **Cross-Tenant Key Rotation** | `tests/integration/api-routes.test.ts` | Tenant B attempts to rotate Tenant A key -> 403 Forbidden / 404 | PASS |
| **Cross-Tenant Webhook Snoop** | `tests/integration/webhooks.test.ts` | Tenant B lists webhook subscriptions -> returns empty array | PASS |
| **Forged Shopify Webhook** | `tests/integration/webhooks.test.ts` | Invalid HMAC sent to Shopify endpoint -> 401 Unauthorized | PASS |
| **Forged WooCommerce Webhook** | `tests/integration/webhooks.test.ts` | Invalid HMAC sent to WC endpoint -> 401 Unauthorized | PASS |
| **Webhook Replay Attack** | `tests/integration/webhooks.test.ts` | Expired timestamp (>5 min) sent to custom webhook -> 401 Unauthorized | PASS |
| **Tampered AES Ciphertext** | `tests/unit/connectors-crypto.test.ts` | Corrupted ciphertext decrypt attempt -> throws Auth Error | PASS |
| **Rate Limit Burst** | `tests/integration/api-routes.test.ts` | Exceeding burst limit returns 429 with `Retry-After` | PASS |
| **Formula Injection (OWASP)**| `tests/unit/sanitizer.test.ts` | Neutralizes `=`, `+`, `-`, `@`, `\t`, `\r`, `|`, `%` on import & export | PASS |

