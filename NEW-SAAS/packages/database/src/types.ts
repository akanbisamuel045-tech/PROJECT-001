/**
 * SyncPricer Database Domain Types & Entity Interfaces
 */

export type MembershipRole = 'owner' | 'admin' | 'operator' | 'viewer';
export type StorePlatform = 'shopify' | 'woocommerce' | 'custom_api';
export type StoreStatus = 'active' | 'disconnected' | 'error' | 'syncing';
export type ImportStatus =
  | 'uploaded'
  | 'analysed'
  | 'awaiting_approval'
  | 'approved_for_application'
  | 'applying'
  | 'successfully_applied'
  | 'partially_applied'
  | 'failed'
  | 'cancelled'
  | 'rolled_back';

export type ImportMode = 'all' | 'create_only' | 'update_only';
export type RowAction = 'CREATE_NEW' | 'UPDATE_EXISTING' | 'VALIDATION_ERROR' | 'SKIPPED';
export type RowApprovalStatus = 'unapproved' | 'approved' | 'rejected' | 'ineligible';
export type RowApplicationStatus = 'pending' | 'applied' | 'failed' | 'skipped' | 'rolled_back';

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  company_email: string;
  currency: string;
  timezone: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface User {
  id: string;
  email: string;
  password_hash: string;
  first_name?: string;
  last_name?: string;
  is_email_verified: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface TenantMembership {
  id: string;
  tenant_id: string;
  user_id: string;
  role: MembershipRole;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Product {
  id: string;
  tenant_id: string;
  sku: string;
  name: string;
  slug: string;
  brand_id?: string | null;
  brand_name?: string;
  category_id?: string | null;
  category_name?: string;
  retail_price: number;
  cost_price: number;
  compare_at_price?: number | null;
  currency: string;
  stock_quantity: number;
  stock_status: 'in_stock' | 'low_stock' | 'out_of_stock';
  short_description?: string;
  description?: string;
  specifications?: Record<string, any>;
  image_url?: string;
  is_active: boolean;
  custom_fields?: Record<string, any>;
  created_at: Date;
  updated_at: Date;
}

export interface ImportBatchSummary {
  total_rows: number;
  valid_rows: number;
  new_products_count: number;
  update_products_count: number;
  error_rows_count: number;
  approved_rows_count: number;
  applied_rows_count: number;
  failed_rows_count: number;
  high_variance_count: number;
}

export interface ImportBatch {
  id: string;
  tenant_id: string;
  filename: string;
  file_format: 'xlsx' | 'xls' | 'csv';
  file_size_bytes: number;
  storage_url: string;
  import_mode: ImportMode;
  status: ImportStatus;
  column_mapping: Record<string, string>;
  summary: ImportBatchSummary;
  uploaded_by?: string | null;
  approved_by?: string | null;
  approved_at?: Date | null;
  applied_by?: string | null;
  applied_at?: Date | null;
  cancelled_by?: string | null;
  cancelled_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ImportBatchRow {
  id: string;
  tenant_id: string;
  import_batch_id: string;
  row_number: number;
  raw_sku: string;
  normalized_sku: string;
  raw_name: string;
  raw_data: Record<string, any>;
  action: RowAction;
  is_valid: boolean;
  validation_errors: string[];
  warnings: string[];
  matched_product_id?: string | null;
  old_retail_price?: number | null;
  new_retail_price?: number | null;
  price_diff_amount?: number | null;
  price_diff_percent?: number | null;
  old_stock_quantity?: number | null;
  new_stock_quantity?: number | null;
  variance_warning: 'NONE' | 'HIGH' | 'SEVERE';
  approval_status: RowApprovalStatus;
  application_status: RowApplicationStatus;
  applied_at?: Date | null;
  application_error?: string | null;
  created_at: Date;
}

export interface SnapshotProductItem {
  id: string;
  sku: string;
  retail_price: number;
  cost_price?: number;
  stock_quantity?: number;
  stock_status?: string;
  applied_retail_price?: number;
  applied_stock_quantity?: number;
}

export interface RollbackConflict {
  sku: string;
  productName: string;
  currentPrice: number;
  snapshotBaselinePrice: number;
  appliedPrice?: number;
  currentStock: number;
  snapshotBaselineStock?: number;
  appliedStock?: number;
  reason: string;
}

export interface RollbackOptions {
  rolledBackBy?: string;
  forceConflictOverride?: boolean;
}

export interface RollbackResult {
  batchId: string;
  restoredCount: number;
  skippedConflictCount: number;
  conflicts: RollbackConflict[];
  status: 'rolled_back' | 'partially_rolled_back' | 'skipped_due_to_conflicts';
}

export interface ImportSnapshot {
  id: string;
  tenant_id: string;
  import_batch_id: string;
  product_count: number;
  snapshot_payload: SnapshotProductItem[];
  is_rolled_back: boolean;
  rolled_back_at?: Date | null;
  rolled_back_by?: string | null;
  conflicts_detected?: RollbackConflict[];
  created_at: Date;
}

export interface AuditLog {
  id: string;
  tenant_id: string;
  user_id?: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  diff_payload?: Record<string, any>;
  ip_address?: string;
  created_at: Date;
}

// =========================================================================
// STAGE 3: API KEYS, INTEGRATIONS & WEBHOOKS TYPES
// =========================================================================

export type ApiKeyScope = 
  | 'read:products'
  | 'write:products'
  | 'read:imports'
  | 'write:imports'
  | 'read:stores'
  | 'write:stores'
  | 'read:webhooks'
  | 'write:webhooks'
  | 'read:audit_logs'
  | 'admin:api_keys';

export interface ApiKey {
  id: string;
  tenant_id: string;
  name: string;
  key_prefix: string; // e.g. 'sk_live_a1b2'
  key_hash: string;   // SHA-256 hash of the full secret key
  scopes: ApiKeyScope[];
  is_active: boolean;
  expires_at?: Date | null;
  last_used_at?: Date | null;
  created_by?: string | null;
  created_at: Date;
  revoked_at?: Date | null;
  revoked_by?: string | null;
  revocation_reason?: string | null;
}

export interface Store {
  id: string;
  tenant_id: string;
  platform: StorePlatform;
  name: string;
  url: string;
  status: StoreStatus;
  encrypted_credentials: Record<string, any>;
  is_sync_enabled: boolean;
  last_synced_at?: Date | null;
  last_error?: string | null;
  sync_schedule?: string;
  created_at: Date;
  updated_at: Date;
}

export interface ProductStoreMapping {
  id: string;
  tenant_id: string;
  product_id: string;
  store_id: string;
  external_product_id: string;
  external_variant_id?: string | null;
  external_inventory_item_id?: string | null;
  last_pushed_at?: Date | null;
  last_sync_status: 'synced' | 'pending' | 'failed';
  last_error?: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface WebhookSubscription {
  id: string;
  tenant_id: string;
  url: string;
  secret_key: string;
  events: string[];
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface WebhookDelivery {
  id: string;
  tenant_id: string;
  subscription_id: string;
  event: string;
  payload: Record<string, any>;
  response_code?: number | null;
  status: 'pending' | 'delivered' | 'failed' | 'retrying';
  attempts: number;
  error_message?: string | null;
  delivered_at?: Date | null;
  created_at: Date;
}

// =========================================================================
// STAGE 3.2: STORE FIELD MAPPINGS (DECLARATIVE TRANSFORMER ENGINE)
// =========================================================================

export type StoreMappingType = 'inbound_catalog' | 'outbound_price' | 'outbound_inventory';

export interface StoreFieldMapping {
  id: string;
  tenant_id: string;
  store_id: string;
  mapping_type: StoreMappingType;
  version: number;
  is_active: boolean;
  config: Record<string, any>;
  created_at: Date;
  updated_at: Date;
}

export interface CreateFieldMappingInput {
  store_id: string;
  mapping_type: StoreMappingType;
  config: Record<string, any>;
  is_active?: boolean;
}

export interface ActivateFieldMappingInput {
  store_id: string;
  mapping_type: StoreMappingType;
  version: number;
}


