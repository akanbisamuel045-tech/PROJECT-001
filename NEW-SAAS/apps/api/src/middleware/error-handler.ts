import type { ApiResponse, ProblemDetails } from '../types.ts';
import { redactSensitiveText, StaSecurityError } from '../../../../packages/database/src/index.ts';

export function sendProblemResponse(res: ApiResponse, status: number, problem: ProblemDetails): void {
  const payload = {
    type: problem.type || `https://api.syncpricer.io/errors/http-${status}`,
    title: problem.title,
    status,
    detail: redactSensitiveText(problem.detail),
    instance: problem.instance,
    code: problem.code,
    ...(problem.invalid_params ? { invalid_params: problem.invalid_params } : {})
  };

  res.writeHead(status, {
    'Content-Type': 'application/problem+json',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(payload, null, 2));
}

export function handleRouteError(err: any, res: ApiResponse, instancePath: string): void {
  if (err instanceof StaSecurityError || err?.name === 'StaSecurityError') {
    sendProblemResponse(res, err.status || 403, {
      type: `https://api.syncpricer.io/errors/${String(err.code || 'security-error').toLowerCase()}`,
      title: err.status === 401 ? 'Security Authentication Failed' : err.status === 400 ? 'Invalid Security Request' : 'Security Authorization Denied',
      status: err.status || 403,
      detail: redactSensitiveText(err.message || 'Security check failed.'),
      instance: instancePath,
      code: err.code || 'STA_SECURITY_ERROR'
    });
    return;
  }

  if (err.name === 'TenantAccessViolationError' || err.message?.includes('Security violation')) {
    sendProblemResponse(res, 403, {
      type: 'https://api.syncpricer.io/errors/forbidden',
      title: 'Tenant Boundary Access Denied',
      status: 403,
      detail: 'The requested resource belongs to another tenant or cannot be accessed.',
      instance: instancePath,
      code: 'CROSS_TENANT_VIOLATION'
    });
    return;
  }

  if (err.status === 404 || err.message?.includes('not found')) {
    sendProblemResponse(res, 404, {
      type: 'https://api.syncpricer.io/errors/not-found',
      title: 'Resource Not Found',
      status: 404,
      detail: err.message,
      instance: instancePath,
      code: 'RESOURCE_NOT_FOUND'
    });
    return;
  }

  if (err.status === 400 || err.name === 'ValidationError' || err.message?.includes('validation')) {
    sendProblemResponse(res, 400, {
      type: 'https://api.syncpricer.io/errors/validation-failed',
      title: 'Request Validation Failed',
      status: 400,
      detail: err.message,
      instance: instancePath,
      code: 'VALIDATION_ERROR',
      invalid_params: err.invalid_params
    });
    return;
  }

  // Fallback 500
  sendProblemResponse(res, 500, {
    type: 'https://api.syncpricer.io/errors/internal-server-error',
    title: 'Internal Server Error',
    status: 500,
    detail: err.message || 'An unexpected server error occurred.',
    instance: instancePath,
    code: 'INTERNAL_ERROR'
  });
}

