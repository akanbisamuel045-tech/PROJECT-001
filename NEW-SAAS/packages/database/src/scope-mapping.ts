import type { ApiKeyScope } from './types.ts';
import { StaSecurityError, type StaScope } from './sta-types.ts';
import { canonicalizeStaScopes } from './sta-token.ts';

export const VALID_API_KEY_SCOPES: readonly ApiKeyScope[] = [
  'read:products',
  'write:products',
  'read:imports',
  'write:imports',
  'read:stores',
  'write:stores',
  'read:webhooks',
  'write:webhooks',
  'read:audit_logs',
  'admin:api_keys'
] as const;

const VALID_API_KEY_SCOPE_SET = new Set<string>(VALID_API_KEY_SCOPES);

export type ApiOperationName =
  | 'products.list'
  | 'products.get'
  | 'products.create'
  | 'products.update'
  | 'products.bulk_update'
  | 'products.delete'
  | 'stores.list'
  | 'stores.get'
  | 'stores.create'
  | 'stores.update'
  | 'stores.delete'
  | 'stores.test'
  | 'stores.sync'
  | 'mappings.get_active'
  | 'mappings.list_versions'
  | 'mappings.create'
  | 'mappings.activate'
  | 'mappings.preview'
  | 'mappings.discover'
  | 'imports.upload'
  | 'imports.get'
  | 'imports.preview'
  | 'imports.approve'
  | 'imports.apply'
  | 'imports.rollback'
  | 'webhooks.list'
  | 'webhooks.create'
  | 'webhooks.delete'
  | 'audit_logs.list'
  | 'api_keys.list'
  | 'api_keys.create'
  | 'api_keys.revoke'
  | 'api_keys.rotate';

export interface ProductCreateMappingContext {
  readonly retail_price?: unknown;
  readonly cost_price?: unknown;
  readonly compare_at_price?: unknown;
  readonly currency?: unknown;
  readonly stock_quantity?: unknown;
  readonly stock_status?: unknown;
}

export type ProductMutationPayloadContext = Record<string, unknown>;

export interface ScopeMappingContext {
  readonly productCreatePayload?: ProductCreateMappingContext;
  readonly productUpdatePayload?: ProductMutationPayloadContext;
  readonly productBulkUpdateItems?: readonly ProductMutationPayloadContext[];
}

export interface ApiOperationScopeRule {
  readonly operation: ApiOperationName;
  readonly routePattern: string;
  readonly requiredApiScopes: readonly ApiKeyScope[];
  readonly staScopes: readonly StaScope[] | 'payload_derived';
  readonly description: string;
}

const IMMUTABLE_PRODUCT_FIELDS = new Set<string>(['id', 'tenant_id', 'sku', 'created_at']);
const PRICE_MUTATION_FIELDS = new Set<string>(['retail_price', 'cost_price', 'compare_at_price', 'currency']);
const STOCK_MUTATION_FIELDS = new Set<string>(['stock_quantity', 'stock_status']);
const METADATA_MUTATION_FIELDS = new Set<string>([
  'name',
  'slug',
  'brand_id',
  'category_id',
  'short_description',
  'description',
  'specifications',
  'image_url',
  'custom_fields',
  'is_active',
  'updated_at'
]);

/**
 * Authoritative Stage 3 REST operation -> STA v2 scope compatibility table.
 * Preserves Stage 3 ApiKeyScope checks at the REST boundary while preventing
 * write:products or administrative operations from silently over-provisioning STA scopes.
 */
export const API_OPERATION_SCOPE_TABLE: Readonly<Record<ApiOperationName, ApiOperationScopeRule>> = {
  'products.list': {
    operation: 'products.list',
    routePattern: 'GET /api/v1/products',
    requiredApiScopes: ['read:products'],
    staScopes: ['product:read'],
    description: 'Read paginated catalog products'
  },
  'products.get': {
    operation: 'products.get',
    routePattern: 'GET /api/v1/products/:sku',
    requiredApiScopes: ['read:products'],
    staScopes: ['product:read'],
    description: 'Read single product by SKU'
  },
  'products.create': {
    operation: 'products.create',
    routePattern: 'POST /api/v1/products',
    requiredApiScopes: ['write:products'],
    staScopes: 'payload_derived',
    description: 'Create product shell (product:create) plus price:write/stock:write only when non-default values are initialized'
  },
  'products.update': {
    operation: 'products.update',
    routePattern: 'PATCH /api/v1/products/:sku',
    requiredApiScopes: ['write:products'],
    staScopes: 'payload_derived',
    description: 'Mutate only explicitly requested price, stock, or metadata column groups'
  },
  'products.bulk_update': {
    operation: 'products.bulk_update',
    routePattern: 'POST /api/v1/products/bulk-update',
    requiredApiScopes: ['write:products'],
    staScopes: 'payload_derived',
    description: 'Bulk mutate only explicitly requested product column groups across items'
  },
  'products.delete': {
    operation: 'products.delete',
    routePattern: 'DELETE /api/v1/products/:sku',
    requiredApiScopes: ['write:products'],
    staScopes: ['product:delete', 'product:read'],
    description: 'Delete product row without granting create, price, stock, or metadata update scopes'
  },
  'stores.list': {
    operation: 'stores.list',
    routePattern: 'GET /api/v1/stores',
    requiredApiScopes: ['read:stores'],
    staScopes: ['store:read'],
    description: 'List connected stores with credentials masked'
  },
  'stores.get': {
    operation: 'stores.get',
    routePattern: 'GET /api/v1/stores/:storeId',
    requiredApiScopes: ['read:stores'],
    staScopes: ['store:read'],
    description: 'Read single connected store'
  },
  'stores.test': {
    operation: 'stores.test',
    routePattern: 'POST /api/v1/stores/:storeId/test',
    requiredApiScopes: ['read:stores'],
    staScopes: ['store:read'],
    description: 'Read store record and execute connector health check'
  },
  'stores.create': {
    operation: 'stores.create',
    routePattern: 'POST /api/v1/stores',
    requiredApiScopes: ['write:stores'],
    staScopes: ['audit:write', 'store:read', 'store:write'],
    description: 'Connect a new store and record store creation audit log'
  },
  'stores.update': {
    operation: 'stores.update',
    routePattern: 'PATCH /api/v1/stores/:storeId',
    requiredApiScopes: ['write:stores'],
    staScopes: ['audit:write', 'store:read', 'store:write'],
    description: 'Update store configuration/credentials and record audit log'
  },
  'stores.delete': {
    operation: 'stores.delete',
    routePattern: 'DELETE /api/v1/stores/:storeId',
    requiredApiScopes: ['write:stores'],
    staScopes: ['audit:write', 'store:read', 'store:write'],
    description: 'Soft-delete store (Decision E.2 deleted_at) and record audit log'
  },
  'stores.sync': {
    operation: 'stores.sync',
    routePattern: 'POST /api/v1/stores/:storeId/sync',
    requiredApiScopes: ['write:stores'],
    staScopes: ['audit:write', 'job:manage', 'mapping:read', 'product:read', 'store:read', 'store:write'],
    description: 'Execute outbound store sync reading catalog/mappings and updating sync state'
  },
  'mappings.get_active': {
    operation: 'mappings.get_active',
    routePattern: 'GET /api/v1/stores/:storeId/mappings/:mappingType',
    requiredApiScopes: ['read:stores'],
    staScopes: ['mapping:read', 'store:read'],
    description: 'Read active declarative field mapping'
  },
  'mappings.list_versions': {
    operation: 'mappings.list_versions',
    routePattern: 'GET /api/v1/stores/:storeId/mappings/:mappingType/versions',
    requiredApiScopes: ['read:stores'],
    staScopes: ['mapping:read', 'store:read'],
    description: 'List historical versions of declarative field mapping'
  },
  'mappings.preview': {
    operation: 'mappings.preview',
    routePattern: 'POST /api/v1/stores/:storeId/mappings/preview',
    requiredApiScopes: ['read:stores'],
    staScopes: ['mapping:read', 'store:read'],
    description: 'Dry-run field mapping preview against store context'
  },
  'mappings.discover': {
    operation: 'mappings.discover',
    routePattern: 'POST /api/v1/stores/:storeId/mappings/discover',
    requiredApiScopes: ['read:stores'],
    staScopes: ['mapping:read', 'store:read'],
    description: 'Discover candidate field mappings for store'
  },
  'mappings.create': {
    operation: 'mappings.create',
    routePattern: 'POST /api/v1/stores/:storeId/mappings',
    requiredApiScopes: ['write:stores'],
    staScopes: ['audit:write', 'mapping:manage', 'mapping:read', 'store:read'],
    description: 'Create new versioned store field mapping'
  },
  'mappings.activate': {
    operation: 'mappings.activate',
    routePattern: 'POST /api/v1/stores/:storeId/mappings/:mappingType/activate',
    requiredApiScopes: ['write:stores'],
    staScopes: ['audit:write', 'mapping:manage', 'mapping:read', 'store:read'],
    description: 'Activate specific historical field mapping version'
  },
  'imports.upload': {
    operation: 'imports.upload',
    routePattern: 'POST /api/v1/imports/upload',
    requiredApiScopes: ['write:imports'],
    staScopes: ['audit:write', 'job:manage'],
    description: 'Create import batch and save parsed rows'
  },
  'imports.get': {
    operation: 'imports.get',
    routePattern: 'GET /api/v1/imports/:batchId',
    requiredApiScopes: ['read:imports'],
    staScopes: ['job:read'],
    description: 'Read import batch metadata'
  },
  'imports.preview': {
    operation: 'imports.preview',
    routePattern: 'GET /api/v1/imports/:batchId/preview',
    requiredApiScopes: ['read:imports'],
    staScopes: ['job:read'],
    description: 'Preview import batch rows'
  },
  'imports.approve': {
    operation: 'imports.approve',
    routePattern: 'POST /api/v1/imports/:batchId/approve',
    requiredApiScopes: ['write:imports'],
    staScopes: ['audit:write', 'job:manage', 'job:read'],
    description: 'Approve import batch rows for application'
  },
  'imports.apply': {
    operation: 'imports.apply',
    routePattern: 'POST /api/v1/imports/:batchId/apply',
    requiredApiScopes: ['write:imports'],
    staScopes: [
      'audit:write',
      'job:manage',
      'job:read',
      'price:write',
      'product:create',
      'product:read',
      'product:update',
      'stock:write'
    ],
    description: 'Apply approved import batch rows to catalog with pre-application snapshot'
  },
  'imports.rollback': {
    operation: 'imports.rollback',
    routePattern: 'POST /api/v1/imports/:batchId/rollback',
    requiredApiScopes: ['write:imports'],
    staScopes: ['audit:write', 'job:manage', 'job:read', 'price:write', 'product:read', 'stock:write'],
    description: 'Roll back applied import batch using saved snapshot'
  },
  'webhooks.list': {
    operation: 'webhooks.list',
    routePattern: 'GET /api/v1/webhooks/subscriptions',
    requiredApiScopes: ['read:webhooks'],
    staScopes: ['store:read'],
    description: 'List outbound webhook subscriptions'
  },
  'webhooks.create': {
    operation: 'webhooks.create',
    routePattern: 'POST /api/v1/webhooks/subscriptions',
    requiredApiScopes: ['write:webhooks'],
    staScopes: ['audit:write', 'store:read', 'store:write'],
    description: 'Register outbound webhook subscription'
  },
  'webhooks.delete': {
    operation: 'webhooks.delete',
    routePattern: 'DELETE /api/v1/webhooks/subscriptions/:id',
    requiredApiScopes: ['write:webhooks'],
    staScopes: ['audit:write', 'store:read', 'store:write'],
    description: 'Delete outbound webhook subscription'
  },
  'audit_logs.list': {
    operation: 'audit_logs.list',
    routePattern: 'GET /api/v1/audit-logs',
    requiredApiScopes: ['read:audit_logs'],
    staScopes: ['audit:read'],
    description: 'Read tenant-scoped audit trail events'
  },
  'api_keys.list': {
    operation: 'api_keys.list',
    routePattern: 'GET /api/v1/auth/api-keys',
    requiredApiScopes: ['admin:api_keys'],
    staScopes: ['user:admin'],
    description: 'List tenant API key metadata (hashes omitted)'
  },
  'api_keys.create': {
    operation: 'api_keys.create',
    routePattern: 'POST /api/v1/auth/api-keys',
    requiredApiScopes: ['admin:api_keys'],
    staScopes: ['audit:write', 'user:admin'],
    description: 'Issue new scoped tenant API key'
  },
  'api_keys.revoke': {
    operation: 'api_keys.revoke',
    routePattern: 'DELETE /api/v1/auth/api-keys/:id',
    requiredApiScopes: ['admin:api_keys'],
    staScopes: ['audit:write', 'user:admin'],
    description: 'Revoke existing tenant API key'
  },
  'api_keys.rotate': {
    operation: 'api_keys.rotate',
    routePattern: 'POST /api/v1/auth/api-keys/:id/rotate',
    requiredApiScopes: ['admin:api_keys'],
    staScopes: ['audit:write', 'user:admin'],
    description: 'Rotate tenant API key and revoke previous secret'
  }
};

function isFiniteNonDefaultNumber(value: unknown, defaultValue: number): boolean {
  if (value === undefined || value === null) return false;
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isNaN(num) || num !== defaultValue;
}

function deriveProductCreateStaScopes(payload: ProductCreateMappingContext | undefined): StaScope[] {
  if (!payload || typeof payload !== 'object') {
    throw new StaSecurityError(
      'MAPPING_CONTEXT_REQUIRED',
      'products.create requires explicit productCreatePayload to determine price/stock initialization scopes',
      { status: 400 }
    );
  }
  const scopes: StaScope[] = ['product:create', 'product:read'];
  const needsPrice =
    isFiniteNonDefaultNumber(payload.retail_price, 0) ||
    isFiniteNonDefaultNumber(payload.cost_price, 0) ||
    (payload.compare_at_price !== undefined && payload.compare_at_price !== null) ||
    (payload.currency !== undefined && payload.currency !== null && payload.currency !== 'USD');
  if (needsPrice) {
    scopes.push('price:write');
  }

  const needsStock =
    isFiniteNonDefaultNumber(payload.stock_quantity, 0) ||
    (payload.stock_status !== undefined && payload.stock_status !== null && payload.stock_status !== 'in_stock');
  if (needsStock) {
    scopes.push('stock:write');
  }

  return scopes;
}

function collectProductMutationStaScopes(
  payload: ProductMutationPayloadContext,
  targetSet: Set<StaScope>
): boolean {
  let mutatedAnyField = false;
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    if (IMMUTABLE_PRODUCT_FIELDS.has(key)) {
      if (key !== 'sku') {
        throw new StaSecurityError(
          'IMMUTABLE_COLUMN_MODIFICATION_PROHIBITED',
          `Product column "${key}" is immutable and cannot be modified`,
          { sqlState: '42501', status: 403 }
        );
      }
      continue;
    }
    if (PRICE_MUTATION_FIELDS.has(key)) {
      targetSet.add('price:write');
      mutatedAnyField = true;
    } else if (STOCK_MUTATION_FIELDS.has(key)) {
      targetSet.add('stock:write');
      mutatedAnyField = true;
    } else if (METADATA_MUTATION_FIELDS.has(key)) {
      targetSet.add('product:update');
      mutatedAnyField = true;
    } else {
      throw new StaSecurityError(
        'UNMAPPED_PRODUCT_FIELD',
        `Unknown or unmapped product mutation field "${key}" rejected fail-closed`,
        { status: 400 }
      );
    }
  }
  return mutatedAnyField;
}

/**
 * Validates that every scope presented by a caller belongs strictly to the approved
 * Stage 3 ApiKeyScope allowlist (rejects 'admin', wildcards, and unknown scopes).
 */
export function assertValidApiKeyScopes(callerScopes: readonly unknown[]): readonly ApiKeyScope[] {
  if (!Array.isArray(callerScopes) || callerScopes.length === 0) {
    throw new StaSecurityError('INVALID_API_SCOPE', 'Caller must hold at least one valid API scope', { status: 403 });
  }
  const validated: ApiKeyScope[] = [];
  for (const raw of callerScopes) {
    if (typeof raw !== 'string' || !VALID_API_KEY_SCOPE_SET.has(raw)) {
      throw new StaSecurityError(
        'INVALID_API_SCOPE',
        `Unsupported or prohibited API scope "${String(raw)}"`,
        { status: 403 }
      );
    }
    validated.push(raw as ApiKeyScope);
  }
  return validated;
}

/**
 * Resolves the canonical STA v2 scopes for an API operation while enforcing both:
 * 1. Explicit Stage 3 ApiKeyScope authorization (no wildcard 'admin' bypass).
 * 2. Fail-closed operation allowlisting and granular operation-specific STA mapping.
 */
export function resolveStaScopesForApiOperation(
  operation: string,
  callerApiScopes: readonly unknown[],
  context: ScopeMappingContext = {}
): readonly StaScope[] {
  if (!Object.prototype.hasOwnProperty.call(API_OPERATION_SCOPE_TABLE, operation)) {
    throw new StaSecurityError(
      'UNMAPPED_API_OPERATION',
      `API operation "${String(operation)}" has no approved STA v2 scope mapping`,
      { status: 403 }
    );
  }

  const rule = API_OPERATION_SCOPE_TABLE[operation as ApiOperationName];
  const validCallerScopes = assertValidApiKeyScopes(callerApiScopes);

  for (const reqScope of rule.requiredApiScopes) {
    if (!validCallerScopes.includes(reqScope)) {
      throw new StaSecurityError(
        'INSUFFICIENT_API_SCOPE',
        `Operation "${rule.operation}" requires Stage 3 API scope "${reqScope}"`,
        { status: 403 }
      );
    }
  }

  let resolved: StaScope[];
  if (rule.staScopes === 'payload_derived') {
    if (rule.operation === 'products.create') {
      resolved = deriveProductCreateStaScopes(context.productCreatePayload);
    } else if (rule.operation === 'products.update') {
      const payload = context.productUpdatePayload;
      if (!payload || typeof payload !== 'object') {
        throw new StaSecurityError(
          'MAPPING_CONTEXT_REQUIRED',
          'products.update requires explicit productUpdatePayload to determine price/stock/metadata STA scopes',
          { status: 400 }
        );
      }
      if ('sku' in payload && payload.sku !== undefined) {
        throw new StaSecurityError(
          'IMMUTABLE_COLUMN_MODIFICATION_PROHIBITED',
          'Product column "sku" is immutable and cannot be modified',
          { sqlState: '42501', status: 403 }
        );
      }
      const scopes = new Set<StaScope>(['product:read']);
      const mutated = collectProductMutationStaScopes(payload, scopes);
      if (!mutated) {
        throw new StaSecurityError('EMPTY_PRODUCT_MUTATION', 'Product update must target at least one mutable column', {
          status: 400
        });
      }
      resolved = Array.from(scopes);
    } else {
      const items = context.productBulkUpdateItems;
      if (!Array.isArray(items) || items.length === 0) {
        throw new StaSecurityError(
          'MAPPING_CONTEXT_REQUIRED',
          'products.bulk_update requires non-empty productBulkUpdateItems',
          { status: 400 }
        );
      }
      const scopes = new Set<StaScope>(['product:read']);
      let mutated = false;
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        if (collectProductMutationStaScopes(item, scopes)) {
          mutated = true;
        }
      }
      if (!mutated) {
        throw new StaSecurityError('EMPTY_PRODUCT_MUTATION', 'Bulk update must target at least one mutable product column', {
          status: 400
        });
      }
      resolved = Array.from(scopes);
    }
  } else {
    resolved = [...rule.staScopes];
  }

  return canonicalizeStaScopes(resolved, 'app_transaction');
}
