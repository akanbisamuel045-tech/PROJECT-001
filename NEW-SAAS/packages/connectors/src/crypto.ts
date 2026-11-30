import crypto from 'node:crypto';
import { maskHeaders } from './security/header-validator.ts';

const DEFAULT_SECRET = 'syncpricer_default_secure_vault_master_key_2026_aes256';

/**
 * Derives a strictly 32-byte (256-bit) buffer key from any string input
 */
function deriveKey(secret?: string): Buffer {
  const source = secret || process.env.APP_ENCRYPTION_KEY || DEFAULT_SECRET;
  return crypto.createHash('sha256').update(source).digest();
}

export interface EncryptedPayload {
  encrypted_data: string; // Base64
  iv: string;             // Hex (12 bytes)
  tag: string;            // Hex (16 bytes)
  algorithm: 'aes-256-gcm';
}

/**
 * Encrypts sensitive store credentials using AES-256-GCM with authenticated tags
 */
export function encryptCredentials(plainObject: Record<string, any>, customKey?: string): EncryptedPayload {
  const key = deriveKey(customKey);
  const iv = crypto.randomBytes(12); // Recommended 12 bytes for GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const jsonStr = JSON.stringify(plainObject);
  let encrypted = cipher.update(jsonStr, 'utf8', 'base64');
  encrypted += cipher.final('base64');

  const tag = cipher.getAuthTag();

  return {
    encrypted_data: encrypted,
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    algorithm: 'aes-256-gcm'
  };
}

/**
 * Decrypts and verifies an authenticated AES-256-GCM encrypted payload
 */
export function decryptCredentials(payload: any, customKey?: string): Record<string, any> {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid encrypted credentials payload');
  }

  // If payload is already unencrypted (e.g. synthetic test mock), pass through
  if (!payload.encrypted_data || !payload.iv || !payload.tag) {
    return payload;
  }

  const key = deriveKey(customKey);
  const iv = Buffer.from(payload.iv, 'hex');
  const tag = Buffer.from(payload.tag, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);

  let decrypted = decipher.update(payload.encrypted_data, 'base64', 'utf8');
  decrypted += decipher.final('utf8');

  return JSON.parse(decrypted);
}

/**
 * Masks sensitive credential fields for safe display in API responses and audit logs
 */
export function maskCredentials(credentials: Record<string, any>): Record<string, any> {
  if (!credentials || typeof credentials !== 'object') return {};

  const masked: Record<string, any> = {};
  const sensitivePatterns = /secret|token|key|password|auth|credential|cert/i;

  for (const [k, v] of Object.entries(credentials)) {
    if (typeof v === 'string') {
      if (sensitivePatterns.test(k)) {
        if (v.length > 8) {
          masked[k] = `${v.slice(0, 4)}...${v.slice(-4)}`;
        } else {
          masked[k] = '********';
        }
      } else {
        masked[k] = v;
      }
    } else if (v && typeof v === 'object' && !Array.isArray(v) && (k.toLowerCase().includes('header') || sensitivePatterns.test(k))) {
      masked[k] = maskHeaders(v as Record<string, string>);
    } else {
      masked[k] = v;
    }
  }

  return masked;
}

