# SYNCPRICER: PHASE 3.3 COMPLETE MASTER PLANNING PACKAGE (REVISION 6.9)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PKG-PHASE-3-3-REV6.9`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** CONSOLIDATED MASTER PLANNING SPECIFICATION — REVISION 6.9  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** **NOT GRANTED**  

---

## MASTER PACKAGE TABLE OF CONTENTS

- [Part 1: Phase 3.3 Source Inspection Report (`SP-INSPECT-PHASE-3-3-REV6.9`)](#part-1-phase-33-source-inspection-report-revision-69)
- [Part 2: Phase 3.3 Architecture Design (`SP-ARCH-PHASE-3-3-REV6.9`)](#part-2-phase-33-architecture-design-revision-69)
- [Part 3: Phase 3.3 Implementation Plan (`SP-PLAN-PHASE-3-3-REV6.9`)](#part-3-phase-33-implementation-plan-revision-69)
- [Part 4: Phase 3.3 Testing and Acceptance Criteria (`SP-TEST-PHASE-3-3-REV6.9`)](#part-4-phase-33-testing-and-acceptance-criteria-revision-69)
- [Part 5: Phase 3.3 Architecture Revision Changelog (`SP-LOG-PHASE-3-3-REV6.9`)](#part-5-phase-33-architecture-revision-changelog-revision-69)

---


# PART 1: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.9)

# SYNCPRICER: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.9)
## Baseline Verification, Boundary Integrity, and Technical Reconciliation

**Document Reference:** `SP-INSPECT-PHASE-3-3-REV6.9`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS` (`master @ b0ec9d6`)  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** REVISION 6.9 TECHNICAL SOURCE INSPECTION — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** **NOT GRANTED**  

---

## 1. Executive Summary & Repository Guardrails

This technical inspection report establishes the verified baseline state and architectural constraints for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**. 

### 1.1 Mandatory Engineering Guardrails
1. **Zero Implementation Mode:** Strictly documentation, architectural planning, and specification reconciliation. Zero source code changes, database migrations, dependencies, commits, or deployments are authorized in Phase 3.3.
2. **Reference Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly off-limits and remains 100% clean (`git status --short` confirms 0 modifications).
3. **Reported Baseline Preservation:** 333 existing runner tests across 19 describe suites are recorded as verified passing in the baseline repository state with zero regressions.
4. **Separation of Evidence vs Future Targets:**
   - Historical baseline runner tests: 333 (passing).
   - Planned Phase 3.3 leaf tests: 143 across 11 files (planned target).
   - Tests actually implemented in Phase 3.3: 0 (ZERO).
   - Tests actually executed in Phase 3.3: 0 (ZERO).
   - Tests passed in Phase 3.3: 0 (ZERO).
   - Projected post-implementation runner tests: $\ge 476$ ($333 \text{ baseline} + 143 \text{ planned} = 476$). The 476 figure is an unreached future acceptance target.

---

## 2. Baseline Architecture & Connector Inventory

SyncPricer currently provides hardened adapters for standard platforms:
- Shopify: Direct GraphQL Admin API connector.
- WooCommerce: REST v3 API connector.
- Custom Website First Assessment: Hardcoded bespoke REST endpoints (`POST /api/syncpricer/products/batch`, `POST /api/syncpricer/prices`).

### Architectural Evolution in Phase 3.3:
Phase 3.3 establishes merchant-configurable HTTP endpoints, safe URL parameter templating, declarative JSON AST outbound payload templates, response envelope extraction, and deterministic pagination traversal. This eliminates hardcoded upstream schemas and enables multi-tenant custom storefront integration without bespoke application modifications. Custom ecommerce website compatibility is the central priority; Shopify and WooCommerce remain optional secondary connectors.

---

## 3. Network Boundary & SSRF Defense Architecture

### 3.1 Strict Node.js DNS Typing Contract
Custom DNS resolution satisfies `net.LookupFunction` using `@types/node@22.20.5`:
```typescript
import type * as dns from 'node:dns';
import type * as net from 'node:net';

export type CustomLookupFunction = (
    hostname: string,
    options: dns.LookupOptions,
    callback: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void
) => void;
```
- `options.all === true`: Returns `dns.LookupAddress[]`, family omitted.
- `options.all !== true`: Returns single `address: string` and `family: number` ($4$ or $6$).
- `net.isIP(ip)`: Returns $0$ (invalid), $4$ (IPv4), or $6$ (IPv6).

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
SSRF validation rejects all reserved, private, internal, multicast, and loopback ranges:
- **IPv4:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`.
- **IPv6:** `::/128`, `::1/128`, `::ffff:0:0/96`, `64:ff9b::/96`, `100::/64`, `2001::/23`, `2001:db8::/32`, `2002::/16`, `fc00::/7`, `fe80::/10`, `ff00::/8`.

### 3.3 IPv6 Translation Prefix Handling (RFC 6052 / RFC 8215)
- **Standard Well-Known Prefix (WKP):** `64:ff9b::/96`. The embedded IPv4 occupies the trailing 32 bits (bytes 12–15).
- **Local Prefixes (NSP):** Prefixes `/32`, `/40`, `/48`, `/56`, `/64` require variable bit offsets and byte-skipping over bits 64–71 (reserved null bytes).
- **Deterministic Security Policy:** SyncPricer strictly validates RFC 6052 Well-Known Prefix (`64:ff9b::/96`) and RFC 8215 Local Well-Known Prefix (`64:ff9b:1::/48`). Any non-standard prefix that cannot be mapped deterministically to a verified public IPv4 address fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.
- **Byte-Level Verification Fixture:**
  RFC 8215 fixture `64:ff9b:1::a00:1` translates to bytes `[10, 0, 0, 1]` (`10.0.0.1`, RFC 1918 private). The SSRF validator extracts the underlying IPv4 address and strictly rejects it.

### 3.4 Canonical IPv4 Parsing & Mixed DNS Answer Policy
- **Canonical Dotted-Decimal Only:** Non-canonical IPv4 representations (octal `0177.0.0.1`, hex `0x7f000001`, integer `2130706433`, leading zeros `127.000.000.001`) are rejected with `INVALID_IP_FORMAT`.
- **Mixed DNS Rejection Policy:** When DNS returns multiple IP addresses (A or AAAA), if **any single IP** falls into a prohibited range, the **entire resolution is rejected** with `DNS_PROHIBITED_IP_DETECTED`.

### 3.5 Comprehensive Outbound HTTP Redirect Matrix & Body Semantics (Correction A)

HTTP status codes (301, 302, 303, 307, 308) across all supported request methods (GET, HEAD, POST, PUT, PATCH, DELETE) are governed by an explicit, unambiguous security matrix:

| Request Method | Request Body Presence | Status 301 (Moved Permanently) | Status 302 (Found) | Status 303 (See Other) | Status 307 (Temporary Redirect) | Status 308 (Permanent Redirect) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **GET** | None / Disallowed | Follow as GET; same-origin certs kept, cross-origin stripped | Follow as GET; same-origin certs kept, cross-origin stripped | Follow as GET; same-origin certs kept, cross-origin stripped | Follow as GET; same-origin certs kept, cross-origin stripped | Follow as GET; same-origin certs kept, cross-origin stripped |
| **HEAD** | None / Disallowed | Follow as HEAD; preserve method; no body | Follow as HEAD; preserve method; no body | Follow as HEAD; **preserve HEAD** (never convert HEAD to GET) | Follow as HEAD; preserve method; no body | Follow as HEAD; preserve method; no body |
| **POST** | Buffered Body ($le 4$ MB) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; **body discarded**; cross-origin stripped | Follow as POST; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) | Follow as POST; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) |
| **POST** | Bodyless (0 bytes) | Follow as GET; body none | Follow as GET; body none | Follow as GET; body none | Follow as POST; body none | Follow as POST; body none |
| **POST** | Stream Body (Readable) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; stream closed/discarded | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` |
| **PUT** | Buffered Body ($le 4$ MB) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; **body discarded**; cross-origin stripped | Follow as PUT; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) | Follow as PUT; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) |
| **PUT** | Stream Body (Readable) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; stream closed/discarded | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` |
| **PATCH** | Buffered Body ($le 4$ MB) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; **body discarded**; cross-origin stripped | Follow as PATCH; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) | Follow as PATCH; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) |
| **PATCH** | Stream Body (Readable) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; stream closed/discarded | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` |
| **DELETE** | Buffered Body ($le 4$ MB) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; **body discarded**; cross-origin stripped | Follow as DELETE; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) | Follow as DELETE; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) |
| **DELETE** | Bodyless (0 bytes) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; body none | Follow as DELETE; body none | Follow as DELETE; body none |

#### Strict Redirect Operational Rules:
1. **No Silent Method Mutation for State-Changing Requests:** PUT, PATCH, and DELETE requests are **never** converted into GET. If an upstream server returns 301 or 302, SyncPricer fails closed with `REDIRECT_METHOD_CONVERSION_PROHIBITED`.
2. **Body Preservation Policy:** In-memory request bodies are preserved and replayed under 307 and 308 **only on same-origin redirects**. Any cross-origin redirect attempting to replay a request body fails closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`.
3. **Non-Replayable Streams:** If a request payload is provided as an unbuffered `Readable` stream, redirecting under 307 or 308 fails closed with `STREAM_BODY_NOT_REPLAYABLE`.
4. **Distinct 303 Handling for HEAD:** When a HEAD request receives a 303 (See Other), the method is preserved as HEAD. It is **never** converted to GET, preventing unintentional full response downloads.
5. **Redirect Count & Loop Prevention:** Maximum 5 redirect hops (`maxRedirects: 5`). Exceeding 5 hops throws `MAX_REDIRECTS_EXCEEDED`. Normalized URLs are tracked in `visitedUrls: Set<string>`; circular hops fail immediately with `REDIRECT_LOOP_DETECTED`.
6. **Per-Hop Re-Validation:** Every hop undergoes fresh URL parsing, DNS resolution, private IP rejection, and physical socket IP pinning.

### 3.6 Concrete Node.js mTLS & TLS Session Isolation Architecture (Correction D)

SyncPricer establishes a concrete Node.js TLS and HTTP client security contract, clearly distinguishing client identity credentials from server certificate trust:

#### 1. Identification of TLS Configuration Elements:
- **Client Identity Credentials (Merchant Identity to Server):**
  - `cert`: PEM string or Buffer containing client certificate chain.
  - `key`: PEM string or Buffer containing client private key.
  - `pfx`: Buffer or string containing PKCS#12 bundle (certificate + private key).
  - `passphrase`: Decryption passphrase for encrypted private keys or PFX bundles.
- **Server Certificate Trust Settings (Verification of Upstream Host):**
  - `ca`: Array of custom Certificate Authority certificates in PEM format.
  - `rejectUnauthorized: true`: Mandatory TLS server certificate verification (never disabled in production).
  - `checkServerIdentity`: Standard or custom hostname verification callback (`tls.checkServerIdentity`).
  - `minVersion: 'TLSv1.2'`: Enforced minimum protocol version.

#### 2. Cross-Origin Redirect Isolation Policy:
- **Default Policy (Outright Rejection):** If a merchant endpoint is configured with client identity credentials (`cert`/`key` or `pfx`), any cross-origin redirect is **REJECTED OUTRIGHT** with `CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`. Client credentials represent authentication to a specific merchant host; sending them to third-party hosts leaks private keys/identities, while dropping them causes upstream authentication failures.
- **Configurable Fallback (Credential Removal):** If explicitly permitted by configuration (`allowCrossOriginMtlsStrip: true`), client identity credentials are completely stripped on cross-origin hops:
  ```typescript
  const nextOptions: https.RequestOptions = {
    ...baseOptions,
    cert: undefined,
    key: undefined,
    pfx: undefined,
    passphrase: undefined,
    // Server trust is preserved:
    ca: baseOptions.ca,
    rejectUnauthorized: true,
    checkServerIdentity: baseOptions.checkServerIdentity
  };
  ```
- **Server Trust Preservation:** Server certificate verification (`rejectUnauthorized: true`, `ca`) is **never removed or weakened** during any redirect hop.
- **HTTPS to HTTP Downgrade Prohibited:** Any redirect from `https:` to `http:` is strictly rejected with `INSECURE_REDIRECT_DOWNGRADE_PROHIBITED`.

#### 3. TLS Session Reuse & Session Ticket Isolation:
- By default, untrusted merchant endpoints disable socket keep-alive (`agent: false`, `Connection: close`).
- If connection pooling is enabled, pool keys are isolated strictly by origin tuple:
  `poolKey = `${protocol}//${hostname}:${port}:${pinnedIp}:${storeId}``.
- **TLS Session Ticket Isolation:** To prevent session ticket reuse across distinct hosts, custom `https.Agent` instances enforce `maxCachedSessions: 0` or create separate agent pools per origin, ensuring session tickets negotiated with Origin A are never presented to Origin B.

### 3.7 Universal HTTPS Enforcement Across Environments
- Merchant-configured endpoints must use `https:` across **ALL environments** (Production, Staging, Preview, Development, Unknown).
- Plaintext `http:` URLs are rejected at configuration time with `INSECURE_HTTP_SCHEME_PROHIBITED`.
- **Loopback Test Exception:** Controlled local test servers on loopback (`127.0.0.1` / `::1`) are permitted only when `process.env.NODE_ENV === 'test'`, `allowInsecureTestLoopback: true`, and the destination IP resolves to loopback.

---

## 4. Pure AST Outbound Payload Template Engine

- Token stream $\rightarrow$ AST nodes $\rightarrow$ deterministic evaluator. Zero `eval()`, `new Function()`, or `vm` usage.
- **Execution Budget:**
  - Maximum AST node visits: 1,000.
  - Maximum loop iterations: 250.
  - Maximum AST depth: 5 levels.
  - Maximum serialized UTF-8 bytes: 64 KB.
  - Maximum filter invocations: 20.
  - Budget overflow throws `EXECUTION_BUDGET_EXCEEDED`.
- **Prototype Pollution Defense:** Evaluates within null-prototype objects (`Object.create(null)`). Injections via `__proto__`, `constructor`, `prototype` fail with `PROTOTYPE_POLLUTION_DETECTED`.

---

## 5. Secret Vault Cryptographic Contract, AAD Context Binding & Distributed Accounting

### 5.1 AES-256-GCM Canonical AAD Serialization & Language-Independent Vectors (Correction B)

#### 1. TypeScript Function Signature & Null Semantics:
In SyncPricer's multi-tenant architecture:
- `tenantId: string` is strictly non-nullable (every secret belongs to a tenant).
- `storeId: string | null` is nullable (null represents tenant-level shared secrets; non-null represents store-scoped secrets).
- `envelopeVersion: string` (e.g. `'v1'`).
- `keyVersion: number` (positive integer $\ge 1$).
- `secretType: string` (e.g. `'api_key'`, `'bearer_token'`, `'webhook_secret'`).

```typescript
export interface SecretAADParameters {
  envelopeVersion: string;
  keyVersion: number;
  tenantId: string;
  storeId: string | null;
  secretType: string;
}

export function createSecretAAD(
  envelopeVersion: string,
  keyVersion: number,
  tenantId: string,
  storeId: string | null,
  secretType: string
): Buffer;

export function parseSecretAAD(buf: Buffer): SecretAADParameters;
```

#### 2. Canonical Serialization Contract:
Each field is serialized as `<len>:<bytes>` using UTF-8 byte lengths. A null field is unambiguously represented as `-1` (with 0 bytes of content). Fields are joined with a colon (`:`):
```
AADv1:<eLen>:<envelopeVersion>:<kLen>:<keyVersion>:<tLen>:<tenantId>:<sLen>:<storeId>:<stLen>:<secretType>
```
- When `storeId` is null: `<sLen>` is `-1`, serialized as `...:<tLen>:<tenantId>:-1:<stLen>:<secretType>`.
- Length prefixes MUST count UTF-8 bytes using `Buffer.byteLength(val, 'utf8')`, never string `.length`.
- All security-sensitive identity values originate strictly from trusted server-side database session state, never untrusted client payloads.
- Ciphertext authentication failure throws `CIPHERTEXT_AUTHENTICATION_FAILED`.

#### 3. Four Language-Independent Test Vectors:
- **Vector 1 (Standard API Key):**
  - Canonical String: `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key`
  - Serialized Length: 104 UTF-8 bytes
  - Hex: `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a373a6170695f6b6579`
  - SHA-256: `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60`

- **Vector 2 (Bearer Token):**
  - Canonical String: `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token`
  - Serialized Length: 110 UTF-8 bytes
  - Hex: `41414476313a323a76313a313a323a33363a65346561616166322d643134322d313165312d623365342d3038303032373632306364643a33363a66383164346661652d376465632d313164302d613736352d3030613063393165366266363a31323a6265617265725f746f6b656e`
  - SHA-256: `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066`

- **Vector 3 (Tenant-Scoped Secret with Null storeId):**
  - Canonical String: `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:-1:14:webhook_secret`
  - Serialized Length: 75 UTF-8 bytes
  - Hex: `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a2d313a31343a776562686f6f6b5f736563726574`
  - SHA-256: `3928d9b979446a152d9e4972a1f1a148221dab2b1f5e3eaec162f6eb9979aecd`

- **Vector 4 (Multibyte UTF-8 Unicode Secret Type):**
  - Canonical String: `AADv1:2:v1:1:3:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:19:clé_d’accès_€`
  - Serialized Length: 117 UTF-8 bytes
  - Hex: `41414476313a323a76313a313a333a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a31393a636cc3a95f64e28099616363c3a8735fe282ac`
  - SHA-256: `2b8ce5f621ed143b61f9f26fe691f07c1f37b10d77c3e30cc53f2672ac0be137`

### 5.2 Atomic Distributed Encryption Usage Accounting Protocol
- **Central Counter Table:** `key_encryption_counters` (`key_version`, `counter`, `max_operations`).
- **Atomic Reservation Query:**
  ```sql
  UPDATE key_encryption_counters
  SET counter = counter + $1, updated_at = NOW()
  WHERE key_version = $2 AND counter + $1 <= max_operations
  RETURNING counter;
  ```
- Enforces defensive $2^{20}$ ($1,048,576$) operation ceiling under NIST SP 800-38D across multi-node worker fleets, resilient against crashes and restarts.

### 5.3 Query Parameter Secrets
- `allowQueryParameterCredentials: false` strictly by default.

---

## 6. Comprehensive PostgreSQL Security Model & Persistence Parity

### 6.1 Scope of Database Encryption
- **Encrypted Secrets (AES-256-GCM at rest):** API keys, basic auth passwords, OAuth access tokens, bearer tokens, webhook signature secrets.
- **Plaintext Operational Metadata:** Endpoint URLs, HTTP methods, non-sensitive headers, timeouts, retry configurations, response envelope JSON paths, pagination schemas, template strings.
- **Sensitive Metadata Protected via RLS:** Tenant ownership, store capabilities, activation status, configuration revision history, error logs, and audit entries.

### 6.2 PostgreSQL Row-Level Security Permissive & Restrictive Policy Composition
Under PostgreSQL Chapter 40.5, restrictive policies do not grant access alone; they narrow permissive access via `AND` (`permissive AND restrictive`). Both tables define dual policies:
1. **Base Permissive Policy:** Grants tenant-scoped access (`PERMISSIVE`).
2. **Restrictive Security Guardrail:** Ensures no future permissive policy can widen tenant access (`AS RESTRICTIVE`).

```sql
ALTER TABLE store_endpoint_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_endpoint_configurations FORCE ROW LEVEL SECURITY;

CREATE POLICY store_endpoint_tenant_isolation_permissive ON store_endpoint_configurations
    AS PERMISSIVE FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY store_endpoint_tenant_isolation_restrictive ON store_endpoint_configurations
    AS RESTRICTIVE FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

### 6.3 Administrative Retention Purge Mechanism Under FORCE RLS (Correction C)

Under PostgreSQL, `FORCE ROW LEVEL SECURITY` forces policies on table owners as well as ordinary users. Table ownership alone does **not** bypass FORCE RLS.

To perform authorized statutory retention purges without granting dangerous global bypasses:
1. **Application Role (`syncpricer_app`):** Possesses `NOBYPASSRLS`. Ordinary operations are strictly tenant-isolated. Zero purge permissions.
2. **Dedicated Purge Role (`syncpricer_retention_worker`):** Dedicated background worker role. Possesses `NOBYPASSRLS` and NO direct `DELETE` permission on `audit_logs`!
3. **Controlled `SECURITY DEFINER` Purge Function:**
   Owned by schema owner `syncpricer_admin`, with execution granted exclusively to `syncpricer_retention_worker`:
   ```sql
   CREATE TABLE admin_purge_audit_trail (
       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       executed_by NAME NOT NULL DEFAULT CURRENT_USER,
       retention_cutoff TIMESTAMPTZ NOT NULL,
       rows_purged INT NOT NULL,
       batch_duration_ms INT NOT NULL
   );

   CREATE OR REPLACE FUNCTION purge_expired_audit_logs(
       p_batch_size INT,
       p_retention_cutoff TIMESTAMPTZ
   ) RETURNS INT
   LANGUAGE plpgsql
   SECURITY DEFINER
   SET search_path = pg_catalog, public
   AS $$
   DECLARE
       v_deleted_count INT := 0;
       v_start_time TIMESTAMPTZ := clock_timestamp();
   BEGIN
       -- Guard: Enforce minimum statutory retention window (90 days minimum)
       IF p_retention_cutoff > NOW() - INTERVAL '90 days' THEN
           RAISE EXCEPTION 'INVALID_RETENTION_CUTOFF_TOO_RECENT';
       END IF;

       -- Guard: Clamp batch size to prevent table bloat and lock contention
       p_batch_size := LEAST(GREATEST(p_batch_size, 1), 5000);

       -- Atomic chunked deletion with SKIP LOCKED to avoid deadlock with tenant writes
       WITH expired_batch AS (
           SELECT ctid
           FROM audit_logs
           WHERE created_at < p_retention_cutoff
           LIMIT p_batch_size
           FOR UPDATE SKIP LOCKED
       ),
       deleted_rows AS (
           DELETE FROM audit_logs
           WHERE ctid IN (SELECT ctid FROM expired_batch)
           RETURNING 1
       )
       SELECT COUNT(*) INTO v_deleted_count FROM deleted_rows;

       -- Log purge execution
       INSERT INTO admin_purge_audit_trail (
           retention_cutoff, rows_purged, batch_duration_ms
       ) VALUES (
           p_retention_cutoff, v_deleted_count,
           (EXTRACT(EPOCH FROM (clock_timestamp() - v_start_time)) * 1000)::INT
       );

       RETURN v_deleted_count;
   END;
   $$;

   REVOKE EXECUTE ON FUNCTION purge_expired_audit_logs(INT, TIMESTAMPTZ) FROM PUBLIC;
   REVOKE EXECUTE ON FUNCTION purge_expired_audit_logs(INT, TIMESTAMPTZ) FROM syncpricer_app;
   GRANT EXECUTE ON FUNCTION purge_expired_audit_logs(INT, TIMESTAMPTZ) TO syncpricer_retention_worker;
   ```
- **Records with Null `store_id` and Retained `tenant_id`:** Handled cleanly because retention eligibility is evaluated strictly on `created_at < p_retention_cutoff`, respecting corporate statutory data retention rules regardless of store deletion status.
- **Ordinary Isolation Preserved:** The application role cannot execute this function, cannot bypass RLS, and remains strictly locked to its tenant session.

### 6.4 Database Client Connection Disposal Contract
- Standard `pg-pool` API `client.release(err)` (or `client.release(true)`) is specified to destroy broken connections.
- Dependency verification confirms neither `pg` nor `pg-pool` is currently installed in `package.json` (mock testing libraries `@electric-sql/pglite` and `pg-mem` are present).

### 6.5 Decision A Persistence Alternatives & Security Parity
Dedicated table `store_endpoint_configurations` is **conditional on Owner Approval of Option A.1**. If the Project Owner selects Option A.2 (JSONB column on `stores`), equivalent minimum requirements must be enforced:
1. Atomic optimistic locking (`WHERE version = :expected`).
2. Inherited `FORCE ROW LEVEL SECURITY` on `stores`.
3. AES-256-GCM payload encryption with canonical AAD prior to JSONB insertion.
4. Append-only audit logging in `audit_logs`.

### 6.6 Audit Retention, Key Governance & Privacy Lifecycle
- Technical foreign key `ON DELETE SET NULL (store_id)` preserves technical tenant attribution (`tenant_id NOT NULL`) but does not substitute for corporate retention policy.
- Keyed HMAC tokens remain pseudonymous personal data under CJEU Case C-582/14 (*Breyer*) and GDPR Article 4(5); crypto-shredding alone does not guarantee automatic anonymization without severing all re-identification paths.

---

## 7. Status of Outstanding Owner Decisions

All five architectural items remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:
- **Decision A (Persistence Architecture):** Dedicated table with dual RLS vs JSONB column with optimistic locking. Dedicated table without RLS is **REJECTED AS INSECURE**. *(Status: PENDING OWNER APPROVAL)*
- **Decision B (Max Batch Size for Product Updates):** 100 products per batch (balanced throughput) vs 50 vs 250. *(Status: PENDING OWNER APPROVAL)*
- **Decision C (Pagination Strategy):** Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`) vs cursor-first hierarchy vs mandatory cursor-only standard. *(Status: PENDING OWNER APPROVAL)*
- **Decision D (Individual Push Concurrency):** Strict sequential execution with configurable pacing (`pacingMs: number = 50`) vs unpaced sequential vs bounded concurrency pool ($N = 3$). *(Status: PENDING OWNER APPROVAL)*
- **Decision E (Store Configuration Lifecycle & Audit Retention):** Row-level `ON DELETE CASCADE` on configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs vs configuration soft-deletion (`deleted_at`) vs restrictive deletion (`ON DELETE RESTRICT`). *(Status: PENDING OWNER APPROVAL)*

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
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..12):              71 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..16, CONN-01..12):                                       28 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..20):                                     20 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..14):                                      14 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              143 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 143 = 458 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 143 = 476 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 476 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


---


# PART 2: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.9)

# SYNCPRICER: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.9)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-ARCH-PHASE-3-3-REV6.9`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** ARCHITECTURAL DESIGN SPECIFICATION — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** **NOT GRANTED**  

---

## 1. Architectural Vision & Scope

Phase 3.3 delivers the technical foundation for merchant-configurable HTTP endpoints, safe URL templating, outbound payload templating via a pure AST evaluator, response envelope extraction, robust pagination handling, and complete tenant isolation. This empowers custom ecommerce merchants to integrate existing storefronts without bespoke code changes in SyncPricer. Custom ecommerce compatibility is the architectural center; Shopify and WooCommerce remain optional secondary connectors.

### 1.1 Non-Negotiable Engineering Guardrails
1. **Zero Implementation Mode:** Strictly documentation, architectural planning, and specification reconciliation. Zero code modifications, database migrations, or dependencies are introduced in this phase.
2. **Reference Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly off-limits and remains 100% clean (`git status --short` confirms 0 modifications).
3. **Reported Baseline Preservation:** 333 existing runner tests across 19 describe suites are recorded as verified passing in the baseline repository state with zero regressions.
4. **Separation of Evidence vs Future Targets:**
   - Historical baseline runner tests: 333 (passing).
   - Planned Phase 3.3 leaf tests: 143 across 11 files (planned target).
   - Tests actually implemented in Phase 3.3: 0 (ZERO).
   - Tests actually executed in Phase 3.3: 0 (ZERO).
   - Tests passed in Phase 3.3: 0 (ZERO).
   - Projected post-implementation runner tests: $\ge 476$ ($333 \text{ baseline} + 143 \text{ planned} = 476$). The 476 figure is an unreached future acceptance target.

---

## 2. Core Architectural Principles & Boundaries

- **Zero External Dependencies:** Implemented entirely using Node.js built-in modules (`node:crypto`, `node:url`, `node:net`, `node:dns`, `node:https`), existing `re2`, and existing project utilities.
- **Pure AST Evaluation with Enforceable Budget:** Template resolution strictly forbids JavaScript code evaluation (`eval`, `Function`, `vm`). Dynamic templates are parsed into a deterministic Abstract Syntax Tree (AST) evaluated under an enforceable execution budget (max node visits, loop iterations, recursion depth, filter operations, and serialized UTF-8 buffer size).
- **Financial Confidentiality:** Outbound templates have access only to the 15-field Storefront DTO allowlist. Prohibited internal keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively scrubbed.
- **Strict Network Boundary:** All outbound traffic undergoes strict IP validation, DNS rebinding mitigation, physical socket IP pinning, anti-SSRF protections, universal HTTPS enforcement across all environments, and per-hop redirect security with credential stripping.
- **Tenant Isolation:** Multi-tenancy is enforced at the database engine level via PostgreSQL Row-Level Security (RLS) with explicit `USING` and `WITH CHECK` clauses defined `AS RESTRICTIVE` across both configuration and audit tables, `FORCE ROW LEVEL SECURITY`, `NOBYPASSRLS` roles, and connection pool lifecycle hygiene.

---

## 3. Network Transport, SSRF & Physical Socket IP Pinning

### 3.1 Strict Node.js DNS Typing Contract
In `@types/node@22.20.5`, `net.LookupFunction` accepts `options: dns.LookupOptions` and callback `(err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void`.
```typescript
import type * as dns from 'node:dns';
import type * as net from 'node:net';

export type CustomLookupFunction = (
    hostname: string,
    options: dns.LookupOptions,
    callback: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void
) => void;
```
- `options.all === true`: Invokes callback with `address: dns.LookupAddress[]` (array of objects with `address` and `family`); third argument `family` is omitted/undefined.
- `options.all !== true`: Invokes callback with single string `address: string` and numeric `family: number` ($4$ or $6$).
- `net.isIP(ip)`: Returns $0$ (invalid), $4$ (IPv4), or $6$ (IPv6).

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
SSRF validation covers all reserved, private, internal, multicast, and loopback ranges:
- **IPv4:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`.
- **IPv6:** `::/128`, `::1/128`, `::ffff:0:0/96`, `64:ff9b::/96`, `100::/64`, `2001::/23`, `2001:db8::/32`, `2002::/16`, `fc00::/7`, `fe80::/10`, `ff00::/8`.

### 3.3 Exact IPv4 Extraction from IPv6 Translation Prefixes (RFC 6052 / RFC 8215)
- Standard Well-Known Prefix (WKP): `64:ff9b::/96` (embedded IPv4 in trailing 32 bits, bytes 12–15).
- Local Well-Known Prefix: RFC 8215 `64:ff9b:1::/48`. The embedded IPv4 occupies bits 48–63 (bytes 6–7) and 72–87 (bytes 9–10), skipping bits 64–71 (byte 8, reserved null).
- **Deterministic Policy:** Supported standard prefixes (`64:ff9b::/96` and `64:ff9b:1::/48`) extract the embedded IPv4 address and validate it against the RFC 6890 registry. Any translation prefix not explicitly implemented fails closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.
- **RFC 8215 Fixture:** `64:ff9b:1::a00:1` translates to bytes `[10, 0, 0, 1]` (`10.0.0.1`, RFC 1918 private) and is strictly rejected.

### 3.4 Strict Canonical IPv4 Parsing & Rejection of Alternate Numeric Formats
Only canonical dotted-decimal IPv4 (four base-10 octets 0–255, no leading zeros) is accepted. Octal (`0177.0.0.1`), hex (`0x7f.0.0.1`), integer (`2130706433`), and dotted leading zeros (`127.000.000.001`) fail with `INVALID_IP_FORMAT`.

### 3.5 Deterministic Policy for Mixed DNS Answers
When DNS resolution returns multiple records (A or AAAA), if **any single address** belongs to a prohibited range, the **entire resolution is rejected** with `DNS_PROHIBITED_IP_DETECTED`. No fallback or filtering to remaining addresses is permitted.

### 3.6 Outbound HTTP Redirect Matrix, Body Semantics & Loop Defense (Correction A)

HTTP status codes (301, 302, 303, 307, 308) across all supported request methods (GET, HEAD, POST, PUT, PATCH, DELETE) are governed by an explicit security matrix:

| Request Method | Request Body Presence | Status 301 (Moved Permanently) | Status 302 (Found) | Status 303 (See Other) | Status 307 (Temporary Redirect) | Status 308 (Permanent Redirect) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **GET** | None | Follow as GET; same-origin certs kept, cross-origin stripped | Follow as GET; same-origin certs kept, cross-origin stripped | Follow as GET; same-origin certs kept, cross-origin stripped | Follow as GET; same-origin certs kept, cross-origin stripped | Follow as GET; same-origin certs kept, cross-origin stripped |
| **HEAD** | None | Follow as HEAD; preserve method; no body | Follow as HEAD; preserve method; no body | Follow as HEAD; **preserve HEAD** (never convert HEAD to GET) | Follow as HEAD; preserve method; no body | Follow as HEAD; preserve method; no body |
| **POST** | Buffered Body ($le 4$ MB) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; **body discarded**; cross-origin stripped | Follow as POST; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) | Follow as POST; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) |
| **POST** | Bodyless (0 bytes) | Follow as GET; body none | Follow as GET; body none | Follow as GET; body none | Follow as POST; body none | Follow as POST; body none |
| **POST** | Stream Body (Readable) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; stream closed/discarded | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` |
| **PUT** | Buffered Body ($le 4$ MB) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; **body discarded**; cross-origin stripped | Follow as PUT; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) | Follow as PUT; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) |
| **PUT** | Stream Body (Readable) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; stream closed/discarded | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` |
| **PATCH** | Buffered Body ($le 4$ MB) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; **body discarded**; cross-origin stripped | Follow as PATCH; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) | Follow as PATCH; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) |
| **PATCH** | Stream Body (Readable) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; stream closed/discarded | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` | **REJECT:** `STREAM_BODY_NOT_REPLAYABLE` |
| **DELETE** | Buffered Body ($le 4$ MB) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; **body discarded**; cross-origin stripped | Follow as DELETE; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) | Follow as DELETE; same-origin: body replayed; cross-origin: **REJECT** (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`) |
| **DELETE** | Bodyless (0 bytes) | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | **REJECT:** `REDIRECT_METHOD_CONVERSION_PROHIBITED` | Follow as GET; body none | Follow as DELETE; body none | Follow as DELETE; body none |

#### Security Constraints:
1. **No Silent Method Conversion for State-Changing Requests:** PUT, PATCH, and DELETE requests are **never** converted into GET. If an upstream server returns 301 or 302, SyncPricer fails closed with `REDIRECT_METHOD_CONVERSION_PROHIBITED`.
2. **Body Preservation Policy:** In-memory request bodies are preserved and replayed under 307 and 308 **only on same-origin redirects**. Any cross-origin redirect attempting to replay a request body fails closed with `CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`.
3. **Non-Replayable Streams:** If a request payload is provided as an unbuffered `Readable` stream, redirecting under 307 or 308 fails closed with `STREAM_BODY_NOT_REPLAYABLE`.
4. **Distinct 303 Handling for HEAD:** When a HEAD request receives a 303 (See Other), the method is preserved as HEAD. It is **never** converted to GET, preventing unintentional full response downloads.
5. **Redirect Count & Loop Prevention:** Maximum 5 redirect hops (`maxRedirects: 5`). Exceeding 5 hops throws `MAX_REDIRECTS_EXCEEDED`. Normalized URLs are tracked in `visitedUrls: Set<string>`; circular hops fail immediately with `REDIRECT_LOOP_DETECTED`.
6. **Per-Hop Re-Validation:** Every hop undergoes fresh URL parsing, DNS resolution, private IP rejection, and physical socket IP pinning.
7. **Exhaustive Credential Stripping on Cross-Origin:** When crossing origin boundaries:
   - `Authorization`
   - `Proxy-Authorization`
   - `Cookie`
   - Configured custom auth headers (`X-API-Key`, `X-Shopify-Access-Token`, `X-Merchant-Secret`, `ApiKey`)
   - Query parameter credentials
   - Client identity certificates (`cert`, `key`, `pfx`, `passphrase`)
   Credentials stripped at hop 1 remain stripped across all subsequent hops and are **never restored**, even if redirecting back to the originating origin ($A \rightarrow B \rightarrow A$).

### 3.7 Concrete Node.js mTLS & TLS Session Isolation Architecture (Correction D)

SyncPricer establishes a concrete Node.js TLS and HTTP client security contract, clearly distinguishing client identity credentials from server certificate trust:

#### 1. Identification of TLS Configuration Elements:
- **Client Identity Credentials (Merchant Identity to Server):**
  - `cert`: PEM string or Buffer containing client certificate chain.
  - `key`: PEM string or Buffer containing client private key.
  - `pfx`: Buffer or string containing PKCS#12 bundle (certificate + private key).
  - `passphrase`: Decryption passphrase for encrypted private keys or PFX bundles.
- **Server Certificate Trust Settings (Verification of Upstream Host):**
  - `ca`: Array of custom Certificate Authority certificates in PEM format.
  - `rejectUnauthorized: true`: Mandatory TLS server certificate verification (never disabled in production).
  - `checkServerIdentity`: Standard or custom hostname verification callback (`tls.checkServerIdentity`).
  - `minVersion: 'TLSv1.2'`: Enforced minimum protocol version.

#### 2. Cross-Origin Redirect Isolation Policy:
- **Default Policy (Outright Rejection):** If a merchant endpoint is configured with client identity credentials (`cert`/`key` or `pfx`), any cross-origin redirect is **REJECTED OUTRIGHT** with `CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`. Client credentials represent authentication to a specific merchant host; sending them to third-party hosts leaks private keys/identities, while dropping them causes upstream authentication failures.
- **Configurable Fallback (Credential Removal):** If explicitly permitted by configuration (`allowCrossOriginMtlsStrip: true`), client identity credentials are completely stripped on cross-origin hops:
  ```typescript
  const nextOptions: https.RequestOptions = {
    ...baseOptions,
    cert: undefined,
    key: undefined,
    pfx: undefined,
    passphrase: undefined,
    // Server trust is preserved:
    ca: baseOptions.ca,
    rejectUnauthorized: true,
    checkServerIdentity: baseOptions.checkServerIdentity
  };
  ```
- **Server Trust Preservation:** Server certificate verification (`rejectUnauthorized: true`, `ca`) is **never removed or weakened** during any redirect hop.
- **HTTPS to HTTP Downgrade Prohibited:** Any redirect from `https:` to `http:` is strictly rejected with `INSECURE_REDIRECT_DOWNGRADE_PROHIBITED`.

#### 3. TLS Session Reuse & Session Ticket Isolation:
- By default, untrusted merchant endpoints disable socket keep-alive (`agent: false`, `Connection: close`).
- If connection pooling is enabled, pool keys are isolated strictly by origin tuple:
  `poolKey = `${protocol}//${hostname}:${port}:${pinnedIp}:${storeId}``.
- **TLS Session Ticket Isolation:** To prevent session ticket reuse across distinct hosts, custom `https.Agent` instances enforce `maxCachedSessions: 0` or create separate agent pools per origin, ensuring session tickets negotiated with Origin A are never presented to Origin B.

### 3.8 Universal HTTPS Enforcement Across All Environments vs Isolated Test Fixtures
- All merchant-configured outbound endpoints must use `https:` across **ALL environments** (Production, Staging, Preview, Development, Unknown).
- Scheme `http:` is strictly rejected with `INSECURE_HTTP_SCHEME_PROHIBITED`.
- **Loopback Test Exception:** Controlled local test servers running on loopback (`127.0.0.1` / `::1`) are permitted only when `process.env.NODE_ENV === 'test'`, `allowInsecureTestLoopback: true`, and the destination IP resolves strictly to loopback.

### 3.9 Precise HTTP Timeout and Request Deadline Contract
- Connection Timeout: 5,000ms (`CONNECT_TIMEOUT`).
- Response Timeout (TTFB): 15,000ms (`RESPONSE_TIMEOUT`).
- Idle Timeout: 30,000ms (`IDLE_TIMEOUT`).
- Total Request Deadline: 60,000ms (`TOTAL_DEADLINE_EXCEEDED`).

### 3.10 Technical Payload & Streaming Response Buffer Limits
- Item payload: $\le 65,536$ serialized UTF-8 bytes (64 KB).
- Batch payload: $\le 4,194,304$ serialized UTF-8 bytes (4 MB).
- Streaming response body: $\le 10,485,760$ UTF-8 bytes (10 MB).
- Page size ceiling: 250 records per page (default 100).

---

## 4. URL Template Resolver & Declarative AST Payload Engine

### 4.1 URL Template Resolver & Secret Substitution
- Path segments parameterized via `{sku}`, `{productId}`. Values are encoded using RFC 3986 `encodeURIComponent()`. Path traversal sequences (`../`, `..\`, null bytes) fail with `PATH_TRAVERSAL_DETECTED`.

### 4.2 Pure AST Outbound Payload Template Engine with Execution Budget
- Tokenizer $\rightarrow$ AST Parser $\rightarrow$ Evaluator.
- Execution limits: 1,000 AST node visits, 250 loop iterations, depth 5, 20 filter invocations, 64 KB output.
- Bounded RE2 regex only. Null prototype objects. Prototype pollution throws `PROTOTYPE_POLLUTION_DETECTED`.

---

## 5. Secret Vault Cryptographic Contract, Nonce Lifecycle & Multi-Boundary Redaction

### 5.1 AES-256-GCM Nonce Management, Canonical AAD Context Binding & Key Lifecycle Contract (Correction B)

#### 1. TypeScript Interface & Function Signatures:
```typescript
export interface SecretAADParameters {
  envelopeVersion: string;
  keyVersion: number;
  tenantId: string;
  storeId: string | null;
  secretType: string;
}

export function createSecretAAD(
  envelopeVersion: string,
  keyVersion: number,
  tenantId: string,
  storeId: string | null,
  secretType: string
): Buffer;

export function parseSecretAAD(buf: Buffer): SecretAADParameters;
```
- `tenantId`: Non-nullable UUID string.
- `storeId`: Nullable UUID string (`null` for tenant-scoped secrets, string for store-scoped secrets).

#### 2. Canonical Serialization Contract:
Format:
```
AADv1:<eLen>:<envelopeVersion>:<kLen>:<keyVersion>:<tLen>:<tenantId>:<sLen>:<storeId>:<stLen>:<secretType>
```
- Length prefixes MUST use `Buffer.byteLength(val, 'utf8')`, never string `.length`.
- Null values (such as a null `storeId`) are serialized with a length prefix of `-1` and 0 content bytes, serialized as `...:<tLen>:<tenantId>:-1:<stLen>:<secretType>`.
- All context parameters originate strictly from trusted database state, never untrusted client payloads.
- Ciphertext authentication failure throws `CIPHERTEXT_AUTHENTICATION_FAILED`.

#### 3. Four Language-Independent Test Vectors:
- **Vector 1 (Standard API Key):**
  - Canonical String: `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:7:api_key`
  - Serialized Length: 104 UTF-8 bytes
  - Hex: `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a373a6170695f6b6579`
  - SHA-256: `94a718a79ed3b88ac47db8f734237e2f1229d03a0f1cb40db9d170081e03ea60`

- **Vector 2 (Bearer Token):**
  - Canonical String: `AADv1:2:v1:1:2:36:e4eaaaf2-d142-11e1-b3e4-080027620cdd:36:f81d4fae-7dec-11d0-a765-00a0c91e6bf6:12:bearer_token`
  - Serialized Length: 110 UTF-8 bytes
  - Hex: `41414476313a323a76313a313a323a33363a65346561616166322d643134322d313165312d623365342d3038303032373632306364643a33363a66383164346661652d376465632d313164302d613736352d3030613063393165366266363a31323a6265617265725f746f6b656e`
  - SHA-256: `3d834b6b2b86aaaeb298834a7d25bdae2b4af41fb79f86f5237cefa59356d066`

- **Vector 3 (Tenant-Scoped Secret with Null storeId):**
  - Canonical String: `AADv1:2:v1:1:1:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:-1:14:webhook_secret`
  - Serialized Length: 75 UTF-8 bytes
  - Hex: `41414476313a323a76313a313a313a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a2d313a31343a776562686f6f6b5f736563726574`
  - SHA-256: `3928d9b979446a152d9e4972a1f1a148221dab2b1f5e3eaec162f6eb9979aecd`

- **Vector 4 (Multibyte UTF-8 Unicode Secret Type):**
  - Canonical String: `AADv1:2:v1:1:3:36:a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11:36:b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22:19:clé_d’accès_€`
  - Serialized Length: 117 UTF-8 bytes
  - Hex: `41414476313a323a76313a313a333a33363a61306565626339392d396330622d346566382d626236642d3662623962643338306131313a33363a62316666636430302d306431632d356661392d636337652d3763633063653439316232323a31393a636cc3a95f64e28099616363c3a8735fe282ac`
  - SHA-256: `2b8ce5f621ed143b61f9f26fe691f07c1f37b10d77c3e30cc53f2672ac0be137`

#### 4. Nonce Collision Control & Invocation Limits (NIST SP 800-38D):
- 96-bit random IVs generated via CSPRNG (`crypto.randomBytes(12)`).
- Max $2^{20}$ ($1,048,576$) cumulative encryption operations per Data Encryption Key (DEK).

#### 5. Atomic Distributed Encryption Usage Accounting Protocol:
- Table `key_encryption_counters` (`key_version`, `counter`, `max_operations`).
- Reservation query:
  ```sql
  UPDATE key_encryption_counters
  SET counter = counter + $1, updated_at = NOW()
  WHERE key_version = $2 AND counter + $1 <= max_operations
  RETURNING counter;
  ```
- Crash-resilient tracking across multi-node worker fleets. Exceeding limit throws `ENCRYPTION_KEY_VOLUME_EXCEEDED`.

#### 6. Key Rotation Schedule & Envelope Format:
- Mandatory rotation every 90 days / 365 days maximum.
- Envelope: `v1:${keyVersion}:${ivHex}:${authTagHex}:${ciphertextHex}`.

### 5.2 Multi-Boundary Secret Redaction Contract
- Secret material is redacted across all boundaries: management API responses, debug logs, error messages, APM traces.

### 5.3 Query Parameter Secrets & Telemetry Leakage Governance
- `allowQueryParameterCredentials: false` strictly by default.

---

## 6. Financial Confidentiality & Storefront DTO Constraints

- Outbound payload templates receive ONLY approved Storefront DTO fields via an explicit 15-field allowlist:
  `id`, `sku`, `title`, `description`, `price`, `compareAtPrice`, `currency`, `inventoryQuantity`, `stockStatus`, `barcode`, `weight`, `weightUnit`, `images`, `specifications`, `customFields`.
- **Nested DTO Hardening:** `specifications` and `customFields` are strictly constrained to flat dictionaries of primitive values (`Record<string, string | number | boolean>`). Nested objects and arrays are rejected at configuration time.
- **Financial Key Purge:** Prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively purged at DTO build time.
- **Dry-Run Preview:** Generates resolved URLs and payload bodies in-memory with a verified guarantee of exactly 0 remote HTTP calls dispatched.

---

## 7. Pagination Extraction & Strategy Selection (Provisional)

### 7.1 Pagination Strategy Options (Pending Owner Approval)
- **Option 1 (Provisional Recommendation):** Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`).
- **Option 2:** Cursor-First Hierarchy.
- **Option 3:** Mandatory Cursor-Only Standard.

### 7.2 Ten Deterministic Operational Rules
1. Strategy parameter explicit validation.
2. Max page ceiling: 250 records per page.
3. Empty page termination: page length 0 terminates traversal.
4. Total pages safety limit: max 1,000 pages per sync cycle.
5. Cursor loop detection: duplicate cursor throws `PAGINATION_CYCLE_DETECTED`.
6. Negative offset rejection: offset $< 0$ throws `INVALID_PAGINATION_OFFSET`.
7. Non-numeric page index rejection.
8. Boolean flag false termination.
9. Link header RFC 5988 extraction.
10. Cursor field extraction via SafePathExtractor.

---

## 8. Comprehensive PostgreSQL Security Model, Deletion Interactions & Audit Lifecycle

### 8.1 Scope of Database Encryption, Plaintext Metadata & RLS Protection
- **Encrypted Secrets (AES-256-GCM at rest):** API keys, basic auth passwords, OAuth access tokens, bearer tokens, webhook signature secrets.
- **Plaintext Operational Metadata:** Endpoint URLs, HTTP methods, headers without sensitive auth, timeouts, retry configurations, response envelope JSON paths, pagination schemas, template strings.
- **Sensitive Metadata Protected via RLS:** Tenant ownership, store capabilities, activation status, configuration revision history, error logs, and audit entries.

### 8.2 PostgreSQL Row-Level Security Permissive & Restrictive Policy Composition
Under PostgreSQL Chapter 40.5, restrictive policies do not grant access alone; they narrow permissive access via `AND` (`permissive AND restrictive`). Both tables define dual policies:
1. **Base Permissive Policy:** Grants tenant-scoped access (`PERMISSIVE`).
2. **Restrictive Security Guardrail:** Ensures no future permissive policy can widen tenant access (`AS RESTRICTIVE`).

```sql
ALTER TABLE store_endpoint_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_endpoint_configurations FORCE ROW LEVEL SECURITY;

CREATE POLICY store_endpoint_tenant_isolation_permissive ON store_endpoint_configurations
    AS PERMISSIVE FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY store_endpoint_tenant_isolation_restrictive ON store_endpoint_configurations
    AS RESTRICTIVE FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

### 8.3 Administrative Retention Purge Mechanism Under FORCE RLS (Correction C)

Under PostgreSQL, `FORCE ROW LEVEL SECURITY` forces policies on table owners as well as ordinary users. Table ownership alone does **not** bypass FORCE RLS.

To perform authorized statutory retention purges without granting dangerous global bypasses:
1. **Application Role (`syncpricer_app`):** Possesses `NOBYPASSRLS`. Ordinary operations are strictly tenant-isolated. Zero purge permissions.
2. **Dedicated Purge Role (`syncpricer_retention_worker`):** Dedicated background worker role. Possesses `NOBYPASSRLS` and NO direct `DELETE` permission on `audit_logs`!
3. **Controlled `SECURITY DEFINER` Purge Function:**
   Owned by schema owner `syncpricer_admin`, with execution granted exclusively to `syncpricer_retention_worker`:
   ```sql
   CREATE TABLE admin_purge_audit_trail (
       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       executed_by NAME NOT NULL DEFAULT CURRENT_USER,
       retention_cutoff TIMESTAMPTZ NOT NULL,
       rows_purged INT NOT NULL,
       batch_duration_ms INT NOT NULL
   );

   CREATE OR REPLACE FUNCTION purge_expired_audit_logs(
       p_batch_size INT,
       p_retention_cutoff TIMESTAMPTZ
   ) RETURNS INT
   LANGUAGE plpgsql
   SECURITY DEFINER
   SET search_path = pg_catalog, public
   AS $$
   DECLARE
       v_deleted_count INT := 0;
       v_start_time TIMESTAMPTZ := clock_timestamp();
   BEGIN
       -- Guard: Enforce minimum statutory retention window (90 days minimum)
       IF p_retention_cutoff > NOW() - INTERVAL '90 days' THEN
           RAISE EXCEPTION 'INVALID_RETENTION_CUTOFF_TOO_RECENT';
       END IF;

       -- Guard: Clamp batch size to prevent table bloat and lock contention
       p_batch_size := LEAST(GREATEST(p_batch_size, 1), 5000);

       -- Atomic chunked deletion with SKIP LOCKED to avoid deadlock with tenant writes
       WITH expired_batch AS (
           SELECT ctid
           FROM audit_logs
           WHERE created_at < p_retention_cutoff
           LIMIT p_batch_size
           FOR UPDATE SKIP LOCKED
       ),
       deleted_rows AS (
           DELETE FROM audit_logs
           WHERE ctid IN (SELECT ctid FROM expired_batch)
           RETURNING 1
       )
       SELECT COUNT(*) INTO v_deleted_count FROM deleted_rows;

       -- Log purge execution
       INSERT INTO admin_purge_audit_trail (
           retention_cutoff, rows_purged, batch_duration_ms
       ) VALUES (
           p_retention_cutoff, v_deleted_count,
           (EXTRACT(EPOCH FROM (clock_timestamp() - v_start_time)) * 1000)::INT
       );

       RETURN v_deleted_count;
   END;
   $$;

   REVOKE EXECUTE ON FUNCTION purge_expired_audit_logs(INT, TIMESTAMPTZ) FROM PUBLIC;
   REVOKE EXECUTE ON FUNCTION purge_expired_audit_logs(INT, TIMESTAMPTZ) FROM syncpricer_app;
   GRANT EXECUTE ON FUNCTION purge_expired_audit_logs(INT, TIMESTAMPTZ) TO syncpricer_retention_worker;
   ```
- **Records with Null `store_id` and Retained `tenant_id`:** Handled cleanly because retention eligibility is evaluated strictly on `created_at < p_retention_cutoff`, respecting corporate statutory data retention rules regardless of store deletion status.
- **Ordinary Isolation Preserved:** The application role cannot execute this function, cannot bypass RLS, and remains strictly locked to its tenant session.

### 8.4 Database Roles, Transaction Context & Pool Client Disposal
- **Role Isolation:** Runtime role `syncpricer_app` has `NOBYPASSRLS` and does NOT own tables. Admin role `syncpricer_admin` owns tables.
- **Transaction-Local Parameterized Context:** `SELECT set_config('app.current_tenant_id', $1, true);`. Missing or empty context fails closed (0 rows).
- **Connection Pool Return Lifecycle:** `RESET ALL;` clears session variables while preserving prepared statements.
- **Connection Pool Disposal Contract:** When an unrecoverable protocol error occurs, the connection is destroyed and removed from the pool via the standard `pg-pool` API: `client.release(err)` (or `client.release(true)`). Calling `client.destroy()` is not a standard public API of `pg.PoolClient`.
- **Dependency Verification Limitation:** Inspection of `NEW-SAAS` `package.json` reveals that neither `pg` nor `pg-pool` is currently installed (in-memory mock libraries `@electric-sql/pglite` and `pg-mem` are present for unit testing). This pool disposal contract is established as the mandatory specification for production database client integration.

### 8.5 Decision A Persistence Alternatives & Security Parity
Dedicated table `store_endpoint_configurations` is **conditional on Owner Approval of Option A.1**. If the Project Owner selects Option A.2 (JSONB column on `stores`), equivalent minimum requirements must be enforced:
1. Atomic optimistic locking (`WHERE version = :expected`).
2. Inherited `FORCE ROW LEVEL SECURITY` on `stores`.
3. AES-256-GCM payload encryption with canonical AAD prior to JSONB insertion.
4. Append-only audit logging in `audit_logs`.

### 8.6 Decision A x Decision E Persistence and Deletion Interaction Matrix
- **Option A.1 x Option E.1 (Provisional Recommendation):** Dedicated table with `ON DELETE CASCADE` on configs and `ON DELETE SET NULL (store_id)` on audit logs.
- **Option A.1 x Option E.2:** Soft-deletion (`deleted_at`).
- **Option A.2 x Option E.1:** Store row deleted, JSONB erased, audit log retained with null `store_id`.

### 8.7 Audit Retention, Key Governance & Privacy Lifecycle
- Technical foreign key `ON DELETE SET NULL (store_id)` preserves technical tenant attribution (`tenant_id NOT NULL`) but does not substitute for corporate retention policy.
- Keyed HMAC tokens remain pseudonymous personal data under CJEU Case C-582/14 (*Breyer*) and GDPR Article 4(5); crypto-shredding alone does not guarantee automatic anonymization without severing all re-identification paths.

---

## 9. Formal Architectural Decision Records (ADRs)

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
- **ADR-3.3-12 (Revision 6.9):** Complete HTTP Redirect Method and Body Semantics Matrix (Decided: Rejection of PUT/PATCH/DELETE and POST-with-body conversion on 301/302; HEAD preserved on 303; cross-origin body replay prohibited on 307/308; non-replayable streams fail closed).
- **ADR-3.3-13 (Revision 6.9):** PostgreSQL FORCE RLS Administrative Purge via Least-Privilege SECURITY DEFINER Function (Decided: Dedicated `syncpricer_retention_worker` role executing `purge_expired_audit_logs` with strict retention bounds and chunked skip-locked deletes).
- **ADR-3.3-14 (Revision 6.9):** Concrete Node.js mTLS Credential Isolation & TLS Session Cache Partitioning (Decided: Distinct separation of client credentials from server trust; cross-origin mTLS rejected by default; TLS session ticket cache disabled/isolated per origin).

---

## 10. Owner Decision Register (Section 5)

All five strategic architectural decisions remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:
- **Decision A (Persistence Architecture):** Dedicated table with dual RLS vs JSONB column with optimistic locking. Dedicated table without RLS is **REJECTED AS INSECURE**. *(Status: PENDING OWNER APPROVAL)*
- **Decision B (Max Batch Size for Product Updates):** 100 products per batch (balanced throughput) vs 50 vs 250. *(Status: PENDING OWNER APPROVAL)*
- **Decision C (Pagination Strategy):** Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`) vs cursor-first hierarchy vs mandatory cursor-only standard. *(Status: PENDING OWNER APPROVAL)*
- **Decision D (Individual Push Concurrency):** Strict sequential execution with configurable pacing (`pacingMs: number = 50`) vs unpaced sequential vs bounded concurrency pool ($N = 3$). *(Status: PENDING OWNER APPROVAL)*
- **Decision E (Store Configuration Lifecycle & Audit Retention):** Row-level `ON DELETE CASCADE` on configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs vs configuration soft-deletion (`deleted_at`) vs restrictive deletion (`ON DELETE RESTRICT`). *(Status: PENDING OWNER APPROVAL)*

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
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..12):              71 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..16, CONN-01..12):                                       28 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..20):                                     20 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..14):                                      14 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              143 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 143 = 458 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 143 = 476 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 476 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


---


# PART 3: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.9)

# SYNCPRICER: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.9)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PLAN-PHASE-3-3-REV6.9`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** IMPLEMENTATION SPECIFICATION & WORKFLOW PLAN — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** **NOT GRANTED**  

---

## 1. Executive Summary & Implementation Objectives

This implementation plan defines the modular architecture, sequential delivery roadmap, and verification criteria for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

### 1.1 Non-Negotiable Implementation Constraints
1. **Zero Code Implementation Mode:** This document establishes the technical blueprint. Implementation remains **STRICTLY UNAUTHORIZED** until Project Owner review and formal acceptance.
2. **DEVICE-PRO Read-Only Reference Isolation:** `DEVICE-PRO` is strictly off-limits. Zero interactions with its code, databases, credentials, or runtime.
3. **Reported Baseline Preservation:** 333 existing runner tests across 19 describe suites are recorded as verified passing in the baseline repository state with zero regressions.
4. **Separation of Evidence vs Future Targets:**
   - Historical baseline runner tests: 333 (passing).
   - Planned Phase 3.3 leaf tests: 143 across 11 files (planned target).
   - Tests actually implemented in Phase 3.3: 0 (ZERO).
   - Tests actually executed in Phase 3.3: 0 (ZERO).
   - Tests passed in Phase 3.3: 0 (ZERO).
   - Projected post-implementation runner tests: $\ge 476$ ($333 \text{ baseline} + 143 \text{ planned} = 476$). The 476 figure is an unreached future acceptance target.

---

## 2. File-by-File Inventory & Architectural Placement

### 2.1 New Source Files to be Created (Pending Authorization)
1. `packages/connectors/src/custom/endpoint-config-validator.ts`: Endpoint URL and DTO allowlist validation; universal HTTPS enforcement across all environments.
2. `packages/connectors/src/custom/ssrf-dns-resolver.ts`: RFC 6890 registry checking, RFC 6052/8215 IPv4 translation prefix extraction, canonical dotted-decimal parsing, mixed DNS answer rejection.
3. `packages/connectors/src/custom/pure-ast-template-engine.ts`: Pure JSON AST evaluator with execution budget (visits, loops, depth, UTF-8 buffer limits) and prototype pollution defense.
4. `packages/connectors/src/custom/response-envelope-parser.ts`: JSON response envelope unwrapping and integration with Phase 3.2 SafePathExtractor.
5. `packages/connectors/src/custom/pagination-handler.ts`: Deterministic pagination traversal (cursor, offset, boolean flag, link header).
6. `packages/connectors/src/custom/secret-vault-crypto.ts`: AES-256-GCM encryption at rest, canonical length-prefixed AAD serialization, distributed atomic reservation counter (`key_encryption_counters`).
7. `packages/connectors/src/custom/http-transport.ts`: Comprehensive HTTP redirect matrix, body preservation/discard rules, non-replayable stream defense, loop detection, timeout deadlines.
8. `packages/connectors/src/custom/outbound-security.ts`: Physical socket IP pinning, concrete Node.js mTLS options (`cert`, `key`, `pfx`, `passphrase`), server trust (`ca`) preservation, TLS session ticket cache isolation.
9. `packages/database/src/migrations/004_store_endpoint_configurations.sql`: DDL for dedicated config table (conditional on Decision A.1) or JSONB schema, dual RLS policies (`PERMISSIVE` + `AS RESTRICTIVE`), and `purge_expired_audit_logs` security definer function.
10. `apps/api/src/routes/custom-endpoint-config.ts`: Management API endpoints for merchant configuration, cross-tenant 404 enforcement, audit logging.

### 2.2 Planned Test Suite Files (Exactly 11 Files, 143 Planned Leaf Tests)
1. `tests/unit/custom/endpoint-config-validator.test.ts` — 12 planned leaf tests (`VAL-01..12`)
2. `tests/unit/network/ssrf-dns-resolver.test.ts` — 15 planned leaf tests (`SSRF-01..15`)
3. `tests/unit/template/pure-ast-template-engine.test.ts` — 12 planned leaf tests (`TMPL-01..12`)
4. `tests/unit/custom/response-envelope-parser.test.ts` — 10 planned leaf tests (`RESP-01..10`)
5. `tests/unit/custom/pagination-handler.test.ts` — 10 planned leaf tests (`PAG-01..10`)
6. `tests/unit/security/secret-vault-crypto.test.ts` — 12 planned leaf tests (`SEC-SUB-01..12`)
7. `tests/unit/network/http-transport.test.ts` — 16 planned leaf tests (`HTTP-01..16`)
8. `tests/integration/custom/custom-api-connector.test.ts` — 12 planned leaf tests (`CONN-01..12`)
9. `tests/integration/security/outbound-security.test.ts` — 20 planned leaf tests (`SEC-TCP-01..20`)
10. `tests/integration/database/database-concurrency.test.ts` — 14 planned leaf tests (`DB-CONC-01..14`)
11. `tests/integration/api/management-api-endpoints.test.ts` — 10 planned leaf tests (`API-01..10`)
Total planned leaf tests: **143 tests**.

---

## 3. Test Inventory Modernization & Migration Traceability

SyncPricer standardizes on Pattern 2 (Single-Level Describe Block per File). Each of the 11 test files introduces exactly 1 parent describe block and 0 parent wrappers.
- Baseline Describe Suites: 19
- New Describe Suites: 11
- Projected Post-Implementation Describe Suites: 30
- Projected Post-Implementation Test Files: $28 + 11 = 39$ test files.

---

## 4. Complete 143 Test Identifier Traceability Matrix

| Test Identifier | Category | Test File | Target Module | Acceptance Criteria | Exact Test Assertion & Verification Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **VAL-01** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-02 | Validates well-formed HTTPS URLs with valid port and path. |
| **VAL-02** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-02 | Enforces universal HTTPS rejection of plaintext HTTP schemes across all environments. |
| **VAL-03** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-02 | Rejects unsupported protocols (`ftp:`, `file:`, `gopher:`, `javascript:`). |
| **VAL-04** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-03 | Parameterized test (5 assertions) rejecting path traversal sequences (`../`, `..\`, null bytes). |
| **VAL-05** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-02 | Validates HTTP method allowlist (GET, HEAD, POST, PUT, PATCH, DELETE). |
| **VAL-06** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-02 | Validates timeout and retry bounds (connect 1–10s, response 1–30s, retries 0–3). |
| **VAL-07** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-06 | Validates DTO template keys against 15-field allowlist. |
| **VAL-08** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-06 | Enforces recursive purge of prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`). |
| **VAL-09** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-06 | Rejects nested objects and arrays in `specifications` and `customFields` (flat primitives only). |
| **VAL-10** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-07 | Enforces max payload size limits (64 KB item, 4 MB batch). |
| **VAL-11** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-10 | Validates pagination configuration schema for selected strategy. |
| **VAL-12** | Unit | `endpoint-config-validator.test.ts` | `endpoint-config-validator.ts` | AC-3.3-08 | Validates response envelope configuration and expected status code mapping. |
| **SSRF-01** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv4 loopback addresses (`127.0.0.0/8`). |
| **SSRF-02** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`). |
| **SSRF-03** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv4 link-local and cloud metadata addresses (`169.254.0.0/16`). |
| **SSRF-04** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv4 carrier-grade NAT addresses (`100.64.0.0/10`). |
| **SSRF-05** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv4 broadcast, multicast, and documentation addresses. |
| **SSRF-06** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv4 unspecified address (`0.0.0.0/8`). |
| **SSRF-07** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv6 loopback (`::1/128`) and unspecified (`::/128`). |
| **SSRF-08** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv6 unique local addresses (`fc00::/7`). |
| **SSRF-09** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv6 link-local addresses (`fe80::/10`). |
| **SSRF-10** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv6 documentation and multicast addresses (`2001:db8::/32`, `ff00::/8`). |
| **SSRF-11** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects IPv4-mapped IPv6 addresses embedding private IPv4 (`::ffff:10.0.0.1`, `::ffff:127.0.0.1`). |
| **SSRF-12** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`). |
| **SSRF-13** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects RFC 8215 Local Well-Known Prefix embedding private IPv4 (`64:ff9b:1::a00:1`). |
| **SSRF-14** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects non-canonical IPv4 formats (octal, hex, dword, dotted leading zeros). |
| **SSRF-15** | Unit | `ssrf-dns-resolver.test.ts` | `ssrf-dns-resolver.ts` | AC-3.3-15 | Rejects mixed DNS resolution if any returned IP address belongs to a prohibited range. |
| **TMPL-01** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Evaluates simple variable interpolation (`{{ product.title }}`). |
| **TMPL-02** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Evaluates nested object navigation (`{{ product.specifications.color }}`). |
| **TMPL-03** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Evaluates array indexing and iteration (`{% for img in product.images %}`). |
| **TMPL-04** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Evaluates conditional branching (`{% if product.stockStatus == 'IN_STOCK' %}`). |
| **TMPL-05** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Evaluates supported filter functions (`round`, `upcase`, `downcase`, `strip`, `default`). |
| **TMPL-06** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Enforces maximum AST depth budget (depth $> 5$ throws `EXECUTION_BUDGET_EXCEEDED`). |
| **TMPL-07** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-05 | Defends against prototype pollution (`__proto__`, `constructor`, `prototype`). |
| **TMPL-08** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Enforces maximum node visit budget (nodes $> 1000$ throws `EXECUTION_BUDGET_EXCEEDED`). |
| **TMPL-09** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-07 | Enforces maximum serialized output byte size (64 KB ceiling). |
| **TMPL-10** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-07 | UTF-8 byte counting verification on multi-byte characters. |
| **TMPL-11** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Disallows arbitrary code execution (`eval`, `Function`, `vm` absence verified). |
| **TMPL-12** | Unit | `pure-ast-template-engine.test.ts` | `pure-ast-template-engine.ts` | AC-3.3-04 | Pure AST output produces valid, parseable JSON conforming to declared schema. |
| **RESP-01** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-08 | Extracts data from top-level array response (`[ { ... } ]`). |
| **RESP-02** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-08 | Extracts data from single-key nested envelope (`{ data: [ ... ] }`). |
| **RESP-03** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-08 | Extracts data from deeply nested path (`{ response: { result: { items: [ ... ] } } }`). |
| **RESP-04** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-09 | Integrates with Phase 3.2 SafePathExtractor for field extraction. |
| **RESP-05** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-09 | Handles missing optional fields gracefully with configured defaults. |
| **RESP-06** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-08 | Validates HTTP status code against configured success criteria (e.g., 200, 201). |
| **RESP-07** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-08 | Extracts business error message from error envelope (`{ error: { message: ... } }`). |
| **RESP-08** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-09 | Extracts upstream product identifiers (string, integer, composite). |
| **RESP-09** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-05 | Prototype pollution protection during response object parsing. |
| **RESP-10** | Unit | `response-envelope-parser.test.ts` | `response-envelope-parser.ts` | AC-3.3-22 | Response sanitization and sensitive field redaction in error payloads. |
| **PAG-01** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Traverses cursor-based pagination via JSON response body cursor extraction. |
| **PAG-02** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Traverses cursor-based pagination via RFC 5988 Link header (`rel="next"`). |
| **PAG-03** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Traverses page-number offset pagination (`page=1`, `page=2`, ...). |
| **PAG-04** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Traverses record-offset pagination (`offset=0`, `offset=50`, ...). |
| **PAG-05** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Traverses boolean flag pagination (`has_more === true` / `false`). |
| **PAG-06** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Terminates traversal on empty page (zero items returned). |
| **PAG-07** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Enforces maximum page ceiling (250 items per page limit). |
| **PAG-08** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Enforces total page count safety limit (max 1000 pages per sync cycle). |
| **PAG-09** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Detects pagination cycles / infinite loops (duplicate cursor throws `PAGINATION_CYCLE_DETECTED`). |
| **PAG-10** | Unit | `pagination-handler.test.ts` | `pagination-handler.ts` | AC-3.3-10 | Handles non-numeric or malformed page parameters gracefully without throwing unhandled exceptions. |
| **SEC-SUB-01** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Encrypts secrets using AES-256-GCM with 96-bit random IV and 128-bit auth tag. |
| **SEC-SUB-02** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Decrypts valid ciphertext and verifies plaintext recovery. |
| **SEC-SUB-03** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Binds ciphertext to tenant, store, and secret type using canonical length-prefixed AAD. |
| **SEC-SUB-04** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Decryption fails with `CIPHERTEXT_AUTHENTICATION_FAILED` if AAD does not match record context. |
| **SEC-SUB-05** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Decryption fails if ciphertext or auth tag is tampered with (bit flip). |
| **SEC-SUB-06** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Enforces envelope format parsing (`v1:keyVersion:iv:tag:ciphertext`). |
| **SEC-SUB-07** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Enforces $2^{20}$ encryption operation ceiling per key version via atomic accounting. |
| **SEC-SUB-08** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Verifies language-independent Test Vector 1 (API key, SHA-256 `94a718a7...`). |
| **SEC-SUB-09** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Verifies language-independent Test Vector 3 (null storeId, 75 bytes, SHA-256 `3928d9b9...`). |
| **SEC-SUB-10** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | Verifies language-independent Test Vector 4 (Unicode multibyte UTF-8, 117 bytes, SHA-256 `2b8ce5f6...`). |
| **SEC-SUB-11** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | AAD parser rejects truncated buffers (`TRUNCATED_AAD_BUFFER`) and malformed delimiters. |
| **SEC-SUB-12** | Unit | `secret-vault-crypto.test.ts` | `secret-vault-crypto.ts` | AC-3.3-20 | AAD parser rejects length mismatches, negative lengths, and trailing data (`TRAILING_DATA_IN_AAD`). |
| **HTTP-01** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-21 | Enforces connection timeout (5,000ms deadline). |
| **HTTP-02** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-21 | Enforces response timeout (TTFB 15,000ms deadline). |
| **HTTP-03** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-07 | Enforces streaming response body ceiling (10 MB limit). |
| **HTTP-04** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-07 | Rejects oversized response stream with `RESPONSE_BODY_SIZE_EXCEEDED`. |
| **HTTP-05** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-21 | Enforces total request deadline (60,000ms ceiling). |
| **HTTP-06** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-16 | Disables keep-alive by default (`agent: false`, `Connection: close`). |
| **HTTP-07** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-16 | Pools sockets by isolated origin key when pooling is enabled. |
| **HTTP-08** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Strips sensitive headers and credentials on cross-origin redirects. |
| **HTTP-09** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Re-validates DNS and SSRF on every redirect hop. |
| **HTTP-10** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Prohibits cross-origin body replay under 307/308 (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`). |
| **HTTP-11** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Rejects 301/302 for PUT, PATCH, DELETE and POST-with-body (`REDIRECT_METHOD_CONVERSION_PROHIBITED`). |
| **HTTP-12** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Validates 303 method conversion to GET for body requests, but strictly preserves HEAD as HEAD. |
| **HTTP-13** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Replays buffered bodies under 307/308 on same-origin; fails closed on cross-origin. |
| **HTTP-14** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Rejects non-replayable `Readable` stream bodies under 307/308 (`STREAM_BODY_NOT_REPLAYABLE`). |
| **HTTP-15** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Enforces max 5 redirect hops ceiling (`MAX_REDIRECTS_EXCEEDED`). |
| **HTTP-16** | Integration | `http-transport.test.ts` | `http-transport.ts` | AC-3.3-17 | Detects circular redirect loops via visited URL set (`REDIRECT_LOOP_DETECTED`). |
| **CONN-01** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-14 | Executes full price push lifecycle against mock custom ecommerce storefront. |
| **CONN-02** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-14 | Executes full inventory update lifecycle against mock custom storefront. |
| **CONN-03** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-14 | Executes catalog import via paginated custom endpoint. |
| **CONN-04** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-14 | Verifies Shopify GraphQL Admin API compatibility without regressions. |
| **CONN-05** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-14 | Verifies WooCommerce REST v3 API compatibility without regressions. |
| **CONN-06** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-11 | Fallback Scenario 1: Missing bulk update endpoint falls back to sequential single-item updates. |
| **CONN-07** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-11 | Fallback Scenario 2: Missing price update endpoint falls back to full product PUT. |
| **CONN-08** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-11 | Fallback Scenario 3: Missing inventory endpoint falls back to full product PUT. |
| **CONN-09** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-11 | Fallback Scenario 4: Missing cursor pagination falls back to offset pagination. |
| **CONN-10** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-11 | Fallback Scenario 5: Missing offset pagination falls back to single-page fetch. |
| **CONN-11** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-11 | Fallback Scenario 6: Unrecoverable upstream error logs diagnostic and aborts gracefully. |
| **CONN-12** | Integration | `custom-api-connector.test.ts` | `custom-api-connector.ts` | AC-3.3-12 | Store Capabilities Matrix feature gating disables unsupported operations. |
| **SEC-TCP-01** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-16 | Asserts physical socket connection remoteAddress matches pinned IP. |
| **SEC-TCP-02** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks TCP connection to 127.0.0.1 at socket creation level. |
| **SEC-TCP-03** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks TCP connection to 10.0.0.1 at socket creation level. |
| **SEC-TCP-04** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks TCP connection to 169.254.169.254 (metadata endpoint). |
| **SEC-TCP-05** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks TCP connection to ::1 (IPv6 loopback). |
| **SEC-TCP-06** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks TCP connection to fc00::/7 (IPv6 ULA). |
| **SEC-TCP-07** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks TCP connection to fe80::/10 (IPv6 link-local). |
| **SEC-TCP-08** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks DNS rebinding attempt where second resolution returns private IP. |
| **SEC-TCP-09** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks connection when hostname resolves to mixed public and private IPs. |
| **SEC-TCP-10** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks connection to 0.0.0.0 (all-interfaces alias). |
| **SEC-TCP-11** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks connection to IPv6 :: (unspecified address). |
| **SEC-TCP-12** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks connection to 255.255.255.255 (broadcast address). |
| **SEC-TCP-13** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks connection to RFC 6052 IPv6-translated private IPv4 address. |
| **SEC-TCP-14** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks connection to RFC 8215 IPv6-translated private IPv4 address. |
| **SEC-TCP-15** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-17 | Enforces strict TLS certificate validation (rejects invalid/expired certificates). |
| **SEC-TCP-16** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-15 | Blocks connection to alternate numeric IPv4 representations (octal, hex, dword). |
| **SEC-TCP-17** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-17 | Binds concrete Node.js mTLS credentials (`cert`, `key`, `pfx`, `passphrase`) to initial target origin. |
| **SEC-TCP-18** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-17 | Cross-origin redirect on mTLS connection is strictly rejected (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`). |
| **SEC-TCP-19** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-17 | Strips client identity credentials while preserving server trust (`ca`, `rejectUnauthorized`) under fallback. |
| **SEC-TCP-20** | Integration | `outbound-security.test.ts` | `outbound-security.ts` | AC-3.3-17 | Prohibits TLS session ticket and session identifier reuse across distinct origin tuples. |
| **DB-CONC-01** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | RLS blocks cross-tenant SELECT on endpoint configurations. |
| **DB-CONC-02** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | RLS blocks cross-tenant UPDATE on endpoint configurations. |
| **DB-CONC-03** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | RLS blocks cross-tenant DELETE on endpoint configurations. |
| **DB-CONC-04** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | RLS WITH CHECK blocks cross-tenant INSERT on endpoint configurations. |
| **DB-CONC-05** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Verifies restrictive policy composition (`permissive AND restrictive`). |
| **DB-CONC-06** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Optimistic locking prevents lost updates on concurrent configuration edits. |
| **DB-CONC-07** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Unique active version index enforces at most one active configuration per store. |
| **DB-CONC-08** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Store deletion cascades to configuration table while preserving audit log with null store_id. |
| **DB-CONC-09** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Audit log append-only trigger records configuration creation, update, and deactivation. |
| **DB-CONC-10** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-16 | Connection pool returns clean session state (`RESET ALL`) and destroys bad connections via `client.release(err)`. |
| **DB-CONC-11** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Table owner is subject to `FORCE ROW LEVEL SECURITY`; application role cannot bypass RLS. |
| **DB-CONC-12** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Administrative retention purge function `purge_expired_audit_logs` execution restricted to `syncpricer_retention_worker`. |
| **DB-CONC-13** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Purge function enforces statutory retention cutoff guardrail (rejects cutoffs younger than 90 days). |
| **DB-CONC-14** | Integration | `database-concurrency.test.ts` | `004_store_endpoint_configurations.sql` | AC-3.3-13 | Purge function atomically deletes expired audit rows using chunked skip-locked deletes and records purge audit log. |
| **API-01** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | POST /api/stores/:id/endpoint-config creates valid configuration and returns 201. |
| **API-02** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | Cross-tenant access to another tenant's store returns deterministic 404 (not 403). |
| **API-03** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | GET /api/stores/:id/endpoint-config returns redacted configuration (secrets masked). |
| **API-04** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | PUT /api/stores/:id/endpoint-config creates new version and archives previous version. |
| **API-05** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | DELETE /api/stores/:id/endpoint-config soft-deactivates configuration and records audit entry. |
| **API-06** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | POST /api/stores/:id/endpoint-config/test performs dry-run preview with 0 remote HTTP calls. |
| **API-07** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | Invalid configuration payload returns 400 Bad Request with structured field error array. |
| **API-08** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | Concurrency conflict (stale version on update) returns 409 Conflict. |
| **API-09** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | Rate limiting on test endpoint prevents abuse (max 10 test requests per minute per store). |
| **API-10** | Integration | `management-api-endpoints.test.ts` | `custom-endpoint-config.ts` | AC-3.3-18 | Configuration version history endpoint returns paginated revision audit trail. |

Total Planned Leaf Tests: **143 tests**.

---

## 5. Ten-Step Sequential Implementation Roadmap

1. **Step 1: Outbound Endpoint Configuration Validation & Universal HTTPS Enforcement** (`VAL-01..12`)
2. **Step 2: Strict SSRF & DNS Typing Resolution Engine** (`SSRF-01..15`)
3. **Step 3: Declarative JSON AST Outbound Payload Template Evaluator** (`TMPL-01..12`)
4. **Step 4: Response Envelope Extraction & SafePathExtractor Integration** (`RESP-01..10`)
5. **Step 5: Deterministic Storefront Pagination Traversal** (`PAG-01..10`)
6. **Step 6: AES-256-GCM Secret Vault, Canonical AAD Context Binding & Atomic Accounting** (`SEC-SUB-01..12`)
7. **Step 7: HTTP Transport Engine, Comprehensive Redirect Matrix & Stream Protection** (`HTTP-01..16`)
8. **Step 8: Concrete Node.js mTLS Isolation & Outbound Socket Pinning Engine** (`SEC-TCP-01..20`)
9. **Step 9: PostgreSQL Dual RLS Persistence, Retention Purge Function & Client Hygiene** (`DB-CONC-01..14`)
10. **Step 10: Management API Endpoints, Tenant Boundary Verification & Final Acceptance** (`API-01..10`, `CONN-01..12`)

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
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..12):              71 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..16, CONN-01..12):                                       28 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..20):                                     20 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..14):                                      14 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              143 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 143 = 458 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 143 = 476 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 476 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


---


# PART 4: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.9)

# SYNCPRICER: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.9)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-TEST-PHASE-3-3-REV6.9`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** TESTING SPECIFICATION & ACCEPTANCE CRITERIA — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** **NOT GRANTED**  

---

## 1. Executive Summary & Verification Framework

This document establishes the formal acceptance criteria, test execution catalog, test traceability matrix, and verification framework for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

### 1.1 Mandatory Verification Standards
1. **Zero Implementation Mode:** Strictly documentation, architectural planning, and verification specification. No code, migrations, tests, dependencies, commits, or deployments are authorized in Phase 3.3.
2. **DEVICE-PRO Read-Only Reference Isolation:** `DEVICE-PRO` is strictly off-limits. Zero interactions with its code, databases, credentials, or runtime.
3. **Reported Baseline Preservation:** 333 existing runner tests across 19 describe suites are recorded as verified passing in the baseline repository state with zero regressions.
4. **Separation of Evidence vs Future Targets:**
   - Historical baseline runner tests: 333 (passing).
   - Planned Phase 3.3 leaf tests: 143 across 11 files (planned target).
   - Tests actually implemented in Phase 3.3: 0 (ZERO).
   - Tests actually executed in Phase 3.3: 0 (ZERO).
   - Tests passed in Phase 3.3: 0 (ZERO).
   - Projected post-implementation runner tests: $\ge 476$ ($333 \text{ baseline} + 143 \text{ planned} = 476$). The 476 figure is an unreached future acceptance target.

---

## 2. Formal Acceptance Criteria (AC-3.3-01 to AC-3.3-22)

- **AC-3.3-01 (Reported Baseline Preservation):** Baseline test suite runs cleanly with $\ge 333$ passing tests across 19 describe suites, with 0 failures, 0 regressions, and 0 skipped tests.
- **AC-3.3-02 (Config Validation & Universal HTTPS):** Validates outbound endpoint configuration URLs, headers, methods, and timeouts. Enforces the `https:` scheme across ALL environments (Production, Staging, Preview, Development, Unknown); insecure `http:` is strictly rejected with `INSECURE_HTTP_SCHEME_PROHIBITED`. Isolated test fixture exception requires `NODE_ENV === 'test'`, `allowInsecureTestLoopback: true`, and loopback IP.
- **AC-3.3-03 (Path Traversal Neutralization):** Rejects path traversal sequences (`../`, `..\`, null bytes) in parameterized URL templates.
- **AC-3.3-04 (Pure AST Payload & Budget):** Pure JSON AST evaluator transforms Storefront DTO into outbound JSON payloads without arbitrary code execution (`eval`, `Function`, `vm`). Enforces execution budget (1,000 visits, 250 loops, depth 5, 20 filters, 64 KB).
- **AC-3.3-05 (Prototype Pollution Defense):** Evaluates templates within null-prototype objects (`Object.create(null)`). Injections via `__proto__`, `constructor`, `prototype` fail closed with `PROTOTYPE_POLLUTION_DETECTED`.
- **AC-3.3-06 (Commercial DTO Confidentiality):** Outbound payload templates receive ONLY approved Storefront DTO fields via an explicit 15-field allowlist. Prohibited internal cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively purged. Nested DTO fields are restricted to flat dictionaries of primitive values.
- **AC-3.3-07 (Payload Byte Ceilings & Streaming Limits):** Enforces item payload limit (64 KB), batch payload limit (4 MB), and streaming response body limit (10 MB).
- **AC-3.3-08 (Response Envelope Extraction & Status Criteria):** Unwraps top-level arrays, single-key envelopes, and deeply nested paths using configured dot-notation JSON paths. Validates HTTP status code against success criteria.
- **AC-3.3-09 (SafePathExtractor Integration):** Integrates with Phase 3.2 SafePathExtractor for safe nested field and identifier extraction.
- **AC-3.3-10 (Deterministic Pagination Traversal):** Traverses paginated endpoints via cursor, page offset, record offset, boolean flag, or Link header under 10 deterministic operational rules. Max page size ceiling is 250 items.
- **AC-3.3-11 (Six-Scenario Deterministic Fallback):** Implements deterministic fallbacks: bulk $\rightarrow$ sequential single-item; price update $\rightarrow$ full product PUT; inventory update $\rightarrow$ full product PUT; cursor $\rightarrow$ offset pagination; offset $\rightarrow$ single-page; unrecoverable upstream error $\rightarrow$ graceful abort.
- **AC-3.3-12 (Store Capabilities Matrix Feature Gating):** Gates unsupported operations based on merchant store capabilities flags (`supportsBulkPricing`, `supportsInventorySync`, etc.).
- **AC-3.3-13 (PostgreSQL Dual RLS & Administrative Purge):** Enforces `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` across `store_endpoint_configurations` and `audit_logs`. Combines base `PERMISSIVE` tenant policies with `RESTRICTIVE` guardrails. Runtime role `syncpricer_app` has `NOBYPASSRLS`. Dedicated purge role `syncpricer_retention_worker` executes controlled `SECURITY DEFINER` function `purge_expired_audit_logs` with statutory 90-day minimum retention guardrail, chunked skip-locked deletes, and purge audit trail.
- **AC-3.3-14 (Multi-Platform Storefront Compatibility):** Validates compatibility across custom ecommerce REST endpoints, Shopify GraphQL Admin API, and WooCommerce REST v3 API.
- **AC-3.3-15 (SSRF Protection, DNS Typing & IPv6 Unmapping):** Rejects reserved/private IPv4 and IPv6 addresses (RFC 6890), non-canonical IPv4 formats, mixed DNS resolutions containing any private IP, and IPv4-mapped IPv6 / RFC 6052 / RFC 8215 translation prefixes.
- **AC-3.3-16 (Physical Socket Pinning & Connection Pool Isolation):** Pins outbound sockets strictly to verified IP addresses (`socket.remoteAddress === pinnedIp`). Connection pooling is isolated per origin tuple and store ID.
- **AC-3.3-17 (Comprehensive Redirect Matrix & Concrete Node.js mTLS):**
  - Enforces explicit 6-method x 5-status redirect matrix. Rejects 301/302 for PUT, PATCH, DELETE and POST-with-body (`REDIRECT_METHOD_CONVERSION_PROHIBITED`).
  - Preserves HEAD as HEAD on 303 (never converts HEAD to GET).
  - Replays buffered bodies under 307/308 on same-origin; strictly fails closed on cross-origin body replay (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`).
  - Rejects non-replayable stream bodies under 307/308 (`STREAM_BODY_NOT_REPLAYABLE`).
  - Enforces max 5 hops ceiling (`MAX_REDIRECTS_EXCEEDED`) and circular loop detection (`REDIRECT_LOOP_DETECTED`).
  - Concrete Node.js mTLS credentials (`cert`, `key`, `pfx`, `passphrase`) are origin-bound; cross-origin mTLS is rejected by default (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`); server trust (`ca`, `rejectUnauthorized`) is preserved.
  - TLS session tickets and session identifiers are isolated per origin tuple.
- **AC-3.3-18 (Management API Tenant Boundary & Deterministic 404):** Management API enforces tenant isolation. Cross-tenant access attempts return deterministic 404 Not Found (not 403). Configuration version history is paginated.
- **AC-3.3-19 (Mandatory Minimum Acceptance Threshold):** Post-implementation test runner output must produce at least 476 passing tests (0 failures, 0 skipped, 0 cancelled).
- **AC-3.3-20 (AES-256-GCM Secret Vault Lifecycle & Canonical AAD):** Encrypts secrets using AES-256-GCM with 96-bit random IVs and 128-bit auth tags. Binds ciphertext to record context via canonical UTF-8 length-prefixed AAD with unambiguous `-1` null representation. Verifies language-independent test vectors. Enforces $2^{20}$ encryption operation ceiling per key version via atomic PostgreSQL counter table (`key_encryption_counters`).
- **AC-3.3-21 (Transport Timeouts & Total Request Deadlines):** Enforces connect timeout (5s), response timeout (15s), idle timeout (30s), total request deadline (60s).
- **AC-3.3-22 (Response Sanitization & Multi-Boundary Redaction):** Redacts credentials across management API responses, logs, APM traces, and error payloads.

---

## 3. Comprehensive Phase 3.3 Test Catalog (143 New Leaf Tests across 11 Files)

### 3.1 Endpoint Configuration Validator (`tests/unit/custom/endpoint-config-validator.test.ts` — 12 Leaf Tests)
- `VAL-01`: Validates well-formed HTTPS URLs with valid port and path.
- `VAL-02`: Enforces universal HTTPS rejection of plaintext HTTP schemes across all environments.
- `VAL-03`: Rejects unsupported protocols (`ftp:`, `file:`, `gopher:`, `javascript:`).
- `VAL-04`: Parameterized test (5 assertions) rejecting path traversal sequences (`../`, `..\`, null bytes).
- `VAL-05`: Validates HTTP method allowlist (GET, HEAD, POST, PUT, PATCH, DELETE).
- `VAL-06`: Validates timeout and retry bounds (connect 1–10s, response 1–30s, retries 0–3).
- `VAL-07`: Validates DTO template keys against 15-field allowlist.
- `VAL-08`: Enforces recursive purge of prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`).
- `VAL-09`: Rejects nested objects and arrays in `specifications` and `customFields` (flat primitives only).
- `VAL-10`: Enforces max payload size limits (64 KB item, 4 MB batch).
- `VAL-11`: Validates pagination configuration schema for selected strategy.
- `VAL-12`: Validates response envelope configuration and expected status code mapping.

### 3.2 SSRF & DNS Resolver (`tests/unit/network/ssrf-dns-resolver.test.ts` — 15 Leaf Tests)
- `SSRF-01`: Rejects IPv4 loopback addresses (`127.0.0.0/8`).
- `SSRF-02`: Rejects RFC 1918 private IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
- `SSRF-03`: Rejects IPv4 link-local and cloud metadata addresses (`169.254.0.0/16`).
- `SSRF-04`: Rejects IPv4 carrier-grade NAT addresses (`100.64.0.0/10`).
- `SSRF-05`: Rejects IPv4 broadcast, multicast, and documentation addresses.
- `SSRF-06`: Rejects IPv4 unspecified address (`0.0.0.0/8`).
- `SSRF-07`: Rejects IPv6 loopback (`::1/128`) and unspecified (`::/128`).
- `SSRF-08`: Rejects IPv6 unique local addresses (`fc00::/7`).
- `SSRF-09`: Rejects IPv6 link-local addresses (`fe80::/10`).
- `SSRF-10`: Rejects IPv6 documentation and multicast addresses (`2001:db8::/32`, `ff00::/8`).
- `SSRF-11`: Rejects IPv4-mapped IPv6 addresses embedding private IPv4 (`::ffff:10.0.0.1`, `::ffff:127.0.0.1`).
- `SSRF-12`: Rejects RFC 6052 Well-Known Prefix embedding private IPv4 (`64:ff9b::10.0.0.1`).
- `SSRF-13`: Rejects RFC 8215 Local Well-Known Prefix embedding private IPv4 (`64:ff9b:1::a00:1`).
- `SSRF-14`: Rejects non-canonical IPv4 formats (octal, hex, dword, dotted leading zeros).
- `SSRF-15`: Rejects mixed DNS resolution if any returned IP address belongs to a prohibited range.

### 3.3 Pure AST Template Engine (`tests/unit/template/pure-ast-template-engine.test.ts` — 12 Leaf Tests)
- `TMPL-01`: Evaluates simple variable interpolation (`{{ product.title }}`).
- `TMPL-02`: Evaluates nested object navigation (`{{ product.specifications.color }}`).
- `TMPL-03`: Evaluates array indexing and iteration (`{% for img in product.images %}`).
- `TMPL-04`: Evaluates conditional branching (`{% if product.stockStatus == 'IN_STOCK' %}`).
- `TMPL-05`: Evaluates supported filter functions (`round`, `upcase`, `downcase`, `strip`, `default`).
- `TMPL-06`: Enforces maximum AST depth budget (depth $> 5$ throws `EXECUTION_BUDGET_EXCEEDED`).
- `TMPL-07`: Defends against prototype pollution (`__proto__`, `constructor`, `prototype`).
- `TMPL-08`: Enforces maximum node visit budget (nodes $> 1000$ throws `EXECUTION_BUDGET_EXCEEDED`).
- `TMPL-09`: Enforces maximum serialized output byte size (64 KB ceiling).
- `TMPL-10`: UTF-8 byte counting verification on multi-byte characters.
- `TMPL-11`: Disallows arbitrary code execution (`eval`, `Function`, `vm` absence verified).
- `TMPL-12`: Pure AST output produces valid, parseable JSON conforming to declared schema.

### 3.4 Response Envelope Parser (`tests/unit/custom/response-envelope-parser.test.ts` — 10 Leaf Tests)
- `RESP-01`: Extracts data from top-level array response (`[ { ... } ]`).
- `RESP-02`: Extracts data from single-key nested envelope (`{ data: [ ... ] }`).
- `RESP-03`: Extracts data from deeply nested path (`{ response: { result: { items: [ ... ] } } }`).
- `RESP-04`: Integrates with Phase 3.2 SafePathExtractor for field extraction.
- `RESP-05`: Handles missing optional fields gracefully with configured defaults.
- `RESP-06`: Validates HTTP status code against configured success criteria (e.g., 200, 201).
- `RESP-07`: Extracts business error message from error envelope (`{ error: { message: ... } }`).
- `RESP-08`: Extracts upstream product identifiers (string, integer, composite).
- `RESP-09`: Prototype pollution protection during response object parsing.
- `RESP-10`: Response sanitization and sensitive field redaction in error payloads.

### 3.5 Pagination Handler (`tests/unit/custom/pagination-handler.test.ts` — 10 Leaf Tests)
- `PAG-01`: Traverses cursor-based pagination via JSON response body cursor extraction.
- `PAG-02`: Traverses cursor-based pagination via RFC 5988 Link header (`rel="next"`).
- `PAG-03`: Traverses page-number offset pagination (`page=1`, `page=2`, ...).
- `PAG-04`: Traverses record-offset pagination (`offset=0`, `offset=50`, ...).
- `PAG-05`: Traverses boolean flag pagination (`has_more === true` / `false`).
- `PAG-06`: Terminates traversal on empty page (zero items returned).
- `PAG-07`: Enforces maximum page ceiling (250 items per page limit).
- `PAG-08`: Enforces total page count safety limit (max 1000 pages per sync cycle).
- `PAG-09`: Detects pagination cycles / infinite loops (duplicate cursor throws `PAGINATION_CYCLE_DETECTED`).
- `PAG-10`: Handles non-numeric or malformed page parameters gracefully without throwing unhandled exceptions.

### 3.6 Secret Vault Crypto (`tests/unit/security/secret-vault-crypto.test.ts` — 12 Leaf Tests)
- `SEC-SUB-01`: Encrypts secrets using AES-256-GCM with 96-bit random IV and 128-bit auth tag.
- `SEC-SUB-02`: Decrypts valid ciphertext and verifies plaintext recovery.
- `SEC-SUB-03`: Binds ciphertext to tenant, store, and secret type using canonical length-prefixed AAD.
- `SEC-SUB-04`: Decryption fails with `CIPHERTEXT_AUTHENTICATION_FAILED` if AAD does not match record context.
- `SEC-SUB-05`: Decryption fails if ciphertext or auth tag is tampered with (bit flip).
- `SEC-SUB-06`: Enforces envelope format parsing (`v1:keyVersion:iv:tag:ciphertext`).
- `SEC-SUB-07`: Enforces $2^{20}$ encryption operation ceiling per key version via atomic accounting.
- `SEC-SUB-08`: Verifies language-independent Test Vector 1 (API key, SHA-256 `94a718a7...`).
- `SEC-SUB-09`: Verifies language-independent Test Vector 3 (null storeId, 75 bytes, SHA-256 `3928d9b9...`).
- `SEC-SUB-10`: Verifies language-independent Test Vector 4 (Unicode multibyte UTF-8, 117 bytes, SHA-256 `2b8ce5f6...`).
- `SEC-SUB-11`: AAD parser rejects truncated buffers (`TRUNCATED_AAD_BUFFER`) and malformed delimiters.
- `SEC-SUB-12`: AAD parser rejects length mismatches, negative lengths, and trailing data (`TRAILING_DATA_IN_AAD`).

### 3.7 Outbound HTTP Transport (`tests/unit/network/http-transport.test.ts` — 16 Leaf Tests)
- `HTTP-01`: Enforces connection timeout (5,000ms deadline).
- `HTTP-02`: Enforces response timeout (TTFB 15,000ms deadline).
- `HTTP-03`: Enforces streaming response body ceiling (10 MB limit).
- `HTTP-04`: Rejects oversized response stream with `RESPONSE_BODY_SIZE_EXCEEDED`.
- `HTTP-05`: Enforces total request deadline (60,000ms ceiling).
- `HTTP-06`: Disables keep-alive by default (`agent: false`, `Connection: close`).
- `HTTP-07`: Pools sockets by isolated origin key when pooling is enabled.
- `HTTP-08`: Strips sensitive headers and credentials on cross-origin redirects.
- `HTTP-09`: Re-validates DNS and SSRF on every redirect hop.
- `HTTP-10`: Prohibits cross-origin body replay under 307/308 (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`).
- `HTTP-11`: Rejects 301/302 for PUT, PATCH, DELETE and POST-with-body (`REDIRECT_METHOD_CONVERSION_PROHIBITED`).
- `HTTP-12`: Validates 303 method conversion to GET for body requests, but strictly preserves HEAD as HEAD.
- `HTTP-13`: Replays buffered bodies under 307/308 on same-origin; fails closed on cross-origin.
- `HTTP-14`: Rejects non-replayable `Readable` stream bodies under 307/308 (`STREAM_BODY_NOT_REPLAYABLE`).
- `HTTP-15`: Enforces max 5 redirect hops ceiling (`MAX_REDIRECTS_EXCEEDED`).
- `HTTP-16`: Detects circular redirect loops via visited URL set (`REDIRECT_LOOP_DETECTED`).

### 3.8 Custom Endpoint Connector (`tests/integration/custom/custom-api-connector.test.ts` — 12 Leaf Tests)
- `CONN-01`: Executes full price push lifecycle against mock custom ecommerce storefront.
- `CONN-02`: Executes full inventory update lifecycle against mock custom storefront.
- `CONN-03`: Executes catalog import via paginated custom endpoint.
- `CONN-04`: Verifies Shopify GraphQL Admin API compatibility without regressions.
- `CONN-05`: Verifies WooCommerce REST v3 API compatibility without regressions.
- `CONN-06`: Fallback Scenario 1: Missing bulk update endpoint falls back to sequential single-item updates.
- `CONN-07`: Fallback Scenario 2: Missing price update endpoint falls back to full product PUT.
- `CONN-08`: Fallback Scenario 3: Missing inventory endpoint falls back to full product PUT.
- `CONN-09`: Fallback Scenario 4: Missing cursor pagination falls back to offset pagination.
- `CONN-10`: Fallback Scenario 5: Missing offset pagination falls back to single-page fetch.
- `CONN-11`: Fallback Scenario 6: Unrecoverable upstream error logs diagnostic and aborts gracefully.
- `CONN-12`: Store Capabilities Matrix feature gating disables unsupported operations.

### 3.9 Dedicated TCP & Outbound Security (`tests/integration/security/outbound-security.test.ts` — 20 Leaf Tests)
- `SEC-TCP-01`: Asserts physical socket connection remoteAddress matches pinned IP.
- `SEC-TCP-02`: Blocks TCP connection to 127.0.0.1 at socket creation level.
- `SEC-TCP-03`: Blocks TCP connection to 10.0.0.1 at socket creation level.
- `SEC-TCP-04`: Blocks TCP connection to 169.254.169.254 (metadata endpoint).
- `SEC-TCP-05`: Blocks TCP connection to ::1 (IPv6 loopback).
- `SEC-TCP-06`: Blocks TCP connection to fc00::/7 (IPv6 ULA).
- `SEC-TCP-07`: Blocks TCP connection to fe80::/10 (IPv6 link-local).
- `SEC-TCP-08`: Blocks DNS rebinding attempt where second resolution returns private IP.
- `SEC-TCP-09`: Blocks connection when hostname resolves to mixed public and private IPs.
- `SEC-TCP-10`: Blocks connection to 0.0.0.0 (all-interfaces alias).
- `SEC-TCP-11`: Blocks connection to IPv6 :: (unspecified address).
- `SEC-TCP-12`: Blocks connection to 255.255.255.255 (broadcast address).
- `SEC-TCP-13`: Blocks connection to RFC 6052 IPv6-translated private IPv4 address.
- `SEC-TCP-14`: Blocks connection to RFC 8215 IPv6-translated private IPv4 address.
- `SEC-TCP-15`: Enforces strict TLS certificate validation (rejects invalid/expired certificates).
- `SEC-TCP-16`: Blocks connection to alternate numeric IPv4 representations (octal, hex, dword).
- `SEC-TCP-17`: Binds concrete Node.js mTLS credentials (`cert`, `key`, `pfx`, `passphrase`) to initial target origin.
- `SEC-TCP-18`: Cross-origin redirect on mTLS connection is strictly rejected (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`).
- `SEC-TCP-19`: Strips client identity credentials while preserving server trust (`ca`, `rejectUnauthorized`) under fallback.
- `SEC-TCP-20`: Prohibits TLS session ticket and session identifier reuse across distinct origin tuples.

### 3.10 Database Concurrency & Isolation (`tests/integration/database/database-concurrency.test.ts` — 14 Leaf Tests)
- `DB-CONC-01`: RLS blocks cross-tenant SELECT on endpoint configurations.
- `DB-CONC-02`: RLS blocks cross-tenant UPDATE on endpoint configurations.
- `DB-CONC-03`: RLS blocks cross-tenant DELETE on endpoint configurations.
- `DB-CONC-04`: RLS WITH CHECK blocks cross-tenant INSERT on endpoint configurations.
- `DB-CONC-05`: Verifies restrictive policy composition (`permissive AND restrictive`).
- `DB-CONC-06`: Optimistic locking prevents lost updates on concurrent configuration edits.
- `DB-CONC-07`: Unique active version index enforces at most one active configuration per store.
- `DB-CONC-08`: Store deletion cascades to configuration table while preserving audit log with null store_id.
- `DB-CONC-09`: Audit log append-only trigger records configuration creation, update, and deactivation.
- `DB-CONC-10`: Connection pool returns clean session state (`RESET ALL`) and destroys bad connections via `client.release(err)`.
- `DB-CONC-11`: Table owner is subject to `FORCE ROW LEVEL SECURITY`; application role cannot bypass RLS.
- `DB-CONC-12`: Administrative retention purge function `purge_expired_audit_logs` execution restricted to `syncpricer_retention_worker`.
- `DB-CONC-13`: Purge function enforces statutory retention cutoff guardrail (rejects cutoffs younger than 90 days).
- `DB-CONC-14`: Purge function atomically deletes expired audit rows using chunked skip-locked deletes and records purge audit log.

### 3.11 Management API Integration (`tests/integration/api/management-api-endpoints.test.ts` — 10 Leaf Tests)
- `API-01`: POST /api/stores/:id/endpoint-config creates valid configuration and returns 201.
- `API-02`: Cross-tenant access to another tenant's store returns deterministic 404 (not 403).
- `API-03`: GET /api/stores/:id/endpoint-config returns redacted configuration (secrets masked).
- `API-04`: PUT /api/stores/:id/endpoint-config creates new version and archives previous version.
- `API-05`: DELETE /api/stores/:id/endpoint-config soft-deactivates configuration and records audit entry.
- `API-06`: POST /api/stores/:id/endpoint-config/test performs dry-run preview with 0 remote HTTP calls.
- `API-07`: Invalid configuration payload returns 400 Bad Request with structured field error array.
- `API-08`: Concurrency conflict (stale version on update) returns 409 Conflict.
- `API-09`: Rate limiting on test endpoint prevents abuse (max 10 test requests per minute per store).
- `API-10`: Configuration version history endpoint returns paginated revision audit trail.

Total Planned Leaf Tests: **143 tests**.

---

## 4. Complete 143 Test Identifier Traceability Matrix

All 143 planned leaf test identifiers map directly to their designated Acceptance Criteria:
- `AC-3.3-01` (Baseline Preservation): 333 baseline runner tests
- `AC-3.3-02` (Config Validation & Universal HTTPS): `VAL-01..03, 05, 06` (5 tests)
- `AC-3.3-03` (Path Traversal Neutralization): `VAL-04` (1 test with 5 parameterized assertions)
- `AC-3.3-04` (Pure AST Payload & Budget): `TMPL-01..06, 08, 11, 12` (9 tests)
- `AC-3.3-05` (Prototype Pollution Defense): `TMPL-07`, `RESP-09` (2 tests)
- `AC-3.3-06` (Commercial DTO Confidentiality): `VAL-07..09` (3 tests)
- `AC-3.3-07` (Payload Byte Ceilings & Streaming Limits): `VAL-10`, `TMPL-09..10`, `HTTP-03..04` (5 tests)
- `AC-3.3-08` (Response Envelope Extraction & Success Criteria): `VAL-12`, `RESP-01..03, 06, 07` (6 tests)
- `AC-3.3-09` (SafePathExtractor Nested Identifiers): `RESP-04..05, 08` (3 tests)
- `AC-3.3-10` (Deterministic Pagination Operational Rules): `VAL-11`, `PAG-01..10` (11 tests)
- `AC-3.3-11` (Six-Scenario Deterministic Fallback): `CONN-06..11` (6 tests)
- `AC-3.3-12` (Store Capabilities Matrix Feature Gating): `CONN-12` (1 test)
- `AC-3.3-13` (PostgreSQL RLS & Administrative Purge): `DB-CONC-01..14` (14 tests)
- `AC-3.3-14` (Multi-Platform Storefront Compatibility): `CONN-01..05` (5 tests)
- `AC-3.3-15` (SSRF Protection, DNS Typing & IPv6 Unmapping): `SSRF-01..15`, `SEC-TCP-02..14, 16` (29 tests)
- `AC-3.3-16` (Physical Socket Pinning & Connection Pool Isolation): `HTTP-06..07`, `SEC-TCP-01`, `DB-CONC-10` (4 tests)
- `AC-3.3-17` (Comprehensive Redirect Matrix & Concrete Node.js mTLS): `HTTP-08..16`, `SEC-TCP-15, 17..20` (14 tests)
- `AC-3.3-18` (Management API Tenant Boundary & Deterministic 404): `API-01..10` (10 tests)
- `AC-3.3-19` (Mandatory Acceptance Threshold $\ge 476$): Overall suite threshold
- `AC-3.3-20` (AES-256-GCM Secret Vault Lifecycle & Nonce Bounds): `SEC-SUB-01..12` (12 tests)
- `AC-3.3-21` (Transport Timeouts & Total Request Deadlines): `HTTP-01, 02, 05` (3 tests)
- `AC-3.3-22` (Response Sanitization & Multi-Boundary Redaction): `RESP-10` (1 test)
Total Leaf Tests: $5 + 1 + 9 + 2 + 3 + 5 + 6 + 3 + 11 + 6 + 1 + 14 + 5 + 29 + 4 + 14 + 10 + 12 + 3 + 1 = \mathbf{143}$ tests.

---

## 5. Precise Test Migration Traceability Table

| Legacy Phase 3.2 / Early Phase 3.3 Target | Phase 3.3 Modernized Placement (Revision 6.9) | Rationale & Architectural Enhancement |
| :--- | :--- | :--- |
| `tests/unit/outbound/endpoint-config-validator.test.ts` | `tests/unit/custom/endpoint-config-validator.test.ts` | Modular relocation; incorporates universal HTTPS and flat primitive DTO checks. |
| `tests/unit/outbound/ssrf-dns-resolver.test.ts` | `tests/unit/network/ssrf-dns-resolver.test.ts` | Network module grouping; includes RFC 8215 /48 extraction and mixed DNS rejection. |
| `tests/unit/outbound/liquid-template-engine.test.ts` | `tests/unit/template/pure-ast-template-engine.test.ts` | Modernized from Liquid naming to Pure AST engine reflecting zero-eval design. |
| `tests/unit/outbound/cursor-pagination-handler.test.ts` | `tests/unit/custom/pagination-handler.test.ts` | Expanded to support all four pagination strategies under Decision C. |
| `tests/unit/outbound/secret-substitution.test.ts` | `tests/unit/security/secret-vault-crypto.test.ts` | Relocated to security module; expanded to 12 tests for canonical AAD and test vectors. |
| `tests/integration/outbound-http-client.test.ts` | `tests/unit/network/http-transport.test.ts` | Transport unit grouping; expanded to 16 tests for complete redirect matrix. |
| `tests/integration/outbound-security-tcp.test.ts` | `tests/integration/security/outbound-security.test.ts` | Integration security; expanded to 20 tests for concrete Node.js mTLS and TLS session isolation. |
| `tests/integration/database-concurrency-rls.test.ts` | `tests/integration/database/database-concurrency.test.ts` | Relocated; expanded to 14 tests for FORCE RLS and retention purge function. |
| `tests/integration/endpoint-management-api.test.ts` | `tests/integration/api/management-api-endpoints.test.ts` | Standard API integration path; tests deterministic 404 and dry-run preview. |

---

## 6. Comprehensive Database Security & Partitioned Verification

1. **Scope of Database Encryption:** Secrets encrypted with AES-256-GCM at rest; operational metadata plaintext; tenant metadata protected via RLS.
2. **Dual RLS Policy Architecture:** Base `PERMISSIVE` tenant policies combined with `RESTRICTIVE` guardrails on both `store_endpoint_configurations` and `audit_logs`.
3. **FORCE ROW LEVEL SECURITY & Purge Mechanism:**
   - Table owner is subject to FORCE RLS.
   - Application role `syncpricer_app` has `NOBYPASSRLS`.
   - Dedicated purge role `syncpricer_retention_worker` executes `SECURITY DEFINER` function `purge_expired_audit_logs`.
   - Function enforces 90-day minimum retention window, chunked skip-locked deletes, and purge audit trail.
4. **Client Pool Disposal:** `client.release(err)` destroys broken sockets. Dependency audit notes `pg`/`pg-pool` not currently in `package.json`.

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
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..12):              71 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..16, CONN-01..12):                                       28 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..20):                                     20 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..14):                                      14 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              143 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 143 = 458 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 143 = 476 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 476 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```

---

## 8. Status of Outstanding Owner Decisions

The following five architectural decisions remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**:
- **Decision A (Persistence Architecture):** Dedicated table with dual RLS vs JSONB column with optimistic locking. Dedicated table without RLS is **REJECTED AS INSECURE**. *(Status: PENDING OWNER APPROVAL)*
- **Decision B (Max Batch Size for Product Updates):** 100 products per batch (balanced throughput) vs 50 vs 250. *(Status: PENDING OWNER APPROVAL)*
- **Decision C (Pagination Strategy):** Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`) vs cursor-first hierarchy vs mandatory cursor-only standard. *(Status: PENDING OWNER APPROVAL)*
- **Decision D (Individual Push Concurrency):** Strict sequential execution with configurable pacing (`pacingMs: number = 50`) vs unpaced sequential vs bounded concurrency pool ($N = 3$). *(Status: PENDING OWNER APPROVAL)*
- **Decision E (Store Configuration Lifecycle & Audit Retention):** Row-level `ON DELETE CASCADE` on configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs vs configuration soft-deletion (`deleted_at`) vs restrictive deletion (`ON DELETE RESTRICT`). *(Status: PENDING OWNER APPROVAL)*


---


# PART 5: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.9)

# SYNCPRICER: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.9)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-LOG-PHASE-3-3-REV6.9`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** ARCHITECTURAL REVISION & AUDIT RECORD — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** **NOT GRANTED**  

---

## 1. Executive Summary & Evolution Overview

This document records the architectural progression, technical corrections, test inventory reconciliations, decision governance, and cross-document synchronizations for Phase 3.3 across all planning revisions, culminating in Revision 6.9.

### Revision 6.9 Highlights:
1. **Correction A: Comprehensive HTTP Redirect Method and Body Semantics Matrix:**
   - Established an explicit 6-method (GET, HEAD, POST, PUT, PATCH, DELETE) by 5-status (301, 302, 303, 307, 308) redirect behavior matrix.
   - Enforced strict rejection of silent method conversions: 301 and 302 responses for PUT, PATCH, DELETE, and POST-with-body fail closed with `REDIRECT_METHOD_CONVERSION_PROHIBITED` to prevent data loss and unintended read transformations.
   - Distinct 303 handling for HEAD: HEAD requests receiving 303 are preserved as HEAD (never converted to GET), preventing unintended body downloads.
   - Body preservation policy: Buffered request bodies ($le 4$ MB) are replayed under 307 and 308 on same-origin hops only; cross-origin body replay is strictly prohibited (`CROSS_ORIGIN_BODY_REDIRECT_PROHIBITED`).
   - Non-replayable stream bodies: Unbuffered `Readable` stream payloads fail closed under 307/308 with `STREAM_BODY_NOT_REPLAYABLE`.
   - Max 5 hops ceiling (`MAX_REDIRECTS_EXCEEDED`) and circular loop detection via `visitedUrls` set (`REDIRECT_LOOP_DETECTED`).
2. **Correction B: Canonical AES-GCM Additional Authenticated Data (AAD) Contract & Test Vectors:**
   - Reconciled TypeScript types with runtime behavior: `tenantId: string` (non-nullable), `storeId: string | null` (nullable, where null represents tenant-scoped secrets).
   - Established unambiguous `-1` null representation in length-prefixed encoding: `AADv1:<eLen>:<envelopeVersion>:<kLen>:<keyVersion>:<tLen>:<tenantId>:<sLen>:<storeId>:<stLen>:<secretType>`.
   - Length prefixes strictly count UTF-8 bytes using `Buffer.byteLength(val, 'utf8')`.
   - Implemented deterministic parser with strict error handling (`TRUNCATED_AAD_BUFFER`, `TRAILING_DATA_IN_AAD`, `MALFORMED_AAD_LENGTH_PREFIX`).
   - Verified four language-independent test vectors with exact byte lengths, hex representations, and SHA-256 digests.
3. **Correction C: PostgreSQL FORCE ROW LEVEL SECURITY & Least-Privilege Administrative Purge:**
   - Addressed PostgreSQL engine behavior where `FORCE ROW LEVEL SECURITY` forces policies on table owners.
   - Designed least-privileged administrative purge architecture: application role `syncpricer_app` has `NOBYPASSRLS` and cannot bypass RLS.
   - Dedicated purge role `syncpricer_retention_worker` has `NOBYPASSRLS` and no direct `DELETE` privileges on tables.
   - Controlled `SECURITY DEFINER` function `purge_expired_audit_logs(batch_size, retention_cutoff)` owned by `syncpricer_admin` with fixed `search_path = pg_catalog, public`, 90-day minimum statutory retention guardrail, chunked skip-locked deletes (`FOR UPDATE SKIP LOCKED`), and execution audit logging in `admin_purge_audit_trail`.
   - Cleanly handles audit records with null `store_id` and retained `tenant_id` under corporate retention policy.
4. **Correction D: Concrete Node.js mTLS Credential Isolation & TLS Session Partitioning:**
   - Replaced abstract certificate concepts with concrete Node.js TLS API options.
   - Distinctly partitioned client identity credentials (`cert`, `key`, `pfx`, `passphrase`) from server certificate trust (`ca`, `rejectUnauthorized: true`, `checkServerIdentity`).
   - Cross-origin redirects with mTLS are rejected by default (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`); configurable fallback strips client identity while preserving server trust.
   - TLS session reuse isolation: Custom `https.Agent` instances enforce `maxCachedSessions: 0` or create isolated agent pools per origin tuple, preventing session ticket reuse across distinct hosts.
   - Universal HTTPS enforcement: HTTPS to HTTP downgrade is strictly prohibited (`INSECURE_REDIRECT_DOWNGRADE_PROHIBITED`).
5. **Reconciled Test Accounting:**
   - Added 18 new planned leaf tests to comprehensively cover the 4 correction areas:
     - `HTTP-11..16` (6 tests for redirect matrix, method safety, stream bodies, and loops).
     - `SEC-SUB-09..12` (4 tests for null storeId AAD, Unicode multibyte, and parser error defenses).
     - `SEC-TCP-17..20` (4 tests for concrete mTLS options, cross-origin rejection, and TLS session isolation).
     - `DB-CONC-11..14` (4 tests for FORCE RLS table owner checks, retention purge function, and audit logging).
   - Planned Phase 3.3 Leaf Tests expanded from 125 to **143 leaf tests**.
   - Projected Post-Implementation Test Runner Total: $333 \text{ baseline} + 143 \text{ planned} = \mathbf{476}$ runner tests.
   - Minimum Acceptance Threshold: **AT LEAST 476 passing runner tests** (0 failures, 0 skipped, 0 cancelled).

---

## 2. Revision 6.9 Technical Corrections Log

| Issue Identified in Review | Technical Root Cause & Analysis | Authoritative Revision 6.9 Correction Applied | Impacted Documents |
| :--- | :--- | :--- | :--- |
| **1. HTTP Redirect Method & Body Semantics (Correction A)** | Universal conversion of methods to GET on 301/302 risked silent data loss for PUT/PATCH/DELETE and state changes. 303 converted HEAD to GET. Stream bodies lacked replayability rules. | Defined explicit 6-method x 5-status matrix; strictly rejected 301/302 for PUT/PATCH/DELETE/POST-with-body; preserved HEAD on 303; enforced same-origin only for body replay under 307/308; rejected non-replayable streams with `STREAM_BODY_NOT_REPLAYABLE`; added max 5 hops ceiling and loop detection. | `SOURCE_INSPECTION` §3.5, `ARCHITECTURE_DESIGN` §3.6, `IMPLEMENTATION_PLAN` §2.1, §4 (`HTTP-11..16`), `TESTING_CRITERIA` §2 (`AC-3.3-17`), §3.7 |
| **2. Canonical AAD Types & Null Serialization (Correction B)** | `createSecretAAD` signature used non-nullable strings for tenantId and storeId, conflicting with documented null handling. Parser lacked validation of lengths and truncated buffers. | Corrected types to `tenantId: string` (non-nullable) and `storeId: string | null` (nullable). Defined unambiguous `-1` null representation. Counted UTF-8 bytes via `Buffer.byteLength`. Implemented robust parser rejecting truncated buffers and malformed prefixes. Recalculated 4 test vectors. | `SOURCE_INSPECTION` §5.1, `ARCHITECTURE_DESIGN` §5.1, `IMPLEMENTATION_PLAN` §4 (`SEC-SUB-09..12`), `TESTING_CRITERIA` §2 (`AC-3.3-20`), §3.6 |
| **3. FORCE RLS & Administrative Retention Purge (Correction C)** | Under PostgreSQL, `FORCE ROW LEVEL SECURITY` applies to table owners. Purging expired records across tenants would be blocked or require dangerous broad bypasses. | Designed least-privilege architecture: `syncpricer_app` has `NOBYPASSRLS`. Dedicated `syncpricer_retention_worker` executes controlled `SECURITY DEFINER` function `purge_expired_audit_logs` owned by `syncpricer_admin` with 90-day minimum retention guardrail, skip-locked batching, and audit logging. | `SOURCE_INSPECTION` §6.3, `ARCHITECTURE_DESIGN` §8.3, `IMPLEMENTATION_PLAN` §4 (`DB-CONC-11..14`), `TESTING_CRITERIA` §2 (`AC-3.3-13`), §3.10 |
| **4. Concrete Node.js mTLS & TLS Session Isolation (Correction D)** | Abstract `clientCertificates: null` concept did not distinguish client identity from server trust, and lacked concrete Node.js TLS options and session ticket isolation. | Defined concrete Node.js TLS options (`cert`, `key`, `pfx`, `passphrase` vs `ca`, `rejectUnauthorized`). Cross-origin mTLS rejected by default (`CROSS_ORIGIN_MTLS_REDIRECT_PROHIBITED`); server trust preserved. TLS session reuse cache isolated across origin tuples (`maxCachedSessions: 0`). | `SOURCE_INSPECTION` §3.6, `ARCHITECTURE_DESIGN` §3.7, `IMPLEMENTATION_PLAN` §4 (`SEC-TCP-17..20`), `TESTING_CRITERIA` §2 (`AC-3.3-17`), §3.9 |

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
- **ADR-3.3-12 (Revision 6.9):** Complete HTTP Redirect Method and Body Semantics Matrix (Decided: Rejection of PUT/PATCH/DELETE and POST-with-body conversion on 301/302; HEAD preserved on 303; cross-origin body replay prohibited on 307/308; non-replayable streams fail closed).
- **ADR-3.3-13 (Revision 6.9):** PostgreSQL FORCE RLS Administrative Purge via Least-Privilege SECURITY DEFINER Function (Decided: Dedicated `syncpricer_retention_worker` role executing `purge_expired_audit_logs` with strict retention bounds and chunked skip-locked deletes).
- **ADR-3.3-14 (Revision 6.9):** Concrete Node.js mTLS Credential Isolation & TLS Session Cache Partitioning (Decided: Distinct separation of client credentials from server trust; cross-origin mTLS rejected by default; TLS session ticket cache disabled/isolated per origin).

---

## 4. Document Cross-Reference & Synchronization Matrix

| Document Title | File Path | Primary Focus | Cross-Reference Links |
| :--- | :--- | :--- | :--- |
| **Phase 3.3 Source Inspection Report** | `NEW-SAAS/docs/PHASE_3_3_SOURCE_INSPECTION_REPORT.md` | Baseline audits (333 runner tests), RFC 6052/8215 prefix fixtures, complete redirect matrix, canonical AAD with null representation and 4 vectors, PostgreSQL FORCE RLS and retention purge architecture, concrete mTLS options. | Informs `ARCHITECTURE_DESIGN.md` §1–3 |
| **Phase 3.3 Architecture Design** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_DESIGN.md` | Domain models, AST template specs with budget, universal HTTPS, complete redirect matrix, concrete mTLS & TLS session isolation, canonical AAD serialization and parser, dual RLS with SECURITY DEFINER purge DDL, 5 owner decisions. | Referenced by `IMPLEMENTATION_PLAN.md` §2 |
| **Phase 3.3 Implementation Plan** | `NEW-SAAS/docs/PHASE_3_3_IMPLEMENTATION_PLAN.md` | Modular file inventory (11 test files), 10-step sequential roadmap, 143 test traceability matrix mapping to AC-3.3-01..22, zero implementation guardrail, 476 runner acceptance threshold. | Coordinates with `TESTING_CRITERIA.md` §4 |
| **Phase 3.3 Testing & Acceptance Criteria** | `NEW-SAAS/docs/PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | 22 formal Acceptance Criteria, 143 discrete planned leaf test specifications with test fixture setups, mathematical test accounting (at least 476 passing runner tests), owner decisions register. | Verifies `IMPLEMENTATION_PLAN.md` §5 |
| **Phase 3.3 Architecture Revision Changelog** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | Revision 6.9 technical corrections log, 14 ADRs, document cross-reference matrix, open decision register, authoritative test inventory. | Synthesizes all 5 documents |
| **Phase 3.3 Master Complete Planning Package** | `NEW-SAAS/docs/SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_9.md` | Master consolidated planning document containing all 5 planning documents in full without omissions. | Master review artifact |

---

## 5. Owner Decision Register (Section 5)

The following five architectural items remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**. None have been approved or pre-selected:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 dual RLS with base `PERMISSIVE` and `RESTRICTIVE` guardrails for both configs and audit logs. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with dual RLS. Provides atomic versioning, non-blocking configuration updates, and database-enforced tenant isolation. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | **Recommendation:** 100 products. Optimal balance between HTTP overhead and payload safety ($\le 64$ KB per item, $\le 4$ MB per batch). Page size (250) and response buffer (10 MB) are independent parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' | 'PAGE_OFFSET' | 'BOOLEAN_FLAG' | 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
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
  - Unit Tests (VAL-01..12, SSRF-01..15, TMPL-01..12, RESP-01..10, PAG-01..10, SEC-SUB-01..12):              71 (PLANNED TARGET)
  - Integration Transport & Connector Tests (HTTP-01..16, CONN-01..12):                                       28 (PLANNED TARGET)
  - Dedicated TCP & Outbound Security Integration Tests (SEC-TCP-01..20):                                     20 (PLANNED TARGET)
  - Database Concurrency & Isolation Integration Tests (DB-CONC-01..14):                                      14 (PLANNED TARGET)
  - Management API Integration Tests (API-01..10):                                                            10 (PLANNED TARGET)
Total New Phase 3.3 Leaf Tests:                                                                              143 (PLANNED TARGET)

New Describe Parent Suites for Phase 3.3:                                                                     11
New Parent Test Wrappers:                                                                                      0 (Pattern 2 used)

Post-Implementation Testing Standards:
  - Total Discrete Leaf Tests: 315 + 143 = 458 leaf tests
  - Total Parent Test Wrappers: 18 + 0 = 18 parent wrappers
  - Total Describe Suites: 19 + 11 = 30 describe suites
  - Total Test Files: 28 + 11 = 39 test files
  - Total Projected Node Test Runner Output (# tests / # pass): 333 + 143 = 476 runner tests
  - Mandatory Minimum Acceptance Threshold: AT LEAST 476 passing runner tests (0 failures, 0 skipped, 0 cancelled)
  - Code Coverage Requirement: >= 80% line coverage; >= 85% branch coverage on security-critical modules
```


---
