# SYNCPRICER: PHASE 3.3 COMPLETE MASTER PLANNING PACKAGE (REVISION 6.8)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PKG-PHASE-3-3-REV6.8`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** CONSOLIDATED MASTER PLANNING SPECIFICATION — REVISION 6.8  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## MASTER PACKAGE TABLE OF CONTENTS

- [Part 1: Phase 3.3 Source Inspection Report (`SP-INSPECT-PHASE-3-3-REV6.8`)](#part-1-phase-33-source-inspection-report)
- [Part 2: Phase 3.3 Architecture Design (`SP-ARCH-PHASE-3-3-REV6.8`)](#part-2-phase-33-architecture-design)
- [Part 3: Phase 3.3 Implementation Plan (`SP-PLAN-PHASE-3-3-REV6.8`)](#part-3-phase-33-implementation-plan)
- [Part 4: Phase 3.3 Testing and Acceptance Criteria (`SP-TEST-PHASE-3-3-REV6.8`)](#part-4-phase-33-testing-and-acceptance-criteria)
- [Part 5: Phase 3.3 Architecture Revision Changelog (`SP-LOG-PHASE-3-3-REV6.8`)](#part-5-phase-33-architecture-revision-changelog)

---


# PART 1: PHASE 3.3 SOURCE INSPECTION REPORT

# SYNCPRICER: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.8)
## Baseline Verification, Boundary Integrity, and Technical Reconciliation

**Document Reference:** `SP-INSPECT-PHASE-3-3-REV6.8`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (`master @ b0ec9d6`)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** REVISION 6.8 TECHNICAL SOURCE INSPECTION — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Repository Guardrails

This technical inspection report establishes the verified baseline state and architectural constraints for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**. 

### 1.1 Mandatory Engineering Guardrails
1. **Zero Implementation Mode:** Strictly documentation and architectural planning. Zero source code changes, database migrations, dependencies, commits, or deployments are authorized in Phase 3.3.
2. **Reference Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly off-limits and remains 100% clean (`git status --short` confirms 0 modifications).
3. **Reported Baseline Preservation:** 333 existing runner tests across 19 describe suites are recorded as verified passing in the baseline repository state with zero regressions.
4. **Separation of Evidence vs Future Targets:**
   - Historical baseline runner tests: 333 (passing).
   - Planned Phase 3.3 leaf tests: 125 across 11 files (planned target).
   - Tests actually implemented in Phase 3.3: 0 (ZERO).
   - Tests actually executed in Phase 3.3: 0 (ZERO).
   - Tests passed in Phase 3.3: 0 (ZERO).
   - Projected post-implementation runner tests: $\ge 458$ ($333 \text{ baseline} + 125 \text{ planned} = 458$). The 458 figure is an unreached future acceptance target.

---

## 2. Baseline Architecture & Connector Inventory

SyncPricer currently provides hardened adapters for standard platforms:
- Shopify: Direct GraphQL Admin API connector.
- WooCommerce: REST v3 API connector.
- Custom Website First Assessment: Hardcoded bespoke REST endpoints (`POST /api/syncpricer/products/batch`, `POST /api/syncpricer/prices`).

### Architectural Evolution in Phase 3.3:
Phase 3.3 establishes merchant-configurable HTTP endpoints, safe URL parameter templating, declarative JSON AST outbound payload templates, response envelope extraction, and deterministic pagination traversal. This eliminates hardcoded upstream schemas and enables multi-tenant custom storefront integration without bespoke application modifications.

---

## 3. Network Boundary & SSRF Defense Architecture

### 3.1 Strict Node.js DNS Typing Contract
Custom DNS resolution satisfies `net.LookupFunction` using `@types/node@22.20.5`:
```typescript
import type * as dns from 'node:dns';
import type * as net from 'node:net';

export type PinnedLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number
) => void;

export function createPinnedLookup(pinnedIp: string): net.LookupFunction {
  const isV6 = pinnedIp.includes(':');
  const family = isV6 ? 6 : 4;

  return (
    _hostname: string,
    options: dns.LookupOptions,
    callback: PinnedLookupCallback
  ): void => {
    if (options && typeof options === 'object' && options.all) {
      callback(null, [{ address: pinnedIp, family }]);
    } else {
      callback(null, pinnedIp, family);
    }
  };
}
```

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
All resolved addresses undergo strict validation against the complete IANA registry:
- **IPv4 Prohibited:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`.
- **IPv6 Prohibited:** `::1/128`, `::/128`, `::ffff:0:0/96`, `::ffff:0:0:0/96`, `64:ff9b::/96`, `64:ff9b:1::/48`, `100::/64`, `2001::/23`, `2001:db8::/32`, `2002::/16`, `fc00::/7`, `fe80::/10`, `ff00::/8`.

### 3.3 IPv6 Translation Prefix Handling (RFC 6052 / RFC 8215)
- **Supported Prefixes:** `/48` (RFC 8215 Local-Use) and `/96` (RFC 6052 Well-Known).
- **Standard Unsupported Prefixes:** Valid RFC 6052 lengths `/32`, `/40`, `/56`, `/64` are unsupported by SyncPricer and fail closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.
- **RFC 8215 Extraction (`64:ff9b:1::/48`, PL = 48):**
  - Prefix (bytes 0–5): `00 64 ff 9b 00 01`
  - IPv4 High 16 bits (bytes 6–7): `c0 a8` (192.168)
  - Reserved `u`-octet (byte 8): MUST be `0x00` (RFC 6052 §2.2)
  - IPv4 Low 16 bits (bytes 9–10): `01 01` (1.1)
  - Suffix (bytes 11–15): MUST be `00 00 00 00 00` under SyncPricer security policy
  - Byte-Level Test Fixture (`SEC-TCP-12`): `00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00` decodes to `192.168.1.1` (RFC 1918), rejected with `SSRF_PROHIBITED_IP_DETECTED`.
  - Non-zero `u`-octet or suffix bits reject with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.

### 3.4 Canonical IPv4 Parsing & Mixed DNS Answer Policy
- Only canonical dotted-decimal `d.d.d.d` ($d \in [0, 255]$ with no leading zeros) is accepted. Leading zero octal, hex, dwords, and mixed-base strings reject with `INVALID_IP_FORMAT`.
- If DNS resolution returns *any* prohibited IP, the resolution is rejected immediately with `SSRF_PROHIBITED_IP_DETECTED`. No filtering to public subsets is permitted.

### 3.5 Outbound HTTP Redirect Matrix & Cross-Origin Body Protection
HTTP redirects (301, 302, 303, 307, 308) across methods (GET, HEAD, POST, PUT, PATCH, DELETE) are governed by a strict multi-hop redirect matrix:

| Status Code | Method Transformation | Body Handling | Cross-Origin Policy |
| :--- | :--- | :--- | :--- |
| **301 (Moved Permanently)** | Converted to GET (RFC 7231) | Body discarded | Permitted only for safe methods; if original request had a body, fail-closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED` |
| **302 (Found)** | Converted to GET (RFC 7231) | Body discarded | Permitted only for safe methods; if original request had a body, fail-closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED` |
| **303 (See Other)** | Strictly converted to GET | Body strictly discarded | Permitted; credentials stripped; request body discarded |
| **307 (Temporary Redirect)** | Method preserved strictly | Body preserved | Same-origin: permitted with body. Cross-origin with body: fail-closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`. Cross-origin without body (GET/HEAD): permitted |
| **308 (Permanent Redirect)** | Method preserved strictly | Body preserved | Same-origin: permitted with body. Cross-origin with body: fail-closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`. Cross-origin without body (GET/HEAD): permitted |

#### Additional Security Rules:
1. **Fail-Closed Cross-Origin Body Forwarding:** Requests carrying bodies (POST, PUT, PATCH) attempting cross-origin redirects under 301, 302, 307, or 308 fail closed immediately with error code `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`. Request bodies are never forwarded to foreign origins.
2. **Credential Stripping:** `Authorization`, `Proxy-Authorization`, `Cookie`, configured sensitive headers (`X-API-Key`, `ApiKey`), and query parameter credentials are stripped on cross-origin redirects.
3. **Multi-Hop Chains:** Chains $A \rightarrow B$, $A \rightarrow B \rightarrow C$, and $A \rightarrow B \rightarrow A$ are explicitly tested. Stripped credentials are **NEVER RESTORED**, eliminating bounce-back credential capture attacks.
4. **Client Certificate (mTLS) Origin Binding:** Configured TLS client certificates are strictly bound to the initial target origin and MUST be dropped (`clientCertificates: null`) on any cross-origin redirect to prevent client identity reflection attacks.
5. **TLS Session Reuse Restrictions:** TLS session tickets and session IDs negotiated with Origin A must never be resumed when connecting to Origin B.
6. **Redirect Location Header Sanitization:** Location header values must not exceed 2048 characters, must be valid RFC 3986 URLs, and must not contain CRLF characters (`\r`, `\n`) to prevent HTTP response splitting.
7. **Per-Hop Fresh Validation:** Every hop performs fresh DNS resolution and SSRF validation before socket creation.

### 3.6 Universal HTTPS Enforcement Across Environments
- Outbound HTTP endpoints configured by merchants must use the `https:` scheme across **ALL runtime environments** (Production, Staging, Preview, Development, and Unknown). Insecure `http:` is strictly rejected with `INSECURE_HTTP_SCHEME_PROHIBITED`.
- **Isolated Local Test Harness Exception:** Controlled local test servers run on loopback addresses (`127.0.0.1` and `::1`) to test socket pooling and header stripping without external traffic.
- **Triple-Guard Security Contract:**
  - Guard 1: `process.env.NODE_ENV === 'test'` strictly.
  - Guard 2: Explicit flag `allowInsecureTestLoopback: true`.
  - Guard 3: Destination IP strictly resolves to loopback (`127.0.0.1` or `::1`).
  - In any other environment, `allowInsecureTestLoopback` is hard-disabled and throws an invariant error `INSECURE_TEST_FLAG_PROHIBITED_IN_NON_TEST_ENV` if set.

---

## 4. Pure AST Outbound Payload Template Engine

- Pure JSON AST interpreter: Token stream $\rightarrow$ AST nodes $\rightarrow$ deterministic evaluator. Zero `eval()`, `new Function()`, or `vm` usage.
- Enforceable execution budget: $\le 1,000$ AST node visits, $le 250$ loop iterations, $le 5$ levels nesting depth, $le 65,536$ serialized UTF-8 bytes buffer, $le 20$ filter invocations. Breaches abort with `EXECUTION_BUDGET_EXCEEDED`.
- Filter safety: Whitelisted pure filters only (`round`, `upcase`, `downcase`, `strip`, `default`, `slice`, `join`). No arbitrary user code; untrusted regex prohibited (bounded RE2 only).
- Prototype pollution defense: Null-prototype objects (`Object.create(null)`). Injections via `__proto__`, `constructor`, `prototype` rejected with `PROTOTYPE_POLLUTION_DETECTED`.
- Commercial confidentiality: Outbound payload templates receive ONLY approved Storefront DTO fields via an explicit 15-field allowlist. `specifications` and `customFields` are strictly constrained to flat dictionaries of primitive values (`Record<string, string | number | boolean>`). Prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively purged at DTO build time.

---

## 5. Secret Vault Cryptographic Contract, AAD Context Binding & Distributed Accounting

### 5.1 AES-256-GCM Nonce Management & Key Lifecycle Contract
Secrets are encrypted at rest using AES-256-GCM under a comprehensive cryptographic lifecycle contract:

#### 1. Canonical AAD Encoding Specification:
To prevent ciphertext swapping across records or secret fields:
- Every encryption and decryption operation binds the ciphertext to its immutable operational context using AES-256-GCM Additional Authenticated Data (AAD).
- **Canonical Encoding Contract:**
  - Version: `AADv1`
  - Fixed field order: `aadVersion`, `envelopeVersion`, `keyVersion`, `tenantId`, `storeId`, `secretType`.
  - Field serialization: `<utf8_byte_length>:<utf8_bytes>`.
  - Length prefixes must use **exact UTF-8 byte lengths** (`Buffer.byteLength(val, 'utf8')`), NEVER JavaScript UTF-16 code unit counts (`.length`).
  - Null values are represented distinctly as `-1:`. Empty strings are represented distinctly as `0:`.
  - Canonical serialization function:
    ```typescript
    export function serializeSecretAAD(
      aadVersion: string,
      envelopeVersion: string,
      keyVersion: number,
      tenantId: string,
      storeId: string,
      secretType: string
    ): Buffer {
      const enc = (val: string | null | undefined): string => {
        if (val === null || val === undefined) return '-1:';
        const bLen = Buffer.byteLength(val, 'utf8');
        return `${bLen}:${val}`;
      };
      const canonicalString = [
        aadVersion,
        enc(envelopeVersion),
        enc(String(keyVersion)),
        enc(tenantId),
        enc(storeId),
        enc(secretType)
      ].join(':');
      return Buffer.from(canonicalString, 'utf8');
    }
    ```
- **Language-Independent Test Vectors:**
  - **Vector 1 (Standard API Key):**
    - Input: `aadVersion = "AADv1"`, `envelopeVersion = "v1"`, `keyVersion = 1`, `tenantId = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"`, `storeId = "b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22"`, `secretType = "api_key"`
    - Canonical String: `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key`
    - Serialized Byte Length: 104 bytes
    - UTF-8 Hex: `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a373a6170695f6b6579`
    - SHA-256 Digest: `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60`
  - **Vector 2 (Bearer Token with Multi-Version Key):**
    - Input: `aadVersion = "AADv1"`, `envelopeVersion = "v1"`, `keyVersion = 2`, `tenantId = "e4eaaaf2-d142-11e1-b3e4-080027620cdd"`, `storeId = "f81d4fae-7dec-11d0-a765-00a0c91e6bf6"`, `secretType = "bearer_token"`
    - Canonical String: `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token`
    - Serialized Byte Length: 110 bytes
    - UTF-8 Hex: `41414476313a323a76313a313a323a33363a65346561616166322d643134322d313165312d623365342d3038303032373632306364643a33363a66383164346661652d376465632d313164302d613736352d3030613063393165366266363a31323a6265617265725f746f6b656e`
    - SHA-256 Digest: `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066`
- **Strict Trust Boundary:** Context fields MUST be derived strictly from trusted database record state, never untrusted client payloads.
- **Cryptographic Enforcement:** Verification failure during decryption throws `CIPHERTEXT_AUTHENTICATION_FAILED`.

#### 2. Nonce Collision Control & Key Rotation (NIST SP 800-38D):
- Maximum $2^{20}$ ($1,048,576$) cumulative encryption operations per Data Encryption Key (DEK). Reaching this threshold mandates key rotation.
- Calendar rotation: Mandatory every 90 days (standard) / 365 days maximum.
- Envelope tracking: `v1:${keyVersion}:${ivHex}:${authTagHex}:${ciphertextHex}`.
- Multi-version Keyring maintains historical DEKs for decryption while `ACTIVE_KEY_VERSION` is used for write encryptions. Background migration re-encrypts historical records.

### 5.2 Atomic Distributed Encryption Usage Accounting Protocol
- **Central Counter Table:**
  ```sql
  CREATE TABLE key_encryption_counters (
      key_version INTEGER PRIMARY KEY,
      counter BIGINT NOT NULL DEFAULT 0,
      max_operations BIGINT NOT NULL DEFAULT 1048576,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ```
- **Atomic Reservation Protocol:**
  ```sql
  UPDATE key_encryption_counters
  SET counter = counter + $1,
      updated_at = NOW()
  WHERE key_version = $2
    AND counter + $1 <= max_operations
  RETURNING counter;
  ```
- If the increment exceeds `max_operations` ($2^{20}$), zero rows are returned. The application fails closed immediately with `ENCRYPTION_KEY_VOLUME_EXCEEDED` and triggers administrative alerts.
- Persisted in PostgreSQL, guaranteeing lossless tracking across worker process crashes and cluster restarts.

### 5.3 Query Parameter Secrets
- Query parameter secret substitution is **strictly prohibited by default** (`allowQueryParameterCredentials: false`).
- Permitted only if store configuration explicitly sets `allowQueryParameterCredentials: true`.
- All query parameters containing credentials must be scrubbed across all logs, telemetry, and error reports.

---

## 6. Comprehensive PostgreSQL Security Model & Persistence Parity

### 6.1 Scope of Database Encryption
1. **Encrypted Secrets (AES-256-GCM at rest):** API keys, basic auth passwords, OAuth access tokens, bearer tokens, webhook signature secrets.
2. **Plaintext Operational Metadata:** Endpoint URLs, HTTP methods, non-sensitive headers, timeouts, retry configurations, response envelope paths, pagination schemas, template strings.
3. **Sensitive Metadata Protected via RLS:** Tenant store ownership, capabilities, activation status, configuration revision history, error logs, and audit entries.

### 6.2 PostgreSQL Row-Level Security Permissive & Restrictive Policy Composition
In PostgreSQL (Chapter 40.5), restrictive policies do NOT grant access on their own; they narrow access using `AND` composition against permissive policies. A secure architecture MUST define both:

```sql
-- DDL & Complete Permissive + Restrictive RLS Specification for store_endpoint_configurations
CREATE TABLE store_endpoint_configurations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    store_id UUID NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT false,
    catalog_fetch_endpoint JSONB,
    price_push_endpoint JSONB,
    inventory_push_endpoint JSONB,
    capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_store_endpoint_store FOREIGN KEY (tenant_id, store_id) 
        REFERENCES stores (tenant_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX idx_store_endpoints_active 
ON store_endpoint_configurations (tenant_id, store_id) 
WHERE is_active = true;

-- Mandatory RLS Activation & Forced Enforcement
ALTER TABLE store_endpoint_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_endpoint_configurations FORCE ROW LEVEL SECURITY;

-- 1. Base Permissive Policy (Grants access strictly to rows matching app.current_tenant_id)
CREATE POLICY store_endpoint_tenant_isolation_permissive ON store_endpoint_configurations
    AS PERMISSIVE
    FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- 2. Restrictive Guardrail Policy (Narrows access with AND; prevents any future permissive policy from broadening tenant boundary)
CREATE POLICY store_endpoint_tenant_isolation_restrictive ON store_endpoint_configurations
    AS RESTRICTIVE
    FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Dedicated Complete Permissive + Restrictive RLS Policies for audit_logs
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- Permissive Read Policy: Tenants can read matching tenant context
CREATE POLICY audit_logs_tenant_select_permissive ON audit_logs
    AS PERMISSIVE
    FOR SELECT TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Permissive Insert Policy: Tenants can insert records matching tenant context
CREATE POLICY audit_logs_tenant_insert_permissive ON audit_logs
    AS PERMISSIVE
    FOR INSERT TO syncpricer_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Restrictive Tenant Boundary Guardrail: Enforces tenant isolation with AND across all operations
CREATE POLICY audit_logs_tenant_restrictive ON audit_logs
    AS RESTRICTIVE
    FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Restrictive Update Prohibition: Audit records are append-only; updates prohibited unconditionally
CREATE POLICY audit_logs_prohibit_update ON audit_logs
    AS RESTRICTIVE
    FOR UPDATE TO syncpricer_app
    USING (false)
    WITH CHECK (false);

-- Restrictive Delete Prohibition: Tenants cannot delete audit records; automated purges run under admin role
CREATE POLICY audit_logs_prohibit_delete ON audit_logs
    AS RESTRICTIVE
    FOR DELETE TO syncpricer_app
    USING (false);
```

### 6.3 Database Client Connection Disposal Contract
- Transactions execute within `SELECT set_config('app.current_tenant_id', $1, true);`.
- Pool return executes `RESET ALL;` to clear transaction-local settings while preserving prepared statements.
- When an unrecoverable protocol error occurs, the client connection must be destroyed and removed from the pool via the standard `pg-pool` API: `client.release(err)` (or `client.release(true)`). Calling `client.destroy()` is not a standard public API of `pg.PoolClient`.
- **Dependency Verification Limitation:** Inspection of the target repository's `package.json` reveals that neither `pg` nor `pg-pool` is currently installed (in-memory mock libraries `@electric-sql/pglite` and `pg-mem` are present for unit testing). This pool disposal contract is established as the mandatory specification for production database client integration.

### 6.4 Decision A Persistence Alternatives & Security Parity
The dedicated table `store_endpoint_configurations` is **conditional on Owner Approval of Option A.1**.

If the Project Owner selects **Option A.2 (JSONB column on `stores` table)**, the following equivalent minimum security and concurrency requirements MUST be enforced:
1. **Atomic Optimistic Locking:**
   ```sql
   UPDATE stores
   SET endpoint_configuration = $1,
       version = version + 1,
       updated_at = NOW()
   WHERE id = $2
     AND tenant_id = $3
     AND version = $4;
   ```
   If 0 rows are updated, throws `CONFIGURATION_CONCURRENCY_CONFLICT`.
2. **Inherited RLS Enforcement:** The parent `stores` table must enforce `FORCE ROW LEVEL SECURITY` with restrictive tenant isolation policies.
3. **Payload Confidentiality:** Sensitive credentials embedded within the JSONB structure must be encrypted using AES-256-GCM with AAD context binding prior to JSONB serialization.
4. **Audit Logging Parity:** Any update or removal of the JSONB endpoint configuration must trigger an append-only audit record in `audit_logs`.

### 6.5 Audit Retention, Key Governance & Privacy Lifecycle
- **Technical Attribution vs Corporate Retention Policy:** Column-specific `ON DELETE SET NULL (store_id)` preserves technical database tenant attribution (`tenant_id NOT NULL`) upon store deletion. It does NOT independently guarantee immutability or statutory compliance; data retention duration is governed strictly by an approved Corporate Data Retention Policy.
- **Actor Attribution & Linkability:** Internal `actor_id UUID` is pseudonymous. Deleting user directory accounts severs personal linkability.
- **Pseudonymization vs Crypto-Shredding:** Keyed HMAC tokens remain pseudonymous personal data under CJEU Case C-582/14 (*Breyer*) and GDPR Article 4(5). Anonymization requires an objective assessment that identification is no longer reasonably possible. **Cryptographic erasure alone does not automatically anonymize every record.**
- **Key Destruction Scope:** Encryption key destruction renders ciphertext inaccessible only if all key copies (KMS, backups, DR snapshots) are addressed. HMAC key destruction stops future signing but does not delete stored tokens.
- **Backup Tombstones & Purge Execution:** Rolling 30-day backups with restoration tombstones prevent revived deleted data. Scheduled cron purge jobs delete records exceeding retention windows.

---

## 7. Status of Outstanding Owner Decisions

The following five architectural items remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Status |
| :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS with explicit permissive and restrictive policies. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' \| 'PAGE_OFFSET' \| 'BOOLEAN_FLAG' \| 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention under corporate policy. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **PENDING OWNER APPROVAL** |

---

## 8. Authoritative Mathematical Test Accounting

```
Existing Baseline Leaf Tests:                            165 (REPORTED BASELINE)
Existing Phase 3.2 Leaf Tests:                           150 (REPORTED BASELINE)
Existing Parent Test Wrappers:                            18 (REPORTED BASELINE)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 Status:
  - Phase 3.3 Tests Implemented:                           0 (ZERO)
  - Phase 3.3 Tests Executed:                              0 (ZERO)
  - Phase 3.3 Tests Passed:                                0 (ZERO)
  - Phase 3.3 Tests Skipped / Failed:                      0 (ZERO)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


---


# PART 2: PHASE 3.3 ARCHITECTURE DESIGN

# SYNCPRICER: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.8)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-ARCH-PHASE-3-3-REV6.8`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** ARCHITECTURAL DESIGN SPECIFICATION — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Architectural Vision & Scope

Phase 3.3 delivers the technical foundation for merchant-configurable HTTP endpoints, safe URL templating, outbound payload templating via a pure AST evaluator, response envelope extraction, robust pagination handling, and complete tenant isolation. This empowers custom ecommerce merchants to integrate existing storefronts without bespoke code changes in SyncPricer.

### 1.1 Non-Negotiable Engineering Guardrails
1. **Zero Implementation Mode:** Strictly documentation and architectural specification. Zero code modifications, database migrations, or dependencies are introduced in this phase.
2. **Reference Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly off-limits and remains 100% clean (`git status --short` confirms 0 modifications).
3. **Reported Baseline Preservation:** 333 existing runner tests across 19 describe suites are recorded as verified passing in the baseline repository state with zero regressions.
4. **Separation of Evidence vs Future Targets:**
   - Historical baseline runner tests: 333 (passing).
   - Planned Phase 3.3 leaf tests: 125 across 11 files (planned target).
   - Tests actually implemented in Phase 3.3: 0 (ZERO).
   - Tests actually executed in Phase 3.3: 0 (ZERO).
   - Tests passed in Phase 3.3: 0 (ZERO).
   - Projected post-implementation runner tests: $\ge 458$ ($333 \text{ baseline} + 125 \text{ planned} = 458$). The 458 figure is an unreached future acceptance target.

---

## 2. Core Architectural Principles & Boundaries

- **Custom Ecommerce First Architecture:** Custom ecommerce integrations form the primary, first-class architectural integration model for SyncPricer. Platform-specific connectors (Shopify GraphQL Admin API, WooCommerce REST API) are modular adapter extensions implementing the unified connector lifecycle.
- **Zero External Dependencies:** Implemented entirely using Node.js built-in modules (`node:crypto`, `node:url`, `node:net`, `node:dns`, `node:https`), existing `re2`, and existing project utilities.
- **Pure AST Evaluation with Enforceable Budget:** Template resolution strictly forbids JavaScript code evaluation (`eval`, `Function`, `vm`). Dynamic templates are parsed into a deterministic Abstract Syntax Tree (AST) evaluated under an enforceable execution budget (max node visits, loop iterations, recursion depth, filter operations, and serialized UTF-8 buffer size).
- **Financial Confidentiality:** Outbound templates have access only to the 15-field Storefront DTO allowlist. Prohibited internal keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively scrubbed.
- **Strict Network Boundary:** All outbound traffic undergoes strict IP validation, DNS rebinding mitigation, physical socket IP pinning, anti-SSRF protections, universal HTTPS enforcement across all environments, and per-hop redirect security with credential stripping.
- **Tenant Isolation:** Multi-tenancy is enforced at the database engine level via PostgreSQL Row-Level Security (RLS) defining both base `PERMISSIVE` policies and restrictive security guardrails (`AS RESTRICTIVE`) across both configuration and audit tables, `FORCE ROW LEVEL SECURITY`, `NOBYPASSRLS` roles, and connection pool lifecycle hygiene.

---

## 3. Network Transport, SSRF & Physical Socket IP Pinning

### 3.1 Strict Node.js DNS Typing Contract
In `@types/node@22.20.5`, `net.LookupFunction` accepts `options: dns.LookupOptions` and callback `(err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void`.

Custom DNS resolution is implemented with a strictly-typed lookup function:
```typescript
import type * as dns from 'node:dns';
import type * as net from 'node:net';

export type PinnedLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number
) => void;

export function createPinnedLookup(pinnedIp: string): net.LookupFunction {
  const isV6 = pinnedIp.includes(':');
  const family = isV6 ? 6 : 4;

  return (
    _hostname: string,
    options: dns.LookupOptions,
    callback: PinnedLookupCallback
  ): void => {
    if (options && typeof options === 'object' && options.all) {
      callback(null, [{ address: pinnedIp, family }]);
    } else {
      callback(null, pinnedIp, family);
    }
  };
}
```

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
Before any physical connection is made, all resolved IP addresses are evaluated against the complete IANA Special-Purpose Address Registry:
- **IPv4 Prohibited Ranges:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`.
- **IPv6 Prohibited Ranges:** `::1/128`, `::/128`, `::ffff:0:0/96`, `::ffff:0:0:0/96`, `64:ff9b::/96`, `64:ff9b:1::/48`, `100::/64`, `2001::/23`, `2001:db8::/32`, `2002::/16`, `fc00::/7`, `fe80::/10`, `ff00::/8`.

### 3.3 Exact IPv4 Extraction from IPv6 Translation Prefixes (RFC 6052 / RFC 8215)
- **SyncPricer Supported Prefix Lengths:** SyncPricer deliberately supports `/48` (RFC 8215 / RFC 6052 Local-Use) and `/96` (RFC 6052 Well-Known Prefix).
- **Standard Unsupported Prefix Lengths:** Prefix lengths `/32`, `/40`, `/56`, `/64` are valid Internet standards defined in RFC 6052, but are **unsupported by the SyncPricer implementation**. Encountering these standard but unsupported prefix lengths or any unlisted prefix triggers immediate fail-closed rejection with error code `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.
- **RFC 8215 Extraction (`64:ff9b:1::/48`, PL = 48):**
  - Prefix (bytes 0–5): `00 64 ff 9b 00 01`
  - Embedded IPv4 High 16 bits (bytes 6–7): `c0 a8` (192.168)
  - Reserved `u`-octet (byte 8): MUST be `0x00` (RFC 6052 Section 2.2)
  - Embedded IPv4 Low 16 bits (bytes 9–10): `01 01` (1.1)
  - Suffix (bytes 11–15): MUST be `00 00 00 00 00` under SyncPricer security policy
  - Byte-Level Verified Test Fixture (`SEC-TCP-12`): `00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00` decodes to `192.168.1.1` (RFC 1918), rejected with `SSRF_PROHIBITED_IP_DETECTED`.
  - Non-zero `u`-octet or suffix bits reject with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.

### 3.4 Strict Canonical IPv4 Parsing & Rejection of Alternate Numeric Formats
Only canonical dotted-decimal `d.d.d.d` ($d \in [0, 255]$ with no leading zeros) is accepted. Leading zero octal (`0177.0.0.1`), hexadecimal (`0x7f000001`), integer dwords (`2130706433`), and mixed-base strings are strictly rejected with `INVALID_IP_FORMAT` before CIDR evaluation.

### 3.5 Deterministic Policy for Mixed DNS Answers
If DNS resolution returns *any* IP belonging to a prohibited range, the resolution is rejected immediately with `SSRF_PROHIBITED_IP_DETECTED`. No filtering to public subsets is permitted.

### 3.6 Outbound Socket Connection Pooling, Physical Pinning & Complete Redirect Credential Protection
- **Default Untrusted Endpoint Policy:** Keep-alive is disabled by default (`agent: false`, `Connection: close`). Sockets are destroyed immediately after request completion.
- **Isolated Pooled Agent Keying:** If pooling is explicitly enabled, pool keys are isolated per destination IP and store: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}`.
- **Physical Socket Verification Contract:** Physical socket connection tests assert `assert.strictEqual(socket.remoteAddress, pinnedIp)`.
- **Exhaustive Multi-Hop HTTP Redirect Matrix:**
  HTTP status codes (301, 302, 303, 307, 308) across methods (GET, HEAD, POST, PUT, PATCH, DELETE) are governed by this strict security contract:

  | Status Code | Method Transformation | Request Body Handling | Cross-Origin Redirect Policy | Credential & Cert Stripping |
  | :--- | :--- | :--- | :--- | :--- |
  | **301 (Moved Permanently)** | Converted to GET (RFC 7231 / RFC 9110) | Body discarded | Permitted only for originally bodiless requests (GET, HEAD); if original request had a body (POST, PUT, PATCH), **FAIL CLOSED** with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED` | All credentials stripped; mTLS client certs dropped; query credentials stripped |
  | **302 (Found)** | Converted to GET (RFC 7231 / RFC 9110) | Body discarded | Permitted only for originally bodiless requests (GET, HEAD); if original request had a body (POST, PUT, PATCH), **FAIL CLOSED** with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED` | All credentials stripped; mTLS client certs dropped; query credentials stripped |
  | **303 (See Other)** | Strictly converted to GET | Body strictly discarded | Permitted across origins; method becomes GET; body discarded | All credentials stripped; mTLS client certs dropped; query credentials stripped |
  | **307 (Temporary Redirect)** | Method strictly preserved (POST stays POST, PUT stays PUT, DELETE stays DELETE) | Body preserved | Same-origin: permitted with body. Cross-origin with body: **FAIL CLOSED** with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`. Cross-origin without body (GET, HEAD): permitted | All credentials stripped; mTLS client certs dropped; query credentials stripped |
  | **308 (Permanent Redirect)** | Method strictly preserved (POST stays POST, PUT stays PUT, DELETE stays DELETE) | Body preserved | Same-origin: permitted with body. Cross-origin with body: **FAIL CLOSED** with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`. Cross-origin without body (GET, HEAD): permitted | All credentials stripped; mTLS client certs dropped; query credentials stripped |

  1. **Fail-Closed Cross-Origin Body Forwarding:**
     - For requests carrying bodies (POST, PUT, PATCH), cross-origin redirects under 301, 302, 307, or 308 MUST FAIL CLOSED immediately with error code `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`.
     - Request bodies are never forwarded to an external foreign origin, preventing payload reflection and unintended remote data modification.
  2. **Exhaustive List of Sensitive Authentication Material Stripped on Cross-Origin Redirects:**
     - `Authorization` (Bearer tokens, Basic auth credentials, OAuth tokens).
     - `Proxy-Authorization` (Proxy credentials).
     - `Cookie` (Session cookies, authentication cookies, security tokens).
     - Configured sensitive custom headers (e.g. `X-API-Key`, `X-Shopify-Access-Token`, `X-Merchant-Secret`, `ApiKey`).
     - Query parameter credentials (e.g. `?apiKey=...`, `?token=...`, `?secret=...`).
     - TLS client certificates (mTLS): origin binding is strictly enforced. Any configured TLS client certificate (`cert`, `key`, `ca`) is strictly bound to the initial target origin and MUST be dropped (`clientCertificates: null`) on any cross-origin redirect to prevent client identity reflection attacks.
  3. **Multi-Hop Redirect Chains & No Credential Restoration:**
     - Chains tested: Origin $A \rightarrow$ Origin $B$ (single cross-origin redirect), Origin $A \rightarrow$ Origin $B \rightarrow$ Origin $C$ (multi-hop redirect), and Origin $A \rightarrow$ Origin $B \rightarrow$ Origin $A$ (redirect returning to initial origin).
     - **CREDENTIALS ARE NEVER RESTORED**. Once stripped at hop 1, returning to origin $A$ does NOT restore or re-attach credentials. This eliminates bounce-back credential capture vulnerabilities.
  4. **Zero Credential Exposure in Diagnostics:** Credentials stripped during redirects must NEVER appear in redirect errors, log events, APM traces, or exception objects.
  5. **Per-Hop Fresh DNS Resolution & SSRF Validation:** Every single redirect hop performs fresh DNS resolution and full SSRF validation on the target URL before any connection is initiated. Prohibited destinations abort with `SSRF_PROHIBITED_IP_DETECTED`.
  6. **Redirect Loop & Hop Limits:** Maximum 3 redirect hops. Visited URLs are tracked in an in-memory set; cycles abort with `REDIRECT_CYCLE_DETECTED`.
  7. **Protocol Transition Policy:** Insecure downgrade (HTTPS $\rightarrow$ HTTP) is strictly prohibited and rejected immediately with `INSECURE_REDIRECT_DOWNGRADE`. Non-HTTPS targets in a redirect chain are rejected with `INSECURE_PROTOCOL_REJECTED`.
  8. **Redirect Location Header Sanitization:** Location header values must not exceed 2048 characters, must parse as valid RFC 3986 URLs, and must not contain carriage return or newline characters (`\r`, `\n`) to prevent HTTP response splitting.
  9. **TLS Session Reuse Restrictions:** TLS session resumption (session tickets and session IDs) is strictly isolated by target origin (`${protocol}://${hostname}:${port}`). A TLS session negotiated with Origin A MUST NEVER be resumed when connecting to Origin B.

### 3.7 Universal HTTPS Enforcement Across All Environments vs Isolated Test Fixtures
1. **Universal HTTPS Enforcement Across All Runtime Environments:**
   - Outbound HTTP endpoints configured by merchants MUST use the `https:` scheme across **ALL environments**: Production (`NODE_ENV === 'production'`), Staging (`NODE_ENV === 'staging'`), Preview (`NODE_ENV === 'preview'`), Development (`NODE_ENV === 'development'`), and Unknown or unset environments.
   - Any URL with scheme `http:` is strictly rejected at configuration validation time with error code `INSECURE_HTTP_SCHEME_PROHIBITED`.
   - Runtime transport execution rejects non-HTTPS schemes with `INSECURE_PROTOCOL_REJECTED`.
2. **Isolated Local HTTP Test Fixtures (Strict Test Harness Exception):**
   - In test suites, controlled local test servers (using Node.js `http.createServer` and `https.createServer`) run on loopback addresses (`127.0.0.1` and `::1`) to test socket pooling, header stripping, and streaming limits without external network traffic.
   - **Triple-Guard Security Contract:**
     - Guard 1: Must satisfy `process.env.NODE_ENV === 'test'` strictly.
     - Guard 2: Must explicitly provide `allowInsecureTestLoopback: true`.
     - Guard 3: Destination IP must resolve strictly to loopback (`127.0.0.1` or `::1`).
     - In any other environment, `allowInsecureTestLoopback` is hard-disabled and throws an invariant error `INSECURE_TEST_FLAG_PROHIBITED_IN_NON_TEST_ENV` if set.

### 3.8 Precise HTTP Timeout and Request Deadline Contract
1. **Connection Timeout (5,000ms):** Max time to establish TCP connection and complete TLS negotiation. Throws `CONNECT_TIMEOUT`.
2. **Response Timeout (15,000ms):** Defined as Time to First Byte / Response Headers: max time from completed request dispatch until initial response headers are received. Throws `RESPONSE_TIMEOUT`.
3. **Idle Timeout (30,000ms):** Max interval without receiving data chunks while reading the streaming response body. Throws `IDLE_TIMEOUT`.
4. **Total Cumulative Request Deadline (60,000ms):** Overarching hard deadline covering DNS, connection, all redirect hops, and complete body streaming. Cancels pipeline and throws `TOTAL_DEADLINE_EXCEEDED`.

### 3.9 Technical Payload & Streaming Response Buffer Limits
1. `MAX_ITEM_PAYLOAD_BYTES`: 65,536 serialized UTF-8 bytes (64 KB), measured via `Buffer.byteLength(str, 'utf8')`.
2. `MAX_BATCH_PAYLOAD_BYTES`: 4,194,304 serialized UTF-8 bytes (4 MB), measured via `Buffer.byteLength(str, 'utf8')`.
3. `MAX_RESPONSE_BODY_BYTES`: 10,485,760 UTF-8 bytes (10 MB strict streaming response buffer ceiling).
4. `MAX_PAGE_SIZE_LIMIT`: 250 records per page ceiling (default 100).

---

## 4. URL Template Resolver & Declarative AST Payload Engine

### 4.1 URL Template Resolver & Secret Substitution
- Scheme whitelist: `https:` only (`http:` rejected with `INSECURE_SCHEME_ERROR`).
- Path traversal protection: Path segments undergo strict RFC 3986 encoding; sequences such as `..`, `%2e%2e`, and `//` are strictly rejected with `PATH_TRAVERSAL_DETECTED`.
- Secret substitution: `{SECRET:name}` placeholders are populated from encrypted store vault secrets with zero disclosure in exception traces or operational logs.

### 4.2 Pure AST Outbound Payload Template Engine with Execution Budget
- Template syntax: Lightweight Liquid-compatible subset (`{{ product.title }}`, `{{ product.price | round: 2 }}`).
- Pure AST Evaluator: Parsed into token stream $\rightarrow$ AST nodes $\rightarrow$ deterministic evaluator. Zero `eval()`, `new Function()`, or `vm` usage.
- Strict variable sandboxing: Root context is strictly locked to the 15-field Storefront DTO.
- **Enforceable Execution Budget & Computational Safety:**
  - `MAX_AST_NODE_VISITS`: 1,000 node visits ceiling per template execution.
  - `MAX_LOOP_ITERATIONS`: 250 loop iterations ceiling.
  - `MAX_AST_DEPTH`: 5 levels nesting ceiling.
  - `MAX_ITEM_PAYLOAD_BYTES`: 65,536 serialized UTF-8 bytes ceiling, measured via `Buffer.byteLength(str, 'utf8')`.
  - `MAX_FILTER_INVOCATIONS`: 20 filter invocations ceiling.
  - **Filter Safety:** Only supported pure filters (`round`, `upcase`, `downcase`, `strip`, `default`, `slice`, `join`). No user-defined functions. Untrusted regex prohibited (bounded RE2 only). Predictable cost. Budget exhaustion aborts immediately with `EXECUTION_BUDGET_EXCEEDED`.

---

## 5. Secret Vault Cryptographic Contract, Nonce Lifecycle & Multi-Boundary Redaction

### 5.1 AES-256-GCM Nonce Management, Canonical AAD Context Binding & Key Lifecycle Contract
Secrets (API keys, bearer tokens, passwords) are encrypted at rest using AES-256-GCM under a comprehensive cryptographic lifecycle contract:

#### 1. Canonical AAD Encoding Specification & Language-Independent Test Vectors:
To prevent ciphertext relocation attacks (e.g. copying an encrypted secret from one merchant store to another, or from a webhook secret to an API key field):
- Every encryption and decryption operation binds the ciphertext to its immutable operational context using AES-256-GCM Additional Authenticated Data (AAD).
- **Canonical Serialization Contract:**
  - Version: `AADv1`
  - Fixed field order: `aadVersion`, `envelopeVersion`, `keyVersion`, `tenantId`, `storeId`, `secretType`.
  - Field serialization: `<utf8_byte_length>:<utf8_bytes>`.
  - Length prefixes must use **exact UTF-8 byte lengths** (`Buffer.byteLength(val, 'utf8')`), NEVER JavaScript UTF-16 code unit counts (`.length`).
  - Null values are represented distinctly as `-1:`. Empty strings are represented distinctly as `0:`.
  - Canonical serialization function:
    ```typescript
    export function serializeSecretAAD(
      aadVersion: string,
      envelopeVersion: string,
      keyVersion: number,
      tenantId: string,
      storeId: string,
      secretType: string
    ): Buffer {
      const enc = (val: string | null | undefined): string => {
        if (val === null || val === undefined) return '-1:';
        const bLen = Buffer.byteLength(val, 'utf8');
        return `${bLen}:${val}`;
      };
      const canonicalString = [
        aadVersion,
        enc(envelopeVersion),
        enc(String(keyVersion)),
        enc(tenantId),
        enc(storeId),
        enc(secretType)
      ].join(':');
      return Buffer.from(canonicalString, 'utf8');
    }
    ```
- **Language-Independent Test Vectors:**
  - **Vector 1 (Standard API Key):**
    - Input: `aadVersion = "AADv1"`, `envelopeVersion = "v1"`, `keyVersion = 1`, `tenantId = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"`, `storeId = "b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22"`, `secretType = "api_key"`
    - Canonical String: `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key`
    - Serialized Byte Length: 104 bytes
    - UTF-8 Hex: `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a373a6170695f6b6579`
    - SHA-256 Digest: `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60`
  - **Vector 2 (Bearer Token with Multi-Version Key):**
    - Input: `aadVersion = "AADv1"`, `envelopeVersion = "v1"`, `keyVersion = 2`, `tenantId = "e4eaaaf2-d142-11e1-b3e4-080027620cdd"`, `storeId = "f81d4fae-7dec-11d0-a765-00a0c91e6bf6"`, `secretType = "bearer_token"`
    - Canonical String: `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token`
    - Serialized Byte Length: 110 bytes
    - UTF-8 Hex: `41414476313a323a76313a313a323a33363a65346561616166322d643134322d313165312d623365342d3038303032373632306364643a33363a66383164346661652d376465632d313164302d613736352d3030613063393165366266363a31323a6265617265725f746f6b656e`
    - SHA-256 Digest: `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066`
- **Strict Trust Boundary:** Context fields (`tenantId`, `storeId`, `secretType`) MUST be derived exclusively from trusted database session state or validated server-side record context. Under NO CIRCUMSTANCES may AAD parameters be accepted from untrusted client requests, user query parameters, or unauthenticated HTTP payloads.
- **Cryptographic Enforcement:** Verification failure during decryption throws `CIPHERTEXT_AUTHENTICATION_FAILED`.

#### 2. Nonce Collision Control & Invocation Limits (NIST SP 800-38D):
- Under NIST SP 800-38D Section 8.3, for a 96-bit random nonce generated using a CSPRNG, the collision probability increases with invocation volume.
- **SyncPricer Safety Volume Ceilings:** To maintain a defensive margin orders of magnitude below the theoretical collision threshold, SyncPricer establishes three distinct, unambiguous counting boundaries:
  1. **Maximum $2^{20}$ ($1,048,576$) Cumulative Encryption Operations per DEK:**
     - Enforces hard stop against NIST SP 800-38D random nonce collision limits.
     - Monitored and enforced atomically across distributed worker nodes via the PostgreSQL `key_encryption_counters` table.
     - Reaching $2^{20}$ triggers an automated administrative warning and mandates immediate key rotation.
  2. **Maximum 100,000 Distinct Logical Secret Versions:**
     - Threshold for active, distinct stored credentials under a key version.
     - Governed at the application logic layer.
  3. **Migration Re-encryptions:**
     - Distinct batch counter tracking re-encryption migrations from legacy key versions to the active key version.
     - Each migration re-encryption increments the active key's cumulative operation counter.

#### 3. Atomic Distributed Encryption Usage Accounting Protocol:
To guarantee accurate operation counting in a multi-node horizontal deployment:
- **Central Counter Table:**
  ```sql
  CREATE TABLE key_encryption_counters (
      key_version INTEGER PRIMARY KEY,
      counter BIGINT NOT NULL DEFAULT 0,
      max_operations BIGINT NOT NULL DEFAULT 1048576,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ```
- **Atomic Reservation Protocol:**
  Worker nodes execute atomic reservation queries to acquire operation blocks (e.g. batch size of 50 operations):
  ```sql
  UPDATE key_encryption_counters
  SET counter = counter + $1,
      updated_at = NOW()
  WHERE key_version = $2
    AND counter + $1 <= max_operations
  RETURNING counter;
  ```
- **Fail-Closed Security Enforcement:** If the atomic increment exceeds `max_operations` ($2^{20}$), the query returns zero rows. The application fails closed immediately, rejecting further encryptions with `ENCRYPTION_KEY_VOLUME_EXCEEDED` and triggering automated key rotation alerts.
- **Node Restart Recovery:** Because counters are persisted in PostgreSQL, node crashes, restarts, or autoscaling events maintain continuous, lossless tracking across the cluster.

#### 4. Key Rotation Schedule & Envelope Format:
- **Calendar-Based Mandatory Rotation:** Every 90 days (standard enterprise cadence) with a hard maximum calendar lifetime of 365 days.
- **Envelope Format:** `v1:${keyVersion}:${ivHex}:${authTagHex}:${ciphertextHex}`.
- **Multi-Version Keyring:** In-memory Keyring maps historical `keyVersion` to DEKs. `ACTIVE_KEY_VERSION` is used for write encryptions; retired keys remain read-only for decryption. Background batch migration re-encrypts historical records, enabling secure key destruction.

### 5.2 Multi-Boundary Secret Redaction Contract
Credentials must be protected throughout their entire operational lifecycle:
1. **Application Logs:** Structured loggers (`pino`) enforce mandatory redaction paths for `headers['authorization']`, `headers['proxy-authorization']`, `headers['cookie']`, `headers['x-api-key']`, and URL query parameters containing keys/tokens.
2. **HTTP Client Diagnostics:** Transport logging redacts request headers and query strings before emitting debug events.
3. **Error Responses:** Client-facing API responses and error objects scrub URL query parameters, authorization headers, and raw request bodies.
4. **Request Tracing (OpenTelemetry):** Distributed tracing spans sanitize `http.url` and `http.target` using `sanitizeUrl(url)`.
5. **Monitoring & Telemetry:** Metrics labels only capture domain hostname, HTTP method, and status code (never path query parameters or secret headers).
6. **Redirect Processing:** Stripped credentials and intermediate redirect URLs with query secrets are sanitized prior to logging redirect transitions.
7. **Database Records:** Sensitive credentials stored in endpoint configurations are encrypted using AES-256-GCM with AAD context binding prior to insertion.
8. **Debugging Output:** REPL and test dump helpers pass objects through a deep redaction filter.

### 5.3 Query Parameter Secrets & Telemetry Leakage Governance
- **Default Prohibition:** Query parameter secret substitution is **STRICTLY PROHIBITED BY DEFAULT** (`allowQueryParameterCredentials: false`).
- **Explicit Override:** Query parameter substitution is permitted if and only if the merchant configuration explicitly specifies `allowQueryParameterCredentials: true`.
- **Mandatory Redaction:** URL sanitization filters must scrub sensitive query parameter names (`api_key`, `key`, `token`, `secret`, `password`, `auth`) at all logging, APM, and error reporting boundaries. Credentials must NEVER be copied into error messages or operational logs.

---

## 6. Financial Confidentiality & Storefront DTO Constraints

Outbound payload templates receive ONLY approved Storefront DTO fields via an explicit 15-field allowlist:
`id`, `sku`, `title`, `description`, `price`, `compareAtPrice`, `currency`, `inventoryQuantity`, `stockStatus`, `barcode`, `weight`, `weightUnit`, `images`, `specifications`, `customFields`.

### Nested DTO Hardening:
- `specifications` and `customFields` are strictly constrained to flat dictionaries of primitive values (`Record<string, string | number | boolean>`). Nested objects and arrays are rejected at configuration time.
- `FinancialKeyMatcher` recursively purges prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) at DTO build time.
- Dry-run preview executes entirely in-memory with a verified guarantee of 0 remote HTTP calls dispatched.

---

## 7. Pagination Extraction & Strategy Selection (Provisional)

### 7.1 Pagination Strategy Options (Pending Owner Approval)
- **Option 1 (Provisional Recommendation):** Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`).
- **Option 2 (Alternative A):** Cursor-First Hierarchy (Tier 1: `nextPageCursorPath`, Tier 2: `hasMorePath`, Tier 3: `lastRecordIdPath`, Tier 4: Length fallback).
- **Option 3 (Alternative B):** Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`).

### 7.2 Ten Deterministic Operational Rules
1. Missing cursor halts cleanly (`STATUS = 'SUCCESS'`).
2. Null or empty string cursor halts cleanly.
3. Non-string cursor types throw `INVALID_PAGINATION_TOKEN`.
4. Immediate repeated cursor throws `PAGINATION_CYCLE_DETECTED`.
5. Multi-hop cyclic loop throws `PAGINATION_CYCLE_DETECTED` via in-memory `visitedCursorHashes` set.
6. Cursor hash tracking is strictly scoped per `syncJobId` instance and garbage collected upon sync termination.
7. Conflicting signals (`hasMore: false` with cursor present) prioritize termination. Conflicting signals (`hasMore: true` with missing cursor) throw `INVALID_PAGINATION_TOKEN`.
8. Empty page results halt cleanly.
9. Maximum page ceiling (1000 pages) throws `PAGE_LIMIT_EXCEEDED`.
10. Partial import accounting: committed pages preserved, overall job marked `FAILED` with `INCOMPLETE_IMPORT_RECORDED`.

---

## 8. Comprehensive PostgreSQL Security Model, Deletion Interactions & Audit Lifecycle

### 8.1 Scope of Database Encryption, Plaintext Metadata & RLS Protection
1. **Encrypted Secrets (AES-256-GCM at rest):**
   - API keys, HTTP basic auth passwords, OAuth access tokens, bearer tokens, merchant client secrets, webhook signature secrets.
   - Encrypted prior to storage in database records using AES-256-GCM with canonical AAD context binding.
2. **Plaintext Metadata (Operational Configuration):**
   - Target HTTP endpoint URLs (excluding query secrets), HTTP methods (GET, POST, PUT), header names and non-secret header values (e.g. `Content-Type: application/json`), timeout configurations, retry settings, response envelope JSON paths, pagination strategies, template AST strings.
3. **Sensitive Metadata Protected via RLS:**
   - Store tenant ownership, store capability flags, activation status, configuration revision history, error logs, and audit entries.
   - Isolated at the database engine level via PostgreSQL Row-Level Security.

### 8.2 PostgreSQL Row-Level Security Permissive & Restrictive Policy Composition
In PostgreSQL (Chapter 40.5), restrictive policies do NOT grant access on their own; they narrow access using `AND` composition against permissive policies. If only restrictive policies are defined, PostgreSQL denies all access by default. Therefore, a complete and secure RLS model MUST define both:
1. A base `PERMISSIVE` policy granting tenant access strictly to rows where `tenant_id` matches the active tenant context.
2. A security guardrail policy defined `AS RESTRICTIVE` that forces PostgreSQL to combine policies with `AND`, ensuring that no future permissive policy can widen or compromise tenant isolation.

```sql
-- DDL & Complete Permissive + Restrictive RLS Specification for store_endpoint_configurations
CREATE TABLE store_endpoint_configurations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    store_id UUID NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT false,
    catalog_fetch_endpoint JSONB,
    price_push_endpoint JSONB,
    inventory_push_endpoint JSONB,
    capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_store_endpoint_store FOREIGN KEY (tenant_id, store_id) 
        REFERENCES stores (tenant_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX idx_store_endpoints_active 
ON store_endpoint_configurations (tenant_id, store_id) 
WHERE is_active = true;

-- Mandatory RLS Activation & Forced Enforcement
ALTER TABLE store_endpoint_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_endpoint_configurations FORCE ROW LEVEL SECURITY;

-- 1. Base Permissive Policy (Grants access strictly to rows matching app.current_tenant_id)
CREATE POLICY store_endpoint_tenant_isolation_permissive ON store_endpoint_configurations
    AS PERMISSIVE
    FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- 2. Restrictive Guardrail Policy (Narrows access with AND; prevents any future permissive policy from broadening tenant boundary)
CREATE POLICY store_endpoint_tenant_isolation_restrictive ON store_endpoint_configurations
    AS RESTRICTIVE
    FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Dedicated Complete Permissive + Restrictive RLS Policies for audit_logs
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- Permissive Read Policy: Tenants can read matching tenant context
CREATE POLICY audit_logs_tenant_select_permissive ON audit_logs
    AS PERMISSIVE
    FOR SELECT TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Permissive Insert Policy: Tenants can insert records matching tenant context
CREATE POLICY audit_logs_tenant_insert_permissive ON audit_logs
    AS PERMISSIVE
    FOR INSERT TO syncpricer_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Restrictive Tenant Boundary Guardrail: Enforces tenant isolation with AND across all operations
CREATE POLICY audit_logs_tenant_restrictive ON audit_logs
    AS RESTRICTIVE
    FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Restrictive Update Prohibition: Audit records are append-only; updates prohibited unconditionally
CREATE POLICY audit_logs_prohibit_update ON audit_logs
    AS RESTRICTIVE
    FOR UPDATE TO syncpricer_app
    USING (false)
    WITH CHECK (false);

-- Restrictive Delete Prohibition: Tenants cannot delete audit records; automated purges run under admin role
CREATE POLICY audit_logs_prohibit_delete ON audit_logs
    AS RESTRICTIVE
    FOR DELETE TO syncpricer_app
    USING (false);
```

### 8.3 Database Roles, Transaction Context & Pool Client Disposal
1. **Role Separation:** Runtime role `syncpricer_app` has `NOBYPASSRLS` and does NOT own tables. Admin role `syncpricer_admin` owns tables.
2. **Transaction-Local Parameterized Context:** Context set via `SELECT set_config('app.current_tenant_id', $1, true);`. Missing or empty context evaluates `NULLIF` to `NULL`, causing `tenant_id = NULL` to evaluate to `FALSE` (fail-closed, 0 rows).
3. **Connection Pool Lifecycle & Standard Client Disposal API:**
   - Transactions cannot be reused while open; errors trigger rollback (`ROLLBACK`).
   - Connections reset with `RESET ALL;` on return to pool (avoiding `DISCARD ALL` issues with prepared statement caching).
   - **Connection Pool Disposal Contract:** When a connection encounters an unrecoverable protocol error or corrupted tenant state, the client must be destroyed and removed from the pool. Under the standard `pg-pool` public API, client disposal is executed via `client.release(err)` (or `client.release(true)`). Calling `client.destroy()` is NOT a standard public API of `pg.PoolClient`.
   - **Dependency Verification Limitation:** Inspection of the target repository's `package.json` reveals that neither `pg` nor `pg-pool` is currently installed (in-memory mock libraries `@electric-sql/pglite` and `pg-mem` are present for unit testing). This pool disposal contract is established as the mandatory specification for production database client integration.
4. **Real PostgreSQL Integration Tests Required:** RLS enforcement must be verified against real PostgreSQL instances using the `syncpricer_app` role without `BYPASSRLS`. Mocked RLS tests are rejected as insufficient.
5. **Threat Model Limitation:** RLS is defense-in-depth against application bugs and missing filters. **A compromised role with arbitrary SQL execution can execute `set_config` to alter context; RLS does NOT protect against SQL injection or compromised credentials.**

### 8.4 Decision A Persistence Alternatives & Security Parity
The dedicated table architecture (`store_endpoint_configurations`) specified in Section 8.2 is **conditional on Project Owner approval of Option A.1**.

If the Project Owner selects **Option A.2 (JSONB column on `stores` table)**, the following equivalent minimum security and concurrency requirements MUST be enforced:
1. **Atomic Optimistic Locking:**
   ```sql
   UPDATE stores
   SET endpoint_configuration = $1,
       version = version + 1,
       updated_at = NOW()
   WHERE id = $2
     AND tenant_id = $3
     AND version = $4;
   ```
   If 0 rows are updated, throws `CONFIGURATION_CONCURRENCY_CONFLICT`.
2. **Inherited RLS Enforcement:** The parent `stores` table must enforce `FORCE ROW LEVEL SECURITY` with restrictive tenant isolation policies.
3. **Payload Confidentiality:** Sensitive credentials embedded within the JSONB structure must be encrypted using AES-256-GCM with canonical AAD context binding prior to JSONB serialization.
4. **Audit Logging Parity:** Any update or removal of the JSONB endpoint configuration must trigger an append-only audit record in `audit_logs`.

### 8.5 Decision A x Decision E Persistence and Deletion Interaction Matrix

| Decision Pair | Deletion Behavior for Endpoint Configuration | Deletion Behavior for Audit Records (`audit_logs`) | Tenant Isolation & RLS Integrity | Rollback & Data Preservation Characteristics |
| :--- | :--- | :--- | :--- | :--- |
| **A.1 x E.1** *(Provisional Recommendation)* | Purging a store executes composite FK `ON DELETE CASCADE`, automatically and cleanly deleting all active and historical `store_endpoint_configurations` rows. | PostgreSQL 16 column-specific FK executes `ON DELETE SET NULL (store_id)`. `tenant_id` remains strictly `NOT NULL`. Audit record preserved. | Strongest. Enforced by database RLS policies on both tables independently. | Clean operational purge of credentials/URLs; technical audit records retained under originating tenant in accordance with approved corporate retention policy. |
| **A.1 x E.2** | Deleting a store soft-deletes configurations by setting `deleted_at = NOW()` and `is_active = false` on `store_endpoint_configurations`. | Store reference remains linked on audit records; store marked soft-deleted (`deleted_at IS NOT NULL`). | RLS continues to isolate rows via `tenant_id`. Queries must append `AND deleted_at IS NULL`. | Configuration history retained for dispute resolution; requires periodic purge jobs to comply with data minimization. |
| **A.1 x E.3** | Store deletion is blocked (`ON DELETE RESTRICT`) if any active or historical `store_endpoint_configurations` record exists. | Deletion blocked; audit records remain intact. | RLS enforced independently. | High friction. Requires explicit administrative decommissioning workflow before a store can be removed. |
| **A.2 x E.1** | Deleting a store row permanently deletes the parent `stores` record, which inherently purges the `endpoint_configuration JSONB` column. | Column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` clears `store_id` while preserving `tenant_id NOT NULL`. | Inherited from `stores` table RLS policy. | Atomic deletion with store row; zero orphaned records. Version history must be extracted to audit logs before delete. |
| **A.2 x E.2** | Store record is soft-deleted (`stores.deleted_at = NOW()`). The embedded `endpoint_configuration JSONB` is retained in deactivated state. | Store row retained; audit logs remain linked to soft-deleted store. | Inherited from `stores` table RLS. All application queries must filter `deleted_at IS NULL`. | Simplest soft-delete implementation; however, sensitive endpoint credentials remain at rest inside the `stores` table until hard purge. |
| **A.2 x E.3** | Application logic enforces `RESTRICT`: rejects store deletion if `endpoint_configuration JSONB` is non-null and active. | Deletion blocked; audit records intact. | Inherited from `stores` table RLS. | Requires manual blanking/nullification of JSONB configuration before store deletion can proceed. |

### 8.6 Audit Retention, Key Governance & Privacy Lifecycle
- **Technical Attribution vs Corporate Retention Policy:** Column-specific `ON DELETE SET NULL (store_id)` preserves technical database tenant attribution (`tenant_id NOT NULL`) upon store deletion. It does NOT independently guarantee immutability or statutory compliance; data retention duration is governed strictly by an approved Corporate Data Retention Policy.
- **Actor Attribution & Linkability:** Internal `actor_id UUID` is pseudonymous. Deleting user directory accounts severs personal linkability.
- **Pseudonymization vs Crypto-Shredding:** Keyed HMAC tokens remain pseudonymous personal data under CJEU Case C-582/14 (*Breyer*) and GDPR Article 4(5). Anonymization requires an objective assessment that identification is no longer reasonably possible. **Cryptographic erasure alone does not automatically anonymize every record.**
- **Key Destruction Scope:** Encryption key destruction renders ciphertext inaccessible only if all key copies (KMS, backups, DR snapshots) are addressed. HMAC key destruction stops future signing but does not delete stored tokens.
- **Backup Tombstones & Purge Execution:** Rolling 30-day backups with restoration tombstones prevent revived deleted data. Scheduled cron purge jobs delete records exceeding retention windows.

---

## 9. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01:** Pure JSON AST Evaluator vs Scripting / Template Engines (Decided: Pure AST with Enforceable Budget & UTF-8 Byte Accounting).
- **ADR-3.3-02:** Safe Path Parameter Substitution (Decided: Strict RFC 3986 encoding & traversal rejection).
- **ADR-3.3-03 (Provisional Proposal - Pending Owner Approval):** Dedicated Table `store_endpoint_configurations` with Complete Permissive + Restrictive RLS vs JSONB Column with Atomic Optimistic Locking. Non-RLS dedicated table is **REJECTED AS INSECURE**.
- **ADR-3.3-04:** Capability Matrix Feature Gating & Deterministic Fallback Policy (Decided: 6-scenario fallback).
- **ADR-3.3-05:** Response Extractor Integration with Phase 3.2 SafePathExtractor (Decided: Reuse).
- **ADR-3.3-06:** Zero External Dependencies Policy (Decided: Node.js built-ins).
- **ADR-3.3-07:** Outbound Socket Connection Pinning & Streaming Response Byte Limits (Decided: Strict typing & 10 MB ceiling).
- **ADR-3.3-08:** Socket Connection Pooling Reconciliation for Untrusted Endpoints (Decided: Keep-alive disabled by default; isolated pool key if enabled).
- **ADR-3.3-09:** Nested DTO Schema Hardening for Financial Confidentiality (Decided: Flat primitive dictionaries & recursive key purge).
- **ADR-3.3-10 (Provisional Proposal - Pending Owner Approval):** Explicit Strategy Enum vs Cursor-First vs Mandatory Cursor-Only Pagination.
- **ADR-3.3-11 (Provisional Proposal - Pending Owner Approval):** Store Configuration Lifecycle (`CASCADE` on `store_endpoint_configurations`) with Distinct Compliance Audit Retention (`SET NULL (store_id)` on `audit_logs`).

---

## 10. Owner Decision Register (Section 5)

The following five architectural items remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**. None have been approved or pre-selected:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS with explicit permissive and restrictive policies. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with RLS. Provides atomic versioning, non-blocking configuration updates, and database-enforced tenant isolation via RLS. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | **Recommendation:** 100 products. Provides optimal balance between HTTP overhead and payload safety ($\le 64$ KB per item, $\le 4$ MB per batch). Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' \| 'PAGE_OFFSET' \| 'BOOLEAN_FLAG' \| 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **Recommendation:** Sequential with configurable pacing. Prevents overwhelming small merchant servers and triggering 429 rate limit errors, while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention under corporate policy. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **Recommendation:** Row-level `ON DELETE CASCADE` for configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs. Aligns with GDPR operational clean-up while preserving technical audit records under approved retention policy. | **PENDING OWNER APPROVAL** |

---

## 11. Authoritative Mathematical Test Accounting

```
Existing Baseline Leaf Tests:                            165 (REPORTED BASELINE)
Existing Phase 3.2 Leaf Tests:                           150 (REPORTED BASELINE)
Existing Parent Test Wrappers:                            18 (REPORTED BASELINE)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 Status:
  - Phase 3.3 Tests Implemented:                           0 (ZERO)
  - Phase 3.3 Tests Executed:                              0 (ZERO)
  - Phase 3.3 Tests Passed:                                0 (ZERO)
  - Phase 3.3 Tests Skipped / Failed:                      0 (ZERO)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


---


# PART 3: PHASE 3.3 IMPLEMENTATION PLAN

# SYNCPRICER: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.8)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PLAN-PHASE-3-3-REV6.8`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** IMPLEMENTATION SPECIFICATION & WORKFLOW PLAN — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Implementation Objectives

This document establishes the step-by-step implementation plan for Phase 3.3: Configurable Endpoints and Outbound Payload Templates. It specifies source code modularization, database migrations, security controls, test suite execution, the test migration traceability classification, and the exhaustive 125 test identifier traceability matrix.

### 1.1 Non-Negotiable Implementation Constraints
1. **Zero Implementation Mode:** Planning and specification only. No code, migrations, tests, or dependencies may be created, modified, or executed until explicit owner authorization is granted.
2. **DEVICE PRO Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly off-limits and untouched (`git status --short` confirms 0 modifications).
3. **Reported Baseline Tests:** 333 existing runner tests across 19 describe suites are recorded as passing in the baseline repository state with zero regressions.
4. **Separation of Evidence vs Future Targets:**
   - Historical baseline runner tests: 333 (passing).
   - Planned Phase 3.3 leaf tests: 125 across 11 files (planned target).
   - Tests actually implemented in Phase 3.3: 0 (ZERO).
   - Tests actually executed in Phase 3.3: 0 (ZERO).
   - Tests passed in Phase 3.3: 0 (ZERO).
   - Mandatory future acceptance threshold: AT LEAST 458 passing runner tests ($333 \text{ baseline} + 125 \text{ planned} = 458$).

---

## 2. File-by-File Inventory & Architectural Placement

### 2.1 New Source Files to be Created (Pending Authorization)

| File Path | Component | Purpose & Architectural Role |
| :--- | :--- | :--- |
| `packages/connectors/src/outbound/types.ts` | Domain Types | Strict TypeScript definitions for HTTP methods, URL templates, AST payload templates, response extractors, execution contexts, AAD binding contexts, and capability matrices. |
| `packages/connectors/src/outbound/validators/endpoint-config-validator.ts` | Config Validator | Configuration-time validation of endpoint definitions, universal HTTPS scheme enforcement across all environments, AST schemas, prohibited headers, and financial key leakage prevention. |
| `packages/connectors/src/outbound/ssrf/ssrf-dns-resolver.ts` | DNS & SSRF Resolver | Type-safe DNS lookup with IANA RFC 6890 filtering, RFC 6052 / RFC 8215 / RFC 4291 IPv6 extraction, canonical IPv4 enforcement, and fail-closed mixed DNS answer policy. |
| `packages/connectors/src/outbound/templates/liquid-template-engine.ts` | Template Engine | Declarative JSON AST interpreter for building outbound request bodies. Enforces prototype defense, DTO allowlist, nested schema hardening, enforceable execution budgets, and exact serialized UTF-8 byte limits ($\le 64$ KB per item, $\le 4$ MB per batch). |
| `packages/connectors/src/outbound/parsers/response-envelope-parser.ts` | Response Parser | Extracts success status, external IDs, pagination tokens, and sanitized errors from custom response envelopes using Phase 3.2 `SafePathExtractor`. |
| `packages/connectors/src/outbound/pagination/cursor-pagination-handler.ts` | Pagination Handler | Deterministic cursor and page-offset traversal, cycle detection via SHA-256 hash sets, and 1000-page safety ceiling. |
| `packages/connectors/src/outbound/security/secret-substitution.ts` | Secret Vault Resolver | Safe AES-256-GCM secret vault integration with canonical length-prefixed AAD context binding (`Buffer.byteLength(val, 'utf8')`), unique 96-bit IVs, atomic distributed counter accounting via `key_encryption_counters` ($2^{20}$ limit), 128-bit auth tag verification, multi-version keyring, `allowQueryParameterCredentials: false` default, and multi-boundary redaction. |
| `packages/connectors/src/outbound/transport/outbound-http-client.ts` | Secure Transport Client | Node.js native HTTP/HTTPS client enforcing physical socket IP pinning (`socket.remoteAddress === pinnedIp`), universal HTTPS enforcement, 10 MB streaming response limit, precise timeout boundaries (5s connect, 15s response, 30s idle, 60s total deadline), keep-alive disabled by default, complete redirect matrix (301, 302, 303, 307, 308) with fail-closed body redirect protection (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`), mTLS origin binding (dropped on cross-origin redirect), TLS session reuse isolation, and complete redirect credential stripping across multi-hop chains. |
| `packages/connectors/src/outbound/custom-endpoint-connector.ts` | Connector Adapter | Core adapter connecting catalog fetching, price pushing, and inventory updates to configured custom merchant endpoints with 6-scenario fallback. |
| `packages/connectors/src/outbound/index.ts` | Barrel Export | Clean public export of outbound transport, validation, template, and pagination modules. |
| `packages/database/src/migrations/004_store_endpoint_configurations.sql` | Database DDL | PostgreSQL 16 migration defining `store_endpoint_configurations` (conditional on Option A.1), `key_encryption_counters`, composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique index, and complete RLS model with `FORCE ROW LEVEL SECURITY` and explicit permissive AND restrictive policies for both configuration and audit tables. Specifies pool client disposal contract via `client.release(err)`. |
| `apps/api/src/routes/endpoints.ts` | REST API | Tenant-isolated endpoints for managing, versioning, and dry-run previewing store endpoint configurations with deterministic 404 on cross-tenant access. |

### 2.2 Planned Test Suite Files (Exactly 11 Files, 125 Planned Leaf Tests)

| File Path | Test Type | Leaf Tests | Scope & Traceability |
| :--- | :--- | :---: | :--- |
| `tests/unit/outbound/endpoint-config-validator.test.ts` | Unit | 12 | Validates URL templates, universal HTTPS scheme requirement across environments, AST payload structures, byte limits, and forbidden financial keys (`VAL-01..12`). |
| `tests/unit/outbound/ssrf-dns-resolver.test.ts` | Unit | 15 | Validates RFC 6890 CIDRs, RFC 6052 / RFC 8215 / RFC 4291 translation unmapping, canonical dotted-decimal IPv4, and mixed DNS answer rejection (`SSRF-01..15`). |
| `tests/unit/outbound/liquid-template-engine.test.ts` | Unit | 12 | Validates pure AST evaluation, Liquid-subset filters, nested object traversal, execution budget enforcement, and prototype pollution defenses (`TMPL-01..12`). |
| `tests/unit/outbound/response-envelope-parser.test.ts` | Unit | 10 | Validates envelope unwrapping, status field evaluation, ID extraction, prototype defenses, and sanitized dot-notation path parsing (`RESP-01..10`). |
| `tests/unit/outbound/cursor-pagination-handler.test.ts` | Unit | 10 | Validates cursor extraction, cycle detection, termination conditions, conflicting signal handling, and 1000-page ceiling (`PAG-01..10`). |
| `tests/unit/outbound/secret-substitution.test.ts` | Unit | 8 | Validates `{SECRET:name}` placeholder substitution, AES-256-GCM verification with canonical length-prefixed AAD context binding, distributed counter accounting, query parameter secret gating, header masking, and exception sanitization (`SEC-SUB-01..08`). |
| `tests/integration/outbound-http-client.test.ts` | Integration | 10 | Validates streaming 10 MB buffer limit, precise timeouts, disabled keep-alive, per-hop redirect validation, cross-origin body redirect fail-closed, mTLS certificate dropping, TLS session reuse isolation, complete credential stripping across multi-hop chains, and protocol downgrade rejection (`HTTP-01..10`). |
| `tests/integration/custom-endpoint-connector.test.ts` | Integration | 12 | Validates catalog fetching, price pushing, inventory pushing across custom storefront fixtures and 6-scenario fallback (`CONN-01..12`). |
| `tests/integration/outbound-security-tcp.test.ts` | Security | 16 | Validates actual local TCP/TLS socket IP pinning (`socket.remoteAddress === pinnedIp`), TLS 1.2+ verification, byte-level RFC 8215 fixtures (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`), and redirect re-validation (`SEC-TCP-01..16`). |
| `tests/integration/database-concurrency-rls.test.ts` | Database | 10 | Validates composite foreign key cascading, PostgreSQL 16 `ON DELETE SET NULL (store_id)` on `audit_logs`, transaction-local context, connection pool client disposal via `client.release(err)`, and full RLS permissive and restrictive policies for configs and audit logs (`DB-CONC-01..10`). |
| `tests/integration/endpoint-management-api.test.ts` | API | 10 | Validates CRUD routes, tenant authorization, deterministic 404 response on cross-tenant access, audit logging with pseudonymous UUIDs, and zero-dispatch dry-run preview (`API-01..10`). |

---

## 3. Test Inventory Modernization & Migration Traceability

### 3.1 Precise Categorization of Test Migration Evidence
To prevent overstating historical preservation claims, the migration distinguishes:
- **Requirements Preserved:** 28 discrete business, operational, and security requirements preserved.
- **Assertions Preserved:** 42 distinct assertion checks preserved and validated.
- **Independent Test Cases:** Consolidated parameterized inputs (e.g. 5 path traversal payloads).
- **Runner Test Count:** Discrete `it(...)` or `test(...)` execution blocks reported by `node:test`.

Specifically, `PATH-TPL-06..10 -> VAL-04` maps 5 legacy path-traversal requirement identifiers to 1 modern test containing 5 parameterized assertions. This maintains 100% requirement and assertion fidelity while reporting as 1 runner test.

| Previous Category (Rev 4/5) | Previous IDs | Modern Test File (Rev 6.8) | Modern IDs | Classification | Assertion Fidelity & Modernization Details |
| :--- | :--- | :--- | :--- | :--- | :--- |
| URL Template Resolver | `PATH-TPL-01..05` | `endpoint-config-validator.test.ts` | `VAL-01..03, 05, 06` | **Expanded** | Parameter substitution expanded with query token parsing and RFC 3986 encoding checks. |
| Path Traversal Protection | `PATH-TPL-06..10` | `endpoint-config-validator.test.ts` | `VAL-04` | **Rewritten** | 5 legacy path traversal requirements consolidated into 1 modern test with 5 parameterized assertions (`..`, `%2e%2e`, `//`, null bytes). |
| AST Payload Engine | `TPL-ENG-01..08` | `liquid-template-engine.test.ts` | `TMPL-01..06, 11, 12` | **Relocated** | AST node evaluation, array mapping, context injection, and zero-eval verification preserved verbatim. |
| Prototype Pollution Defense | `TPL-ENG-09..12` | `liquid-template-engine.test.ts` | `TMPL-07` | **Rewritten** | Null-prototype enforcement and `__proto__`/`constructor` injection defenses rewritten in engine unit suite. |
| Payload Byte Accounting | `TPL-ENG-13..18` | `liquid-template-engine.test.ts` & `outbound-http-client.test.ts` | `TMPL-09, 10` & `HTTP-03, 04` | **Expanded** | Separated outbound payload serialization limits (64 KB / 4 MB UTF-8 bytes) from inbound streaming response limit (10 MB). |
| Response Extractor Basics | `RESP-EXT-01..06` | `response-envelope-parser.test.ts` | `RESP-01..08` | **Expanded** | Envelope parsing and ID extraction expanded with Phase 3.2 SafePathExtractor deep-path traversal checks. |
| Envelope Security | `RESP-EXT-07..12` | `response-envelope-parser.test.ts` | `RESP-09, 10` | **Expanded** | Added explicit tests for prototype-polluted envelopes and credential sanitization in error payloads. |
| Endpoint Validator | `VAL-EP-01..04` | `endpoint-config-validator.test.ts` | `VAL-01..03, 05` | **Relocated** | URL scheme, method whitelist, and configuration format validations relocated to dedicated validator module. |
| Financial Confidentiality | `VAL-EP-05..08` | `endpoint-config-validator.test.ts` | `VAL-07..09` | **Expanded** | Flat primitive dictionary constraints and recursive financial cost key stripping (`cost`, `margin`, `wholesale`) fully tested. |
| Store Capabilities | `CAP-01..08` | `custom-endpoint-connector.test.ts` | `CONN-12` | **Rewritten** | Capability matrix gating integrated into end-to-end custom connector execution suite. |
| Pagination Rules | `PAG-01..06` | `cursor-pagination-handler.test.ts` | `PAG-01..10` | **Expanded** | Expanded from 6 to 10 leaf tests covering all 10 operational edge cases (cycle detection, conflicting signals, 1000-page limit). |
| Secret Substitution | `SEC-SUB-01..04` | `secret-substitution.test.ts` | `SEC-SUB-01..08` | **Expanded** | Expanded from 4 to 8 leaf tests covering AES-256-GCM operational contracts, canonical AAD context binding, distributed counters, query parameter restrictions, header masking, and exfiltration prevention. |
| Outbound Transport Basics | `HTTP-01..06` | `outbound-http-client.test.ts` | `HTTP-01, 02, 05..10` | **Expanded** | Expanded to test keep-alive disabled by default, store-isolated pooling, precise timeout categories, per-hop redirect validation, cross-origin body redirect fail-closed, mTLS origin binding, complete credential stripping across chains, and downgrade prevention. |
| Custom Storefront Fixtures | `FIXT-EP-01..06` | `custom-endpoint-connector.test.ts` | `CONN-01..05` | **Relocated** | End-to-end integration across Laravel, GraphQL HTTP mutation, Django, Spring Boot, and Next.js fixtures. |
| Deterministic Fallback Matrix | `WORK-EP-01..04` | `custom-endpoint-connector.test.ts` | `CONN-06..11` | **Expanded** | Expanded to explicitly verify all 6 fallback scenarios individually. |
| Dedicated TCP & Outbound Security | `SEC-TCP-01..10` | `outbound-security-tcp.test.ts` & `ssrf-dns-resolver.test.ts` | `SEC-TCP-01..16` & `SSRF-01..15` | **Expanded** | Expanded from 10 to 31 total security assertions across physical socket pinning, exact byte-level RFC 8215 extraction, and mixed DNS rejection. |
| Database Persistence & RLS | `DB-EP-01..07` | `database-concurrency-rls.test.ts` | `DB-CONC-01..10` | **Expanded** | Expanded to verify PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`, complete RLS permissive and restrictive policies on configs and audit logs, connection pool client disposal via `client.release(err)`, and atomic optimistic locking. |
| Management REST API | `API-EP-01..10` | `endpoint-management-api.test.ts` | `API-01..10` | **Relocated** | CRUD, tenant authorization, deterministic 404 response on cross-tenant access, audit logging with pseudonymous UUIDs, and dry-run preview. |

---

## 4. Complete 125 Test Identifier Traceability Matrix

Every planned test identifier is explicitly accounted for with refined acceptance criteria mappings separating secret vault management (`AC-3.3-20`), transport & network timeouts (`AC-3.3-21`), response sanitization (`AC-3.3-22`), socket pooling (`AC-3.3-16`), and redirect security (`AC-3.3-17`):

| Test ID | Planned Test File | Acceptance Criterion | Expected Assertion or Behavior | Test Category |
| :--- | :--- | :--- | :--- | :--- |
| **VAL-01** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates complete, well-formed endpoint configuration with all required fields | Unit |
| **VAL-02** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects insecure `http://` URL scheme across all non-test environments with `INSECURE_HTTP_SCHEME_PROHIBITED` | Unit |
| **VAL-03** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects malformed URL strings with `INVALID_URL_FORMAT` | Unit |
| **VAL-04** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-03` | Detects and rejects path traversal sequences (`../`, `%2e%2e/`, null bytes) with `PATH_TRAVERSAL_DETECTED` across 5 parameterized cases | Unit |
| **VAL-05** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects unapproved HTTP methods (e.g. `PATCH`, `DELETE` when only `GET`/`POST`/`PUT` allowed) | Unit |
| **VAL-06** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates query parameter template definitions and extracts parameter tokens | Unit |
| **VAL-07** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Enforces 15-field Storefront DTO allowlist against AST template references | Unit |
| **VAL-08** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Detects and rejects prohibited financial cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) | Unit |
| **VAL-09** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Rejects nested objects and arrays inside `specifications` and `customFields` | Unit |
| **VAL-10** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-07` | Validates outbound payload size configuration against item ($\le 64$ KB) and batch ($\le 4$ MB) serialized UTF-8 byte ceilings | Unit |
| **VAL-11** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-10` | Validates pagination strategy configuration schema and conditional parameter definitions | Unit |
| **VAL-12** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-08` | Validates custom response envelope path syntax against SafePathExtractor rules | Unit |
| **SSRF-01** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) | Unit |
| **SSRF-02** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks loopback IPv4 addresses (`127.0.0.0/8`) | Unit |
| **SSRF-03** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks link-local unicast IPv4 addresses (`169.254.0.0/16`, AWS/GCP IMDS) | Unit |
| **SSRF-04** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks carrier-grade NAT IPv4 addresses (`100.64.0.0/10`) | Unit |
| **SSRF-05** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks loopback (`::1/128`) and link-local (`fe80::/10`) IPv6 addresses | Unit |
| **SSRF-06** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks unique local unicast (ULA) IPv6 addresses (`fc00::/7`) | Unit |
| **SSRF-07** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Unmaps RFC 4291 IPv4-mapped IPv6 (`::ffff:0:0/96`) and blocks private embedded IPv4 | Unit |
| **SSRF-08** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Extracts IPv4 from RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL=96) and blocks embedded private IPv4 | Unit |
| **SSRF-09** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Extracts IPv4 from RFC 8215 Local-Use Prefix (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`, PL=48) and blocks embedded private IPv4 `192.168.1.1` | Unit |
| **SSRF-10** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces RFC 6052 `u`-octet validation: rejects address if `byte[8] !== 0x00` with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Unit |
| **SSRF-11** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces SyncPricer strict security rule: rejects RFC 8215 address if any suffix bit in `bytes[11..15]` is non-zero with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Unit |
| **SSRF-12** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX` for standard but unsupported RFC 6052 prefix lengths (`/32`, `/40`, `/56`, `/64`) and unlisted prefixes | Unit |
| **SSRF-13** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Rejects non-canonical IPv4 formats (leading zero octal `0177.0.0.1`, hex `0x7f000001`, dwords, mixed base) with `INVALID_IP_FORMAT` | Unit |
| **SSRF-14** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces strict deterministic rejection of mixed DNS answers: fails closed with `SSRF_PROHIBITED_IP_DETECTED` if any private IP is present | Unit |
| **SSRF-15** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Permits legitimate public IPv4 and IPv6 addresses with exact IP return | Unit |
| **TMPL-01** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Generates simple JSON object from static AST template nodes | Unit |
| **TMPL-02** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Substitutes top-level Storefront DTO properties (`{{ product.title }}`, `{{ product.sku }}`) | Unit |
| **TMPL-03** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Substitutes nested properties from `specifications` and `customFields` | Unit |
| **TMPL-04** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Evaluates Liquid filters (e.g. `round: 2`, `upcase`, `default`) deterministically | Unit |
| **TMPL-05** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Iterates over array elements (e.g. product images, variants) generating valid JSON arrays | Unit |
| **TMPL-06** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Evaluates conditional blocks (`if / else / endif`) deterministically | Unit |
| **TMPL-07** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-05` | Enforces prototype pollution defenses (`Object.create(null)`), rejecting `__proto__` and `constructor` injections | Unit |
| **TMPL-08** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Enforces bounded AST execution budget (AST visits $\le 1000$, loops $\le 250$, depth $\le 5$, buffer $\le 64$ KB, filters $\le 20$), terminating runaway evaluation with `EXECUTION_BUDGET_EXCEEDED` | Unit |
| **TMPL-09** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-07` | Enforces item payload serialized UTF-8 byte limit ($\le 65,536$ bytes) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach | Unit |
| **TMPL-10** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-07` | Enforces batch payload serialized UTF-8 byte limit ($\le 4,194,304$ bytes) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach | Unit |
| **TMPL-11** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Verifies template execution determinism using injected `TemplateExecutionContext` | Unit |
| **TMPL-12** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Confirms zero use of `eval()`, `new Function()`, or `vm` modules in template engine source code | Unit |
| **RESP-01** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Parses standard 200 OK JSON response without envelope wrapper | Unit |
| **RESP-02** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts boolean success flag from configurable JSON path (`data.success`) | Unit |
| **RESP-03** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts string success status code (`response.status === "OK"`) | Unit |
| **RESP-04** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Extracts external product ID from nested path (`data.product.id`) via SafePathExtractor | Unit |
| **RESP-05** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Extracts external variant and inventory IDs from nested collections | Unit |
| **RESP-06** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts error messages and validation error arrays from 4xx/5xx responses | Unit |
| **RESP-07** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Handles empty, null, or malformed JSON responses with structured error types | Unit |
| **RESP-08** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Safely traverses deep paths using Phase 3.2 `SafePathExtractor` without throwing unhandled exceptions | Unit |
| **RESP-09** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-05` | Rejects prototype-polluted response envelopes with `PROTOTYPE_POLLUTION_DETECTED` | Unit |
| **RESP-10** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-22` | Enforces sanitized response extraction: confirms passwords, tokens, and credentials are never captured in error objects | Unit |
| **PAG-01** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Extracts next page cursor from response envelope path (`meta.pagination.next_cursor`) | Unit |
| **PAG-02** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Terminates cleanly on missing, null, or empty string cursor (`STATUS = 'SUCCESS'`) | Unit |
| **PAG-03** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Throws `INVALID_PAGINATION_TOKEN` when cursor is a non-string or non-primitive type | Unit |
| **PAG-04** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Detects immediate repeated cursor and aborts with `PAGINATION_CYCLE_DETECTED` | Unit |
| **PAG-05** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Detects multi-hop cyclic loops ($A \rightarrow B \rightarrow C \rightarrow A$) via in-memory cursor SHA-256 hash sets | Unit |
| **PAG-06** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Scopes cursor hash sets per `syncJobId` and verifies garbage collection upon job termination | Unit |
| **PAG-07** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Prioritizes termination when conflicting signals occur (`hasMore: false` with cursor present) | Unit |
| **PAG-08** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Throws `INVALID_PAGINATION_TOKEN` when conflicting signals occur (`hasMore: true` with missing cursor) | Unit |
| **PAG-09** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Halts cleanly on empty page results | Unit |
| **PAG-10** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Enforces maximum page ceiling (1000 pages) throwing `PAGE_LIMIT_EXCEEDED` and recording partial imports | Unit |
| **SEC-SUB-01** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:api_key}` in request headers with decrypted store vault value using AES-256-GCM with canonical length-prefixed AAD context binding and atomic operation counter | Unit |
| **SEC-SUB-02** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`) with AAD context verification | Unit |
| **SEC-SUB-03** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:query_token}` in URL query parameter templates only when `allowQueryParameterCredentials: true` (strictly false by default) | Unit |
| **SEC-SUB-04** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault | Unit |
| **SEC-SUB-05** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Masks secret values in outbound request logs and APM telemetry (`sk_live_...` $\rightarrow$ `***`) | Unit |
| **SEC-SUB-06** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Verifies zero secret disclosure in uncaught error messages, stack traces, or reverse proxy headers | Unit |
| **SEC-SUB-07** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration | Unit |
| **SEC-SUB-08** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Verifies AES-256-GCM authentication tag failure throws `CIPHERTEXT_AUTHENTICATION_FAILED` on corrupted data or swapped AAD context | Unit |
| **HTTP-01** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Executes HTTPS GET request with custom headers and path parameters | Integration |
| **HTTP-02** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Executes HTTPS POST request with JSON payload body | Integration |
| **HTTP-03** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`) | Integration |
| **HTTP-04** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED` | Integration |
| **HTTP-05** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Enforces connection timeout (5s), response timeout (15s), idle timeout (30s), and total request deadline (60s) | Integration |
| **HTTP-06** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`) | Integration |
| **HTTP-07** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies connection pool isolation by store ID and destination IP when pooling is enabled: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}` | Integration |
| **HTTP-08** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Strips sensitive authorization, proxy-auth, cookie, and custom headers; drops TLS client certificates (mTLS); enforces TLS session reuse isolation; fails closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED` on requests with bodies (301, 302, 307, 308) | Integration |
| **HTTP-09** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Rejects HTTPS-to-HTTP protocol downgrade redirects with `INSECURE_REDIRECT_DOWNGRADE` and verifies per-hop SSRF validation | Integration |
| **HTTP-10** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Enforces maximum 3 HTTP redirect hops, verifies no credential restoration across chains ($A \rightarrow B \rightarrow A$), and detects loops | Integration |
| **CONN-01** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end catalog fetch against Laravel REST storefront fixture | Integration |
| **CONN-02** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end price push against Express GraphQL HTTP mutation fixture | Integration |
| **CONN-03** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end inventory push against Django Ninja REST storefront fixture | Integration |
| **CONN-04** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes batch product price push against Spring Boot bulk endpoint fixture | Integration |
| **CONN-05** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes cursor-paginated catalog fetch against Next.js App Router API fixture | Integration |
| **CONN-06** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 1: executes hardcoded legacy paths when no custom endpoint is defined | Integration |
| **CONN-07** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 2: dispatches via custom endpoints when active configuration is present | Integration |
| **CONN-08** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 3: cleanly falls back to legacy paths when custom config is deactivated (`is_active = false`) | Integration |
| **CONN-09** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 4: fails closed with `CONFIGURATION_INVALID` on malformed endpoint config | Integration |
| **CONN-10** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 5: fails closed with `NETWORK_TIMEOUT` on unreachable endpoints | Integration |
| **CONN-11** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 6: fails closed with `UPSTREAM_API_ERROR` on upstream 4xx/5xx responses | Integration |
| **CONN-12** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-12` | Respects `StoreCapabilities`, cleanly skipping unsupported push operations without errors | Integration |
| **SEC-TCP-01** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-16` | Validates physical TCP socket connection: asserts `assert.strictEqual(socket.remoteAddress, pinnedIp)` | Security |
| **SEC-TCP-02** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 loopback (`127.0.0.1`) at socket creation | Security |
| **SEC-TCP-03** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 link-local IMDS (`169.254.169.254`) | Security |
| **SEC-TCP-04** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class A (`10.0.0.1`) | Security |
| **SEC-TCP-05** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class B (`172.16.0.1`) | Security |
| **SEC-TCP-06** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class C (`192.168.1.1`) | Security |
| **SEC-TCP-07** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 loopback (`::1`) | Security |
| **SEC-TCP-08** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 ULA (`fc00::1`) | Security |
| **SEC-TCP-09** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 link-local (`fe80::1`) | Security |
| **SEC-TCP-10** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4-mapped IPv6 (`::ffff:127.0.0.1`) | Security |
| **SEC-TCP-11** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`) | Security |
| **SEC-TCP-12** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to byte-level RFC 8215 Local-Use Prefix (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`) embedding private IPv4 `192.168.1.1` | Security |
| **SEC-TCP-13** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects RFC 8215 address with non-zero `u`-octet with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Security |
| **SEC-TCP-14** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects RFC 8215 address with non-zero suffix bits with `MALFORMED_IPV6_TRANSLATION_ADDRESS` (SyncPricer strict security rule) | Security |
| **SEC-TCP-15** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-17` | Enforces strict TLS certificate validation (`rejectUnauthorized: true`), rejecting self-signed or expired certs | Security |
| **SEC-TCP-16** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects DNS rebinding attack: validates that IP resolved pre-flight matches physical socket connection IP | Security |
| **DB-CONC-01** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Persists `store_endpoint_configurations` row under active tenant with composite foreign key | Database |
| **DB-CONC-02** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces partial unique active index: prevents multiple active configurations for same `(tenant_id, store_id)` | Database |
| **DB-CONC-03** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces atomic version activation: deactivates previous version and activates new version in single transaction | Database |
| **DB-CONC-04** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security `USING` clause defined via permissive and restrictive policies: tenant A cannot read configs of tenant B | Database |
| **DB-CONC-05** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security `WITH CHECK` clause defined via permissive and restrictive policies: tenant A cannot insert or update configs of tenant B | Database |
| **DB-CONC-06** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations` | Database |
| **DB-CONC-07** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant | Database |
| **DB-CONC-08** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL | Database |
| **DB-CONC-09** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion, preserving tenant audit scope under retention policy | Database |
| **DB-CONC-10** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-16` | Simulates concurrent activation updates, verifying transaction-local context, pool client disposal via `client.release(err)`, and connection pool reset without state leakage | Database |
| **API-01** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | GET `/api/v1/stores/:storeId/endpoints` returns active endpoint configuration for authenticated tenant | API |
| **API-02** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints` creates new draft endpoint configuration | API |
| **API-03** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints/activate` activates specified version | API |
| **API-04** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | GET `/api/v1/stores/:storeId/endpoints/versions` lists all configuration versions for store | API |
| **API-05** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Rejects unauthenticated requests with 401 Unauthorized | API |
| **API-06** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Rejects cross-tenant access attempts deterministically with 404 Not Found to prevent resource enumeration | API |
| **API-07** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Validates input payload and returns structured validation error messages on invalid config | API |
| **API-08** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints/dry-run` performs in-memory preview with verified guarantee of 0 remote calls dispatched | API |
| **API-09** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Emits compliance audit log on configuration create/activate with pseudonymous internal `actor_id UUID` | API |
| **API-10** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Confirms audit log payload redacts merchant credentials, secret tokens, customer PII, and raw supplier costs | API |

---

## 5. Ten-Step Sequential Implementation Roadmap

Implementation must proceed strictly in this 10-step sequence once authorized:

1. **Step 1: Domain Types & Shared Interfaces (`packages/connectors/src/outbound/types.ts`)**
   - TypeScript definitions for HTTP methods, URL templates, AST payload templates, response extractors, execution contexts, canonical AAD parameters, and capability matrices.
2. **Step 2: Configuration Validator & Traversal Defenses (`packages/connectors/src/outbound/validators/endpoint-config-validator.ts`)**
   - Universal HTTPS scheme enforcement across all environments, URL scheme validation, AST schema validation, prohibited headers, and financial key leakage prevention.
3. **Step 3: SSRF Resolver & Physical Socket Pinning (`packages/connectors/src/outbound/ssrf/ssrf-dns-resolver.ts`)**
   - Strict Node.js DNS typing, RFC 6890 CIDR filtering, RFC 6052 / RFC 8215 / RFC 4291 unmapping, canonical IPv4 parsing, and fail-closed mixed DNS answer policy.
4. **Step 4: Declarative AST Outbound Template Engine (`packages/connectors/src/outbound/templates/liquid-template-engine.ts`)**
   - Pure JSON AST interpreter with prototype defense, DTO allowlist, nested schema hardening, enforceable execution budgets, and exact serialized UTF-8 byte limits.
5. **Step 5: SafePathExtractor Response Envelope Parser (`packages/connectors/src/outbound/parsers/response-envelope-parser.ts`)**
   - Extracts success status, external IDs, pagination tokens, and sanitized errors from custom response envelopes using Phase 3.2 `SafePathExtractor`.
6. **Step 6: Deterministic Cursor Pagination Handler (`packages/connectors/src/outbound/pagination/cursor-pagination-handler.ts`)**
   - Cursor traversal, cycle detection via SHA-256 hash sets, and 1000-page safety ceiling.
7. **Step 7: AES-256-GCM Secret Vault Resolver (`packages/connectors/src/outbound/security/secret-substitution.ts`)**
   - AES-256-GCM secret vault integration with canonical length-prefixed AAD context binding (`Buffer.byteLength(val, 'utf8')`), unique 96-bit IVs, atomic distributed counter accounting via `key_encryption_counters` ($2^{20}$ limit), 128-bit auth tag verification, multi-version keyring, `allowQueryParameterCredentials: false` default, and multi-boundary redaction.
8. **Step 8: Native Outbound HTTP/HTTPS Transport Client (`packages/connectors/src/outbound/transport/outbound-http-client.ts`)**
   - Node.js native HTTP/HTTPS client enforcing physical socket IP pinning (`socket.remoteAddress === pinnedIp`), universal HTTPS enforcement, 10 MB streaming response limit, precise timeout boundaries (5s connect, 15s response, 30s idle, 60s total deadline), keep-alive disabled by default, complete redirect matrix with fail-closed body redirect protection (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`), mTLS origin binding (dropped on cross-origin redirect), TLS session reuse isolation, and complete redirect credential stripping across multi-hop chains.
9. **Step 9: Database DDL & Complete PostgreSQL RLS Migration (`packages/database/src/migrations/004_store_endpoint_configurations.sql`)**
   - PostgreSQL 16 migration defining `store_endpoint_configurations` (conditional on Option A.1), `key_encryption_counters`, composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique index, and complete RLS model with `FORCE ROW LEVEL SECURITY` and explicit permissive AND restrictive policies for both configuration and audit tables. Specifies connection pool disposal contract via `client.release(err)`.
10. **Step 10: Management REST API & Custom Connector Integration (`apps/api/src/routes/endpoints.ts`, `packages/connectors/src/outbound/custom-endpoint-connector.ts`)**
    - Tenant-isolated endpoints for managing, versioning, and dry-run previewing store endpoint configurations with deterministic 404 on cross-tenant access.

---

## 6. Mathematical Test Accounting & Minimum Acceptance Threshold

```
Existing Baseline Leaf Tests:                            165 (REPORTED BASELINE)
Existing Phase 3.2 Leaf Tests:                           150 (REPORTED BASELINE)
Existing Parent Test Wrappers:                            18 (REPORTED BASELINE)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 Status:
  - Phase 3.3 Tests Implemented:                           0 (ZERO)
  - Phase 3.3 Tests Executed:                              0 (ZERO)
  - Phase 3.3 Tests Passed:                                0 (ZERO)
  - Phase 3.3 Tests Skipped / Failed:                      0 (ZERO)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


---


# PART 4: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA

# SYNCPRICER: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.8)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-TEST-PHASE-3-3-REV6.8`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** TESTING SPECIFICATION & ACCEPTANCE CRITERIA — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Verification Framework

This document defines the formal acceptance criteria, test catalog, migration traceability classifications, exhaustive 125-identifier test matrix, and mathematical accounting standards for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

### 1.1 Mandatory Verification Standards
1. **Reported Baseline Preservation:** All 333 existing runner tests (165 baseline leaf tests, 150 Phase 3.2 leaf tests, and 18 parent wrappers across 19 describe suites) are recorded as verified passing in the repository baseline with 0 regressions.
2. **Implementation Authorization Constraint:** Zero code implementation. Planning and test specification only. Zero tests implemented or executed in Phase 3.3.
3. **Reference Repository Cleanliness:** `DEVICE-PRO` must remain 100% untouched (`git status --short` confirms zero modifications).
4. **Partitioned Persistence Testing:** Verification of database safeguards is partitioned by chosen persistence architecture: Dedicated Table with Permissive + Restrictive RLS vs JSONB column with atomic optimistic locking. Non-RLS dedicated table is rejected as insecure.
5. **Real TCP and Socket Security:** Real socket binding tests verify that physical socket remote address equals the pinned IP (`socket.remoteAddress === pinnedIp`).
6. **Separation of Evidence vs Future Targets:**
   - Historical baseline runner tests: 333 (passing).
   - Planned Phase 3.3 leaf tests: 125 across 11 files (planned target).
   - Tests actually implemented in Phase 3.3: 0 (ZERO).
   - Tests actually executed in Phase 3.3: 0 (ZERO).
   - Tests passed in Phase 3.3: 0 (ZERO).
   - Mandatory future acceptance threshold: AT LEAST 458 passing runner tests across 39 files and 30 describe suites ($333 \text{ baseline} + 125 \text{ planned} = 458$). The 458 figure is a future target, not a current test result.

---

## 2. Formal Acceptance Criteria (AC-3.3-01 to AC-3.3-22)

| Criterion ID | Title | Mandatory Verification Standard |
| :--- | :--- | :--- |
| **AC-3.3-01** | Baseline Preservation | All 333 existing runner tests across 19 suites must continue to pass with 0 failures, 0 skipped, and 0 errors. |
| **AC-3.3-02** | Endpoint Configuration Validation & Universal HTTPS Enforcement | Parameter tokens (`{externalProductId}`, `{sku}`) in URL templates must be accurately substituted using RFC 3986 encoding (`encodeURIComponent`). Universal HTTPS enforcement: Insecure HTTP URL schemes (`http:`) must be strictly rejected across ALL runtime environments (Production, Staging, Preview, Development, and Unknown) with error code `INSECURE_HTTP_SCHEME_PROHIBITED`. Test harness exception requires `NODE_ENV === 'test'`, `allowInsecureTestLoopback: true`, and loopback destination IP (`127.0.0.1` / `::1`). Malformed URLs and unapproved HTTP methods must be rejected. |
| **AC-3.3-03** | Path Traversal Neutralization & RFC 3986 Encoding | Any URL parameter containing directory traversal sequences (`../`, `..\\`, `%2e%2e%2f`, `%2e%2e/`), null bytes (`%00`), or control characters must be rejected immediately with `PATH_TRAVERSAL_DETECTED`. |
| **AC-3.3-04** | Declarative AST Payload Generation & Bounded Execution Budget | Outbound payload templates must generate correct JSON structures from AST nodes with zero use of `eval()` or script engines. Evaluates within an enforceable bounded AST execution budget: $\le 1,000$ node visits, $\le 250$ loop iterations, $\le 5$ nesting levels, $\le 65,536$ serialized UTF-8 bytes buffer, and $\le 20$ filter operations. Filter safety restricts execution to pure whitelisted filters with bounded computation and no arbitrary user code; untrusted regex is prohibited (bounded RE2 only). Runaway evaluation is proactively terminated with `EXECUTION_BUDGET_EXCEEDED`. |
| **AC-3.3-05** | Prototype Pollution Defense & Object Sandboxing | Object generation in the template engine and response parser must utilize null-prototype objects (`Object.create(null)`). Injection attempts via `__proto__`, `constructor`, or `prototype` must be rejected with `PROTOTYPE_POLLUTION_DETECTED`. |
| **AC-3.3-06** | Commercial Confidentiality & Nested DTO Schema Hardening | Outbound payload templates receive ONLY approved Storefront DTO fields via an explicit 15-field allowlist. `specifications` and `customFields` are strictly constrained to flat dictionaries of primitive values (`Record<string, string \| number \| boolean>`). Prohibited financial keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively purged at DTO build time. Templates referencing financial keys fail with `FINANCIAL_SECURITY_VIOLATION`. |
| **AC-3.3-07** | Outbound Payload Byte Ceilings & Upstream Streaming Limits | Outbound request bodies must enforce strict RFC 8259 serialized size limits measured in UTF-8 bytes: $\le 65,536$ UTF-8 bytes per item (`MAX_ITEM_PAYLOAD_BYTES`), $\le 4,194,304$ UTF-8 bytes per batch (`MAX_BATCH_PAYLOAD_BYTES`), throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach. Upstream response streaming in `SecureHttpClient` must enforce a maximum ceiling of $10,485,760$ UTF-8 bytes / 10 MB (`MAX_RESPONSE_BODY_BYTES`), destroying overflowing streams with `MAX_RESPONSE_BYTES_EXCEEDED`. |
| **AC-3.3-08** | Response Envelope Extraction & Configurable Success Criteria | The response extractor must support configurable HTTP status code ranges (e.g. `200..299`) and JSON path boolean/string conditions (e.g. `body.success === true` or `body.status === "ok"`). Empty, null, or malformed responses fail with structured error types. |
| **AC-3.3-09** | SafePathExtractor Nested Identifier Traversal | External product IDs, variant IDs, and inventory IDs must be accurately extracted from nested response envelopes via Phase 3.2 `SafePathExtractor` without throwing unhandled exceptions. |
| **AC-3.3-10** | Deterministic Pagination Operational Rules & Cycle Prevention | Pagination engine adapts to the owner's chosen strategy (Explicit Strategy Enum recommended) and enforces all 10 operational rules: missing/null/empty cursors terminate cleanly; invalid cursor types throw `INVALID_PAGINATION_TOKEN`; conflicting signals prioritize termination (`hasMore=false`) or throw `INVALID_PAGINATION_TOKEN` (`hasMore=true` with missing cursor); repeated cursors and multi-hop cycles abort with `PAGINATION_CYCLE_DETECTED`; max pages cap at 1000 with `PAGE_LIMIT_EXCEEDED`; cursor hash sets are scoped per sync job and garbage collected; partial imports preserve committed pages with job status `FAILED` and reason `INCOMPLETE_IMPORT_RECORDED`. Legacy offset fields remain conditional on strategy selection. |
| **AC-3.3-11** | Six-Scenario Deterministic Fallback Matrix | Stores without custom endpoints execute legacy hardcoded paths (Scenario 1). Stores with active configs dispatch custom endpoints (Scenario 2). Stores with deactivated custom configs execute legacy paths cleanly (Scenario 3). Malformed configurations (Scenario 4), network timeouts (Scenario 5), and upstream rejections (Scenario 6) MUST fail explicitly. |
| **AC-3.3-12** | Store Capabilities Matrix Feature Gating | Connectors and workers must check `StoreCapabilities` before dispatching operations. Unsupported operations (`supportsProductDelete: false`) must return clean skipped results (`STATUS = 'SKIPPED'`) without logging sync failures. |
| **AC-3.3-13** | PostgreSQL Row-Level Security (RLS) Permissive & Restrictive Composition | Persistence enforces composite foreign keys `(tenant_id, store_id) REFERENCES stores(tenant_id, id) ON DELETE CASCADE`, partial unique active version index, PostgreSQL 16 RLS with `FORCE ROW LEVEL SECURITY`, explicit permissive policies granting base tenant access AND restrictive guardrail policies defined `AS RESTRICTIVE` for `store_endpoint_configurations` AND `audit_logs` (ensuring PostgreSQL combines isolation policies with `AND`, preventing permissive policy widening), runtime role `syncpricer_app` with `NOBYPASSRLS`, transaction-local tenant context via `SELECT set_config('app.current_tenant_id', $1, true);`, connection pool `RESET ALL;` lifecycle hygiene, pool client disposal via standard API `client.release(err)` (or `client.release(true)`) removing connection from pool on unrecoverable errors (noting `pg`/`pg-pool` dependency verification limitation), and column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` preserving technical tenant attribution under approved corporate retention policy. Tested against real PostgreSQL instances (mocked RLS tests rejected). |
| **AC-3.3-14** | Multi-Platform Custom Storefront Compatibility | The engine must successfully map and transmit valid payloads for custom ecommerce platform fixtures (Laravel REST, Express GraphQL HTTP fixture, Django Ninja REST, Spring Boot Bulk, Next.js App Router). |
| **AC-3.3-15** | SSRF Protection, Strict DNS Typing, Translation Prefix Unmapping & Mixed Answer Rejection | `createPinnedLookup` satisfies `net.LookupFunction` using `dns.LookupOptions` and `PinnedLookupCallback` with zero `any` and zero type assertions. Evaluates complete RFC 6890 table, RFC 6052 `/96` and RFC 8215 `/48` unmapping, and rejects non-canonical alternate formats (leading zero octal, hex, dwords) with `INVALID_IP_FORMAT`. Standard but unsupported RFC 6052 prefix lengths (`/32`, `/40`, `/56`, `/64`) fail closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`. Enforces byte-level verified RFC 8215 fixture (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`). Enforces single deterministic strict rejection policy: any private IP in DNS answers triggers immediate `SSRF_PROHIBITED_IP_DETECTED`. Physical socket connection pinned to validated destination IP, asserted via `socket.remoteAddress`. |
| **AC-3.3-16** | Physical Socket IP Pinning & Outbound Connection Pool Isolation | For untrusted custom endpoints, `SecureHttpClient` disables keep-alive socket reuse (`agent: false`, `Connection: close`) by default. Sockets are destroyed upon completion and are never shared across stores or tenants. If pooling enabled, keyed by store ID and pinned destination IP: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}`. Physical TCP connection asserted via `socket.remoteAddress === pinnedIp`. Connection pool resets with `RESET ALL;` preventing state leakage. Pool client disposal executes via standard `client.release(err)`. |
| **AC-3.3-17** | TLS Certificate Verification, Multi-Hop Redirect Matrix & Complete Credential Stripping | In HTTPS mode, `rejectUnauthorized: true` and TLS SNI `servername` are strictly enforced. Redirects (max 3 hops) re-validate DNS and SSRF on every hop, reject prohibited IPs, strip all sensitive authentication material (`Authorization`, `Proxy-Authorization`, `Cookie`, custom sensitive headers, query parameter credentials) across origin boundaries. TLS client certificates (mTLS) origin binding: strictly dropped on cross-origin redirects (`clientCertificates: null`). TLS session reuse isolation: sessions negotiated with Origin A must never be resumed with Origin B. Fail-closed cross-origin body redirect policy: requests carrying bodies attempting cross-origin redirects under 301, 302, 307, 308 fail closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`; 303 converts method to GET and discards body. Enforces no credential restoration across chains ($A \rightarrow B \rightarrow A$ does NOT re-attach stripped credentials), ensures credentials never appear in diagnostics, detects cycles, and prevents protocol downgrades (HTTPS $\rightarrow$ HTTP throws `INSECURE_REDIRECT_DOWNGRADE`). Tested against local controlled HTTP test servers. |
| **AC-3.3-18** | Management API Tenant Boundary, Deterministic 404 & Dry-Run Guarantee | Management API routes enforce tenant-scoping via RLS. Cross-tenant access attempts are rejected deterministically with `404 Not Found` to eliminate resource enumeration vectors. Dry-run endpoint preview generates resolved URLs and payload bodies in-memory with a verified guarantee of exactly 0 remote HTTP calls dispatched, asserted via network boundary spy. |
| **AC-3.3-19** | Mandatory Minimum Acceptance Threshold | Acceptance requires preserving all 333 baseline runner tests and implementing all 125 specified new leaf tests, reaching **at least 458 passing runner tests** across 39 files and 30 describe suites (0 failures, 0 skipped, 0 cancelled, $\ge 80\%$ line coverage, $\ge 85\%$ branch coverage on security modules). |
| **AC-3.3-20** | AES-256-GCM Secret Vault Lifecycle, Nonce Collision Control, Canonical AAD Context Binding & Key Rotation | Secrets encrypted with AES-256-GCM using unique 96-bit random IVs per operation and 128-bit authentication tag verification (`CIPHERTEXT_AUTHENTICATION_FAILED` on tampering). Context bound via canonical length-prefixed AAD (`Buffer.byteLength(val, 'utf8')`) derived strictly from trusted record state. Nonce collision risk controlled under NIST SP 800-38D with atomic distributed accounting via PostgreSQL `key_encryption_counters` table, failing closed at $2^{20}$ operations with `ENCRYPTION_KEY_VOLUME_EXCEEDED`. Node restart recovery ensured via DB counter persistence. Distinct counting for $2^{20}$ operations, 100k distinct secrets, and migration re-encryptions. Mandatory calendar rotation (90 days standard, 365 days max) and event-driven emergency rotation. Ciphertext stored in versioned envelopes (`v1:${keyVersion}:${iv}:${tag}:${cipher}`). Concurrent encryption supported via thread-safe kernel CSPRNG. Failed encryption triggers immediate transaction rollback. Multi-version keyring maintained for historical decryption with background re-encryption migration. Secrets masked in outbound logs and telemetry (`***`), scrubbed from exception stack traces, and never allowed in payload bodies. Query parameter secret substitution is strictly prohibited by default (`allowQueryParameterCredentials: false`), gated behind explicit `allowQueryParameterCredentials: true` with mandatory URL sanitization filters across all telemetry. |
| **AC-3.3-21** | Outbound Transport Timeouts & Total Request Deadlines | HTTP requests enforce explicit timeout boundaries: 5s connection timeout (TCP/TLS handshake), 15s response timeout (Time to First Byte / Headers), 30s idle timeout (chunk gap), and 60s total cumulative request deadline covering all hops and streaming. Sockets are terminated and abort with deterministic error codes (`CONNECT_TIMEOUT`, `RESPONSE_TIMEOUT`, `IDLE_TIMEOUT`, `TOTAL_DEADLINE_EXCEEDED`). |
| **AC-3.3-22** | Upstream Response Sanitization & Multi-Boundary Credential Redaction | Upstream response parsing and error extraction must scrub all bearer tokens, basic auth credentials, cookies, and secret keys from response envelopes and error objects before persisting sync logs or returning API responses. Mandatory redaction across application logs, HTTP diagnostics, error responses, tracing, metrics, redirects, database, and debugging output. Scope of database encryption explicitly established: encrypted secrets at rest vs plaintext operational metadata vs sensitive metadata protected via RLS. |

---

## 3. Comprehensive Phase 3.3 Test Catalog (125 New Leaf Tests across 11 Files)

### 3.1 Endpoint Configuration Validator (`tests/unit/outbound/endpoint-config-validator.test.ts` — 12 Leaf Tests)
- `VAL-01`: Validates complete, well-formed endpoint configuration with all required fields.
- `VAL-02`: Rejects insecure `http://` URL scheme across all non-test environments with `INSECURE_HTTP_SCHEME_PROHIBITED`.
- `VAL-03`: Rejects malformed URL strings with `INVALID_URL_FORMAT`.
- `VAL-04`: Detects and rejects path traversal sequences (`../`, `%2e%2e/`, null bytes) with `PATH_TRAVERSAL_DETECTED` across 5 parameterized test cases.
- `VAL-05`: Rejects unapproved HTTP methods (e.g. `PATCH`, `DELETE` when only `GET`/`POST`/`PUT` allowed).
- `VAL-06`: Validates query parameter template definitions and extracts parameter tokens.
- `VAL-07`: Enforces 15-field Storefront DTO allowlist against AST template references.
- `VAL-08`: Detects and rejects prohibited financial cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`).
- `VAL-09`: Rejects nested objects and arrays inside `specifications` and `customFields`.
- `VAL-10`: Validates outbound payload size configuration against item ($\le 64$ KB) and batch ($\le 4$ MB) serialized UTF-8 byte ceilings.
- `VAL-11`: Validates pagination strategy configuration schema and conditional parameter definitions.
- `VAL-12`: Validates custom response envelope path syntax against SafePathExtractor rules.

### 3.2 SSRF & DNS Resolver (`tests/unit/outbound/ssrf-dns-resolver.test.ts` — 15 Leaf Tests)
- `SSRF-01`: Blocks RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
- `SSRF-02`: Blocks loopback IPv4 addresses (`127.0.0.0/8`).
- `SSRF-03`: Blocks link-local unicast IPv4 addresses (`169.254.0.0/16`, AWS/GCP IMDS).
- `SSRF-04`: Blocks carrier-grade NAT IPv4 addresses (`100.64.0.0/10`).
- `SSRF-05`: Blocks loopback (`::1/128`) and link-local (`fe80::/10`) IPv6 addresses.
- `SSRF-06`: Blocks unique local unicast (ULA) IPv6 addresses (`fc00::/7`).
- `SSRF-07`: Unmaps RFC 4291 IPv4-mapped IPv6 (`::ffff:0:0/96`) and blocks private embedded IPv4.
- `SSRF-08`: Extracts IPv4 from RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL=96) and blocks embedded private IPv4.
- `SSRF-09`: Extracts IPv4 from RFC 8215 Local-Use Prefix (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`, PL=48) and blocks embedded private IPv4 `192.168.1.1`.
- `SSRF-10`: Enforces RFC 6052 `u`-octet validation: rejects address if `byte[8] !== 0x00` with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SSRF-11`: Enforces SyncPricer strict security rule: rejects RFC 8215 address if any suffix bit in `bytes[11..15]` is non-zero with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SSRF-12`: Fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX` for standard but unsupported RFC 6052 prefix lengths (`/32`, `/40`, `/56`, `/64`) and unlisted prefixes.
- `SSRF-13`: Rejects non-canonical IPv4 formats (leading zero octal `0177.0.0.1`, hex `0x7f000001`, dwords, mixed base) with `INVALID_IP_FORMAT`.
- `SSRF-14`: Enforces strict deterministic rejection of mixed DNS answers: fails closed with `SSRF_PROHIBITED_IP_DETECTED` if any private IP is present.
- `SSRF-15`: Permits legitimate public IPv4 and IPv6 addresses with exact IP return.

### 3.3 Liquid Template Engine (`tests/unit/outbound/liquid-template-engine.test.ts` — 12 Leaf Tests)
- `TMPL-01`: Generates simple JSON object from static AST template nodes.
- `TMPL-02`: Substitutes top-level Storefront DTO properties (`{{ product.title }}`, `{{ product.sku }}`).
- `TMPL-03`: Substitutes nested properties from `specifications` and `customFields`.
- `TMPL-04`: Evaluates Liquid filters (e.g. `round: 2`, `upcase`, `default`) deterministically.
- `TMPL-05`: Iterates over array elements (e.g. product images, variants) generating valid JSON arrays.
- `TMPL-06`: Evaluates conditional blocks (`if / else / endif`) deterministically.
- `TMPL-07`: Enforces prototype pollution defenses (`Object.create(null)`), rejecting `__proto__` and `constructor` injections.
- `TMPL-08`: Enforces bounded AST execution budget (AST visits $\le 1000$, loops $\le 250$, depth $\le 5$, buffer $\le 64$ KB, filters $\le 20$), terminating runaway evaluation with `EXECUTION_BUDGET_EXCEEDED`.
- `TMPL-09`: Enforces item payload serialized UTF-8 byte limit ($\le 65,536$ bytes) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach.
- `TMPL-10`: Enforces batch payload serialized UTF-8 byte limit ($\le 4,194,304$ bytes) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach.
- `TMPL-11`: Verifies template execution determinism using injected `TemplateExecutionContext`.
- `TMPL-12`: Confirms zero use of `eval()`, `new Function()`, or `vm` modules in template engine source code.

### 3.4 Response Envelope Parser (`tests/unit/outbound/response-envelope-parser.test.ts` — 10 Leaf Tests)
- `RESP-01`: Parses standard 200 OK JSON response without envelope wrapper.
- `RESP-02`: Extracts boolean success flag from configurable JSON path (`data.success`).
- `RESP-03`: Extracts string success status code (`response.status === "OK"`).
- `RESP-04`: Extracts external product ID from nested path (`data.product.id`) via SafePathExtractor.
- `RESP-05`: Extracts external variant and inventory IDs from nested collections.
- `RESP-06`: Extracts error messages and validation error arrays from 4xx/5xx responses.
- `RESP-07`: Handles empty, null, or malformed JSON responses with structured error types.
- `RESP-08`: Safely traverses deep paths using Phase 3.2 `SafePathExtractor` without throwing unhandled exceptions.
- `RESP-09`: Rejects prototype-polluted response envelopes with `PROTOTYPE_POLLUTION_DETECTED`.
- `RESP-10`: Enforces sanitized response extraction: confirms passwords, tokens, and credentials are never captured in error objects.

### 3.5 Cursor Pagination Handler (`tests/unit/outbound/cursor-pagination-handler.test.ts` — 10 Leaf Tests)
- `PAG-01`: Extracts next page cursor from response envelope path (`meta.pagination.next_cursor`).
- `PAG-02`: Terminates cleanly on missing, null, or empty string cursor (`STATUS = 'SUCCESS'`).
- `PAG-03`: Throws `INVALID_PAGINATION_TOKEN` when cursor is a non-string or non-primitive type.
- `PAG-04`: Detects immediate repeated cursor and aborts with `PAGINATION_CYCLE_DETECTED`.
- `PAG-05`: Detects multi-hop cyclic loops ($A \rightarrow B \rightarrow C \rightarrow A$) via in-memory cursor SHA-256 hash sets.
- `PAG-06`: Scopes cursor hash sets per `syncJobId` and verifies garbage collection upon job termination.
- `PAG-07`: Prioritizes termination when conflicting signals occur (`hasMore: false` with cursor present).
- `PAG-08`: Throws `INVALID_PAGINATION_TOKEN` when conflicting signals occur (`hasMore: true` with missing cursor).
- `PAG-09`: Halts cleanly on empty page results.
- `PAG-10`: Enforces maximum page ceiling (1000 pages) throwing `PAGE_LIMIT_EXCEEDED` and recording partial imports.

### 3.6 Secret Substitution (`tests/unit/outbound/secret-substitution.test.ts` — 8 Leaf Tests)
- `SEC-SUB-01`: Substitutes `{SECRET:api_key}` in request headers with decrypted store vault value using AES-256-GCM with canonical length-prefixed AAD context binding and atomic operation counter.
- `SEC-SUB-02`: Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`) with canonical AAD context verification.
- `SEC-SUB-03`: Substitutes `{SECRET:query_token}` in URL query parameter templates only when `allowQueryParameterCredentials: true` (strictly false by default).
- `SEC-SUB-04`: Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault.
- `SEC-SUB-05`: Masks secret values in outbound request logs and APM telemetry (`sk_live_...` $\rightarrow$ `***`).
- `SEC-SUB-06`: Verifies zero secret disclosure in uncaught error messages, stack traces, or reverse proxy headers.
- `SEC-SUB-07`: Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration.
- `SEC-SUB-08`: Verifies AES-256-GCM authentication tag failure throws `CIPHERTEXT_AUTHENTICATION_FAILED` on corrupted data or swapped AAD context.

### 3.7 Outbound HTTP Client (`tests/integration/outbound-http-client.test.ts` — 10 Leaf Tests)
- `HTTP-01`: Executes HTTPS GET request with custom headers and path parameters.
- `HTTP-02`: Executes HTTPS POST request with JSON payload body.
- `HTTP-03`: Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`).
- `HTTP-04`: Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED`.
- `HTTP-05`: Enforces connection timeout (5s), response timeout (15s), idle timeout (30s), and total request deadline (60s).
- `HTTP-06`: Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`).
- `HTTP-07`: Verifies connection pool isolation by store ID and destination IP when pooling is enabled: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}`.
- `HTTP-08`: Strips sensitive authorization, proxy-auth, cookie, and custom headers; drops TLS client certificates (mTLS); enforces TLS session reuse isolation; fails closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED` on requests with bodies (301, 302, 307, 308).
- `HTTP-09`: Rejects HTTPS-to-HTTP protocol downgrade redirects with `INSECURE_REDIRECT_DOWNGRADE` and verifies per-hop SSRF validation.
- `HTTP-10`: Enforces maximum 3 HTTP redirect hops, verifies no credential restoration across chains ($A \rightarrow B \rightarrow A$), and detects loops.

### 3.8 Custom Endpoint Connector (`tests/integration/custom-endpoint-connector.test.ts` — 12 Leaf Tests)
- `CONN-01`: Executes end-to-end catalog fetch against Laravel REST storefront fixture.
- `CONN-02`: Executes end-to-end price push against Express GraphQL HTTP mutation fixture.
- `CONN-03`: Executes end-to-end inventory push against Django Ninja REST storefront fixture.
- `CONN-04`: Executes batch product price push against Spring Boot bulk endpoint fixture.
- `CONN-05`: Executes cursor-paginated catalog fetch against Next.js App Router API fixture.
- `CONN-06`: Fallback Scenario 1: executes hardcoded legacy paths when no custom endpoint is defined.
- `CONN-07`: Fallback Scenario 2: dispatches via custom endpoints when active configuration is present.
- `CONN-08`: Fallback Scenario 3: cleanly falls back to legacy paths when custom config is deactivated (`is_active = false`).
- `CONN-09`: Fallback Scenario 4: fails closed with `CONFIGURATION_INVALID` on malformed endpoint config.
- `CONN-10`: Fallback Scenario 5: fails closed with `NETWORK_TIMEOUT` on unreachable endpoints.
- `CONN-11`: Fallback Scenario 6: fails closed with `UPSTREAM_API_ERROR` on upstream 4xx/5xx responses.
- `CONN-12`: Respects `StoreCapabilities`, cleanly skipping unsupported push operations without errors.

### 3.9 Dedicated TCP & Outbound Security (`tests/integration/outbound-security-tcp.test.ts` — 16 Leaf Tests)
- `SEC-TCP-01`: Validates physical TCP socket connection: asserts `assert.strictEqual(socket.remoteAddress, pinnedIp)`.
- `SEC-TCP-02`: Blocks connection attempt to IPv4 loopback (`127.0.0.1`) at socket creation.
- `SEC-TCP-03`: Blocks connection attempt to IPv4 link-local IMDS (`169.254.169.254`).
- `SEC-TCP-04`: Blocks connection attempt to IPv4 private class A (`10.0.0.1`).
- `SEC-TCP-05`: Blocks connection attempt to IPv4 private class B (`172.16.0.1`).
- `SEC-TCP-06`: Blocks connection attempt to IPv4 private class C (`192.168.1.1`).
- `SEC-TCP-07`: Blocks connection attempt to IPv6 loopback (`::1`).
- `SEC-TCP-08`: Blocks connection attempt to IPv6 ULA (`fc00::1`).
- `SEC-TCP-09`: Blocks connection attempt to IPv6 link-local (`fe80::1`).
- `SEC-TCP-10`: Blocks connection attempt to IPv4-mapped IPv6 (`::ffff:127.0.0.1`).
- `SEC-TCP-11`: Blocks connection attempt to RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`).
- `SEC-TCP-12`: Blocks connection attempt to byte-level RFC 8215 Local-Use Prefix (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`) embedding private IPv4 `192.168.1.1`.
- `SEC-TCP-13`: Rejects RFC 8215 address with non-zero `u`-octet with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
- `SEC-TCP-14`: Rejects RFC 8215 address with non-zero suffix bits with `MALFORMED_IPV6_TRANSLATION_ADDRESS` (SyncPricer strict security rule).
- `SEC-TCP-15`: Enforces strict TLS certificate validation (`rejectUnauthorized: true`), rejecting self-signed or expired certs.
- `SEC-TCP-16`: Rejects DNS rebinding attack: validates that IP resolved pre-flight matches physical socket connection IP.

### 3.10 Database Concurrency & Isolation (`tests/integration/database-concurrency-rls.test.ts` — 10 Leaf Tests)
- `DB-CONC-01`: Persists `store_endpoint_configurations` row under active tenant with composite foreign key.
- `DB-CONC-02`: Enforces partial unique active index: prevents multiple active configurations for same `(tenant_id, store_id)`.
- `DB-CONC-03`: Enforces atomic version activation: deactivates previous version and activates new version in single transaction.
- `DB-CONC-04`: Enforces PostgreSQL 16 Row-Level Security `USING` clause defined via permissive and restrictive policies: tenant A cannot read configs of tenant B.
- `DB-CONC-05`: Enforces PostgreSQL 16 Row-Level Security `WITH CHECK` clause defined via permissive and restrictive policies: tenant A cannot insert or update configs of tenant B.
- `DB-CONC-06`: Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations`.
- `DB-CONC-07`: Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant.
- `DB-CONC-08`: Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL.
- `DB-CONC-09`: Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion, preserving tenant audit scope under retention policy.
- `DB-CONC-10`: Simulates concurrent activation updates, verifying transaction-local context, pool client disposal via `client.release(err)`, and connection pool reset without state leakage.

### 3.11 Management API Integration (`tests/integration/endpoint-management-api.test.ts` — 10 Leaf Tests)
- `API-01`: GET `/api/v1/stores/:storeId/endpoints` returns active endpoint configuration for authenticated tenant.
- `API-02`: POST `/api/v1/stores/:storeId/endpoints` creates new draft endpoint configuration.
- `API-03`: POST `/api/v1/stores/:storeId/endpoints/activate` activates specified version.
- `API-04`: GET `/api/v1/stores/:storeId/endpoints/versions` lists all configuration versions for store.
- `API-05`: Rejects unauthenticated requests with 401 Unauthorized.
- `API-06`: Rejects cross-tenant access attempts deterministically with 404 Not Found to prevent resource enumeration.
- `API-07`: Validates input payload and returns structured validation error messages on invalid config.
- `API-08`: POST `/api/v1/stores/:storeId/endpoints/dry-run` performs in-memory preview with verified guarantee of 0 remote calls dispatched.
- `API-09`: Emits compliance audit log on configuration create/activate with pseudonymous internal `actor_id UUID`.
- `API-10`: Confirms audit log payload redacts merchant credentials, secret tokens, customer PII, and raw supplier costs.

---

## 4. Complete 125 Test Identifier Traceability Matrix

| Test ID | Planned Test File | Acceptance Criterion | Expected Assertion or Behavior | Test Category |
| :--- | :--- | :--- | :--- | :--- |
| **VAL-01** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates complete, well-formed endpoint configuration with all required fields | Unit |
| **VAL-02** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects insecure `http://` URL scheme across all non-test environments with `INSECURE_HTTP_SCHEME_PROHIBITED` | Unit |
| **VAL-03** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects malformed URL strings with `INVALID_URL_FORMAT` | Unit |
| **VAL-04** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-03` | Detects and rejects path traversal sequences (`../`, `%2e%2e/`, null bytes) with `PATH_TRAVERSAL_DETECTED` across 5 parameterized cases | Unit |
| **VAL-05** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects unapproved HTTP methods (e.g. `PATCH`, `DELETE` when only `GET`/`POST`/`PUT` allowed) | Unit |
| **VAL-06** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates query parameter template definitions and extracts parameter tokens | Unit |
| **VAL-07** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Enforces 15-field Storefront DTO allowlist against AST template references | Unit |
| **VAL-08** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Detects and rejects prohibited financial cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) | Unit |
| **VAL-09** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-06` | Rejects nested objects and arrays inside `specifications` and `customFields` | Unit |
| **VAL-10** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-07` | Validates outbound payload size configuration against item ($\le 64$ KB) and batch ($\le 4$ MB) serialized UTF-8 byte ceilings | Unit |
| **VAL-11** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-10` | Validates pagination strategy configuration schema and conditional parameter definitions | Unit |
| **VAL-12** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-08` | Validates custom response envelope path syntax against SafePathExtractor rules | Unit |
| **SSRF-01** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) | Unit |
| **SSRF-02** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks loopback IPv4 addresses (`127.0.0.0/8`) | Unit |
| **SSRF-03** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks link-local unicast IPv4 addresses (`169.254.0.0/16`, AWS/GCP IMDS) | Unit |
| **SSRF-04** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks carrier-grade NAT IPv4 addresses (`100.64.0.0/10`) | Unit |
| **SSRF-05** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks loopback (`::1/128`) and link-local (`fe80::/10`) IPv6 addresses | Unit |
| **SSRF-06** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Blocks unique local unicast (ULA) IPv6 addresses (`fc00::/7`) | Unit |
| **SSRF-07** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Unmaps RFC 4291 IPv4-mapped IPv6 (`::ffff:0:0/96`) and blocks private embedded IPv4 | Unit |
| **SSRF-08** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Extracts IPv4 from RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL=96) and blocks embedded private IPv4 | Unit |
| **SSRF-09** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Extracts IPv4 from RFC 8215 Local-Use Prefix (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`, PL=48) and blocks embedded private IPv4 `192.168.1.1` | Unit |
| **SSRF-10** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces RFC 6052 `u`-octet validation: rejects address if `byte[8] !== 0x00` with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Unit |
| **SSRF-11** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces SyncPricer strict security rule: rejects RFC 8215 address if any suffix bit in `bytes[11..15]` is non-zero with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Unit |
| **SSRF-12** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX` for standard but unsupported RFC 6052 prefix lengths (`/32`, `/40`, `/56`, `/64`) and unlisted prefixes | Unit |
| **SSRF-13** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Rejects non-canonical IPv4 formats (leading zero octal `0177.0.0.1`, hex `0x7f000001`, dwords, mixed base) with `INVALID_IP_FORMAT` | Unit |
| **SSRF-14** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Enforces strict deterministic rejection of mixed DNS answers: fails closed with `SSRF_PROHIBITED_IP_DETECTED` if any private IP is present | Unit |
| **SSRF-15** | `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `AC-3.3-15` | Permits legitimate public IPv4 and IPv6 addresses with exact IP return | Unit |
| **TMPL-01** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Generates simple JSON object from static AST template nodes | Unit |
| **TMPL-02** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Substitutes top-level Storefront DTO properties (`{{ product.title }}`, `{{ product.sku }}`) | Unit |
| **TMPL-03** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Substitutes nested properties from `specifications` and `customFields` | Unit |
| **TMPL-04** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Evaluates Liquid filters (e.g. `round: 2`, `upcase`, `default`) deterministically | Unit |
| **TMPL-05** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Iterates over array elements (e.g. product images, variants) generating valid JSON arrays | Unit |
| **TMPL-06** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Evaluates conditional blocks (`if / else / endif`) deterministically | Unit |
| **TMPL-07** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-05` | Enforces prototype pollution defenses (`Object.create(null)`), rejecting `__proto__` and `constructor` injections | Unit |
| **TMPL-08** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Enforces bounded AST execution budget (AST visits $\le 1000$, loops $\le 250$, depth $\le 5$, buffer $\le 64$ KB, filters $\le 20$), terminating runaway evaluation with `EXECUTION_BUDGET_EXCEEDED` | Unit |
| **TMPL-09** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-07` | Enforces item payload serialized UTF-8 byte limit ($\le 65,536$ bytes) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach | Unit |
| **TMPL-10** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-07` | Enforces batch payload serialized UTF-8 byte limit ($\le 4,194,304$ bytes) throwing `PAYLOAD_SIZE_LIMIT_EXCEEDED` on breach | Unit |
| **TMPL-11** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Verifies template execution determinism using injected `TemplateExecutionContext` | Unit |
| **TMPL-12** | `tests/unit/outbound/liquid-template-engine.test.ts` | `AC-3.3-04` | Confirms zero use of `eval()`, `new Function()`, or `vm` modules in template engine source code | Unit |
| **RESP-01** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Parses standard 200 OK JSON response without envelope wrapper | Unit |
| **RESP-02** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts boolean success flag from configurable JSON path (`data.success`) | Unit |
| **RESP-03** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts string success status code (`response.status === "OK"`) | Unit |
| **RESP-04** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Extracts external product ID from nested path (`data.product.id`) via SafePathExtractor | Unit |
| **RESP-05** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Extracts external variant and inventory IDs from nested collections | Unit |
| **RESP-06** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Extracts error messages and validation error arrays from 4xx/5xx responses | Unit |
| **RESP-07** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-08` | Handles empty, null, or malformed JSON responses with structured error types | Unit |
| **RESP-08** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-09` | Safely traverses deep paths using Phase 3.2 `SafePathExtractor` without throwing unhandled exceptions | Unit |
| **RESP-09** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-05` | Rejects prototype-polluted response envelopes with `PROTOTYPE_POLLUTION_DETECTED` | Unit |
| **RESP-10** | `tests/unit/outbound/response-envelope-parser.test.ts` | `AC-3.3-22` | Enforces sanitized response extraction: confirms passwords, tokens, and credentials are never captured in error objects | Unit |
| **PAG-01** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Extracts next page cursor from response envelope path (`meta.pagination.next_cursor`) | Unit |
| **PAG-02** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Terminates cleanly on missing, null, or empty string cursor (`STATUS = 'SUCCESS'`) | Unit |
| **PAG-03** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Throws `INVALID_PAGINATION_TOKEN` when cursor is a non-string or non-primitive type | Unit |
| **PAG-04** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Detects immediate repeated cursor and aborts with `PAGINATION_CYCLE_DETECTED` | Unit |
| **PAG-05** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Detects multi-hop cyclic loops ($A \rightarrow B \rightarrow C \rightarrow A$) via in-memory cursor SHA-256 hash sets | Unit |
| **PAG-06** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Scopes cursor hash sets per `syncJobId` and verifies garbage collection upon job termination | Unit |
| **PAG-07** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Prioritizes termination when conflicting signals occur (`hasMore: false` with cursor present) | Unit |
| **PAG-08** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Throws `INVALID_PAGINATION_TOKEN` when conflicting signals occur (`hasMore: true` with missing cursor) | Unit |
| **PAG-09** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Halts cleanly on empty page results | Unit |
| **PAG-10** | `tests/unit/outbound/cursor-pagination-handler.test.ts` | `AC-3.3-10` | Enforces maximum page ceiling (1000 pages) throwing `PAGE_LIMIT_EXCEEDED` and recording partial imports | Unit |
| **SEC-SUB-01** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:api_key}` in request headers with decrypted store vault value using AES-256-GCM with canonical length-prefixed AAD context binding and atomic operation counter | Unit |
| **SEC-SUB-02** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`) with canonical AAD context verification | Unit |
| **SEC-SUB-03** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:query_token}` in URL query parameter templates only when `allowQueryParameterCredentials: true` (strictly false by default) | Unit |
| **SEC-SUB-04** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault | Unit |
| **SEC-SUB-05** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Masks secret values in outbound request logs and APM telemetry (`sk_live_...` $\rightarrow$ `***`) | Unit |
| **SEC-SUB-06** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Verifies zero secret disclosure in uncaught error messages, stack traces, or reverse proxy headers | Unit |
| **SEC-SUB-07** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration | Unit |
| **SEC-SUB-08** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Verifies AES-256-GCM authentication tag failure throws `CIPHERTEXT_AUTHENTICATION_FAILED` on corrupted data or swapped AAD context | Unit |
| **HTTP-01** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Executes HTTPS GET request with custom headers and path parameters | Integration |
| **HTTP-02** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Executes HTTPS POST request with JSON payload body | Integration |
| **HTTP-03** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`) | Integration |
| **HTTP-04** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED` | Integration |
| **HTTP-05** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Enforces connection timeout (5s), response timeout (15s), idle timeout (30s), and total request deadline (60s) | Integration |
| **HTTP-06** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`) | Integration |
| **HTTP-07** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies connection pool isolation by store ID and destination IP when pooling is enabled: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}` | Integration |
| **HTTP-08** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Strips sensitive authorization, proxy-auth, cookie, and custom headers; drops TLS client certificates (mTLS); enforces TLS session reuse isolation; fails closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED` on requests with bodies (301, 302, 307, 308) | Integration |
| **HTTP-09** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Rejects HTTPS-to-HTTP protocol downgrade redirects with `INSECURE_REDIRECT_DOWNGRADE` and verifies per-hop SSRF validation | Integration |
| **HTTP-10** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Enforces maximum 3 HTTP redirect hops, verifies no credential restoration across chains ($A \rightarrow B \rightarrow A$), and detects loops | Integration |
| **CONN-01** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end catalog fetch against Laravel REST storefront fixture | Integration |
| **CONN-02** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end price push against Express GraphQL HTTP mutation fixture | Integration |
| **CONN-03** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes end-to-end inventory push against Django Ninja REST storefront fixture | Integration |
| **CONN-04** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes batch product price push against Spring Boot bulk endpoint fixture | Integration |
| **CONN-05** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-14` | Executes cursor-paginated catalog fetch against Next.js App Router API fixture | Integration |
| **CONN-06** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 1: executes hardcoded legacy paths when no custom endpoint is defined | Integration |
| **CONN-07** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 2: dispatches via custom endpoints when active configuration is present | Integration |
| **CONN-08** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 3: cleanly falls back to legacy paths when custom config is deactivated (`is_active = false`) | Integration |
| **CONN-09** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 4: fails closed with `CONFIGURATION_INVALID` on malformed endpoint config | Integration |
| **CONN-10** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 5: fails closed with `NETWORK_TIMEOUT` on unreachable endpoints | Integration |
| **CONN-11** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-11` | Fallback Scenario 6: fails closed with `UPSTREAM_API_ERROR` on upstream 4xx/5xx responses | Integration |
| **CONN-12** | `tests/integration/custom-endpoint-connector.test.ts` | `AC-3.3-12` | Respects `StoreCapabilities`, cleanly skipping unsupported push operations without errors | Integration |
| **SEC-TCP-01** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-16` | Validates physical TCP socket connection: asserts `assert.strictEqual(socket.remoteAddress, pinnedIp)` | Security |
| **SEC-TCP-02** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 loopback (`127.0.0.1`) at socket creation | Security |
| **SEC-TCP-03** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 link-local IMDS (`169.254.169.254`) | Security |
| **SEC-TCP-04** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class A (`10.0.0.1`) | Security |
| **SEC-TCP-05** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class B (`172.16.0.1`) | Security |
| **SEC-TCP-06** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4 private class C (`192.168.1.1`) | Security |
| **SEC-TCP-07** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 loopback (`::1`) | Security |
| **SEC-TCP-08** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 ULA (`fc00::1`) | Security |
| **SEC-TCP-09** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv6 link-local (`fe80::1`) | Security |
| **SEC-TCP-10** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to IPv4-mapped IPv6 (`::ffff:127.0.0.1`) | Security |
| **SEC-TCP-11** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`) | Security |
| **SEC-TCP-12** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Blocks connection attempt to byte-level RFC 8215 Local-Use Prefix (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`) embedding private IPv4 `192.168.1.1` | Security |
| **SEC-TCP-13** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects RFC 8215 address with non-zero `u`-octet with `MALFORMED_IPV6_TRANSLATION_ADDRESS` | Security |
| **SEC-TCP-14** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects RFC 8215 address with non-zero suffix bits with `MALFORMED_IPV6_TRANSLATION_ADDRESS` (SyncPricer strict security rule) | Security |
| **SEC-TCP-15** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-17` | Enforces strict TLS certificate validation (`rejectUnauthorized: true`), rejecting self-signed or expired certs | Security |
| **SEC-TCP-16** | `tests/integration/outbound-security-tcp.test.ts` | `AC-3.3-15` | Rejects DNS rebinding attack: validates that IP resolved pre-flight matches physical socket connection IP | Security |
| **DB-CONC-01** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Persists `store_endpoint_configurations` row under active tenant with composite foreign key | Database |
| **DB-CONC-02** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces partial unique active index: prevents multiple active configurations for same `(tenant_id, store_id)` | Database |
| **DB-CONC-03** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces atomic version activation: deactivates previous version and activates new version in single transaction | Database |
| **DB-CONC-04** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security `USING` clause defined via permissive and restrictive policies: tenant A cannot read configs of tenant B | Database |
| **DB-CONC-05** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security `WITH CHECK` clause defined via permissive and restrictive policies: tenant A cannot insert or update configs of tenant B | Database |
| **DB-CONC-06** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations` | Database |
| **DB-CONC-07** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant | Database |
| **DB-CONC-08** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL | Database |
| **DB-CONC-09** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion, preserving tenant audit scope under retention policy | Database |
| **DB-CONC-10** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-16` | Simulates concurrent activation updates, verifying transaction-local context, pool client disposal via `client.release(err)`, and connection pool reset without state leakage | Database |
| **API-01** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | GET `/api/v1/stores/:storeId/endpoints` returns active endpoint configuration for authenticated tenant | API |
| **API-02** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints` creates new draft endpoint configuration | API |
| **API-03** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints/activate` activates specified version | API |
| **API-04** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | GET `/api/v1/stores/:storeId/endpoints/versions` lists all configuration versions for store | API |
| **API-05** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Rejects unauthenticated requests with 401 Unauthorized | API |
| **API-06** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Rejects cross-tenant access attempts deterministically with 404 Not Found to prevent resource enumeration | API |
| **API-07** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Validates input payload and returns structured validation error messages on invalid config | API |
| **API-08** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | POST `/api/v1/stores/:storeId/endpoints/dry-run` performs in-memory preview with verified guarantee of 0 remote calls dispatched | API |
| **API-09** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Emits compliance audit log on configuration create/activate with pseudonymous internal `actor_id UUID` | API |
| **API-10** | `tests/integration/endpoint-management-api.test.ts` | `AC-3.3-18` | Confirms audit log payload redacts merchant credentials, secret tokens, customer PII, and raw supplier costs | API |

---

## 5. Precise Test Migration Traceability Table

| Legacy Test Identifier (Rev 4/5) | Modern Test Identifier (Rev 6.8) | Planned Test File | Migration Classification | Technical Rationale & Assertion Precision |
| :--- | :--- | :--- | :--- | :--- |
| `PATH-TPL-01..05` | `VAL-01..03, 05, 06` | `endpoint-config-validator.test.ts` | **Expanded** | Parameter substitution expanded with query token parsing and RFC 3986 checks. |
| `PATH-TPL-06..10` | `VAL-04` | `endpoint-config-validator.test.ts` | **Rewritten** | 5 legacy path traversal requirements consolidated into 1 modern test with 5 parameterized assertions (`..`, `%2e%2e`, `//`, null bytes). |
| `TPL-ENG-01..08` | `TMPL-01..06, 11, 12` | `liquid-template-engine.test.ts` | **Relocated** | AST node evaluation, array mapping, and zero-eval verification relocated unchanged. |
| `TPL-ENG-09..12` | `TMPL-07` | `liquid-template-engine.test.ts` | **Rewritten** | Null-prototype enforcement and prototype pollution defenses rewritten in engine unit suite. |
| `TPL-ENG-13..18` | `TMPL-09, 10` & `HTTP-03, 04` | `liquid-template-engine.test.ts` & `outbound-http-client.test.ts` | **Expanded** | Separated outbound payload serialization limits (64 KB / 4 MB UTF-8 bytes) from inbound streaming response limit (10 MB). |
| `RESP-EXT-01..06` | `RESP-01..08` | `response-envelope-parser.test.ts` | **Expanded** | Envelope parsing and ID extraction expanded with Phase 3.2 SafePathExtractor integration. |
| `RESP-EXT-07..12` | `RESP-09, 10` | `response-envelope-parser.test.ts` | **Expanded** | Added prototype pollution defense and credential sanitization assertions on envelopes. |
| `VAL-EP-01..04` | `VAL-01..03, 05` | `endpoint-config-validator.test.ts` | **Relocated** | URL scheme, HTTP method whitelist, and format validation relocated unchanged. |
| `VAL-EP-05..08` | `VAL-07..09` | `endpoint-config-validator.test.ts` | **Expanded** | Flat primitive dictionary constraints and financial key purging (`cost`, `margin`) fully asserted. |
| `CAP-01..08` | `CONN-12` | `custom-endpoint-connector.test.ts` | **Rewritten** | Capability matrix gating integrated into end-to-end custom connector execution suite. |
| `PAG-01..06` | `PAG-01..10` | `cursor-pagination-handler.test.ts` | **Expanded** | Expanded from 6 to 10 leaf tests covering all 10 operational edge cases. |
| `SEC-SUB-01..04` | `SEC-SUB-01..08` | `secret-substitution.test.ts` | **Expanded** | Expanded from 4 to 8 leaf tests covering AES-256-GCM operational contracts, canonical AAD context binding, distributed counters, query parameter restrictions, header masking, and exfiltration prevention. |
| `HTTP-01..06` | `HTTP-01, 02, 05..10` | `outbound-http-client.test.ts` | **Expanded** | Expanded to test keep-alive disabled by default, isolated pooling, precise timeout categories, per-hop redirect validation, cross-origin body redirect fail-closed, mTLS origin binding, and complete credential stripping across chains. |
| `FIXT-EP-01..06` | `CONN-01..05` | `custom-endpoint-connector.test.ts` | **Relocated** | End-to-end integration across Laravel, GraphQL, Django, Spring Boot, and Next.js fixtures. |
| `WORK-EP-01..04` | `CONN-06..11` | `custom-endpoint-connector.test.ts` | **Expanded** | Expanded to verify all 6 fallback scenarios individually. |
| `SEC-TCP-01..10` | `SEC-TCP-01..16` & `SSRF-01..15` | `outbound-security-tcp.test.ts` & `ssrf-dns-resolver.test.ts` | **Expanded** | Expanded from 10 to 31 total security assertions across physical socket pinning and exact byte-level RFC 8215 extraction (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`). |
| `DB-EP-01..07` | `DB-CONC-01..10` | `database-concurrency-rls.test.ts` | **Expanded** | Expanded to verify PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`, complete RLS permissive and restrictive policies on configs and audit logs, connection pool client disposal via `client.release(err)`, and atomic optimistic locking. |
| `API-EP-01..10` | `API-01..10` | `endpoint-management-api.test.ts` | **Relocated** | CRUD, tenant authorization, deterministic 404 response on cross-tenant access, audit logging with pseudonymous UUIDs, and dry-run preview relocated unchanged. |

---

## 6. Comprehensive Database Security & Partitioned Verification

Verification of persistence is strictly partitioned by the owner's selected architecture:
1. **Option 1 (Dedicated Table with Full PostgreSQL RLS):**
   - Asserts foreign key cascade: deleting a store row deletes all corresponding `store_endpoint_configurations` records.
   - Asserts partial unique active index: only one active version per store.
   - Asserts PostgreSQL 16 RLS: application role `syncpricer_app` connects with `NOBYPASSRLS`. Table ownership is held by `syncpricer_admin`.
   - Asserts `FORCE ROW LEVEL SECURITY`: table owners cannot bypass policies.
   - Asserts explicit permissive policies granting base tenant access AND restrictive guardrails (`AS RESTRICTIVE`) across BOTH `store_endpoint_configurations` and `audit_logs`. Restrictive composition ensures PostgreSQL combines policies with `AND`, eliminating any risk that an additional permissive policy widens tenant boundaries.
   - Asserts audit log policies: tenants can read (`SELECT`) and insert (`INSERT`) rows matching their tenant context; updates and deletes are strictly prohibited (`USING (false)` / `WITH CHECK (false)`).
   - Asserts transaction-local context: `SELECT set_config('app.current_tenant_id', $1, true);` strictly isolates tenant context. Missing/empty context fails closed (0 rows).
   - Asserts connection pool hygiene: `RESET ALL;` prevents cross-request state leakage while preserving prepared statements.
   - Asserts connection pool client disposal: standard `client.release(err)` (or `client.release(true)`) removes and terminates corrupted clients. Explicitly documents the dependency verification limitation that `pg` and `pg-pool` are not yet installed in `package.json`.
   - Asserts column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL while `audit_logs.tenant_id` remains strictly `NOT NULL`, preserving technical tenant attribution under corporate retention policy.
   - Asserts real PostgreSQL integration tests using `syncpricer_app` role without `BYPASSRLS` (mocked RLS tests rejected).
2. **Option 2 (JSONB Column on `stores`):**
   - Asserts atomic optimistic locking: concurrent updates with mismatched `version` throw `OptimisticLockingConflictError`.
   - Asserts schema validation on JSONB contents.
   - Asserts inheritance of `stores` RLS boundary.
   - Asserts pre-serialization AES-256-GCM encryption with canonical AAD context binding for embedded credentials.
3. **Disallowed Alternative (Non-RLS Dedicated Table):**
   - Explicitly rejected as insecure. Not implemented or tested.

---

## 7. Reconciled Mathematical Test Accounting

```
Existing Baseline Leaf Tests:                            165 (REPORTED BASELINE)
Existing Phase 3.2 Leaf Tests:                           150 (REPORTED BASELINE)
Existing Parent Test Wrappers:                            18 (REPORTED BASELINE)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 Status:
  - Phase 3.3 Tests Implemented:                           0 (ZERO)
  - Phase 3.3 Tests Executed:                              0 (ZERO)
  - Phase 3.3 Tests Passed:                                0 (ZERO)
  - Phase 3.3 Tests Skipped / Failed:                      0 (ZERO)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```

---

## 8. Status of Outstanding Owner Decisions

The following five architectural items remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**. None have been approved or pre-selected:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS with explicit permissive and restrictive policies for both configs and audit logs. | JSONB column on `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | Dedicated table provides atomic versioning, non-blocking configuration updates, and database-enforced tenant isolation via RLS. JSONB avoids schema changes but shares `stores` locks. Insecure non-RLS option rejected. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | 100 products balances throughput and payload byte size ($\le 64$ KB per item, $\le 4$ MB per batch); 50 increases HTTP overhead; 250 risks timeouts on shared PHP hosting. Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' \| 'PAGE_OFFSET' \| 'BOOLEAN_FLAG' \| 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | Explicit Strategy Enum eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded pool ($N = 3$). | Sequential with configurable pacing prevents upstream 429 rate limit exhaustion while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention under corporate policy. | Configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | Row-level cascade cleanly deletes credentials and endpoints upon store purge, while column-specific `ON DELETE SET NULL (store_id)` on audit tables preserves non-null `tenant_id` and technical audit retention under approved corporate retention policy. | **PENDING OWNER APPROVAL** |


---


# PART 5: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG

# SYNCPRICER: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.8)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-LOG-PHASE-3-3-REV6.8`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** ARCHITECTURAL REVISION & AUDIT RECORD — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Evolution Overview

This document records the architectural progression, technical corrections, test inventory reconciliations, decision governance, and cross-document synchronizations for Phase 3.3 across all planning revisions, culminating in Revision 6.8.

### Revision 6.8 Highlights:
1. **AES-256-GCM Canonical AAD Serialization & Language-Independent Test Vectors:** Established canonical UTF-8 byte-length-prefixed Additional Authenticated Data (AAD) serialization:
   `AADv1:<envelopeVersion_len>:<envelopeVersion>:<keyVersion_len>:<keyVersion>:<tenantId_len>:<tenantId>:<storeId_len>:<storeId>:<secretType_len>:<secretType>`.
   Length prefixes MUST use `Buffer.byteLength(val, 'utf8')` rather than string `.length` (which counts UTF-16 code units), preventing multi-byte corruption. Null values are encoded as `-1:` and empty strings as `0:`. AAD parameters are derived strictly from trusted database session state or server-side record context (never client input), cryptographically binding ciphertext to tenant, store, and secret type to prevent ciphertext relocation attacks. Provided two language-independent test vectors with exact UTF-8 hex representations and SHA-256 digests:
   - **Vector 1 (Standard API Key):** SHA-256 `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60` (104 serialized bytes).
   - **Vector 2 (Bearer Token):** SHA-256 `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066` (110 serialized bytes).
2. **Atomic Distributed Encryption Usage Accounting:** Specified PostgreSQL `key_encryption_counters` table and atomic reservation queries (`UPDATE ... SET counter = counter + $1 WHERE key_version = $2 AND counter + $1 <= max_operations RETURNING counter`) ensuring cluster-wide enforcement of the $2^{20}$ ($1,048,576$) operation ceiling under NIST SP 800-38D, resilient against multi-node worker crashes and restarts.
3. **Clarified Distinct Counting Boundaries:** Separated $2^{20}$ encryption operations per DEK from 100,000 distinct logical secret versions and migration re-encryptions.
4. **Complete Multi-Hop Redirect Matrix & Cross-Origin Body Protection:** Governed status codes (301, 302, 303, 307, 308) across methods (GET, HEAD, POST, PUT, PATCH, DELETE). Requests carrying bodies (POST, PUT, PATCH) attempting cross-origin redirects under 301, 302, 307, 308 strictly fail closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`. 303 converts method to GET and discards body.
5. **TLS Client Certificate (mTLS) Origin Binding:** Configured client certificates are strictly bound to the initial target origin and MUST be dropped (`clientCertificates: null`) on any cross-origin redirect to prevent client identity reflection attacks.
6. **TLS Session Reuse Isolation:** TLS session tickets and session IDs negotiated with Origin A MUST NEVER be resumed when establishing connections to Origin B following redirects.
7. **Universal HTTPS Enforcement Across All Environments:** Outbound HTTP endpoints configured by merchants must use the `https:` scheme across ALL environments (Production, Staging, Preview, Development, and Unknown). Insecure `http:` is strictly rejected with `INSECURE_HTTP_SCHEME_PROHIBITED`. Isolated test fixture exception requires `NODE_ENV === 'test'`, `allowInsecureTestLoopback: true`, and loopback IP (`127.0.0.1` / `::1`).
8. **Secret Vault Query Parameter Default Corrected:** Corrected default to strictly false (`allowQueryParameterCredentials: false`).
9. **Scope of Database Encryption Defined:** Clearly partitioned encrypted secrets (AES-256-GCM at rest) vs plaintext operational metadata vs sensitive metadata protected via PostgreSQL RLS.
10. **PostgreSQL RLS Dual Policy Architecture (Permissive + Restrictive):** Addressed PostgreSQL Chapter 40.5 policy composition rule where restrictive policies do not grant access alone but narrow permissive access (`permissive AND restrictive`). Defined base `PERMISSIVE` tenant isolation policies combined with `RESTRICTIVE` security guardrails for both `store_endpoint_configurations` and `audit_logs`, eliminating both permissive policy widening and zero-row default denial.
11. **Database Client Pool Disposal Contract:** Documented standard `pg-pool` API `client.release(err)` (or `client.release(true)`) to destroy connections upon unrecoverable protocol errors. Explicitly identified the dependency verification limitation that `pg` and `pg-pool` are not currently installed in `package.json`.
12. **Decision A Persistence Alternatives:** Explicitly marked dedicated table conditional on Option A.1, and specified equivalent minimum security, concurrency, and RLS requirements for Option A.2 (JSONB column on `stores` table).
13. **Audit Retention Legal Scope:** Clarified that `ON DELETE SET NULL (store_id)` provides technical database attribution preserving non-null `tenant_id`, while corporate data retention is governed by legal policy; clarified GDPR Article 4(5) pseudonymity requirements under CJEU Case C-582/14 (*Breyer*).
14. **Strict Separation of Evidence vs Future Targets:** Reaffirmed 333 runner tests as historical baseline evidence, 125 planned leaf tests across 11 files, 0 tests implemented/executed in Phase 3.3, and $\ge 458$ runner tests as the future acceptance threshold.

---

## 2. Revision 6.8 Technical Corrections Log

| Issue Identified in Review | Technical Root Cause & Analysis | Authoritative Revision 6.8 Correction Applied | Impacted Documents |
| :--- | :--- | :--- | :--- |
| **1. AES-256-GCM AAD Context Binding & Multi-Byte Serialization** | Ciphertext swapping across tenants/stores was possible without cryptographic binding. JavaScript `str.length` returns UTF-16 code units, causing corrupt length prefixes for multi-byte characters. | Defined canonical `AADv1` format using `Buffer.byteLength(val, 'utf8')` length prefixes binding envelope, key version, tenant, store, and secret type. Provided two language-independent test vectors with UTF-8 hex representations and SHA-256 digests. | `SOURCE_INSPECTION` §5.1, `ARCHITECTURE_DESIGN` §5.1, `IMPLEMENTATION_PLAN` §2.1, §4, `TESTING_CRITERIA` §2 (`AC-3.3-20`), §3.6 (`SEC-SUB-01..08`) |
| **2. Atomic Distributed Operation Accounting** | Multi-node worker processes lacked a centralized, atomic mechanism to enforce the $2^{20}$ encryption operation ceiling across cluster restarts. | Specified PostgreSQL `key_encryption_counters` table, atomic reservation queries, node crash recovery, and fail-closed `ENCRYPTION_KEY_VOLUME_EXCEEDED` behavior. Clarified distinction between operations, secret versions, and migration re-encryptions. | `SOURCE_INSPECTION` §5.1, `ARCHITECTURE_DESIGN` §5.1, `IMPLEMENTATION_PLAN` §2.1, §5, `TESTING_CRITERIA` §2 (`AC-3.3-20`), §3.6 |
| **3. Complete Multi-Hop Redirect Matrix, Body Protection & TLS Isolation** | Cross-origin redirect rules for HTTP methods with bodies (POST, PUT, PATCH), client certificates (mTLS), and TLS session tickets required unambiguous security contracts. | Established complete redirect matrix for 301, 302, 303, 307, 308; enforced fail-closed `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED` on cross-origin body redirects; enforced mTLS origin binding (client certs dropped on redirect); enforced TLS session ticket/ID isolation. | `SOURCE_INSPECTION` §3.6, `ARCHITECTURE_DESIGN` §3.6, `IMPLEMENTATION_PLAN` §2.1, §4 (`HTTP-08`), `TESTING_CRITERIA` §2 (`AC-3.3-17`), §3.7 |
| **4. Universal HTTPS Enforcement** | HTTPS requirement was phrased as production-only, creating potential ambiguity for staging, preview, and development environments. | Specified universal HTTPS enforcement across ALL environments (Production, Staging, Preview, Development, Unknown); isolated test fixture exception requires `NODE_ENV === 'test'`, `allowInsecureTestLoopback: true`, and loopback IP. | `SOURCE_INSPECTION` §3.7, `ARCHITECTURE_DESIGN` §3.7, `IMPLEMENTATION_PLAN` §2.1, §4 (`VAL-02`), `TESTING_CRITERIA` §2 (`AC-3.3-02`), §3.1 |
| **5. Query Parameter Credential Default** | Typo in Rev 6.7 text stated prohibited by default but showed `allowQueryParameterCredentials: true`. | Corrected to `allowQueryParameterCredentials: false` strictly by default. | `SOURCE_INSPECTION` §5.3, `ARCHITECTURE_DESIGN` §5.3, `IMPLEMENTATION_PLAN` §4 (`SEC-SUB-03`), `TESTING_CRITERIA` §2 (`AC-3.3-20`), §3.6 |
| **6. Scope of Database Encryption** | Needed explicit clarification of what fields are encrypted vs plaintext operational metadata vs sensitive metadata protected via RLS. | Explicitly partitioned encrypted secrets (AES-256-GCM), plaintext operational metadata (URLs, methods, timeouts), and sensitive metadata protected via RLS (tenant ownership, capabilities, audit logs). | `SOURCE_INSPECTION` §6.1, `ARCHITECTURE_DESIGN` §8.1, `TESTING_CRITERIA` §2 (`AC-3.3-22`), §6 |
| **7. PostgreSQL RLS Permissive + Restrictive Policy Composition** | Multiple permissive policies combine with OR, widening tenant boundaries. Conversely, defining only restrictive policies grants zero access. | Defined dual-policy architecture: base `PERMISSIVE` tenant isolation policies combined with `RESTRICTIVE` security guardrails for both `store_endpoint_configurations` and `audit_logs` (`permissive AND restrictive`). | `SOURCE_INSPECTION` §6.2, `ARCHITECTURE_DESIGN` §8.2, `IMPLEMENTATION_PLAN` §4 (`DB-CONC-04..05`), `TESTING_CRITERIA` §2 (`AC-3.3-13`), §6 |
| **8. Database Client Disposal API & Dependency Limitation** | Connection pool cleanup referenced non-standard `client.destroy()`; needed driver verification and dependency audit. | Documented standard `pg-pool` API `client.release(err)` (or `client.release(true)`) to destroy connection. Inspected `package.json` and explicitly documented that `pg` and `pg-pool` are not currently installed in the repo. | `SOURCE_INSPECTION` §6.3, `ARCHITECTURE_DESIGN` §8.3, `IMPLEMENTATION_PLAN` §2.1, §4 (`DB-CONC-10`), `TESTING_CRITERIA` §2 (`AC-3.3-13`), §6 |
| **9. Decision A Persistence Alternatives & Parity** | Dedicated table was described without making clear it is conditional on Option A.1, and minimum requirements for Option A.2 were not specified. | Explicitly stated dedicated table is conditional on Option A.1; defined equivalent minimum security/concurrency requirements for Option A.2 (JSONB column with optimistic locking, version column, stores RLS, audit logs). | `SOURCE_INSPECTION` §7.1, `ARCHITECTURE_DESIGN` §8.4, `IMPLEMENTATION_PLAN` §2.1, `TESTING_CRITERIA` §6 |
| **10. Audit Retention Legal Scope & Privacy** | Technical FK `ON DELETE SET NULL` needed clear legal separation from corporate retention policies; CJEU Breyer and GDPR Art 4(5) needed clarification. | Clarified that database FK attribution preserves tenant ID but does not replace corporate retention policy; clarified pseudonymity standards under CJEU Case C-582/14 (*Breyer*) and GDPR Article 4(5). | `SOURCE_INSPECTION` §6.4, `ARCHITECTURE_DESIGN` §8.6, `IMPLEMENTATION_PLAN` §4 (`DB-CONC-08..09`), `TESTING_CRITERIA` §2 (`AC-3.3-13`), §6 |

---

## 3. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01:** Pure JSON AST Evaluator vs Scripting / Template Engines (Decided: Pure AST with Enforceable Budget & UTF-8 Byte Accounting).
- **ADR-3.3-02:** Safe Path Parameter Substitution (Decided: Strict RFC 3986 encoding & traversal rejection).
- **ADR-3.3-03 (Provisional Proposal - Pending Owner Approval):** Dedicated Table `store_endpoint_configurations` with Dual RLS vs JSONB Column with Atomic Optimistic Locking. Non-RLS dedicated table is **REJECTED AS INSECURE**.
- **ADR-3.3-04:** Capability Matrix Feature Gating & Deterministic Fallback Policy (Decided: 6-scenario fallback).
- **ADR-3.3-05:** Response Extractor Integration with Phase 3.2 SafePathExtractor (Decided: Reuse).
- **ADR-3.3-06:** Zero External Dependencies Policy (Decided: Node.js built-ins).
- **ADR-3.3-07:** Outbound Socket Connection Pinning & Streaming Response Byte Limits (Decided: Strict typing & 10 MB ceiling).
- **ADR-3.3-08:** Socket Connection Pooling Reconciliation for Untrusted Endpoints (Decided: Keep-alive disabled by default; isolated pool key if enabled).
- **ADR-3.3-09:** Nested DTO Schema Hardening for Financial Confidentiality (Decided: Flat primitive dictionaries & recursive key purge).
- **ADR-3.3-10 (Provisional Proposal - Pending Owner Approval):** Explicit Strategy Enum vs Cursor-First vs Mandatory Cursor-Only Pagination.
- **ADR-3.3-11 (Provisional Proposal - Pending Owner Approval):** Store Configuration Lifecycle (`CASCADE` on `store_endpoint_configurations`) with Distinct Compliance Audit Retention (`SET NULL (store_id)` on `audit_logs`).

---

## 4. Document Cross-Reference & Synchronization Matrix

| Document Title | File Path | Primary Focus | Cross-Reference Links |
| :--- | :--- | :--- | :--- |
| **Phase 3.3 Source Inspection Report** | `NEW-SAAS/docs/PHASE_3_3_SOURCE_INSPECTION_REPORT.md` | Baseline audits (333 runner tests), RFC 6052 standard vs unsupported prefixes, byte-level RFC 8215 fixture, complete PostgreSQL RLS dual policy model, audit retention governance, AES-256-GCM AAD context binding and distributed counters. | Informs `ARCHITECTURE_DESIGN.md` §1–3 |
| **Phase 3.3 Architecture Design** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_DESIGN.md` | Domain models, AST specs with execution budget & UTF-8 counting, URL resolver, universal HTTPS enforcement, socket pinning, streaming limits, complete redirect matrix, AAD context binding with test vectors, distributed accounting, dual RLS DDL for configs and audit logs, restored Decision B. | Referenced by `IMPLEMENTATION_PLAN.md` §2 |
| **Phase 3.3 Implementation Plan** | `NEW-SAAS/docs/PHASE_3_3_IMPLEMENTATION_PLAN.md` | Modular file inventory (11 test files), 10-step sequence, modernization rationale, full Traceability Matrix (125 tests), refined AC mappings (`AC-3.3-01..22`), 458 acceptance threshold. | Coordinates with `TESTING_CRITERIA.md` §4 |
| **Phase 3.3 Testing & Acceptance Criteria** | `NEW-SAAS/docs/PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | 22 Acceptance Criteria (AC-3.3-01..22), 125 discrete test cases, mathematical accounting (at least 458 passing runner tests). | Verifies `IMPLEMENTATION_PLAN.md` §5 |
| **Phase 3.3 Architecture Revision Changelog** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | Revision 6.8 correction log, 11 ADRs, document cross-reference matrix, open architectural decisions for owner review. | Synthesizes all 5 documents |
| **Phase 3.3 Master Complete Planning Package** | `NEW-SAAS/docs/SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_8.md` | Master document consolidating all 5 planning documents in full without omissions. | Master review artifact |

---

## 5. Owner Decision Register (Section 5)

The following five architectural items remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**. None have been approved or pre-selected:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 dual RLS with base `PERMISSIVE` and `RESTRICTIVE` guardrails for both configs and audit logs. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with RLS. Provides atomic versioning, non-blocking configuration updates, and database-enforced tenant isolation via RLS. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | **Recommendation:** 100 products. Provides optimal balance between HTTP overhead and payload safety ($\le 64$ KB per item, $\le 4$ MB per batch). Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' \| 'PAGE_OFFSET' \| 'BOOLEAN_FLAG' \| 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **Recommendation:** Sequential with configurable pacing. Prevents overwhelming small merchant servers and triggering 429 rate limit errors, while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention under corporate policy. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **Recommendation:** Row-level `ON DELETE CASCADE` for configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs. Aligns with GDPR operational clean-up while preserving technical audit records under approved retention policy. | **PENDING OWNER APPROVAL** |

---

## 6. Authoritative Reconciled Test Inventory & Accounting

```
Existing Baseline Leaf Tests:                            165 (REPORTED BASELINE)
Existing Phase 3.2 Leaf Tests:                           150 (REPORTED BASELINE)
Existing Parent Test Wrappers:                            18 (REPORTED BASELINE)
Current Full Test Runner Count:                          333 (Across 19 Describe Suites)

Phase 3.3 Status:
  - Phase 3.3 Tests Implemented:                           0 (ZERO)
  - Phase 3.3 Tests Executed:                              0 (ZERO)
  - Phase 3.3 Tests Passed:                                0 (ZERO)
  - Phase 3.3 Tests Skipped / Failed:                      0 (ZERO)

Phase 3.3 New Leaf Test Allocations (All BDD 'it' assertions):
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..08):              67 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..10, CONN-01..12):                                       22 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..16):                                     16 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..10):                                      10 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              125 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 125 = 440 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 125 = 458 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 458 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


---
