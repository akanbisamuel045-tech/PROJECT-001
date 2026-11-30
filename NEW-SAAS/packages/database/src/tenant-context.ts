import { AsyncLocalStorage } from 'node:async_hooks';

export class TenantAccessViolationError extends Error {
  attemptedTenantId?: string;
  currentTenantId?: string;

  constructor(message: string, attemptedTenantId?: string, currentTenantId?: string) {
    super(message);
    this.name = 'TenantAccessViolationError';
    this.attemptedTenantId = attemptedTenantId;
    this.currentTenantId = currentTenantId;
  }
}

interface TenantContextStore {
  tenantId: string;
  userId?: string;
  role?: string;
}

const asyncLocalStorage = new AsyncLocalStorage<TenantContextStore>();

/**
 * Executes a callback within a strictly scoped tenant context
 */
export function runWithTenant<T>(store: TenantContextStore, fn: () => T | Promise<T>): T | Promise<T> {
  if (!store.tenantId || typeof store.tenantId !== 'string') {
    throw new TenantAccessViolationError('Cannot enter tenant context: Invalid or missing tenantId');
  }
  return asyncLocalStorage.run(store, fn);
}

/**
 * Retrieves the current active tenant ID from context
 * Throws TenantAccessViolationError if context is uninitialized
 */
export function getCurrentTenantId(): string {
  const store = asyncLocalStorage.getStore();
  if (!store || !store.tenantId) {
    throw new TenantAccessViolationError('Tenant context is missing: Database operation rejected. Multi-tenant boundaries require an active tenant context.');
  }
  return store.tenantId;
}

/**
 * Validates that an incoming entity's tenant_id matches the active context
 */
export function assertTenantBoundary(entityTenantId: string): void {
  const currentTenantId = getCurrentTenantId();
  if (entityTenantId !== currentTenantId) {
    throw new TenantAccessViolationError(
      `Cross-tenant access violation: Attempted to access resource owned by tenant "${entityTenantId}" from context of tenant "${currentTenantId}". Access Denied.`,
      entityTenantId,
      currentTenantId
    );
  }
}

/**
 * Retrieves full tenant store context
 */
export function getTenantStore(): TenantContextStore | undefined {
  return asyncLocalStorage.getStore();
}
