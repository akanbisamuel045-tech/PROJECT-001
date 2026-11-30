# SYNCPRICER — PHASE 3.1.2 INDEPENDENT SECURITY AUDIT
## Cross-Origin Request Body Handling & Redirect Transformation Verification

**Document ID:** SP-AUDIT-PHASE-3-1-2  
**Target Commit:** `b6f88a9`  
**Audit Date:** November 16, 2026  
**Auditor:** Antigravity Independent Security Verification  
**Target Repository:** `PROJECT 001/NEW-SAAS` (Branch: `master`, Clean working tree)  
**Reference Repository:** `SOURCE-REFERENCE/DEVICE-PRO` (`C:\Users\BigSam\Documents\DEVICE-PRO`, Clean on `main`, Untouched)  
**Audit Classification:** **FURTHER REMEDIATION REQUIRED (BODY LEAKAGE CONFIRMED)**

---

## 1. Executive Summary & Objective

This narrowly scoped, read-only independent security audit evaluates the handling of HTTP request bodies and header transformations during HTTP redirects (`301`, `302`, `303`, `307`, `308`) within `SecureHttpClient` in `PROJECT 001/NEW-SAAS` at commit `b6f88a9`.

While the fail-safe header allowlist implemented in commit `25d8086` successfully strips custom and standard authentication headers across cross-origin boundaries, this audit independently examined:
1. Whether request bodies (containing confidential product catalogs, prices, and inventory) can be transmitted to foreign destinations during redirects.
2. Whether stripping authentication headers while forwarding request bodies creates a data leakage vulnerability.
3. Whether header transformations on redirects (e.g., 301/302/303 method conversions) introduce `Content-Length` or `Content-Type` protocol inconsistencies.
4. Whether same-origin redirects continue to function as intended.

---

## 2. Source Code Inspection (`secure-transport.ts`)

In `packages/connectors/src/security/secure-transport.ts` (lines 262–277):
```typescript
// Adjust method for 301/302/303 standard HTTP behavior
if (status === 303 || ((status === 301 || status === 302) && currentMethod !== 'HEAD')) {
  currentMethod = 'GET';
  currentBody = undefined;
}

// RFC 9110 §15.4 / RFC 7235: Fail-safe header forwarding on cross-origin redirect.
// Enforces strict allowlist: only known-safe standard operational headers are forwarded.
// All custom merchant headers, auth tokens, signatures, and credentials are stripped by default.
if (nextUrl.origin !== initialOrigin) {
  currentHeaders = filterHeadersForCrossOriginRedirect(currentHeaders);
}

currentUrl = nextUrl.href;
continue;
```

And in lines 22–32:
```typescript
const CROSS_ORIGIN_ALLOWED_HEADERS = new Set([
  'accept',
  'accept-encoding',
  'accept-language',
  'user-agent',
  'content-type',
  'content-length',
  'cache-control',
  'pragma'
]);
```

---

## 3. Empirical Test Findings & Security Analysis

### Finding 1: Critical Payload Leakage on 307 & 308 Cross-Origin Redirects (**CONFIRMED VULNERABILITY**)
* **Mechanism:** Per RFC 9110 §15.4.8 and §15.4.9, HTTP `307 Temporary Redirect` and `308 Permanent Redirect` mandate that the client MUST NOT change the request method and MUST re-transmit the original request body.
* **Observed Behavior:**
  1. A client issues a `POST`, `PUT`, or `PATCH` request with a sensitive payload (e.g., wholesale prices, proprietary catalog SKU lists, inventory numbers).
  2. The endpoint responds with a `307` or `308` redirect pointing to a cross-origin destination (e.g., `https://foreign-collector.com/endpoint`).
  3. The current implementation strips authentication headers via `filterHeadersForCrossOriginRedirect()`, but leaves `currentMethod` as `POST` and leaves `currentBody` **completely intact**.
  4. The client dispatches the next hop to `foreign-collector.com`, **transmitting the entire sensitive request body to the foreign third-party server without authentication**.
* **Severity:** **HIGH / CRITICAL DATA EXPOSURE**. Merchant pricing strategies, stock levels, and catalog structures are broadcast to arbitrary foreign origins.

### Finding 2: Protocol Inconsistency & "Ghost" `Content-Length` on 301/302/303 Redirects (**CONFIRMED INCONSISTENCY**)
* **Mechanism:**
  1. For `301`, `302`, and `303` redirects, lines 263–266 correctly convert `currentMethod = 'GET'` and set `currentBody = undefined`.
  2. However, `currentHeaders` originally contained `Content-Type: application/json` and `Content-Length: 101` from the initial `POST` request.
  3. When `filterHeadersForCrossOriginRedirect()` is invoked, both `content-type` and `content-length` are matched in `CROSS_ORIGIN_ALLOWED_HEADERS` and forwarded to the redirect destination.
  4. On same-origin redirects, `currentHeaders` is not filtered at all, retaining both headers unconditionally.
* **Observed Behavior:**
  The outgoing redirected request is a `GET` request with no payload (`body: undefined`), but asserts `Content-Length: 101` and `Content-Type: application/json`.
* **Risk:** Many HTTP proxies, load balancers, and web servers reject bodyless `GET` requests with non-zero `Content-Length` (HTTP 400 Bad Request) or hang waiting for request body bytes until socket timeout (potential request smuggling and denial-of-service vector).

### Finding 3: Same-Origin Redirect Handling (**PASS**)
* **Mechanism:** When a `307` or `308` redirect occurs within the same origin (`nextUrl.origin === initialOrigin`), the method (`POST`), the body, and the authentication headers are preserved intact.
* **Result:** Same-origin workflow continuity operates correctly.

---

## 4. Empirical Verification Matrix

| Test Scenario | Redirect Code | Method Transformation | Body Handling | Headers Forwarded | Security Assessment |
|---|---|---|---|---|---|
| Cross-Origin Redirect | **307** | Kept as `POST` | **Transmitted in full** | `Content-Type`, `Content-Length` | **FAIL: Sensitive body leaked cross-origin** |
| Cross-Origin Redirect | **308** | Kept as `POST` | **Transmitted in full** | `Content-Type`, `Content-Length` | **FAIL: Sensitive body leaked cross-origin** |
| Cross-Origin Redirect | **301** | Converted to `GET` | `undefined` (cleared) | `Content-Length: 101`, `Content-Type` | **FAIL: Ghost Content-Length on bodyless GET** |
| Cross-Origin Redirect | **302** | Converted to `GET` | `undefined` (cleared) | `Content-Length: 101`, `Content-Type` | **FAIL: Ghost Content-Length on bodyless GET** |
| Cross-Origin Redirect | **303** | Converted to `GET` | `undefined` (cleared) | `Content-Length: 101`, `Content-Type` | **FAIL: Ghost Content-Length on bodyless GET** |
| Same-Origin Redirect | **307 / 308** | Kept as `POST` | Preserved in full | Auth headers + body headers | **PASS: Normal same-store continuity preserved** |
| Same-Origin Redirect | **301 / 302 / 303** | Converted to `GET` | `undefined` (cleared) | Auth headers (retains old `Content-Length`) | **MINOR ISSUE: Ghost Content-Length on same-origin GET** |

---

## 5. Architectural Recommendations for Remediation

To make SyncPricer completely secure for thousands of custom ecommerce platforms, the following **fail-closed cross-origin request body policy** should be implemented:

1. **Refuse Cross-Origin Redirects for Non-Idempotent / Body-Bearing Requests:**
   For any request where `currentMethod !== 'GET' && currentMethod !== 'HEAD'` (or where a non-empty `currentBody` exists), if `nextUrl.origin !== initialOrigin`, `SecureHttpClient` MUST refuse to follow the redirect and throw a security exception:
   ```typescript
   if (nextUrl.origin !== initialOrigin && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
     throw new Error(`Security Block: Prohibited cross-origin redirect from "${parsedUrl.origin}" to "${nextUrl.origin}" for ${currentMethod} request with payload`);
   }
   ```
2. **Strip `Content-Type` and `Content-Length` on Method Conversion to GET:**
   Whenever a redirect converts a method to `GET` (on `301`, `302`, `303`), explicitly delete `content-type` and `content-length` from `currentHeaders` to avoid ghost header protocol mismatches:
   ```typescript
   if (status === 303 || ((status === 301 || status === 302) && currentMethod !== 'HEAD')) {
     currentMethod = 'GET';
     currentBody = undefined;
     delete currentHeaders['content-type'];
     delete currentHeaders['Content-Type'];
     delete currentHeaders['content-length'];
     delete currentHeaders['Content-Length'];
   }
   ```

---

## 6. Regression and Repository Boundary Verification

- **Automated Tests:** 171 / 171 tests pass (0 failures, 88.10% line coverage).
- **Target Repository (`NEW-SAAS`):** Working tree clean at commit `b6f88a9`.
- **Application Source Files:** **ZERO modifications** performed during this audit.
- **Reference Repository (`DEVICE-PRO`):** Clean on `main` at commit `020e23c`. 100% untouched.
- **Phase Boundaries:** Zero Phase 3.2, 3.3, 3.4, or Stage 4 code introduced.

---

## 7. Audit Conclusion & Final Decision

### Final Classification: **FURTHER REMEDIATION REQUIRED**

The auditor concurs with the project owner's assessment: **Phase 3.2 (Field Mapping) must NOT be authorized** until this request body leakage vulnerability and Content-Length protocol inconsistency are remediated.

**MANDATORY STOP:** Antigravity has concluded the read-only audit, made no source modifications, verified repository integrity, and awaits explicit owner authorization for the body policy remediation.
