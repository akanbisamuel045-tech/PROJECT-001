/**
 * SyncPricer Phase 3.3 — STA v2 & PostgreSQL Security Kernel Type Contracts
 *
 * Derived directly from packages/database/src/migrations/004_phase_3_3_security_and_endpoints.sql.
 * Uses erasable TypeScript syntax compatible with Node.js native TypeScript execution.
 */

export const STA_ALLOWED_SCOPES = [
  'tenant:read',
  'user:read',
  'user:admin',
  'product:read',
  'product:create',
  'price:write',
  'stock:write',
  'product:update',
  'product:delete',
  'store:read',
  'store:write',
  'mapping:read',
  'mapping:manage',
  'competitor:read',
  'competitor:write',
  'job:read',
  'job:manage',
  'audit:read',
  'audit:write',
  'retention:read',
  'retention:admin',
  'retention:purge'
] as const;

export type StaScope = (typeof STA_ALLOWED_SCOPES)[number];

export const STA_OPERATION_CLASSES = [
  'app_transaction',
  'background_job',
  'retention_purge'
] as const;

export type StaOperationClass = (typeof STA_OPERATION_CLASSES)[number];

export type StaRuntimeRole =
  | 'syncpricer_auth_service'
  | 'syncpricer_app_user'
  | 'syncpricer_retention_worker';

export type StaSigningKeyStatus = 'active' | 'retiring' | 'retired';

export interface StaSigningKeyConfig {
  readonly keyId: string;
  /** 32+ byte raw secret or 64-hex-character secret; redacted in inspect/JSON */
  readonly keySecret: Buffer | string;
  readonly cluster: string;
  readonly database: string;
  readonly defaultTtlSeconds?: number;
}

export interface StaIssueParams {
  readonly tenantId: string;
  readonly subject: string;
  readonly operationClass: StaOperationClass;
  readonly scopes: readonly string[];
  readonly issuedAtUnix?: number;
  readonly expiresAtUnix?: number;
  readonly ttlSeconds?: number;
  readonly nonce?: string;
}

export interface ParsedStaToken {
  readonly version: 'v2';
  readonly keyId: string;
  readonly tenantId: string;
  readonly subject: string;
  readonly cluster: string;
  readonly database: string;
  readonly operationClass: StaOperationClass;
  readonly scopes: readonly StaScope[];
  readonly scopeCsv: string;
  readonly issuedAtUnix: number;
  readonly expiresAtUnix: number;
  readonly nonce: string;
}

export interface ConsumedStaClaim {
  readonly claimId: string;
  readonly tenantId: string;
  readonly scopes: readonly StaScope[];
  readonly scopeCsv: string;
  readonly authorizationSecret: Buffer;
  readonly expiresAt: Date;
}

export interface AuthLookupMembership {
  readonly tenant_id: string;
  readonly role: 'owner' | 'admin' | 'operator' | 'viewer';
}

export interface AuthenticatedUserRecord {
  readonly userId: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly isEmailVerified: boolean;
  readonly memberships: readonly AuthLookupMembership[];
}

export interface SafeAuthenticatedUser {
  readonly userId: string;
  readonly email: string;
  readonly isEmailVerified: boolean;
  readonly memberships: readonly AuthLookupMembership[];
}

export interface RetentionPurgeResult {
  readonly purgedTenantId: string;
  readonly deletedHistory: number;
  readonly deletedScrapeJobs: number;
  readonly deletedSyncJobs: number;
}

export interface StoreEndpointConfigurationEntity {
  readonly id: string;
  readonly tenant_id: string;
  readonly store_id: string;
  readonly operation_type:
    | 'catalog_fetch'
    | 'price_push'
    | 'inventory_push'
    | 'product_push'
    | 'health_check';
  readonly http_method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  readonly url_template: string;
  readonly payload_template: Record<string, unknown> | null;
  readonly pagination_config: Record<string, unknown>;
  readonly version: number;
  readonly is_active: boolean;
  readonly deleted_at: Date | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

export interface CreateStoreEndpointConfigurationInput {
  readonly storeId: string;
  readonly operationType:
    | 'catalog_fetch'
    | 'price_push'
    | 'inventory_push'
    | 'product_push'
    | 'health_check';
  readonly httpMethod: 'GET' | 'POST' | 'PUT' | 'PATCH';
  readonly urlTemplate: string;
  readonly payloadTemplate?: Record<string, unknown> | null;
  readonly paginationConfig?: Record<string, unknown>;
  readonly isActive?: boolean;
}

const SENSITIVE_PATTERNS: readonly RegExp[] = [
  /STA\|v2\|[^\s"']+/gi,
  /\bsk_(?:live|test)_[a-zA-Z0-9_-]{8,}\b/g,
  /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{20,}/g,
  /(postgres(?:ql)?:\/\/[^:\s/@]+:)([^@\s]+)(@)/gi,
  /(password|secret|authorization_secret|token_hash|key_secret)\s*[:=]\s*(['"]?)[^\s"',}]+(\2)/gi,
  /\b[0-9a-f]{64}\b/gi
];

/**
 * Scrubs STA tokens, API secrets, bcrypt password hashes, DB credentials,
 * and 256-bit hex secrets from error messages and log strings.
 */
export function redactSensitiveText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  let out = input;
  out = out.replace(SENSITIVE_PATTERNS[0], 'STA|v2|[REDACTED]');
  out = out.replace(SENSITIVE_PATTERNS[1], 'sk_[REDACTED]');
  out = out.replace(SENSITIVE_PATTERNS[2], '[REDACTED_PASSWORD_HASH]');
  out = out.replace(SENSITIVE_PATTERNS[3], '$1[REDACTED]$3');
  out = out.replace(SENSITIVE_PATTERNS[4], '$1=[REDACTED]');
  out = out.replace(SENSITIVE_PATTERNS[5], '[REDACTED_HEX64]');
  return out;
}

export type WorkerJobType = 'scrape' | 'sync' | 'import';

export type WorkerJobStatus = 'PENDING' | 'CLAIMED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'DEAD_LETTER';

export interface WorkerJobRecord {
  readonly id: string;
  readonly jobType: WorkerJobType;
  readonly tenantId: string;
  readonly storeId?: string | null;
  readonly status: WorkerJobStatus;
  readonly leaseOwner: string | null;
  readonly leaseToken: string | null;
  readonly leaseClaimedAt: Date | null;
  readonly heartbeatAt: Date | null;
  readonly leaseExpiresAt: Date | null;
  readonly attemptCount: number;
  readonly maxAttempts: number;
  readonly idempotencyKey: string | null;
  readonly lastError: string | null;
  readonly createdAt: Date;
}

export interface ClaimedJobLease {
  readonly jobId: string;
  readonly jobType: WorkerJobType;
  readonly tenantId: string;
  readonly storeId: string | null;
  readonly leaseToken: string;
  readonly attemptCount: number;
  readonly maxAttempts: number;
  readonly leaseExpiresAt: Date;
  readonly idempotencyKey: string | null;
}

export interface HeartbeatLeaseResult {
  readonly renewed: boolean;
  readonly leaseExpiresAt: Date | null;
}

export interface FailJobOutcome {
  readonly outcome: 'REQUEUED' | 'FAILED' | 'DEAD_LETTER' | 'STALE_LEASE';
  readonly attemptCount: number;
  readonly maxAttempts: number;
}

export interface ReapedLeaseSummary {
  readonly jobType: WorkerJobType;
  readonly jobId: string;
  readonly tenantId: string;
  readonly outcome: 'REAPED' | 'DEAD_LETTERED';
  readonly attemptCount: number;
}

export interface SyncChunkCheckpoint {
  readonly chunkIndex: number;
  readonly idempotencyKey: string;
  readonly syncedCount: number;
  readonly failedCount: number;
}

export class StaSecurityError extends Error {
  readonly code: string;
  readonly sqlState?: string;
  readonly status: number;
  readonly retryable: boolean;
  readonly isConnectionError: boolean;

  constructor(
    code: string,
    message: string,
    options: { sqlState?: string; status?: number; retryable?: boolean; isConnectionError?: boolean } = {}
  ) {
    super(redactSensitiveText(message));
    this.name = 'StaSecurityError';
    this.code = code;
    this.sqlState = options.sqlState;
    this.status = options.status ?? 403;
    this.retryable = Boolean(options.retryable);
    this.isConnectionError = Boolean(options.isConnectionError);
  }

  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      status: this.status,
      retryable: this.retryable,
      isConnectionError: this.isConnectionError,
      ...(this.sqlState ? { sqlState: this.sqlState } : {}),
      message: this.message
    };
  }
}

export class StaleLeaseError extends StaSecurityError {
  constructor(jobType: WorkerJobType, jobId: string, reason: string = 'Lease token is stale, expired, or reclaimed') {
    super('STALE_LEASE_TOKEN', `Stale lease for ${jobType} job "${jobId}": ${reason}`, {
      sqlState: '42501',
      status: 409,
      retryable: false,
      isConnectionError: false
    });
    this.name = 'StaleLeaseError';
  }
}

/**
 * Attaches non-enumerable redaction helpers to a ConsumedStaClaim so
 * authorizationSecret bytes cannot leak via JSON.stringify or util.inspect.
 */
export function protectClaimObject(claim: ConsumedStaClaim): ConsumedStaClaim {
  Object.defineProperty(claim, 'toJSON', {
    enumerable: false,
    configurable: true,
    value: () => ({
      claimId: claim.claimId,
      tenantId: claim.tenantId,
      scopes: claim.scopes,
      scopeCsv: claim.scopeCsv,
      authorizationSecret: '[REDACTED]',
      expiresAt: claim.expiresAt.toISOString()
    })
  });
  Object.defineProperty(claim, Symbol.for('nodejs.util.inspect.custom'), {
    enumerable: false,
    configurable: true,
    value: () =>
      `ConsumedStaClaim { claimId: '${claim.claimId}', tenantId: '${claim.tenantId}', scopes: [${claim.scopes.join(', ')}], authorizationSecret: [REDACTED] }`
  });
  return claim;
}

/**
 * Attaches redaction helpers to AuthenticatedUserRecord so passwordHash
 * is stripped from JSON serialization and Node inspect output.
 */
export function protectAuthUserRecord(record: AuthenticatedUserRecord): AuthenticatedUserRecord {
  Object.defineProperty(record, 'toJSON', {
    enumerable: false,
    configurable: true,
    value: () => ({
      userId: record.userId,
      email: record.email,
      passwordHash: '[REDACTED]',
      isEmailVerified: record.isEmailVerified,
      memberships: record.memberships
    })
  });
  Object.defineProperty(record, Symbol.for('nodejs.util.inspect.custom'), {
    enumerable: false,
    configurable: true,
    value: () =>
      `AuthenticatedUserRecord { userId: '${record.userId}', email: '${record.email}', passwordHash: [REDACTED], memberships: ${record.memberships.length} }`
  });
  return record;
}
