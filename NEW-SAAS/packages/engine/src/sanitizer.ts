/**
 * Sanitization, normalization, and security routines for spreadsheet ingestion.
 */

/**
 * Extracts raw cell values into clean primitives, handling formula results, objects, and rich text.
 */
export function cleanCellValue(val: any): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if (val.result !== undefined) return cleanCellValue(val.result);
    if (val.text !== undefined) return cleanCellValue(val.text);
    if (val.richText && Array.isArray(val.richText)) {
      return val.richText.map((t: any) => t.text || '').join('').trim();
    }
    return String(val).trim();
  }
  return String(val).trim();
}

/**
 * Sanitizes cell text during ingestion to neutralize CSV formula injection and XSS payloads.
 * Handles cells beginning with whitespace, tabs, carriage returns, or control characters.
 * Strips formula prefix characters: =, +, -, @, |, %, \t, \r.
 * Escapes HTML characters: < to &lt;, > to &gt;.
 */
export function sanitizeCellText(val: any): string {
  if (val === null || val === undefined) return '';
  let str = String(val);
  
  // 1. Strip non-printable ASCII / unicode control characters
  str = str.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
  
  // 2. Trim whitespace (including leading tabs and spaces)
  str = str.trim();
  
  // 3. Strip formula execution prefixes if present
  str = str.replace(/^[=+\-@|%\t\r]+/, '');
  
  // 4. Neutralize script / HTML tags for XSS defense
  str = str.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return str;
}

/**
 * Sanitizes a value for safe CSV or Excel spreadsheet export.
 * Follows OWASP Formula Injection guidelines:
 * If the value (after stripping leading whitespace / control characters) begins
 * with =, +, -, @, \t, \r, |, %, it is safely prepended with a single quote (')
 * so spreadsheet applications (Excel, Google Sheets, LibreOffice Calc) render
 * it as a text literal and NEVER execute it as a formula.
 */
export function sanitizeForSpreadsheetExport(val: any): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    return String(val);
  }

  const str = String(val);

  // Allow standard pure numbers (including negative integers or decimals)
  const trimmed = str.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return trimmed;
  }

  // Inspect if string starts with formula trigger after leading whitespace or control characters
  const stripped = str.replace(/^[\s\u0000-\u0020\u007F-\u00A0]+/, '');
  if (/^[=+\-@\t\r|%]/.test(stripped)) {
    return `'${stripped}`;
  }

  return str;
}

/**
 * Normalizes an incoming SKU:
 * 1. Trims whitespace
 * 2. Strips ASCII non-printable control characters [\u0000-\u001F\u007F-\u009F]
 * 3. Converts to uppercase
 */
export function normalizeSku(rawSku: any): string {
  if (rawSku === null || rawSku === undefined) return '';
  return String(rawSku)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .trim()
    .toUpperCase();
}

/**
 * Normalizes column header text for fuzzy alias matching
 */
export function normalizeHeader(str: any): string {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .replace(/\*/g, '')
    .trim()
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

