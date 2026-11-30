# SYNCPRICER ECOMMERCE INTEGRATION ARCHITECTURE

**Document Code**: INT-SP-003  
**Product**: SyncPricer Platform  
**Target Systems**: WooCommerce, Shopify, and Custom Headless Stores  
**Status**: Stage 1 Architecture Specification  

---

## 1. Architectural Strategy: The Universal Connector Adapter Pattern

Multi-platform ecommerce integration requires an abstraction layer that insulates the core pricing and import engine from third-party API quirks, varying rate limits, and distinct data formats.

SyncPricer establishes the **Universal Ecommerce Adapter Pattern** (`IEcommerceConnector`). Every connected platform implements this standard contract:

```mermaid
classDiagram
    class IEcommerceConnector {
        <<interface>>
        +validateCredentials(credentials) Promise~boolean~
        +testConnection() Promise~ConnectionHealth~
        +fetchCatalog(cursor, limit) Promise~ExternalCatalogPage~
        +batchPushProducts(products) Promise~BatchPushResult~
        +batchPushPrices(prices) Promise~BatchPushResult~
        +batchPushInventory(inventory) Promise~BatchPushResult~
        +handleWebhook(rawBody, headers) Promise~WebhookEvent~
    }

    class WooCommerceConnector {
        -client: WooCommerceRestClient
        -baseUrl: string
        +batchPushProducts(products)
        +batchPushPrices(prices)
        +batchPushInventory(inventory)
    }

    class ShopifyConnector {
        -graphqlClient: ShopifyAdminGraphqlClient
        -shopDomain: string
        +batchPushProducts(products)
        +batchPushPrices(prices)
        +batchPushInventory(inventory)
    }

    class CustomApiConnector {
        -webhookDispatcher: SignedWebhookClient
        +batchPushProducts(products)
        +batchPushPrices(prices)
        +batchPushInventory(inventory)
    }

    IEcommerceConnector <|.. WooCommerceConnector
    IEcommerceConnector <|.. ShopifyConnector
    IEcommerceConnector <|.. CustomApiConnector
```

---

## 2. WooCommerce Connector Architecture

WooCommerce powers over 30% of global ecommerce stores. SyncPricer connects with WooCommerce via both a **Direct REST API Adapter** and an optional **SyncPricer WordPress Helper Plugin**.

### 2.1 Connection Mechanics & Authentication
- **Protocol**: HTTPS using WooCommerce REST API v3 (`/wp-json/wc/v3/...`).
- **Authentication**: HTTP Basic Auth over TLS with `consumer_key` (`ck_...`) and `consumer_secret` (`cs_...`).
- **Setup Flow**:
  1. Merchant navigates to WooCommerce Admin > Settings > Advanced > REST API.
  2. Merchant generates keys with Read/Write permissions.
  3. Merchant pastes Store URL, Consumer Key, and Consumer Secret into SyncPricer.
  4. SyncPricer executes `GET /wp-json/wc/v3/system_status` to verify credentials, PHP memory limits, and server timezone.

### 2.2 High-Throughput Batch Updates
WooCommerce provides a high-performance batch update endpoint that eliminates individual HTTP calls:
- **Endpoint**: `POST /wp-json/wc/v3/products/batch`
- **Batch Size**: Chunks of up to 100 items per request.
- **Payload Structure**:
```json
{
  "update": [
    {
      "id": 14205,
      "regular_price": "315000",
      "manage_stock": true,
      "stock_quantity": 120,
      "stock_status": "instock"
    },
    {
      "id": 14206,
      "regular_price": "2650000",
      "manage_stock": true,
      "stock_quantity": 25,
      "stock_status": "instock"
    }
  ]
}
```

### 2.3 Rate Limiting & Concurrency Controls
- Unlike cloud platforms, self-hosted WooCommerce instances vary wildly in hardware capability (shared hosting vs dedicated VPS).
- SyncPricer implements a **Dynamic Concurrency Throttle**:
  - Default: 2 concurrent batch requests with 250ms spacing.
  - Automatically backs off to 1 concurrent request if WooCommerce responds with `503 Service Unavailable` or `504 Gateway Timeout`.

---

## 3. Shopify Connector Architecture

Shopify requires modern, API-governed application communication via GraphQL.

### 3.1 App Architecture & OAuth 2.0 Flow
- **Model**: Official Shopify Partner App (Public Listing or Custom App).
- **OAuth 2.0 Authorization**:
  1. Merchant inputs their store handle (`mystore.myshopify.com`).
  2. Redirected to Shopify OAuth consent screen requesting scopes:
     - `read_products`, `write_products`
     - `read_inventory`, `write_inventory`
  3. Shopify returns authorization code to SyncPricer callback (`/v1/auth/shopify/callback`).
  4. SyncPricer exchanges code for a permanent `offline_access_token`.
  5. Access token is encrypted with AES-256-GCM and stored in `stores` table.

### 3.2 Shopify GraphQL Admin API Updates
SyncPricer uses Shopify's modern GraphQL Admin API (2024-10+), which delivers 10x the throughput of legacy REST calls.

#### Product & Price Updates via `productSet`:
```graphql
mutation ProductSet($input: ProductSetInput!) {
  productSet(input: $input) {
    product {
      id
      title
      variants(first: 10) {
        nodes {
          id
          sku
          price
        }
      }
    }
    userErrors {
      field
      message
    }
  }
}
```

#### Bulk Inventory Updates via `inventorySetQuantities`:
```graphql
mutation InventorySet($input: InventorySetQuantitiesInput!) {
  inventorySetQuantities(input: $input) {
    inventoryAdjustmentGroup {
      id
      reason
    }
    userErrors {
      field
      message
    }
  }
}
```

### 3.3 Shopify API Rate Limit Governance
- Shopify enforces a GraphQL cost-based leaky bucket algorithm (typically 1,000 points max, restoring at 50 points/second for standard plans; higher for Shopify Plus).
- SyncPricer inspects the `extensions.cost` response object:
  - `currentlyAvailable`: Monitors remaining points.
  - `restoreRate`: Dynamically paces subsequent mutation dispatches to guarantee zero `429 Too Many Requests` rejections.

---

## 4. Custom Ecommerce Integrations & Webhooks

For merchants operating custom-built stores (Magento, BigCommerce, Laravel, Medusa, custom Next.js storefronts), SyncPricer provides two real-time integration mechanisms:

### 4.1 SyncPricer REST API (Pull Model)
Custom stores can query SyncPricer's `/v1/products`, `/v1/prices/bulk-update`, and `/v1/inventory/bulk-update` endpoints using standard API keys as documented in `SAAS_PUBLIC_API_SPECIFICATION.md`.

### 4.2 Outbound Signed Webhooks (Push Model)
SyncPricer can push real-time events directly to merchant endpoints whenever catalog updates occur:

**Supported Webhook Events**:
- `catalog.import.completed`: Dispatched when an approved import finishes applying.
- `catalog.price.updated`: Dispatched when one or more prices change.
- `catalog.inventory.updated`: Dispatched when stock levels change.
- `catalog.rollback.executed`: Dispatched when an import is reverted.

**HMAC-SHA256 Signature Verification**:
Every webhook request carries a cryptographic signature in the `X-SyncPricer-Signature` header:
```javascript
const crypto = require('crypto');

function verifyWebhook(rawPayload, headerSignature, webhookSecret) {
  const hmac = crypto.createHmac('sha256', webhookSecret);
  const calculatedSignature = 'sha256=' + hmac.update(rawPayload).digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(calculatedSignature),
    Buffer.from(headerSignature)
  );
}
```

---

## 5. Synchronization Strategy, Conflict Resolution & Resilience

### 5.1 Single Source of Truth (SSOT) Model
In multi-channel retail, data divergence creates inventory discrepancies and pricing errors.
- **Rule**: SyncPricer acts as the **authoritative Master Catalog**.
- When an import is approved in SyncPricer, its values overwrite downstream store values.
- If a merchant manually changes a price directly inside Shopify or WooCommerce, SyncPricer detects the discrepancy during periodic catalog reconciliation and flags the drift for review.

### 5.2 Resilient Background Processing Pipeline
Sync operations are completely decoupled from user HTTP requests:

```
[Import Applied] 
      │
      ▼
[BullMQ Sync Queue] (Redis)
      │
      ├── Worker 1: Chunks into 100-item batches
      ├── Worker 2: Dispatches to WooCommerce REST API
      └── Worker 3: Dispatches to Shopify GraphQL API
            │
            ├── On Success: Logs `synced` status in `product_store_mappings`
            └── On Failure: 
                  ├── Retry 1 (after 5s with exponential backoff)
                  ├── Retry 2 (after 25s)
                  ├── Retry 3 (after 120s)
                  └── Fatal: Moves to Dead-Letter Queue (DLQ) & alerts merchant
```

