# SYNCPRICER SUBSCRIPTION & PAYSTACK INTEGRATION ARCHITECTURE

**Document Code**: PAY-SP-004  
**Product**: SyncPricer Platform  
**Target Payment Gateway**: Paystack (Recurring Billing & Subscriptions API)  
**Status**: Stage 1 Architecture Specification  
**Notice**: *All subscription pricing figures proposed herein are illustrative placeholders and subject to final commercial approval by the Product Owner.*

---

## 1. Commercial Separation & Entity Isolation Covenant

To ensure complete legal, accounting, and financial independence between DEVICE PRO and SyncPricer:
- **Dedicated Paystack Account**: SyncPricer will be configured under its own separate Paystack merchant account, registered to the SyncPricer corporate entity.
- **Zero Financial Routing via DEVICE PRO**: DEVICE PRO's Paystack account, secret keys (`PAYSTACK_SECRET_KEY`), and webhook endpoints will never touch, receive, or route SaaS subscription revenues.
- **Separate Webhook Handlers**: SyncPricer webhooks will be hosted at `https://api.syncpricer.io/v1/billing/webhooks/paystack`.

---

## 2. Commercial Subscription Plans & Quota Tiers

SyncPricer monetizes via monthly and annual recurring subscriptions structured around product catalog size, spreadsheet import volume, and connected stores.

> [!NOTE]
> **Owner Approval Notice**: The currency amounts below are proposed initial models for the Nigerian and West African market with USD equivalent options for international merchants. Final pricing will be locked during Stage 2 upon owner sign-off.

| Plan Tier | Proposed Monthly Fee | Proposed Annual Fee (2 Months Free) | Max Products Managed | Monthly Import Rows Quota | Store Integrations | Team Seats | Outbound Sync Cadence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Free Trial** | ₦0 / 14 Days | N/A | Up to 100 | Up to 500 rows | 1 Store | 1 Seat | Manual Only |
| **Starter** | ₦25,000 / mo | ₦250,000 / yr | Up to 1,000 | Up to 5,000 rows/mo | 2 Stores | 2 Seats | Real-time on Import |
| **Professional** | ₦65,000 / mo | ₦650,000 / yr | Up to 10,000 | Up to 50,000 rows/mo | 5 Stores | 5 Seats | Real-time + Auto-Schedule |
| **Enterprise** | Custom / ₦180,000+ | Custom / ₦1,800,000+ | Unlimited | Unlimited | Unlimited | Unlimited | Dedicated Queue & Priority |

---

## 3. Paystack Subscriptions Integration Mechanics

Paystack provides a robust recurring billing infrastructure. SyncPricer integrates with Paystack's **Plans, Customers, and Subscriptions APIs**.

### 3.1 Initial Checkout Flow
```mermaid
sequenceDiagram
    autonumber
    actor Merchant as Merchant (Browser)
    participant Web as SyncPricer Dashboard
    participant API as SyncPricer Backend API
    participant PS as Paystack Core API
    participant DB as PostgreSQL Database

    Merchant->>Web: Selects Plan (e.g. Professional Monthly)
    Web->>API: POST /v1/billing/checkout (plan_id: "plan_prof_monthly")
    API->>PS: POST /transaction/initialize (email, amount, plan_code, callback_url)
    PS-->>API: Returns authorization_url & access_code
    API-->>Web: Returns authorization_url
    Web->>Merchant: Redirects to Paystack Hosted Payment Page
    Merchant->>PS: Enters Card / Bank Details & Completes 3DS Auth
    PS-->>Merchant: Redirects back to SyncPricer /dashboard/billing/callback
    PS->>API: Asynchronous Webhook: charge.success & subscription.create
    API->>DB: Updates subscription status to 'active', stores auth_code
    Web->>API: GET /v1/billing/status
    API-->>Web: Confirms 'active' subscription
    Web->>Merchant: Displays Subscription Activated Screen
```

### 3.2 Key Paystack API Endpoints Utilized
1. **Create Plan (`POST https://api.paystack.co/plan`)**:
   Executed during platform initialization to declare plan codes (e.g., `PLN_starter_m`, `PLN_prof_m`).
2. **Initialize Transaction (`POST https://api.paystack.co/transaction/initialize`)**:
   Attaches the `plan` code to the initial charge. When payment succeeds, Paystack automatically converts the authorization into a recurring subscription.
3. **Manage Subscription Link (`POST https://api.paystack.co/subscription/manage/link`)**:
   Generates a secure, temporary Paystack URL where merchants can update expired cards or cancel subscriptions directly.

---

## 4. Webhook Architecture & Event Processing

Webhooks are the authoritative source of truth for all asynchronous subscription lifecycle changes.

### 4.1 Cryptographic Signature Verification
Every Paystack webhook includes an `x-paystack-signature` header containing an HMAC-SHA512 hash calculated with the SyncPricer Paystack Secret Key:

```javascript
const crypto = require('crypto');

function verifyPaystackWebhook(rawBodyBuffer, signatureHeader, secretKey) {
  const hash = crypto
    .createHmac('sha512', secretKey)
    .update(rawBodyBuffer)
    .digest('hex');
  return hash === signatureHeader;
}
```

### 4.2 Webhook Event Handlers & Business Logic

| Paystack Event | Description | SyncPricer System Action |
| :--- | :--- | :--- |
| `subscription.create` | New recurring subscription established | Stores `paystack_subscription_code`, `paystack_email_token`, and sets status to `active`. |
| `charge.success` | Recurring billing charge succeeded | Records record in `payment_transactions`, extends `current_period_end` by 1 month/year, resets monthly import row counter. |
| `invoice.create` | Upcoming invoice generated | Logs pending renewal in audit logs. |
| `invoice.payment_failed` | Recurring charge failed (e.g. insufficient funds) | Enters Dunning workflow: marks subscription `past_due`, increments failed retry count, emails merchant. |
| `subscription.disable` | Subscription canceled or expired | Updates status to `canceled`. Retains existing store data; restricts bulk import execution. |
| `subscription.expiring_cards`| Merchant's registered payment card expires this month | Displays in-app warning banner prompting merchant to update payment method. |

### 4.3 Idempotency & Replay Defense
To eliminate duplicate provisioning from network retries:
1. Every incoming webhook records its unique Paystack `event_id` in a Redis key with a 72-hour TTL.
2. If the same `event_id` arrives again, the server acknowledges with `HTTP 200 OK` immediately without re-processing.

---

## 5. Dunning, Grace Periods & Subscription Expiry Enforcement

When a payment fails, SyncPricer adheres to a fair and merchant-friendly dunning process that balances revenue recovery with merchant goodwill:

```
[Charge Fails] (Day 0)
      │
      ▼
Paystack retries charge on Day 1, Day 3, and Day 7
      │
      ├── Status updated to `past_due`
      ├── Automated email: "Payment failed for your SyncPricer subscription"
      └── In-app persistent banner: "Your card was declined. Update card within 5 days."
      │
      ├── If Payment Recovers: Restores status to `active`
      │
      └── If Unresolved after 7 Days:
            │
            ▼
      [Grace Period Expires] (Day 8)
            ├── Status transitions to `unpaid`
            ├── Master Catalog & Store Connections remain PRESERVED (Zero data loss)
            ├── Outbound Store Sync: Preserved (stores remain online)
            └── Bulk Import Engine: LOCKED (Merchant cannot apply new spreadsheets)
```

---

## 6. Usage Quota Enforcement Architecture

SyncPricer enforces plan limits in real-time at the API Gateway and application middleware layer:

1. **Product Count Limit**:
   - Evaluated before `products/bulk-upsert` or applying an import.
   - Query: `SELECT COUNT(*) FROM products WHERE tenant_id = ? AND is_active = TRUE`.
   - If `current_count + incoming_new_count > max_products_limit`, the import application is blocked with a clear upgrade prompt.
2. **Monthly Import Row Quota**:
   - Reset on the 1st of each billing cycle (`current_period_start`).
   - Incremented each time an import batch achieves `successfully_applied`.
   - If row quota is exhausted, merchants can either purchase an instant one-off top-up pack or upgrade their subscription tier.
3. **Store Connection Limit**:
   - Evaluated when attempting `POST /v1/stores/connect`. Blocked if active store count matches `max_stores_limit`.

