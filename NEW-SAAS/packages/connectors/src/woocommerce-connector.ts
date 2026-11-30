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

export interface WooCommerceCredentials {
  consumerKey: string;
  consumerSecret: string;
  webhookSecret?: string;
  apiVersion?: string; // defaults to 'wc/v3'
}

export class WooCommerceConnector implements IEcommerceConnector {
  public readonly platform = 'woocommerce';
  public readonly storeUrl: string;
  private consumerKey: string;
  private consumerSecret: string;
  private webhookSecret?: string;
  private apiVersion: string;
  private fetchFn: typeof fetch;

  constructor(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    options: { fetchFn?: typeof fetch } = {}
  ) {
    this.storeUrl = storeUrl.replace(/\/+$/, '');
    this.consumerKey = credentials.consumerKey;
    this.consumerSecret = credentials.consumerSecret;
    this.webhookSecret = credentials.webhookSecret;
    this.apiVersion = credentials.apiVersion || 'wc/v3';
    this.fetchFn = options.fetchFn || globalThis.fetch;
  }

  private getAuthHeader(): string {
    const token = Buffer.from(`${this.consumerKey}:${this.consumerSecret}`).toString('base64');
    return `Basic ${token}`;
  }

  private buildApiUrl(endpoint: string, params: Record<string, any> = {}): string {
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const url = new URL(`${this.storeUrl}/wp-json/${this.apiVersion}${cleanEndpoint}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) {
        url.searchParams.set(k, String(v));
      }
    }
    return url.toString();
  }

  private async request(endpoint: string, options: RequestInit = {}, queryParams: Record<string, any> = {}): Promise<any> {
    const url = this.buildApiUrl(endpoint, queryParams);
    const headers = {
      'Authorization': this.getAuthHeader(),
      'Content-Type': 'application/json',
      'User-Agent': 'SyncPricer-Connector/1.0',
      ...(options.headers || {})
    };

    let retries = 2;
    let delayMs = 300;

    while (retries >= 0) {
      const response = await this.fetchFn(url, {
        ...options,
        headers
      });

      // Handle Rate Limiting / Gateway Throttle (429, 503, 504)
      if ((response.status === 429 || response.status === 503 || response.status === 504) && retries > 0) {
        const retryAfterHeader = response.headers.get('retry-after');
        const waitTime = retryAfterHeader ? parseInt(retryAfterHeader, 10) * 1000 : delayMs;
        await new Promise(res => setTimeout(res, waitTime));
        retries--;
        delayMs *= 2;
        continue;
      }

      if (!response.ok) {
        let errorData: any = {};
        try {
          errorData = await response.json();
        } catch {}
        const errorMsg = errorData.message || `WooCommerce API error HTTP ${response.status}: ${response.statusText}`;
        const error = new Error(errorMsg);
        (error as any).status = response.status;
        (error as any).code = errorData.code;
        throw error;
      }

      return response.json();
    }
  }

  /**
   * Tests connection to WooCommerce via /system_status or /products?per_page=1
   */
  async testConnection(): Promise<ConnectionHealth> {
    const start = Date.now();
    try {
      // Query system status
      const data = await this.request('/system_status');
      return {
        connected: true,
        platform: 'woocommerce',
        storeName: data?.environment?.site_title || 'WooCommerce Store',
        storeUrl: this.storeUrl,
        latencyMs: Date.now() - start,
        apiVersion: this.apiVersion,
        message: 'Successfully connected to WooCommerce REST API',
        details: {
          wcVersion: data?.environment?.version,
          wpVersion: data?.environment?.wp_version,
          currency: data?.settings?.currency
        }
      };
    } catch (err: any) {
      // Fallback probe via products query
      try {
        await this.request('/products', {}, { per_page: 1 });
        return {
          connected: true,
          platform: 'woocommerce',
          storeName: 'WooCommerce Store',
          storeUrl: this.storeUrl,
          latencyMs: Date.now() - start,
          apiVersion: this.apiVersion,
          message: 'Connected to WooCommerce products endpoint'
        };
      } catch (fallbackErr: any) {
        return {
          connected: false,
          platform: 'woocommerce',
          storeName: 'WooCommerce Store',
          storeUrl: this.storeUrl,
          latencyMs: Date.now() - start,
          message: fallbackErr.message
        };
      }
    }
  }

  /**
   * Fetches paginated catalog from WooCommerce
   */
  async fetchCatalog(cursor?: string, limit: number = 50): Promise<ExternalCatalogPage> {
    const page = cursor ? parseInt(cursor, 10) : 1;
    const items = await this.request('/products', {}, { page, per_page: limit });

    const products: ExternalProduct[] = (items || []).map((item: any) => {
      const variants = (item.variations && item.variations.length > 0)
        ? item.variations.map((vId: any) => ({
            id: String(vId),
            sku: item.sku || '',
            price: parseFloat(item.price || item.regular_price || '0'),
            stockQuantity: item.stock_quantity || 0
          }))
        : [{
            id: String(item.id),
            sku: item.sku || '',
            price: parseFloat(item.price || item.regular_price || '0'),
            compareAtPrice: item.sale_price ? parseFloat(item.regular_price || '0') : null,
            stockQuantity: item.stock_quantity || 0,
            title: item.name
          }];

      return {
        id: String(item.id),
        title: item.name,
        sku: item.sku || undefined,
        variants,
        status: item.status === 'publish' ? 'active' : 'draft',
        category: item.categories?.[0]?.name,
        updatedAt: item.date_modified
      };
    });

    const hasMore = items.length === limit;
    return {
      products,
      hasMore,
      nextCursor: hasMore ? String(page + 1) : undefined,
      page
    };
  }

  /**
   * Pushes batch price updates using POST /wp-json/wc/v3/products/batch
   */
  async batchPushPrices(updates: PriceUpdateItem[]): Promise<ConnectorSyncResult> {
    const CHUNK_SIZE = 100;
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
      const chunk = updates.slice(i, i + CHUNK_SIZE);
      const batchPayload = {
        update: chunk.map(u => ({
          id: parseInt(u.externalProductId || '0', 10),
          regular_price: String(u.newRetailPrice),
          ...(u.compareAtPrice ? { sale_price: String(u.compareAtPrice) } : {})
        }))
      };

      try {
        const res = await this.request('/products/batch', {
          method: 'POST',
          body: JSON.stringify(batchPayload)
        });

        // Map successful updates
        const updatedItems = res.update || [];
        for (const u of chunk) {
          const match = updatedItems.find((w: any) => String(w.id) === String(u.externalProductId));
          if (match && !match.error) {
            syncedCount++;
            results.push({
              sku: u.sku,
              externalProductId: u.externalProductId,
              success: true,
              action: 'updated'
            });
          } else {
            failedCount++;
            results.push({
              sku: u.sku,
              externalProductId: u.externalProductId,
              success: false,
              action: 'failed',
              error: match?.error?.message || 'Item update rejected by WooCommerce'
            });
          }
        }
      } catch (err: any) {
        failedCount += chunk.length;
        for (const u of chunk) {
          results.push({
            sku: u.sku,
            externalProductId: u.externalProductId,
            success: false,
            action: 'failed',
            error: err.message
          });
        }
      }
    }

    return {
      success: failedCount === 0,
      platform: 'woocommerce',
      totalProcessed: updates.length,
      syncedCount,
      failedCount,
      results
    };
  }

  /**
   * Pushes batch stock updates using POST /wp-json/wc/v3/products/batch
   */
  async batchPushInventory(updates: InventoryUpdateItem[]): Promise<ConnectorSyncResult> {
    const CHUNK_SIZE = 100;
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
      const chunk = updates.slice(i, i + CHUNK_SIZE);
      const batchPayload = {
        update: chunk.map(u => ({
          id: parseInt(u.externalProductId || '0', 10),
          manage_stock: true,
          stock_quantity: u.newStockQuantity,
          stock_status: u.newStockQuantity > 0 ? 'instock' : 'outofstock'
        }))
      };

      try {
        const res = await this.request('/products/batch', {
          method: 'POST',
          body: JSON.stringify(batchPayload)
        });

        const updatedItems = res.update || [];
        for (const u of chunk) {
          const match = updatedItems.find((w: any) => String(w.id) === String(u.externalProductId));
          if (match && !match.error) {
            syncedCount++;
            results.push({
              sku: u.sku,
              externalProductId: u.externalProductId,
              success: true,
              action: 'updated'
            });
          } else {
            failedCount++;
            results.push({
              sku: u.sku,
              externalProductId: u.externalProductId,
              success: false,
              action: 'failed',
              error: match?.error?.message || 'Stock update rejected by WooCommerce'
            });
          }
        }
      } catch (err: any) {
        failedCount += chunk.length;
        for (const u of chunk) {
          results.push({
            sku: u.sku,
            externalProductId: u.externalProductId,
            success: false,
            action: 'failed',
            error: err.message
          });
        }
      }
    }

    return {
      success: failedCount === 0,
      platform: 'woocommerce',
      totalProcessed: updates.length,
      syncedCount,
      failedCount,
      results
    };
  }

  /**
   * Creates or updates full product payloads
   */
  async batchPushProducts(products: ProductPushItem[]): Promise<ConnectorSyncResult> {
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    const toCreate = products.filter(p => !p.externalProductId);
    const toUpdate = products.filter(p => !!p.externalProductId);

    const batchPayload: any = {};
    if (toCreate.length > 0) {
      batchPayload.create = toCreate.map(p => ({
        name: p.name,
        sku: p.sku,
        regular_price: String(p.retailPrice),
        manage_stock: true,
        stock_quantity: p.stockQuantity,
        stock_status: p.stockQuantity > 0 ? 'instock' : 'outofstock',
        short_description: p.shortDescription || '',
        description: p.description || '',
        images: p.imageUrl ? [{ src: p.imageUrl }] : []
      }));
    }

    if (toUpdate.length > 0) {
      batchPayload.update = toUpdate.map(p => ({
        id: parseInt(p.externalProductId!, 10),
        name: p.name,
        sku: p.sku,
        regular_price: String(p.retailPrice),
        manage_stock: true,
        stock_quantity: p.stockQuantity,
        stock_status: p.stockQuantity > 0 ? 'instock' : 'outofstock'
      }));
    }

    try {
      const res = await this.request('/products/batch', {
        method: 'POST',
        body: JSON.stringify(batchPayload)
      });

      for (const item of (res.create || [])) {
        if (!item.error) {
          syncedCount++;
          results.push({
            sku: item.sku,
            externalProductId: String(item.id),
            success: true,
            action: 'created'
          });
        } else {
          failedCount++;
          results.push({
            sku: item.sku,
            success: false,
            action: 'failed',
            error: item.error.message
          });
        }
      }

      for (const item of (res.update || [])) {
        if (!item.error) {
          syncedCount++;
          results.push({
            sku: item.sku,
            externalProductId: String(item.id),
            success: true,
            action: 'updated'
          });
        } else {
          failedCount++;
          results.push({
            sku: item.sku,
            success: false,
            action: 'failed',
            error: item.error.message
          });
        }
      }
    } catch (err: any) {
      failedCount = products.length;
      for (const p of products) {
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
      platform: 'woocommerce',
      totalProcessed: products.length,
      syncedCount,
      failedCount,
      results
    };
  }

  /**
   * Verifies incoming WooCommerce webhook signature (X-WC-Webhook-Signature)
   * Header value: Base64-encoded HMAC-SHA256 hash of the request body
   */
  verifyWebhook(rawBody: string | Buffer, headers: Record<string, string | string[] | undefined>): WebhookVerificationResult {
    if (!this.webhookSecret) {
      return { isValid: false, reason: 'No webhook secret configured on WooCommerce connector' };
    }

    const signature = headers['x-wc-webhook-signature'] || headers['X-WC-Webhook-Signature'];
    if (!signature || typeof signature !== 'string') {
      return { isValid: false, reason: 'Missing X-WC-Webhook-Signature header' };
    }

    const hmac = crypto.createHmac('sha256', this.webhookSecret);
    hmac.update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody);
    const calculatedSignature = hmac.digest('base64');

    const bufA = Buffer.from(signature, 'utf8');
    const bufB = Buffer.from(calculatedSignature, 'utf8');
    if (bufA.length !== bufB.length) {
      return { isValid: false, reason: 'WooCommerce HMAC signature length mismatch' };
    }

    const isValid = crypto.timingSafeEqual(bufA, bufB);

    const event = headers['x-wc-webhook-topic'] as string || headers['X-WC-Webhook-Topic'] as string || 'product.updated';

    return {
      isValid,
      event,
      reason: isValid ? undefined : 'HMAC signature mismatch'
    };
  }
}
