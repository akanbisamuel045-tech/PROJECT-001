# SYNCPRICER — PHASE 3.1 IMPLEMENTATION REPORT
## Security and Connection Hardening (UCWIF)

**Document ID:** SP-UCWIF-PHASE-3-1-REP  
**Date:** November 16, 2026  
**Status:** COMPLETED & VERIFIED (152 / 152 Tests Passing, 87.76% Platform Coverage)  
**Target Codebase:** `PROJECT 001/NEW-SAAS`  
**Reference Codebase:** `SOURCE-REFERENCE/DEVICE-PRO` (Verified 100% Untouched, Clean on `main`)  
**Scope Authorization:** Explicitly limited to Phase 3.1 only. (Phases 3.2, 3.3, 3.4, and Stage 4 strictly unstarted).

---

## 1. Executive Summary

As authorized by the project owner under the **Universal Custom Website Integration Framework (UCWIF)**, **Phase 3.1: Security and Connection Hardening** has been implemented and verified. 

SyncPricer must serve businesses operating custom-built ecommerce websites and bespoke internal ERP/warehouse systems across diverse architectures. Because connecting arbitrary external web applications introduces significant security risks—including Server-Side Request Forgery (SSRF), DNS rebinding, header injection, protocol downgrades, and socket exhaustion—Phase 3.1 establishes an enterprise-grade security perimeter around all outbound HTTP requests before introducing dynamic mapping or sync capabilities.

All hardening capabilities were implemented natively using standard Node.js runtime primitives with **zero new third-party production dependencies**, preserving high execution speed and security auditability. The complete platform test suite comprising **152 automated tests** passed with **0 failures**, achieving **87.76% overall code coverage** and **92.09% function coverage**.

---

## 2. Initial Inspection Findings: Security Vulnerabilities Prior to Phase 3.1

During the pre-implementation technical assessment (`STAGE_3_CUSTOM_WEBSITE_FIRST_ASSESSMENT.md`), the baseline custom REST connector (`CustomApiConnector`) and store registration endpoints were inspected. The following vulnerabilities and architectural gaps were identified:

1. **Unrestricted Outbound Destinations (SSRF):** `CustomApiConnector` accepted arbitrary URLs without validating whether the target resolved to loopback (`127.0.0.1`), RFC 1918 private subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local metadata addresses (`169.254.169.254`), or cloud metadata endpoints (`metadata.google.internal`). A malicious tenant could register a store pointing to internal microservices, AWS/GCP instance metadata, or local database ports (PostgreSQL 5432, Redis 6379).
2. **Alternative IP Encoding Bypass:** The legacy system lacked canonicalization for alternative IP representations (such as DWORD `2130706433`, octal `0177.0.0.1`, hexadecimal `0x7f000001`, or IPv4-mapped IPv6 `::ffff:127.0.0.1`), enabling trivial SSRF filter evasion.
3. **Time-of-Check to Time-of-Use (TOCTOU) DNS Rebinding:** Standard HTTP clients validate a hostname during input validation and subsequently re-resolve DNS during the actual TCP connection. An attacker controlling an authoritative nameserver could return a public IP during registration and a private IP (e.g. `127.0.0.1`) during catalog sync or price push.
4. **Unvalidated HTTP Redirects:** The connector followed redirects automatically without inspecting subsequent destinations, allowing an external server to respond with a `302 Found` directing the request to internal infrastructure or downgrading from HTTPS to plaintext HTTP.
5. **CRLF Header Injection:** Custom request headers lacked strict RFC 7230 character validation. Carriage return (`\r`) or line feed (`\n`) characters in header values could allow HTTP request splitting or response smuggling.
6. **Unbounded Connection Timeouts:** Outbound requests relied on standard system timeouts (often 120+ seconds). A misbehaving or malicious custom ecommerce server could hold worker sockets open indefinitely, causing worker thread pool exhaustion and denial of service.
7. **Sensitive Credential Exposure in Logs:** Custom API headers and authorization tokens were not uniformly masked in error logs and API responses.

---

## 3. Architecture Changes: The UCWIF Security Layer

A centralized, decoupled security layer was constructed in `packages/connectors/src/security/`. This architecture encapsulates all networking security concerns away from business and catalog logic:

```
packages/connectors/src/security/
├── ip-validator.ts        # CIDR matching, alternative IP decoding, prohibited ranges
├── url-validator.ts       # Scheme validation, hostname parsing, userinfo rejection
├── dns-validator.ts       # Multi-record inspection, rebinding defense, public IP pinning
├── timeout-budget.ts      # Bounded multi-phase timeout budgets with AbortController
├── header-validator.ts    # RFC 7230 validation, CRLF sanitization, sensitive masking
├── secure-transport.ts    # SecureHttpClient orchestrator with IP pinning and redirect guards
└── index.ts               # Clean modular barrel export
```

### High-Level Request Pipeline

```mermaid
flowchart TD
    A["Outbound Request Request(url, options)"] --> B["URL Validation (url-validator.ts)"]
    B -->|Prohibited Scheme / Hostname / IP Literal| Reject1["Reject: SSRF Blocked"]
    B -->|Valid HTTPS URL| C["DNS Resolution & Inspection (dns-validator.ts)"]
    C -->|Any IP in Prohibited Range / Mixed IPs| Reject2["Reject: SSRF Blocked"]
    C -->|All IPs Public| D["IP Pinning (createPinnedLookup)"]
    D --> E["Header Sanitization (header-validator.ts)"]
    E -->|CRLF Detected| Reject3["Reject: Invalid Header"]
    E -->|Valid Headers| F["Socket Connect with Timeout Budget"]
    F -->|TCP / TLS Handshake| G["HTTP Response Received"]
    G -->|3xx Redirect| H["Redirect Guard (secure-transport.ts)"]
    H -->|Downgrade / Loop / Private IP| Reject4["Reject: Security Block"]
    H -->|Valid Redirect Destination| B
    G -->|2xx / 4xx / 5xx| I["Mask & Return Response"]
```

---

## 4. SSRF Protection Implementation

### 4.1 Canonicalization of Alternative IP Representations (`ip-validator.ts`)
To prevent bypasses using non-standard IP notations, `parseAlternativeIpv4` canonicalizes inputs into standard dotted-decimal notation before validation:
- **Dword Integer Notation:** e.g., `2130706433` -> `127.0.0.1`
- **Hexadecimal Notation:** e.g., `0x7f000001` or `0x7f.0.0.1` -> `127.0.0.1`
- **Octal Notation:** e.g., `0177.0.0.1` -> `127.0.0.1`
- **Dotted Hex/Octal Combinations:** e.g., `127.0.0.01` -> `127.0.0.1`

### 4.2 Prohibited Address Ranges
All destination IP addresses are compared against an exhaustive list of prohibited CIDR blocks using bitwise 32-bit unsigned masks:
- **RFC 1122 Loopback & Host:** `0.0.0.0/8`, `127.0.0.0/8`
- **RFC 1918 Private Address Space:** `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`
- **RFC 3927 Link-Local / Cloud Metadata:** `169.254.0.0/16` (specifically covering AWS, GCP, Azure, and DigitalOcean metadata `169.254.169.254`)
- **RFC 6598 Carrier-Grade NAT (CGNAT):** `100.64.0.0/10`
- **RFC 5737 Documentation Ranges:** `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`
- **RFC 5771 Multicast:** `224.0.0.0/4`
- **RFC 1112 Reserved:** `240.0.0.0/4`
- **RFC 919 Broadcast:** `255.255.255.255/32`
- **IPv6 Prohibited Ranges:**
  - Loopback (`::1/128`) and Unspecified (`::/128`)
  - IPv4-Mapped IPv6 (`::ffff:0:0/96`) — extracts the embedded IPv4 address and recurses through IPv4 CIDR checks.
  - Unique Local Addresses / ULA (`fc00::/7`, covering `fc00::` and `fd00::` AWS VPC metadata like `fd00:ec2::254`)
  - Link-Local IPv6 (`fe80::/10`)
  - Multicast IPv6 (`ff00::/8`)
  - 6to4 Relay Anycast (`2002::/16`) — extracts embedded 32-bit IPv4 address and evaluates against IPv4 CIDRs.

### 4.3 URL Normalization & Validation (`url-validator.ts`)
- **Strict HTTPS Enforcement:** Outbound connections require `https:` by default. Plaintext `http:` is strictly rejected unless `allowInsecureHttp: true` is explicitly configured on the store connection (for local development/testing).
- **Embedded Credential Rejection:** URLs containing embedded basic auth userinfo (e.g., `https://user:pass@store.com`) are rejected to prevent credential leakage and parsing ambiguities.
- **Prohibited Hostnames:** Immediate rejection of `localhost`, `localhost.localdomain`, `ip6-localhost`, `ip6-loopback`, `metadata.google.internal`, `metadata.internal`, `instance-data`, and internal cloud metadata domains.
- **Prohibited Protocols:** Rejection of non-HTTP schemes including `file:`, `ftp:`, `gopher:`, `tftp:`, `ldap:`, `dict:`.

---

## 5. DNS Rebinding Protection & Public IP Pinning (`dns-validator.ts`)

DNS rebinding attacks bypass initial IP validation by changing DNS resolution between validation time and connection time. SyncPricer eliminates this attack vector through a multi-stage defense:

1. **Complete Record Inspection:** `DnsValidator` resolves hostnames using `dns.lookup` with `{ all: true }`. It inspects every returned `A` and `AAAA` record.
2. **Zero-Tolerance Mixed-Record Policy:** If a domain resolves to multiple IP addresses where even a single record belongs to a private, loopback, or reserved range, the entire resolution is rejected with an SSRF error.
3. **Safe DNS Caching:** Validated resolutions are cached in-memory with a conservative 60-second TTL to reduce DNS lookup latency while preventing cache pollution.
4. **Socket-Level IP Pinning:** During outbound request execution, `createPinnedLookup(pinnedIp)` injects a custom lookup function into the Node.js `http.Agent` / `https.Agent`. This guarantees that:
   - The TCP socket connects strictly to the pre-validated public IP address.
   - The TLS SNI servername and HTTP `Host` header retain the original domain name, enabling valid certificate verification without rebinding vulnerability.

---

## 6. Secure Redirect Handling (`secure-transport.ts`)

Outbound HTTP redirects (`301`, `302`, `303`, `307`, `308`) are handled manually by `SecureHttpClient` rather than following blindly:
- **Maximum Redirect Limit:** Enforces a hard ceiling (`maxRedirects`, default 5) to prevent infinite redirect denial-of-service.
- **Protocol Downgrade Blocking:** If a request begins on `https:` and a redirect targets `http:`, the connection is immediately terminated with a `Security Block: Prohibited protocol downgrade` error.
- **Recursive SSRF Validation:** Every redirect destination URL and its resolved IP address pass through the full validation pipeline before the next socket is opened.
- **Redirect Loop Detection:** Tracks all visited URLs in a set (`visitedUrls`); duplicate hops immediately trigger a loop abort.

---

## 7. Authentication Header Security & CRLF Protection (`header-validator.ts`)

Custom ecommerce sites often require bespoke API headers, vendor tokens, or bearer schemes.
- **RFC 7230 Token Validation:** Header field names must conform to `^[a-zA-Z0-9!#$%&'*+\-.^_`|~]+$`.
- **CRLF Injection Prevention:** Header names and header values are inspected for carriage return (`\r`, `\x0d`, `%0d`) and line feed (`\n`, `\x0a`, `%0a`) characters. Requests with CRLF sequences are rejected before transmission.
- **Credential Redaction:** Sensitive headers (`Authorization`, `X-API-Key`, `X-Auth-Token`, `X-SyncPricer-Signature`, `X-Secret`, `Token`, `Password`) are automatically masked (`Bearer secr...4xyz`) in logs and API outputs.

---

## 8. Per-Store Connection Timeout Budgets (`timeout-budget.ts`)

To protect background workers and sync threads from resource exhaustion caused by unresponsive external servers, every store connection operates under a strict four-dimensional timeout budget:

| Timeout Dimension | Default | Allowed Range | Enforcement Mechanism |
|---|---|---|---|
| **`totalMs`** | 15,000 ms | 1,000 – 60,000 ms | `AbortController` request deadline |
| **`connectMs`** | 5,000 ms | 500 – 15,000 ms | TCP socket & TLS handshake timer |
| **`responseMs`** | 10,000 ms | 1,000 – 30,000 ms | Response headers & stream chunk timer |
| **`dnsMs`** | 3,000 ms | 500 – 5,000 ms | DNS query resolution timer |

Budgets are configurable per store within encrypted store credentials, allowing slow legacy ERPs reasonable leeway while strictly guarding system concurrency.

---

## 9. Tenant Isolation & Integration Points

1. **Store Creation (`POST /api/v1/stores`):** Validates destination URL against SSRF and validates custom headers before persisting the store entity. Prohibited URLs return `400 Bad Request` with RFC 7807 problem details.
2. **Store Updating (`PATCH /api/v1/stores/:storeId`):** Re-validates updated URLs and custom headers under the tenant's Row-Level Security (RLS) context.
3. **Webhook Subscriptions (`POST /api/v1/webhooks/subscriptions`):** Outbound webhook subscriber URLs are validated against SSRF to prevent internal port scanning via webhooks.
4. **Connector Factory (`createConnector`):** Passes tenant-configured `customHeaders`, `allowInsecureHttp`, and `timeoutBudget` into `CustomApiConnector`.
5. **Database Storage:** No database schema migration was necessary; new security parameters are encapsulated within the existing `encrypted_credentials` column encrypted with AES-256-GCM.

---

## 10. Files Changed and Created

| File Path | Action | Description |
|---|---|---|
| `packages/connectors/src/security/ip-validator.ts` | Created | Comprehensive IPv4/IPv6 CIDR validator, canonicalizer for alternative IP notations. |
| `packages/connectors/src/security/url-validator.ts` | Created | URL normalizer, scheme checker, credential stripper, metadata domain blocker. |
| `packages/connectors/src/security/dns-validator.ts` | Created | Multi-record DNS resolver, mixed-result rejector, cache, and rebinding defender. |
| `packages/connectors/src/security/timeout-budget.ts` | Created | Multi-phase bounded timeout manager with safe min/max constraints. |
| `packages/connectors/src/security/header-validator.ts` | Created | RFC 7230 header validator, CRLF injection blocker, sensitive header masker. |
| `packages/connectors/src/security/secure-transport.ts` | Created | Secure HTTP client with IP-pinned lookup, manual redirect checks, and timeout enforcement. |
| `packages/connectors/src/security/index.ts` | Created | Clean module barrel export for security utilities. |
| `packages/connectors/src/custom-api-connector.ts` | Modified | Integrated `SecureHttpClient`, custom headers, timeout budgets, and retry backoff. |
| `packages/connectors/src/connector-factory.ts` | Modified | Passed security parameters (`customHeaders`, `timeoutBudget`, `allowInsecureHttp`) to connector. |
| `packages/connectors/src/crypto.ts` | Modified | Updated `maskCredentials` to mask custom headers using `maskHeaders`. |
| `apps/api/src/routes/stores.ts` | Modified | Injected SSRF destination URL and header validation on store create/update routes. |
| `apps/api/src/routes/webhooks.ts` | Modified | Injected SSRF validation on outbound webhook subscription registration. |
| `tests/unit/security-ssrf.test.ts` | Created | Dedicated 8-suite test file covering SSRF, DNS rebinding, CRLF, budgets, and redirects. |

---

## 11. Automated Test Execution & Verification

### Test Summary
- **Total Test Suites Executed:** 13
- **Total Tests Executed:** 152
- **Passing Tests:** 152 (100%)
- **Failing Tests:** 0 (0%)
- **Skipped / Todo Tests:** 0 (0%)
- **Execution Duration:** 12.87 seconds

### Code Coverage Metrics
- **Overall Line Coverage:** 87.76%
- **Overall Function Coverage:** 92.09%
- **Overall Branch Coverage:** 73.95%
- **`packages/connectors/src/security/` Coverage:**
  - `url-validator.ts`: 97.20% lines, 94.12% branches, 100.00% functions
  - `header-validator.ts`: 91.51% lines, 84.62% branches, 100.00% functions
  - `timeout-budget.ts`: 89.11% lines, 81.82% branches, 75.00% functions
  - `ip-validator.ts`: 87.50% lines, 69.66% branches, 100.00% functions
  - `dns-validator.ts`: 83.80% lines, 88.89% branches, 71.43% functions
  - `secure-transport.ts`: 64.93% lines, 85.71% branches, 71.43% functions

---

## 12. Mandatory Project Separation Verification

- **Target SaaS Workspace:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`
- **Reference Project Directory:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`SOURCE-REFERENCE/DEVICE-PRO`)
- **Status Verification Command:** `git -C "C:\Users\BigSam\Documents\DEVICE-PRO" status`
- **Output:**
  ```
  On branch main
  Your branch is up to date with 'origin/main'.
  nothing to commit, working tree clean
  ```
- **Confirmation:** DEVICE PRO remained 100% READ ONLY. No files were modified, moved, deleted, or installed.

---

## 13. Scope Boundaries & Next Phase Readiness

As instructed, this phase was strictly confined to **Phase 3.1: Security and Connection Hardening**. The following future phases have **NOT** been implemented:
- **Phase 3.2:** Declarative Field Mapping Engine (JSONPath transformation, nested structure mapping) — *Awaiting Owner Review & Authorization*.
- **Phase 3.3:** Configurable Endpoint Registry (dynamic HTTP verbs GET/POST/PUT/PATCH, custom URL parameter templating) — *Unstarted*.
- **Phase 3.4:** Bidirectional Stock & Webhook Sync with Reconciliation — *Unstarted*.
- **Stage 4:** Paystack Commercial Billing & Subscription Infrastructure — *Unstarted*.

Implementation is fully completed and verified. Awaiting owner review and explicit instruction.
