import crypto from 'node:crypto';
import type { ApiRequest, ApiResponse, AuthContext } from '../types.ts';
import type { SyncPricerRepository, ApiKeyScope } from '../../../../packages/database/src/index.ts';

export class ApiAuthenticator {
  private repository: SyncPricerRepository;

  constructor(repository: SyncPricerRepository) {
    this.repository = repository;
  }

  /**
   * Authenticates incoming request from Bearer API Key or JWT token
   */
  async authenticate(req: ApiRequest): Promise<AuthContext | null> {
    const authHeader = req.headers['authorization'];
    if (!authHeader || typeof authHeader !== 'string') {
      return null;
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return null;
    }

    const token = match[1].trim();

    // 1. API Key Authentication (sk_live_... or sk_test_...)
    if (token.startsWith('sk_live_') || token.startsWith('sk_test_')) {
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      const apiKey = await this.repository.getApiKeyByHash(hash);
      if (!apiKey) {
        return null;
      }

      return {
        tenantId: apiKey.tenant_id,
        apiKey,
        scopes: apiKey.scopes,
        actorEmail: `api_key:${apiKey.name}`
      };
    }

    // 2. JWT Dashboard Token Authentication
    // Supports standard 3-part base64 JWT payload parsing
    try {
      const parts = token.split('.');
      if (parts.length === 3) {
        const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
        const payload = JSON.parse(payloadJson);
        if (payload && payload.tenantId) {
          const defaultScopes: ApiKeyScope[] = [
            'read:products',
            'write:products',
            'read:imports',
            'write:imports',
            'read:stores',
            'write:stores'
          ];
          return {
            tenantId: payload.tenantId,
            userId: payload.sub || payload.userId,
            scopes: payload.scopes || defaultScopes,
            actorEmail: payload.email || 'user@syncpricer.io'
          };
        }
      }
    } catch {}

    return null;
  }

  /**
   * Asserts whether caller possesses required scopes
   */
  static hasScope(callerScopes: ApiKeyScope[], requiredScope: ApiKeyScope): boolean {
    if ((callerScopes as any).includes('admin')) return true;
    return callerScopes.includes(requiredScope);
  }
}
