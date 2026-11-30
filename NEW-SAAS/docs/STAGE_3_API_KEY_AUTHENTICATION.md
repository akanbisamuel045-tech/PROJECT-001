# SYNCPRICER — API KEY AUTHENTICATION & SCOPE SPECIFICATION

**Document ID:** SP-SEC-APIKEY-001  
**Target Codebase:** `PROJECT 001/NEW-SAAS`  
**Security Level:** CRITICAL (Authentication & Authorization)  

---

## 1. Overview & Threat Model

SyncPricer's public API is designed for automated machine-to-machine (M2M) integration with Enterprise Resource Planning (ERP) systems, inventory management systems (IMS), and external scripts. To ensure zero-trust security and multi-tenant isolation, the authentication subsystem enforces:

1. **One-Way Cryptographic Hashing**: Plaintext API secrets are never stored in the database.
2. **Safe Key Identification**: Human-readable prefixes allow quick visual identification without leaking sensitive material.
3. **Granular Scopes**: Least-privilege access model restricting keys to specific API domains.
4. **Immediate Revocation & Zero-Downtime Rotation**: Instant deactivation of compromised credentials.
5. **PostgreSQL Row-Level Security (RLS) Binding**: Validated keys automatically inject the owning tenant ID into the execution context (`app.current_tenant_id`).

---

## 2. Key Format & Generation Lifecycle

```
sk_live_9f83a4c8e71b2a90  37b98f018e6c43029a...
|______________________|  |______________________|
     Prefix (16 chars)        Entropy (48 chars)
```

1. **Entropy Generation**:
   Keys are generated using `node:crypto.randomBytes(32)` yielding 256 bits of cryptographically secure pseudo-random entropy, encoded as a 64-character hexadecimal string.
2. **Prefix**:
   Each live key begins with `sk_live_`. The first 16 characters are recorded as the `key_prefix`.
3. **Storage**:
   The full plaintext secret (`sk_live_...`) is hashed using SHA-256 (`crypto.createHash('sha256').update(secretKey).digest('hex')`) and persisted in the `api_keys.key_hash` column.
4. **Display**:
   The plaintext key is returned to the user **once** in the creation or rotation HTTP response. Subsequent API responses omit the secret key and the hash entirely.

---

## 3. Scopes & Permission Matrix

SyncPricer enforces 10 discrete permission scopes:

| Scope | Operations Permitted | Target Endpoints |
|---|---|---|
| `read:products` | Read catalog products, check SKU prices, fetch pagination | `GET /v1/products`, `GET /v1/products/:sku` |
| `write:products` | Create products, update price/stock, bulk updates | `POST /v1/products`, `PATCH /v1/products/:sku`, `POST /v1/products/bulk-update` |
| `read:imports` | View import batch metadata, preview rows with diffs, inspect errors | `GET /v1/imports/:batchId`, `GET /v1/imports/:batchId/preview` |
| `write:imports` | Upload Excel/CSV, approve batches, apply changes, trigger rollback | `POST /v1/imports/upload`, `POST /v1/imports/:id/approve`, `POST /v1/imports/:id/apply`, `POST /v1/imports/:id/rollback` |
| `read:stores` | List connected stores (credentials masked), test store connectivity | `GET /v1/stores`, `GET /v1/stores/:id`, `POST /v1/stores/:id/test` |
| `write:stores` | Connect new stores, update credentials, trigger store sync | `POST /v1/stores`, `PATCH /v1/stores/:id`, `DELETE /v1/stores/:id`, `POST /v1/stores/:id/sync` |
| `read:webhooks` | List registered outbound webhook subscriptions | `GET /v1/webhooks/subscriptions` |
| `write:webhooks` | Create and delete outbound webhook subscriptions | `POST /v1/webhooks/subscriptions`, `DELETE /v1/webhooks/subscriptions/:id` |
| `read:audit_logs` | View tenant audit trail events and timestamps | `GET /v1/audit-logs` |
| `admin:api_keys` | Issue new keys, rotate existing keys, revoke access | `POST /v1/auth/api-keys`, `GET /v1/auth/api-keys`, `DELETE /v1/auth/api-keys/:id`, `POST /v1/auth/api-keys/:id/rotate` |

---

## 4. Authentication Pipeline

```
Incoming Request
      |
      v
Extract `Authorization: Bearer <token>`
      |
      +---> If missing/malformed -> Return HTTP 401 Unauthorized (RFC 7807)
      |
Compute SHA-256 Hash of Token
      |
Query `api_keys` table by `key_hash`
      |
      +---> If not found or `is_active == false` -> Return HTTP 401 Unauthorized
      |
Validate Expiration (`expires_at`)
      |
      +---> If expired -> Return HTTP 401 Unauthorized
      |
Verify Required Route Scopes
      |
      +---> If missing any required scope -> Return HTTP 403 Forbidden
      |
Bind Tenant Context (`runWithTenant({ tenantId: key.tenant_id })`)
      |
Set `last_used_at = NOW()`
      |
Execute Route Handler within PostgreSQL Row-Level Security Boundary
```

---

## 5. Security & Isolation Verification Evidence

The API key subsystem was thoroughly verified in `tests/unit/api-keys.test.ts` and `tests/integration/api-routes.test.ts`:
- **Hashing Verification**: Verified that `key_hash` in PostgreSQL strictly equals the SHA-256 digest of the raw key.
- **Scope Guarding**: Unit tests confirmed that an API key with only `read:products` scope is immediately denied with `HTTP 403 Forbidden` when attempting a `write:products` action.
- **Revocation Integrity**: Tested that revoked keys are immediately rejected on the very next HTTP request without delay or caching leakage.
- **Cross-Tenant Intrusion Prevention**: Confirmed that Tenant Beta attempting to use its API key to query, mutate, or rotate Tenant Alpha's resources is blocked with `HTTP 404 Not Found` or `HTTP 403 Forbidden`.

