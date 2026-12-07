import test from 'node:test';
import assert from 'node:assert/strict';
import util from 'node:util';
import {
  STA_ALLOWED_SCOPES,
  STA_CLOCK_SKEW_SECONDS,
  STA_MAX_AGE_SECONDS,
  STA_MAX_TTL_SECONDS,
  API_OPERATION_SCOPE_TABLE,
  VALID_API_KEY_SCOPES,
  StaSecurityError,
  canonicalizeStaScopes,
  issueStaToken,
  verifyStaTokenHmac,
  resolveStaScopesForApiOperation,
  assertValidApiKeyScopes,
  protectClaimObject,
  protectAuthUserRecord,
  redactSensitiveText,
  type StaSigningKeyConfig
} from '../../../packages/database/src/index.ts';

const VEC_KEY: StaSigningKeyConfig = {
  keyId: 'k2026_01',
  keySecret: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  cluster: 'sp-db-cluster-primary',
  database: 'postgres'
};

const TENANT_A = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const TENANT_B = 'b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22';
const NONCE_1 = '00000000-0000-4000-8000-000000000001';
const NONCE_2 = '00000000-0000-4000-8000-000000000002';
const NONCE_3 = '00000000-0000-4000-8000-000000000003';

test('STA v2 Cryptographic Vectors, Scope Canonicalization & Secret Redaction', async (t) => {
  await t.test('VEC-01..03: produce byte-exact HMAC-SHA256 signatures matching PostgreSQL pgcrypto vectors', () => {
    const token1 = issueStaToken(
      {
        tenantId: TENANT_A,
        subject: 'svc_worker',
        operationClass: 'app_transaction',
        scopes: ['product:read', 'price:write'],
        issuedAtUnix: 1795600000,
        expiresAtUnix: 1795600120,
        nonce: NONCE_1
      },
      VEC_KEY
    );
    assert.equal(
      token1,
      'STA|v2|k2026_01|a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11|svc_worker|sp-db-cluster-primary|postgres|app_transaction|price:write,product:read|1795600000|1795600120|00000000-0000-4000-8000-000000000001|ce0954da44be460dcad06f22fcfdcd750f8baf54988bc75cfecb29e3386de372'
    );

    const token2 = issueStaToken(
      {
        tenantId: TENANT_B,
        subject: 'svc_worker',
        operationClass: 'retention_purge',
        scopes: ['retention:purge'],
        issuedAtUnix: 1795600000,
        expiresAtUnix: 1795600300,
        nonce: NONCE_2
      },
      VEC_KEY
    );
    assert.equal(
      token2,
      'STA|v2|k2026_01|b1ffcd00-0d1c-5fa9-cc7e-7cc0ce491b22|svc_worker|sp-db-cluster-primary|postgres|retention_purge|retention:purge|1795600000|1795600300|00000000-0000-4000-8000-000000000002|a30eb65c238922a3c7ddce40ef33d366f2c220d2139c0e45d49259566308291b'
    );

    const token3 = issueStaToken(
      {
        tenantId: TENANT_A,
        subject: 'svc_worker',
        operationClass: 'background_job',
        scopes: ['product:read', 'job:manage', 'price:write'],
        issuedAtUnix: 1795600000,
        expiresAtUnix: 1795600180,
        nonce: NONCE_3
      },
      VEC_KEY
    );
    assert.equal(
      token3,
      'STA|v2|k2026_01|a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11|svc_worker|sp-db-cluster-primary|postgres|background_job|job:manage,price:write,product:read|1795600000|1795600180|00000000-0000-4000-8000-000000000003|762f6f01dc71145b08609ae79c0f6aa48726327536db0710e54346cd395f8ea0'
    );

    const parsed = verifyStaTokenHmac(token1, VEC_KEY.keySecret, {
      expectedCluster: 'sp-db-cluster-primary',
      expectedDatabase: 'postgres',
      nowUnix: 1795600010
    });
    assert.deepEqual(parsed.scopes, ['price:write', 'product:read']);
    assert.equal(parsed.scopeCsv, 'price:write,product:read');
    assert.equal(parsed.tenantId, TENANT_A);
  });

  await t.test('VEC-02: rejects non-canonical unsorted scope order and duplicates', () => {
    const deduped = canonicalizeStaScopes(['stock:write', 'price:write', 'stock:write'], 'app_transaction');
    assert.deepEqual(deduped, ['price:write', 'stock:write']);

    const unsorted =
      'STA|v2|k2026_01|11111111-1111-4111-8111-111111111111|api-server|sp-db-cluster-primary|syncpricer_prod|app_transaction|stock:write,price:write|1767225600|1767225720|aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa|' +
      '0'.repeat(64);

    assert.throws(
      () => verifyStaTokenHmac(unsorted, VEC_KEY.keySecret, { nowUnix: 1767225610 }),
      (err: any) => err instanceof StaSecurityError && err.code === 'STA_NON_CANONICAL_SCOPE'
    );
  });

  await t.test('VEC-03: blocks prohibited admin, wildcard, unknown scopes, and retention_purge mixing', () => {
    assert.equal(STA_ALLOWED_SCOPES.length, 22);
    for (const badScope of ['admin', 'product:*', '*', 'unknown:scope', 'product:read extra']) {
      assert.throws(
        () => canonicalizeStaScopes([badScope], 'app_transaction'),
        (err: any) => err instanceof StaSecurityError && err.code === 'STA_PROHIBITED_SCOPE'
      );
    }

    assert.throws(
      () => canonicalizeStaScopes(['product:read', 'retention:purge'], 'app_transaction'),
      (err: any) => err instanceof StaSecurityError && err.code === 'STA_SCOPE_CLASS_MISMATCH'
    );

    assert.throws(
      () => canonicalizeStaScopes(['retention:admin', 'retention:purge'], 'retention_purge'),
      (err: any) => err instanceof StaSecurityError && err.code === 'STA_SCOPE_CLASS_MISMATCH'
    );

    assert.deepEqual(canonicalizeStaScopes(['retention:purge'], 'retention_purge'), ['retention:purge']);
  });

  await t.test('enforces HMAC tampering, cluster/database binding, clock skew, max age, and TTL bounds', () => {
    const valid = issueStaToken(
      {
        tenantId: TENANT_A,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read'],
        issuedAtUnix: 1767225600,
        expiresAtUnix: 1767225700,
        nonce: NONCE_1
      },
      VEC_KEY
    );

    const tampered = valid.slice(0, -1) + (valid.endsWith('0') ? '1' : '0');
    assert.throws(
      () => verifyStaTokenHmac(tampered, VEC_KEY.keySecret, { nowUnix: 1767225610 }),
      (err: any) => err instanceof StaSecurityError && err.code === 'INVALID_STA_SIGNATURE'
    );

    assert.throws(
      () => verifyStaTokenHmac(valid, VEC_KEY.keySecret, { expectedCluster: 'wrong-cluster', nowUnix: 1767225610 }),
      (err: any) => err instanceof StaSecurityError && err.code === 'TARGET_CLUSTER_MISMATCH'
    );

    assert.throws(
      () => verifyStaTokenHmac(valid, VEC_KEY.keySecret, { expectedDatabase: 'wrong_db', nowUnix: 1767225610 }),
      (err: any) => err instanceof StaSecurityError && err.code === 'TARGET_DATABASE_MISMATCH'
    );

    assert.throws(
      () => verifyStaTokenHmac(valid, VEC_KEY.keySecret, { nowUnix: 1767225600 - (STA_CLOCK_SKEW_SECONDS + 1) }),
      (err: any) => err instanceof StaSecurityError && err.code === 'STA_CLOCK_SKEW_FUTURE'
    );

    assert.throws(
      () => verifyStaTokenHmac(valid, VEC_KEY.keySecret, { nowUnix: 1767225700 + (STA_CLOCK_SKEW_SECONDS + 1) }),
      (err: any) => err instanceof StaSecurityError && err.code === 'STA_TOKEN_EXPIRED'
    );

    const longWindow = issueStaToken(
      {
        tenantId: TENANT_A,
        subject: 'api-server',
        operationClass: 'app_transaction',
        scopes: ['product:read'],
        issuedAtUnix: 1767225600,
        expiresAtUnix: 1767225600 + STA_MAX_TTL_SECONDS,
        nonce: NONCE_1
      },
      VEC_KEY
    );
    assert.throws(
      () => verifyStaTokenHmac(longWindow, VEC_KEY.keySecret, { nowUnix: 1767225600 + STA_MAX_AGE_SECONDS + 1 }),
      (err: any) => err instanceof StaSecurityError && err.code === 'STA_MAX_AGE_EXCEEDED'
    );

    assert.throws(
      () =>
        issueStaToken(
          {
            tenantId: TENANT_A,
            subject: 'api-server',
            operationClass: 'app_transaction',
            scopes: ['product:read'],
            issuedAtUnix: 1767225600,
            expiresAtUnix: 1767225600 + STA_MAX_TTL_SECONDS + 1
          },
          VEC_KEY
        ),
      (err: any) => err instanceof StaSecurityError && err.code === 'STA_INVALID_TTL_BOUNDS'
    );
  });

  await t.test('redacts tokens, secrets, bcrypt hashes, connection URIs, and secret buffers in errors/inspect/JSON', () => {
    const rawMsg =
      `Failed using ${VEC_KEY.keySecret} and STA|v2|k2026_01|abc|sig and sk_live_supersecretvalue123 ` +
      `and postgres://syncpricer_app_user:UltraSecretPass123@127.0.0.1:5432/db ` +
      `hash=$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy`;

    const redacted = redactSensitiveText(rawMsg);
    assert.ok(!redacted.includes(String(VEC_KEY.keySecret)));
    assert.ok(!redacted.includes('sig'));
    assert.ok(!redacted.includes('sk_live_supersecretvalue123'));
    assert.ok(!redacted.includes('UltraSecretPass123'));
    assert.ok(!redacted.includes('N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'));

    const err = new StaSecurityError('SAMPLE_ERR', rawMsg);
    assert.ok(!err.message.includes('UltraSecretPass123'));
    assert.ok(!JSON.stringify(err).includes('sk_live_supersecretvalue123'));

    const claim = protectClaimObject({
      claimId: NONCE_1,
      tenantId: TENANT_A,
      scopes: ['product:read'],
      scopeCsv: 'product:read',
      authorizationSecret: Buffer.from('0123456789abcdef0123456789abcdef'),
      expiresAt: new Date()
    });
    assert.ok(!JSON.stringify(claim).includes('0123456789abcdef'));
    assert.ok(!util.inspect(claim).includes('0123456789abcdef'));

    const userRec = protectAuthUserRecord({
      userId: NONCE_1,
      email: 'owner@example.com',
      passwordHash: '$2b$12$SecretHashMaterialShouldNeverLeakHere',
      isEmailVerified: true,
      memberships: [{ tenant_id: TENANT_A, role: 'owner' }]
    });
    assert.ok(!JSON.stringify(userRec).includes('SecretHashMaterialShouldNeverLeakHere'));
    assert.ok(!util.inspect(userRec).includes('SecretHashMaterialShouldNeverLeakHere'));
  });
});

test('Operation-Specific API-to-STA Scope Mapping Table & Fail-Closed Enforcement', async (t) => {
  await t.test('preserves all 10 Stage 3 ApiKeyScopes and rejects admin/wildcards', () => {
    assert.equal(VALID_API_KEY_SCOPES.length, 10);
    assert.deepEqual(assertValidApiKeyScopes(['read:products', 'admin:api_keys']), ['read:products', 'admin:api_keys']);
    assert.throws(
      () => assertValidApiKeyScopes(['admin']),
      (err: any) => err instanceof StaSecurityError && err.code === 'INVALID_API_SCOPE'
    );
    assert.throws(
      () => assertValidApiKeyScopes(['*']),
      (err: any) => err instanceof StaSecurityError && err.code === 'INVALID_API_SCOPE'
    );
  });

  await t.test('products.create derives minimal product:create+product:read shell vs price:write / stock:write only on non-defaults', () => {
    assert.deepEqual(
      resolveStaScopesForApiOperation('products.create', ['write:products'], {
        productCreatePayload: { retail_price: 0, cost_price: 0, stock_quantity: 0, stock_status: 'in_stock', currency: 'USD' }
      }),
      ['product:create', 'product:read']
    );

    assert.deepEqual(
      resolveStaScopesForApiOperation('products.create', ['write:products'], {
        productCreatePayload: { retail_price: 49.99, stock_quantity: 0, stock_status: 'in_stock' }
      }),
      ['price:write', 'product:create', 'product:read']
    );

    assert.deepEqual(
      resolveStaScopesForApiOperation('products.create', ['write:products'], {
        productCreatePayload: { retail_price: 0, stock_quantity: 12, stock_status: 'in_stock' }
      }),
      ['product:create', 'product:read', 'stock:write']
    );
  });

  await t.test('products.update & products.bulk_update segregate price, stock, and metadata and block immutable/unmapped fields', () => {
    assert.deepEqual(
      resolveStaScopesForApiOperation('products.update', ['write:products'], {
        productUpdatePayload: { retail_price: 99 }
      }),
      ['price:write', 'product:read']
    );

    assert.deepEqual(
      resolveStaScopesForApiOperation('products.update', ['write:products'], {
        productUpdatePayload: { stock_quantity: 5, stock_status: 'low_stock' }
      }),
      ['product:read', 'stock:write']
    );

    assert.deepEqual(
      resolveStaScopesForApiOperation('products.update', ['write:products'], {
        productUpdatePayload: { name: 'Renamed Product' }
      }),
      ['product:read', 'product:update']
    );

    assert.deepEqual(
      resolveStaScopesForApiOperation('products.bulk_update', ['write:products'], {
        productBulkUpdateItems: [{ sku: 'SKU-1', retail_price: 19 }, { sku: 'SKU-2', stock_quantity: 3 }]
      }),
      ['price:write', 'product:read', 'stock:write']
    );

    for (const immutableField of ['sku', 'id', 'tenant_id', 'created_at']) {
      assert.throws(
        () =>
          resolveStaScopesForApiOperation('products.update', ['write:products'], {
            productUpdatePayload: { [immutableField]: 'tampered' }
          }),
        (err: any) => err instanceof StaSecurityError && err.code === 'IMMUTABLE_COLUMN_MODIFICATION_PROHIBITED'
      );
    }

    assert.throws(
      () =>
        resolveStaScopesForApiOperation('products.update', ['write:products'], {
          productUpdatePayload: { unknown_column: 'x' }
        }),
      (err: any) => err instanceof StaSecurityError && err.code === 'UNMAPPED_PRODUCT_FIELD'
    );
  });

  await t.test('enforces operation-specific non-product STA mappings and fails closed on missing API scopes or unmapped operations', () => {
    assert.equal(Object.keys(API_OPERATION_SCOPE_TABLE).length, 33);

    assert.deepEqual(resolveStaScopesForApiOperation('products.delete', ['write:products']), [
      'product:delete',
      'product:read'
    ]);
    assert.deepEqual(resolveStaScopesForApiOperation('audit_logs.list', ['read:audit_logs']), ['audit:read']);
    assert.deepEqual(resolveStaScopesForApiOperation('api_keys.list', ['admin:api_keys']), ['user:admin']);
    assert.deepEqual(resolveStaScopesForApiOperation('api_keys.create', ['admin:api_keys']), [
      'audit:write',
      'user:admin'
    ]);
    assert.deepEqual(resolveStaScopesForApiOperation('stores.delete', ['write:stores']), [
      'audit:write',
      'store:read',
      'store:write'
    ]);
    assert.deepEqual(resolveStaScopesForApiOperation('imports.rollback', ['write:imports']), [
      'audit:write',
      'job:manage',
      'job:read',
      'price:write',
      'product:read',
      'stock:write'
    ]);

    assert.throws(
      () => resolveStaScopesForApiOperation('api_keys.create', ['write:stores']),
      (err: any) => err instanceof StaSecurityError && err.code === 'INSUFFICIENT_API_SCOPE'
    );
    assert.throws(
      () => resolveStaScopesForApiOperation('audit_logs.list', ['read:products']),
      (err: any) => err instanceof StaSecurityError && err.code === 'INSUFFICIENT_API_SCOPE'
    );
    assert.throws(
      () => resolveStaScopesForApiOperation('custom_endpoints.execute', ['write:stores']),
      (err: any) => err instanceof StaSecurityError && err.code === 'UNMAPPED_API_OPERATION'
    );
  });
});
