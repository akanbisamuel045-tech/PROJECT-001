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
import {
  SecureHttpClient,
  DnsValidator,
  type TimeoutBudgetConfig,
  validateAndSanitizeHeaders
} from './security/index.ts';
import { StorefrontDtoBuilder } from './mapping/storefront-dto-builder.ts';
import { FieldMapper } from './mapping/field-mapper.ts';
import type { StoreMappingConfiguration } from './mapping/types.ts';

export interface CustomApiCredentials {
  authType: 'bearer' | 'api_key_header' | 'basic';
  token?: string;
  apiKeyHeaderName?: string;
  apiKeyValue?: string;
  username?: string;
  password?: string;
  webhookSecret?: string;
  endpoints?: {
    health?: string;
    catalog?: string;
    priceUpdate?: string;
    inventoryUpdate?: string;
    products?: string;
  };
  customHeaders?: Record<string, string>;
  allowInsecureHttp?: boolean;
  timeoutBudget?: TimeoutBudgetConfig;
}

export interface CustomApiConnectorOptions {
  fetchFn?: typeof fetch;
  dnsValidator?: DnsValidator;
  mappingConfig?: StoreMappingConfiguration;
}

export class CustomApiConnector implements IEcommerceConnector {
  public readonly platform = 'custom_api';
  public readonly storeUrl: string;
  private credentials: CustomApiCredentials;
  private fetchFn: typeof fetch;
  private secureClient: SecureHttpClient;
  private mappingConfig?: StoreMappingConfiguration;

  constructor(
    storeUrl: string,
    credentials: CustomApiCredentials,
    options: CustomApiConnectorOptions = {}
  ) {
    this.storeUrl = storeUrl.replace(/\/+$/, '');
    this.credentials = credentials;
    this.mappingConfig = options.mappingConfig;
    this.fetchFn = options.fetchFn || globalThis.fetch;
    this.secureClient = new SecureHttpClient({
      allowInsecureHttp: credentials.allowInsecureHttp === true,
      timeoutBudget: credentials.timeoutBudget,
      customHeaders: credentials.customHeaders,
      dnsValidator: options.dnsValidator,
      mockFetch: options.fetchFn
    });
  }

  public setMappingConfig(config?: StoreMappingConfiguration): void {
    this.mappingConfig = config;
  }

  public getMappingConfig(): StoreMappingConfiguration | undefined {
    return this.mappingConfig;
  }

  private getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'SyncPricer-CustomConnector/1.0'
    };

    // Merge static custom request headers
    if (this.credentials.customHeaders && typeof this.credentials.customHeaders === 'object') {
      const sanitized = validateAndSanitizeHeaders(this.credentials.customHeaders);
      if (sanitized.isValid && sanitized.sanitizedHeaders) {
        Object.assign(headers, sanitized.sanitizedHeaders);
      }
    }

    if (this.credentials.authType === 'bearer' && this.credentials.token) {
      headers['Authorization'] = `Bearer ${this.credentials.token}`;
    } else if (this.credentials.authType === 'api_key_header' && this.credentials.apiKeyHeaderName && this.credentials.apiKeyValue) {
      headers[this.credentials.apiKeyHeaderName] = this.credentials.apiKeyValue;
    } else if (this.credentials.authType === 'basic' && this.credentials.username && this.credentials.password) {
      const b64 = Buffer.from(`${this.credentials.username}:${this.credentials.password}`).toString('base64');
      headers['Authorization'] = `Basic ${b64}`;
    }

    return headers;
  }

  private async request(endpoint: string, options: RequestInit = {}): Promise<any> {
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const url = `${this.storeUrl}${cleanEndpoint}`;
    const headers = {
      ...this.getAuthHeaders(),
      ...(options.headers || {})
    };

    let retries = 2;
    let delay = 250;

    while (retries >= 0) {
      try {
        const res = await this.secureClient.request(url, { ...options, headers });
        if ((res.status === 429 || res.status >= 500) && retries > 0) {
          await new Promise(r => setTimeout(r, delay));
          retries--;
          delay *= 2;
          continue;
        }

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Custom API HTTP ${res.status}: ${errText || res.statusText}`);
        }

        return res.json();
      } catch (err: any) {
        if (retries === 0) throw err;
        await new Promise(r => setTimeout(r, delay));
        retries--;
        delay *= 2;
      }
    }
  }

  /**
   * Tests connection to custom API
   */
  async testConnection(): Promise<ConnectionHealth> {
    const start = Date.now();
    const healthEndpoint = this.credentials.endpoints?.health || '/health';

    try {
      const data = await this.request(healthEndpoint);
      return {
        connected: true,
        platform: 'custom_api',
        storeName: data?.name || 'Custom Ecommerce System',
        storeUrl: this.storeUrl,
        latencyMs: Date.now() - start,
        message: 'Custom API connection verified successfully'
      };
    } catch (err: any) {
      return {
        connected: false,
        platform: 'custom_api',
        storeName: 'Custom Ecommerce System',
        storeUrl: this.storeUrl,
        latencyMs: Date.now() - start,
        message: `Connection check failed: ${err.message}`
      };
    }
  }

  /**
   * Retrieves products from custom API
   */
  async fetchCatalog(cursor?: string, limit: number = 50): Promise<ExternalCatalogPage> {
    const catalogEndpoint = this.credentials.endpoints?.catalog || '/api/products';
    const query = new URLSearchParams({
      limit: String(limit),
      ...(cursor ? { cursor } : {})
    });

    const res = await this.request(`${catalogEndpoint}?${query.toString()}`);

    // Phase 3.2: If active declarative mapping configuration is present, use FieldMapper
    if (this.mappingConfig?.inbound?.catalog) {
      const mappingResult = FieldMapper.mapInboundCatalog(res, this.mappingConfig);
      return {
        products: mappingResult.products as ExternalProduct[],
        hasMore: !!res.nextCursor || mappingResult.products.length === limit,
        nextCursor: res.nextCursor || undefined
      };
    }

    // Default fallback parsing when no active mapping is configured
    const items = Array.isArray(res) ? res : (res.data || res.products || []);

    const products: ExternalProduct[] = items.map((item: any) => ({
      id: String(item.id || item.productId || item.sku),
      title: item.title || item.name,
      sku: item.sku,
      status: item.isActive === false ? 'draft' : 'active',
      category: item.category,
      brand: item.brand,
      variants: [
        {
          id: String(item.variantId || item.id),
          sku: item.sku || '',
          price: parseFloat(item.price || item.retailPrice || '0'),
          compareAtPrice: item.compareAtPrice ? parseFloat(item.compareAtPrice) : null,
          stockQuantity: item.stockQuantity || item.quantity || 0
        }
      ]
    }));

    return {
      products,
      hasMore: !!res.nextCursor || products.length === limit,
      nextCursor: res.nextCursor || undefined
    };
  }

  /**
   * Pushes price updates to custom API
   */
  async batchPushPrices(updates: PriceUpdateItem[]): Promise<ConnectorSyncResult> {
    const endpoint = this.credentials.endpoints?.priceUpdate || '/api/prices/bulk-update';
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    try {
      const payload = {
        updates: updates.map(u => ({
          sku: u.sku,
          externalProductId: u.externalProductId,
          externalVariantId: u.externalVariantId,
          price: u.newRetailPrice,
          compareAtPrice: u.compareAtPrice
        }))
      };

      const res = await this.request(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      for (const u of updates) {
        syncedCount++;
        results.push({
          sku: u.sku,
          externalProductId: u.externalProductId,
          success: true,
          action: 'updated'
        });
      }
    } catch (err: any) {
      failedCount = updates.length;
      for (const u of updates) {
        results.push({
          sku: u.sku,
          externalProductId: u.externalProductId,
          success: false,
          action: 'failed',
          error: err.message
        });
      }
    }

    return {
      success: failedCount === 0,
      platform: 'custom_api',
      totalProcessed: updates.length,
      syncedCount,
      failedCount,
      results
    };
  }

  /**
   * Pushes stock updates to custom API
   */
  async batchPushInventory(updates: InventoryUpdateItem[]): Promise<ConnectorSyncResult> {
    const endpoint = this.credentials.endpoints?.inventoryUpdate || '/api/inventory/bulk-update';
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    try {
      const payload = {
        updates: updates.map(u => ({
          sku: u.sku,
          externalProductId: u.externalProductId,
          stockQuantity: u.newStockQuantity,
          stockStatus: u.stockStatus || (u.newStockQuantity > 0 ? 'in_stock' : 'out_of_stock')
        }))
      };

      await this.request(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      for (const u of updates) {
        syncedCount++;
        results.push({
          sku: u.sku,
          externalProductId: u.externalProductId,
          success: true,
          action: 'updated'
        });
      }
    } catch (err: any) {
      failedCount = updates.length;
      for (const u of updates) {
        results.push({
          sku: u.sku,
          externalProductId: u.externalProductId,
          success: false,
          action: 'failed',
          error: err.message
        });
      }
    }

    return {
      success: failedCount === 0,
      platform: 'custom_api',
      totalProcessed: updates.length,
      syncedCount,
      failedCount,
      results
    };
  }

  /**
   * Pushes full product updates to custom API
   */
  async batchPushProducts(products: ProductPushItem[]): Promise<ConnectorSyncResult> {
    const endpoint = this.credentials.endpoints?.products || '/api/products/batch';
    const results: any[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    try {
      // Phase 3.2: Immediate costPrice stripping via StorefrontDtoBuilder before outbound dispatch
      const sanitizedProducts = products.map(p => {
        const dto = StorefrontDtoBuilder.buildStorefrontProductDto(p as any);
        return {
          ...dto,
          externalProductId: p.externalProductId,
          externalVariantId: p.externalVariantId
        };
      });

      await this.request(endpoint, {
        method: 'POST',
        body: JSON.stringify({ products: sanitizedProducts })
      });

      for (const p of products) {
        syncedCount++;
        results.push({
          sku: p.sku,
          success: true,
          action: p.externalProductId ? 'updated' : 'created'
        });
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
      platform: 'custom_api',
      totalProcessed: products.length,
      syncedCount,
      failedCount,
      results
    };
  }

  /**
   * Dispatches signed outbound webhook with HMAC-SHA256 and timestamp replay protection
   */
  static signWebhookPayload(payload: any, secretKey: string, timestamp: number = Date.now()): { signature: string; timestamp: number } {
    const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const signaturePayload = `${timestamp}.${rawBody}`;
    const signature = crypto.createHmac('sha256', secretKey).update(signaturePayload).digest('hex');
    return { signature, timestamp };
  }

  /**
   * Verifies incoming webhook authenticity with replay attack prevention (5-minute tolerance window)
   */
  verifyWebhook(rawBody: string | Buffer, headers: Record<string, string | string[] | undefined>): WebhookVerificationResult {
    if (!this.credentials.webhookSecret) {
      return { isValid: false, reason: 'No webhook secret configured on custom connector' };
    }

    const signature = headers['x-syncpricer-signature'] || headers['X-SyncPricer-Signature'];
    const timestampStr = headers['x-syncpricer-timestamp'] || headers['X-SyncPricer-Timestamp'];

    if (!signature || typeof signature !== 'string') {
      return { isValid: false, reason: 'Missing X-SyncPricer-Signature header' };
    }

    // Replay attack prevention
    if (timestampStr && typeof timestampStr === 'string') {
      const rawTs = parseInt(timestampStr, 10);
      const tsMs = rawTs < 1e11 ? rawTs * 1000 : rawTs;
      const MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes
      if (Math.abs(Date.now() - tsMs) > MAX_AGE_MS) {
        return { isValid: false, reason: 'Webhook timestamp expired (replay protection rejection)' };
      }

      const bodyStr = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
      const expectedSig = crypto
        .createHmac('sha256', this.credentials.webhookSecret)
        .update(`${rawTs}.${bodyStr}`)
        .digest('hex');

      let cleanSig = signature.trim();
      if (cleanSig.includes('v1=')) {
        const match = cleanSig.match(/v1=([a-f0-9]+)/i);
        if (match) cleanSig = match[1];
      }

      const bufA = Buffer.from(cleanSig, 'utf8');
      const bufB = Buffer.from(expectedSig, 'utf8');
      if (bufA.length !== bufB.length) {
        return { isValid: false, reason: 'Signature length mismatch' };
      }

      const isValid = crypto.timingSafeEqual(bufA, bufB);

      return { isValid, timestamp: rawTs, reason: isValid ? undefined : 'Signature mismatch' };
    }

    // Direct HMAC check without timestamp
    const bodyBuf = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
    const directExpected = crypto
      .createHmac('sha256', this.credentials.webhookSecret)
      .update(bodyBuf)
      .digest('hex');

    const bufA = Buffer.from(signature, 'utf8');
    const bufB = Buffer.from(directExpected, 'utf8');
    if (bufA.length !== bufB.length) {
      return { isValid: false, reason: 'Signature length mismatch' };
    }

    const isValid = crypto.timingSafeEqual(bufA, bufB);

    return { isValid, reason: isValid ? undefined : 'Signature mismatch' };
  }
}
