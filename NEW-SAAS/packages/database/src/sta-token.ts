import crypto from 'node:crypto';
import {
  STA_ALLOWED_SCOPES,
  STA_OPERATION_CLASSES,
  StaSecurityError,
  type ParsedStaToken,
  type StaIssueParams,
  type StaOperationClass,
  type StaScope,
  type StaSigningKeyConfig
} from './sta-types.ts';

const STA_ALLOWED_SCOPE_SET = new Set<string>(STA_ALLOWED_SCOPES);
const STA_OP_CLASS_SET = new Set<string>(STA_OPERATION_CLASSES);

const RE_KEY_ID = /^[a-zA-Z0-9_-]{3,64}$/;
const RE_UUID_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RE_SUBJECT = /^[a-zA-Z0-9_.:@-]{1,128}$/;
const RE_CLUSTER = /^[a-zA-Z0-9._-]{1,64}$/;
const RE_DATABASE = /^[a-zA-Z0-9_-]{1,63}$/;
const RE_UNIX_TS = /^[1-9][0-9]{8,12}$/;
const RE_HEX_64 = /^[0-9a-f]{64}$/;
const RE_CTRL_OR_SPACE = /[\u0000-\u0020\u007f\s]/;

export const STA_MAX_TTL_SECONDS = 300;
export const STA_CLOCK_SKEW_SECONDS = 5;
export const STA_MAX_AGE_SECONDS = 305;

/**
 * Resolves a signing key secret (raw Buffer or 64-char hex string) into a Buffer.
 * Validates minimum 32-byte key material length; throws StaSecurityError without leaking key bytes.
 */
export function normalizeKeySecret(keySecret: Buffer | string): Buffer {
  if (Buffer.isBuffer(keySecret)) {
    if (keySecret.length < 32) {
      throw new StaSecurityError('STA_INVALID_KEY_MATERIAL', 'Signing key must be at least 32 bytes', { status: 500 });
    }
    return keySecret;
  }
  if (typeof keySecret === 'string' && RE_HEX_64.test(keySecret)) {
    return Buffer.from(keySecret, 'hex');
  }
  throw new StaSecurityError('STA_INVALID_KEY_MATERIAL', 'Signing key must be a 64-char lowercase hex string or >=32-byte Buffer', { status: 500 });
}

/**
 * Validates, deduplicates, and UTF-8 byte-sorts STA v2 scopes against the Migration 004 allowlist
 * and operation class separation rules (e.g. retention:purge strictly segregated).
 */
export function canonicalizeStaScopes(
  scopes: readonly string[],
  operationClass: StaOperationClass
): readonly StaScope[] {
  if (!STA_OP_CLASS_SET.has(operationClass)) {
    throw new StaSecurityError('STA_INVALID_OP_CLASS', `Unsupported STA operation class "${String(operationClass)}"`, {
      sqlState: '22023',
      status: 400
    });
  }
  if (!Array.isArray(scopes) || scopes.length === 0) {
    throw new StaSecurityError('STA_EMPTY_SCOPE', 'At least one STA scope is required', {
      sqlState: '22023',
      status: 403
    });
  }

  const unique = new Set<StaScope>();
  for (const raw of scopes) {
    if (typeof raw !== 'string' || raw.length === 0 || RE_CTRL_OR_SPACE.test(raw)) {
      throw new StaSecurityError('STA_PROHIBITED_SCOPE', 'Invalid or malformed STA scope', {
        sqlState: '42501',
        status: 403
      });
    }
    if (raw === 'admin' || raw.includes('*')) {
      throw new StaSecurityError('STA_PROHIBITED_SCOPE', `Prohibited wildcard or admin scope "${raw}"`, {
        sqlState: '42501',
        status: 403
      });
    }
    if (!STA_ALLOWED_SCOPE_SET.has(raw)) {
      throw new StaSecurityError('STA_PROHIBITED_SCOPE', `Scope "${raw}" is not in the STA v2 allowlist`, {
        sqlState: '42501',
        status: 403
      });
    }
    unique.add(raw as StaScope);
  }

  const sorted = Array.from(unique).sort((a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')));

  if (operationClass === 'retention_purge') {
    if (sorted.length !== 1 || sorted[0] !== 'retention:purge') {
      throw new StaSecurityError('STA_SCOPE_CLASS_MISMATCH', 'retention_purge tokens may hold only retention:purge', {
        sqlState: '42501',
        status: 403
      });
    }
  } else if (sorted.includes('retention:purge')) {
    throw new StaSecurityError('STA_SCOPE_CLASS_MISMATCH', 'Operational tokens cannot hold retention:purge', {
      sqlState: '42501',
      status: 403
    });
  }

  return sorted;
}

function validateEnvelopeComponents(params: {
  keyId: string;
  tenantId: string;
  subject: string;
  cluster: string;
  database: string;
  operationClass: StaOperationClass;
  issuedAtUnix: number;
  expiresAtUnix: number;
  nonce: string;
}): void {
  if (!RE_KEY_ID.test(params.keyId)) {
    throw new StaSecurityError('STA_MALFORMED_KEY_ID', 'Invalid STA key_id format', { sqlState: '22023', status: 400 });
  }
  if (!RE_UUID_LOWER.test(params.tenantId)) {
    throw new StaSecurityError('STA_INVALID_TENANT_UUID', 'STA tenantId must be a lowercase canonical UUID', {
      sqlState: '22023',
      status: 400
    });
  }
  if (!RE_SUBJECT.test(params.subject)) {
    throw new StaSecurityError('STA_INVALID_SUBJECT', 'Invalid STA subject identifier', { sqlState: '22023', status: 400 });
  }
  if (!RE_CLUSTER.test(params.cluster)) {
    throw new StaSecurityError('STA_INVALID_CLUSTER_FIELD', 'Invalid STA cluster identifier', {
      sqlState: '22023',
      status: 400
    });
  }
  if (!RE_DATABASE.test(params.database)) {
    throw new StaSecurityError('STA_INVALID_DATABASE_FIELD', 'Invalid STA database identifier', {
      sqlState: '22023',
      status: 400
    });
  }
  if (!RE_UUID_LOWER.test(params.nonce)) {
    throw new StaSecurityError('STA_INVALID_NONCE', 'STA nonce must be a lowercase canonical UUID', {
      sqlState: '22023',
      status: 400
    });
  }
  if (
    !Number.isInteger(params.issuedAtUnix) ||
    !Number.isInteger(params.expiresAtUnix) ||
    !RE_UNIX_TS.test(String(params.issuedAtUnix)) ||
    !RE_UNIX_TS.test(String(params.expiresAtUnix))
  ) {
    throw new StaSecurityError('STA_INVALID_TIMESTAMPS', 'Invalid STA issuedAt/expiresAt timestamps', {
      sqlState: '22023',
      status: 400
    });
  }
  const ttl = params.expiresAtUnix - params.issuedAtUnix;
  if (ttl <= 0 || ttl > STA_MAX_TTL_SECONDS) {
    throw new StaSecurityError('STA_INVALID_TTL_BOUNDS', `STA token TTL (${ttl}s) must be in 1..${STA_MAX_TTL_SECONDS}s`, {
      sqlState: '22023',
      status: 400
    });
  }
}

/**
 * Mints a Migration 004 compatible 13-field pipe-delimited STA v2 token signed with HMAC-SHA256.
 */
export function issueStaToken(params: StaIssueParams, config: StaSigningKeyConfig): string {
  const nowUnix = Math.floor(Date.now() / 1000);
  const issuedAtUnix = params.issuedAtUnix ?? nowUnix;
  const ttlSeconds = params.ttlSeconds ?? config.defaultTtlSeconds ?? 120;
  const expiresAtUnix = params.expiresAtUnix ?? issuedAtUnix + ttlSeconds;
  const nonce = (params.nonce ?? crypto.randomUUID()).toLowerCase();
  const tenantId = typeof params.tenantId === 'string' ? params.tenantId.toLowerCase() : '';

  const canonicalScopes = canonicalizeStaScopes(params.scopes, params.operationClass);
  const scopeCsv = canonicalScopes.join(',');

  validateEnvelopeComponents({
    keyId: config.keyId,
    tenantId,
    subject: params.subject,
    cluster: config.cluster,
    database: config.database,
    operationClass: params.operationClass,
    issuedAtUnix,
    expiresAtUnix,
    nonce
  });

  const payload = [
    'STA',
    'v2',
    config.keyId,
    tenantId,
    params.subject,
    config.cluster,
    config.database,
    params.operationClass,
    scopeCsv,
    String(issuedAtUnix),
    String(expiresAtUnix),
    nonce
  ].join('|');

  if (RE_CTRL_OR_SPACE.test(payload)) {
    throw new StaSecurityError('STA_MALFORMED_ENVELOPE', 'STA payload cannot contain control characters or whitespace', {
      sqlState: '22023',
      status: 400
    });
  }

  const secretBuf = normalizeKeySecret(config.keySecret);
  const sigHex = crypto.createHmac('sha256', secretBuf).update(payload, 'utf8').digest('hex');
  return `${payload}|${sigHex}`;
}

/**
 * Parses and cryptographically verifies an STA v2 token in Node.js with parity to
 * security_admin.consume_sta_token() (without touching database nonce tombstones).
 */
export function verifyStaTokenHmac(
  staToken: string,
  expectedKeySecret: Buffer | string,
  options: {
    expectedCluster?: string;
    expectedDatabase?: string;
    nowUnix?: number;
  } = {}
): ParsedStaToken {
  if (typeof staToken !== 'string' || staToken.length === 0 || RE_CTRL_OR_SPACE.test(staToken)) {
    throw new StaSecurityError('STA_MALFORMED_ENVELOPE', 'STA token must be a non-empty string without control or whitespace characters', {
      sqlState: '22023',
      status: 400
    });
  }

  const parts = staToken.split('|');
  if (parts.length !== 13) {
    throw new StaSecurityError('STA_MALFORMED_ENVELOPE', 'Expected 13 pipe-delimited STA fields', {
      sqlState: '22023',
      status: 400
    });
  }

  const [prefix, version, keyId, tenantId, subject, cluster, database, opClassRaw, scopeCsv, issuedRaw, expiresRaw, nonce, sigHex] = parts;

  if (prefix !== 'STA' || version !== 'v2') {
    throw new StaSecurityError('STA_UNSUPPORTED_VERSION', 'Expected STA|v2 token envelope', { sqlState: '22023', status: 400 });
  }
  if (!RE_UNIX_TS.test(issuedRaw) || !RE_UNIX_TS.test(expiresRaw)) {
    throw new StaSecurityError('STA_INVALID_TIMESTAMPS', 'Invalid STA timestamp format', { sqlState: '22023', status: 400 });
  }
  if (!RE_HEX_64.test(sigHex)) {
    throw new StaSecurityError('STA_MALFORMED_SIGNATURE', 'Malformed STA HMAC signature', { sqlState: '28000', status: 401 });
  }

  const issuedAtUnix = Number(issuedRaw);
  const expiresAtUnix = Number(expiresRaw);

  if (!STA_OP_CLASS_SET.has(opClassRaw)) {
    throw new StaSecurityError('STA_INVALID_OP_CLASS', `Unsupported STA operation class "${opClassRaw}"`, {
      sqlState: '22023',
      status: 400
    });
  }
  const operationClass = opClassRaw as StaOperationClass;

  validateEnvelopeComponents({
    keyId,
    tenantId,
    subject,
    cluster,
    database,
    operationClass,
    issuedAtUnix,
    expiresAtUnix,
    nonce
  });

  if (!scopeCsv) {
    throw new StaSecurityError('STA_EMPTY_SCOPE', 'STA scopes field cannot be empty', { sqlState: '22023', status: 403 });
  }
  const rawScopes = scopeCsv.split(',');
  for (let i = 0; i < rawScopes.length; i++) {
    const s = rawScopes[i];
    if (!STA_ALLOWED_SCOPE_SET.has(s)) {
      throw new StaSecurityError('STA_PROHIBITED_SCOPE', `Scope "${s}" is prohibited`, { sqlState: '42501', status: 403 });
    }
    if (i > 0 && Buffer.compare(Buffer.from(rawScopes[i - 1], 'utf8'), Buffer.from(s, 'utf8')) >= 0) {
      throw new StaSecurityError('STA_NON_CANONICAL_SCOPE', 'STA scopes must be strictly sorted and deduplicated in UTF-8 byte order', {
        sqlState: '22023',
        status: 400
      });
    }
  }
  if (operationClass === 'retention_purge') {
    if (rawScopes.length !== 1 || rawScopes[0] !== 'retention:purge') {
      throw new StaSecurityError('STA_SCOPE_CLASS_MISMATCH', 'retention_purge tokens may hold only retention:purge', {
        sqlState: '42501',
        status: 403
      });
    }
  } else if (rawScopes.includes('retention:purge')) {
    throw new StaSecurityError('STA_SCOPE_CLASS_MISMATCH', 'Operational tokens cannot hold retention:purge', {
      sqlState: '42501',
      status: 403
    });
  }

  const secretBuf = normalizeKeySecret(expectedKeySecret);
  const payload = staToken.slice(0, staToken.length - 65);
  const computed = crypto.createHmac('sha256', secretBuf).update(payload, 'utf8').digest();
  const received = Buffer.from(sigHex, 'hex');
  if (computed.length !== received.length || !crypto.timingSafeEqual(computed, received)) {
    throw new StaSecurityError('INVALID_STA_SIGNATURE', 'STA HMAC signature verification failed', {
      sqlState: '28000',
      status: 401
    });
  }

  if (options.expectedCluster !== undefined && cluster !== options.expectedCluster) {
    throw new StaSecurityError('TARGET_CLUSTER_MISMATCH', 'STA cluster claim mismatch', { sqlState: '28000', status: 401 });
  }
  if (options.expectedDatabase !== undefined && database !== options.expectedDatabase) {
    throw new StaSecurityError('TARGET_DATABASE_MISMATCH', 'STA database claim mismatch', { sqlState: '28000', status: 401 });
  }

  const nowUnix = options.nowUnix ?? Math.floor(Date.now() / 1000);
  if (nowUnix < issuedAtUnix - STA_CLOCK_SKEW_SECONDS) {
    throw new StaSecurityError('STA_CLOCK_SKEW_FUTURE', 'STA token issued_at exceeds allowed future clock skew', {
      sqlState: '28000',
      status: 401
    });
  }
  if (nowUnix > issuedAtUnix + STA_MAX_AGE_SECONDS) {
    throw new StaSecurityError('STA_MAX_AGE_EXCEEDED', 'STA token exceeded maximum allowed age', {
      sqlState: '28000',
      status: 401
    });
  }
  if (nowUnix > expiresAtUnix + STA_CLOCK_SKEW_SECONDS) {
    throw new StaSecurityError('STA_TOKEN_EXPIRED', 'STA token has expired', { sqlState: '28000', status: 401 });
  }

  return {
    version: 'v2',
    keyId,
    tenantId,
    subject,
    cluster,
    database,
    operationClass,
    scopes: rawScopes as StaScope[],
    scopeCsv,
    issuedAtUnix,
    expiresAtUnix,
    nonce
  };
}
