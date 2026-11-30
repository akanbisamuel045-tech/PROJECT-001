import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { SyncPricerRepository, runWithTenant } from '../../packages/database/src/index.ts';

test('API Key Generation, Hashing, Scopes, and Tenant Isolation Unit Tests', async (t) => {
  const repo = new SyncPricerRepository();

  const tenantA = await repo.createTenant({
    slug: 'tenant-a-corp',
    name: 'Tenant Alpha Corp',
    company_email: 'admin@alpha.com'
  });

  const tenantB = await repo.createTenant({
    slug: 'tenant-b-llc',
    name: 'Tenant Beta LLC',
    company_email: 'admin@beta.com'
  });

  let createdKeyId = '';
  let plaintextSecret = '';

  await t.test('1. Generates cryptographically secure API key with prefix, hash, and scopes', async () => {
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      const result = await repo.createApiKey({
        name: 'ERP Production Key',
        scopes: ['read:products', 'write:products', 'read:imports'],
        created_by: 'admin@alpha.com'
      });

      assert.ok(result.secretKey);
      assert.ok(result.apiKey);
      assert.strictEqual(result.secretKey.startsWith('sk_live_'), true);
      assert.strictEqual(result.apiKey.key_prefix, result.secretKey.slice(0, 16));
      assert.strictEqual(result.apiKey.name, 'ERP Production Key');
      assert.strictEqual(result.apiKey.is_active, true);
      assert.deepStrictEqual(result.apiKey.scopes, ['read:products', 'write:products', 'read:imports']);

      // Verify that key_hash is SHA-256 of plaintextSecret
      const expectedHash = crypto.createHash('sha256').update(result.secretKey).digest('hex');
      assert.strictEqual(result.apiKey.key_hash, expectedHash);

      // Verify plaintext key is not stored in apiKey record
      assert.strictEqual((result.apiKey as any).secretKey, undefined);

      createdKeyId = result.apiKey.id;
      plaintextSecret = result.secretKey;
    });
  });

  await t.test('2. Authenticates valid API key via hash lookup and updates last_used_at', async () => {
    const hash = crypto.createHash('sha256').update(plaintextSecret).digest('hex');
    const keyRecord = await repo.getApiKeyByHash(hash);

    assert.ok(keyRecord);
    assert.strictEqual(keyRecord.id, createdKeyId);
    assert.strictEqual(keyRecord.tenant_id, tenantA.id);
    assert.ok(keyRecord.last_used_at);
  });

  await t.test('3. listApiKeys returns tenant-scoped keys with sensitive hash omitted', async () => {
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      const keys = await repo.listApiKeys();
      assert.strictEqual(keys.length, 1);
      assert.strictEqual(keys[0].id, createdKeyId);
      assert.strictEqual((keys[0] as any).key_hash, undefined, 'key_hash must be omitted in list view');
      assert.strictEqual((keys[0] as any).secretKey, undefined, 'plaintext secret must never be in list view');
    });
  });

  await t.test('4. Revoked API key is immediately disabled and rejected on authentication', async () => {
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      const revoked = await repo.revokeApiKey(createdKeyId, 'Compromised developer laptop', 'security@alpha.com');
      assert.strictEqual(revoked.is_active, false);
      assert.ok(revoked.revoked_at);
      assert.strictEqual(revoked.revocation_reason, 'Compromised developer laptop');
    });

    // Attempting authentication with revoked key returns null
    const hash = crypto.createHash('sha256').update(plaintextSecret).digest('hex');
    const authAttempt = await repo.getApiKeyByHash(hash);
    assert.strictEqual(authAttempt, null, 'Revoked API key must fail authentication');
  });

  await t.test('5. Key rotation revokes old key and issues new key atomically', async () => {
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      // Create an active key
      const initial = await repo.createApiKey({ name: 'Integration Hub Key' });
      const initialSecret = initial.secretKey;

      // Rotate it
      const rotated = await repo.rotateApiKey(initial.apiKey.id, 'ops@alpha.com');
      assert.ok(rotated.secretKey);
      assert.notStrictEqual(rotated.secretKey, initialSecret);

      // Verify old key is revoked
      const oldHash = crypto.createHash('sha256').update(initialSecret).digest('hex');
      const oldCheck = await repo.getApiKeyByHash(oldHash);
      assert.strictEqual(oldCheck, null, 'Old key must be revoked after rotation');

      // Verify new key is active
      const newHash = crypto.createHash('sha256').update(rotated.secretKey).digest('hex');
      const newCheck = await repo.getApiKeyByHash(newHash);
      assert.ok(newCheck);
      assert.strictEqual(newCheck.id, rotated.apiKey.id);
    });
  });

  await t.test('6. Negative Intrusion Test: Tenant Beta cannot view, access, or revoke Tenant Alpha keys', async () => {
    // Under Tenant Beta session, listApiKeys returns 0 keys
    await runWithTenant({ tenantId: tenantB.id }, async () => {
      const betaKeys = await repo.listApiKeys();
      assert.strictEqual(betaKeys.length, 0, 'Tenant Beta must not see Tenant Alpha keys');

      // Attempting to revoke Tenant Alpha's key is rejected
      await assert.rejects(
        async () => {
          await repo.revokeApiKey(createdKeyId, 'Malicious revocation attempt');
        },
        /TenantAccessViolationError|Security violation/i,
        'Tenant Beta must not be allowed to revoke Tenant Alpha key'
      );
    });
  });
});

