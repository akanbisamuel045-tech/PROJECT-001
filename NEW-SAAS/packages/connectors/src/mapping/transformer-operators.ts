/**
 * TransformerOperators — Bounded pure transformation functions for SyncPricer Phase 3.2.
 * Zero eval(), zero dynamic code execution, fail-fast numeric semantics, and native RE2 execution.
 */

import { normalizeSku } from '../../../engine/src/sanitizer.ts';
import {
  TransformationError,
  type CanonicalStockStatus,
  type MonetaryParseOptions,
  type TransformStepConfig
} from './types.ts';
import { LocaleAwareMonetaryParser } from './monetary-parser.ts';
import { StorefrontDtoBuilder } from './storefront-dto-builder.ts';
import { ReDoSGuard } from './redos-guard.ts';

export interface OperatorContext {
  readonly fieldName: string;
  readonly isInventoryField?: boolean;
  readonly stockQuantity?: number;
  readonly lowStockThreshold?: number;
  readonly record?: Readonly<Record<string, unknown>>;
}

const INVENTORY_TARGET_FIELDS = new Set<string>([
  'stockQuantity',
  'stock_quantity',
  'newStockQuantity'
]);

const DEFAULT_STOCK_SYNONYMS: Readonly<Record<string, CanonicalStockStatus>> = {
  in_stock: 'in_stock',
  instock: 'in_stock',
  'in stock': 'in_stock',
  available: 'in_stock',
  active: 'in_stock',
  yes: 'in_stock',
  true: 'in_stock',
  low_stock: 'low_stock',
  lowstock: 'low_stock',
  'low stock': 'low_stock',
  limited: 'low_stock',
  few_left: 'low_stock',
  out_of_stock: 'out_of_stock',
  outofstock: 'out_of_stock',
  'out of stock': 'out_of_stock',
  sold_out: 'out_of_stock',
  soldout: 'out_of_stock',
  unavailable: 'out_of_stock',
  discontinued: 'out_of_stock',
  no: 'out_of_stock',
  false: 'out_of_stock'
};

export class TransformerOperators {
  public static readonly MAX_TEMPLATE_OUTPUT_LENGTH = 4096;

  public static apply(
    operator: string,
    value: unknown,
    params: Record<string, unknown> = {},
    record?: Record<string, unknown>
  ): unknown {
    return this.executeStep(
      value,
      { operator: operator as any, params: params as any },
      { fieldName: 'testField', record }
    );
  }

  public static executeStep(
    value: unknown,
    step: TransformStepConfig,
    context: OperatorContext
  ): unknown {
    const params = step.params ?? {};
    const field = context.fieldName;

    switch (step.operator) {
      case 'to_string':
        return this.toString(value);

      case 'trim':
        return this.trim(value);

      case 'to_number':
        return this.toNumber(value, field, params);

      case 'to_integer':
        return this.toInteger(value, field, params, context);

      case 'to_boolean':
        return this.toBoolean(value, field);

      case 'parse_price':
        return this.parsePrice(value, field, params);

      case 'cents_to_currency':
        return this.centsToCurrency(value, field);

      case 'currency_to_cents':
        return this.currencyToCents(value, field, params);

      case 'normalize_sku':
        return this.normalizeSkuOp(value);

      case 'stock_status_map':
        return this.stockStatusMap(value, field, params, context);

      case 'coalesce':
        return this.coalesce(value, params);

      case 'regex_extract':
        return this.regexExtract(value, field, params);

      case 'string_template':
        return this.stringTemplate(value, field, params, context);

      case 'value_map':
        return this.valueMap(value, params);

      default:
        throw new TransformationError(
          'UNKNOWN_OPERATOR',
          field,
          `Unknown transformation operator '${String((step as { operator: unknown }).operator)}'`
        );
    }
  }

  public static toString(value: unknown): string {
    if (value === null || value === undefined) return '';
    return String(value);
  }

  public static trim(value: unknown): string {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  public static toNumber(
    value: unknown,
    field: string,
    params: Readonly<Record<string, unknown>> = {}
  ): number {
    const hasFallback = Object.prototype.hasOwnProperty.call(params, 'fallback') && typeof params.fallback === 'number';
    const isRequired = params.isRequired === true;

    if (value === null || value === undefined || value === '') {
      if (hasFallback && !isRequired) {
        return params.fallback as number;
      }
      throw new TransformationError(
        'MISSING_REQUIRED_VALUE',
        field,
        `Numeric value for '${field}' is required and cannot be empty`,
        value
      );
    }

    if (typeof value === 'number') {
      if (!Number.isFinite(value) || Number.isNaN(value)) {
        if (hasFallback) return params.fallback as number;
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          field,
          `Value '${value}' is not a finite number`,
          value
        );
      }
      return Object.is(value, -0) ? 0 : value;
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed === '') {
        if (hasFallback && !isRequired) return params.fallback as number;
        throw new TransformationError(
          'MISSING_REQUIRED_VALUE',
          field,
          `Numeric string for '${field}' cannot be empty whitespace`,
          value
        );
      }
      if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
        if (hasFallback) return params.fallback as number;
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          field,
          `Invalid numeric string '${value}'`,
          value
        );
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
        if (hasFallback) return params.fallback as number;
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          field,
          `Value '${value}' is not a finite number`,
          value
        );
      }
      return Object.is(parsed, -0) ? 0 : parsed;
    }

    if (hasFallback) return params.fallback as number;
    throw new TransformationError(
      'INVALID_NUMERIC_VALUE',
      field,
      `Expected number or numeric string for '${field}', got ${typeof value}`,
      value
    );
  }

  public static toInteger(
    value: unknown,
    field: string,
    params: Readonly<Record<string, unknown>> = {},
    context?: OperatorContext
  ): number {
    const isInventory =
      context?.isInventoryField === true || INVENTORY_TARGET_FIELDS.has(field);
    const allowTruncate = params.allowTruncate === true && !isInventory;

    if (value === null || value === undefined || value === '') {
      throw new TransformationError(
        'MISSING_REQUIRED_VALUE',
        field,
        `Integer value for '${field}' is required and cannot be empty`,
        value
      );
    }

    if (isInventory) {
      return StorefrontDtoBuilder.validateStockQuantity(value);
    }

    if (typeof value === 'number') {
      if (!Number.isFinite(value) || Number.isNaN(value)) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Value '${value}' is not finite`, value);
      }
      if (!Number.isInteger(value)) {
        if (allowTruncate) {
          const floored = Math.trunc(value);
          if (floored < 0) {
            throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Negative integer prohibited: ${floored}`, value);
          }
          return Object.is(floored, -0) ? 0 : floored;
        }
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          field,
          `Fractional number '${value}' rejected by to_integer (allowTruncate is false)`,
          value
        );
      }
      if (value < 0) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Negative integer prohibited: ${value}`, value);
      }
      return Object.is(value, -0) ? 0 : value;
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed === '') {
        throw new TransformationError('MISSING_REQUIRED_VALUE', field, `Integer string cannot be empty`, value);
      }
      if (/^-?\d+\.\d+$/.test(trimmed)) {
        if (allowTruncate) {
          const parsed = Math.trunc(Number(trimmed));
          if (!Number.isFinite(parsed) || parsed < 0) {
            throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Negative or invalid integer '${value}'`, value);
          }
          return Object.is(parsed, -0) ? 0 : parsed;
        }
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          field,
          `Fractional input '${value}' rejected by to_integer`,
          value
        );
      }
      if (!isInventory && trimmed.startsWith('-')) {
        throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Negative integer prohibited: ${value}`, value);
      }
      return StorefrontDtoBuilder.validateStockQuantity(trimmed);
    }

    throw new TransformationError(
      'INVALID_NUMERIC_VALUE',
      field,
      `Expected integer or numeric string for '${field}', got ${typeof value}`,
      value
    );
  }

  public static toBoolean(value: unknown, field: string): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (value === 1) return true;
      if (value === 0) return false;
      throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Cannot coerce number '${value}' to boolean`, value);
    }
    if (typeof value === 'string') {
      const lower = value.trim().toLowerCase();
      if (lower === 'true' || lower === '1' || lower === 'yes' || lower === 'y' || lower === 'on') return true;
      if (lower === 'false' || lower === '0' || lower === 'no' || lower === 'n' || lower === 'off') return false;
    }
    throw new TransformationError('UNSUPPORTED_DATA_TYPE', field, `Cannot parse '${String(value)}' as boolean`, value);
  }

  public static parsePrice(
    value: unknown,
    field: string,
    params: Readonly<Record<string, unknown>> = {}
  ): number {
    const opts: Record<string, unknown> = {};
    if (params.decimalSeparator === '.' || params.decimalSeparator === ',') {
      opts.decimalSeparator = params.decimalSeparator;
    }
    if (
      params.thousandsSeparator === ',' ||
      params.thousandsSeparator === '.' ||
      params.thousandsSeparator === ' '
    ) {
      opts.thousandsSeparator = params.thousandsSeparator;
    }
    // Preserve explicit currencySymbol property presence (including undefined/null/non-strings)
    if (Object.prototype.hasOwnProperty.call(params, 'currencySymbol')) {
      opts.currencySymbol = params.currencySymbol;
    }
    return LocaleAwareMonetaryParser.parse(value, field, opts as MonetaryParseOptions);
  }

  public static centsToCurrency(value: unknown, field: string): number {
    if (value === null || value === undefined || value === '') {
      throw new TransformationError('MISSING_REQUIRED_VALUE', field, 'Cents value is required');
    }
    const rawNum =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && /^-?\d+$/.test(value.trim())
          ? Number(value.trim())
          : NaN;

    if (!Number.isFinite(rawNum) || Number.isNaN(rawNum) || !Number.isInteger(rawNum)) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Cents must be a finite integer: '${String(value)}'`, value);
    }
    if (rawNum < 0) {
      throw new TransformationError('NEGATIVE_PRICE_PROHIBITED', field, `Negative cents prohibited: ${rawNum}`, value);
    }
    const result = Number((rawNum / 100).toFixed(2));
    return Object.is(result, -0) ? 0 : result;
  }

  public static currencyToCents(
    value: unknown,
    field: string,
    params: Readonly<Record<string, unknown>> = {}
  ): number {
    const price = this.parsePrice(value, field, params);
    return Math.round(price * 100);
  }

  public static normalizeSkuOp(value: unknown): string {
    return normalizeSku(value);
  }

  public static stockStatusMap(
    value: unknown,
    field: string,
    params: Readonly<Record<string, unknown>> = {},
    context?: OperatorContext
  ): CanonicalStockStatus {
    const qty =
      typeof context?.stockQuantity === 'number'
        ? context.stockQuantity
        : typeof params.stockQuantity === 'number'
          ? params.stockQuantity
          : undefined;

    const threshold =
      context?.lowStockThreshold !== undefined
        ? context.lowStockThreshold
        : params.lowStockThreshold;

    // Physical reality rule: 0 on-hand is ALWAYS out_of_stock
    if (qty === 0) {
      StorefrontDtoBuilder.validateLowStockThreshold(threshold);
      return 'out_of_stock';
    }

    let mapped: string | undefined;
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      const normalizedKey = String(value).trim().toLowerCase();

      // Check custom explicit valueMap param first (supports both 'map' and 'mapping')
      const customMap = params.map || params.mapping;
      if (customMap && typeof customMap === 'object' && !Array.isArray(customMap)) {
        const desc = Object.getOwnPropertyDescriptor(customMap, normalizedKey);
        if (desc && typeof desc.value === 'string') {
          mapped = desc.value;
        }
      }

      if (!mapped) {
        mapped = DEFAULT_STOCK_SYNONYMS[normalizedKey];
      }

      if (!mapped && (params.defaultStatus || params.defaultValue)) {
        mapped = String(params.defaultStatus || params.defaultValue);
      }

      if (!mapped) {
        throw new TransformationError(
          'INVALID_STOCK_STATUS',
          field,
          `Unrecognized external stock status '${String(value)}'`,
          value
        );
      }
    }

    if (qty !== undefined) {
      return StorefrontDtoBuilder.validateStockStatus(mapped, qty, threshold);
    }

    if (!mapped) {
      throw new TransformationError(
        'MISSING_REQUIRED_VALUE',
        field,
        'Stock status or stockQuantity is required to resolve canonical stock status'
      );
    }

    return StorefrontDtoBuilder.validateStockStatus(mapped, 1, threshold);
  }

  public static coalesce(
    value: unknown,
    params: Readonly<Record<string, unknown>> = {}
  ): unknown {
    if (value !== null && value !== undefined && value !== '') {
      return value;
    }
    const candidates = params.values;
    if (Array.isArray(candidates)) {
      for (const candidate of candidates) {
        if (candidate !== null && candidate !== undefined && candidate !== '') {
          return candidate;
        }
      }
    }
    if (Object.prototype.hasOwnProperty.call(params, 'defaultValue')) {
      return params.defaultValue;
    }
    if (Object.prototype.hasOwnProperty.call(params, 'fallback')) {
      return params.fallback;
    }
    return value;
  }

  public static regexExtract(
    value: unknown,
    field: string,
    params: Readonly<Record<string, unknown>> = {}
  ): string | null {
    const pattern = params.pattern;
    if (typeof pattern !== 'string') {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        field,
        'regex_extract requires a string "pattern" parameter',
        pattern
      );
    }
    const groupIndex = typeof params.groupIndex === 'number' ? params.groupIndex : 1;
    return ReDoSGuard.extract(value, pattern, field, groupIndex);
  }

  public static stringTemplate(
    value: unknown,
    field: string,
    params: Readonly<Record<string, unknown>> = {},
    context?: OperatorContext
  ): string {
    const template = params.template;
    if (typeof template !== 'string') {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        field,
        'string_template requires a string "template" parameter',
        template
      );
    }

    const rendered = template.replace(/\{{1,2}\s*([a-zA-Z0-9_.-]+)\s*\}{1,2}/g, (_match, key: string) => {
      if (key === 'value') {
        return value === null || value === undefined ? '' : String(value);
      }
      if (context?.record && Object.prototype.hasOwnProperty.call(context.record, key)) {
        const desc = Object.getOwnPropertyDescriptor(context.record, key);
        if (desc && 'value' in desc && desc.value !== null && desc.value !== undefined) {
          return String(desc.value);
        }
      }
      return '';
    });

    if (rendered.length > this.MAX_TEMPLATE_OUTPUT_LENGTH) {
      throw new TransformationError(
        'INPUT_LENGTH_EXCEEDED',
        field,
        `Rendered string_template length (${rendered.length}) exceeds limit of ${this.MAX_TEMPLATE_OUTPUT_LENGTH}`
      );
    }

    return rendered;
  }

  public static valueMap(
    value: unknown,
    params: Readonly<Record<string, unknown>> = {}
  ): unknown {
    const mapObj = params.map;
    const caseInsensitive = params.caseInsensitive === true;
    const keyStr = value === null || value === undefined ? '' : String(value);

    if (mapObj && typeof mapObj === 'object' && !Array.isArray(mapObj)) {
      if (caseInsensitive) {
        const lowerTarget = keyStr.toLowerCase();
        for (const k of Object.keys(mapObj)) {
          if (k.toLowerCase() === lowerTarget) {
            const desc = Object.getOwnPropertyDescriptor(mapObj, k);
            if (desc && 'value' in desc) return desc.value;
          }
        }
      } else {
        const desc = Object.getOwnPropertyDescriptor(mapObj, keyStr);
        if (desc && 'value' in desc) return desc.value;
      }
    }

    if (Object.prototype.hasOwnProperty.call(params, 'defaultValue')) {
      return params.defaultValue;
    }

    return value;
  }
}
