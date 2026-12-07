import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import {
  SyncPricerPgRuntime,
  StaDatabaseService,
  PostgresStaOperations,
  StaSecurityError,
  getCurrentTenantId,
  issueStaToken,
  resolveStaScopesForApiOperation,
  type StaSigningKeyConfig
} from '../../../packages/database/src/index.ts';

const { Client: PgClient } = pg;

interface StagingClusterSpec {
  readonly major: '15' | '16' | '17' | '18';
  readonly port: number;
  readonly pgCtlPath: string;
  readonly dataDir: string;
  readonly logFile: string;
  readonly adminSecretPath: string;
}

const STAGING_PORT_MAP: Record<'15' | '16' | '17' | '18', number> = {
  '15': 55431,
  '16': 55432,
  '17': 55433,
  '18': 55434
};

function resolveStagingCluster(): StagingClusterSpec | null {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;

  const requested = (process.env.SYNCPRICER_PG_TEST_VERSION || '15') as '15' | '16' | '17' | '18';
  if (!Object.prototype.hasOwnProperty.call(STAGING_PORT_MAP, requested)) {
    throw new Error(`Unsupported SYNCPRICER_PG_TEST_VERSION "${requested}" (expected 15, 16, 17, or 18)`);
  }

  const root = path.join(localAppData, 'syncpricer-pg-staging');
  const pgCtlPath = path.join(root, `pg${requested}`, 'pgsql', 'bin', 'pg_ctl.exe');
  const dataDir = path.join(root, 'data', `pg${requested}_staging`);
  const logFile = path.join(root, 'logs', `pg${requested}_ts_test.log`);
  const adminSecretPath = path.join(root, 'secrets', 'sp_staging_admin.pw');

  if (!fs.existsSync(pgCtlPath) || !fs.existsSync(dataDir) || !fs.existsSync(adminSecretPath)) {
    return null;
  }

  return {
    major: requested,
    port: STAGING_PORT_MAP[requested],
    pgCtlPath,
    dataDir,
    logFile,
    adminSecretPath
  };
}

function isClusterRunning(spec: StagingClusterSpec): boolean {
  try {
    execFileSync(spec.pgCtlPath, ['-D', spec.dataDir, 'status'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function startClusterIfNeeded(spec: StagingClusterSpec): boolean {
  if (isClusterRunning(spec)) {
    return false;
  }
  const pidPath = path.join(spec.dataDir, 'postmaster.pid');
  if (fs.existsSync(pidPath)) {
    fs.unlinkSync(pidPath);
  }
  fs.mkdirSync(path.dirname(spec.logFile), { recursive: true });
  execFileSync(spec.pgCtlPath, ['-D', spec.dataDir, '-l', spec.logFile, 'start'], { stdio: 'ignore' });
  return true;
}

function stopCluster(spec: StagingClusterSpec): void {
  try {
    execFileSync(spec.pgCtlPath, ['-D', spec.dataDir, 'stop', '-m', 'fast'], { stdio: 'ignore' });
  } catch {
    // Best-effort cleanup
  }
}

async function acquireStagingClusterLock(major: StagingClusterSpec['major']): Promise<() => void> {
  const localAppData = process.env.LOCALAPPDATA!;
  const lockPath = path.join(localAppData, 'syncpricer-pg-staging', `pg${major}.test.lock`);
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  while (true) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeFileSync(fd, String(process.pid), 'utf8');
      fs.closeSync(fd);
      return () => {
        try {
          fs.unlinkSync(lockPath);
        } catch {
          // Best-effort unlock
        }
      };
    } catch (err: any) {
      if (err?.code !== 'EEXIST') throw err;
      try {
        const ownerPid = Number(fs.readFileSync(lockPath, 'utf8').trim());
        if (Number.isInteger(ownerPid) && ownerPid > 0) {
          try {
            process.kill(ownerPid, 0);
          } catch {
            fs.unlinkSync(lockPath);
            continue;
          }
        }
      } catch {
        // Lock file may have just been released; retry loop cleanly
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
}

const TENANT_ALPHA = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const TENANT_BETA = 'b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22';
const USER_ALICE = '10000000-0000-4000-8000-000000000001';

const KEY_ACTIVE_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const KEY_RETIRING_HEX = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
const KEY_RETIRED_HEX = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const ALICE_PASSWORD_HASH = '$2b$12$TestOnlyBcryptHashMaterial000000000000000000000000';

test('Native PostgreSQL TCP Integration: Migration 004 STA v2, Role Separation & FORCE RLS', async (t) => {
  const cluster = resolveStagingCluster();
  if (!cluster) {
    t.skip('Local SyncPricer PostgreSQL staging cluster not provisioned on this host');
    return;
  }

  const releaseClusterLock = await acquireStagingClusterLock(cluster.major);
  let weStartedCluster = false;
  let runtime: SyncPricerPgRuntime | null = null;
  let dbAdminClient: pg.Client | null = null;
  let postgresAdminClient: pg.Client | null = null;

  const suffix = crypto.randomBytes(4).toString('hex');
  const testDbName = `sp_ts_sta_${suffix}`;
  const govActorRole = `sp_test_gov_admin_${suffix}`;

  t.after(async () => {
    try {
      await runtime?.close().catch(() => {});
      await dbAdminClient?.end().catch(() => {});
      if (postgresAdminClient) {
        await postgresAdminClient
          .query(
            `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
            [testDbName]
          )
          .catch(() => {});
        await postgresAdminClient.query(`DROP DATABASE IF EXISTS "${testDbName}"`).catch(() => {});
        await postgresAdminClient.query(`REVOKE syncpricer_governance_admin FROM "${govActorRole}"`).catch(() => {});
        await postgresAdminClient.query(`DROP ROLE IF EXISTS "${govActorRole}"`).catch(() => {});
        await postgresAdminClient.end().catch(() => {});
      }
      if (weStartedCluster) {
        stopCluster(cluster);
      }
    } finally {
      releaseClusterLock();
    }
  });

  weStartedCluster = startClusterIfNeeded(cluster);
  const adminPassword = fs.readFileSync(cluster.adminSecretPath, 'utf8').trim();
  const govActorPassword = crypto.randomBytes(16).toString('hex');
  const rolePasswords = {
    syncpricer_auth_service: crypto.randomBytes(16).toString('hex'),
    syncpricer_app_user: crypto.randomBytes(16).toString('hex'),
    syncpricer_retention_worker: crypto.randomBytes(16).toString('hex')
  };

  const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');
  const schemaSql = fs.readFileSync(path.join(repoRoot, 'packages', 'database', 'src', 'schema.sql'), 'utf8');
  const migration004Sql = fs.readFileSync(
    path.join(repoRoot, 'packages', 'database', 'src', 'migrations', '004_phase_3_3_security_and_endpoints.sql'),
    'utf8'
  );

  postgresAdminClient = new PgClient({
    host: '127.0.0.1',
    port: cluster.port,
    database: 'postgres',
    user: 'sp_staging_admin',
    password: adminPassword
  });
  await postgresAdminClient.connect();

  // Clean up any stale disposable databases/roles from interrupted earlier runs
  const staleDbsRes = await postgresAdminClient.query<{ datname: string }>(
    `SELECT datname FROM pg_database WHERE datname LIKE 'sp_ts_sta_%' OR datname LIKE 'sp_issue_l_%'`
  );
  for (const d of staleDbsRes.rows) {
    await postgresAdminClient
      .query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [
        d.datname
      ])
      .catch(() => {});
    await postgresAdminClient.query(`DROP DATABASE IF EXISTS "${d.datname}"`).catch(() => {});
  }
  const staleRolesRes = await postgresAdminClient.query<{ rolname: string }>(
    `SELECT rolname FROM pg_roles WHERE rolname LIKE 'sp_test_gov_admin_%'`
  );
  for (const r of staleRolesRes.rows) {
    await postgresAdminClient.query(`REVOKE ALL PRIVILEGES ON DATABASE postgres FROM "${r.rolname}"`).catch(() => {});
    await postgresAdminClient.query(`DROP ROLE IF EXISTS "${r.rolname}"`);
  }

  await postgresAdminClient.query(`CREATE DATABASE "${testDbName}" OWNER sp_staging_admin`);

  dbAdminClient = new PgClient({
    host: '127.0.0.1',
    port: cluster.port,
    database: testDbName,
    user: 'sp_staging_admin',
    password: adminPassword
  });
  await dbAdminClient.connect();

  await dbAdminClient.query(schemaSql);
  await dbAdminClient.query(migration004Sql);

  for (const [roleName, pw] of Object.entries(rolePasswords)) {
    const escaped = pw.replace(/'/g, "''");
    await dbAdminClient.query(`ALTER ROLE ${roleName} WITH PASSWORD '${escaped}'`);
  }

  // Provision temporary L.1 governance admin member after Migration 004 audit passes
  const govEscaped = govActorPassword.replace(/'/g, "''");
  await dbAdminClient.query(`CREATE ROLE "${govActorRole}" WITH LOGIN INHERIT PASSWORD '${govEscaped}'`);
  await dbAdminClient.query(`GRANT syncpricer_governance_admin TO "${govActorRole}"`);
  await dbAdminClient.query(`GRANT CONNECT ON DATABASE "${testDbName}" TO "${govActorRole}"`);

  // Seed signing keys & fixture tenants/users/operational rows as schema bootstrap admin
  await dbAdminClient.query(`
    INSERT INTO security_admin.sta_signing_keys (key_id, key_secret, status, activated_at, retire_after, retired_at)
    VALUES
      ('k_active_01', decode('${KEY_ACTIVE_HEX}', 'hex'), 'active', clock_timestamp() - INTERVAL '1 hour', NULL, NULL),
      ('k_retiring_01', decode('${KEY_RETIRING_HEX}', 'hex'), 'retiring', clock_timestamp() - INTERVAL '2 hours', clock_timestamp() + INTERVAL '1 hour', NULL),
      ('k_retired_01', decode('${KEY_RETIRED_HEX}', 'hex'), 'retired', clock_timestamp() - INTERVAL '3 hours', clock_timestamp() - INTERVAL '1 hour', clock_timestamp() - INTERVAL '30 minutes')
  `);

  await dbAdminClient.query(
    `INSERT INTO public.tenants (id, slug, name, company_email) VALUES
      ($1::uuid, 'alpha-ts', 'Alpha Test Corp', 'alpha@example.com'),
      ($2::uuid, 'beta-ts', 'Beta Test LLC', 'beta@example.com')`,
    [TENANT_ALPHA, TENANT_BETA]
  );

  await dbAdminClient.query(
    `INSERT INTO public.users (id, email, password_hash, first_name, last_name, is_email_verified)
     VALUES ($1::uuid, 'alice@alpha.example', $2, 'Alice', 'Admin', true)`,
    [USER_ALICE, ALICE_PASSWORD_HASH]
  );

  await dbAdminClient.query(
    `INSERT INTO public.tenant_memberships (tenant_id, user_id, role, is_active)
     VALUES ($1::uuid, $2::uuid, 'owner', true)`,
    [TENANT_ALPHA, USER_ALICE]
  );

  runtime = new SyncPricerPgRuntime({
    authService: {
      host: '127.0.0.1',
      port: cluster.port,
      database: testDbName,
      user: 'syncpricer_auth_service',
      password: rolePasswords.syncpricer_auth_service,
      max: 1
    },
    appUser: {
      host: '127.0.0.1',
      port: cluster.port,
      database: testDbName,
      user: 'syncpricer_app_user',
      password: rolePasswords.syncpricer_app_user,
      max: 1
    },
    retentionWorker: {
      host: '127.0.0.1',
      port: cluster.port,
      database: testDbName,
      user: 'syncpricer_retention_worker',
      password: rolePasswords.syncpricer_retention_worker,
      max: 1
    },
    poolMode: 'session'
  });

  const staService = new StaDatabaseService(runtime);

  const signingActive: StaSigningKeyConfig = {
    keyId: 'k_active_01',
    keySecret: KEY_ACTIVE_HEX,
    cluster: 'sp-db-cluster-primary',
    database: testDbName
  };
  const signingRetiring: StaSigningKeyConfig = {
    keyId: 'k_retiring_01',
    keySecret: KEY_RETIRING_HEX,
    cluster: 'sp-db-cluster-primary',
    database: testDbName
  };
  const signingRetired: StaSigningKeyConfig = {
    keyId: 'k_retired_01',
    keySecret: KEY_RETIRED_HEX,
    cluster: 'sp-db-cluster-primary',
    database: testDbName
  };

  await t.test('1. Rejects privileged/mismatched roles and verifies least-privilege runtime roles + max_prepared_transactions = 0', async () => {
    assert.throws(
      () =>
        new SyncPricerPgRuntime({
          appUser: { host: '127.0.0.1', port: cluster.port, database: testDbName, user: 'sp_staging_admin' }
        }),
      (err: any) => err instanceof StaSecurityError && err.code === 'PROHIBITED_RUNTIME_ROLE'
    );

    assert.throws(
      () =>
        new SyncPricerPgRuntime({
          appUser: { host: '127.0.0.1', port: cluster.port, database: testDbName, user: 'syncpricer_auth_service' }
        }),
      (err: any) => err instanceof StaSecurityError && err.code === 'ROLE_MISMATCH'
    );

    await runtime.assertSafeClusterAndRoles();

    const verRes = await runtime.withRoleClient('syncpricer_app_user', async (client) => {
      return client.query<{ ver: number }>(`SELECT current_setting('server_version_num')::int AS ver`);
    });
    assert.equal(Math.floor(verRes.rows[0].ver / 10000), Number(cluster.major));
  });

  await t.test('2. Verifies DISCARD ALL session hygiene and client.release(err) connection eviction (DB-CONC-11)', async () => {
    await runtime.withRoleClient('syncpricer_app_user', async (client) => {
      await client.query(`SET application_name = 'tainted_guc_probe'`);
      await client.query(`CREATE TEMP TABLE _tainted_temp (x int)`);
    });

    await runtime.withRoleClient('syncpricer_app_user', async (client) => {
      const res = await client.query<{ app_name: string }>(
        `SELECT current_setting('application_name') AS app_name`
      );
      assert.equal(res.rows[0].app_name, 'syncpricer_app_user');
      await assert.rejects(client.query(`SELECT * FROM _tainted_temp`), (err: any) => err.code === '42P01');
    });

    const pidBefore = await runtime.withRoleClient('syncpricer_app_user', async (client) => {
      const r = await client.query<{ pid: number }>(`SELECT pg_backend_pid() AS pid`);
      return r.rows[0].pid;
    });

    await assert.rejects(
      runtime.withRoleClient(
        'syncpricer_app_user',
        async (client) => {
          await client.query(`SELECT 1 / 0`);
        },
        { destroyOnError: true }
      ),
      StaSecurityError
    );

    const pidAfter = await runtime.withRoleClient('syncpricer_app_user', async (client) => {
      const r = await client.query<{ pid: number }>(`SELECT pg_backend_pid() AS pid`);
      return r.rows[0].pid;
    });

    assert.notEqual(pidAfter, pidBefore, 'Errored connection must be evicted via client.release(err)');
  });

  await t.test('3. Verifies authenticateUserLookup isolation, column restrictions on public.users, and redaction', async () => {
    await assert.rejects(
      runtime.withRoleClient('syncpricer_app_user', async (client) => {
        await client.query(`SELECT password_hash FROM public.users LIMIT 1`);
      }),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '42501'
    );

    await assert.rejects(
      runtime.withRoleClient('syncpricer_app_user', async (client) => {
        await client.query(`SELECT * FROM security_admin.sta_signing_keys`);
      }),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '42501'
    );

    const authRecord = await staService.authenticateUserLookup('ALICE@ALPHA.EXAMPLE');
    assert.ok(authRecord);
    assert.equal(authRecord.userId, USER_ALICE);
    assert.equal(authRecord.passwordHash, ALICE_PASSWORD_HASH);
    assert.deepEqual(authRecord.memberships, [{ tenant_id: TENANT_ALPHA, role: 'owner' }]);

    assert.ok(!JSON.stringify(authRecord).includes(ALICE_PASSWORD_HASH));
    assert.ok(!util.inspect(authRecord).includes(ALICE_PASSWORD_HASH));

    const safeUser = staService.toSafeAuthenticatedUser(authRecord);
    assert.equal('passwordHash' in safeUser, false);
    assert.equal(safeUser.email, 'alice@alpha.example');
  });

  await t.test('4. Enforces STA v2 consumption, single-use activation, replay/duplicate request_id, retiring/retired keys, and Phase-2 rollback preservation', async () => {
    const requestId = crypto.randomUUID();
    const token = issueStaToken(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read']
      },
      signingActive
    );

    const claim = await staService.consumeStaToken(token, requestId);
    assert.ok(!JSON.stringify(claim).includes(claim.authorizationSecret.toString('hex')));

    // Token replay must fail with 23505
    await assert.rejects(
      staService.consumeStaToken(token, crypto.randomUUID()),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '23505'
    );

    // Duplicate request_id must fail with 23505
    const token2 = issueStaToken(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read']
      },
      signingActive
    );
    await assert.rejects(
      staService.consumeStaToken(token2, requestId),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '23505'
    );

    // Wrong authorization_secret must fail with 28000 STA_PROOF_FAILED
    const badSecretClaim = {
      ...claim,
      authorizationSecret: crypto.randomBytes(32)
    };
    await assert.rejects(
      runtime.executeWithStaTransaction(badSecretClaim, 'product:read', async () => 'unreachable'),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '28000'
    );

    // Activate valid claim inside Phase 2, verify tenant AsyncLocalStorage binding, then rollback via forced error
    const txRes = await runtime.executeWithStaTransaction(claim, 'product:read', async (client, c) => {
      assert.equal(getCurrentTenantId(), TENANT_ALPHA);
      assert.equal(c.tenantId, TENANT_ALPHA);
      const r = await client.query<{ tid: string }>(`SELECT security_admin.get_current_tenant_id()::text AS tid`);
      return r.rows[0].tid;
    });
    assert.equal(txRes, TENANT_ALPHA);

    // Re-activating already-used claim must fail closed
    await assert.rejects(
      runtime.executeWithStaTransaction(claim, 'product:read', async () => 'replay'),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '28000'
    );

    // Phase-2 rollback preserves Phase-1 tombstone (single-use claim burned on rollback)
    const tokenRb = issueStaToken(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read']
      },
      signingActive
    );
    const claimRb = await staService.consumeStaToken(tokenRb, crypto.randomUUID());
    await assert.rejects(
      runtime.executeWithStaTransaction(claimRb, 'product:read', async () => {
        throw new Error('Forced application rollback');
      })
    );
    // Phase-1 tombstone persists in nonce_tombstones even after Phase-2 ROLLBACK (token replay still blocked)
    await assert.rejects(
      staService.consumeStaToken(tokenRb, crypto.randomUUID()),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '23505'
    );

    // Retiring key succeeds; retired key fails with 28000
    const retiringToken = issueStaToken(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read']
      },
      signingRetiring
    );
    const retiringClaim = await staService.consumeStaToken(retiringToken, crypto.randomUUID());
    assert.equal(retiringClaim.tenantId, TENANT_ALPHA);

    const retiredToken = issueStaToken(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read']
      },
      signingRetired
    );
    await assert.rejects(
      staService.consumeStaToken(retiredToken, crypto.randomUUID()),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '28000'
    );
  });

  await t.test('5. Enforces tenant isolation (FORCE RLS), blocks tenant switching, and guards column-level STA scopes on products', async () => {
    // Tenant switching inside the same transaction must be blocked
    const tokenSwitch = issueStaToken(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read']
      },
      signingActive
    );
    const claimSwitch = await staService.consumeStaToken(tokenSwitch, crypto.randomUUID());
    const tokenOther = issueStaToken(
      {
        tenantId: TENANT_BETA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read']
      },
      signingActive
    );
    const claimOther = await staService.consumeStaToken(tokenOther, crypto.randomUUID());

    await assert.rejects(
      runtime.executeWithStaTransaction(claimSwitch, 'product:read', async (client) => {
        await client.query(
          `SELECT security_admin.activate_tenant_context($1::uuid, $2::bytea, 'product:read')`,
          [claimOther.claimId, claimOther.authorizationSecret]
        );
      }),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '42501'
    );

    // Shell product create works with only ['product:create']
    const createdShell = await staService.runApiOperationWithSta(
      {
        operation: 'products.create',
        callerApiScopes: ['write:products'],
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        scopeContext: { productCreatePayload: { retail_price: 0, stock_quantity: 0, stock_status: 'in_stock' } }
      },
      signingActive,
      async (client) =>
        PostgresStaOperations.createProduct(client, {
          tenantId: TENANT_ALPHA,
          sku: 'PG-SKU-1',
          name: 'Native PG Product',
          slug: 'native-pg-product-1'
        })
    );
    assert.equal(createdShell.sku, 'PG-SKU-1');

    // Spoofing Beta's tenant_id under Alpha STA token triggers RLS WITH CHECK 42501
    await assert.rejects(
      staService.runWithStaContext(
        {
          tenantId: TENANT_ALPHA,
          subject: 'api-server',
          operationClass: 'app_transaction',
          scopes: ['product:create']
        },
        signingActive,
        { requiredScope: 'product:create' },
        async (client) => {
          await client.query(
            `INSERT INTO public.products (tenant_id, sku, name, slug) VALUES ($1::uuid, 'SPOOF', 'Spoof', 'spoof')`,
            [TENANT_BETA]
          );
        }
      ),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '42501'
    );

    // Price-only scope (`price:write`) can update retail_price, CANNOT update stock_quantity or name
    await staService.runApiOperationWithSta(
      {
        operation: 'products.update',
        callerApiScopes: ['write:products'],
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        scopeContext: { productUpdatePayload: { retail_price: 45.5 } },
        requiredStaScope: 'price:write'
      },
      signingActive,
      async (client) => {
        const res = await client.query(
          `UPDATE public.products SET retail_price = 45.50 WHERE sku = 'PG-SKU-1'`
        );
        assert.equal(res.rowCount, 1);
      }
    );

    await assert.rejects(
      staService.runApiOperationWithSta(
        {
          operation: 'products.update',
          callerApiScopes: ['write:products'],
          tenantId: TENANT_ALPHA,
          subject: 'api-server',
          scopeContext: { productUpdatePayload: { retail_price: 46.0 } },
          requiredStaScope: 'price:write'
        },
        signingActive,
        async (client) => {
          await client.query(`UPDATE public.products SET stock_quantity = 99 WHERE sku = 'PG-SKU-1'`);
        }
      ),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '42501'
    );

    // Tenant Beta cannot SELECT/UPDATE/DELETE Alpha's product
    await staService.runWithStaContext(
      {
        tenantId: TENANT_BETA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read', 'price:write', 'product:delete']
      },
      signingActive,
      { requiredScope: 'product:read' },
      async (client) => {
        const sel = await client.query(`SELECT id FROM public.products WHERE sku = 'PG-SKU-1'`);
        assert.equal(sel.rowCount, 0);
        const upd = await client.query(`UPDATE public.products SET retail_price = 1.00 WHERE id = $1::uuid`, [
          createdShell.id
        ]);
        assert.equal(upd.rowCount, 0);
        const del = await client.query(`DELETE FROM public.products WHERE id = $1::uuid`, [createdShell.id]);
        assert.equal(del.rowCount, 0);
      }
    );

    // Verify all tenant tables enforce FORCE ROW LEVEL SECURITY even on syncpricer_schema_owner
    const rlsCheck = await dbAdminClient.query<{ relname: string; relforcerowsecurity: boolean }>(`
      SELECT c.relname, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ('products', 'stores', 'store_endpoint_configurations', 'api_keys')
    `);
    assert.equal(rlsCheck.rows.length, 4);
    assert.ok(rlsCheck.rows.every((r) => r.relforcerowsecurity === true));
  });

  await t.test('6. Tests Decision A.1 store_endpoint_configurations, Decision E.2 deleted_at soft delete, and audit immutability', async () => {
    const storeAlpha = await staService.runApiOperationWithSta(
      {
        operation: 'stores.create',
        callerApiScopes: ['write:stores'],
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        requiredStaScope: 'store:write'
      },
      signingActive,
      async (client) =>
        PostgresStaOperations.createStore(client, {
          tenantId: TENANT_ALPHA,
          platform: 'custom_api',
          name: 'Alpha Custom Store',
          url: 'https://alpha-store.example.com'
        })
    );

    const endpointV1 = await staService.runWithStaContext(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['store:read', 'store:write']
      },
      signingActive,
      { requiredScope: 'store:write' },
      async (client) =>
        PostgresStaOperations.createStoreEndpointConfiguration(client, TENANT_ALPHA, {
          storeId: storeAlpha.id,
          operationType: 'price_push',
          httpMethod: 'POST',
          urlTemplate: 'https://alpha-store.example.com/api/price',
          payloadTemplate: { sku: '{{sku}}', price: '{{retail_price}}' }
        })
    );
    assert.equal(endpointV1.version, 1);

    // Active partial unique index blocks second active price_push before soft delete
    await assert.rejects(
      staService.runWithStaContext(
        {
          tenantId: TENANT_ALPHA,
          subject: 'api-server',
          operationClass: 'app_transaction',
          scopes: ['store:read', 'store:write']
        },
        signingActive,
        { requiredScope: 'store:write' },
        async (client) =>
          PostgresStaOperations.createStoreEndpointConfiguration(client, TENANT_ALPHA, {
            storeId: storeAlpha.id,
            operationType: 'price_push',
            httpMethod: 'PATCH',
            urlTemplate: 'https://alpha-store.example.com/api/v2/price'
          })
      ),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '23505'
    );

    // Decision E.2 soft delete frees the active slot so v2 succeeds cleanly
    await staService.runWithStaContext(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['store:read', 'store:write']
      },
      signingActive,
      { requiredScope: 'store:write' },
      async (client) => {
        const deleted = await PostgresStaOperations.softDeleteStoreEndpointConfiguration(
          client,
          TENANT_ALPHA,
          endpointV1.id
        );
        assert.equal(deleted, true);

        const endpointV2 = await PostgresStaOperations.createStoreEndpointConfiguration(client, TENANT_ALPHA, {
          storeId: storeAlpha.id,
          operationType: 'price_push',
          httpMethod: 'PATCH',
          urlTemplate: 'https://alpha-store.example.com/api/v2/price'
        });
        assert.equal(endpointV2.version, 2);

        const activeList = await PostgresStaOperations.listActiveStoreEndpointConfigurations(
          client,
          TENANT_ALPHA,
          storeAlpha.id
        );
        assert.equal(activeList.length, 1);
        assert.equal(activeList[0].version, 2);
      }
    );

    // Tenant Beta cannot attach an endpoint to Alpha's store (composite FK + RLS)
    await assert.rejects(
      staService.runWithStaContext(
        {
          tenantId: TENANT_BETA,
          subject: 'api-server',
          operationClass: 'app_transaction',
          scopes: ['store:read', 'store:write']
        },
        signingActive,
        { requiredScope: 'store:write' },
        async (client) =>
          PostgresStaOperations.createStoreEndpointConfiguration(client, TENANT_BETA, {
            storeId: storeAlpha.id,
            operationType: 'health_check',
            httpMethod: 'GET',
            urlTemplate: 'https://evil.example.com/health'
          })
      ),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '23503'
    );

    // Decision E.2 soft delete on stores sets deleted_at without cascading audit loss
    const deletedStore = await staService.runApiOperationWithSta(
      {
        operation: 'stores.delete',
        callerApiScopes: ['write:stores'],
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        requiredStaScope: 'store:write'
      },
      signingActive,
      async (client) => PostgresStaOperations.softDeleteStore(client, TENANT_ALPHA, storeAlpha.id)
    );
    assert.equal(deletedStore, true);

    // System audit logs immutability + api_keys/audit_logs RLS
    await assert.rejects(
      staService.runWithStaContext(
        {
          tenantId: TENANT_ALPHA,
          subject: 'api-server',
          operationClass: 'app_transaction',
          scopes: ['audit:write']
        },
        signingActive,
        { requiredScope: 'audit:write' },
        async (client) => {
          await client.query(
            `INSERT INTO public.system_audit_logs (tenant_id, event_type, actor_role, worker_subject, payload)
             VALUES ($1::uuid, 'TEST_EVENT', 'syncpricer_app_user', 'api-server', '{}'::jsonb)`,
            [TENANT_ALPHA]
          );
          await client.query(`DELETE FROM public.system_audit_logs`);
        }
      ),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '42501'
    );

    // audit_logs requires audit:read; api_keys requires user:admin
    await staService.runWithStaContext(
      {
        tenantId: TENANT_ALPHA,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read']
      },
      signingActive,
      { requiredScope: 'product:read' },
      async (client) => {
        const keysRes = await client.query(`SELECT id FROM public.api_keys`);
        assert.equal(keysRes.rowCount, 0);
        const auditsRes = await client.query(`SELECT id FROM public.audit_logs`);
        assert.equal(auditsRes.rowCount, 0);
      }
    );
  });

  await t.test('7. Tests Decision L.1 governance approval, purge_tenant_data_atomic, is_legal_hold, pruneAbandonedTenantContexts & Decision E Audit Off', async () => {
    const prodRes = await dbAdminClient.query<{ id: string }>(
      `SELECT id FROM public.products WHERE tenant_id = $1::uuid AND sku = 'PG-SKU-1'`,
      [TENANT_ALPHA]
    );
    const productId = prodRes.rows[0].id;
    const oldDate = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();

    await dbAdminClient.query(
      `INSERT INTO public.price_history (tenant_id, product_id, old_price, new_price, is_legal_hold, changed_at)
       VALUES
         ($1::uuid, $2::uuid, 10.00, 12.00, false, $3::timestamptz),
         ($1::uuid, $2::uuid, 12.00, 15.00, true,  $3::timestamptz)`,
      [TENANT_ALPHA, productId, oldDate]
    );

    const purgeCutoff = new Date(Date.now() - 95 * 24 * 60 * 60 * 1000);

    // Operational class app_transaction claim with retention:purge or runtime mismatch rejected
    const retentionToken1 = issueStaToken(
      {
        tenantId: TENANT_ALPHA,
        subject: 'retention-worker',
        operationClass: 'retention_purge',
        scopes: ['retention:purge']
      },
      signingActive
    );
    const retentionClaim1 = await staService.consumeStaToken(retentionToken1, crypto.randomUUID());

    // ExecuteWithStaTransaction rejects retention_purge claims
    await assert.rejects(
      runtime.executeWithStaTransaction(retentionClaim1, 'retention:purge', async () => 'nope'),
      (err: any) => err instanceof StaSecurityError && err.code === 'STA_ROLE_OPERATION_MISMATCH'
    );

    // Without governance approval, purge_tenant_data_atomic fails with 42501 RETENTION_UNAUTHORIZED
    await assert.rejects(
      staService.purgeTenantDataAtomic(
        {
          ...retentionClaim1,
          authorizationSecret: Buffer.from(retentionClaim1.authorizationSecret)
        },
        purgeCutoff,
        500
      ),
      (err: any) => err instanceof StaSecurityError && err.sqlState === '42501'
    );

    // Authorize purge via Decision L.1 governance admin role member
    const govClient = new PgClient({
      host: '127.0.0.1',
      port: cluster.port,
      database: testDbName,
      user: govActorRole,
      password: govActorPassword
    });
    await govClient.connect();
    try {
      await govClient.query(`SELECT security_admin.set_retention_purge_authorization($1::uuid, true, $2::text)`, [
        TENANT_ALPHA,
        'dpo@alpha.example'
      ]);
    } finally {
      await govClient.end();
    }

    // Batch limit > 5000 rejected in TypeScript before DB call
    const retentionToken2 = issueStaToken(
      {
        tenantId: TENANT_ALPHA,
        subject: 'retention-worker',
        operationClass: 'retention_purge',
        scopes: ['retention:purge']
      },
      signingActive
    );
    const retentionClaim2 = await staService.consumeStaToken(retentionToken2, crypto.randomUUID());
    await assert.rejects(
      staService.purgeTenantDataAtomic(
        {
          ...retentionClaim2,
          authorizationSecret: Buffer.from(retentionClaim2.authorizationSecret)
        },
        purgeCutoff,
        5001
      ),
      (err: any) => err instanceof StaSecurityError && err.code === 'RETENTION_INVALID_BATCH_LIMIT'
    );

    // Approved purge deletes non-hold expired row while preserving is_legal_hold = true
    const purgeResult = await staService.purgeTenantDataAtomic(retentionClaim2, purgeCutoff, 500);
    assert.equal(purgeResult.purgedTenantId, TENANT_ALPHA);
    assert.equal(purgeResult.deletedHistory, 1);

    const remainingHold = await dbAdminClient.query<{ is_legal_hold: boolean }>(
      `SELECT is_legal_hold FROM public.price_history WHERE tenant_id = $1::uuid`,
      [TENANT_ALPHA]
    );
    assert.equal(remainingHold.rows.length, 1);
    assert.equal(remainingHold.rows[0].is_legal_hold, true);

    // Prune abandoned contexts RPC runs cleanly as syncpricer_retention_worker
    const prunedCount = await staService.pruneAbandonedTenantContexts();
    assert.ok(prunedCount >= 0);

    // Decision E Audit Off: syncpricer_audit_reader stays NOLOGIN with 0 grants and 0 policies
    const auditReaderRes = await dbAdminClient.query<{
      rolcanlogin: boolean;
      pol_count: string;
      tab_grants: string;
    }>(`
      SELECT
        (SELECT rolcanlogin FROM pg_roles WHERE rolname = 'syncpricer_audit_reader') AS rolcanlogin,
        (SELECT count(*) FROM pg_policies WHERE 'syncpricer_audit_reader'::name = ANY(roles))::text AS pol_count,
        (SELECT count(*) FROM information_schema.role_table_grants WHERE grantee = 'syncpricer_audit_reader')::text AS tab_grants
    `);
    assert.equal(auditReaderRes.rows[0].rolcanlogin, false);
    assert.equal(Number(auditReaderRes.rows[0].pol_count), 0);
    assert.equal(Number(auditReaderRes.rows[0].tab_grants), 0);
  });
});
