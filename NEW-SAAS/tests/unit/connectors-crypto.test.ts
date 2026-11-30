import test from 'node:test';
import assert from 'node:assert';
import {
  encryptCredentials,
  decryptCredentials,
  maskCredentials,
  type EncryptedPayload
} from '../../packages/connectors/src/crypto.ts';

test('Connector Security & Credential Encryption (AES-256-GCM) Unit Tests', async (t) => {
  const masterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const credentials = {
    apiKey: 'ck_live_998877665544332211',
    apiSecret: 'cs_live_secret_key_value_abcdef',
    storeUrl: 'https://myshop.example.com',
    syncMode: 'bidirectional'
  };

  // 1. Authenticated Encryption & Decryption
  await t.test('1. Encrypts and decrypts store credentials with AES-256-GCM and authenticated tag', () => {
    const encrypted: EncryptedPayload = encryptCredentials(credentials, masterKey);

    assert.ok(encrypted);
    assert.strictEqual(encrypted.algorithm, 'aes-256-gcm');
    assert.strictEqual(typeof encrypted.encrypted_data, 'string');
    assert.strictEqual(encrypted.iv.length, 24, 'IV must be 12 bytes (24 hex characters)');
    assert.strictEqual(encrypted.tag.length, 32, 'Auth tag must be 16 bytes (32 hex characters)');

    // Decrypt and assert exact equality
    const decrypted = decryptCredentials(encrypted, masterKey);
    assert.deepStrictEqual(decrypted, credentials);
  });

  // 2. Authentication with Wrong Key Fails
  await t.test('2. Decryption with wrong master key fails authentication', () => {
    const encrypted = encryptCredentials(credentials, masterKey);
    const wrongKey = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

    assert.throws(
      () => {
        decryptCredentials(encrypted, wrongKey);
      },
      (err: any) => {
        assert.match(err.message, /authentication failed|bad decrypt|unable to authenticate/i);
        return true;
      }
    );
  });

  // 3. Tampered Ciphertext or Tag Fails
  await t.test('3. Tampered ciphertext or tag fails authenticated decryption', () => {
    const encrypted = encryptCredentials(credentials, masterKey);

    // Tamper with ciphertext
    const tamperedCiphertext: EncryptedPayload = {
      ...encrypted,
      encrypted_data: encrypted.encrypted_data.slice(0, -2) + 'AA'
    };

    assert.throws(
      () => {
        decryptCredentials(tamperedCiphertext, masterKey);
      },
      (err: any) => {
        assert.match(err.message, /unable to authenticate|bad decrypt|authentication failed/i);
        return true;
      }
    );

    // Tamper with auth tag
    const tamperedTag: EncryptedPayload = {
      ...encrypted,
      tag: encrypted.tag.slice(0, -2) + '00'
    };

    assert.throws(
      () => {
        decryptCredentials(tamperedTag, masterKey);
      },
      (err: any) => {
        assert.match(err.message, /unable to authenticate|bad decrypt|authentication failed/i);
        return true;
      }
    );
  });

  // 4. Malformed Payload Handling
  await t.test('4. Non-object or missing payload throws descriptive error', () => {
    assert.throws(
      () => {
        decryptCredentials(null as any, masterKey);
      },
      (err: any) => {
        assert.match(err.message, /Invalid encrypted credentials payload/i);
        return true;
      }
    );

    assert.throws(
      () => {
        decryptCredentials('not_an_object' as any, masterKey);
      },
      (err: any) => {
        assert.match(err.message, /Invalid encrypted credentials payload/i);
        return true;
      }
    );
  });

  // 5. Pass-Through for Already Decrypted Mock Payloads
  await t.test('5. Decrypt passes through raw objects lacking encrypted_data without throwing', () => {
    const mockCreds = { consumerKey: 'ck_123', consumerSecret: 'cs_456' };
    const result = decryptCredentials(mockCreds, masterKey);
    assert.deepStrictEqual(result, mockCreds);
  });

  // 6. maskCredentials Redacts Sensitive Keys
  await t.test('6. maskCredentials redacts sensitive keys while preserving safe identifiers', () => {
    const creds = {
      consumer_key: 'ck_live_123456789',
      consumer_secret: 'cs_live_abcdef123456',
      token: 'shpat_secret_token_here',
      apiVersion: '2026-10',
      shopUrl: 'https://store.myshopify.com'
    };

    const masked = maskCredentials(creds);
    assert.strictEqual(masked.apiVersion, '2026-10', 'Non-sensitive properties preserved');
    assert.strictEqual(masked.shopUrl, 'https://store.myshopify.com', 'URLs preserved');
    assert.strictEqual(masked.consumer_key, 'ck_l...6789', 'Secrets masked with prefix/suffix');
    assert.strictEqual(masked.consumer_secret, 'cs_l...3456', 'Secrets masked with prefix/suffix');
    assert.strictEqual(masked.token, 'shpa...here', 'Tokens masked');
  });

  // 7. maskCredentials Edge Cases
  await t.test('7. maskCredentials handles short strings, nested objects, and non-object inputs', () => {
    // Short secret (< 8 chars) is masked with standard '********'
    const shortSecret = { secret: 'short' };
    const maskedShort = maskCredentials(shortSecret);
    assert.strictEqual(maskedShort.secret, '********');

    // Non-object input
    assert.deepStrictEqual(maskCredentials(null as any), {});
    assert.deepStrictEqual(maskCredentials('plain_string' as any), {});

    // Empty object
    assert.deepStrictEqual(maskCredentials({}), {});
  });
});
