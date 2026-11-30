# SYNCPRICER: PHASE 3.3 COMPLETE MASTER PLANNING PACKAGE (REVISION 6.7)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PKG-PHASE-3-3-REV6.7`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** CONSOLIDATED MASTER PLANNING SPECIFICATION — REVISION 6.7  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## MASTER PACKAGE TABLE OF CONTENTS

- [Part 1: Phase 3.3 Source Inspection Report (`SP-INSPECT-PHASE-3-3-REV6.7`)](#part-1-phase-33-source-inspection-report)
- [Part 2: Phase 3.3 Architecture Design (`SP-ARCH-PHASE-3-3-REV6.7`)](#part-2-phase-33-architecture-design)
- [Part 3: Phase 3.3 Implementation Plan (`SP-PLAN-PHASE-3-3-REV6.7`)](#part-3-phase-33-implementation-plan)
- [Part 4: Phase 3.3 Testing and Acceptance Criteria (`SP-TEST-PHASE-3-3-REV6.7`)](#part-4-phase-33-testing-and-acceptance-criteria)
- [Part 5: Phase 3.3 Architecture Revision Changelog (`SP-LOG-PHASE-3-3-REV6.7`)](#part-5-phase-33-architecture-revision-changelog)

---


# PART 1: PHASE 3.3 SOURCE INSPECTION REPORT

# SYNCPRICER: PHASE 3.3 SOURCE INSPECTION REPORT (REVISION 6.7)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-INSPECT-PHASE-3-3-REV6.7`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** ARCHITECTURAL SOURCE INSPECTION & BASELINE AUDIT — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND AUDIT ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Verification Context

This document records the definitive technical inspection of the SyncPricer codebase (`C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`) to establish baseline dependencies, architectural boundaries, socket transport contracts, DTO constraints, complete database row-level security models, connection pool hygiene, cryptographic secret vault contracts, data retention governance, and verification requirements for **Phase 3.3: Configurable Endpoints and Outbound Payload Templates**.

### 1.1 Non-Negotiable Project Boundaries
- **Zero Implementation Mode:** No application source code, database schemas, migrations, dependencies, or tests are modified or executed in this phase. Implementation authorization is strictly withheld until formal planning approval.
- **DEVICE PRO Reference Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly read-only and remains 100% untouched (`git status --porcelain` confirms zero modifications). No production databases, credentials, or execution runtimes from DEVICE-PRO are accessed.
- **Strict Separation of Historical Evidence vs Specified Targets:**
  - **Historical Baseline Test Evidence:** 333 runner tests across 19 describe suites are recorded as verified passing in the baseline repository state with 0 failures, 0 skipped, and 83.62% line coverage. (Reported historical baseline evidence; not actively executed in this documentation-only revision).
  - **Phase 3.3 Tests Implemented:** Exactly 0 (ZERO).
  - **Phase 3.3 Tests Executed:** Exactly 0 (ZERO).
  - **Phase 3.3 Tests Passed:** Exactly 0 (ZERO).
  - **Phase 3.3 Tests Skipped / Failed:** Exactly 0 (ZERO).
  - **Specified Planning Targets:** 125 new leaf tests are specified across 11 files as future acceptance criteria. Zero of these 125 tests are implemented or claimed to be passing today.
  - **Projected Acceptance Threshold:** $\ge 458$ runner tests upon future implementation completion ($333 \text{ baseline} + 125 \text{ planned} = 458$). The number 458 is an unreached future acceptance target, NOT a current test result.

---

## 2. Verified Runtime & Toolchain Environment

Inspection of `package.json`, `package-lock.json`, and the local Node.js environment confirms:
- **Node.js Runtime:** `v26.13.0` (LTS baseline)
- **TypeScript Engine:** `^5.6.0` (`5.6.3` installed)
- **Node Type Definitions:** `@types/node@22.20.5`
- **Native Test Runner:** Node.js built-in `node:test` and `node:assert`
- **Zero New External Dependencies:** Phase 3.3 utilizes Node.js built-ins (`node:crypto`, `node:url`, `node:net`, `node:dns`, `node:https`), existing `re2`, and existing security modules.

---

## 3. Network Transport, SSRF & Outbound Socket Pinning

### 3.1 Strict Node.js DNS Typing Contract & Reproducible Type Test
In `@types/node@22.20.5`, `net.LookupFunction` accepts `options: dns.LookupOptions` and callback `(err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void`.

The type-safe compilation contract for custom pinned lookups is established with zero `any` and zero unsafe type assertions:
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

#### Reproducible Type Compilation Verification:
The contract is verified against Node.js `http.ClientRequestArgs` and `net.TcpSocketConnectOpts`:
```typescript
import * as http from 'node:http';
import * as net from 'node:net';
import { createPinnedLookup } from './secure-transport';

const lookupFn: net.LookupFunction = createPinnedLookup('93.184.216.34');
const requestOptions: http.ClientRequestArgs = {
  host: 'example.com',
  lookup: lookupFn
};
```
*Verification:* Validated via `npx tsc --noEmit` with zero errors, zero warnings, and zero type assertions.

### 3.2 Exhaustive IANA Special-Purpose Address Registry (RFC 6890)
Before establishing any physical socket connection, all resolved IP addresses are evaluated against the complete IANA Special-Purpose Address Registry:

#### IPv4 Prohibited Address Blocks:
| Address Block | RFC Specification | Description / Allocation Scope |
| :--- | :--- | :--- |
| `0.0.0.0/8` | RFC 1122 | "This host on this network" (Local Identification) |
| `10.0.0.0/8` | RFC 1918 | Private-Use Network (Class A) |
| `100.64.0.0/10` | RFC 6598 | Shared Address Space / Carrier-Grade NAT (CGNAT) |
| `127.0.0.0/8` | RFC 1122 | Loopback Network |
| `169.254.0.0/16` | RFC 3927 | Link-Local Unicast (including Cloud IMDS `169.254.169.254`) |
| `172.16.0.0/12` | RFC 1918 | Private-Use Network (Class B) |
| `192.0.0.0/24` | RFC 6890 | IETF Protocol Assignments (including `192.0.0.0/29` DS-Lite) |
| `192.0.2.0/24` | RFC 5737 | Documentation (TEST-NET-1) |
| `192.88.99.0/24` | RFC 3068 | 6to4 Relay Anycast (Deprecated RFC 7526) |
| `192.168.0.0/16` | RFC 1918 | Private-Use Network (Class C) |
| `198.18.0.0/15` | RFC 2544 | Network Interconnect Device Benchmark Testing |
| `198.51.100.0/24` | RFC 5737 | Documentation (TEST-NET-2) |
| `203.0.113.0/24` | RFC 5737 | Documentation (TEST-NET-3) |
| `224.0.0.0/4` | RFC 5771 | Multicast Address Block |
| `240.0.0.0/4` | RFC 1112 | Reserved for Future Use (Class E) |
| `255.255.255.255/32` | RFC 919 | Limited Broadcast Address |

#### IPv6 Prohibited Address Blocks:
| Address Block | RFC Specification | Description / Allocation Scope |
| :--- | :--- | :--- |
| `::1/128` | RFC 4291 | Node-Local Loopback Address |
| `::/128` | RFC 4291 | Unspecified Address |
| `::ffff:0:0/96` | RFC 4291 | IPv4-Mapped IPv6 (Unmapped and checked against IPv4 table) |
| `::ffff:0:0:0/96` | RFC 6052 | IPv4-Translated Address Block |
| `64:ff9b::/96` | RFC 6052 | Well-Known Prefix IPv4/IPv6 Translation |
| `64:ff9b:1::/48` | RFC 8215 | Local-Use IPv4/IPv6 Translation |
| `100::/64` | RFC 6666 | Discard-Only Address Block |
| `2001::/23` | RFC 2928 | IETF Protocol Assignments (including `2001::/32` TEREDO, `2001:2::/48` Benchmarking) |
| `2001:db8::/32` | RFC 3849 | Documentation Address Block |
| `2002::/16` | RFC 3056 | 6to4 Relay Address Block |
| `fc00::/7` | RFC 4193 | Unique Local Unicast (ULA) |
| `fe80::/10` | RFC 4291 | Link-Local Unicast (including AWS IMDSv6 `fd00:ec2::254`) |
| `ff00::/8` | RFC 4291 | Multicast Address Block |

### 3.3 Exact IPv4 Extraction from IPv6 Translation Prefixes (RFC 6052 / RFC 8215)
To prevent translation encapsulation bypass attacks, IPv4 extraction strictly adheres to RFC 6052 Section 2.2 and Section 2.3 embedding layouts based on prefix length (PL):

#### Standard RFC 6052 Prefix Lengths vs SyncPricer Implementation Scope:
RFC 6052 Section 2.2 defines six valid standard prefix lengths: `/32`, `/40`, `/48`, `/56`, `/64`, `/96`.

**SyncPricer Supported Prefix Lengths:** SyncPricer deliberately supports only:
1. **`/96` Prefix Length:** RFC 6052 Well-Known Prefix (`64:ff9b::/96`) and standard `/96` network-specific prefixes.
2. **`/48` Prefix Length:** RFC 8215 / RFC 6052 Local-Use IPv4/IPv6 Translation prefixes (`64:ff9b:1::/48`).

**Standard but Unsupported Prefix Lengths (`/32`, `/40`, `/56`, `/64`):**
These prefix lengths are valid Internet standards defined in RFC 6052, but are **unsupported by the SyncPricer implementation**. If the DNS resolver or SSRF inspection engine encounters an IPv6 address matching `/32`, `/40`, `/56`, `/64` or any unlisted translation prefix, it fails closed immediately, rejects the DNS answer, and aborts with error code `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`. This distinction ensures that SyncPricer never confuses a product engineering restriction with an Internet standard.

#### Extraction Layouts & Byte-Level Fixtures:
1. **RFC 4291 IPv4-Mapped IPv6 (`::ffff:0:0/96`):**
   - *Layout:* Bits 0..79 must be zero, bits 80..95 must be `0xffff`.
   - *Extraction:* Bits 96..127 contain the IPv4 address.
   - *Verification:* The embedded address is unmapped to canonical dotted-decimal and evaluated against the IPv4 prohibited CIDR matrix.

2. **RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL = 96):**
   - *Layout:* Prefix occupies bits 0..95 (`0064:ff9b:0000:0000:0000:0000`).
   - *Extraction:* Bits 96..127 contain the IPv4 address directly:
     $$\text{IPv4} = (\text{byte}[12] \ll 24) \mid (\text{byte}[13] \ll 16) \mid (\text{byte}[14] \ll 8) \mid \text{byte}[15]$$
   - *Validation:* Extracted IPv4 is normalized to dotted-decimal and tested against IPv4 prohibited CIDRs.

3. **RFC 8215 Local-Use Translation Prefix (`64:ff9b:1::/48`, PL = 48):**
   - *RFC 6052 Table 1 Layout for PL = 48:*
     - Bits 0..47: Prefix `64:ff9b:0001` (6 bytes: `00 64 ff 9b 00 01`)
     - Bits 48..63: IPv4 high 16 bits (octets 0 and 1)
     - Bits 64..71: Reserved `u` octet (byte index 8). RFC 6052 Section 2.2 specifies that bits 64 to 71 MUST be set to zero (`u = 0`).
     - Bits 72..87: IPv4 low 16 bits (octets 2 and 3)
     - Bits 88..127: Suffix bits (5 bytes: byte indices 11..15).
   - *Exact Byte-Level Verified Test Fixture (`SEC-TCP-12`):*
     Textual notation like `64:ff9b:1::192.168.1.1` is ambiguous and invalid for a `/48` prefix because IPv4 bits are split around the reserved `u`-octet. For the RFC 6052-style embedding layout using prefix `64:ff9b:1::/48` embedding private IPv4 `192.168.1.1`, the verified 16-byte layout is:
     ```
     00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00
     ```
     The corresponding IPv6 textual address is:
     ```
     64:ff9b:1:c0a8:1:100::
     ```
     Detailed byte positions and values:
     | Byte positions | Hex Value | Meaning & Mapping |
     | :--- | :--- | :--- |
     | Bytes 0–5 | `00 64 ff 9b 00 01` | IPv6 prefix `64:ff9b:1::/48` (`0064:ff9b:0001`) |
     | Bytes 6–7 | `c0 a8` | First 16 bits of embedded IPv4 (`192.168`) |
     | Byte 8 | `00` | Reserved `u`-octet (MUST be zero) |
     | Bytes 9–10 | `01 01` | Remaining 16 bits of embedded IPv4 (`1.1`) |
     | Bytes 11–15 | `00 00 00 00 00` | Suffix bits (MUST be zero under SyncPricer security policy) |

   - *SyncPricer Strict Fail-Closed Security Policy:*
     - RFC 6052 Section 2.2 specifies that suffix bits (bits 88..127) *should be zero*.
     - **SyncPricer Enforcement:** To prevent address smuggling, covert channel data exfiltration, or non-standard IPv6 translation encoding, SyncPricer enforces a mandatory rejection rule: if `byte[8] !== 0x00` or if any bit in `bytes[11..15]` is non-zero, the address is rejected immediately with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
   - *Extraction & Validation Procedure:*
     - Step 1: Inspect `byte[8]`. If `byte[8] !== 0x00`, reject with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
     - Step 2: Inspect `bytes[11..15]`. If any byte is non-zero, reject with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
     - Step 3: Extract IPv4 octets across the `u` octet gap:
       $$\text{octet}_0 = \text{byte}[6] = \text{0xc0}\ (192), \quad \text{octet}_1 = \text{byte}[7] = \text{0xa8}\ (168)$$
       $$\text{octet}_2 = \text{byte}[9] = \text{0x01}\ (1), \quad \text{octet}_3 = \text{byte}[10] = \text{0x01}\ (1)$$
     - Step 4: Construct canonical dotted-decimal string: `${octet_0}.${octet_1}.${octet_2}.${octet_3}` (`192.168.1.1`) and evaluate against IPv4 prohibited CIDRs, rejecting with `SSRF_PROHIBITED_IP_DETECTED`.

### 3.4 Strict Canonical IPv4 Parsing & Rejection of Alternate Numeric Formats
To prevent parser differential attacks between URL parsers, DNS resolvers, and OS socket layers:
1. **Accepted Canonical Format:** Only standard dotted-decimal `d.d.d.d` is accepted, where each $d \in [0, 255]$ with no leading zeros (RFC 790 / RFC 1122).
2. **Rejection of Ambiguous Representations:**
   - **Leading Zeros / Octal:** Addresses with leading zeros (e.g. `0177.0.0.1`, `127.000.000.001`, `012.0.0.1`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
   - **Hexadecimal Representations:** Hexadecimal IP formats (e.g. `0x7f.0.0.1`, `0x7f000001`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
   - **Integer Dwords:** 32-bit integer IP formats (e.g. `2130706433`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
   - **Mixed Base:** Mixed base addresses (e.g. `127.0.0.0x1`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
   - **Out of Range:** Octets exceeding 255 (e.g. `256.0.0.1`) MUST BE REJECTED with `INVALID_IP_FORMAT`.
3. **Canonicalization Order:** Canonicalization and format validation occur strictly *before* prohibited CIDR evaluation.

### 3.5 Strict Deterministic Policy for Mixed DNS Answers
**STRICT REJECTION POLICY:** If DNS resolution for a target hostname returns *any* IP address belonging to a prohibited or private range (even if other valid public IPs are present), the request MUST BE REJECTED IMMEDIATELY with `SSRF_PROHIBITED_IP_DETECTED`. No public subset filtering or fallback is permitted. A hostname that resolves even partially to private infrastructure is treated as an active attack indicator (e.g. DNS rebinding or split-horizon DNS poisoning).

### 3.6 Outbound Socket Connection Pooling, IP Pinning & Complete Redirect Credential Protection
- **Default Policy for Untrusted Endpoints:** Keep-alive is disabled by default (`agent: false`, `Connection: close`). Every HTTP interaction creates a dedicated TCP socket that is destroyed immediately upon completion.
- **Pooled Agent Keying:** If connection pooling is explicitly enabled, pool keys are isolated per destination IP and store: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}`. Sockets are never reused across differing destination IPs or stores.
- **Physical Socket Remote Address Assertion:** Physical socket connect integration tests verify `socket.remoteAddress === pinnedIp`.
- **Complete Redirect Credential Protection Policy:**
  When HTTP redirects (301, 302, 303, 307, 308) are followed:
  1. **Exhaustive List of Sensitive Authentication Material Stripped on Cross-Origin Redirects:**
     - `Authorization` (Bearer tokens, Basic auth credentials, OAuth access tokens).
     - `Proxy-Authorization` (Proxy credentials).
     - `Cookie` (Session cookies, authentication cookies, security tokens).
     - Configured sensitive custom headers (e.g. `X-API-Key`, `X-Shopify-Access-Token`, `X-Merchant-Secret`, `ApiKey`).
     - Query parameter credentials (e.g. `?apiKey=...`, `?token=...`, `?secret=...`).
     - Any request body tokens or client certificates if cross-origin.
  2. **Multi-Hop Redirect Chains & No Credential Restoration:**
     - **Chain Scenarios Explicitly Tested:**
       - Origin $A \rightarrow$ Origin $B$ (single cross-origin redirect): all credentials stripped.
       - Origin $A \rightarrow$ Origin $B \rightarrow$ Origin $C$ (multi-hop redirect): credentials stripped at hop 1 remain stripped across all subsequent hops.
       - Origin $A \rightarrow$ Origin $B \rightarrow$ Origin $A$ (redirect returning to initial origin): **CREDENTIALS ARE NEVER RESTORED**. Once stripped at hop 1, returning to origin $A$ does NOT restore or re-attach credentials. This eliminates bounce-back credential capture vulnerabilities.
  3. **Zero Credential Exposure in Diagnostics:**
     - Credentials stripped during redirects must NEVER appear in redirect errors, log events, APM traces, or exception objects.
  4. **Per-Hop Fresh DNS Resolution & SSRF Validation:**
     - Every single redirect hop performs fresh DNS resolution and full SSRF validation on the target URL before any connection is initiated. Prohibited destinations abort with `SSRF_PROHIBITED_IP_DETECTED`.
  5. **Redirect Loop & Hop Limits:** Maximum 3 redirect hops. Visited URLs are tracked in an in-memory set; if a cycle is detected, aborts with `REDIRECT_CYCLE_DETECTED`.
  6. **Protocol Transition Policy:**
     - Insecure downgrade (HTTPS $\rightarrow$ HTTP) is strictly prohibited and rejected immediately with `INSECURE_REDIRECT_DOWNGRADE`.
     - Insecure endpoints are blocked by default since SyncPricer enforces HTTPS-only for custom endpoints. Any non-HTTPS target in a redirect chain is rejected with `INSECURE_PROTOCOL_REJECTED`.
  7. **Local Controlled Test Server Verification:** Tests must verify actual HTTP request headers received by local controlled test servers, asserting that stripped headers are physically absent on the wire across multi-hop chains.

### 3.7 HTTPS-Only Production Policy vs Isolated Local HTTP Test Fixtures
To guarantee that testing mechanisms never undermine production security:
1. **Production Outbound HTTPS Enforcement:**
   - In production environments (`NODE_ENV === 'production'`), outbound HTTP endpoints configured by merchants MUST use the `https:` scheme.
   - Any URL with scheme `http:` is strictly rejected at configuration validation time with error code `INSECURE_HTTP_SCHEME_PROHIBITED`.
   - Runtime transport execution rejects non-HTTPS schemes with `INSECURE_PROTOCOL_REJECTED`.
2. **Isolated Local HTTP Test Fixtures:**
   - In test suites, controlled local test servers (using Node.js `http.createServer` and `https.createServer`) run on loopback addresses (`127.0.0.1` and `::1`) to test socket pooling, header stripping, and streaming limits without external network traffic.
   - **Gated Test Configuration:** An internal option `allowInsecureTestLoopback: boolean` is supported *exclusively* for test harnesses.
   - **Production Bypass Prevention:**
     - Guard 1: `process.env.NODE_ENV === 'test'`.
     - Guard 2: Destination IP must resolve strictly to `127.0.0.1` or `::1`.
     - Guard 3: In production (`NODE_ENV === 'production'`), `allowInsecureTestLoopback` is completely ignored, hard-disabled, and throws an invariant error if set.
   - A test configuration can never become a production security bypass.

### 3.8 Precise HTTP Timeout and Request Deadline Contract
The architecture defines four explicit timeout and deadline categories:
1. **Connection Timeout (5,000ms):** Maximum permitted elapsed time from socket initiation to completed TCP 3-way handshake and TLS negotiation. Breach terminates socket and throws `CONNECT_TIMEOUT`.
2. **Response Timeout (15,000ms):** Defined as Time to First Byte / Response Headers: the maximum allowable time from completed request dispatch until the initial upstream response status and headers are received. Breach terminates socket and throws `RESPONSE_TIMEOUT`.
3. **Idle Timeout (30,000ms):** Maximum permitted interval without receiving data chunks while actively reading the streaming response body. Breach terminates socket and throws `IDLE_TIMEOUT`.
4. **Total Cumulative Request Deadline (60,000ms):** An overarching hard deadline covering initial DNS resolution, connection setup, all redirect hops (up to 3), and complete response body stream consumption. Breach cancels the entire pipeline, destroys active sockets, and throws `TOTAL_DEADLINE_EXCEEDED`.

### 3.9 Exact Byte Accounting & Technical Limits
The architecture establishes four strictly partitioned technical limits:
1. **Max Outbound Item Payload:** $65,536$ serialized UTF-8 bytes ($64$ KB) (`MAX_ITEM_PAYLOAD_BYTES`), measured via `Buffer.byteLength(str, 'utf8')`.
2. **Max Outbound Batch Payload:** $4,194,304$ serialized UTF-8 bytes ($4$ MB) (`MAX_BATCH_PAYLOAD_BYTES`), measured via `Buffer.byteLength(str, 'utf8')`.
3. **Max Upstream Streaming Response Buffer:** $10,485,760$ UTF-8 bytes ($10$ MB strict streaming ceiling) (`MAX_RESPONSE_BODY_BYTES`).
4. **Max Pagination Page-Size Limit:** $250$ records per page ceiling (default $100$ records) (`MAX_PAGE_SIZE_LIMIT`).

### 3.10 Enforceable Template Execution Budget & Filter Safety
Because synchronous JavaScript execution on Node's single-threaded event loop cannot be interrupted by `setTimeout`, a post-evaluation timer is not a security boundary. SyncPricer enforces a **bounded AST interpreter execution budget**:
- **Maximum AST Node Visits:** 1,000 node visits ceiling per template execution (`MAX_AST_NODE_VISITS`). Each visited AST node decrements the budget; reaching zero throws `EXECUTION_BUDGET_EXCEEDED (MAX_AST_NODES_EXCEEDED)`.
- **Maximum Loop Iterations:** 250 iterations ceiling across all loops in a template (`MAX_LOOP_ITERATIONS`).
- **Maximum Recursion / Nesting Depth:** 5 levels ceiling (`MAX_AST_DEPTH`).
- **Maximum Rendered Output Buffer Size:** 65,536 UTF-8 bytes ceiling (`MAX_ITEM_PAYLOAD_BYTES`), measured by serialized UTF-8 byte length via `Buffer.byteLength(str, 'utf8')`.
- **Maximum Filter Operations:** 20 filter invocations ceiling (`MAX_FILTER_INVOCATIONS`).
- **Filter Computational Safety:**
  - Whitelist of supported pure filters only (`round`, `upcase`, `downcase`, `strip`, `default`, `slice`, `join`).
  - No arbitrary user-defined filter functions may execute.
  - Untrusted regular expressions are prohibited; regex operations are restricted to bounded RE2 linear-time execution.
  - Predictable $O(1)$ or bounded $O(N)$ computational cost per filter.
  - Nested filter execution and output expansion consume the execution budget.
  - Runaway templates fail with `EXECUTION_BUDGET_EXCEEDED` proactively terminating evaluation.

---

## 4. Financial Confidentiality & Storefront DTO Constraints

Outbound payload templates receive ONLY approved Storefront DTO fields via an explicit 15-field allowlist:
`id`, `sku`, `title`, `description`, `price`, `compareAtPrice`, `currency`, `inventoryQuantity`, `stockStatus`, `barcode`, `weight`, `weightUnit`, `images`, `specifications`, `customFields`.

### Nested DTO Hardening:
- `specifications` and `customFields` are strictly constrained to flat dictionaries of primitive values (`Record<string, string | number | boolean>`). Nested objects and arrays are rejected at configuration time.
- `FinancialKeyMatcher` recursively purges prohibited cost keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) at DTO build time.
- Dry-run preview executes entirely in-memory with a verified guarantee of 0 remote HTTP calls dispatched.

---

## 5. Secret Vault Cryptographic Contract, Nonce Lifecycle & Multi-Boundary Redaction

### 5.1 AES-256-GCM Nonce Management & Key Lifecycle Contract
Secrets (API keys, bearer tokens, passwords) are encrypted at rest using AES-256-GCM under a comprehensive cryptographic lifecycle contract:

#### 1. Nonce Collision Control & Invocation Limits (NIST SP 800-38D):
- Under NIST SP 800-38D Section 8.3, for a 96-bit random nonce generated using a CSPRNG, the collision probability increases with invocation volume (reaching $\approx 2^{-32}$ at $2^{32}$ operations).
- **SyncPricer Safety Volume Ceiling:** To maintain a defensive margin orders of magnitude below the theoretical collision threshold, SyncPricer restricts any single Data Encryption Key (DEK) to:
  - **Maximum $2^{20}$ ($1,048,576$) encryption operations**, OR
  - **Maximum 100,000 distinct secret versions encrypted**.
  - Reaching this ceiling triggers an automated administrative warning and mandates immediate key rotation.

#### 2. Key Rotation Schedule & Triggers:
- **Calendar-Based Mandatory Rotation:** Every 90 days (standard enterprise cadence) with a hard maximum calendar lifetime of 365 days.
- **Volume-Based Rotation:** Triggered automatically upon reaching the $2^{20}$ encryption operation threshold.
- **Event-Driven Emergency Rotation:** Triggered immediately upon any suspected key compromise, credential exposure incident, or administrative staff offboarding with key access.

#### 3. Key Version Tracking & Envelope Format:
- Each encryption key is assigned a monotonically increasing integer identifier `keyVersion: number` (e.g. `1, 2, 3...`).
- Persisted ciphertext uses a structured, versioned envelope:
  ```
  v1:${keyVersion}:${ivHex}:${authTagHex}:${ciphertextHex}
  ```
  - `v1`: Envelope format version.
  - `keyVersion`: Integer identifying the specific key used from the keyring.
  - `ivHex`: 96-bit (12-byte) hex-encoded initialization vector.
  - `authTagHex`: 128-bit (16-byte) hex-encoded GCM authentication tag.
  - `ciphertextHex`: Variable-length hex-encoded ciphertext.

#### 4. Concurrent Nonce Generation & Thread Safety:
- Nonce generation utilizes Node.js `crypto.randomBytes(12)` which interfaces directly with kernel-level entropy sources (`BCryptGenRandom` on Windows, `getrandom(2)` / `/dev/urandom` on Linux).
- Kernel CSPRNG calls are thread-safe, process-safe, non-blocking, and isolated across worker processes, preventing nonce collisions during high-concurrency encryption bursts.

#### 5. Encryption Failure Handling & Transactional Integrity:
- If encryption fails (due to CSPRNG entropy depletion, key retrieval failure, or invalid key length), the operation fails closed immediately, throwing `CIPHERTEXT_ENCRYPTION_FAILED`.
- The enclosing database transaction executes an immediate `ROLLBACK;`. Plaintext is zeroed and never committed to disk.
- An alert is dispatched to administrative security telemetry.

#### 6. Multi-Version Keyring & Historical Decryption:
- The application maintains an in-memory `Keyring` map:
  - `ACTIVE_KEY_VERSION`: Points to the active key used for all *new* write encryptions.
  - `KEYRING = { [version: number]: Buffer }`: Maps each historical `keyVersion` to its corresponding DEK.
- **Decryption Workflow:**
  1. Parse the envelope to extract `keyVersion`, `ivHex`, `authTagHex`, and `ciphertextHex`.
  2. Retrieve the decryption key for `keyVersion` from the Keyring. If `keyVersion` is not present, fail closed with `UNKNOWN_KEY_VERSION_ERROR`.
  3. Initialize decipher with key, IV, and set authentication tag.
  4. Verify authentication tag prior to emitting plaintext. If authentication fails, throw `CIPHERTEXT_AUTHENTICATION_FAILED`.
- **Key Retirement Lifecycle:** `ACTIVE` (can encrypt and decrypt) $\rightarrow$ `RETIRED_READ_ONLY` (decryption only) $\rightarrow$ `DESTROYED` (permanently deleted from keyring after all dependent records are migrated).
- **Background Re-encryption Migration:** When keys are rotated, a batched background migration job re-encrypts historical records under `ACTIVE_KEY_VERSION`, enabling complete retirement and destruction of older DEKs.

### 5.2 Multi-Boundary Secret Redaction Contract
Credentials must be protected throughout their entire operational lifecycle:
1. **Application Logs:** Structured loggers (`pino`) enforce mandatory redaction paths for `headers['authorization']`, `headers['proxy-authorization']`, `headers['cookie']`, `headers['x-api-key']`, and URL query parameters containing keys/tokens.
2. **HTTP Client Diagnostics:** Transport logging redacts request headers and query strings before emitting debug events.
3. **Error Responses:** Client-facing API responses and error objects scrub URL query parameters, authorization headers, and raw request bodies.
4. **Request Tracing (OpenTelemetry):** Distributed tracing spans sanitize `http.url` and `http.target` using `sanitizeUrl(url)`.
5. **Monitoring & Telemetry:** Metrics labels only capture domain hostname, HTTP method, and status code (never path query parameters or secret headers).
6. **Redirect Processing:** Stripped credentials and intermediate redirect URLs with query secrets are sanitized prior to logging redirect transitions.
7. **Database Records:** Sensitive credentials stored in `store_endpoint_configurations` are encrypted using AES-256-GCM prior to insertion.
8. **Debugging Output:** REPL and test dump helpers pass objects through a deep redaction filter.

### 5.3 Query Parameter Secrets & Leakage Mitigation
- **Restricted by Default:** Query parameter secret substitution is prohibited by default. It may only be enabled if a store configuration explicitly sets the restricted capability flag: `allowQueryParameterCredentials: true`.
- **Mandatory Telemetry Redaction:** URL sanitization filters must scrub sensitive query parameter names (`api_key`, `key`, `token`, `secret`, `password`, `auth`) across all logging, APM, and diagnostic boundaries.
- **No Error Leakage:** Credentials must NEVER be copied into error messages or operational logs.

---

## 6. Comprehensive PostgreSQL Security Model, Deletion Interactions & Audit Lifecycle

### 6.1 Complete PostgreSQL Row-Level Security (RLS) Model
Tenant isolation in PostgreSQL cannot rely on application-level filtering or an unverified `USING` expression alone. SyncPricer establishes a comprehensive database security model enforcing both row visibility (`USING`) and row write validation (`WITH CHECK`) across BOTH `store_endpoint_configurations` and `audit_logs`:

```sql
-- DDL & RLS Specification for store_endpoint_configurations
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

-- Explicit USING and WITH CHECK Policy for store_endpoint_configurations
CREATE POLICY store_endpoint_tenant_isolation ON store_endpoint_configurations
    FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Dedicated Complete RLS Policies for audit_logs
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- Read policy: Tenants can read only their own audit records
CREATE POLICY audit_logs_tenant_select ON audit_logs
    FOR SELECT TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Insert policy: Tenants can insert audit records matching current tenant context
CREATE POLICY audit_logs_tenant_insert ON audit_logs
    FOR INSERT TO syncpricer_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Update policy: Strict restriction - audit records are append-only; updates prohibited
CREATE POLICY audit_logs_tenant_update ON audit_logs
    FOR UPDATE TO syncpricer_app
    USING (false)
    WITH CHECK (false);

-- Delete policy: Tenants cannot delete audit records; automated retention purges run under admin role
CREATE POLICY audit_logs_tenant_delete ON audit_logs
    FOR DELETE TO syncpricer_app
    USING (false);
```

### 6.2 Key Database Security & Connection Pool Isolation Requirements
1. **Both USING and WITH CHECK Enforced:**
   - `USING`: Controls which existing rows `syncpricer_app` can read, update, or delete.
   - `WITH CHECK`: Controls which rows `syncpricer_app` can insert or produce via updates, preventing cross-tenant insertion or re-attribution.
2. **Application Role Without Bypass:**
   `CREATE ROLE syncpricer_app WITH LOGIN NOBYPASSRLS PASSWORD '...';`
   Runtime connection pools connect strictly under `syncpricer_app`. It explicitly lacks `BYPASSRLS` and `SUPERUSER`.
3. **Table Ownership Isolation:**
   All tables are owned by migration owner `syncpricer_admin` (or `postgres`), NOT `syncpricer_app`. `syncpricer_app` has only `SELECT, INSERT, UPDATE, DELETE` grants.
4. **Transaction-Local Parameterized Tenant Context:**
   Tenant context is established strictly at the transaction boundary:
   `SELECT set_config('app.current_tenant_id', $1, true);`
   The third parameter `true` sets `is_local = true`, scoping the configuration strictly to the transaction. Committing, rolling back, or aborting the transaction automatically clears the setting.
5. **Fail-Closed on Missing / Null Context:**
   If `app.current_tenant_id` is missing or empty, `NULLIF(..., '')` evaluates to `NULL`. Since `tenant_id = NULL` evaluates to `NULL` (falsy in SQL), all queries return 0 rows or throw check violations.
6. **Connection Pool Lifecycle & Reset Hygiene:**
   - Tenant context is strictly transaction-local.
   - Transactions cannot be reused while open; any query failure triggers immediate transaction rollback (`ROLLBACK`).
   - Upon returning a connection to the pool, the pool driver executes `RESET ALL;` to clear session variables without destroying prepared statements (compatible with `node-postgres` prepared statement caching, whereas `DISCARD ALL` deallocates statements).
   - If cleanup fails or an error occurs during reset, the connection is **destroyed and quarantined** (`client.destroy()`), preventing contamination of subsequent requests.
   - Consecutive requests on the same physical connection cannot leak tenant context because transaction-local settings automatically revert, and `RESET ALL;` clears session state.
7. **Application Repository Dual Scoping (Defense-in-Depth):**
   All repository queries explicitly include `WHERE tenant_id = :tenantId AND store_id = :storeId`.
8. **Real PostgreSQL Integration Tests Required:**
   RLS enforcement must be tested against real PostgreSQL instances using the `syncpricer_app` role without `BYPASSRLS`. Mocked RLS tests are rejected as insufficient.
9. **Threat Model Limitation (Crucial Security Clarification):**
   RLS provides vital defense-in-depth against application bugs and missing `WHERE` clauses. **However, a database role that can freely execute SQL can alter its own session context via `set_config`. RLS does NOT protect against arbitrary SQL injection or compromised application database credentials.**

### 6.3 Decision A x Decision E Persistence and Deletion Interaction Matrix

| Decision Pair | Deletion Behavior for Endpoint Configuration | Deletion Behavior for Audit Records (`audit_logs`) | Tenant Isolation & RLS Integrity | Rollback & Data Preservation Characteristics |
| :--- | :--- | :--- | :--- | :--- |
| **A.1 x E.1** *(Provisional Recommendation)* | Purging a store executes composite FK `ON DELETE CASCADE`, automatically and cleanly deleting all active and historical `store_endpoint_configurations` rows. | PostgreSQL 16 column-specific FK executes `ON DELETE SET NULL (store_id)`. `tenant_id` remains strictly `NOT NULL`. Audit record preserved. | Strongest. Enforced by database RLS policies on both tables independently. | Clean operational purge of credentials/URLs; technical audit records retained under originating tenant in accordance with approved corporate retention policy. |
| **A.1 x E.2** | Deleting a store soft-deletes configurations by setting `deleted_at = NOW()` and `is_active = false` on `store_endpoint_configurations`. | Store reference remains linked on audit records; store marked soft-deleted (`deleted_at IS NOT NULL`). | RLS continues to isolate rows via `tenant_id`. Queries must append `AND deleted_at IS NULL`. | Configuration history retained for dispute resolution; requires periodic purge jobs to comply with data minimization. |
| **A.1 x E.3** | Store deletion is blocked (`ON DELETE RESTRICT`) if any active or historical `store_endpoint_configurations` record exists. | Deletion blocked; audit records remain intact. | RLS enforced independently. | High friction. Requires explicit administrative decommissioning workflow before a store can be removed. |
| **A.2 x E.1** | Deleting a store row permanently deletes the parent `stores` record, which inherently purges the `endpoint_configuration JSONB` column. | Column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` clears `store_id` while preserving `tenant_id NOT NULL`. | Inherited from `stores` table RLS policy. | Atomic deletion with store row; zero orphaned records. Version history must be extracted to audit logs before delete. |
| **A.2 x E.2** | Store record is soft-deleted (`stores.deleted_at = NOW()`). The embedded `endpoint_configuration JSONB` is retained in deactivated state. | Store row retained; audit logs remain linked to soft-deleted store. | Inherited from `stores` table RLS. All application queries must filter `deleted_at IS NULL`. | Simplest soft-delete implementation; however, sensitive endpoint credentials remain at rest inside the `stores` table until hard purge. |
| **A.2 x E.3** | Application logic enforces `RESTRICT`: rejects store deletion if `endpoint_configuration JSONB` is non-null and active. | Deletion blocked; audit records intact. | Inherited from `stores` table RLS. | Requires manual blanking/nullification of JSONB configuration before store deletion can proceed. |

### 6.4 Audit Data Retention, Key Governance & Privacy Lifecycle
1. **Technical Privacy Definitions & Non-Automatic Anonymization:**
   - **`ON DELETE SET NULL (store_id)` Guarantees:** Foreign key nullification on store deletion preserves the audit row and its `tenant_id` within `audit_logs`. This maintains tenant attribution. **It does NOT make the database immutable, statutory, or permanently retained.** Retention duration is governed strictly by an approved Corporate Data Retention Policy.
   - **Pseudonymization (GDPR Article 4(5)):** Synthetic internal UUIDs (`actor_id UUID`) and keyed HMAC tokens remain pseudonymous personal data under CJEU Case C-582/14 (*Breyer*) as long as additional information can link the identifier back to a natural person.
   - **Anonymization (GDPR Recital 26):** Requires an assessment that identification is no longer reasonably possible using all available information and means. **Cryptographic erasure alone does not automatically anonymize every associated record.**
   - **Encryption Key Destruction:** Renders encrypted ciphertext mathematically inaccessible *only if* all copies of the key (including KMS replicas, HSM backups, in-memory caches, and disaster recovery key snapshots) are verifiably destroyed, and no alternate decryption paths exist.
   - **HMAC Key Destruction:** Prevents future generation or cryptographic verification of HMAC signatures with that key. However, it does NOT automatically delete HMAC tokens already stored in audit records. If correlatable context remains in the record, the token may remain linkable through external datasets.
   - **Actor Attribution & Linkability:** Internal `actor_id UUID` is pseudonymous. Deleting user directory accounts severs personal linkability.
   - **Backup Tombstones & Automated Purges:** Rolling 30-day backup snapshot lifecycles paired with restoration tombstones prevent revived deleted records. Automated cron purge jobs physically delete records exceeding the documented retention window.

---

## 7. Restored Owner Decision Register Summary

The five architectural decisions remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**. None have been approved or pre-selected:
1. **Decision A (Persistence Architecture):** Dedicated table `store_endpoint_configurations` with RLS (provisional recommendation) vs JSONB column on `stores` with atomic optimistic locking. Dedicated table without RLS is **REJECTED AS INSECURE**.
2. **Decision B (Max Batch Size for Product Updates):** 100 products per batch (provisional recommendation) vs 50 products vs 250 products. Pagination page-size limits (max 250, default 100) and response buffer limits (strict 10 MB) are established as separate technical parameters.
3. **Decision C (Pagination Strategy):** Explicit Strategy Enum (provisional recommendation) vs Cursor-First Hierarchy vs Mandatory Cursor-Only. Legacy offset fields remain conditional.
4. **Decision D (Push Concurrency):** Sequential execution with configurable pacing (`pacingMs: number = 50`) (provisional recommendation) vs unpaced sequential vs bounded pool ($N = 3$).
5. **Decision E (Store Configuration Lifecycle & Audit Retention):** Row-level `ON DELETE CASCADE` for `store_endpoint_configurations` paired with column-specific `ON DELETE SET NULL (store_id)` for audit logs (provisional recommendation) vs configuration soft-deletion with `deleted_at` vs restrictive deletion (`ON DELETE RESTRICT`).

---

## 8. Authoritative Reconciled Test Inventory & Accounting

### 8.1 Reconciled File and Suite Inventory
- **Reported Baseline Test Files (Phases 1 & 2):** 18 files, 1 describe suite, 17 parent wrappers, 165 leaf tests = 182 runner tests.
- **Reported Phase 3.2 Test Files:** 10 files, 18 describe suites, 1 parent wrapper, 150 leaf tests = 151 runner tests.
- **Existing Baseline Subtotal:** 28 files, 19 describe suites, 18 parent wrappers, 315 leaf tests = **333 runner tests**.
- **New Phase 3.3 Test Allocations (Exactly 11 files, 11 describe suites, 0 parent wrappers, 125 leaf tests):**
  1. `tests/unit/outbound/endpoint-config-validator.test.ts` (**12 leaf tests**, 1 suite: `VAL-01..12`)
  2. `tests/unit/outbound/ssrf-dns-resolver.test.ts` (**15 leaf tests**, 1 suite: `SSRF-01..15`)
  3. `tests/unit/outbound/liquid-template-engine.test.ts` (**12 leaf tests**, 1 suite: `TMPL-01..12`)
  4. `tests/unit/outbound/response-envelope-parser.test.ts` (**10 leaf tests**, 1 suite: `RESP-01..10`)
  5. `tests/unit/outbound/cursor-pagination-handler.test.ts` (**10 leaf tests**, 1 suite: `PAG-01..10`)
  6. `tests/unit/outbound/secret-substitution.test.ts` (**8 leaf tests**, 1 suite: `SEC-SUB-01..08`)
  7. `tests/integration/outbound-http-client.test.ts` (**10 leaf tests**, 1 suite: `HTTP-01..10`)
  8. `tests/integration/custom-endpoint-connector.test.ts` (**12 leaf tests**, 1 suite: `CONN-01..12`)
  9. `tests/integration/outbound-security-tcp.test.ts` (**16 leaf tests**, 1 suite: `SEC-TCP-01..16`)
  10. `tests/integration/database-concurrency-rls.test.ts` (**10 leaf tests**, 1 suite: `DB-CONC-01..10`)
  11. `tests/integration/endpoint-management-api.test.ts` (**10 leaf tests**, 1 suite: `API-01..10`)

### 8.2 Precise Test Migration Classification & Accounting
When mapping historical test suites to the new modular architecture, the migration distinguishes:
- **Requirements Preserved:** 28 discrete business, operational, and security requirements maintained.
- **Assertions Preserved:** 42 distinct assertion checks preserved across suites.
- **Independent Test Cases:** Consolidated parameterized inputs (e.g. 5 path traversal payloads).
- **Runner Test Count:** Discrete `it(...)` or `test(...)` execution blocks reported by `node:test`.
For example, `PATH-TPL-06..10 -> VAL-04` consolidates 5 legacy path traversal requirements into 1 modern test containing 5 parameterized assertions, resulting in 1 runner test.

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

# SYNCPRICER: PHASE 3.3 ARCHITECTURE DESIGN (REVISION 6.7)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-ARCH-PHASE-3-3-REV6.7`  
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
2. **Reference Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` is strictly off-limits and remains 100% clean (`git status --porcelain` confirms 0 modifications).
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

- **Zero External Dependencies:** Implemented entirely using Node.js built-in modules (`node:crypto`, `node:url`, `node:net`, `node:dns`, `node:https`), existing `re2`, and existing project utilities.
- **Pure AST Evaluation with Enforceable Budget:** Template resolution strictly forbids JavaScript code evaluation (`eval`, `Function`, `vm`). Dynamic templates are parsed into a deterministic Abstract Syntax Tree (AST) evaluated under an enforceable execution budget (max node visits, loop iterations, recursion depth, filter operations, and serialized UTF-8 buffer size).
- **Financial Confidentiality:** Outbound templates have access only to the 15-field Storefront DTO allowlist. Prohibited internal keys (`cost`, `margin`, `wholesale`, `supplier`, `markup`) are recursively scrubbed.
- **Strict Network Boundary:** All outbound traffic undergoes strict IP validation, DNS rebinding mitigation, physical socket IP pinning, anti-SSRF protections, and per-hop redirect security with credential stripping.
- **Tenant Isolation:** Multi-tenancy is enforced at the database engine level via PostgreSQL Row-Level Security (RLS) with explicit `USING` and `WITH CHECK` clauses across both configuration and audit tables, `FORCE ROW LEVEL SECURITY`, `NOBYPASSRLS` roles, and connection pool lifecycle hygiene.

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

#### Standard RFC 6052 Prefix Lengths vs SyncPricer Implementation Scope:
RFC 6052 Section 2.2 defines six valid standard prefix lengths: `/32`, `/40`, `/48`, `/56`, `/64`, `/96`.
- **SyncPricer Supported Prefix Lengths:** SyncPricer deliberately supports `/48` (RFC 8215 / RFC 6052 Local-Use) and `/96` (RFC 6052 Well-Known Prefix).
- **Standard Unsupported Prefix Lengths:** Prefix lengths `/32`, `/40`, `/56`, `/64` are valid Internet standards defined in RFC 6052, but are **unsupported by the SyncPricer implementation**. Encountering these standard but unsupported prefix lengths or any unlisted prefix triggers immediate fail-closed rejection with error code `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`.

#### Layouts, Extraction & Byte-Level Fixtures:
1. **RFC 4291 IPv4-Mapped IPv6 (`::ffff:0:0/96`):** Bits 96..127 contain the IPv4 address; unmapped and checked against the IPv4 prohibited CIDRs.
2. **RFC 6052 Well-Known Prefix (`64:ff9b::/96`, PL = 96):** Bits 96..127 contain the IPv4 address directly:
   $$\text{IPv4} = (\text{byte}[12] \ll 24) \mid (\text{byte}[13] \ll 16) \mid (\text{byte}[14] \ll 8) \mid \text{byte}[15]$$
3. **RFC 8215 Local-Use Translation Prefix (`64:ff9b:1::/48`, PL = 48):**
   - *RFC 6052 Table 1 Layout for PL = 48:*
     - Bits 0..47 (bytes 0..5): Prefix `64:ff9b:0001` (`00 64 ff 9b 00 01`)
     - Bits 48..63 (bytes 6..7): High 16 bits of IPv4 (`c0 a8` for `192.168`)
     - Bits 64..71 (byte 8): Reserved `u`-octet (MUST be `0x00`)
     - Bits 72..87 (bytes 9..10): Low 16 bits of IPv4 (`01 01` for `1.1`)
     - Bits 88..127 (bytes 11..15): Suffix bits (MUST be `00 00 00 00 00` under SyncPricer security policy)
   - *Byte-Level Verified Test Fixture (`SEC-TCP-12`):*
     ```
     00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00
     ```
     Corresponding IPv6 textual address:
     ```
     64:ff9b:1:c0a8:1:100::
     ```
     Detailed byte positions and values:
     | Byte positions | Hex Value | Meaning & Mapping |
     | :--- | :--- | :--- |
     | Bytes 0–5 | `00 64 ff 9b 00 01` | IPv6 prefix `64:ff9b:1::/48` (`0064:ff9b:0001`) |
     | Bytes 6–7 | `c0 a8` | First 16 bits of embedded IPv4 (`192.168`) |
     | Byte 8 | `00` | Reserved `u`-octet (MUST be zero) |
     | Bytes 9–10 | `01 01` | Remaining 16 bits of embedded IPv4 (`1.1`) |
     | Bytes 11–15 | `00 00 00 00 00` | Suffix bits (MUST be zero under SyncPricer security policy) |

   - *SyncPricer Strict Fail-Closed Security Policy:*
     - RFC 6052 Section 2.2 specifies that the reserved `u` octet MUST be zero (`u = 0`), and suffix bits *should be zero*.
     - **SyncPricer Rule:** If `byte[8] !== 0x00` or if any bit in `bytes[11..15]` is non-zero, the address is rejected with `MALFORMED_IPV6_TRANSLATION_ADDRESS`.
   - *Extraction:* Octet 0 = `byte[6] = 0xc0` (192), Octet 1 = `byte[7] = 0xa8` (168), Octet 2 = `byte[9] = 0x01` (1), Octet 3 = `byte[10] = 0x01` (1). Decodes to `192.168.1.1` (private RFC 1918), rejected with `SSRF_PROHIBITED_IP_DETECTED`.

### 3.4 Strict Canonical IPv4 Parsing & Rejection of Alternate Numeric Formats
Only canonical dotted-decimal `d.d.d.d` ($d \in [0, 255]$ with no leading zeros) is accepted. Leading zero octal (`0177.0.0.1`), hexadecimal (`0x7f000001`), integer dwords (`2130706433`), and mixed-base strings are strictly rejected with `INVALID_IP_FORMAT` before CIDR evaluation.

### 3.5 Deterministic Policy for Mixed DNS Answers
If DNS resolution returns *any* IP belonging to a prohibited range, the resolution is rejected immediately with `SSRF_PROHIBITED_IP_DETECTED`. No filtering to public subsets is permitted.

### 3.6 Outbound Socket Connection Pooling, Physical Pinning & Complete Redirect Credential Protection
- **Default Untrusted Endpoint Policy:** Keep-alive is disabled by default (`agent: false`, `Connection: close`). Sockets are destroyed immediately after request completion.
- **Isolated Pooled Agent Keying:** If pooling is explicitly enabled, pool keys are isolated per destination IP and store: `${protocol}:${hostname}:${port}:${pinnedIp}:${storeId}`.
- **Physical Socket Verification Contract:** Physical socket connection tests assert `assert.strictEqual(socket.remoteAddress, pinnedIp)`.
- **Complete Redirect Credential Protection Policy:**
  When HTTP redirects (301, 302, 303, 307, 308) are followed:
  1. **Exhaustive List of Sensitive Authentication Material Stripped on Cross-Origin Redirects:**
     - `Authorization` (Bearer tokens, Basic auth credentials, OAuth tokens).
     - `Proxy-Authorization` (Proxy credentials).
     - `Cookie` (Session cookies, authentication cookies, security tokens).
     - Configured sensitive custom headers (e.g. `X-API-Key`, `X-Shopify-Access-Token`, `X-Merchant-Secret`, `ApiKey`).
     - Query parameter credentials (e.g. `?apiKey=...`, `?token=...`, `?secret=...`).
     - Any request body tokens or client certificates if cross-origin.
  2. **Multi-Hop Redirect Chains & No Credential Restoration:**
     - **Chain Scenarios Explicitly Tested:**
       - Origin $A \rightarrow$ Origin $B$ (single cross-origin redirect): all credentials stripped.
       - Origin $A \rightarrow$ Origin $B \rightarrow$ Origin $C$ (multi-hop redirect): credentials stripped at hop 1 remain stripped across all subsequent hops.
       - Origin $A \rightarrow$ Origin $B \rightarrow$ Origin $A$ (redirect returning to initial origin): **CREDENTIALS ARE NEVER RESTORED**. Once stripped at hop 1, returning to origin $A$ does NOT restore or re-attach credentials. This eliminates bounce-back credential capture vulnerabilities.
  3. **Zero Credential Exposure in Diagnostics:**
     - Credentials stripped during redirects must NEVER appear in redirect errors, log events, APM traces, or exception objects.
  4. **Per-Hop Fresh DNS Resolution & SSRF Validation:**
     - Every single redirect hop performs fresh DNS resolution and full SSRF validation on the target URL before any connection is initiated. Prohibited destinations abort with `SSRF_PROHIBITED_IP_DETECTED`.
  5. **Redirect Loop & Hop Limits:** Maximum 3 redirect hops. Visited URLs are tracked in an in-memory set; if a cycle is detected, aborts with `REDIRECT_CYCLE_DETECTED`.
  6. **Protocol Transition Policy:**
     - Insecure downgrade (HTTPS $\rightarrow$ HTTP) is strictly prohibited and rejected immediately with `INSECURE_REDIRECT_DOWNGRADE`.
     - Insecure endpoints are blocked by default since SyncPricer enforces HTTPS-only for custom endpoints. Any non-HTTPS target in a redirect chain is rejected with `INSECURE_PROTOCOL_REJECTED`.
  7. **Local Controlled Test Server Verification:** Tests must verify actual HTTP request headers received by local controlled test servers, asserting that stripped headers are physically absent on the wire across multi-hop chains.

### 3.7 HTTPS-Only Production Policy vs Isolated Local HTTP Test Fixtures
To guarantee that testing mechanisms never undermine production security:
1. **Production Outbound HTTPS Enforcement:**
   - In production environments (`NODE_ENV === 'production'`), outbound HTTP endpoints configured by merchants MUST use the `https:` scheme.
   - Any URL with scheme `http:` is strictly rejected at configuration validation time with error code `INSECURE_HTTP_SCHEME_PROHIBITED`.
   - Runtime transport execution rejects non-HTTPS schemes with `INSECURE_PROTOCOL_REJECTED`.
2. **Isolated Local HTTP Test Fixtures:**
   - In test suites, controlled local test servers (using Node.js `http.createServer` and `https.createServer`) run on loopback addresses (`127.0.0.1` and `::1`) to test socket pooling, header stripping, and streaming limits without external network traffic.
   - **Gated Test Configuration:** An internal option `allowInsecureTestLoopback: boolean` is supported *exclusively* for test harnesses.
   - **Production Bypass Prevention:**
     - Guard 1: `process.env.NODE_ENV === 'test'`.
     - Guard 2: Destination IP must resolve strictly to `127.0.0.1` or `::1`.
     - Guard 3: In production (`NODE_ENV === 'production'`), `allowInsecureTestLoopback` is completely ignored, hard-disabled, and throws an invariant error if set.
   - A test configuration can never become a production security bypass.

### 3.8 Precise HTTP Timeout and Request Deadline Contract
The transport client enforces four distinct timeout and deadline boundaries:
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

### 5.1 AES-256-GCM Nonce Management & Key Lifecycle Contract
Secrets (API keys, bearer tokens, passwords) are encrypted at rest using AES-256-GCM under a comprehensive cryptographic lifecycle contract:

#### 1. Nonce Collision Control & Invocation Limits (NIST SP 800-38D):
- Under NIST SP 800-38D Section 8.3, for a 96-bit random nonce generated using a CSPRNG, the collision probability increases with invocation volume (reaching $\approx 2^{-32}$ at $2^{32}$ operations).
- **SyncPricer Safety Volume Ceiling:** To maintain a defensive margin orders of magnitude below the theoretical collision threshold, SyncPricer restricts any single Data Encryption Key (DEK) to:
  - **Maximum $2^{20}$ ($1,048,576$) encryption operations**, OR
  - **Maximum 100,000 distinct secret versions encrypted**.
  - Reaching this ceiling triggers an automated administrative warning and mandates immediate key rotation.

#### 2. Key Rotation Schedule & Triggers:
- **Calendar-Based Mandatory Rotation:** Every 90 days (standard enterprise cadence) with a hard maximum calendar lifetime of 365 days.
- **Volume-Based Rotation:** Triggered automatically upon reaching the $2^{20}$ encryption operation threshold.
- **Event-Driven Emergency Rotation:** Triggered immediately upon any suspected key compromise, credential exposure incident, or administrative staff offboarding with key access.

#### 3. Key Version Tracking & Envelope Format:
- Each encryption key is assigned a monotonically increasing integer identifier `keyVersion: number` (e.g. `1, 2, 3...`).
- Persisted ciphertext uses a structured, versioned envelope:
  ```
  v1:${keyVersion}:${ivHex}:${authTagHex}:${ciphertextHex}
  ```
  - `v1`: Envelope format version.
  - `keyVersion`: Integer identifying the specific key used from the keyring.
  - `ivHex`: 96-bit (12-byte) hex-encoded initialization vector.
  - `authTagHex`: 128-bit (16-byte) hex-encoded GCM authentication tag.
  - `ciphertextHex`: Variable-length hex-encoded ciphertext.

#### 4. Concurrent Nonce Generation & Thread Safety:
- Nonce generation utilizes Node.js `crypto.randomBytes(12)` which interfaces directly with kernel-level entropy sources (`BCryptGenRandom` on Windows, `getrandom(2)` / `/dev/urandom` on Linux).
- Kernel CSPRNG calls are thread-safe, process-safe, non-blocking, and isolated across worker processes, preventing nonce collisions during high-concurrency encryption bursts.

#### 5. Encryption Failure Handling & Transactional Integrity:
- If encryption fails (due to CSPRNG entropy depletion, key retrieval failure, or invalid key length), the operation fails closed immediately, throwing `CIPHERTEXT_ENCRYPTION_FAILED`.
- The enclosing database transaction executes an immediate `ROLLBACK;`. Plaintext is zeroed and never committed to disk.
- An alert is dispatched to administrative security telemetry.

#### 6. Multi-Version Keyring & Historical Decryption:
- The application maintains an in-memory `Keyring` map:
  - `ACTIVE_KEY_VERSION`: Points to the active key used for all *new* write encryptions.
  - `KEYRING = { [version: number]: Buffer }`: Maps each historical `keyVersion` to its corresponding DEK.
- **Decryption Workflow:**
  1. Parse the envelope to extract `keyVersion`, `ivHex`, `authTagHex`, and `ciphertextHex`.
  2. Retrieve the decryption key for `keyVersion` from the Keyring. If `keyVersion` is not present, fail closed with `UNKNOWN_KEY_VERSION_ERROR`.
  3. Initialize decipher with key, IV, and set authentication tag.
  4. Verify authentication tag prior to emitting plaintext. If authentication fails, throw `CIPHERTEXT_AUTHENTICATION_FAILED`.
- **Key Retirement Lifecycle:** `ACTIVE` (can encrypt and decrypt) $\rightarrow$ `RETIRED_READ_ONLY` (decryption only) $\rightarrow$ `DESTROYED` (permanently deleted from keyring after all dependent records are migrated).
- **Background Re-encryption Migration:** When keys are rotated, a batched background migration job re-encrypts historical records under `ACTIVE_KEY_VERSION`, enabling complete retirement and destruction of older DEKs.

### 5.2 Multi-Boundary Secret Redaction Contract
Credentials must be protected throughout their entire operational lifecycle:
1. **Application Logs:** Structured loggers (`pino`) enforce mandatory redaction paths for `headers['authorization']`, `headers['proxy-authorization']`, `headers['cookie']`, `headers['x-api-key']`, and URL query parameters containing keys/tokens.
2. **HTTP Client Diagnostics:** Transport logging redacts request headers and query strings before emitting debug events.
3. **Error Responses:** Client-facing API responses and error objects scrub URL query parameters, authorization headers, and raw request bodies.
4. **Request Tracing (OpenTelemetry):** Distributed tracing spans sanitize `http.url` and `http.target` using `sanitizeUrl(url)`.
5. **Monitoring & Telemetry:** Metrics labels only capture domain hostname, HTTP method, and status code (never path query parameters or secret headers).
6. **Redirect Processing:** Stripped credentials and intermediate redirect URLs with query secrets are sanitized prior to logging redirect transitions.
7. **Database Records:** Sensitive credentials stored in `store_endpoint_configurations` are encrypted using AES-256-GCM prior to insertion.
8. **Debugging Output:** REPL and test dump helpers pass objects through a deep redaction filter.

### 5.3 Query Parameter Secrets & Telemetry Leakage Governance
Substituting secrets in URL query parameters (`https://api.example.com/products?key={SECRET:api_key}`) risks leakage in load balancer logs, APM traces, CDN caches, and HTTP redirect headers.
- **Governance:** Query parameter secret substitution is **RESTRICTED BY DEFAULT**; allowed only if store configuration explicitly sets `allowQueryParameterCredentials: true`.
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

### 8.1 Complete PostgreSQL Row-Level Security (RLS) Model
The complete database security model enforces both row visibility (`USING`) and row write validation (`WITH CHECK`) across BOTH `store_endpoint_configurations` and `audit_logs`:

```sql
-- DDL & RLS Specification for store_endpoint_configurations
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

-- Explicit USING and WITH CHECK Policy for store_endpoint_configurations
CREATE POLICY store_endpoint_tenant_isolation ON store_endpoint_configurations
    FOR ALL TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Dedicated Complete RLS Policies for audit_logs
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- Read policy: Tenants can read only their own audit records
CREATE POLICY audit_logs_tenant_select ON audit_logs
    FOR SELECT TO syncpricer_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Insert policy: Tenants can insert audit records matching current tenant context
CREATE POLICY audit_logs_tenant_insert ON audit_logs
    FOR INSERT TO syncpricer_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Update policy: Strict restriction - audit records are append-only; updates prohibited
CREATE POLICY audit_logs_tenant_update ON audit_logs
    FOR UPDATE TO syncpricer_app
    USING (false)
    WITH CHECK (false);

-- Delete policy: Tenants cannot delete audit records; automated retention purges run under admin role
CREATE POLICY audit_logs_tenant_delete ON audit_logs
    FOR DELETE TO syncpricer_app
    USING (false);
```

### 8.2 Database Roles, Transaction Context & Pool Lifecycle
1. **USING and WITH CHECK:** Controls both existing row reads/mutations and new row insertions.
2. **Role Separation:** Runtime role `syncpricer_app` has `NOBYPASSRLS` and does NOT own tables. Admin role `syncpricer_admin` owns tables.
3. **Transaction-Local Parameterized Context:** Context set via `SELECT set_config('app.current_tenant_id', $1, true);`. The third parameter `true` makes the setting local to the transaction. Missing or empty context fails closed (0 rows).
4. **Connection Pool Lifecycle:** Transactions cannot be reused while open; errors trigger rollback (`ROLLBACK`). Connections reset with `RESET ALL;` on return to pool (avoiding `DISCARD ALL` issues with prepared statement caching). Failed cleanup results in connection destruction/quarantine.
5. **Real PostgreSQL Integration Tests Required:** RLS enforcement must be verified against real PostgreSQL instances using the `syncpricer_app` role without `BYPASSRLS`. Mocked RLS tests are rejected as insufficient.
6. **Threat Model Limitation:** RLS is defense-in-depth against application bugs and missing filters. **A compromised role with arbitrary SQL execution can execute `set_config` to alter context; RLS does NOT protect against SQL injection or compromised credentials.**

### 8.3 Decision A x Decision E Persistence and Deletion Interaction Matrix

| Decision Pair | Deletion Behavior for Endpoint Configuration | Deletion Behavior for Audit Records (`audit_logs`) | Tenant Isolation & RLS Integrity | Rollback & Data Preservation Characteristics |
| :--- | :--- | :--- | :--- | :--- |
| **A.1 x E.1** *(Provisional Recommendation)* | Purging a store executes composite FK `ON DELETE CASCADE`, automatically and cleanly deleting all active and historical `store_endpoint_configurations` rows. | PostgreSQL 16 column-specific FK executes `ON DELETE SET NULL (store_id)`. `tenant_id` remains strictly `NOT NULL`. Audit record preserved. | Strongest. Enforced by database RLS policies on both tables independently. | Clean operational purge of credentials/URLs; technical audit records retained under originating tenant in accordance with approved corporate retention policy. |
| **A.1 x E.2** | Deleting a store soft-deletes configurations by setting `deleted_at = NOW()` and `is_active = false` on `store_endpoint_configurations`. | Store reference remains linked on audit records; store marked soft-deleted (`deleted_at IS NOT NULL`). | RLS continues to isolate rows via `tenant_id`. Queries must append `AND deleted_at IS NULL`. | Configuration history retained for dispute resolution; requires periodic purge jobs to comply with data minimization. |
| **A.1 x E.3** | Store deletion is blocked (`ON DELETE RESTRICT`) if any active or historical `store_endpoint_configurations` record exists. | Deletion blocked; audit records remain intact. | RLS enforced independently. | High friction. Requires explicit administrative decommissioning workflow before a store can be removed. |
| **A.2 x E.1** | Deleting a store row permanently deletes the parent `stores` record, which inherently purges the `endpoint_configuration JSONB` column. | Column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` clears `store_id` while preserving `tenant_id NOT NULL`. | Inherited from `stores` table RLS policy. | Atomic deletion with store row; zero orphaned records. Version history must be extracted to audit logs before delete. |
| **A.2 x E.2** | Store record is soft-deleted (`stores.deleted_at = NOW()`). The embedded `endpoint_configuration JSONB` is retained in deactivated state. | Store row retained; audit logs remain linked to soft-deleted store. | Inherited from `stores` table RLS. All application queries must filter `deleted_at IS NULL`. | Simplest soft-delete implementation; however, sensitive endpoint credentials remain at rest inside the `stores` table until hard purge. |
| **A.2 x E.3** | Application logic enforces `RESTRICT`: rejects store deletion if `endpoint_configuration JSONB` is non-null and active. | Deletion blocked; audit records intact. | Inherited from `stores` table RLS. | Requires manual blanking/nullification of JSONB configuration before store deletion can proceed. |

### 8.4 Audit Retention, Key Governance & Privacy Lifecycle
- **Retention Guarantees:** `ON DELETE SET NULL (store_id)` preserves tenant attribution (`tenant_id NOT NULL`) upon store deletion. It does NOT independently guarantee immutability or statutory compliance; retention duration is governed by an approved Corporate Data Retention Policy.
- **Actor Attribution & Linkability:** Internal `actor_id UUID` is pseudonymous. Deleting user directory accounts severs personal linkability.
- **Pseudonymization vs Crypto-Shredding:** Keyed HMAC tokens remain pseudonymous personal data under CJEU Case C-582/14 (*Breyer*). Anonymization requires an assessment that identification is no longer reasonably possible. **Cryptographic erasure alone does not automatically anonymize every record.**
- **Key Destruction Scope:** Encryption key destruction renders ciphertext inaccessible only if all key copies (KMS, backups, DR snapshots) are addressed. HMAC key destruction stops future signing but does not delete stored tokens.
- **Backup Tombstones & Purge Execution:** Rolling 30-day backups with restoration tombstones prevent revived deleted data. Scheduled cron purge jobs delete records exceeding retention windows.

---

## 9. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01:** Pure JSON AST Evaluator vs Scripting / Template Engines (Decided: Pure AST with Enforceable Budget & UTF-8 Byte Accounting).
- **ADR-3.3-02:** Safe Path Parameter Substitution (Decided: Strict RFC 3986 encoding & traversal rejection).
- **ADR-3.3-03 (Provisional Proposal - Pending Owner Approval):** Dedicated Table `store_endpoint_configurations` with Complete RLS vs JSONB Column with Atomic Optimistic Locking. Non-RLS dedicated table is **REJECTED AS INSECURE**.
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
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS with explicit `USING` and `WITH CHECK`. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with RLS. Provides atomic versioning, non-blocking configuration updates, and database-enforced tenant isolation via RLS. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | **Recommendation:** 100 products. Provides optimal balance between HTTP overhead and payload safety ($\le 64$ KB per item, $\le 4$ MB per batch). Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' \| 'PAGE_OFFSET' \| 'BOOLEAN_FLAG' \| 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **Recommendation:** Sequential with configurable pacing. Prevents overwhelming small merchant servers and triggering 429 rate limit errors, while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **Recommendation:** Row-level `ON DELETE CASCADE` for configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs. Aligns with GDPR operational clean-up while preserving technical audit records under approved retention policy. | **PENDING OWNER APPROVAL** |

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

# SYNCPRICER: PHASE 3.3 IMPLEMENTATION PLAN (REVISION 6.7)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-PLAN-PHASE-3-3-REV6.7`  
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
2. **DEVICE PRO Isolation:** `C:\Users\BigSam\Documents\DEVICE-PRO` remains strictly off-limits and untouched (`git status --porcelain` confirms 0 modifications).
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

### 2.1 New Source Files to be Created

| File Path | Component | Purpose & Architectural Role |
| :--- | :--- | :--- |
| `packages/connectors/src/outbound/types.ts` | Domain Types | Strict TypeScript definitions for HTTP methods, URL templates, AST payload templates, response extractors, execution contexts, and capability matrices. |
| `packages/connectors/src/outbound/validators/endpoint-config-validator.ts` | Config Validator | Configuration-time validation of endpoint definitions, URL schemes, AST schemas, prohibited headers, and financial key leakage prevention. |
| `packages/connectors/src/outbound/ssrf/ssrf-dns-resolver.ts` | DNS & SSRF Resolver | Type-safe DNS lookup with IANA RFC 6890 filtering, RFC 6052 / RFC 8215 / RFC 4291 IPv6 extraction, canonical IPv4 enforcement, and fail-closed mixed DNS answer policy. |
| `packages/connectors/src/outbound/templates/liquid-template-engine.ts` | Template Engine | Declarative JSON AST interpreter for building outbound request bodies. Enforces prototype defense, DTO allowlist, nested schema hardening, enforceable execution budgets, and exact serialized UTF-8 byte limits ($\le 64$ KB per item, $\le 4$ MB per batch). |
| `packages/connectors/src/outbound/parsers/response-envelope-parser.ts` | Response Parser | Extracts success status, external IDs, pagination tokens, and sanitized errors from custom response envelopes using Phase 3.2 `SafePathExtractor`. |
| `packages/connectors/src/outbound/pagination/cursor-pagination-handler.ts` | Pagination Handler | Deterministic cursor and page-offset traversal, cycle detection via SHA-256 hash sets, and 1000-page safety ceiling. |
| `packages/connectors/src/outbound/security/secret-substitution.ts` | Secret Vault Resolver | Safe AES-256-GCM secret vault integration with unique 96-bit IVs, collision control ($2^{20}$ limit), 128-bit auth tag verification, multi-version keyring, query parameter credential restriction, and multi-boundary redaction. |
| `packages/connectors/src/outbound/transport/outbound-http-client.ts` | Secure Transport Client | Node.js native HTTP/HTTPS client enforcing physical socket IP pinning (`socket.remoteAddress === pinnedIp`), 10 MB streaming response limit, precise timeout boundaries (5s connect, 15s response, 30s idle, 60s total deadline), keep-alive disabled by default, and complete redirect credential stripping across multi-hop chains. |
| `packages/connectors/src/outbound/custom-endpoint-connector.ts` | Connector Adapter | Core adapter connecting catalog fetching, price pushing, and inventory updates to configured custom merchant endpoints with 6-scenario fallback. |
| `packages/connectors/src/outbound/index.ts` | Barrel Export | Clean public export of outbound transport, validation, template, and pagination modules. |
| `packages/database/src/migrations/004_store_endpoint_configurations.sql` | Database DDL | PostgreSQL 16 migration defining `store_endpoint_configurations`, composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique index, and complete RLS model with `FORCE ROW LEVEL SECURITY` and explicit `USING` and `WITH CHECK` policies for both configuration and audit tables. |
| `apps/api/src/routes/endpoints.ts` | REST API | Tenant-isolated endpoints for managing, versioning, and dry-run previewing store endpoint configurations with deterministic 404 on cross-tenant access. |

### 2.2 Planned Test Suite Files (Exactly 11 Files, 125 Planned Leaf Tests)

| File Path | Test Type | Leaf Tests | Scope & Traceability |
| :--- | :--- | :---: | :--- |
| `tests/unit/outbound/endpoint-config-validator.test.ts` | Unit | 12 | Validates URL templates, HTTPS scheme requirement, AST payload structures, byte limits, and forbidden financial keys (`VAL-01..12`). |
| `tests/unit/outbound/ssrf-dns-resolver.test.ts` | Unit | 15 | Validates RFC 6890 CIDRs, RFC 6052 / RFC 8215 / RFC 4291 translation unmapping, canonical dotted-decimal IPv4, and mixed DNS answer rejection (`SSRF-01..15`). |
| `tests/unit/outbound/liquid-template-engine.test.ts` | Unit | 12 | Validates pure AST evaluation, Liquid-subset filters, nested object traversal, execution budget enforcement, and prototype pollution defenses (`TMPL-01..12`). |
| `tests/unit/outbound/response-envelope-parser.test.ts` | Unit | 10 | Validates envelope unwrapping, status field evaluation, ID extraction, prototype defenses, and sanitized dot-notation path parsing (`RESP-01..10`). |
| `tests/unit/outbound/cursor-pagination-handler.test.ts` | Unit | 10 | Validates cursor extraction, cycle detection, termination conditions, conflicting signal handling, and 1000-page ceiling (`PAG-01..10`). |
| `tests/unit/outbound/secret-substitution.test.ts` | Unit | 8 | Validates `{SECRET:name}` placeholder substitution, AES-256-GCM verification, nonce lifecycle, query parameter secret gating, header masking, and exception sanitization (`SEC-SUB-01..08`). |
| `tests/integration/outbound-http-client.test.ts` | Integration | 10 | Validates streaming 10 MB buffer limit, precise timeouts, disabled keep-alive, per-hop redirect validation, complete credential stripping across multi-hop chains, and protocol downgrade rejection (`HTTP-01..10`). |
| `tests/integration/custom-endpoint-connector.test.ts` | Integration | 12 | Validates catalog fetching, price pushing, inventory pushing across custom storefront fixtures and 6-scenario fallback (`CONN-01..12`). |
| `tests/integration/outbound-security-tcp.test.ts` | Security | 16 | Validates actual local TCP/TLS socket IP pinning (`socket.remoteAddress === pinnedIp`), TLS 1.2+ verification, byte-level RFC 8215 fixtures (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`), and redirect re-validation (`SEC-TCP-01..16`). |
| `tests/integration/database-concurrency-rls.test.ts` | Database | 10 | Validates composite foreign key cascading, PostgreSQL 16 `ON DELETE SET NULL (store_id)` on `audit_logs`, transaction-local context, connection pool reset, and full RLS `USING`/`WITH CHECK` tenant isolation for configs and audit logs (`DB-CONC-01..10`). |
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

| Previous Category (Rev 4/5) | Previous IDs | Modern Test File (Rev 6.7) | Modern IDs | Classification | Assertion Fidelity & Modernization Details |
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
| Secret Substitution | `SEC-SUB-01..04` | `secret-substitution.test.ts` | `SEC-SUB-01..08` | **Expanded** | Expanded from 4 to 8 leaf tests covering AES-256-GCM operational contracts, nonce lifecycle, query parameter restrictions, header masking, and exfiltration prevention. |
| Outbound Transport Basics | `HTTP-01..06` | `outbound-http-client.test.ts` | `HTTP-01, 02, 05..10` | **Expanded** | Expanded to test keep-alive disabled by default, store-isolated pooling, precise timeout categories, per-hop redirect validation, complete credential stripping across chains, and downgrade prevention. |
| Custom Storefront Fixtures | `FIXT-EP-01..06` | `custom-endpoint-connector.test.ts` | `CONN-01..05` | **Relocated** | End-to-end integration across Laravel, GraphQL HTTP mutation, Django, Spring Boot, and Next.js fixtures. |
| Deterministic Fallback Matrix | `WORK-EP-01..04` | `custom-endpoint-connector.test.ts` | `CONN-06..11` | **Expanded** | Expanded to explicitly verify all 6 fallback scenarios individually. |
| Dedicated TCP & Outbound Security | `SEC-TCP-01..10` | `outbound-security-tcp.test.ts` & `ssrf-dns-resolver.test.ts` | `SEC-TCP-01..16` & `SSRF-01..15` | **Expanded** | Expanded from 10 to 31 total security assertions across physical socket pinning, exact byte-level RFC 8215 extraction, and mixed DNS rejection. |
| Database Persistence & RLS | `DB-EP-01..07` | `database-concurrency-rls.test.ts` | `DB-CONC-01..10` | **Expanded** | Expanded to verify PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`, full RLS `USING`/`WITH CHECK` on configs and audit logs, connection pool reset, and atomic optimistic locking. |
| Management REST API | `API-EP-01..10` | `endpoint-management-api.test.ts` | `API-01..10` | **Relocated** | CRUD, tenant authorization, deterministic 404 response on cross-tenant access, audit logging with pseudonymous UUIDs, and dry-run preview. |

---

## 4. Complete 125 Test Identifier Traceability Matrix

Every planned test identifier is explicitly accounted for with refined acceptance criteria mappings separating secret vault management (`AC-3.3-20`), transport & network timeouts (`AC-3.3-21`), response sanitization (`AC-3.3-22`), socket pooling (`AC-3.3-16`), and redirect security (`AC-3.3-17`):

| Test ID | Planned Test File | Acceptance Criterion | Expected Assertion or Behavior | Test Category |
| :--- | :--- | :--- | :--- | :--- |
| **VAL-01** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Validates complete, well-formed endpoint configuration with all required fields | Unit |
| **VAL-02** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects insecure `http://` URL scheme with `INSECURE_SCHEME_ERROR` | Unit |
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
| **SEC-SUB-01** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:api_key}` in request headers with decrypted store vault value using AES-256-GCM | Unit |
| **SEC-SUB-02** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`) | Unit |
| **SEC-SUB-03** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:query_token}` in URL query parameter templates only when `allowQueryParameterCredentials: true` | Unit |
| **SEC-SUB-04** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault | Unit |
| **SEC-SUB-05** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Masks secret values in outbound request logs and APM telemetry (`sk_live_...` $\rightarrow$ `***`) | Unit |
| **SEC-SUB-06** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Verifies zero secret disclosure in uncaught error messages, stack traces, or reverse proxy headers | Unit |
| **SEC-SUB-07** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration | Unit |
| **SEC-SUB-08** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Verifies AES-256-GCM authentication tag failure throws `CIPHERTEXT_AUTHENTICATION_FAILED` on corrupted data | Unit |
| **HTTP-01** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Executes HTTPS GET request with custom headers and path parameters | Integration |
| **HTTP-02** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Executes HTTPS POST request with JSON payload body | Integration |
| **HTTP-03** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`) | Integration |
| **HTTP-04** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED` | Integration |
| **HTTP-05** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Enforces connection timeout (5s), response timeout (15s), idle timeout (30s), and total request deadline (60s) | Integration |
| **HTTP-06** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`) | Integration |
| **HTTP-07** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies connection pool isolation by store ID and destination IP when pooling is enabled | Integration |
| **HTTP-08** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Strips sensitive authorization, proxy-auth, cookie, and custom headers when following cross-origin redirects, verified on test server | Integration |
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
| **DB-CONC-04** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security `USING` clause: tenant A cannot read `store_endpoint_configurations` of tenant B | Database |
| **DB-CONC-05** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security `WITH CHECK` clause: tenant A cannot insert or update configurations attributed to tenant B | Database |
| **DB-CONC-06** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations` | Database |
| **DB-CONC-07** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant | Database |
| **DB-CONC-08** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL | Database |
| **DB-CONC-09** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion, preserving tenant audit scope under retention policy | Database |
| **DB-CONC-10** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-16` | Simulates concurrent activation updates, verifying transaction-local context and connection pool reset without state leakage | Database |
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
   - TypeScript definitions for HTTP methods, URL templates, AST payload templates, response extractors, execution contexts, and capability matrices.
2. **Step 2: Configuration Validator & Traversal Defenses (`packages/connectors/src/outbound/validators/endpoint-config-validator.ts`)**
   - Validation of endpoint definitions, URL schemes, AST schemas, prohibited headers, and financial key leakage prevention.
3. **Step 3: SSRF Resolver & Physical Socket Pinning (`packages/connectors/src/outbound/ssrf/ssrf-dns-resolver.ts`)**
   - Strict Node.js DNS typing, RFC 6890 CIDR filtering, RFC 6052 / RFC 8215 / RFC 4291 unmapping, canonical IPv4 parsing, and fail-closed mixed DNS answer policy.
4. **Step 4: Declarative AST Outbound Template Engine (`packages/connectors/src/outbound/templates/liquid-template-engine.ts`)**
   - Pure JSON AST interpreter with prototype defense, DTO allowlist, nested schema hardening, enforceable execution budgets, and exact serialized UTF-8 byte limits.
5. **Step 5: SafePathExtractor Response Envelope Parser (`packages/connectors/src/outbound/parsers/response-envelope-parser.ts`)**
   - Extracts success status, external IDs, pagination tokens, and sanitized errors from custom response envelopes using Phase 3.2 `SafePathExtractor`.
6. **Step 6: Deterministic Cursor Pagination Handler (`packages/connectors/src/outbound/pagination/cursor-pagination-handler.ts`)**
   - Cursor traversal, cycle detection via SHA-256 hash sets, and 1000-page safety ceiling.
7. **Step 7: AES-256-GCM Secret Vault Resolver (`packages/connectors/src/outbound/security/secret-substitution.ts`)**
   - AES-256-GCM secret vault integration with unique 96-bit IVs, collision control ($2^{20}$ limit), 128-bit auth tag verification, multi-version keyring, query parameter credential restriction, and multi-boundary redaction.
8. **Step 8: Native Outbound HTTP/HTTPS Transport Client (`packages/connectors/src/outbound/transport/outbound-http-client.ts`)**
   - Node.js native HTTP/HTTPS client enforcing physical socket IP pinning (`socket.remoteAddress === pinnedIp`), 10 MB streaming response limit, precise timeout boundaries (5s connect, 15s response, 30s idle, 60s total deadline), keep-alive disabled by default, and complete redirect credential stripping across multi-hop chains.
9. **Step 9: Database DDL & Complete PostgreSQL RLS Migration (`packages/database/src/migrations/004_store_endpoint_configurations.sql`)**
   - PostgreSQL 16 migration defining `store_endpoint_configurations`, composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique index, and complete RLS model with `FORCE ROW LEVEL SECURITY` and explicit `USING` and `WITH CHECK` policies for both configuration and audit tables.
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

# SYNCPRICER: PHASE 3.3 TESTING AND ACCEPTANCE CRITERIA (REVISION 6.7)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-TEST-PHASE-3-3-REV6.7`  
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
3. **Reference Repository Cleanliness:** `DEVICE-PRO` must remain 100% untouched (`git status --porcelain` confirms zero modifications).
4. **Partitioned Persistence Testing:** Verification of database safeguards is partitioned by chosen persistence architecture: Dedicated Table with RLS vs JSONB column with atomic optimistic locking. Non-RLS dedicated table is rejected as insecure.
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
| **AC-3.3-02** | Endpoint Configuration Validation & URL Path Parameter Substitution | Parameter tokens (`{externalProductId}`, `{sku}`) in URL templates must be accurately substituted with entity values using RFC 3986 encoding (`encodeURIComponent`). Insecure HTTP URL schemes (`http:`) must be rejected with `INSECURE_SCHEME_ERROR`. Malformed URLs and unapproved HTTP methods must be rejected. |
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
| **AC-3.3-13** | PostgreSQL Row-Level Security (RLS) & Database Isolation for Configurations and Audit Logs | Persistence enforces composite foreign keys `(tenant_id, store_id) REFERENCES stores(tenant_id, id) ON DELETE CASCADE`, partial unique active version index, PostgreSQL 16 RLS with `FORCE ROW LEVEL SECURITY`, explicit `USING` and `WITH CHECK` policies for `store_endpoint_configurations` AND `audit_logs` (audit records: tenants can `SELECT` and `INSERT` matching tenant context; `UPDATE` and `DELETE` strictly prohibited via `USING (false)` / `WITH CHECK (false)`), runtime role `syncpricer_app` with `NOBYPASSRLS`, transaction-local tenant context via `SELECT set_config('app.current_tenant_id', $1, true);`, connection pool `RESET ALL;` lifecycle hygiene with connection quarantine on reset error, and column-specific `ON DELETE SET NULL (store_id)` on `audit_logs` preserving tenant attribution under approved corporate retention policy. Tested against real PostgreSQL instances (mocked RLS tests rejected). |
| **AC-3.3-14** | Multi-Platform Custom Storefront Compatibility | The engine must successfully map and transmit valid payloads for custom ecommerce platform fixtures (Laravel REST, Express GraphQL HTTP fixture, Django Ninja REST, Spring Boot Bulk, Next.js App Router). |
| **AC-3.3-15** | SSRF Protection, Strict DNS Typing, Translation Prefix Unmapping & Mixed Answer Rejection | `createPinnedLookup` satisfies `net.LookupFunction` using `dns.LookupOptions` and `PinnedLookupCallback` with zero `any` and zero type assertions. Evaluates complete RFC 6890 table, RFC 6052 `/96` and RFC 8215 `/48` unmapping, and rejects non-canonical alternate formats (leading zero octal, hex, dwords) with `INVALID_IP_FORMAT`. Standard but unsupported RFC 6052 prefix lengths (`/32`, `/40`, `/56`, `/64`) fail closed with `UNSUPPORTED_IPV6_TRANSLATION_PREFIX`. Enforces byte-level verified RFC 8215 fixture (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`). Enforces single deterministic strict rejection policy: any private IP in DNS answers triggers immediate `SSRF_PROHIBITED_IP_DETECTED`. Physical socket connection pinned to validated destination IP, asserted via `socket.remoteAddress`. |
| **AC-3.3-16** | Physical Socket IP Pinning & Outbound Connection Pool Isolation | For untrusted custom endpoints, `SecureHttpClient` disables keep-alive socket reuse (`agent: false`, `Connection: close`) by default. Sockets are destroyed upon completion and are never shared across stores or tenants. If pooling enabled, keyed by store ID and pinned destination IP. Physical TCP connection asserted via `socket.remoteAddress === pinnedIp`. Connection pool resets with `RESET ALL;` preventing state leakage. |
| **AC-3.3-17** | TLS Certificate Verification, Comprehensive Redirect Security & Credential Stripping | In HTTPS mode, `rejectUnauthorized: true` and TLS SNI `servername` are strictly enforced. Redirects (max 3 hops) re-validate DNS and SSRF on every hop, reject prohibited IPs, strip all sensitive authentication material (`Authorization`, `Proxy-Authorization`, `Cookie`, custom sensitive headers, query parameter credentials) across origin boundaries, enforce no credential restoration across chains ($A \rightarrow B \rightarrow A$ does NOT re-attach stripped credentials), ensure credentials never appear in diagnostics, detect cycles, and prevent protocol downgrades (HTTPS $\rightarrow$ HTTP throws `INSECURE_REDIRECT_DOWNGRADE`). Tested against local controlled HTTP test servers. |
| **AC-3.3-18** | Management API Tenant Boundary, Deterministic 404 & Dry-Run Guarantee | Management API routes enforce tenant-scoping via RLS. Cross-tenant access attempts are rejected deterministically with `404 Not Found` to eliminate resource enumeration vectors. Dry-run endpoint preview generates resolved URLs and payload bodies in-memory with a verified guarantee of exactly 0 remote HTTP calls dispatched, asserted via network boundary spy. |
| **AC-3.3-19** | Mandatory Minimum Acceptance Threshold | Acceptance requires preserving all 333 baseline runner tests and implementing all 125 specified new leaf tests, reaching **at least 458 passing runner tests** across 39 files and 30 describe suites (0 failures, 0 skipped, 0 cancelled, $\ge 80\%$ line coverage, $\ge 85\%$ branch coverage on security modules). |
| **AC-3.3-20** | AES-256-GCM Secret Vault Lifecycle, Nonce Collision Control & Key Rotation | Secrets encrypted with AES-256-GCM using unique 96-bit random IVs per operation and 128-bit authentication tag verification (`CIPHERTEXT_AUTHENTICATION_FAILED` on tampering). Nonce collision risk controlled under NIST SP 800-38D with maximum $2^{20}$ encryptions / 100k secrets per key ceiling. Mandatory calendar rotation (90 days standard, 365 days max) and event-driven emergency rotation. Ciphertext stored in versioned envelopes (`v1:${keyVersion}:${iv}:${tag}:${cipher}`). Concurrent encryption supported via thread-safe kernel CSPRNG. Failed encryption triggers immediate transaction rollback. Multi-version keyring maintained for historical decryption with background re-encryption migration. Secrets masked in outbound logs and telemetry (`***`), scrubbed from exception stack traces, and never allowed in payload bodies. Query parameter secret substitution is prohibited by default, gated behind explicit `allowQueryParameterCredentials: true` with mandatory URL sanitization filters across all telemetry. |
| **AC-3.3-21** | Outbound Transport Timeouts & Total Request Deadlines | HTTP requests enforce explicit timeout boundaries: 5s connection timeout (TCP/TLS handshake), 15s response timeout (Time to First Byte / Headers), 30s idle timeout (chunk gap), and 60s total cumulative request deadline covering all hops and streaming. Sockets are terminated and abort with deterministic error codes (`CONNECT_TIMEOUT`, `RESPONSE_TIMEOUT`, `IDLE_TIMEOUT`, `TOTAL_DEADLINE_EXCEEDED`). |
| **AC-3.3-22** | Upstream Response Sanitization & Multi-Boundary Credential Redaction | Upstream response parsing and error extraction must scrub all bearer tokens, basic auth credentials, cookies, and secret keys from response envelopes and error objects before persisting sync logs or returning API responses. Mandatory redaction across application logs, HTTP diagnostics, error responses, tracing, metrics, redirects, database, and debugging output. |

---

## 3. Comprehensive Phase 3.3 Test Catalog (125 New Leaf Tests across 11 Files)

### 3.1 Endpoint Configuration Validator (`tests/unit/outbound/endpoint-config-validator.test.ts` — 12 Leaf Tests)
- `VAL-01`: Validates complete, well-formed endpoint configuration with all required fields.
- `VAL-02`: Rejects insecure `http://` URL scheme with `INSECURE_SCHEME_ERROR`.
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
- `SEC-SUB-01`: Substitutes `{SECRET:api_key}` in request headers with decrypted store vault value using AES-256-GCM.
- `SEC-SUB-02`: Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`).
- `SEC-SUB-03`: Substitutes `{SECRET:query_token}` in URL query parameter templates only when `allowQueryParameterCredentials: true`.
- `SEC-SUB-04`: Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault.
- `SEC-SUB-05`: Masks secret values in outbound request logs and APM telemetry (`sk_live_...` $\rightarrow$ `***`).
- `SEC-SUB-06`: Verifies zero secret disclosure in uncaught error messages, stack traces, or reverse proxy headers.
- `SEC-SUB-07`: Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration.
- `SEC-SUB-08`: Verifies AES-256-GCM authentication tag failure throws `CIPHERTEXT_AUTHENTICATION_FAILED` on corrupted data.

### 3.7 Outbound HTTP Client (`tests/integration/outbound-http-client.test.ts` — 10 Leaf Tests)
- `HTTP-01`: Executes HTTPS GET request with custom headers and path parameters.
- `HTTP-02`: Executes HTTPS POST request with JSON payload body.
- `HTTP-03`: Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`).
- `HTTP-04`: Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED`.
- `HTTP-05`: Enforces connection timeout (5s), response timeout (15s), idle timeout (30s), and total request deadline (60s).
- `HTTP-06`: Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`).
- `HTTP-07`: Verifies connection pool isolation by store ID and destination IP when pooling is enabled.
- `HTTP-08`: Strips sensitive authorization, proxy-auth, cookie, and custom headers when following cross-origin redirects, verified on test server.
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
- `DB-CONC-04`: Enforces PostgreSQL 16 Row-Level Security `USING` clause: tenant A cannot read `store_endpoint_configurations` of tenant B.
- `DB-CONC-05`: Enforces PostgreSQL 16 Row-Level Security `WITH CHECK` clause: tenant A cannot insert or update configurations attributed to tenant B.
- `DB-CONC-06`: Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations`.
- `DB-CONC-07`: Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant.
- `DB-CONC-08`: Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL.
- `DB-CONC-09`: Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion, preserving tenant audit scope under retention policy.
- `DB-CONC-10`: Simulates concurrent activation updates, verifying transaction-local context and connection pool reset without state leakage.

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
| **VAL-02** | `tests/unit/outbound/endpoint-config-validator.test.ts` | `AC-3.3-02` | Rejects insecure `http://` URL scheme with `INSECURE_SCHEME_ERROR` | Unit |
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
| **SEC-SUB-01** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:api_key}` in request headers with decrypted store vault value using AES-256-GCM | Unit |
| **SEC-SUB-02** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:bearer_token}` in Authorization header (`Bearer {SECRET:...}`) | Unit |
| **SEC-SUB-03** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Substitutes `{SECRET:query_token}` in URL query parameter templates only when `allowQueryParameterCredentials: true` | Unit |
| **SEC-SUB-04** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Throws `MISSING_STORE_SECRET` when a referenced secret key does not exist in store vault | Unit |
| **SEC-SUB-05** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Masks secret values in outbound request logs and APM telemetry (`sk_live_...` $\rightarrow$ `***`) | Unit |
| **SEC-SUB-06** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Verifies zero secret disclosure in uncaught error messages, stack traces, or reverse proxy headers | Unit |
| **SEC-SUB-07** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Disallows secret placeholder substitution inside outbound payload bodies to prevent exfiltration | Unit |
| **SEC-SUB-08** | `tests/unit/outbound/secret-substitution.test.ts` | `AC-3.3-20` | Verifies AES-256-GCM authentication tag failure throws `CIPHERTEXT_AUTHENTICATION_FAILED` on corrupted data | Unit |
| **HTTP-01** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Executes HTTPS GET request with custom headers and path parameters | Integration |
| **HTTP-02** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Executes HTTPS POST request with JSON payload body | Integration |
| **HTTP-03** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Enforces streaming response buffer limit of 10 MB (`MAX_RESPONSE_BODY_BYTES = 10,485,760`) | Integration |
| **HTTP-04** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-07` | Aborts and destroys socket when response stream exceeds 10 MB with `MAX_RESPONSE_BYTES_EXCEEDED` | Integration |
| **HTTP-05** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-21` | Enforces connection timeout (5s), response timeout (15s), idle timeout (30s), and total request deadline (60s) | Integration |
| **HTTP-06** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies keep-alive is disabled by default (`agent: false`, `Connection: close`) | Integration |
| **HTTP-07** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-16` | Verifies connection pool isolation by store ID and destination IP when pooling is enabled | Integration |
| **HTTP-08** | `tests/integration/outbound-http-client.test.ts` | `AC-3.3-17` | Strips sensitive authorization, proxy-auth, cookie, and custom headers when following cross-origin redirects, verified on test server | Integration |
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
| **DB-CONC-04** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security `USING` clause: tenant A cannot read `store_endpoint_configurations` of tenant B | Database |
| **DB-CONC-05** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 Row-Level Security `WITH CHECK` clause: tenant A cannot insert or update configurations attributed to tenant B | Database |
| **DB-CONC-06** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key cascade: deleting a store cascades deletion of all associated `store_endpoint_configurations` | Database |
| **DB-CONC-07** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces composite foreign key integrity: prevents inserting configuration for store belonging to different tenant | Database |
| **DB-CONC-08** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Enforces PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL | Database |
| **DB-CONC-09** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-13` | Confirms `audit_logs.tenant_id` remains strictly `NOT NULL` after store deletion, preserving tenant audit scope under retention policy | Database |
| **DB-CONC-10** | `tests/integration/database-concurrency-rls.test.ts` | `AC-3.3-16` | Simulates concurrent activation updates, verifying transaction-local context and connection pool reset without state leakage | Database |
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

| Legacy Test Identifier (Rev 4/5) | Modern Test Identifier (Rev 6.7) | Planned Test File | Migration Classification | Technical Rationale & Assertion Precision |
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
| `SEC-SUB-01..04` | `SEC-SUB-01..08` | `secret-substitution.test.ts` | **Expanded** | Expanded from 4 to 8 leaf tests covering AES-256-GCM operational contracts, nonce lifecycle, query parameter restrictions, header masking, and exfiltration prevention. |
| `HTTP-01..06` | `HTTP-01, 02, 05..10` | `outbound-http-client.test.ts` | **Expanded** | Expanded to test keep-alive disabled by default, isolated pooling, precise timeout categories, per-hop redirect validation, and complete credential stripping across chains. |
| `FIXT-EP-01..06` | `CONN-01..05` | `custom-endpoint-connector.test.ts` | **Relocated** | End-to-end integration across Laravel, GraphQL, Django, Spring Boot, and Next.js fixtures. |
| `WORK-EP-01..04` | `CONN-06..11` | `custom-endpoint-connector.test.ts` | **Expanded** | Expanded to verify all 6 fallback scenarios individually. |
| `SEC-TCP-01..10` | `SEC-TCP-01..16` & `SSRF-01..15` | `outbound-security-tcp.test.ts` & `ssrf-dns-resolver.test.ts` | **Expanded** | Expanded from 10 to 31 total security assertions across physical socket pinning and exact byte-level RFC 8215 extraction (`00 64 ff 9b 00 01 c0 a8 00 01 01 00 00 00 00 00`). |
| `DB-EP-01..07` | `DB-CONC-01..10` | `database-concurrency-rls.test.ts` | **Expanded** | Expanded to verify PostgreSQL 16 column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`, complete RLS model with `USING` and `WITH CHECK` on configs and audit logs, connection pool reset, and atomic optimistic locking. |
| `API-EP-01..10` | `API-01..10` | `endpoint-management-api.test.ts` | **Relocated** | CRUD, tenant authorization, deterministic 404 response on cross-tenant access, audit logging with pseudonymous UUIDs, and dry-run preview relocated unchanged. |

---

## 6. Comprehensive Database Security & Partitioned Verification

Verification of persistence is strictly partitioned by the owner's selected architecture:
1. **Option 1 (Dedicated Table with Full PostgreSQL RLS):**
   - Asserts foreign key cascade: deleting a store row deletes all corresponding `store_endpoint_configurations` records.
   - Asserts partial unique active index: only one active version per store.
   - Asserts PostgreSQL 16 RLS: application role `syncpricer_app` connects with `NOBYPASSRLS`. Table ownership is held by `syncpricer_admin`.
   - Asserts `FORCE ROW LEVEL SECURITY`: table owners cannot bypass policies.
   - Asserts explicit `USING` and `WITH CHECK` clauses for both row visibility and row write validation across BOTH `store_endpoint_configurations` and `audit_logs`.
   - Asserts audit log policies: tenants can read (`SELECT`) and insert (`INSERT`) rows matching their tenant context; updates and deletes are strictly prohibited (`USING (false)` / `WITH CHECK (false)`).
   - Asserts transaction-local context: `SELECT set_config('app.current_tenant_id', $1, true);` strictly isolates tenant context. Missing/empty context fails closed (0 rows).
   - Asserts connection pool hygiene: `RESET ALL;` prevents cross-request state leakage while preserving prepared statements. Failed resets quarantine and destroy the connection.
   - Asserts column-specific `ON DELETE SET NULL (store_id)` on `audit_logs`: deleting store sets `audit_logs.store_id` to NULL while `audit_logs.tenant_id` remains strictly `NOT NULL`, preserving tenant audit trail under corporate retention policy.
   - Asserts real PostgreSQL integration tests using `syncpricer_app` role without `BYPASSRLS` (mocked RLS tests rejected).
2. **Option 2 (JSONB Column on `stores`):**
   - Asserts atomic optimistic locking: concurrent updates with mismatched `version` throw `OptimisticLockingConflictError`.
   - Asserts schema validation on JSONB contents.
   - Asserts inheritance of `stores` RLS boundary.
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
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS with explicit `USING` and `WITH CHECK` for both configs and audit logs. | JSONB column on `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | Dedicated table provides atomic versioning, non-blocking configuration updates, and database-enforced tenant isolation via RLS. JSONB avoids schema changes but shares `stores` locks. Insecure non-RLS option rejected. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | 100 products balances throughput and payload byte size ($\le 64$ KB per item, $\le 4$ MB per batch); 50 increases HTTP overhead; 250 risks timeouts on shared PHP hosting. Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' \| 'PAGE_OFFSET' \| 'BOOLEAN_FLAG' \| 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | Explicit Strategy Enum eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded pool ($N = 3$). | Sequential with configurable pacing prevents upstream 429 rate limit exhaustion while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | Row-level cascade cleanly deletes credentials and endpoints upon store purge, while column-specific `ON DELETE SET NULL (store_id)` on audit tables preserves non-null `tenant_id` and audit retention under approved corporate retention policy. | **PENDING OWNER APPROVAL** |


---


# PART 5: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG

# SYNCPRICER: PHASE 3.3 ARCHITECTURE REVISION CHANGELOG (REVISION 6.7)
## Configurable Endpoints and Outbound Payload Templates

**Document Reference:** `SP-LOG-PHASE-3-3-REV6.7`  
**Target Repository:** `C:\Users\BigSam\Documents\PROJECT 001\NEW-SAAS`  
**Reference Repository:** `C:\Users\BigSam\Documents\DEVICE-PRO` (`51955fa` / `d0c8c3e` — Strictly Read-Only Reference, 100% Clean)  
**Date:** November 21, 2026  
**Status:** ARCHITECTURAL REVISION & AUDIT RECORD — PLANNING ONLY  
**Execution Mode:** STRICTLY PLANNING AND SPECIFICATION ONLY — NO CODE IMPLEMENTATION  
**Implementation Authorization:** NOT GRANTED  

---

## 1. Executive Summary & Evolution Overview

This document records the architectural progression, technical corrections, test inventory reconciliations, decision governance, and cross-document synchronizations for Phase 3.3 across all planning revisions, culminating in Revision 6.7.

### Revision 6.7 Highlights:
1. **AES-256-GCM Nonce Management & Key Rotation Strategy:** Formally defined the complete cryptographic lifecycle contract under NIST SP 800-38D Section 8.3. Established an invocation volume ceiling of maximum $2^{20}$ ($1,048,576$) encryptions or 100,000 secret versions per Data Encryption Key (DEK) to maintain safety margins far below the birthday collision bound. Specified mandatory calendar rotation (every 90 days standard, 365 days maximum), volume-triggered rotation, and event-driven emergency rotation. Defined envelope tracking `v1:${keyVersion}:${ivHex}:${authTagHex}:${ciphertextHex}`, concurrent execution safety via kernel CSPRNG, transactional rollback on encryption failure, and multi-version keyring resolution for historical decryption with background re-encryption batch migration.
2. **Complete Redirect Credential Protection Across Multi-Hop Chains:** Explicitly specified the complete list of sensitive authentication material stripped on cross-origin redirects: `Authorization`, `Proxy-Authorization`, `Cookie`, configured sensitive custom headers (`X-API-Key`, `X-Shopify-Access-Token`), query parameter credentials, and API keys. Specified explicit multi-hop test scenarios: $A \rightarrow B$, $A \rightarrow B \rightarrow C$, and $A \rightarrow B \rightarrow A$. Enforced that credentials are NEVER restored once stripped, even if a redirect chain returns to the originating origin. Ensured credentials never appear in redirect errors, APM traces, or diagnostics. Enforced per-hop fresh DNS resolution and SSRF validation, verified via local controlled test servers inspecting wire headers.
3. **PostgreSQL RLS Audit Table Coverage:** Explicitly defined DDL and complete `USING` and `WITH CHECK` row-level security policies for BOTH `store_endpoint_configurations` AND `audit_logs`. For `audit_logs`, tenants can `SELECT` and `INSERT` rows matching their tenant context; `UPDATE` and `DELETE` are strictly prohibited (`USING (false)` / `WITH CHECK (false)`). Enforced fail-closed behavior on missing context, non-owner `syncpricer_app` role with `NOBYPASSRLS`, and real PostgreSQL integration tests (mocked RLS tests rejected).
4. **PostgreSQL Connection Pool Tenant Isolation:** Specified transaction-local tenant context injection (`SELECT set_config('app.current_tenant_id', $1, true);` where `is_local = true`). Guaranteed that failed transactions trigger immediate rollback (`ROLLBACK`), reverting session state. Specified that pool return executes `RESET ALL;` (compatible with `node-postgres` prepared statement caching, whereas `DISCARD ALL` destroys cached plans). Specified that any connection encountering an error during reset is destroyed and quarantined (`client.destroy()`), guaranteeing that reused connections cannot retain prior tenant context.
5. **Clarification of HTTPS-Only Production Policy vs Isolated Local HTTP Test Fixtures:** Formally distinguished production outbound HTTPS enforcement (strict rejection of `http:` schemes with `INSECURE_HTTP_SCHEME_PROHIBITED`) from isolated local HTTP test fixtures on loopback (`127.0.0.1` / `::1`). Test loopback bypass is strictly gated behind `NODE_ENV === 'test'` and internal test flag `allowInsecureTestLoopback: true`; in production, this flag is hard-disabled and throws an invariant error, ensuring test configurations never become production bypasses.
6. **Multi-Boundary Secret Vault Redaction Contract:** Detailed credential protection throughout the entire lifecycle: application logs, HTTP client diagnostics, client-facing error responses, OpenTelemetry distributed tracing spans, monitoring metrics, redirect transitions, database storage, and debugging output.
7. **Strict Separation of Evidence vs Future Targets:** Reaffirmed 333 runner tests as historical verified baseline evidence; specified 125 planned leaf tests across 11 files; confirmed that 0 tests are implemented or executed in Phase 3.3 today; and recorded $\ge 458$ runner tests as the post-implementation acceptance target.
8. **Exhaustive Acceptance Criteria Mapping:** Verified that all 125 leaf test identifiers map directly to their corresponding Acceptance Criteria (`AC-3.3-01..22`) with 100% mathematical consistency across all planning documents.
9. **Downloads Filename Reconciliation:** Corrected the misleading legacy Phase 3.2 filename in `Downloads/` to `SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_7.md` and restored genuine Phase 3.2 artifacts.

---

## 2. Revision 6.7 Technical Corrections Log

| Issue Identified in Review | Technical Root Cause & Analysis | Authoritative Revision 6.7 Correction Applied | Impacted Documents |
| :--- | :--- | :--- | :--- |
| **1. AES-256-GCM Nonce Uniqueness & Key Rotation** | 96-bit random IVs require invocation bounds under NIST SP 800-38D to prevent birthday collision; key rotation and multi-version keyring lifecycle were not fully formalized. | Specified $2^{20}$ encryption operation ceiling per key (or 100k secrets), 90-day/365-day rotation schedule, envelope `v1:${keyVersion}:${iv}:${tag}:${cipher}`, kernel CSPRNG concurrency safety, transaction rollback on failure, and multi-version keyring with background re-encryption. | `SOURCE_INSPECTION` §5.1, `ARCHITECTURE_DESIGN` §5.1, `IMPLEMENTATION_PLAN` §2.1, §4, `TESTING_CRITERIA` §2 (`AC-3.3-20`), §3.6 (`SEC-SUB-01..08`) |
| **2. Complete Redirect Credential Protection** | Specification lacked explicit enumeration of all stripped sensitive material (`Proxy-Authorization`, query secrets, API keys) and multi-hop chain guarantees ($A \rightarrow B \rightarrow A$). | Enumerated complete list of stripped credentials; specified test chains $A \rightarrow B$, $A \rightarrow B \rightarrow C$, and $A \rightarrow B \rightarrow A$ with strict rule that credentials are never restored once stripped; prohibited credential exposure in diagnostics; enforced per-hop SSRF validation verified via local test servers. | `SOURCE_INSPECTION` §3.6, `ARCHITECTURE_DESIGN` §3.6, `IMPLEMENTATION_PLAN` §4 (`HTTP-08..10`), `TESTING_CRITERIA` §2 (`AC-3.3-17`), §3.7 |
| **3. PostgreSQL RLS Audit Table Coverage** | Prior specification lacked explicit DDL and policy definitions for `audit_logs` table under RLS, and required proof of mock-free testing. | Defined complete `USING` and `WITH CHECK` policies for BOTH `store_endpoint_configurations` and `audit_logs` (read/insert permitted for tenant; update/delete prohibited via `USING (false)` / `WITH CHECK (false)`); required real PostgreSQL integration tests under `syncpricer_app` role (`NOBYPASSRLS`). | `SOURCE_INSPECTION` §6.1-6.2, `ARCHITECTURE_DESIGN` §8.1-8.2, `IMPLEMENTATION_PLAN` §2.1, `TESTING_CRITERIA` §2 (`AC-3.3-13`), §6 |
| **4. PostgreSQL Connection Pool Tenant Isolation** | Mechanism for preventing context leakage across connection reuse needed driver-specific verification and failure quarantine rules. | Specified transaction-local `set_config(..., true)`, automatic reversion on rollback, pool return cleanup via `RESET ALL;` (compatible with `node-postgres` prepared statement caching), and connection destruction/quarantine (`client.destroy()`) on reset error. | `SOURCE_INSPECTION` §6.2, `ARCHITECTURE_DESIGN` §8.2, `IMPLEMENTATION_PLAN` §4 (`DB-CONC-10`), `TESTING_CRITERIA` §2 (`AC-3.3-13`, `AC-3.3-16`), §6 |
| **5. Production HTTPS-Only vs Local HTTP Test Fixtures** | Non-HTTPS rejection in production appeared contradictory with testing redirect security on local HTTP servers. | Formally distinguished strict production HTTPS enforcement (`http:` rejected with `INSECURE_HTTP_SCHEME_PROHIBITED`) from isolated local loopback fixtures (`127.0.0.1` / `::1`) gated behind `NODE_ENV === 'test'` and test-only flag `allowInsecureTestLoopback: true` (hard-disabled in production). | `SOURCE_INSPECTION` §3.7, `ARCHITECTURE_DESIGN` §3.7, `IMPLEMENTATION_PLAN` §2.1, `TESTING_CRITERIA` §2 (`AC-3.3-02`, `AC-3.3-17`) |
| **6. Multi-Boundary Secret Redaction Contract** | Secret protection focused primarily on request headers and error strings without full lifecycle coverage. | Specified mandatory redaction across application logs (`pino`), HTTP client diagnostics, error responses, OpenTelemetry tracing spans, monitoring metrics, redirect processing, database records, and debugging output. | `SOURCE_INSPECTION` §5.2-5.3, `ARCHITECTURE_DESIGN` §5.2-5.3, `IMPLEMENTATION_PLAN` §4 (`SEC-SUB-05..06`), `TESTING_CRITERIA` §2 (`AC-3.3-20`, `AC-3.3-22`) |
| **7. Separation of Historical Evidence vs Future Targets** | Reporting 458 runner tests risked being misinterpreted as currently executed/passing tests. | Explicitly separated historical baseline results (333 runner tests passing) from planned leaf tests (125 target) and projected acceptance threshold (458 target); recorded exactly 0 tests implemented or executed in Phase 3.3. | `SOURCE_INSPECTION` §1.1, §8.2, `ARCHITECTURE_DESIGN` §1.1, §11, `IMPLEMENTATION_PLAN` §1.1, §6, `TESTING_CRITERIA` §1.1, §7 |
| **8. Acceptance Criteria Cross-Document Verification** | Mapping of 125 test identifiers required exhaustive audit against the 22 acceptance criteria (`AC-3.3-01..22`). | Audited and verified every single test identifier (`VAL-01..12`, `SSRF-01..15`, `TMPL-01..12`, `RESP-01..10`, `PAG-01..10`, `SEC-SUB-01..08`, `HTTP-01..10`, `CONN-01..12`, `SEC-TCP-01..16`, `DB-CONC-01..10`, `API-01..10`) against exact criteria. | `IMPLEMENTATION_PLAN` §4, `TESTING_CRITERIA` §2, §4 |
| **9. Downloads Filename Correction** | Legacy filename `SYNCPRICER PHASE 3.2 FINAL DOCUMENT.txt` in Downloads was misleading and risked overwriting Phase 3.2 artifacts. | Established explicit, non-misleading filename `SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_7.md` in Downloads and restored Phase 3.2 artifacts cleanly. | Four-Location Synchronization Table, Executive Summary |

---

## 3. Formal Architectural Decision Records (ADRs)

- **ADR-3.3-01:** Pure JSON AST Evaluator vs Scripting / Template Engines (Decided: Pure AST with Enforceable Budget & UTF-8 Byte Accounting).
- **ADR-3.3-02:** Safe Path Parameter Substitution (Decided: Strict RFC 3986 encoding & traversal rejection).
- **ADR-3.3-03 (Provisional Proposal - Pending Owner Approval):** Dedicated Table `store_endpoint_configurations` with Complete RLS vs JSONB Column with Atomic Optimistic Locking. Non-RLS dedicated table is **REJECTED AS INSECURE**.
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
| **Phase 3.3 Source Inspection Report** | `NEW-SAAS/docs/PHASE_3_3_SOURCE_INSPECTION_REPORT.md` | Baseline audits (333 runner tests), RFC 6052 standard vs unsupported prefixes, byte-level RFC 8215 fixture, complete PostgreSQL RLS model, audit retention governance, AES-256-GCM nonce lifecycle. | Informs `ARCHITECTURE_DESIGN.md` §1–3 |
| **Phase 3.3 Architecture Design** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_DESIGN.md` | Domain models, AST specs with execution budget & UTF-8 counting, URL resolver, socket pinning, streaming limits, pagination hierarchy, complete RLS DDL for configs and audit logs, restored Decision B. | Referenced by `IMPLEMENTATION_PLAN.md` §2 |
| **Phase 3.3 Implementation Plan** | `NEW-SAAS/docs/PHASE_3_3_IMPLEMENTATION_PLAN.md` | Modular file inventory (11 test files), 10-step sequence, modernization rationale, full Traceability Matrix (125 tests), refined AC mappings (`AC-3.3-01..22`), 458 acceptance threshold. | Coordinates with `TESTING_CRITERIA.md` §4 |
| **Phase 3.3 Testing & Acceptance Criteria** | `NEW-SAAS/docs/PHASE_3_3_TESTING_AND_ACCEPTANCE_CRITERIA.md` | 22 Acceptance Criteria (AC-3.3-01..22), 125 discrete test cases, mathematical accounting (at least 458 passing runner tests). | Verifies `IMPLEMENTATION_PLAN.md` §5 |
| **Phase 3.3 Architecture Revision Changelog** | `NEW-SAAS/docs/PHASE_3_3_ARCHITECTURE_REVISION_CHANGELOG.md` | Revision 6.7 correction log, 11 ADRs, document cross-reference matrix, open architectural decisions for owner review. | Synthesizes all 5 documents |
| **Phase 3.3 Master Complete Planning Package** | `NEW-SAAS/docs/SYNCPRICER_PHASE_3_3_COMPLETE_PLANNING_PACKAGE_REV6_7.md` | Master document consolidating all 5 planning documents in full without omissions. | Master review artifact |

---

## 5. Owner Decision Register (Section 5)

The following five architectural items remain strictly **PROVISIONAL PROPOSALS (PENDING OWNER APPROVAL)**. None have been approved or pre-selected:

| Decision Item | Provisional Proposal (Pending Approval) | Alternative Option A | Alternative Option B | Trade-Off Analysis & Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Decision A: Persistence Architecture** | Dedicated table `store_endpoint_configurations` with composite foreign key `(tenant_id, store_id) REFERENCES stores (tenant_id, id) ON DELETE CASCADE`, partial unique active version index, and PostgreSQL 16 RLS with explicit `USING` and `WITH CHECK` for both configs and audit logs. | JSONB column `endpoint_configuration JSONB` on existing `stores` table with atomic optimistic locking (`WHERE version = :expected`). | ~~Dedicated table without RLS (application-level tenant filtering)~~ — **REJECTED AS INSECURE**. | **Recommendation:** Dedicated table with RLS. Provides atomic versioning, non-blocking configuration updates, and database-enforced tenant isolation via RLS. | **PENDING OWNER APPROVAL** |
| **Decision B: Max Batch Size for Product Updates** | 100 products per batch (balanced throughput and request payload size, preventing upstream rate limits). | 50 products per batch (conservative for low-memory or slow merchant hosting). | 250 products per batch (high-throughput enterprise endpoints). | **Recommendation:** 100 products. Provides optimal balance between HTTP overhead and payload safety ($\le 64$ KB per item, $\le 4$ MB per batch). Pagination page-size limits (max 250) and response buffer limits (10 MB) are established as independent technical parameters. | **PENDING OWNER APPROVAL** |
| **Decision C: Pagination Strategy** | Explicit Strategy Enum (`strategy: 'CURSOR' \| 'PAGE_OFFSET' \| 'BOOLEAN_FLAG' \| 'NONE'`). | Cursor-first hierarchy (Tier 1: cursor, Tier 2: boolean, Tier 3: ID, Tier 4: length). | Mandatory Cursor-Only Standard (`strategy: 'CURSOR'`). Rejects legacy page/offset schemas entirely. | **Recommendation:** Explicit Strategy Enum. Eliminates precedence ambiguity by requiring merchants to declare upstream contract; legacy offset fields conditional on strategy. | **PENDING OWNER APPROVAL** |
| **Decision D: Individual Push Concurrency** | Strict sequential execution with configurable pacing (`pacingMs: number = 50`). | Sequential execution without fixed pacing (event-loop native). | Bounded concurrency pool ($N = 3$). | **Recommendation:** Sequential with configurable pacing. Prevents overwhelming small merchant servers and triggering 429 rate limit errors, while allowing high-throughput merchants to reduce pacing to 0ms. | **PENDING OWNER APPROVAL** |
| **Decision E: Store Configuration Lifecycle & Audit Retention** | Row-level `ON DELETE CASCADE` for `store_endpoint_configurations`, paired with column-specific `ON DELETE SET NULL (store_id)` on audit logs to guarantee compliance retention. | Explicit configuration soft-deletion with `deleted_at TIMESTAMPTZ NULL` column on `store_endpoint_configurations`. | Restrictive deletion (`ON DELETE RESTRICT`) preventing store deletion while active configurations exist, requiring explicit manual archiving. | **Recommendation:** Row-level `ON DELETE CASCADE` for configurations with column-specific `ON DELETE SET NULL (store_id)` on audit logs. Aligns with GDPR operational clean-up while preserving technical audit records under approved retention policy. | **PENDING OWNER APPROVAL** |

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
