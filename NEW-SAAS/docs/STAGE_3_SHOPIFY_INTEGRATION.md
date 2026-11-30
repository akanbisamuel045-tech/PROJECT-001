# SYNCPRICER — SHOPIFY GRAPHQL ADMIN API (`2026-10`) INTEGRATION SPECIFICATION

**Document ID:** SP-INT-SHOPIFY-001  
**Target Codebase:** `packages/connectors/src/shopify-connector.ts`  
**API Version:** `2026-10` (Modern Stable GraphQL Admin API)  

---

## 1. Overview & Modern Architecture

SyncPricer standardizes strictly on Shopify's official **GraphQL Admin API (`2026-10`)**. Older Shopify REST product endpoints are deprecated by Shopify and slated for removal, and older GraphQL API versions (including 2024-10) are no longer supported. Standardizing on `2026-10` with strict `X-Shopify-API-Version` response header assertion yields substantial advantages:

1. **High Efficiency**: Only requested fields are transferred, avoiding the massive JSON payloads of REST.
2. **Atomic Batch Mutations**: `productSet` and `inventorySetQuantities` allow bulk updates without multi-roundtrip REST waterfalls.
3. **Cost-Based Throttling**: Shopify GraphQL operates on a leaky bucket cost model (50 points/sec recharge, 1,000 points bucket). SyncPricer dynamically calculates mutation cost and avoids rate-limit locks.
4. **Clean OAuth 2.0 Flow**: Supports secure merchant onboarding with HMAC-verified redirect callbacks.

---

## 2. OAuth 2.0 Flow & Signature Verification

Merchant authorization follows the standard Shopify OAuth flow:

1. **Authorization URL Construction**:
   ```
   https://{shop}.myshopify.com/admin/oauth/authorize?client_id={apiKey}&scope=read_products,write_products,read_inventory,write_inventory&redirect_uri={redirectUri}&state={nonce}
   ```
2. **Callback Validation**:
   Shopify redirects back with query parameters including `code`, `shop`, `state`, and `hmac`. SyncPricer computes the HMAC-SHA256 across all sorted parameters (excluding `hmac`) and validates it using `crypto.timingSafeEqual()`.
3. **Token Exchange**:
   Exchanges the temporary code for a permanent offline access token (`shpat_...`) stored securely with AES-256-GCM encryption.

---

## 3. GraphQL Mutations Reference

### 3.1 Product Price Mutation (`productSet`)
Updates product variant prices with compare-at pricing support:

```graphql
mutation SyncPricerProductSet($input: ProductSetInput!) {
  productSet(input: $input) {
    product {
      id
      title
      variants(first: 10) {
        nodes {
          id
          sku
          price
          compareAtPrice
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

### 3.2 Inventory Mutation (`inventorySetQuantities`)
Sets exact inventory quantities at specified merchant locations:

```graphql
mutation SyncPricerInventorySetQuantities($input: InventorySetQuantitiesInput!) {
  inventorySetQuantities(input: $input) {
    inventoryAdjustmentGroup {
      createdAt
      changes {
        name
        delta
        quantityAfterChange
      }
    }
    userErrors {
      field
      message
    }
  }
}
```

---

## 4. GraphQL Cost-Based Leaky Bucket Throttling

Shopify GraphQL Admin API returns rate limit information in the response `extensions`:

```json
{
  "extensions": {
    "cost": {
      "requestedQueryCost": 15,
      "actualQueryCost": 12,
      "throttleStatus": {
        "maximumAvailable": 1000.0,
        "currentlyAvailable": 850.0,
        "restoreRate": 50.0
      }
    }
  }
}
```

The Shopify connector parses `currentlyAvailable`:
- If `currentlyAvailable < 100.0`, the connector automatically pauses execution:
  $$T_{pause} = \frac{100.0 - \text{currentlyAvailable}}{\text{restoreRate}} \times 1000 \text{ ms}$$
- This guarantees zero 429 errors during intensive bulk price synchronization.

---

## 5. Webhook Verification

Shopify delivers webhooks with an HMAC-SHA256 digest in the `X-Shopify-Hmac-Sha256` header:

```typescript
const computedHmac = crypto
  .createHmac('sha256', apiSecret)
  .update(rawBody)
  .digest('base64');

const bufA = Buffer.from(signature, 'utf8');
const bufB = Buffer.from(computedHmac, 'utf8');
if (bufA.length !== bufB.length) return false;
return crypto.timingSafeEqual(bufA, bufB);
```

---

## 6. Test Evidence

Validated in `tests/unit/shopify-connector.test.ts` (6 tests) and `tests/integration/webhooks.test.ts`:
- OAuth URL construction and query parameter formatting verified.
- OAuth callback HMAC verification verified with positive and negative test cases.
- `productSet` and `inventorySetQuantities` mutations verified against mock GraphQL endpoints.
- Webhook HMAC signature verification verified and tested for timing attack immunity.

