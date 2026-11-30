/**
 * SyncPricer UCWIF Header Security Validator & Injection Protector
 * Enforces RFC 7230 header token validation, prevents CRLF header injection,
 * and handles credential masking for logs and responses.
 */

export interface HeaderValidationResult {
  isValid: boolean;
  sanitizedHeaders?: Record<string, string>;
  error?: string;
}

// RFC 7230 Valid Header Field Name token: 1*tchar
// tchar = "!" / "#" / "$" / "%" / "&" / "'" / "*" / "+" / "-" / "." /
//         "^" / "_" / "`" / "|" / "~" / DIGIT / ALPHA
const RFC7230_HEADER_NAME_REGEX = /^[a-zA-Z0-9!#$%&'*+\-.^_`|~]+$/;

// Sensitive header names that must be redacted in logs and debugging outputs
const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'x-api-key',
  'api-key',
  'x-auth-token',
  'x-access-token',
  'x-syncpricer-signature',
  'x-wc-webhook-signature',
  'x-shopify-hmac-sha256',
  'x-secret',
  'secret',
  'token',
  'password',
  'proxy-authorization'
]);

/**
 * Validates and sanitizes a dictionary of custom HTTP request headers.
 * Blocks CRLF characters (\r, \n) and invalid RFC 7230 header tokens.
 */
export function validateAndSanitizeHeaders(headers: Record<string, any> = {}): HeaderValidationResult {
  const sanitized: Record<string, string> = {};

  for (const [key, rawVal] of Object.entries(headers)) {
    // 1. Validate Header Name
    const cleanKey = String(key).trim();
    if (!cleanKey) {
      return { isValid: false, error: 'Custom header name cannot be empty' };
    }

    if (cleanKey.includes('\r') || cleanKey.includes('\n')) {
      return { isValid: false, error: `CRLF injection detected in header name: "${cleanKey}"` };
    }

    if (!RFC7230_HEADER_NAME_REGEX.test(cleanKey)) {
      return {
        isValid: false,
        error: `Invalid header name: "${cleanKey}". Header names must comply with RFC 7230 tokens.`
      };
    }

    // 2. Validate Header Value
    if (rawVal === undefined || rawVal === null) {
      continue;
    }

    const valStr = String(rawVal);
    if (valStr.includes('\r') || valStr.includes('\n')) {
      return {
        isValid: false,
        error: `CRLF injection detected in value for header "${cleanKey}". Carriage returns and newlines are strictly prohibited.`
      };
    }

    // Reject NULL bytes or dangerous unprintable control characters (< 0x20 except 0x09 horizontal tab)
    for (let i = 0; i < valStr.length; i++) {
      const code = valStr.charCodeAt(i);
      if (code < 0x20 && code !== 0x09) {
        return {
          isValid: false,
          error: `Unprintable control character (0x${code.toString(16)}) detected in value for header "${cleanKey}".`
        };
      }
    }

    sanitized[cleanKey] = valStr;
  }

  return { isValid: true, sanitizedHeaders: sanitized };
}

/**
 * Redacts sensitive authentication header values to '********' for safe logging.
 */
export function maskHeaders(headers: Record<string, string>): Record<string, string> {
  const masked: Record<string, string> = {};

  for (const [key, value] of Object.entries(headers)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_HEADER_NAMES.has(lowerKey) || lowerKey.includes('secret') || lowerKey.includes('token') || lowerKey.includes('key')) {
      masked[key] = '********';
    } else {
      masked[key] = value;
    }
  }

  return masked;
}
