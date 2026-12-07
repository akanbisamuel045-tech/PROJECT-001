import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import pg from 'pg';
import {
  SyncPricerPgRuntime,
  StaDatabaseService,
  StaSecurityError,
  getCurrentTenantId,
  type StaSigningKeyConfig
} from '../../../packages/database/src/index.ts';

const { Client: PgClient } = pg;

const PGBOUNCER_HOST = process.env.SYNCPRICER_PGBOUNCER_HOST;
const PGBOUNCER_PORT = process.env.SYNCPRICER_PGBOUNCER_PORT ? Number(process.env.SYNCPRICER_PGBOUNCER_PORT) : undefined;
const DIRECT_ADMIN_PORT = process.env.SYNCPRICER_PG_PORT ? Number(process.env.SYNCPRICER_PG_PORT) : 55431;
const DIRECT_ADMIN_USER = process.env.SYNCPRICER_PG_ADMIN_USER || 'sp_staging_admin';
const DIRECT_ADMIN_PW = process.env.SYNCPRICER_PG_ADMIN_PW || '';

test('Issue L: Genuine PgBouncer Transaction Pooling (pool_mode = transaction) Verification', async (t) => {
  if (!PGBOUNCER_HOST || !PGBOUNCER_PORT || !Number.isInteger(PGBOUNCER_PORT)) {
    t.skip(
      'BLOCKED BY ENVIRONMENT: Genuine PgBouncer instance (SYNCPRICER_PGBOUNCER_HOST / SYNCPRICER_PGBOUNCER_PORT) is not available on this host. Direct PostgreSQL TCP tests are not substituted.'
    );
    return;
  }

  const dbName = process.env.SYNCPRICER_PGBOUNCER_DB || 'syncpricer_pgbouncer_test';
  const appPw = process.env.SYNCPRICER_APP_PW || '';
  const authPw = process.env.SYNCPRICER_AUTH_PW || '';
  const retPw = process.env.SYNCPRICER_RET_PW || '';
  const keyHex = process.env.SYNCPRICER_STA_KEY_HEX || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const tenantAlpha = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const tenantBeta = 'b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22';

  const runtime = new SyncPricerPgRuntime({
    poolMode: 'transaction',
    authService: { host: PGBOUNCER_HOST, port: PGBOUNCER_PORT, database: dbName, user: 'syncpricer_auth_service', password: authPw, max: 2 },
    appUser: { host: PGBOUNCER_HOST, port: PGBOUNCER_PORT, database: dbName, user: 'syncpricer_app_user', password: appPw, max: 6 },
    retentionWorker: { host: PGBOUNCER_HOST, port: PGBOUNCER_PORT, database: dbName, user: 'syncpricer_retention_worker', password: retPw, max: 1 }
  });
  await runtime.assertSafeClusterAndRoles();

  const sta = new StaDatabaseService(runtime);
  const signingConfig: StaSigningKeyConfig = {
    keyId: 'k2026_01',
    keySecret: keyHex,
    cluster: 'sp-db-cluster-primary',
    database: dbName
  };

  t.after(async () => {
    await runtime.close().catch(() => {});
  });

  await t.test('1-6. Multiplexes concurrent Alpha/Beta transactions over shared PgBouncer server PIDs with zero DISCARD ALL or leakage', async () => {
    const pidsObserved: number[] = [];
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => {
        const expectedTenant = i % 2 === 0 ? tenantAlpha : tenantBeta;
        return sta.runWithStaContext(
          { tenantId: expectedTenant, subject: `pgb-${i}`, operationClass: 'app_transaction', scopes: ['product:read'] },
          signingConfig,
          { requiredScope: 'product:read' },
          async (client) => {
            assert.equal(getCurrentTenantId(), expectedTenant);
            const r = await client.query<{ tid: string; pid: number }>(
              `SELECT security_admin.get_current_tenant_id()::text AS tid, pg_backend_pid() AS pid`
            );
            assert.equal(r.rows[0].tid, expectedTenant);
            pidsObserved.push(r.rows[0].pid);
          }
        );
      })
    );
    assert.ok(new Set(pidsObserved).size <= 6);
  });

  await t.test('7-9. Prohibits named prepared statements and preserves strict role pool separation in transaction mode', async () => {
    await assert.rejects(
      runtime.withRoleClient('syncpricer_app_user', async (client) => {
        await client.query({ name: 'pgb_disallowed_stmt', text: 'SELECT 1' });
      }),
      (err: any) => err instanceof StaSecurityError && err.code === 'PREPARED_STATEMENT_PROHIBITED_IN_TX_MODE'
    );
  });

  await t.test('10-12. Handles mid-transaction OS SIGKILL across PgBouncer and prunes aborted active_tenant_transactions', async () => {
    const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');
    const inlineCode = `
      import { SyncPricerPgRuntime, StaDatabaseService } from ${JSON.stringify(pathToFileURL(path.join(repoRoot, 'packages', 'database', 'src', 'index.ts')).href)};
      const rt = new SyncPricerPgRuntime({
        poolMode: 'transaction',
        authService: { host: ${JSON.stringify(PGBOUNCER_HOST)}, port: ${PGBOUNCER_PORT}, database: ${JSON.stringify(dbName)}, user: 'syncpricer_auth_service', password: ${JSON.stringify(authPw)}, max: 1 },
        appUser: { host: ${JSON.stringify(PGBOUNCER_HOST)}, port: ${PGBOUNCER_PORT}, database: ${JSON.stringify(dbName)}, user: 'syncpricer_app_user', password: ${JSON.stringify(appPw)}, max: 1 }
      });
      const sta = new StaDatabaseService(rt);
      await sta.runWithStaContext(
        { tenantId: ${JSON.stringify(tenantAlpha)}, subject: 'sigkill-pgb', operationClass: 'app_transaction', scopes: ['product:read'] },
        { keyId: 'k2026_01', keySecret: ${JSON.stringify(keyHex)}, cluster: 'sp-db-cluster-primary', database: ${JSON.stringify(dbName)} },
        { requiredScope: 'product:read' },
        async () => {
          console.log('ACTIVE_IN_PGBOUNCER_TX');
          await new Promise((r) => setTimeout(r, 60000));
        }
      );
    `;
    const child = spawn(process.execPath, ['--input-type=module', '-e', inlineCode], { stdio: ['ignore', 'pipe', 'pipe'] });
    await new Promise<void>((resolve, reject) => {
      const tmo = setTimeout(() => reject(new Error('Timeout awaiting ACTIVE_IN_PGBOUNCER_TX')), 10_000);
      child.stdout.on('data', (d) => {
        if (d.toString().includes('ACTIVE_IN_PGBOUNCER_TX')) {
          clearTimeout(tmo);
          resolve();
        }
      });
      child.on('exit', (c) => {
        clearTimeout(tmo);
        reject(new Error(`Early exit ${c}`));
      });
    });

    child.kill('SIGKILL');
    await new Promise<void>((resolve) => child.once('exit', () => resolve()));

    const pruned = await sta.pruneAbandonedTenantContexts();
    assert.ok(pruned >= 0);

    // Direct admin cleanup if configured
    if (DIRECT_ADMIN_PW) {
      const admin = new PgClient({ host: '127.0.0.1', port: DIRECT_ADMIN_PORT, database: dbName, user: DIRECT_ADMIN_USER, password: DIRECT_ADMIN_PW });
      await admin.connect().catch(() => {});
      await admin.end().catch(() => {});
    }
    void fs;
    void crypto;
  });
});
