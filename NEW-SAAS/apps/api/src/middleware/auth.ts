import crypto from 'node:crypto';
import type { ApiRequest, AuthContext } from '../types.ts';
import {
  assertValidApiKeyScopes,
  VALID_API_KEY_SCOPES,
  type SyncPricerRepository,
  type ApiKeyScope
} from '../../../../packages/database/src/index.ts';

const VALID_API_KEY_SCOPE_SET = new Set<string>(VALID_API_KEY_SCOPES);

export class ApiAuthenticator {
  private readonly repository: SyncPricerRepository;

  constructor(repository: SyncPricerRepository) {
    this.repository = repository;
  }

  /**
   * Authenticates incoming request strictly using approved hashed API Key credentials.
   * Unsigned base64url JWTs, default fallback scopes, and wildcard 'admin' claims are rejected fail-closed.
   */
  async authenticate(req: ApiRequest): Promise<AuthContext | null> {
    const authHeader = req.headers['authorization'];
    if (!authHeader || typeof authHeader !== 'string') {
      return null;
    }

    const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) {
      return null;
    }

    const token = match[1].trim();
    if (!token) {
      return null;
    }

    // Only approved Stage 3 API Keys (sk_live_... or sk_test_...) are accepted.
    // Any bearer JWT / unverified base64url token fails closed until a formal JWT issuer/signature contract is specified.
    if (!token.startsWith('sk_live_') && !token.startsWith('sk_test_')) {
      return null;
    }

    const hash = crypto.createHash('sha256').update(token, 'utf8').digest('hex');
    const apiKey = await this.repository.getApiKeyByHash(hash);
    if (!apiKey) {
      return null;
    }

    if (!apiKey.tenant_id || typeof apiKey.tenant_id !== 'string') {
      return null;
    }
    if (!apiKey.is_active || apiKey.revoked_at) {
      return null;
    }
    if (apiKey.expires_at && new Date(apiKey.expires_at).getTime() <= Date.now()) {
      return null;
    }

    let validatedScopes: readonly ApiKeyScope[];
    try {
      validatedScopes = assertValidApiKeyScopes(apiKey.scopes);
    } catch {
      return null;
    }

    return {
      tenantId: apiKey.tenant_id,
      apiKey,
      scopes: [...validatedScopes],
      actorEmail: `api_key:${apiKey.name}`
    };
  }

  /**
   * Asserts whether caller possesses the exact required Stage 3 API scope.
   * Zero wildcard 'admin' bypass; unknown scopes fail closed.
   */
  static hasScope(callerScopes: readonly ApiKeyScope[] | readonly string[], requiredScope: ApiKeyScope): boolean {
    if (!Array.isArray(callerScopes) || callerScopes.length === 0) {
      return false;
    }
    if (typeof requiredScope !== 'string' || !VALID_API_KEY_SCOPE_SET.has(requiredScope)) {
      return false;
    }
    try {
      const valid = assertValidApiKeyScopes(callerScopes);
      return valid.includes(requiredScope);
    } catch {
      return false;
    }
  }
}
