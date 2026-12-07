import pg, { type Pool, type PoolClient, type PoolConfig } from 'pg';
import { runWithTenant } from './tenant-context.ts';
import {
  StaSecurityError,
  protectClaimObject,
  type ConsumedStaClaim,
  type StaRuntimeRole
} from './sta-types.ts';

const { Pool: PgPool } = pg;

const PRIVILEGED_PROHIBITED_ROLES = new Set<string>([
  'postgres',
  'sp_staging_admin',
  'rdsadmin',
  'syncpricer_schema_owner',
  'syncpricer_audit_reader',
  'syncpricer_governance_admin'
]);

const RETRYABLE_CONCURRENCY_SQLSTATES = new Map<string, { code: string; status: number }>([
  ['40P01', { code: 'DEADLOCK_DETECTED', status: 409 }],
  ['40001', { code: 'SERIALIZATION_FAILURE', status: 409 }],
  ['55P03', { code: 'LOCK_NOT_AVAILABLE', status: 503 }]
]);

const CONNECTION_FAILURE_SQLSTATES = new Set<string>([
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '08P01'
]);

const TRANSPORT_ERROR_CODES = new Set<string>([
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNABORTED'
]);

export type PgPoolMode = 'session' | 'transaction';

export interface RolePoolOptions {
  readonly connectionString?: string;
  readonly host?: string;
  readonly port?: number;
  readonly database?: string;
  readonly user?: string;
  readonly password?: string;
  readonly ssl?: PoolConfig['ssl'];
  readonly max?: number;
  readonly idleTimeoutMillis?: number;
  readonly connectionTimeoutMillis?: number;
}

export interface SyncPricerPgRuntimeOptions {
  readonly authService?: RolePoolOptions;
  readonly appUser?: RolePoolOptions;
  readonly retentionWorker?: RolePoolOptions;
  readonly poolMode?: PgPoolMode;
  readonly rejectNamedPreparedStatementsInTxMode?: boolean;
  readonly onPoolError?: (role: StaRuntimeRole, err: StaSecurityError) => void;
}

export interface PgRetryOptions {
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
}

function isFatalTransportCode(code: string | undefined): boolean {
  return typeof code === 'string' && TRANSPORT_ERROR_CODES.has(code);
}

function isConnectionSqlState(sqlState: string | undefined): boolean {
  if (typeof sqlState !== 'string') return false;
  return CONNECTION_FAILURE_SQLSTATES.has(sqlState) || sqlState.startsWith('08');
}

function isSocketClosedMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('connection terminated') ||
    lower.includes('connection ended') ||
    lower.includes('terminating connection due to') ||
    lower.includes('socket hang up') ||
    lower.includes('client has encountered a connection error')
  );
}

/**
 * Normalizes PostgreSQL runtime errors into redacted StaSecurityError instances
 * with explicit retryability and connection-failure classification.
 */
export function mapPgSecurityError(err: unknown): StaSecurityError {
  if (err instanceof StaSecurityError) {
    return err;
  }
  const pgErr = err as { code?: string; errno?: unknown; message?: string } | undefined;
  const rawCode = typeof pgErr?.code === 'string' ? pgErr.code : undefined;
  const msg = typeof pgErr?.message === 'string' ? pgErr.message : 'Database security error';

  const concurrencyHit = rawCode ? RETRYABLE_CONCURRENCY_SQLSTATES.get(rawCode) : undefined;
  if (concurrencyHit) {
    return new StaSecurityError(concurrencyHit.code, msg, {
      sqlState: rawCode,
      status: concurrencyHit.status,
      retryable: true,
      isConnectionError: false
    });
  }

  if (rawCode === '53300') {
    return new StaSecurityError('PG_TOO_MANY_CONNECTIONS', msg, {
      sqlState: rawCode,
      status: 503,
      retryable: true,
      isConnectionError: true
    });
  }

  if (isConnectionSqlState(rawCode) || isFatalTransportCode(rawCode) || isSocketClosedMessage(msg)) {
    return new StaSecurityError('PG_CONNECTION_UNAVAILABLE', msg, {
      sqlState: rawCode,
      status: 503,
      retryable: true,
      isConnectionError: true
    });
  }

  let code = 'PG_SECURITY_ERROR';
  let status = 500;

  if (rawCode === '28000') {
    status = 401;
    code = extractKnownPrefix(msg) || 'STA_AUTH_FAILED';
  } else if (rawCode === '42501') {
    status = 403;
    if (msg.includes('row-level security policy')) {
      code = 'RLS_POLICY_VIOLATION';
    } else if (msg.includes('permission denied')) {
      code = 'PG_PERMISSION_DENIED';
    } else {
      code = extractKnownPrefix(msg) || 'SECURITY_VIOLATION';
    }
  } else if (rawCode === '23505') {
    status = 409;
    code = extractKnownPrefix(msg) || 'UNIQUE_VIOLATION';
  } else if (rawCode === '22023' || rawCode === '23503' || rawCode === '23514') {
    status = 400;
    code = extractKnownPrefix(msg) || 'INVALID_SECURITY_INPUT';
  } else if (rawCode === '55000') {
    status = 503;
    code = extractKnownPrefix(msg) || 'UNSAFE_CLUSTER_STATE';
  }

  return new StaSecurityError(code, msg, {
    sqlState: rawCode,
    status,
    retryable: false,
    isConnectionError: false
  });
}

function extractKnownPrefix(message: string): string | null {
  const match = message.match(/^([A-Z][A-Z0-9_]{2,63})(?::|\s|$)/);
  return match ? match[1] : null;
}

function buildGuardedClient(client: PoolClient, poolMode: PgPoolMode, rejectNamedPrepared: boolean): PoolClient {
  if (poolMode !== 'transaction' || !rejectNamedPrepared) {
    return client;
  }
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === 'query') {
        return (...args: unknown[]) => {
          const first = args[0];
          if (first && typeof first === 'object' && 'name' in first && typeof (first as { name?: unknown }).name === 'string' && (first as { name: string }).name.trim().length > 0) {
            return Promise.reject(
              new StaSecurityError(
                'PREPARED_STATEMENT_PROHIBITED_IN_TX_MODE',
                'Named prepared statements are prohibited under PgBouncer transaction pooling',
                { status: 400, retryable: false, isConnectionError: false }
              )
            );
          }
          return (target.query as (...a: unknown[]) => unknown)(...args);
        };
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === 'function' ? val.bind(target) : val;
    }
  });
}

function buildRolePool(
  role: StaRuntimeRole,
  opts: RolePoolOptions,
  onPoolError?: (role: StaRuntimeRole, err: StaSecurityError) => void
): Pool {
  if (!opts || typeof opts !== 'object') {
    throw new StaSecurityError('INVALID_POOL_CONFIG', `Missing pool configuration for role ${role}`, { status: 500 });
  }
  if (opts.user && PRIVILEGED_PROHIBITED_ROLES.has(opts.user)) {
    throw new StaSecurityError(
      'PROHIBITED_RUNTIME_ROLE',
      `Runtime pool cannot connect as privileged/non-runtime role "${opts.user}"`,
      { status: 500 }
    );
  }
  if (opts.user && opts.user !== role) {
    throw new StaSecurityError(
      'ROLE_MISMATCH',
      `Pool configured for "${role}" must authenticate as "${role}", not "${opts.user}"`,
      { status: 500 }
    );
  }

  const defaultMax = role === 'syncpricer_app_user' ? 20 : role === 'syncpricer_auth_service' ? 10 : 5;
  const pool = new PgPool({
    connectionString: opts.connectionString,
    host: opts.host,
    port: opts.port,
    database: opts.database,
    user: opts.user ?? (opts.connectionString ? undefined : role),
    password: opts.password,
    ssl: opts.ssl,
    max: opts.max ?? defaultMax,
    idleTimeoutMillis: opts.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: opts.connectionTimeoutMillis ?? 5_000,
    application_name: role
  });

  // Prevent unhandled idle client errors (e.g. PgBouncer disconnect or PG backend crash) from crashing worker PIDs
  pool.on('error', (err) => {
    const mapped = mapPgSecurityError(err);
    onPoolError?.(role, mapped);
  });

  return pool;
}

/**
 * Executes an async database operation with bounded exponential backoff + jitter
 * ONLY when `mapPgSecurityError(err).retryable === true`.
 */
export async function executeWithRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: PgRetryOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, Math.min(10, options.maxAttempts ?? 3));
  const baseDelayMs = Math.max(5, options.baseDelayMs ?? 50);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 2000);

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation(attempt);
    } catch (err) {
      const mapped = mapPgSecurityError(err);
      lastError = mapped;
      if (!mapped.retryable || attempt >= maxAttempts) {
        throw mapped;
      }
      const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitter = Math.floor(Math.random() * Math.max(5, Math.floor(exp * 0.5)));
      await new Promise((resolve) => setTimeout(resolve, exp + jitter));
    }
  }
  throw mapPgSecurityError(lastError);
}

/**
 * Manages segregated pg.Pool instances per Migration 004/005 runtime role with strict
 * session/transaction hygiene, safe rollback, error-evicting client.release(err),
 * pool error listeners, retry classification, and max_prepared_transactions = 0 verification.
 */
export class SyncPricerPgRuntime {
  readonly poolMode: PgPoolMode;
  readonly rejectNamedPreparedStatementsInTxMode: boolean;
  private readonly pools: Partial<Record<StaRuntimeRole, Pool>> = {};
  private readonly onPoolError?: (role: StaRuntimeRole, err: StaSecurityError) => void;

  constructor(options: SyncPricerPgRuntimeOptions) {
    this.poolMode = options.poolMode ?? 'session';
    this.rejectNamedPreparedStatementsInTxMode = options.rejectNamedPreparedStatementsInTxMode ?? true;
    this.onPoolError = options.onPoolError;
    if (options.authService) {
      this.pools.syncpricer_auth_service = buildRolePool('syncpricer_auth_service', options.authService, options.onPoolError);
    }
    if (options.appUser) {
      this.pools.syncpricer_app_user = buildRolePool('syncpricer_app_user', options.appUser, options.onPoolError);
    }
    if (options.retentionWorker) {
      this.pools.syncpricer_retention_worker = buildRolePool(
        'syncpricer_retention_worker',
        options.retentionWorker,
        options.onPoolError
      );
    }
  }

  getPool(role: StaRuntimeRole): Pool {
    const pool = this.pools[role];
    if (!pool) {
      throw new StaSecurityError(
        'ROLE_POOL_NOT_CONFIGURED',
        `PostgreSQL runtime pool for role "${role}" is not configured`,
        { status: 500 }
      );
    }
    return pool;
  }

  /**
   * Fails closed unless every configured pool connects as its exact least-privilege
   * runtime role (zero SUPERUSER/BYPASSRLS/CREATEROLE) and max_prepared_transactions = 0.
   */
  async assertSafeClusterAndRoles(): Promise<void> {
    const roles = Object.keys(this.pools) as StaRuntimeRole[];
    if (roles.length === 0) {
      throw new StaSecurityError('NO_POOLS_CONFIGURED', 'No PostgreSQL runtime pools configured', { status: 500 });
    }

    for (const role of roles) {
      await this.withRoleClient(role, async (client) => {
        const res = await client.query<{
          session_user: string;
          current_user: string;
          max_prep: string;
          rolsuper: boolean;
          rolbypassrls: boolean;
          rolcreaterole: boolean;
          rolcreatedb: boolean;
          rolreplication: boolean;
          rolinherit: boolean;
        }>(`
          SELECT
            SESSION_USER::text AS session_user,
            CURRENT_USER::text AS current_user,
            current_setting('max_prepared_transactions') AS max_prep,
            r.rolsuper,
            r.rolbypassrls,
            r.rolcreaterole,
            r.rolcreatedb,
            r.rolreplication,
            r.rolinherit
          FROM pg_catalog.pg_roles r
          WHERE r.rolname = SESSION_USER
        `);

        const row = res.rows[0];
        if (!row) {
          throw new StaSecurityError('ROLE_VERIFICATION_FAILED', `Could not inspect PG role "${role}"`, { status: 500 });
        }
        if (PRIVILEGED_PROHIBITED_ROLES.has(row.session_user) || row.session_user !== role || row.current_user !== role) {
          throw new StaSecurityError(
            'ROLE_SEPARATION_VIOLATION',
            `Pool "${role}" connected under unexpected PostgreSQL identity "${row.session_user}"/"${row.current_user}"`,
            { status: 500 }
          );
        }
        if (row.rolsuper || row.rolbypassrls || row.rolcreaterole || row.rolcreatedb || row.rolreplication || row.rolinherit) {
          throw new StaSecurityError(
            'PROHIBITED_ROLE_PRIVILEGES',
            `Runtime role "${role}" holds forbidden PostgreSQL role attributes`,
            { status: 500 }
          );
        }
        if (Number.parseInt(row.max_prep, 10) !== 0) {
          throw new StaSecurityError(
            'PREPARED_TRANSACTIONS_ENABLED',
            `Unsafe PostgreSQL configuration: max_prepared_transactions=${row.max_prep} (must be 0)`,
            { sqlState: '55000', status: 503 }
          );
        }
      });
    }
  }

  /**
   * Acquires a pooled client for a specific role, runs `DISCARD ALL` only in session pool mode,
   * guards against named prepared statements in transaction mode, and evicts broken connections
   * via `client.release(err)` in BOTH session and transaction modes.
   */
  async withRoleClient<T>(
    role: StaRuntimeRole,
    fn: (client: PoolClient) => Promise<T>,
    options: { destroyOnError?: boolean } = {}
  ): Promise<T> {
    const pool = this.getPool(role);
    const client = await pool.connect();
    const guarded = buildGuardedClient(client, this.poolMode, this.rejectNamedPreparedStatementsInTxMode);
    let fatalError: Error | undefined;
    let asyncClientError: Error | undefined;
    const onClientError = (clientErr: Error) => {
      asyncClientError = clientErr;
      this.onPoolError?.(role, mapPgSecurityError(clientErr));
    };
    client.on('error', onClientError);

    try {
      if (this.poolMode === 'session') {
        await client.query('DISCARD ALL');
      }
      const result = await fn(guarded);
      if (asyncClientError) {
        throw asyncClientError;
      }
      if (this.poolMode === 'session') {
        await client.query('DISCARD ALL');
      }
      return result;
    } catch (err) {
      const mapped = mapPgSecurityError(err);
      if (options.destroyOnError || mapped.isConnectionError || asyncClientError) {
        fatalError = err instanceof Error ? err : mapped;
      } else if (this.poolMode === 'session') {
        try {
          await client.query('DISCARD ALL');
        } catch (cleanupErr) {
          fatalError = cleanupErr instanceof Error ? cleanupErr : new Error(String(cleanupErr));
        }
      }
      throw mapped;
    } finally {
      client.removeListener('error', onClientError);
      const evictErr = fatalError ?? asyncClientError;
      if (evictErr) {
        client.release(evictErr);
      } else {
        client.release();
      }
    }
  }

  /**
   * Executes a callback inside an explicit `BEGIN ... COMMIT` / `ROLLBACK` transaction
   * for the specified role, respecting session vs PgBouncer transaction pooling rules
   * and evicting broken clients via `client.release(err)`.
   */
  async runRoleTransaction<T>(
    role: StaRuntimeRole,
    fn: (client: PoolClient) => Promise<T>,
    options: { runTenantAsyncContext?: { tenantId: string } } = {}
  ): Promise<T> {
    const pool = this.getPool(role);
    const client = await pool.connect();
    const guarded = buildGuardedClient(client, this.poolMode, this.rejectNamedPreparedStatementsInTxMode);
    let txActive = false;
    let releaseErr: Error | undefined;
    let asyncClientError: Error | undefined;
    const onClientError = (clientErr: Error) => {
      asyncClientError = clientErr;
      this.onPoolError?.(role, mapPgSecurityError(clientErr));
    };
    client.on('error', onClientError);

    try {
      if (this.poolMode === 'session') {
        await client.query('DISCARD ALL');
      }
      await client.query('BEGIN');
      txActive = true;

      const result = options.runTenantAsyncContext
        ? await runWithTenant(options.runTenantAsyncContext, async () => fn(guarded))
        : await fn(guarded);

      if (asyncClientError) {
        throw asyncClientError;
      }

      await client.query('COMMIT');
      txActive = false;

      if (this.poolMode === 'session') {
        try {
          await client.query('DISCARD ALL');
        } catch (cleanupErr) {
          releaseErr = cleanupErr instanceof Error ? cleanupErr : new Error(String(cleanupErr));
        }
      }
      return result;
    } catch (err) {
      const mapped = mapPgSecurityError(err);
      if (mapped.isConnectionError || asyncClientError) {
        releaseErr = err instanceof Error ? err : mapped;
      }
      if (txActive && !asyncClientError) {
        try {
          await client.query('ROLLBACK');
          txActive = false;
          if (this.poolMode === 'session' && !releaseErr) {
            await client.query('DISCARD ALL');
          }
        } catch (rbErr) {
          releaseErr = rbErr instanceof Error ? rbErr : new Error(String(rbErr));
        }
      } else if (!releaseErr) {
        releaseErr = err instanceof Error ? err : new Error(String(err));
      }
      throw mapped;
    } finally {
      client.removeListener('error', onClientError);
      const evictErr = releaseErr ?? asyncClientError;
      if (evictErr) {
        client.release(evictErr);
      } else {
        client.release();
      }
    }
  }

  /**
   * Executes a work callback inside a single-use Migration 004 STA v2 database transaction
   * as `syncpricer_app_user`, binding verified `claim.tenantId` into AsyncLocalStorage and
   * guaranteeing ROLLBACK + client.release(err) eviction on failure.
   */
  async executeWithStaTransaction<T>(
    claim: ConsumedStaClaim,
    requiredScope: string | null,
    fn: (client: PoolClient, claim: ConsumedStaClaim) => Promise<T>
  ): Promise<T> {
    if (!claim || typeof claim.claimId !== 'string' || !Buffer.isBuffer(claim.authorizationSecret)) {
      throw new StaSecurityError('STA_INVALID_ACTIVATION_PARAMS', 'Valid ConsumedStaClaim is required', {
        sqlState: '22023',
        status: 400
      });
    }
    protectClaimObject(claim);

    if (claim.scopes.includes('retention:purge')) {
      throw new StaSecurityError(
        'STA_ROLE_OPERATION_MISMATCH',
        'retention_purge claim cannot activate app_transaction context',
        { sqlState: '42501', status: 403 }
      );
    }

    return this.runRoleTransaction(
      'syncpricer_app_user',
      async (client) => {
        const actRes = await client.query<{ activate_tenant_context: boolean }>(
          'SELECT security_admin.activate_tenant_context($1::uuid, $2::bytea, $3::text) AS activate_tenant_context',
          [claim.claimId, claim.authorizationSecret, requiredScope]
        );
        if (actRes.rows[0]?.activate_tenant_context !== true) {
          throw new StaSecurityError('STA_ACTIVATION_FAILED', 'Tenant context activation did not return true', {
            sqlState: '28000',
            status: 401
          });
        }
        const result = await fn(client, claim);
        await client.query('SELECT security_admin.end_tenant_transaction()');
        return result;
      },
      { runTenantAsyncContext: { tenantId: claim.tenantId } }
    );
  }

  /**
   * Executes a retention purge or reaper transaction on `syncpricer_retention_worker` pool
   * and enforces commit/rollback + client.release(err) safety.
   */
  async executeWithRetentionWorkerTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    return this.runRoleTransaction('syncpricer_retention_worker', fn);
  }

  async close(): Promise<void> {
    const pools = Object.values(this.pools).filter((p): p is Pool => Boolean(p));
    await Promise.all(pools.map((p) => p.end()));
  }
}
