/**
 * SyncPricer Multi-Channel Ecommerce Connector Types & Interfaces
 */

export type StorePlatform = 'shopify' | 'woocommerce' | 'custom_api';

export interface ConnectionHealth {
  connected: boolean;
  platform: StorePlatform;
  storeName: string;
  storeUrl: string;
  latencyMs: number;
  message?: string;
  apiVersion?: string;
  details?: Record<string, any>;
}

export interface ExternalVariant {
  id: string;
  sku: string;
  price: number;
  compareAtPrice?: number | null;
  stockQuantity?: number;
  inventoryItemId?: string;
  title?: string;
}

export interface ExternalProduct {
  id: string;
  title: string;
  sku?: string;
  variants: ExternalVariant[];
  status: 'active' | 'draft' | 'archived';
  category?: string;
  brand?: string;
  updatedAt?: string;
}

export interface ExternalCatalogPage {
  products: ExternalProduct[];
  hasMore: boolean;
  nextCursor?: string;
  page?: number;
  total?: number;
}

export interface PriceUpdateItem {
  sku: string;
  externalProductId?: string;
  externalVariantId?: string;
  newRetailPrice: number;
  compareAtPrice?: number | null;
  currency?: string;
}

export interface InventoryUpdateItem {
  sku: string;
  externalProductId?: string;
  externalVariantId?: string;
  externalInventoryItemId?: string;
  newStockQuantity: number;
  stockStatus?: 'in_stock' | 'out_of_stock' | 'on_backorder';
}

export interface ProductPushItem {
  sku: string;
  name: string;
  retailPrice: number;
  costPrice?: number;
  compareAtPrice?: number | null;
  stockQuantity: number;
  stockStatus: string;
  category?: string;
  brand?: string;
  shortDescription?: string;
  description?: string;
  imageUrl?: string;
  externalProductId?: string;
  externalVariantId?: string;
}

export interface ConnectorItemResult {
  sku: string;
  externalProductId?: string;
  externalVariantId?: string;
  success: boolean;
  action: 'updated' | 'created' | 'skipped' | 'failed';
  error?: string;
}

export interface ConnectorSyncResult {
  success: boolean;
  platform: StorePlatform;
  totalProcessed: number;
  syncedCount: number;
  failedCount: number;
  results: ConnectorItemResult[];
  rateLimitInfo?: {
    limit?: number;
    remaining?: number;
    costUsed?: number;
    pointsAvailable?: number;
    resetAt?: string;
  };
}

export interface WebhookVerificationResult {
  isValid: boolean;
  event?: string;
  storeId?: string;
  timestamp?: number;
  reason?: string;
}

/**
 * Universal Interface implemented by all platform connectors
 */
export interface IEcommerceConnector {
  readonly platform: StorePlatform;
  readonly storeUrl: string;

  /**
   * Tests store connectivity and validates credentials
   */
  testConnection(): Promise<ConnectionHealth>;

  /**
   * Retrieves products from the remote store with cursor or page-based pagination
   */
  fetchCatalog(cursor?: string, limit?: number): Promise<ExternalCatalogPage>;

  /**
   * Dispatches high-throughput price updates to the remote store
   */
  batchPushPrices(updates: PriceUpdateItem[]): Promise<ConnectorSyncResult>;

  /**
   * Dispatches inventory/stock updates to the remote store
   */
  batchPushInventory(updates: InventoryUpdateItem[]): Promise<ConnectorSyncResult>;

  /**
   * Dispatches full product updates or creation
   */
  batchPushProducts(products: ProductPushItem[]): Promise<ConnectorSyncResult>;

  /**
   * Verifies the cryptographic HMAC authenticity of an incoming webhook
   */
  verifyWebhook(rawBody: string | Buffer, headers: Record<string, string | string[] | undefined>): WebhookVerificationResult;
}

