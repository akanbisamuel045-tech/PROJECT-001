import { cleanCellValue, sanitizeCellText, normalizeSku } from './sanitizer.ts';
import type { ParsedProductRow } from './types.ts';
import type { ImportMode, Product } from '../../database/src/types.ts';

export const HIGH_VARIANCE_PERCENT = 30; // 30% delta triggers warning
export const SEVERE_VARIANCE_PERCENT = 100; // 100% delta triggers severe warning

/**
 * Parses monetary value into a safe, positive numeric float (or integer in cents/kobo)
 */
export function parsePrice(val: any): { valid: boolean; value: number | null; error?: string } {
  if (val === null || val === undefined || val === '') {
    return { valid: false, value: null, error: 'Price is empty' };
  }

  let str = String(val).trim();
  // Strip currency symbols and formatting commas ($ , ₦ € £)
  str = str.replace(/[$₦€£,]/g, '').trim();

  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    return { valid: false, value: null, error: `Invalid numeric price format "${val}"` };
  }

  const num = parseFloat(str);
  if (isNaN(num) || !isFinite(num)) {
    return { valid: false, value: null, error: 'Price is not a finite number' };
  }

  if (num < 0) {
    return { valid: false, value: null, error: `Negative price (${num}) is not permitted` };
  }

  if (num > 1000000000) {
    return { valid: false, value: null, error: `Price exceeds maximum threshold (${num})` };
  }

  return { valid: true, value: Number(num.toFixed(2)) };
}

/**
 * Parses inventory stock quantity into non-negative integer
 */
export function parseStock(val: any): { valid: boolean; value: number; error?: string } {
  if (val === null || val === undefined || val === '') {
    return { valid: true, value: 0 }; // Default to 0
  }

  const str = String(val).trim().replace(/,/g, '');
  if (!/^\d+$/.test(str)) {
    return { valid: false, value: 0, error: `Stock quantity must be a non-negative whole integer (received "${val}")` };
  }

  const qty = parseInt(str, 10);
  return { valid: true, value: qty };
}

/**
 * Normalizes stock status string
 */
export function parseStockStatus(rawStatus: any, quantity: number): 'in_stock' | 'low_stock' | 'out_of_stock' {
  if (!rawStatus) {
    return quantity > 5 ? 'in_stock' : quantity > 0 ? 'low_stock' : 'out_of_stock';
  }
  const clean = String(rawStatus).toLowerCase().replace(/\s+/g, '_');
  if (clean === 'out_of_stock' || clean === 'outofstock' || clean === 'oos') return 'out_of_stock';
  if (clean === 'low_stock' || clean === 'lowstock') return 'low_stock';
  return 'in_stock';
}

/**
 * Validates a single parsed row against ecommerce rules and catalog state
 */
export function validateRow(
  rowData: Record<string, any>,
  rowNumber: number,
  seenSkusInFile: Map<string, number>,
  existingCatalogMap: Map<string, Product>,
  mode: ImportMode = 'all'
): ParsedProductRow {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Sanitize text fields
  const rawName = sanitizeCellText(rowData.name || '');
  const rawSku = cleanCellValue(rowData.sku || '');
  const normalizedSkuVal = normalizeSku(rawSku);

  // 2. Name validation
  if (!rawName || rawName.length < 2) {
    errors.push('Product name is required (minimum 2 characters).');
  }

  // 3. SKU validation & in-file duplicate detection
  if (!normalizedSkuVal) {
    errors.push('SKU is required.');
  } else {
    if (seenSkusInFile.has(normalizedSkuVal)) {
      const priorRow = seenSkusInFile.get(normalizedSkuVal);
      errors.push(`Duplicate SKU "${normalizedSkuVal}" detected in spreadsheet (Row ${priorRow} and Row ${rowNumber}).`);
    } else {
      seenSkusInFile.set(normalizedSkuVal, rowNumber);
    }
  }

  // 4. Retail Price validation
  let retailPrice: number | null = null;
  const priceResult = parsePrice(rowData.retail_price);
  if (!priceResult.valid) {
    errors.push(`Retail price is required: ${priceResult.error || 'Must be a valid positive number'}`);
  } else {
    retailPrice = priceResult.value;
  }

  // 5. Cost price validation (optional)
  let costPrice = 0;
  if (rowData.cost_price !== undefined && rowData.cost_price !== '') {
    const costResult = parsePrice(rowData.cost_price);
    if (!costResult.valid) {
      warnings.push(`Cost price warning: ${costResult.error}`);
    } else {
      costPrice = costResult.value || 0;
    }
  }

  // 6. Compare at price (optional)
  let compareAtPrice: number | null = null;
  if (rowData.compare_at_price !== undefined && rowData.compare_at_price !== '') {
    const compResult = parsePrice(rowData.compare_at_price);
    if (compResult.valid) {
      compareAtPrice = compResult.value;
    }
  }

  // 7. Stock quantity & status
  let stockQuantity = 0;
  const stockResult = parseStock(rowData.stock_quantity);
  if (!stockResult.valid) {
    errors.push(stockResult.error || 'Invalid stock quantity.');
  } else {
    stockQuantity = stockResult.value;
  }

  const stockStatus = parseStockStatus(rowData.stock_status, stockQuantity);

  // 8. Catalog Diffing & Action Determination
  const existing = normalizedSkuVal ? existingCatalogMap.get(normalizedSkuVal) : null;
  let action: ParsedProductRow['action'] = 'CREATE_NEW';
  let matchedProductId: string | null = null;
  let oldRetailPrice: number | null = null;
  let priceDiff: number | null = null;
  let priceDiffPercent: number | null = null;
  let oldStockQty: number | null = null;
  let varianceWarning: 'NONE' | 'HIGH' | 'SEVERE' = 'NONE';

  if (existing) {
    action = 'UPDATE_EXISTING';
    matchedProductId = existing.id;
    oldRetailPrice = existing.retail_price;
    oldStockQty = existing.stock_quantity;

    if (retailPrice !== null && oldRetailPrice > 0) {
      priceDiff = Number((retailPrice - oldRetailPrice).toFixed(2));
      priceDiffPercent = Number(((priceDiff / oldRetailPrice) * 100).toFixed(1));

      const absPercent = Math.abs(priceDiffPercent);
      if (absPercent >= SEVERE_VARIANCE_PERCENT) {
        varianceWarning = 'SEVERE';
        warnings.push(`Severe price variance (${priceDiffPercent > 0 ? '+' : ''}${priceDiffPercent}%) against current price (${oldRetailPrice}).`);
      } else if (absPercent >= HIGH_VARIANCE_PERCENT) {
        varianceWarning = 'HIGH';
        warnings.push(`High price variance (${priceDiffPercent > 0 ? '+' : ''}${priceDiffPercent}%) against current price (${oldRetailPrice}).`);
      }
    }
  }

  // Mode gating
  if (mode === 'create_only' && existing) {
    action = 'SKIPPED';
    warnings.push('Row skipped: Product already exists and mode is "create_only".');
  } else if (mode === 'update_only' && !existing) {
    action = 'SKIPPED';
    warnings.push('Row skipped: Product does not exist and mode is "update_only".');
  }

  const isValid = errors.length === 0;
  if (!isValid) {
    action = 'VALIDATION_ERROR';
  }

  return {
    row_number: rowNumber,
    raw_sku: rawSku,
    normalized_sku: normalizedSkuVal,
    name: rawName,
    brand: sanitizeCellText(rowData.brand || 'Generic'),
    category: sanitizeCellText(rowData.category || 'General'),
    retail_price: retailPrice,
    cost_price: costPrice,
    compare_at_price: compareAtPrice,
    stock_quantity: stockQuantity,
    stock_status: stockStatus,
    short_description: sanitizeCellText(rowData.short_description || ''),
    description: sanitizeCellText(rowData.description || ''),
    image_url: sanitizeCellText(rowData.image_url || ''),
    raw_data: rowData,
    is_valid: isValid,
    action,
    status_label: isValid ? (action === 'CREATE_NEW' ? 'NEW PRODUCT' : action === 'UPDATE_EXISTING' ? 'UPDATE' : 'SKIPPED') : 'ERROR',
    validation_errors: errors,
    warnings,
    matched_product_id: matchedProductId,
    old_retail_price: oldRetailPrice,
    price_diff: priceDiff,
    price_diff_percent: priceDiffPercent,
    old_stock_quantity: oldStockQty,
    variance_warning: varianceWarning,
    approval_status: 'unapproved',
    application_status: 'pending'
  };
}
