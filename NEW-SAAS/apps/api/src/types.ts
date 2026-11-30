import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ApiKey, ApiKeyScope } from '../../../packages/database/src/types.ts';

export interface AuthContext {
  tenantId: string;
  userId?: string;
  apiKey?: ApiKey;
  scopes: ApiKeyScope[];
  actorEmail?: string;
}

export interface ApiRequest extends IncomingMessage {
  params: Record<string, string>;
  query: Record<string, string>;
  body: any;
  rawBody: Buffer;
  auth?: AuthContext;
  idempotencyKey?: string;
  requestId: string;
}

export interface ApiResponse extends ServerResponse {
  sendJson(statusCode: number, data: any): void;
  sendProblem(statusCode: number, problem: ProblemDetails): void;
}

export type ApiHandler = (req: ApiRequest, res: ApiResponse) => Promise<void> | void;

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  code?: string;
  invalid_params?: Array<{
    name?: string;
    sku?: string;
    reason: string;
  }>;
}

export interface RouteMatch {
  handler: ApiHandler;
  params: Record<string, string>;
  requiresAuth?: boolean;
  requiredScopes?: ApiKeyScope[];
}
