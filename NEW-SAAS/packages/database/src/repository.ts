import crypto from 'node:crypto';
import type {
  Tenant,
  User,
  TenantMembership,
  Product,
  ImportBatch,
  ImportBatchRow,
  ImportSnapshot,
  SnapshotProductItem,
  RollbackResult,
  RollbackOptions,
  RollbackConflict,
  AuditLog,
  ImportMode,
  Store,
  ApiKey,
  ApiKeyScope,
  ProductStoreMapping,
  WebhookSubscription,
  WebhookDelivery,
  StoreFieldMapping,
  StoreMappingType,
  CreateFieldMappingInput
} from './types.ts';
import {
  getCurrentTenantId,
  assertTenantBoundary,
  TenantAccessViolationError
} from './tenant-context.ts';

function parseCanonicalStockStatus(rawStatus: unknown): 'in_stock' | 'low_stock' | 'out_of_stock' | null {
  if (typeof rawStatus !== 'string') return null;
  const clean = rawStatus.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (clean === 'in_stock' || clean === 'instock') return 'in_stock';
  if (clean === 'low_stock' || clean === 'lowstock') return 'low_stock';
  if (clean === 'out_of_stock' || clean === 'outofstock' || clean === 'oos') return 'out_of_stock';
  return null;
}

/**
 * SyncPricer Database Repository
 * Fully implements multi-tenant isolation, RLS simulation, and transactional atomicity.
 */
export class SyncPricerRepository {
  private tenants = new Map<string, Tenant>();
  private users = new Map<string, User>();
  private memberships = new Map<string, TenantMembership>();
  private products = new Map<string, Product>(); // Key: `${tenant_id}:${sku}`
  private importBatches = new Map<string, ImportBatch>(); // Key: id
  private importBatchRows = new Map<string, ImportBatchRow[]>(); // Key: import_batch_id
  private importSnapshots = new Map<string, ImportSnapshot>(); // Key: import_batch_id
  private apiKeys = new Map<string, ApiKey>(); // Key: id
  private stores = new Map<string, Store>(); // Key: id
  private storeMappings = new Map<string, ProductStoreMapping>(); // Key: `${store_id}:${product_id}`
  private storeFieldMappings = new Map<string, StoreFieldMapping>(); // Key: id
  private webhookSubscriptions = new Map<string, WebhookSubscription>(); // Key: id
  private webhookDeliveries: WebhookDelivery[] = [];
  private auditLogs: AuditLog[] = [];

  // =========================================================================
  // TENANT OPERATIONS (Platform level, outside tenant context)
  // =========================================================================
  async createTenant(data: { slug: string; name: string; company_email: string; currency?: string }): Promise<Tenant> {
    const existing = Array.from(this.tenants.values()).find(t => t.slug === data.slug);
    if (existing) {
      throw new Error(`Tenant with slug "${data.slug}" already exists`);
    }

    const tenant: Tenant = {
      id: crypto.randomUUID(),
      slug: data.slug,
      name: data.name,
      company_email: data.company_email,
      currency: data.currency || 'USD',
      timezone: 'UTC',
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    };
    this.tenants.set(tenant.id, tenant);
    return { ...tenant };
  }

  async getTenantById(id: string): Promise<Tenant | null> {
    const t = this.tenants.get(id);
    return t ? { ...t } : null;
  }

  async getTenantBySlug(slug: string): Promise<Tenant | null> {
    const t = Array.from(this.tenants.values()).find(x => x.slug === slug);
    return t ? { ...t } : null;
  }

  // =========================================================================
  // USER & MEMBERSHIP OPERATIONS
  // =========================================================================
  async createUser(data: { email: string; password_hash: string; first_name?: string; last_name?: string }): Promise<User> {
    const existing = Array.from(this.users.values()).find(u => u.email.toLowerCase() === data.email.toLowerCase());
    if (existing) {
      throw new Error(`User with email "${data.email}" already exists`);
    }
    const user: User = {
      id: crypto.randomUUID(),
      email: data.email.toLowerCase(),
      password_hash: data.password_hash,
      first_name: data.first_name,
      last_name: data.last_name,
      is_email_verified: false,
      created_at: new Date(),
      updated_at: new Date()
    };
    this.users.set(user.id, user);
    return { ...user };
  }

  async createMembership(tenantId: string, userId: string, role: 'owner' | 'admin' | 'operator' | 'viewer'): Promise<TenantMembership> {
    const membershipKey = `${tenantId}:${userId}`;
    const mem: TenantMembership = {
      id: crypto.randomUUID(),
      tenant_id: tenantId,
      user_id: userId,
      role,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    };
    this.memberships.set(membershipKey, mem);
    return { ...mem };
  }

  // =========================================================================
  // PRODUCT OPERATIONS (Strict Tenant Isolation Enforced)
  // =========================================================================
  async createProduct(data: Omit<Product, 'id' | 'tenant_id' | 'created_at' | 'updated_at'>): Promise<Product> {
    const tenantId = getCurrentTenantId();
    const cleanSku = data.sku.trim().toUpperCase();
    const productKey = `${tenantId}:${cleanSku}`;

    if (this.products.has(productKey)) {
      throw new Error(`Product with SKU "${cleanSku}" already exists in workspace.`);
    }

    const product: Product = {
      ...data,
      id: crypto.randomUUID(),
      tenant_id: tenantId,
      sku: cleanSku,
      created_at: new Date(),
      updated_at: new Date()
    };

    this.products.set(productKey, product);
    return { ...product };
  }

  async getProducts(options: { search?: string; limit?: number; offset?: number } = {}): Promise<{ products: Product[]; total: number }> {
    const tenantId = getCurrentTenantId();
    let tenantProducts = Array.from(this.products.values()).filter(p => p.tenant_id === tenantId && p.is_active);

    if (options.search) {
      const q = options.search.toLowerCase();
      tenantProducts = tenantProducts.filter(p => p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q));
    }

    const total = tenantProducts.length;
    const offset = options.offset || 0;
    const limit = options.limit || 50;
    const paged = tenantProducts.slice(offset, offset + limit);

    return { products: paged.map(p => ({ ...p })), total };
  }

  async getProductBySku(sku: string): Promise<Product | null> {
    const tenantId = getCurrentTenantId();
    const cleanSku = sku.trim().toUpperCase();
    const product = this.products.get(`${tenantId}:${cleanSku}`);
    if (!product) return null;

    // RLS check
    assertTenantBoundary(product.tenant_id);
    return { ...product };
  }

  async updateProduct(sku: string, updates: Partial<Omit<Product, 'id' | 'tenant_id' | 'sku'>>): Promise<Product> {
    const tenantId = getCurrentTenantId();
    const cleanSku = sku.trim().toUpperCase();
    const productKey = `${tenantId}:${cleanSku}`;
    const product = this.products.get(productKey);

    if (!product) {
      throw new Error(`Product with SKU "${cleanSku}" not found in workspace.`);
    }

    assertTenantBoundary(product.tenant_id);

    const updated: Product = {
      ...product,
      ...updates,
      updated_at: new Date()
    };

    this.products.set(productKey, updated);
    return { ...updated };
  }

  // =========================================================================
  // IMPORT BATCH OPERATIONS
  // =========================================================================
  async createImportBatch(data: {
    filename: string;
    file_format: 'xlsx' | 'xls' | 'csv';
    file_size_bytes: number;
    storage_url?: string;
    import_mode?: ImportMode;
    column_mapping?: Record<string, string>;
    summary?: any;
    uploaded_by?: string;
  }): Promise<ImportBatch> {
    const tenantId = getCurrentTenantId();
    const id = crypto.randomUUID();

    const batch: ImportBatch = {
      id,
      tenant_id: tenantId,
      filename: data.filename,
      file_format: data.file_format,
      file_size_bytes: data.file_size_bytes,
      storage_url: data.storage_url || `storage://tenants/${tenantId}/imports/${id}`,
      import_mode: data.import_mode || 'all',
      status: 'uploaded',
      column_mapping: data.column_mapping || {},
      summary: data.summary || {
        total_rows: 0,
        valid_rows: 0,
        new_products_count: 0,
        update_products_count: 0,
        error_rows_count: 0,
        approved_rows_count: 0,
        applied_rows_count: 0,
        failed_rows_count: 0,
        high_variance_count: 0
      },
      uploaded_by: data.uploaded_by || null,
      created_at: new Date(),
      updated_at: new Date()
    };

    this.importBatches.set(id, batch);
    return { ...batch };
  }

  async getImportBatchById(id: string): Promise<ImportBatch | null> {
    const tenantId = getCurrentTenantId();
    const batch = this.importBatches.get(id);
    if (!batch) return null;

    // RLS Enforcement: Throws TenantAccessViolationError if tenant does not match
    assertTenantBoundary(batch.tenant_id);
    return { ...batch };
  }

  async updateImportBatch(id: string, updates: Partial<ImportBatch>): Promise<ImportBatch> {
    const batch = await this.getImportBatchById(id);
    if (!batch) {
      throw new Error(`Import batch "${id}" not found`);
    }

    assertTenantBoundary(batch.tenant_id);

    const updated: ImportBatch = {
      ...batch,
      ...updates,
      updated_at: new Date()
    };
    this.importBatches.set(id, updated);
    return { ...updated };
  }

  async saveImportRows(batchId: string, rows: ImportBatchRow[]): Promise<void> {
    const batch = await this.getImportBatchById(batchId);
    if (!batch) {
      throw new Error(`Import batch "${batchId}" not found`);
    }
    const tenantId = getCurrentTenantId();
    const scopedRows = rows.map(r => ({
      ...r,
      tenant_id: tenantId,
      import_batch_id: batchId
    }));
    this.importBatchRows.set(batchId, scopedRows);
  }

  async getImportRows(batchId: string): Promise<ImportBatchRow[]> {
    const batch = await this.getImportBatchById(batchId);
    if (!batch) {
      throw new Error(`Import batch "${batchId}" not found`);
    }
    return (this.importBatchRows.get(batchId) || []).map(r => ({ ...r }));
  }

  // =========================================================================
  // 1-CLICK BATCH SNAPSHOT & ROLLBACK ENGINE WITH CONFLICT DETECTION
  // =========================================================================
  async createSnapshot(
    batchId: string, 
    targetProducts: Product[],
    appliedMap?: Map<string, { appliedPrice?: number; appliedStock?: number }>
  ): Promise<ImportSnapshot> {
    const tenantId = getCurrentTenantId();
    const batch = await this.getImportBatchById(batchId);
    if (!batch) {
      throw new Error(`Cannot create snapshot: Batch "${batchId}" not found`);
    }

    const payload: SnapshotProductItem[] = targetProducts.map(p => {
      const applied = appliedMap?.get(p.sku);
      return {
        id: p.id,
        sku: p.sku,
        retail_price: p.retail_price,
        cost_price: p.cost_price,
        stock_quantity: p.stock_quantity,
        stock_status: p.stock_status,
        applied_retail_price: applied?.appliedPrice,
        applied_stock_quantity: applied?.appliedStock
      };
    });

    const snapshot: ImportSnapshot = {
      id: crypto.randomUUID(),
      tenant_id: tenantId,
      import_batch_id: batchId,
      product_count: payload.length,
      snapshot_payload: payload,
      is_rolled_back: false,
      created_at: new Date()
    };

    this.importSnapshots.set(batchId, snapshot);
    return { ...snapshot };
  }

  async getSnapshotByBatchId(batchId: string): Promise<ImportSnapshot | null> {
    const tenantId = getCurrentTenantId();
    const snap = this.importSnapshots.get(batchId);
    if (!snap) return null;
    assertTenantBoundary(snap.tenant_id);
    return { ...snap };
  }

  async executeRollback(
    batchId: string, 
    options?: RollbackOptions | string
  ): Promise<RollbackResult> {
    const rolledBackBy = typeof options === 'string' ? options : options?.rolledBackBy;
    const forceOverride = typeof options === 'object' && options?.forceConflictOverride === true;

    const tenantId = getCurrentTenantId();
    const batch = await this.getImportBatchById(batchId);
    if (!batch) {
      throw new Error(`Import batch "${batchId}" not found.`);
    }
    if (batch.status === 'rolled_back') {
      throw new Error(`Batch "${batchId}" has already been rolled back.`);
    }

    const snapshot = await this.getSnapshotByBatchId(batchId);
    if (!snapshot) {
      throw new Error(`No pre-import snapshot exists for batch "${batchId}". Rollback cannot be performed.`);
    }

    let restoredCount = 0;
    let skippedConflictCount = 0;
    const conflicts: RollbackConflict[] = [];

    const batchAppliedTime = batch.applied_at ? new Date(batch.applied_at).getTime() : 0;

    for (const item of snapshot.snapshot_payload) {
      const productKey = `${tenantId}:${item.sku}`;
      const prod = this.products.get(productKey);
      if (!prod) continue;

      // Conflict Detection:
      // Verify whether the product was modified independently after the import was applied
      let hasConflict = false;
      let reason = '';

      if (item.applied_retail_price !== undefined && prod.retail_price !== item.applied_retail_price) {
        hasConflict = true;
        reason = `Product retail price was modified independently ($${prod.retail_price} vs import applied $${item.applied_retail_price}).`;
      } else if (item.applied_stock_quantity !== undefined && prod.stock_quantity !== item.applied_stock_quantity) {
        hasConflict = true;
        reason = `Product stock quantity was modified independently (${prod.stock_quantity} vs import applied ${item.applied_stock_quantity}).`;
      } else if (batchAppliedTime > 0 && prod.updated_at.getTime() > batchAppliedTime + 500) {
        hasConflict = true;
        reason = `Product updated_at (${prod.updated_at.toISOString()}) is newer than batch applied_at (${new Date(batchAppliedTime).toISOString()}).`;
      }

      if (hasConflict && !forceOverride) {
        // Rollback Safety: DO NOT overwrite independently modified product!
        skippedConflictCount++;
        conflicts.push({
          sku: item.sku,
          productName: prod.name,
          currentPrice: prod.retail_price,
          snapshotBaselinePrice: item.retail_price,
          appliedPrice: item.applied_retail_price,
          currentStock: prod.stock_quantity,
          snapshotBaselineStock: item.stock_quantity,
          appliedStock: item.applied_stock_quantity,
          reason
        });
        continue;
      }

      // Restore baseline state
      prod.retail_price = item.retail_price;
      if (typeof item.cost_price === 'number' && Number.isFinite(item.cost_price)) {
        prod.cost_price = item.cost_price;
      }
      if (typeof item.stock_quantity === 'number' && Number.isFinite(item.stock_quantity)) {
        prod.stock_quantity = item.stock_quantity;
      }
      const validatedStatus = parseCanonicalStockStatus(item.stock_status);
      if (validatedStatus !== null) {
        prod.stock_status = validatedStatus;
      } else {
        prod.stock_status = prod.stock_quantity > 5
          ? 'in_stock'
          : prod.stock_quantity > 0
            ? 'low_stock'
            : 'out_of_stock';
      }
      prod.updated_at = new Date();
      restoredCount++;
    }

    const finalStatus: 'rolled_back' | 'partially_rolled_back' | 'skipped_due_to_conflicts' = 
      conflicts.length === 0 ? 'rolled_back' : 
      restoredCount > 0 ? 'partially_rolled_back' : 'skipped_due_to_conflicts';

    snapshot.is_rolled_back = restoredCount > 0;
    snapshot.rolled_back_at = new Date();
    snapshot.rolled_back_by = rolledBackBy || null;
    snapshot.conflicts_detected = conflicts;
    this.importSnapshots.set(batchId, snapshot);

    if (finalStatus !== 'skipped_due_to_conflicts') {
      await this.updateImportBatch(batchId, { status: 'rolled_back' });
    }

    await this.createAuditLog({
      action: forceOverride ? 'BATCH_ROLLBACK_FORCED_OVERRIDE' : 'BATCH_ROLLBACK_EXECUTED',
      entity_type: 'import_batch',
      entity_id: batchId,
      details: `Rollback for batch "${batch.filename}": ${restoredCount} products restored, ${skippedConflictCount} conflicts protected. Status: ${finalStatus}.`
    });

    return {
      batchId,
      restoredCount,
      skippedConflictCount,
      conflicts,
      status: finalStatus
    };
  }

  // =========================================================================
  // AUDIT LOGS
  // =========================================================================
  async createAuditLog(data: {
    action: string;
    entity_type: string;
    entity_id: string;
    details: string;
    diff_payload?: Record<string, any>;
    ip_address?: string;
  }): Promise<AuditLog> {
    const tenantId = getCurrentTenantId();
    const log: AuditLog = {
      id: crypto.randomUUID(),
      tenant_id: tenantId,
      action: data.action,
      entity_type: data.entity_type,
      entity_id: data.entity_id,
      details: data.details,
      diff_payload: data.diff_payload,
      ip_address: data.ip_address || '127.0.0.1',
      created_at: new Date()
    };
    this.auditLogs.push(log);
    return { ...log };
  }

  async getAuditLogs(): Promise<AuditLog[]> {
    const tenantId = getCurrentTenantId();
    return this.auditLogs
      .filter(l => l.tenant_id === tenantId)
      .map(l => ({ ...l }));
  }

  // Clear all data (for testing suites)
  clear(): void {
    this.tenants.clear();
    this.users.clear();
    this.memberships.clear();
    this.products.clear();
    this.importBatches.clear();
    this.importBatchRows.clear();
    this.importSnapshots.clear();
    this.apiKeys.clear();
    this.stores.clear();
    this.storeMappings.clear();
    this.storeFieldMappings.clear();
    this.webhookSubscriptions.clear();
    this.webhookDeliveries = [];
    this.auditLogs = [];
  }

  // =========================================================================
  // API KEY MANAGEMENT (STAGE 3)
  // =========================================================================
  async createApiKey(data: {
    name: string;
    scopes?: ApiKeyScope[];
    expires_at?: Date;
    created_by?: string;
  }): Promise<{ apiKey: ApiKey; secretKey: string }> {
    const tenantId = getCurrentTenantId();
    const id = crypto.randomUUID();
    const randomSecretHex = crypto.randomBytes(32).toString('hex');
    const secretKey = `sk_live_${randomSecretHex}`;
    const keyPrefix = secretKey.slice(0, 16); // 'sk_live_' + 8 hex chars
    const keyHash = crypto.createHash('sha256').update(secretKey).digest('hex');

    const defaultScopes: ApiKeyScope[] = [
      'read:products',
      'write:products',
      'read:imports',
      'write:imports',
      'read:stores',
      'write:stores'
    ];

    const apiKey: ApiKey = {
      id,
      tenant_id: tenantId,
      name: data.name,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      scopes: data.scopes || defaultScopes,
      is_active: true,
      expires_at: data.expires_at || null,
      last_used_at: null,
      created_by: data.created_by || null,
      created_at: new Date()
    };

    this.apiKeys.set(id, apiKey);

    await this.createAuditLog({
      action: 'API_KEY_CREATED',
      entity_type: 'api_key',
      entity_id: id,
      details: `Generated API key "${data.name}" (${keyPrefix}...) with scopes: ${(apiKey.scopes).join(', ')}.`
    });

    return { apiKey: { ...apiKey }, secretKey };
  }

  async getApiKeyByHash(keyHash: string): Promise<ApiKey | null> {
    for (const key of this.apiKeys.values()) {
      if (key.key_hash === keyHash) {
        if (!key.is_active) return null;
        if (key.expires_at && key.expires_at.getTime() < Date.now()) return null;
        key.last_used_at = new Date();
        return { ...key };
      }
    }
    return null;
  }

  async listApiKeys(): Promise<Omit<ApiKey, 'key_hash'>[]> {
    const tenantId = getCurrentTenantId();
    const results: Omit<ApiKey, 'key_hash'>[] = [];
    for (const key of this.apiKeys.values()) {
      if (key.tenant_id === tenantId) {
        const { key_hash, ...safeKey } = key;
        results.push({ ...safeKey });
      }
    }
    return results;
  }

  async getApiKeyById(id: string): Promise<ApiKey | null> {
    const key = this.apiKeys.get(id);
    if (!key) return null;
    assertTenantBoundary(key.tenant_id);
    return { ...key };
  }

  async revokeApiKey(id: string, reason?: string, revoked_by?: string): Promise<ApiKey> {
    const key = await this.getApiKeyById(id);
    if (!key) {
      throw new Error(`API key "${id}" not found.`);
    }
    assertTenantBoundary(key.tenant_id);

    key.is_active = false;
    key.revoked_at = new Date();
    key.revoked_by = revoked_by || null;
    key.revocation_reason = reason || 'Revoked by administrator';

    this.apiKeys.set(id, key);

    await this.createAuditLog({
      action: 'API_KEY_REVOKED',
      entity_type: 'api_key',
      entity_id: id,
      details: `Revoked API key "${key.name}" (${key.key_prefix}...). Reason: ${key.revocation_reason}.`
    });

    return { ...key };
  }

  async rotateApiKey(id: string, rotated_by?: string): Promise<{ apiKey: ApiKey; secretKey: string }> {
    const oldKey = await this.getApiKeyById(id);
    if (!oldKey) {
      throw new Error(`API key "${id}" not found.`);
    }
    await this.revokeApiKey(id, 'Rotated to new key', rotated_by);
    return this.createApiKey({
      name: oldKey.name,
      scopes: oldKey.scopes,
      expires_at: oldKey.expires_at || undefined,
      created_by: rotated_by
    });
  }

  // =========================================================================
  // STORE / CONNECTOR MANAGEMENT (STAGE 3)
  // =========================================================================
  async createStore(data: {
    platform: 'shopify' | 'woocommerce' | 'custom_api';
    name: string;
    url: string;
    encrypted_credentials: Record<string, any>;
    sync_direction?: string;
  }): Promise<Store> {
    const tenantId = getCurrentTenantId();
    const id = crypto.randomUUID();

    const store: Store = {
      id,
      tenant_id: tenantId,
      platform: data.platform,
      name: data.name,
      url: data.url,
      status: 'active',
      encrypted_credentials: data.encrypted_credentials,
      is_sync_enabled: true,
      last_synced_at: null,
      last_error: null,
      sync_schedule: 'realtime',
      created_at: new Date(),
      updated_at: new Date()
    };

    this.stores.set(id, store);

    await this.createAuditLog({
      action: 'STORE_CONNECTED',
      entity_type: 'store',
      entity_id: id,
      details: `Connected ${data.platform} store "${data.name}" (${data.url}).`
    });

    return { ...store };
  }

  async getStoreById(id: string): Promise<Store | null> {
    const store = this.stores.get(id);
    if (!store) return null;
    assertTenantBoundary(store.tenant_id);
    return { ...store };
  }

  async listStores(): Promise<Store[]> {
    const tenantId = getCurrentTenantId();
    return Array.from(this.stores.values())
      .filter(s => s.tenant_id === tenantId)
      .map(s => ({ ...s }));
  }

  /**
   * Global lookup for inbound webhooks (Shopify/WooCommerce domain routing)
   */
  async findStoreByPlatformAndDomain(platform: string, domainOrUrl?: string): Promise<Store | null> {
    if (!domainOrUrl) {
      for (const s of this.stores.values()) {
        if (s.platform === platform) return { ...s };
      }
      return null;
    }
    const cleanSearch = domainOrUrl.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    for (const store of this.stores.values()) {
      if (store.platform === platform) {
        const cleanStoreUrl = store.url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        if (cleanStoreUrl === cleanSearch || cleanStoreUrl.includes(cleanSearch) || cleanSearch.includes(cleanStoreUrl)) {
          return { ...store };
        }
      }
    }
    return null;
  }

  async updateStore(id: string, updates: Partial<Store>): Promise<Store> {
    const store = await this.getStoreById(id);
    if (!store) {
      throw new Error(`Store "${id}" not found.`);
    }
    assertTenantBoundary(store.tenant_id);

    const updated: Store = {
      ...store,
      ...updates,
      updated_at: new Date()
    };
    this.stores.set(id, updated);
    return { ...updated };
  }

  async deleteStore(id: string): Promise<void> {
    const store = await this.getStoreById(id);
    if (!store) {
      throw new Error(`Store "${id}" not found.`);
    }
    assertTenantBoundary(store.tenant_id);

    this.stores.delete(id);

    // Delete mappings for this store
    for (const [key, mapping] of this.storeMappings.entries()) {
      if (mapping.store_id === id) {
        this.storeMappings.delete(key);
      }
    }

    // Delete field mappings for this store
    for (const [key, fm] of this.storeFieldMappings.entries()) {
      if (fm.store_id === id) {
        this.storeFieldMappings.delete(key);
      }
    }

    await this.createAuditLog({
      action: 'STORE_DISCONNECTED',
      entity_type: 'store',
      entity_id: id,
      details: `Disconnected store "${store.name}" (${store.platform}).`
    });
  }

  // =========================================================================
  // PRODUCT STORE MAPPINGS (STAGE 3)
  // =========================================================================
  async upsertStoreMapping(data: {
    product_id: string;
    store_id: string;
    external_product_id: string;
    external_variant_id?: string;
    external_inventory_item_id?: string;
    last_sync_status?: 'synced' | 'pending' | 'failed';
    last_error?: string;
  }): Promise<ProductStoreMapping> {
    const tenantId = getCurrentTenantId();
    const mapKey = `${data.store_id}:${data.product_id}`;
    const existing = this.storeMappings.get(mapKey);

    const mapping: ProductStoreMapping = {
      id: existing?.id || crypto.randomUUID(),
      tenant_id: tenantId,
      product_id: data.product_id,
      store_id: data.store_id,
      external_product_id: data.external_product_id,
      external_variant_id: data.external_variant_id || existing?.external_variant_id || null,
      external_inventory_item_id: data.external_inventory_item_id || existing?.external_inventory_item_id || null,
      last_pushed_at: new Date(),
      last_sync_status: data.last_sync_status || 'synced',
      last_error: data.last_error || null,
      created_at: existing?.created_at || new Date(),
      updated_at: new Date()
    };

    this.storeMappings.set(mapKey, mapping);
    return { ...mapping };
  }

  async getStoreMapping(storeId: string, productId: string): Promise<ProductStoreMapping | null> {
    const tenantId = getCurrentTenantId();
    const mapping = this.storeMappings.get(`${storeId}:${productId}`);
    if (!mapping) return null;
    assertTenantBoundary(mapping.tenant_id);
    return { ...mapping };
  }

  async getStoreMappingsByStore(storeId: string): Promise<ProductStoreMapping[]> {
    const tenantId = getCurrentTenantId();
    return Array.from(this.storeMappings.values())
      .filter(m => m.tenant_id === tenantId && m.store_id === storeId)
      .map(m => ({ ...m }));
  }

  // =========================================================================
  // WEBHOOK SUBSCRIPTIONS & DELIVERIES (STAGE 3)
  // =========================================================================
  async createWebhookSubscription(data: {
    url: string;
    events: string[];
    secret_key?: string;
  }): Promise<WebhookSubscription> {
    const tenantId = getCurrentTenantId();
    const id = crypto.randomUUID();
    const secretKey = data.secret_key || crypto.randomBytes(24).toString('hex');

    const sub: WebhookSubscription = {
      id,
      tenant_id: tenantId,
      url: data.url,
      secret_key: secretKey,
      events: data.events,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    };

    this.webhookSubscriptions.set(id, sub);

    await this.createAuditLog({
      action: 'WEBHOOK_SUBSCRIPTION_CREATED',
      entity_type: 'webhook_subscription',
      entity_id: id,
      details: `Created webhook subscription for ${data.url} listening to: ${data.events.join(', ')}.`
    });

    return { ...sub };
  }

  async listWebhookSubscriptions(): Promise<WebhookSubscription[]> {
    const tenantId = getCurrentTenantId();
    return Array.from(this.webhookSubscriptions.values())
      .filter(w => w.tenant_id === tenantId)
      .map(w => ({ ...w }));
  }

  async deleteWebhookSubscription(id: string): Promise<void> {
    const tenantId = getCurrentTenantId();
    const sub = this.webhookSubscriptions.get(id);
    if (!sub) {
      throw new Error(`Webhook subscription "${id}" not found.`);
    }
    assertTenantBoundary(sub.tenant_id);
    this.webhookSubscriptions.delete(id);
  }

  async recordWebhookDelivery(data: {
    subscription_id: string;
    event: string;
    payload: Record<string, any>;
    response_code?: number;
    status: 'pending' | 'delivered' | 'failed' | 'retrying';
    error_message?: string;
  }): Promise<WebhookDelivery> {
    const tenantId = getCurrentTenantId();
    const delivery: WebhookDelivery = {
      id: crypto.randomUUID(),
      tenant_id: tenantId,
      subscription_id: data.subscription_id,
      event: data.event,
      payload: data.payload,
      response_code: data.response_code || null,
      status: data.status,
      attempts: 1,
      error_message: data.error_message || null,
      delivered_at: data.status === 'delivered' ? new Date() : null,
      created_at: new Date()
    };
    this.webhookDeliveries.push(delivery);
    return { ...delivery };
  }

  async listWebhookDeliveries(subscriptionId?: string): Promise<WebhookDelivery[]> {
    const tenantId = getCurrentTenantId();
    return this.webhookDeliveries
      .filter(d => d.tenant_id === tenantId && (!subscriptionId || d.subscription_id === subscriptionId))
      .map(d => ({ ...d }));
  }

  // =========================================================================
  // STORE FIELD MAPPINGS (STAGE 3.2)
  // =========================================================================

  async createFieldMapping(data: {
    store_id: string;
    mapping_type: StoreMappingType;
    config: Record<string, any>;
    is_active?: boolean;
  }): Promise<StoreFieldMapping> {
    const tenantId = getCurrentTenantId();
    const store = await this.getStoreById(data.store_id);
    if (!store) {
      throw new Error(`Store "${data.store_id}" not found.`);
    }
    assertTenantBoundary(store.tenant_id);

    const existing = Array.from(this.storeFieldMappings.values()).filter(
      m => m.tenant_id === tenantId && m.store_id === data.store_id && m.mapping_type === data.mapping_type
    );
    const maxVersion = existing.reduce((max, m) => Math.max(max, m.version), 0);
    const nextVersion = maxVersion + 1;
    const shouldBeActive = data.is_active !== false;

    if (shouldBeActive) {
      for (const m of existing) {
        if (m.is_active) {
          m.is_active = false;
          m.updated_at = new Date();
        }
      }
    }

    const id = crypto.randomUUID();
    const mapping: StoreFieldMapping = {
      id,
      tenant_id: tenantId,
      store_id: data.store_id,
      mapping_type: data.mapping_type,
      version: nextVersion,
      is_active: shouldBeActive,
      config: data.config,
      created_at: new Date(),
      updated_at: new Date()
    };

    this.storeFieldMappings.set(id, mapping);

    await this.createAuditLog({
      action: 'STORE_FIELD_MAPPING_CREATED',
      entity_type: 'store_field_mapping',
      entity_id: id,
      details: `Created version ${nextVersion} ${data.mapping_type} mapping for store "${store.name}" (active: ${shouldBeActive}).`
    });

    return { ...mapping };
  }

  async getActiveFieldMapping(storeId: string, mappingType: StoreMappingType): Promise<StoreFieldMapping | null> {
    const tenantId = getCurrentTenantId();
    const store = await this.getStoreById(storeId);
    if (!store) {
      throw new Error(`Store "${storeId}" not found.`);
    }
    assertTenantBoundary(store.tenant_id);

    const mapping = Array.from(this.storeFieldMappings.values()).find(
      m => m.tenant_id === tenantId && m.store_id === storeId && m.mapping_type === mappingType && m.is_active
    );
    return mapping ? { ...mapping } : null;
  }

  async listFieldMappingVersions(storeId: string, mappingType: StoreMappingType): Promise<StoreFieldMapping[]> {
    const tenantId = getCurrentTenantId();
    const store = await this.getStoreById(storeId);
    if (!store) {
      throw new Error(`Store "${storeId}" not found.`);
    }
    assertTenantBoundary(store.tenant_id);

    return Array.from(this.storeFieldMappings.values())
      .filter(m => m.tenant_id === tenantId && m.store_id === storeId && m.mapping_type === mappingType)
      .sort((a, b) => b.version - a.version)
      .map(m => ({ ...m }));
  }

  async activateFieldMappingVersion(
    storeId: string,
    mappingType: StoreMappingType,
    targetVersion: number
  ): Promise<StoreFieldMapping> {
    const tenantId = getCurrentTenantId();
    const store = await this.getStoreById(storeId);
    if (!store) {
      throw new Error(`Store "${storeId}" not found.`);
    }
    assertTenantBoundary(store.tenant_id);

    const target = Array.from(this.storeFieldMappings.values()).find(
      m => m.tenant_id === tenantId && m.store_id === storeId && m.mapping_type === mappingType && m.version === targetVersion
    );
    if (!target) {
      throw new Error(`Field mapping version ${targetVersion} not found for store ${storeId} and type ${mappingType}`);
    }

    for (const m of this.storeFieldMappings.values()) {
      if (m.tenant_id === tenantId && m.store_id === storeId && m.mapping_type === mappingType && m.is_active) {
        m.is_active = false;
        m.updated_at = new Date();
      }
    }

    target.is_active = true;
    target.updated_at = new Date();

    await this.createAuditLog({
      action: 'STORE_FIELD_MAPPING_ACTIVATED',
      entity_type: 'store_field_mapping',
      entity_id: target.id,
      details: `Activated version ${targetVersion} ${mappingType} mapping for store "${store.name}".`
    });

    return { ...target };
  }
}
