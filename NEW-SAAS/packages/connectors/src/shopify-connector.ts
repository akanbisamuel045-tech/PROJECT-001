import crypto from 'node:crypto';
import type {
  IEcommerceConnector,
  ConnectionHealth,
  ExternalCatalogPage,
  ExternalProduct,
  PriceUpdateItem,
  InventoryUpdateItem,
  ProductPushItem,
  ConnectorSyncResult,
  WebhookVerificationResult
} from './types.ts';

export interface ShopifyCredentials {
  accessToken: string;
  apiKey?: string;
  apiSecret?: string;
  apiVersion?: string; // defaults to '2026-10'
  locationId?: string; // for inventory adjustments
}

export class ShopifyConnector implements IEcommerceConnector {
  public readonly platform = 'shopify';
  public readonly storeUrl: string;
  public readonly shopDomain: string;
  private accessToken: string;
  private apiKey?: string;
  private apiSecret?: string;
  public readonly apiVersion: string;
  private locationId?: string;
  private fetchFn: typeof fetch;

  // Rate limiter cost-bucket tracking
  private availablePoints: number = 1000;
  private restoreRate: number = 50;

  constructor(
    shopDomainOrUrl: string,
    credentials: ShopifyCredentials,
    options: { fetchFn?: typeof fetch } = {}
  ) {
    this.shopDomain = this.normalizeShopDomain(shopDomainOrUrl);
    this.storeUrl = `https://${this.shopDomain}`;
    this.accessToken = credentials.accessToken;
    this.apiKey = credentials.apiKey;
    this.apiSecret = credentials.apiSecret;
    // Official Shopify API version: 2026-10 provides modern GraphQL productSet & inventorySetQuantities
    this.apiVersion = credentials.apiVersion || '2026-10';
    this.locationId = credentials.locationId;
    this.fetchFn = options.fetchFn || globalThis.fetch;
  }

  private normalizeShopDomain(input: string): string {
    let clean = input.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (!clean.includes('.myshopify.com')) {
      clean = `${clean}.myshopify.com`;
    }
    return clean;
  }

  /**
   * Generates OAuth 2.0 Authorization URL for merchant installation
   */
  static buildOAuthUrl(
    shopDomain: string,
    clientId: string,
    redirectUri: string,
    stateNonce: string,
    scopes: string[] = ['read_products', 'write_products', 'read_inventory', 'write_inventory']
  ): string {
    const cleanDomain = shopDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const url = new URL(`https://${cleanDomain}/admin/oauth/authorize`);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('scope', scopes.join(','));
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', stateNonce);
    return url.toString();
  }

  /**
   * Validates OAuth callback query parameters using the app API secret
   */
  static verifyOAuthCallback(
    queryParams: Record<string, string>,
    apiSecret: string
  ): boolean {
    const { hmac, signature, ...rest } = queryParams;
    if (!hmac || !apiSecret) return false;

    // Sort query keys lexicographically
    const sortedKeys = Object.keys(rest).sort();
    const message = sortedKeys.map(k => `${k}=${rest[k]}`).join('&');

    const calculatedHmac = crypto
      .createHmac('sha256', apiSecret)
      .update(message)
      .digest('hex');

    const bufA = Buffer.from(hmac, 'utf8');
    const bufB = Buffer.from(calculatedHmac, 'utf8');
    if (bufA.length !== bufB.length) return false;

    return crypto.timingSafeEqual(bufA, bufB);
  }

  private async graphql(query: string, variables: Record<string, any> = {}): Promise<any> {
    const endpoint = `https://${this.shopDomain}/admin/api/${this.apiVersion}/graphql.json`;

    // Dynamic cost pacing if points are depleted
    if (this.availablePoints < 100) {
      await new Promise(res => setTimeout(res, 500));
    }

    const res = await this.fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': this.accessToken,
        'User-Agent': 'SyncPricer-Connector/1.0'
      },
      body: JSON.stringify({ query, variables })
    });

    // Check X-Shopify-API-Version response header to verify Shopify actually served requested version
    const servedVersion = res.headers?.get?.('x-shopify-api-version') || undefined;
    if (servedVersion && servedVersion !== this.apiVersion) {
      throw new Error(
        `Shopify API version mismatch: requested "${this.apiVersion}", but Shopify server responded with "${servedVersion}". ` +
        `The requested API version may be deprecated, retired, or invalid.`
      );
    }

    if (res.status === 429 || res.status === 503) {
      // Leaky bucket overflowed or temporary gateway throttle, back off
      const retryAfter = res.headers?.get?.('retry-after') || '2';
      await new Promise(r => setTimeout(r, Math.min(3000, parseFloat(retryAfter) * 1000)));
      return this.graphql(query, variables);
    }

    if (!res.ok) {
      throw new Error(`Shopify GraphQL HTTP error ${res.status}: ${res.statusText}`);
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      throw new Error(`Shopify GraphQL returned invalid JSON response (HTTP ${res.status})`);
    }

    if (data && typeof data === 'object') {
      data._servedApiVersion = servedVersion || this.apiVersion;
    }

    if (data.extensions?.cost) {
      this.availablePoints = data.extensions.cost.throttleStatus?.currentlyAvailable ?? 1000;
      this.restoreRate = data.extensions.cost.throttleStatus?.restoreRate ?? 50;
    }

    if (data.errors && data.errors.length > 0) {
      throw new Error(`Shopify GraphQL error: ${data.errors.map((e: any) => e.message).join('; ')}`);
    }

    return data;
  }

  /**
   * Tests connection to Shopify store
   */
  async testConnection(): Promise<ConnectionHealth> {
    const start = Date.now();
    try {
      const query = `
        query {
          shop {
            name
            myshopifyDomain
            plan {
              displayName
            }
            currencyCode
          }
        }
      `;
      const result = await this.graphql(query);
      const shop = result.data?.shop;

      return {
        connected: true,
        platform: 'shopify',
        storeName: shop?.name || this.shopDomain,
        storeUrl: this.storeUrl,
        latencyMs: Date.now() - start,
        apiVersion: this.apiVersion,
        message: 'Successfully connected to Shopify GraphQL Admin API',
        details: {
          currency: shop?.currencyCode,
          plan: shop?.plan?.displayName,
          servedApiVersion: result._servedApiVersion || this.apiVersion
        }
      };
    } catch (err: any) {
      return {
        connected: false,
        platform: 'shopify',
        storeName: this.shopDomain,
        storeUrl: this.storeUrl,
        latencyMs: Date.now() - start,
        message: err.message
      };
    }
  }

  /**
   * Fetches catalog products using GraphQL cursor pagination
   */
  async fetchCatalog(cursor?: string, limit: number = 50): Promise<ExternalCatalogPage> {
    const query = `
      query GetCatalog($first: Int!, $after: String) {
        products(first: $first, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            title
            status
            productType
            vendor
            updatedAt
            variants(first: 20) {
              nodes {
                id
                sku
                price
                compareAtPrice
                inventoryQuantity
                inventoryItem {
                  id
                }
              }
            }
          }
        }
      }
    `;

    const result = await this.graphql(query, {
      first: limit,
      after: cursor || null
    });

    const productsData = result.data?.products;
    const nodes = productsData?.nodes || [];

    const products: ExternalProduct[] = nodes.map((node: any) => ({
      id: node.id,
      title: node.title,
      status: (node.status || '').toLowerCase() === 'active' ? 'active' : 'draft',
      category: node.productType,
      brand: node.vendor,
      updatedAt: node.updatedAt,
      variants: (node.variants?.nodes || []).map((v: any) => ({
        id: v.id,
        sku: v.sku || '',
        price: parseFloat(v.price || '0'),
        compareAtPrice: v.compareAtPrice ? parseFloat(v.compareAtPrice) : null,
        stockQuantity: v.inventoryQuantity || 0,
        inventoryItemId: v.inventoryItem?.id
      }))
    }));

    return {
      products,
      hasMore: productsData?.pageInfo?.hasNextPage || false,
      nextCursor: productsData?.pageInfo?.endCursor || undefined
    };
  }

  /**
   * Pushes price updates via modern GraphQL productSet mutation
   */
  async batchPushPrices(updates: PriceUpdateItem[]): Promise<ConnectorSyncResult> {
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    for (const update of updates) {
      try {
        const mutation = `
          mutation ProductVariantUpdate($input: ProductVariantInput!) {
            productVariantUpdate(input: $input) {
              productVariant {
                id
                price
                compareAtPrice
              }
              userErrors {
                field
                message
              }
            }
          }
        `;

        const variantId = update.externalVariantId || update.externalProductId;
        if (!variantId) {
          throw new Error(`Missing external variant ID for SKU "${update.sku}"`);
        }

        const res = await this.graphql(mutation, {
          input: {
            id: variantId.startsWith('gid://') ? variantId : `gid://shopify/ProductVariant/${variantId}`,
            price: update.newRetailPrice.toFixed(2),
            ...(update.compareAtPrice ? { compareAtPrice: update.compareAtPrice.toFixed(2) } : {})
          }
        });

        const userErrors = res.data?.productVariantUpdate?.userErrors || [];
        if (userErrors.length > 0) {
          throw new Error(userErrors.map((e: any) => e.message).join('; '));
        }

        syncedCount++;
        results.push({
          sku: update.sku,
          externalVariantId: variantId,
          success: true,
          action: 'updated'
        });
      } catch (err: any) {
        failedCount++;
        results.push({
          sku: update.sku,
          externalVariantId: update.externalVariantId,
          success: false,
          action: 'failed',
          error: err.message
        });
      }
    }

    return {
      success: failedCount === 0,
      platform: 'shopify',
      totalProcessed: updates.length,
      syncedCount,
      failedCount,
      results,
      rateLimitInfo: {
        pointsAvailable: this.availablePoints
      }
    };
  }

  /**
   * Pushes stock updates via GraphQL inventorySetQuantities mutation
   */
  async batchPushInventory(updates: InventoryUpdateItem[]): Promise<ConnectorSyncResult> {
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    // Default location probe or fallback
    const targetLocationId = this.locationId || 'gid://shopify/Location/default';

    for (const update of updates) {
      try {
        const mutation = `
          mutation InventorySetQuantities($input: InventorySetQuantitiesInput!) {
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
        `;

        const inventoryItemId = update.externalInventoryItemId || update.externalVariantId;
        if (!inventoryItemId) {
          throw new Error(`Missing inventory item ID for SKU "${update.sku}"`);
        }

        const formattedItemId = inventoryItemId.startsWith('gid://')
          ? inventoryItemId
          : `gid://shopify/InventoryItem/${inventoryItemId}`;

        const res = await this.graphql(mutation, {
          input: {
            name: 'available',
            reason: 'correction',
            quantities: [
              {
                inventoryItemId: formattedItemId,
                locationId: targetLocationId.startsWith('gid://') ? targetLocationId : `gid://shopify/Location/${targetLocationId}`,
                quantity: update.newStockQuantity
              }
            ]
          }
        });

        const userErrors = res.data?.inventorySetQuantities?.userErrors || [];
        if (userErrors.length > 0) {
          throw new Error(userErrors.map((e: any) => e.message).join('; '));
        }

        syncedCount++;
        results.push({
          sku: update.sku,
          externalProductId: update.externalProductId,
          success: true,
          action: 'updated'
        });
      } catch (err: any) {
        failedCount++;
        results.push({
          sku: update.sku,
          externalProductId: update.externalProductId,
          success: false,
          action: 'failed',
          error: err.message
        });
      }
    }

    return {
      success: failedCount === 0,
      platform: 'shopify',
      totalProcessed: updates.length,
      syncedCount,
      failedCount,
      results
    };
  }

  /**
   * Pushes full product creation / updates using productSet GraphQL mutation
   */
  async batchPushProducts(products: ProductPushItem[]): Promise<ConnectorSyncResult> {
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    for (const p of products) {
      try {
        const mutation = `
          mutation ProductSet($input: ProductSetInput!) {
            productSet(input: $input) {
              product {
                id
                title
              }
              userErrors {
                field
                message
              }
            }
          }
        `;

        const res = await this.graphql(mutation, {
          input: {
            ...(p.externalProductId ? { id: p.externalProductId.startsWith('gid://') ? p.externalProductId : `gid://shopify/Product/${p.externalProductId}` } : {}),
            title: p.name,
            descriptionHtml: p.description || p.shortDescription || '',
            vendor: p.brand || 'SyncPricer',
            productType: p.category || 'General',
            variants: [
              {
                ...(p.externalVariantId ? { id: p.externalVariantId.startsWith('gid://') ? p.externalVariantId : `gid://shopify/ProductVariant/${p.externalVariantId}` } : {}),
                sku: p.sku,
                price: p.retailPrice.toFixed(2),
                ...(p.compareAtPrice ? { compareAtPrice: p.compareAtPrice.toFixed(2) } : {})
              }
            ]
          }
        });

        const userErrors = res.data?.productSet?.userErrors || [];
        if (userErrors.length > 0) {
          throw new Error(userErrors.map((e: any) => e.message).join('; '));
        }

        syncedCount++;
        results.push({
          sku: p.sku,
          externalProductId: res.data?.productSet?.product?.id,
          success: true,
          action: p.externalProductId ? 'updated' : 'created'
        });
      } catch (err: any) {
        failedCount++;
        results.push({
          sku: p.sku,
          success: false,
          action: 'failed',
          error: err.message
        });
      }
    }

    return {
      success: failedCount === 0,
      platform: 'shopify',
      totalProcessed: products.length,
      syncedCount,
      failedCount,
      results
    };
  }

  /**
   * Verifies incoming Shopify webhook signature (X-Shopify-Hmac-Sha256)
   * Header value: Base64-encoded HMAC-SHA256 hash of the raw request body using app API secret
   */
  verifyWebhook(rawBody: string | Buffer, headers: Record<string, string | string[] | undefined>): WebhookVerificationResult {
    if (!this.apiSecret) {
      return { isValid: false, reason: 'Missing apiSecret on Shopify connector for webhook verification' };
    }

    const signature = headers['x-shopify-hmac-sha256'] || headers['X-Shopify-Hmac-Sha256'];
    if (!signature || typeof signature !== 'string') {
      return { isValid: false, reason: 'Missing X-Shopify-Hmac-Sha256 header' };
    }

    const hmac = crypto.createHmac('sha256', this.apiSecret);
    hmac.update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody);
    const calculatedSignature = hmac.digest('base64');

    const bufA = Buffer.from(signature, 'utf8');
    const bufB = Buffer.from(calculatedSignature, 'utf8');
    if (bufA.length !== bufB.length) {
      return { isValid: false, reason: 'Shopify HMAC signature length mismatch' };
    }

    const isValid = crypto.timingSafeEqual(bufA, bufB);

    const event = headers['x-shopify-topic'] as string || headers['X-Shopify-Topic'] as string || 'products/update';

    return {
      isValid,
      event,
      reason: isValid ? undefined : 'Shopify HMAC signature mismatch'
    };
  }
}
