import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import pg from 'pg';
import {
  SyncPricerPgRuntime,
  StaDatabaseService,
  SyncPricerRepository,
  LeaseReaperService,
  StaSecurityError,
  StaleLeaseError,
  mapPgSecurityError,
  type ReapedLeaseSummary,
  type StaSigningKeyConfig
} from '../../../packages/database/src/index.ts';
import { ImportWorkerProcessor, isRetryableWorkerError } from '../../../workers/import-worker/src/index.ts';
import { SyncWorkerProcessor } from '../../../workers/sync-worker/src/index.ts';

const { Client: PgClient } = pg;

const STAGING_PORT_MAP: Record<'15' | '16' | '17' | '18', number> = {
  '15': 55431,
  '16': 55432,
  '17': 55433,
  '18': 55434
};

function resolveStagingCluster() {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  const requested = (process.env.SYNCPRICER_PG_TEST_VERSION || '15') as '15' | '16' | '17' | '18';
  if (!Object.prototype.hasOwnProperty.call(STAGING_PORT_MAP, requested)) {
    throw new Error(`Unsupported SYNCPRICER_PG_TEST_VERSION "${requested}"`);
  }
  const root = path.join(localAppData, 'syncpricer-pg-staging');
  const pgCtlPath = path.join(root, `pg${requested}`, 'pgsql', 'bin', 'pg_ctl.exe');
  const dataDir = path.join(root, 'data', `pg${requested}_staging`);
  const logFile = path.join(root, 'logs', `pg${requested}_issue_l.log`);
  const adminSecretPath = path.join(root, 'secrets', 'sp_staging_admin.pw');
  if (!fs.existsSync(pgCtlPath) || !fs.existsSync(dataDir) || !fs.existsSync(adminSecretPath)) {
    return null;
  }
  return { major: requested, port: STAGING_PORT_MAP[requested], pgCtlPath, dataDir, logFile, adminSecretPath };
}

function startClusterIfNeeded(spec: NonNullable<ReturnType<typeof resolveStagingCluster>>): boolean {
  try {
    execFileSync(spec.pgCtlPath, ['-D', spec.dataDir, 'status'], { stdio: 'ignore' });
    return false;
  } catch {
    const pidPath = path.join(spec.dataDir, 'postmaster.pid');
    if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
    fs.mkdirSync(path.dirname(spec.logFile), { recursive: true });
    execFileSync(spec.pgCtlPath, ['-D', spec.dataDir, '-l', spec.logFile, 'start'], { stdio: 'ignore' });
    return true;
  }
}

async function acquireStagingClusterLock(major: '15' | '16' | '17' | '18'): Promise<() => void> {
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

function runWorkerChild(
  scriptPath: string,
  env: Record<string, string>
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

const TENANT_ALPHA = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const TENANT_BETA = 'b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22';
const KEY_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('Issue L: PostgreSQL Multi-Process SKIP LOCKED, Lease Fencing & OS SIGKILL Reaper Suite', async (t) => {
  const cluster = resolveStagingCluster();
  if (!cluster) {
    t.skip('Local SyncPricer PostgreSQL staging cluster not provisioned on this host');
    return;
  }

  const releaseClusterLock = await acquireStagingClusterLock(cluster.major);
  let weStartedCluster = false;
  let runtime: SyncPricerPgRuntime | null = null;
  let adminDb: pg.Client | null = null;
  let postgresAdmin: pg.Client | null = null;

  const suffix = crypto.randomBytes(4).toString('hex');
  const testDbName = `sp_issue_l_${suffix}`;

  t.after(async () => {
    try {
      await runtime?.close().catch(() => {});
      await adminDb?.end().catch(() => {});
      if (postgresAdmin) {
        await postgresAdmin
          .query(
            `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
            [testDbName]
          )
          .catch(() => {});
        await postgresAdmin.query(`DROP DATABASE IF EXISTS "${testDbName}"`).catch(() => {});
        await postgresAdmin.end().catch(() => {});
      }
      if (weStartedCluster) {
        try {
          execFileSync(cluster.pgCtlPath, ['-D', cluster.dataDir, 'stop', '-m', 'fast'], { stdio: 'ignore' });
        } catch {}
      }
    } finally {
      releaseClusterLock();
    }
  });

  weStartedCluster = startClusterIfNeeded(cluster);
  const adminPassword = fs.readFileSync(cluster.adminSecretPath, 'utf8').trim();
  const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');
  const childScript = path.join(repoRoot, 'tests', 'fixtures', 'issue-l-worker-child.ts');

  const rolePasswords = {
    syncpricer_auth_service: crypto.randomBytes(16).toString('hex'),
    syncpricer_app_user: crypto.randomBytes(16).toString('hex'),
    syncpricer_retention_worker: crypto.randomBytes(16).toString('hex')
  };

  postgresAdmin = new PgClient({
    host: '127.0.0.1',
    port: cluster.port,
    database: 'postgres',
    user: 'sp_staging_admin',
    password: adminPassword
  });
  await postgresAdmin.connect();

  const staleDbs = await postgresAdmin.query<{ datname: string }>(
    `SELECT datname FROM pg_database WHERE datname LIKE 'sp_ts_sta_%' OR datname LIKE 'sp_issue_l_%'`
  );
  for (const d of staleDbs.rows) {
    await postgresAdmin
      .query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [
        d.datname
      ])
      .catch(() => {});
    await postgresAdmin.query(`DROP DATABASE IF EXISTS "${d.datname}"`).catch(() => {});
  }
  const staleRoles = await postgresAdmin.query<{ rolname: string }>(
    `SELECT rolname FROM pg_roles WHERE rolname LIKE 'sp_test_gov_admin_%'`
  );
  for (const r of staleRoles.rows) {
    await postgresAdmin.query(`DROP ROLE IF EXISTS "${r.rolname}"`).catch(() => {});
  }

  await postgresAdmin.query(`CREATE DATABASE "${testDbName}" OWNER sp_staging_admin`);

  adminDb = new PgClient({
    host: '127.0.0.1',
    port: cluster.port,
    database: testDbName,
    user: 'sp_staging_admin',
    password: adminPassword
  });
  await adminDb.connect();

  const schemaSql = fs.readFileSync(path.join(repoRoot, 'packages', 'database', 'src', 'schema.sql'), 'utf8');
  const mig004Sql = fs.readFileSync(
    path.join(repoRoot, 'packages', 'database', 'src', 'migrations', '004_phase_3_3_security_and_endpoints.sql'),
    'utf8'
  );
  const mig005Sql = fs.readFileSync(
    path.join(repoRoot, 'packages', 'database', 'src', 'migrations', '005_issue_l_worker_leases.sql'),
    'utf8'
  );

  await adminDb.query(schemaSql);
  await adminDb.query(mig004Sql);
  await adminDb.query(mig005Sql);

  for (const [roleName, pw] of Object.entries(rolePasswords)) {
    const esc = pw.replace(/'/g, "''");
    await adminDb.query(`ALTER ROLE ${roleName} WITH PASSWORD '${esc}'`);
  }

  await adminDb.query(
    `INSERT INTO security_admin.sta_signing_keys (key_id, key_secret, status)
     VALUES ('k2026_01', decode('${KEY_HEX}', 'hex'), 'active')`
  );
  await adminDb.query(
    `INSERT INTO public.tenants (id, slug, name, company_email) VALUES
      ($1::uuid, 'issuel-alpha', 'IssueL Alpha', 'alpha@issuel.ex'),
      ($2::uuid, 'issuel-beta', 'IssueL Beta', 'beta@issuel.ex')`,
    [TENANT_ALPHA, TENANT_BETA]
  );

  const storeAlpha = (
    await adminDb.query<{ id: string }>(
      `INSERT INTO public.stores (tenant_id, platform, name, url) VALUES ($1::uuid, 'shopify', 'Alpha Store', 'https://alpha-l.myshopify.com') RETURNING id`,
      [TENANT_ALPHA]
    )
  ).rows[0].id;
  const storeBeta = (
    await adminDb.query<{ id: string }>(
      `INSERT INTO public.stores (tenant_id, platform, name, url) VALUES ($1::uuid, 'woocommerce', 'Beta Store', 'https://beta-l.example.com') RETURNING id`,
      [TENANT_BETA]
    )
  ).rows[0].id;

  const poolErrors: Array<{ role: string; code: string }> = [];
  runtime = new SyncPricerPgRuntime({
    poolMode: 'transaction',
    authService: {
      host: '127.0.0.1',
      port: cluster.port,
      database: testDbName,
      user: 'syncpricer_auth_service',
      password: rolePasswords.syncpricer_auth_service,
      max: 2
    },
    appUser: {
      host: '127.0.0.1',
      port: cluster.port,
      database: testDbName,
      user: 'syncpricer_app_user',
      password: rolePasswords.syncpricer_app_user,
      max: 3
    },
    retentionWorker: {
      host: '127.0.0.1',
      port: cluster.port,
      database: testDbName,
      user: 'syncpricer_retention_worker',
      password: rolePasswords.syncpricer_retention_worker,
      max: 1
    },
    onPoolError: (role, err) => poolErrors.push({ role, code: err.code })
  });
  await runtime.assertSafeClusterAndRoles();

  const sta = new StaDatabaseService(runtime);
  const signingConfig: StaSigningKeyConfig = {
    keyId: 'k2026_01',
    keySecret: KEY_HEX,
    cluster: 'sp-db-cluster-primary',
    database: testDbName
  };

  await t.test('1-3. Six independent worker OS processes race for 50 pending jobs with zero duplicates and distinct fencing tokens', async () => {
    // Seed 50 pending sync_jobs across Alpha and Beta (25 each)
    for (const [tid, sid, prefix] of [
      [TENANT_ALPHA, storeAlpha, 'alpha-race'],
      [TENANT_BETA, storeBeta, 'beta-race']
    ] as const) {
      await sta.runWithStaContext(
        { tenantId: tid, subject: 'seeder', operationClass: 'background_job', scopes: ['job:manage', 'job:read'] },
        signingConfig,
        { requiredScope: 'job:manage' },
        async (client) => {
          for (let i = 0; i < 25; i++) {
            await client.query(
              `INSERT INTO public.sync_jobs (tenant_id, store_id, idempotency_key, payload)
               VALUES ($1::uuid, $2::uuid, $3::text, '{}'::jsonb)`,
              [tid, sid, `${prefix}-${i}`]
            );
          }
        }
      );
    }

    const workers = Array.from({ length: 6 }, (_, idx) =>
      runWorkerChild(childScript, {
        ISSUE_L_CHILD_MODE: 'claim-race',
        ISSUE_L_PG_HOST: '127.0.0.1',
        ISSUE_L_PG_PORT: String(cluster.port),
        ISSUE_L_PG_DB: testDbName,
        ISSUE_L_APP_PW: rolePasswords.syncpricer_app_user,
        ISSUE_L_WORKER_ID: `race-worker-${idx + 1}`
      })
    );

    const results = await Promise.all(workers);
    const seenJobIds = new Set<string>();
    const seenTokens = new Set<string>();
    const perWorkerCounts: number[] = [];

    for (const res of results) {
      assert.equal(res.code, 0, `Worker exited non-zero: ${res.stderr}`);
      const parsed = JSON.parse(res.stdout.trim()) as {
        claimed: Array<{ jobId: string; leaseToken: string; tenantId: string; attemptCount: number }>;
      };
      perWorkerCounts.push(parsed.claimed.length);
      for (const c of parsed.claimed) {
        assert.equal(seenJobIds.has(c.jobId), false, `Duplicate claim detected for job ${c.jobId}`);
        seenJobIds.add(c.jobId);
        seenTokens.add(c.leaseToken);
        assert.equal(c.attemptCount, 1);
      }
    }

    assert.equal(seenJobIds.size, 50);
    assert.equal(seenTokens.size, 50);
    assert.equal(
      perWorkerCounts.reduce((a, b) => a + b, 0),
      50
    );

    // Clean up race jobs before subsequent tests
    for (const tid of [TENANT_ALPHA, TENANT_BETA]) {
      for (const res of results) {
        const parsed = JSON.parse(res.stdout.trim());
        for (const c of parsed.claimed.filter((x: any) => x.tenantId === tid)) {
          await sta.failJob(
            {
              jobType: 'sync',
              jobId: c.jobId,
              tenantId: tid,
              leaseToken: c.leaseToken,
              subject: 'cleanup',
              errorMessage: 'cleanup',
              retryable: false
            },
            signingConfig
          );
        }
      }
    }
  });

  await t.test('4-6 & 15. Lease expiry/reclamation, stale completion & heartbeat rejection, and cross-tenant isolation', async () => {
    const jobRes = await sta.runWithStaContext(
      { tenantId: TENANT_ALPHA, subject: 'api', operationClass: 'background_job', scopes: ['job:manage', 'job:read'] },
      signingConfig,
      { requiredScope: 'job:manage' },
      async (client) =>
        client.query<{ id: string }>(
          `INSERT INTO public.sync_jobs (tenant_id, store_id, idempotency_key, payload)
           VALUES ($1::uuid, $2::uuid, 'lease-fencing-1', '{}'::jsonb) RETURNING id`,
          [TENANT_ALPHA, storeAlpha]
        )
    );
    const jobId = jobRes.rows[0].id;

    // Worker A claims with 5s lease
    const claimA = await sta.claimNextJob({ jobType: 'sync', workerId: 'worker-A', leaseSeconds: 5 });
    assert.ok(claimA);
    assert.equal(claimA.jobId, jobId);

    const startedA = await sta.startJob(
      { jobType: 'sync', jobId, tenantId: TENANT_ALPHA, leaseToken: claimA.leaseToken, subject: 'worker-A' },
      signingConfig
    );
    assert.equal(startedA, true);

    // Wait past 5s lease expiry
    await new Promise((r) => setTimeout(r, 5300));

    // Stale heartbeat and stale completion rejected EVEN BEFORE reaper runs
    const staleHb = await sta.heartbeatJobLease(
      { jobType: 'sync', jobId, tenantId: TENANT_ALPHA, leaseToken: claimA.leaseToken, subject: 'worker-A', leaseSeconds: 30 },
      signingConfig
    );
    assert.equal(staleHb.renewed, false);
    assert.equal(staleHb.leaseExpiresAt, null);

    await assert.rejects(
      sta.completeJob(
        { jobType: 'sync', jobId, tenantId: TENANT_ALPHA, leaseToken: claimA.leaseToken, subject: 'worker-A', throwOnStale: true },
        signingConfig
      ),
      StaleLeaseError
    );

    // Beta STA context cannot start or steal Alpha's job even with A's leaseToken
    await assert.rejects(
      sta.startJob(
        { jobType: 'sync', jobId, tenantId: TENANT_BETA, leaseToken: claimA.leaseToken, subject: 'evil-beta' },
        signingConfig
      ).then((ok) => {
        if (!ok) throw new StaSecurityError('CROSS_TENANT_LEASE_DENIED', 'Beta could not access Alpha job');
      }),
      (e: any) => e instanceof StaSecurityError
    );

    // Reaper reclaims job; Worker B claims with new fencing token & completes
    const reaper = new LeaseReaperService(sta, { reaperId: 'reaper-main', pruneAbandonedContexts: false });
    const reaped = await reaper.runOnce();
    assert.ok(reaped.reapedLeases.some((r) => r.jobId === jobId && r.outcome === 'REAPED'));

    const claimB = await sta.claimNextJob({ jobType: 'sync', workerId: 'worker-B', leaseSeconds: 60 });
    assert.ok(claimB);
    assert.equal(claimB.jobId, jobId);
    assert.notEqual(claimB.leaseToken, claimA.leaseToken);
    assert.equal(claimB.attemptCount, 2);

    assert.equal(
      await sta.startJob(
        { jobType: 'sync', jobId, tenantId: TENANT_ALPHA, leaseToken: claimB.leaseToken, subject: 'worker-B' },
        signingConfig
      ),
      true
    );
    assert.equal(
      await sta.completeJob(
        { jobType: 'sync', jobId, tenantId: TENANT_ALPHA, leaseToken: claimB.leaseToken, subject: 'worker-B' },
        signingConfig
      ),
      true
    );

    // Worker A stale completion still fails after Worker B succeeded
    await assert.rejects(
      sta.completeJob(
        { jobType: 'sync', jobId, tenantId: TENANT_ALPHA, leaseToken: claimA.leaseToken, subject: 'worker-A', throwOnStale: true },
        signingConfig
      ),
      StaleLeaseError
    );
  });

  await t.test('7-8. OS SIGKILL mid-RUNNING sync job recovers cleanly and resumes from durable chunk checkpoints', async () => {
    const items = [
      { sku: 'SIG-1', name: 'P1', retailPrice: 10, stockQuantity: 5, stockStatus: 'in_stock' },
      { sku: 'SIG-2', name: 'P2', retailPrice: 20, stockQuantity: 5, stockStatus: 'in_stock' },
      { sku: 'SIG-3', name: 'P3', retailPrice: 30, stockQuantity: 5, stockStatus: 'in_stock' },
      { sku: 'SIG-4', name: 'P4', retailPrice: 40, stockQuantity: 5, stockStatus: 'in_stock' }
    ];

    const jobId = (
      await sta.runWithStaContext(
        { tenantId: TENANT_ALPHA, subject: 'api', operationClass: 'background_job', scopes: ['job:manage', 'job:read'] },
        signingConfig,
        { requiredScope: 'job:manage' },
        async (client) =>
          client.query<{ id: string }>(
            `INSERT INTO public.sync_jobs (tenant_id, store_id, idempotency_key, payload)
             VALUES ($1::uuid, $2::uuid, 'sigkill-sync-job', $3::jsonb) RETURNING id`,
            [TENANT_ALPHA, storeAlpha, JSON.stringify({ productPayloads: items })]
          )
      )
    ).rows[0].id;

    // Spawn worker OS process that executes chunk 0 (persists DB checkpoint), starts chunk 1, then signals READY_FOR_SIGKILL
    const child = spawn(process.execPath, [childScript], {
      env: {
        ...process.env,
        ISSUE_L_CHILD_MODE: 'sigkill-sync',
        ISSUE_L_PG_HOST: '127.0.0.1',
        ISSUE_L_PG_PORT: String(cluster.port),
        ISSUE_L_PG_DB: testDbName,
        ISSUE_L_APP_PW: rolePasswords.syncpricer_app_user,
        ISSUE_L_AUTH_PW: rolePasswords.syncpricer_auth_service,
        ISSUE_L_STA_KEY_HEX: KEY_HEX,
        ISSUE_L_WORKER_ID: 'sigkill-victim'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for READY_FOR_SIGKILL')), 15_000);
      let buf = '';
      child.stdout.on('data', (chunk) => {
        buf += chunk.toString();
        for (const line of buf.split(/\r?\n/)) {
          if (line.includes('READY_FOR_SIGKILL')) {
            clearTimeout(timeout);
            resolve();
            return;
          }
        }
      });
      child.on('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error(`Child exited early with ${code}`));
      });
    });

    // Terminate worker immediately via OS SIGKILL without graceful shutdown
    const killed = child.kill('SIGKILL');
    assert.equal(killed, true);
    await new Promise<void>((resolve) => child.once('exit', () => resolve()));

    // Verify chunk 0 checkpoint persisted while job remains RUNNING
    const preReapRow = await adminDb.query<{ status: string; chunks: string }>(
      `SELECT sy.status, (SELECT count(*)::text FROM public.sync_job_chunks c WHERE c.sync_job_id = sy.id AND c.status = 'SUCCEEDED') AS chunks
       FROM public.sync_jobs sy WHERE sy.id = $1::uuid`,
      [jobId]
    );
    assert.equal(preReapRow.rows[0].status, 'RUNNING');
    assert.equal(Number(preReapRow.rows[0].chunks), 1);

    // Wait for 5s lease to expire, then run reaper
    await new Promise((r) => setTimeout(r, 5300));
    const reaper = new LeaseReaperService(sta, { reaperId: 'sigkill-reaper', pruneAbandonedContexts: false });
    const reaped = await reaper.runOnce();
    assert.ok(reaped.reapedLeases.some((r) => r.jobId === jobId && r.outcome === 'REAPED'));

    // Replacement worker claims reaped job and skips already-completed chunk 0!
    const dispatchedChunks: number[] = [];
    const replacementProcessor = new SyncWorkerProcessor(new SyncPricerRepository(), {
      chunkSize: 2,
      durable: { staService: sta, signingConfig, workerId: 'replacement-worker', leaseSeconds: 30 },
      chunkDispatcher: async ({ chunkIndex, items: chItems }) => {
        dispatchedChunks.push(chunkIndex);
        return { syncedCount: chItems.length, failedCount: 0 };
      }
    });

    const recoveredResult = await replacementProcessor.claimAndProcessNext({ tenantId: TENANT_ALPHA });
    assert.ok(recoveredResult);
    assert.equal(recoveredResult.jobId, jobId);
    assert.equal(recoveredResult.success, true);
    assert.equal(recoveredResult.processedCount, 4);
    assert.deepEqual(dispatchedChunks, [1], 'Replacement worker must skip durable chunk 0 checkpoint and dispatch only chunk 1');
  });

  await t.test('9-11. Four concurrent reaper OS processes reap expired leases without double-reap, dead-lettering exhausted jobs with audit trail', async () => {
    const expiredRetryableIds: string[] = [];
    const exhaustedIds: string[] = [];

    for (let i = 0; i < 10; i++) {
      const r1 = await sta.runWithStaContext(
        { tenantId: TENANT_ALPHA, subject: 'api', operationClass: 'background_job', scopes: ['job:manage', 'job:read'] },
        signingConfig,
        { requiredScope: 'job:manage' },
        async (client) =>
          client.query<{ id: string }>(
            `INSERT INTO public.scrape_jobs (tenant_id, idempotency_key, max_attempts)
             VALUES ($1::uuid, $2::text, 3) RETURNING id`,
            [TENANT_ALPHA, `reap-retry-${i}`]
          )
      );
      expiredRetryableIds.push(r1.rows[0].id);

      const r2 = await sta.runWithStaContext(
        { tenantId: TENANT_BETA, subject: 'api', operationClass: 'background_job', scopes: ['job:manage', 'job:read'] },
        signingConfig,
        { requiredScope: 'job:manage' },
        async (client) =>
          client.query<{ id: string }>(
            `INSERT INTO public.scrape_jobs (tenant_id, idempotency_key, max_attempts)
             VALUES ($1::uuid, $2::text, 1) RETURNING id`,
            [TENANT_BETA, `reap-dlq-${i}`]
          )
      );
      exhaustedIds.push(r2.rows[0].id);
    }

    // Claim all 20 scrape jobs with 5s lease
    for (let i = 0; i < 20; i++) {
      const c = await sta.claimNextJob({ jobType: 'scrape', workerId: `crashed-scrape-${i}`, leaseSeconds: 5 });
      assert.ok(c);
    }

    // Wait past 5s lease expiration
    await new Promise((r) => setTimeout(r, 5300));

    // Close parent's retentionWorker slot temporarily OR note parent uses 1 + 4 child reapers * 1 = 5 <= CONNECTION LIMIT 5!
    const reaperWorkers = Array.from({ length: 4 }, (_, idx) =>
      runWorkerChild(childScript, {
        ISSUE_L_CHILD_MODE: 'reaper',
        ISSUE_L_PG_HOST: '127.0.0.1',
        ISSUE_L_PG_PORT: String(cluster.port),
        ISSUE_L_PG_DB: testDbName,
        ISSUE_L_RET_PW: rolePasswords.syncpricer_retention_worker,
        ISSUE_L_WORKER_ID: `concurrent-reaper-${idx + 1}`
      })
    );

    const reaperOutputs = await Promise.all(reaperWorkers);
    const reapedIds = new Map<string, ReapedLeaseSummary>();

    for (const out of reaperOutputs) {
      assert.equal(out.code, 0, `Reaper child failed: ${out.stderr}`);
      const parsed = JSON.parse(out.stdout.trim()) as { reapedLeases: ReapedLeaseSummary[] };
      for (const item of parsed.reapedLeases) {
        assert.equal(reapedIds.has(item.jobId), false, `Job ${item.jobId} was double-reaped across concurrent reapers`);
        reapedIds.set(item.jobId, item);
      }
    }

    assert.equal(reapedIds.size, 20);
    for (const id of expiredRetryableIds) {
      assert.equal(reapedIds.get(id)?.outcome, 'REAPED');
      assert.equal(reapedIds.get(id)?.attemptCount, 1);
    }
    for (const id of exhaustedIds) {
      assert.equal(reapedIds.get(id)?.outcome, 'DEAD_LETTERED');
      assert.equal(reapedIds.get(id)?.attemptCount, 1);
    }

    const auditRows = await adminDb.query<{ event_type: string; c: string }>(
      `SELECT event_type, count(*)::text AS c
       FROM public.system_audit_logs
       WHERE event_type IN ('JOB_LEASE_REAPED', 'JOB_DEAD_LETTERED')
       GROUP BY event_type`
    );
    const counts = Object.fromEntries(auditRows.rows.map((r) => [r.event_type, Number(r.c)]));
    assert.ok(counts['JOB_LEASE_REAPED'] >= 10);
    assert.equal(counts['JOB_DEAD_LETTERED'], 10);

    // Also verify ImportWorkerProcessor.claimAndProcessNext + durable refusal of legacy memory mode + permanent non-retryable fail
    const csvBase64 = Buffer.from('SKU,Name,Retail Price,Stock Quantity\nIMP-L-1,Import L Item,19.99,15\n', 'utf8').toString('base64');
    const batchId = (
      await sta.runWithStaContext(
        { tenantId: TENANT_ALPHA, subject: 'api', operationClass: 'app_transaction', scopes: ['job:manage', 'job:read'] },
        signingConfig,
        { requiredScope: 'job:manage' },
        async (client) => {
          const ins = await client.query<{ id: string }>(
            `INSERT INTO public.import_batches (tenant_id, filename, file_format, file_size_bytes, import_mode, idempotency_key)
             VALUES ($1::uuid, 'issue-l.csv', 'csv', 64, 'all'::public.import_mode, 'imp-batch-l-1') RETURNING id`,
            [TENANT_ALPHA]
          );
          await client.query(`UPDATE public.import_batches SET lease_status = 'PENDING' WHERE id = $1::uuid`, [ins.rows[0].id]);
          return ins;
        }
      )
    ).rows[0].id;

    const importProc = new ImportWorkerProcessor(new SyncPricerRepository(), {
      durable: { staService: sta, signingConfig, workerId: 'imp-worker-1', leaseSeconds: 30 }
    });
    const impRes = await importProc.claimAndProcessNext(async () => ({
      batchId,
      fileBufferBase64: csvBase64,
      filename: 'issue-l.csv',
      importMode: 'all'
    }));
    assert.ok(impRes);
    assert.equal(impRes.jobId, batchId);
    assert.equal(impRes.processedCount, 1);

    const impRow = await adminDb.query<{ status: string; lease_status: string }>(
      `SELECT status::text, lease_status FROM public.import_batches WHERE id = $1::uuid`,
      [batchId]
    );
    assert.equal(impRow.rows[0].status, 'analysed');
    assert.equal(impRow.rows[0].lease_status, 'SUCCEEDED');

    await assert.rejects(
      importProc.process({
        jobId: 'bad',
        tenantId: TENANT_ALPHA,
        batchId: 'bad',
        fileBufferBase64: '',
        filename: 'a.csv',
        fileFormat: 'csv',
        importMode: 'all'
      }),
      (e: any) => e instanceof StaSecurityError && e.code === 'MEMORY_LOCK_PROHIBITED_IN_DURABLE_MODE'
    );
    assert.equal(isRetryableWorkerError(new Error('Invalid CSV validation error')), false);
    assert.equal(isRetryableWorkerError(Object.assign(new Error('deadlock detected'), { code: '40P01' })), true);
  });

  await t.test('12-14. Handles deadlock (40P01) retry with fresh STA tokens and pg_terminate_backend connection eviction', async () => {
    const claimsSeen: string[] = [];
    const retryResult = await sta.runWithStaContextRetry(
      { tenantId: TENANT_ALPHA, subject: 'retry-test', operationClass: 'background_job', scopes: ['job:manage', 'job:read'] },
      signingConfig,
      { requiredScope: 'job:manage', retry: { maxAttempts: 3, baseDelayMs: 5 } },
      async (_client, claim) => {
        claimsSeen.push(claim.claimId);
        if (claimsSeen.length === 1) {
          throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
        }
        return 'ok';
      }
    );
    assert.equal(retryResult, 'ok');
    assert.equal(claimsSeen.length, 2);
    assert.notEqual(claimsSeen[0], claimsSeen[1]);

    // Checked-out backend termination evicts socket via client.release(err) cleanly
    const pidBefore = await runtime.withRoleClient('syncpricer_app_user', async (c) => (await c.query<{ p: number }>('SELECT pg_backend_pid() AS p')).rows[0].p);
    await assert.rejects(
      runtime.withRoleClient('syncpricer_app_user', async (c) => {
        await adminDb.query('SELECT pg_terminate_backend($1)', [pidBefore]);
        await new Promise((r) => setTimeout(r, 50));
      }),
      (e: any) => e instanceof StaSecurityError && e.isConnectionError === true
    );
    const pidAfter = await runtime.withRoleClient('syncpricer_app_user', async (c) => (await c.query<{ p: number }>('SELECT pg_backend_pid() AS p')).rows[0].p);
    assert.notEqual(pidAfter, pidBefore);
    assert.ok(poolErrors.some((e) => e.role === 'syncpricer_app_user'));
    assert.equal(mapPgSecurityError(Object.assign(new Error('too many connections'), { code: '53300' })).isConnectionError, true);
  });
});
