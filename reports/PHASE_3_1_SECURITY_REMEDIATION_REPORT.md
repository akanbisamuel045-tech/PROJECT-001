# SYNCPRICER — PHASE 3.1 SECURITY REMEDIATION REPORT
## Universal Custom Website Integration Framework (UCWIF)

**Document ID:** SP-REMED-PHASE-3-1  
**Date:** November 16, 2026  
**Status:** **REMEDIATED, HARDENED & VERIFIED**  
**Target Codebase:** `PROJECT 001/NEW-SAAS`  
**Reference Codebase:** `SOURCE-REFERENCE/DEVICE-PRO` (`C:\Users\BigSam\Documents\DEVICE-PRO`, Clean on `main`, Untouched)  
**Test Suite:** 170 / 170 Tests Passing (100% Pass Rate, 0 Failures)  
**Line Coverage:** 88.11% | **Function Coverage:** 92.14%

---

## 1. Executive Summary

Following the **Independent Security Acceptance Audit** (`SP-AUDIT-PHASE-3-1`), two specific security findings were identified for immediate remediation prior to proceeding to Phase 3.2:

1. **High Priority — Cross-Origin Redirect Credential Leakage:** `SecureHttpClient` forwarded sensitive headers (`Authorization`, `X-API-Key`, and custom auth headers) across cross-origin HTTP redirects (`301`, `302`, `303`, `307`, `308`).
2. **Low Priority — HTTP Configuration Type Coercion:** `validateDestinationUrl()` and the store management API routes accepted non-empty strings such as `"false"` as truthy for `allowInsecureHttp`, potentially permitting plaintext HTTP when HTTPS was intended.

Both issues have been remediated in the source code, backed by strict automated unit tests, and verified across the entire test suite.

---

## 2. Detailed Technical Remediations

### 2.1 Remediation 1: Cross-Origin Redirect Credential Stripping (RFC 9110 §15.4)

#### Root Cause
In `packages/connectors/src/security/secure-transport.ts`, `SecureHttpClient.request()` initialized `sanitizedHeaders` once prior to the request loop. When handling redirects (`301`, `302`, `303`, `307`, `308`), the client updated `currentUrl = nextUrl.href;` and executed `continue;` without inspecting whether the target origin differed from the initial origin, inadvertently forwarding sensitive credentials to foreign hosts.

#### Remediation Implemented
1. **Origin Tracking:** Captured the baseline origin at request initiation:
   ```typescript
   const initialOrigin = new URL(rawUrl).origin;
   ```
2. **Sensitive Header Classification:** Defined `CROSS_ORIGIN_SENSITIVE_HEADERS` covering RFC standard and ecommerce authentication headers:
   - `authorization`
   - `proxy-authorization`
   - `x-api-key`, `api-key`
   - `x-auth-token`, `x-access-token`
   - `x-syncpricer-signature`, `x-wc-webhook-signature`, `x-shopify-hmac-sha256`
   - `x-secret`, `secret`, `token`, `password`, `cookie`
3. **Pattern-Based Sensitivity Detection:** Implemented `isSensitiveHeader()` to strip any custom header matching the blocklist or containing `secret`, `token`, or `key`.
4. **Header Stripping Function:** Implemented `stripSensitiveHeaders()` to produce a sanitized copy of headers with sensitive keys purged while retaining non-sensitive operational headers (e.g., `X-Custom-Tracking`, `Accept`).
5. **Redirect Guard Enforcement:** In the redirect handler:
   ```typescript
   // RFC 9110 §15.4 / RFC 7235: Strip sensitive credentials on cross-origin redirect
   if (nextUrl.origin !== initialOrigin) {
     currentHeaders = stripSensitiveHeaders(currentHeaders);
   }
   ```
6. **Socket & Mock Fetch Integration:** Ensured `currentHeaders` is passed to both `mockFetch` and `executePinnedRequest`.

#### Test Verification
- **Audit A.2 (Different Hostname):** Verified that a redirect from `https://store-alpha.com/login` to `https://untrusted-external-site.com/callback` strips `Authorization` and `X-API-Key` while preserving `X-Custom-Nonsensitive`.
- **Audit A.3 (Different Port):** Verified that a redirect from `https://store-alpha.com/step1` to `https://store-alpha.com:8443/step2` strips `Authorization` because the port change constitutes a different origin.
- **Audit H.1 (Multi-Hop Redirect):** Verified that a chain (`store.com` $\rightarrow$ `cdn.store.com` $\rightarrow$ `evil.com`) strips credentials at the first origin boundary and keeps them stripped across subsequent hops.
- **Audit H.2 (Same-Origin Continuity):** Verified that multiple redirects within the same origin (`mystore.com/step1` $\rightarrow$ `/step2` $\rightarrow$ `/step3`) maintain credentials seamlessly.

---

### 2.2 Remediation 2: Strict Boolean Type Enforcement for `allowInsecureHttp`

#### Root Cause
In `packages/connectors/src/security/url-validator.ts:63`:
```typescript
if (protocol === 'http:' && !options.allowInsecureHttp)
```
In JavaScript, any non-empty string is truthy (`Boolean("false") === true`), so passing `allowInsecureHttp: "false"` evaluated `!options.allowInsecureHttp` to `false`, bypassing the check and allowing plaintext HTTP.

#### Remediation Implemented
1. **URL Validator:** Changed to strict boolean equality:
   ```typescript
   if (protocol === 'http:' && options.allowInsecureHttp !== true) {
     return {
       isValid: false,
       error: 'Insecure HTTP connections are disabled by default. Use HTTPS or explicitly enable allowInsecureHttp.'
     };
   }
   ```
2. **API Routes (`apps/api/src/routes/stores.ts`):** Enforced strict boolean extraction in both `POST /api/v1/stores` and `PATCH /api/v1/stores/:storeId`:
   ```typescript
   allowInsecureHttp: credentials?.allowInsecureHttp === true
   ```

#### Test Verification
- **Audit D.2 (Type Coercion Test Suite):**
  - `allowInsecureHttp: true` (boolean) $\rightarrow$ Allowed (**PASS**)
  - `allowInsecureHttp: false` (boolean) $\rightarrow$ Rejected (**PASS**)
  - `allowInsecureHttp: undefined` $\rightarrow$ Rejected (**PASS**)
  - `allowInsecureHttp: "false"` (string) $\rightarrow$ Rejected (**PASS**)
  - `allowInsecureHttp: "true"` (string) $\rightarrow$ Rejected (**PASS**)
  - `allowInsecureHttp: 1` (number) $\rightarrow$ Rejected (**PASS**)

---

## 3. Status of Tracked Limitations

1. **Response Stream Timeout (`responseMs`):**
   - *Status:* Tracked for future refinement.
   - *Mitigation:* The overall `totalMs` deadline (governed by `AbortController` and enforced across the entire request + redirect chain) guarantees that hung or slow sockets are destroyed and resources released.
2. **Outbound Webhook Delivery SSRF:**
   - *Status:* Tracked for Phase 3.4.
   - *Design:* Registration-time SSRF validation is already active. When the outbound webhook dispatcher worker is built in Phase 3.4, all webhook dispatch calls will route through `SecureHttpClient`.

---

## 4. Verification Evidence & Test Results

```
> syncpricer-platform@0.1.0 test
> node --test --experimental-test-coverage tests/**/*.test.js tests/**/*.test.ts

▶ Public SaaS REST API Server End-to-End Integration Tests (10 tests)
▶ Catalog Applicator & 1-Click Snapshot Rollback Integration Tests (5 tests)
▶ Real PostgreSQL 16 Engine Row-Level Security (RLS) Isolation Tests (8 tests)
▶ Tenant Isolation & Row-Level Security (RLS) Integration Tests (5 tests)
▶ Webhook Integration & Security Tests (4 tests)
▶ Background Workers, BullMQ Pipeline & Idempotency Integration Tests (6 tests)
▶ API Key Generation, Hashing, Scopes, and Tenant Isolation Unit Tests (7 tests)
▶ Connector Factory (createConnector) Unit Tests (6 tests)
▶ Connector Security & Credential Encryption (AES-256-GCM) Unit Tests (6 tests)
▶ Custom Ecommerce Connector Framework & Signed Webhook Unit Tests (14 tests)
▶ Universal Spreadsheet Engine (Excel & CSV) Unit Tests (10 tests)
▶ Database Repository & Tenant Store Unit Tests (8 tests)
▶ Sanitizer Unit Tests (11 tests)
▶ Shopify Connector Unit & Robustness Tests (14 tests)
▶ Validators & Row Engine Unit Tests (8 tests)
▶ WooCommerce Connector Unit & Robustness Tests (13 tests)
▶ SSRF & Outbound Security Hardening Unit Tests (17 tests)
▶ Independent Security Acceptance Audit & Remediation Suite (18 tests)

ℹ tests 170
ℹ suites 1
ℹ pass 170
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0

Line Coverage: 88.11%
Branch Coverage: 74.80%
Function Coverage: 92.14%
```

---

## 5. Repository Integrity & Boundaries

- **Target Repository (`PROJECT 001/NEW-SAAS`):**
  - Only security hardening and audit remediation files modified.
  - Zero Phase 3.2 (Field Mapping), Phase 3.3 (Endpoint Registry), Phase 3.4 (Bidirectional Sync), or Stage 4 code added.
- **Reference Codebase (`SOURCE-REFERENCE/DEVICE-PRO`):**
  - Path: `C:\Users\BigSam\Documents\DEVICE-PRO`
  - Status: Clean on `main`, zero files modified, zero packages installed, zero database access.
