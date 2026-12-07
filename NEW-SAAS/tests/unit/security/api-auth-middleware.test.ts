import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import type { ApiRequest } from '../../../apps/api/src/types.ts';
import { SyncPricerRepository, runWithTenant, type ApiKey } from '../../../packages/database/src/index.ts';
import { ApiAuthenticator } from '../../../apps/api/src/middleware/auth.ts';
import { ApiRouter } from '../../../apps/api/src/router.ts';
import { createApiServer } from '../../../apps/api/src/server.ts';

function encodeBase64Url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

function makeFakeAuthenticator(apiKeyRecord: ApiKey | null): ApiAuthenticator {
  const fakeRepo = {
    async getApiKeyByHash() {
      return apiKeyRecord;
    }
  } as unknown as SyncPricerRepository;
  return new ApiAuthenticator(fakeRepo);
}

test('Hardened API Authentication Middleware & Route Scope Enforcement Tests', async (t) => {
  const repo = new SyncPricerRepository();

  const tenant = await repo.createTenant({
    slug: 'sec-auth-tenant',
    name: 'Auth Security Tenant',
    company_email: 'owner@authsec.example'
  });

  let readProductsKey = '';
  let readProductsRecord!: ApiKey;
  let writeStoresKey = '';
  let writeProductsKey = '';
  let auditKey = '';
  let adminKey = '';
  let revokedKey = '';
  let expiredKey = '';

  await runWithTenant({ tenantId: tenant.id }, async () => {
    const rp = await repo.createApiKey({
      name: 'Read Products Only',
      scopes: ['read:products'],
      created_by: 'owner@authsec.example'
    });
    readProductsKey = rp.secretKey;
    readProductsRecord = rp.apiKey;

    writeStoresKey = (
      await repo.createApiKey({
        name: 'Store Writer Only',
        scopes: ['read:stores', 'write:stores'],
        created_by: 'owner@authsec.example'
      })
    ).secretKey;

    writeProductsKey = (
      await repo.createApiKey({
        name: 'Product Writer',
        scopes: ['read:products', 'write:products'],
        created_by: 'owner@authsec.example'
      })
    ).secretKey;

    auditKey = (
      await repo.createApiKey({
        name: 'Audit Reader',
        scopes: ['read:audit_logs'],
        created_by: 'owner@authsec.example'
      })
    ).secretKey;

    adminKey = (
      await repo.createApiKey({
        name: 'API Key Admin',
        scopes: ['admin:api_keys'],
        created_by: 'owner@authsec.example'
      })
    ).secretKey;

    const rev = await repo.createApiKey({
      name: 'Revoked Key',
      scopes: ['read:products'],
      created_by: 'owner@authsec.example'
    });
    revokedKey = rev.secretKey;
    await repo.revokeApiKey(rev.apiKey.id, 'Security test revocation', 'owner@authsec.example');

    const exp = await repo.createApiKey({
      name: 'Expired Key',
      scopes: ['read:products'],
      created_by: 'owner@authsec.example',
      expires_at: new Date(Date.now() - 60_000)
    });
    expiredKey = exp.secretKey;
  });

  const authenticator = new ApiAuthenticator(repo);

  await t.test('1. Rejects unsigned/unverified base64url JWT Bearer tokens fail-closed', async () => {
    const forgedJwt = [
      encodeBase64Url({ alg: 'none', typ: 'JWT' }),
      encodeBase64Url({ tenant_id: tenant.id, scopes: ['admin:api_keys', 'write:products'], sub: 'attacker' }),
      'forged-signature'
    ].join('.');

    const ctx = await authenticator.authenticate({
      headers: { authorization: `Bearer ${forgedJwt}` }
    } as ApiRequest);

    assert.equal(ctx, null);
  });

  await t.test('2. Removes admin wildcard bypass and default scope fallback in ApiAuthenticator.hasScope', () => {
    assert.equal(ApiAuthenticator.hasScope(['admin' as any], 'read:products'), false);
    assert.equal(ApiAuthenticator.hasScope(['read:stores'], 'admin:api_keys'), false);
    assert.equal(ApiAuthenticator.hasScope(['read:products'], 'read:products'), true);
    assert.equal(ApiAuthenticator.hasScope([], 'read:products'), false);
  });

  await t.test('3. Rejects revoked, expired, inactive, empty-scope, missing-tenant, and admin-tainted API keys', async () => {
    assert.equal(
      await authenticator.authenticate({ headers: { authorization: `Bearer ${revokedKey}` } } as ApiRequest),
      null
    );
    assert.equal(
      await authenticator.authenticate({ headers: { authorization: `Bearer ${expiredKey}` } } as ApiRequest),
      null
    );

    const inactiveAuth = makeFakeAuthenticator({ ...readProductsRecord, is_active: false });
    assert.equal(
      await inactiveAuth.authenticate({ headers: { authorization: `Bearer ${readProductsKey}` } } as ApiRequest),
      null
    );

    const revokedFieldAuth = makeFakeAuthenticator({ ...readProductsRecord, revoked_at: new Date() });
    assert.equal(
      await revokedFieldAuth.authenticate({ headers: { authorization: `Bearer ${readProductsKey}` } } as ApiRequest),
      null
    );

    const expiredFieldAuth = makeFakeAuthenticator({
      ...readProductsRecord,
      expires_at: new Date(Date.now() - 10_000)
    });
    assert.equal(
      await expiredFieldAuth.authenticate({ headers: { authorization: `Bearer ${readProductsKey}` } } as ApiRequest),
      null
    );

    const noTenantAuth = makeFakeAuthenticator({ ...readProductsRecord, tenant_id: '' });
    assert.equal(
      await noTenantAuth.authenticate({ headers: { authorization: `Bearer ${readProductsKey}` } } as ApiRequest),
      null
    );

    const emptyScopesAuth = makeFakeAuthenticator({ ...readProductsRecord, scopes: [] });
    assert.equal(
      await emptyScopesAuth.authenticate({ headers: { authorization: `Bearer ${readProductsKey}` } } as ApiRequest),
      null
    );

    let wildcardKeySecret = '';
    await runWithTenant({ tenantId: tenant.id }, async () => {
      const created = await repo.createApiKey({
        name: 'Tainted Admin Key',
        scopes: ['admin' as any],
        created_by: 'owner@authsec.example'
      });
      wildcardKeySecret = created.secretKey;
    });

    assert.equal(
      await authenticator.authenticate({ headers: { authorization: `Bearer ${wildcardKeySecret}` } } as ApiRequest),
      null
    );
  });

  const apiApp = createApiServer(repo);
  const port = await apiApp.listen(0);
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await apiApp.close();
  });

  await t.test('4. HTTP server rejects forged JWT with 401 without echoing secrets', async () => {
    const forgedJwt = `${encodeBase64Url({ alg: 'HS256' })}.${encodeBase64Url({
      tenant_id: tenant.id,
      scopes: ['read:products']
    })}.sig`;
    const res = await fetch(`${baseUrl}/api/v1/products`, {
      headers: { Authorization: `Bearer ${forgedJwt}` }
    });
    assert.equal(res.status, 401);
    const bodyText = await res.text();
    assert.ok(!bodyText.includes(forgedJwt));
  });

  await t.test('5. Enforces explicit admin:api_keys on /api/v1/auth/api-keys* and rejects write:stores/read:stores', async () => {
    const deniedList = await fetch(`${baseUrl}/api/v1/auth/api-keys`, {
      headers: { Authorization: `Bearer ${writeStoresKey}` }
    });
    assert.equal(deniedList.status, 403);

    const deniedCreate = await fetch(`${baseUrl}/api/v1/auth/api-keys`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${writeStoresKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Should Fail', scopes: ['read:products'] })
    });
    assert.equal(deniedCreate.status, 403);

    const allowedList = await fetch(`${baseUrl}/api/v1/auth/api-keys`, {
      headers: { Authorization: `Bearer ${adminKey}` }
    });
    assert.equal(allowedList.status, 200);
  });

  await t.test('6. Enforces explicit read:audit_logs on /api/v1/audit-logs and rejects read:products', async () => {
    const denied = await fetch(`${baseUrl}/api/v1/audit-logs`, {
      headers: { Authorization: `Bearer ${readProductsKey}` }
    });
    assert.equal(denied.status, 403);

    const allowed = await fetch(`${baseUrl}/api/v1/audit-logs`, {
      headers: { Authorization: `Bearer ${auditKey}` }
    });
    assert.equal(allowed.status, 200);
  });

  await t.test('7. Resolves payload-derived STA scopes and blocks immutable product field mutation (PATCH sku)', async () => {
    const created = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${writeProductsKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Security Widget', sku: 'SEC-WID-1', retail_price: 25 })
    });
    assert.equal(created.status, 201);

    const immutableSkuPatch = await fetch(`${baseUrl}/api/v1/products/SEC-WID-1`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${writeProductsKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sku: 'HIJACKED-SKU' })
    });
    assert.equal(immutableSkuPatch.status, 403);
    const immutableProblem = (await immutableSkuPatch.json()) as { code?: string };
    assert.equal(immutableProblem.code, 'IMMUTABLE_COLUMN_MODIFICATION_PROHIBITED');

    const pricePatch = await fetch(`${baseUrl}/api/v1/products/SEC-WID-1`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${writeProductsKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ retail_price: 30 })
    });
    assert.equal(pricePatch.status, 200);
  });

  await t.test('8. ApiRouter fails closed with 403 UNMAPPED_API_OPERATION when a route lacks an approved operation', async () => {
    const customRouter = new ApiRouter(repo);
    let seenStaScopes: readonly string[] | undefined;
    customRouter.addRoute(
      'GET',
      '/api/v1/unmapped-test',
      async (req, res) => {
        seenStaScopes = req.auth?.staScopes;
        res.sendJson(200, { ok: true });
      },
      { requiresAuth: true, requiredScopes: ['read:products'] }
    );
    customRouter.addRoute(
      'GET',
      '/api/v1/mapped-test',
      async (req, res) => {
        seenStaScopes = req.auth?.staScopes;
        res.sendJson(200, { ok: true });
      },
      { requiresAuth: true, requiredScopes: ['read:products'], operation: 'products.list' }
    );

    const mkReq = (urlPath: string) =>
      Object.assign(Readable.from([]), {
        method: 'GET',
        url: urlPath,
        headers: { authorization: `Bearer ${readProductsKey}`, host: '127.0.0.1' },
        socket: { remoteAddress: '127.0.0.1' }
      }) as unknown as IncomingMessage;

    let statusCode = 0;
    let payload = '';
    const mkRes = () =>
      ({
        statusCode: 200,
        setHeader() {},
        writeHead(code: number) {
          statusCode = code;
        },
        end(chunk?: string) {
          payload = chunk || '';
        }
      }) as any;

    await customRouter.handleRequest(mkReq('/api/v1/unmapped-test'), mkRes());
    assert.equal(statusCode, 403);
    assert.equal(JSON.parse(payload).code, 'UNMAPPED_API_OPERATION');
    assert.equal(seenStaScopes, undefined);

    await customRouter.handleRequest(mkReq('/api/v1/mapped-test'), mkRes());
    assert.equal(statusCode, 200);
    assert.deepEqual(seenStaScopes, ['product:read']);
  });
});
