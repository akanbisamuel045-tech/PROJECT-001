/**
 * LocaleAwareMonetaryParser — Shared monetary parser for retailPrice, compareAtPrice, and parse_price.
 * Currency markers serve strictly as validation and stripping hints; parse() returns a pure 2-decimal finite number
 * and does NOT preserve or return currency identity.
 */

import { TransformationError, type MonetaryParseOptions } from './types.ts';

export class LocaleAwareMonetaryParser {
  // Ordered longest-first so multi-char symbols ('R$', 'zł', 'kr') match before single-char symbols ('$')
  public static readonly SUPPORTED_CURRENCY_SYMBOLS = [
    'R$', 'zł', 'kr', '$', '€', '£', '¥', '₦', '₹', '₩', '₱', '₴', '₫'
  ] as const;

  public static readonly SUPPORTED_CURRENCY_CODES = [
    'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'NGN', 'INR', 'CHF', 'CNY', 'BRL', 'PLN', 'SEK', 'NOK', 'DKK'
  ] as const;

  public static readonly SUPPORTED_CURRENCY_SYMBOL_SET = new Set<string>(
    LocaleAwareMonetaryParser.SUPPORTED_CURRENCY_SYMBOLS
  );

  public static readonly SUPPORTED_CURRENCY_CODE_SET = new Set<string>(
    LocaleAwareMonetaryParser.SUPPORTED_CURRENCY_CODES
  );

  /**
   * Validates runtime type and canonical membership of options.currencySymbol
   * before performing any string operation. Rejects null, explicitly supplied undefined,
   * numbers, booleans, arrays, objects, empty/whitespace-only strings, and unsupported
   * markers with INVALID_CONFIGURATION.
   */
  public static validateConfiguredCurrencySymbol(rawMarker: unknown): string {
    if (typeof rawMarker !== 'string') {
      const receivedType =
        rawMarker === null ? 'null' : Array.isArray(rawMarker) ? 'array' : typeof rawMarker;
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        'currencySymbol',
        `currencySymbol must be a non-empty string, received ${receivedType}`,
        rawMarker
      );
    }
    const trimmed = rawMarker.trim();
    if (!trimmed) {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        'currencySymbol',
        'currencySymbol cannot be empty or whitespace-only',
        rawMarker
      );
    }
    if (this.SUPPORTED_CURRENCY_SYMBOL_SET.has(trimmed)) {
      return trimmed;
    }
    const upper = trimmed.toUpperCase();
    if (this.SUPPORTED_CURRENCY_CODE_SET.has(upper)) {
      return upper;
    }
    throw new TransformationError(
      'INVALID_CONFIGURATION',
      'currencySymbol',
      `Unsupported currencySymbol '${rawMarker}'. Must be a supported canonical symbol or ISO 4217 code.`,
      rawMarker
    );
  }

  /**
   * Extracts at most one canonical currency marker from either the prefix OR the suffix.
   * Rejects duplicated, conflicting, unsupported, or embedded markers.
   */
  private static stripAndValidateCurrencyMarker(
    trimmed: string,
    fieldName: string,
    configuredMarker?: string
  ): string {
    const matchBoundaryMarker = (
      str: string,
      position: 'prefix' | 'suffix'
    ): { marker: string; remainder: string } | null => {
      for (const sym of this.SUPPORTED_CURRENCY_SYMBOLS) {
        if (position === 'prefix' && str.startsWith(sym)) {
          return { marker: sym, remainder: str.slice(sym.length).trim() };
        }
        if (position === 'suffix' && str.endsWith(sym)) {
          return { marker: sym, remainder: str.slice(0, str.length - sym.length).trim() };
        }
      }
      for (const code of this.SUPPORTED_CURRENCY_CODES) {
        if (
          position === 'prefix' &&
          str.length >= code.length &&
          str.slice(0, code.length).toUpperCase() === code
        ) {
          const nextChar = str[code.length];
          if (nextChar === undefined || !/[a-zA-Z]/.test(nextChar)) {
            return { marker: code, remainder: str.slice(code.length).trim() };
          }
        }
        if (
          position === 'suffix' &&
          str.length >= code.length &&
          str.slice(str.length - code.length).toUpperCase() === code
        ) {
          const prevChar = str[str.length - code.length - 1];
          if (prevChar === undefined || !/[a-zA-Z]/.test(prevChar)) {
            return { marker: code, remainder: str.slice(0, str.length - code.length).trim() };
          }
        }
      }
      return null;
    };

    const prefixMatch = matchBoundaryMarker(trimmed, 'prefix');
    const suffixMatch = matchBoundaryMarker(trimmed, 'suffix');

    if (prefixMatch && suffixMatch) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Duplicated or conflicting currency markers detected in monetary value: "${trimmed}"`,
        trimmed
      );
    }

    const activeMatch = prefixMatch ?? suffixMatch;
    if (activeMatch) {
      if (configuredMarker && activeMatch.marker !== configuredMarker) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Conflicting currency marker '${activeMatch.marker}' does not match configured '${configuredMarker}': "${trimmed}"`,
          trimmed
        );
      }
      const working = activeMatch.remainder;
      if (matchBoundaryMarker(working, 'prefix') || matchBoundaryMarker(working, 'suffix')) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Duplicated currency marker detected in monetary value: "${trimmed}"`,
          trimmed
        );
      }
      return working;
    }

    return trimmed;
  }

  /**
   * Parses monetary input into a canonical 2-decimal finite number.
   * Currency markers serve strictly as validation/stripping hints; currency identity is not returned.
   */
  public static parse(
    val: unknown,
    fieldName: string,
    options?: MonetaryParseOptions
  ): number {
    // Validate options.currencySymbol whenever explicitly supplied (including undefined/null/non-strings)
    const hasCurrencySymbolOption =
      options !== undefined &&
      options !== null &&
      Object.prototype.hasOwnProperty.call(options, 'currencySymbol');

    const configuredMarker = hasCurrencySymbolOption
      ? this.validateConfiguredCurrencySymbol((options as Record<string, unknown>).currencySymbol)
      : undefined;

    if (val === null || val === undefined || val === '') {
      throw new TransformationError(
        'MISSING_REQUIRED_VALUE',
        fieldName,
        'Monetary price value is required and cannot be empty'
      );
    }

    if (typeof val === 'number') {
      if (Number.isNaN(val) || !Number.isFinite(val)) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Monetary price is not a finite number: ${val}`,
          val
        );
      }
      if (val < 0) {
        throw new TransformationError(
          'NEGATIVE_PRICE_PROHIBITED',
          fieldName,
          `Negative monetary price (${val}) is prohibited`,
          val
        );
      }
      if (val > 2_147_483_647) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Monetary price (${val}) exceeds maximum allowed value 2147483647`,
          val
        );
      }
      const rounded = Number(val.toFixed(2));
      return Object.is(rounded, -0) ? 0 : rounded;
    }

    if (typeof val !== 'string') {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Expected string or number for monetary price, got ${typeof val}`,
        val
      );
    }

    const trimmed = val.trim();
    if (!trimmed) {
      throw new TransformationError(
        'MISSING_REQUIRED_VALUE',
        fieldName,
        'Monetary price cannot be empty whitespace',
        val
      );
    }

    const hasNegativeSign =
      /^\s*-\s*\S+/.test(trimmed) ||
      /^\s*\(\s*[^)]+\s*\)\s*$/.test(trimmed) ||
      /-\s*[$€£¥₹]/.test(trimmed) ||
      /[$€£¥₹]\s*-/.test(trimmed) ||
      /-\s*(USD|EUR|GBP|JPY|CAD|AUD|CHF|INR|CNY)\b/i.test(trimmed) ||
      /\b(USD|EUR|GBP|JPY|CAD|AUD|CHF|INR|CNY)\s*-/i.test(trimmed);

    if (hasNegativeSign) {
      throw new TransformationError(
        'NEGATIVE_PRICE_PROHIBITED',
        fieldName,
        `Negative monetary price is prohibited: "${val}"`,
        val
      );
    }

    const working = this.stripAndValidateCurrencyMarker(trimmed, fieldName, configuredMarker);
    if (!working) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Monetary value contains only a currency marker without digits: "${val}"`,
        val
      );
    }

    if (!/^[0-9., ]+$/.test(working)) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Monetary string contains unsupported, misplaced, or trailing non-numeric characters: "${val}"`,
        val
      );
    }

    if (/[., ]{2,}/.test(working) || /^[., ]$/.test(working)) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Malformed separators in monetary string: "${val}"`,
        val
      );
    }

    if (options?.decimalSeparator) {
      const dec = options.decimalSeparator;
      const thou = options.thousandsSeparator ?? (dec === '.' ? ',' : '.');
      if (dec === thou) {
        throw new TransformationError(
          'INVALID_CONFIGURATION',
          'thousandsSeparator',
          'decimalSeparator and thousandsSeparator cannot be identical'
        );
      }

      let normalized = working;
      if (thou === ' ') {
        const escapedDec = dec === '.' ? '\\.' : dec;
        const spaceRegex = new RegExp(
          `^\\d{1,3}( \\d{3})*(${escapedDec}\\d{1,4})?$|^\\d+(${escapedDec}\\d{1,4})?$`
        );
        if (!spaceRegex.test(working)) {
          throw new TransformationError(
            'INVALID_NUMERIC_VALUE',
            fieldName,
            `Malformed space grouping in monetary price: "${val}"`,
            val
          );
        }
        normalized = normalized.replace(/ /g, '');
      } else if (working.includes(thou)) {
        const escapedThou = thou === '.' ? '\\.' : thou;
        const escapedDec = dec === '.' ? '\\.' : dec;
        const groupingRegex = new RegExp(
          `^\\d{1,3}(${escapedThou}\\d{3})*(${escapedDec}\\d{1,4})?$`
        );
        if (!groupingRegex.test(working)) {
          throw new TransformationError(
            'INVALID_NUMERIC_VALUE',
            fieldName,
            `Malformed thousands grouping in monetary price: "${val}"`,
            val
          );
        }
        normalized = normalized.split(thou).join('');
      } else {
        const escapedDec = dec === '.' ? '\\.' : dec;
        const noThouRegex = new RegExp(`^\\d+(${escapedDec}\\d{1,4})?$`);
        if (!noThouRegex.test(working)) {
          throw new TransformationError(
            'INVALID_NUMERIC_VALUE',
            fieldName,
            `Invalid monetary price format: "${val}"`,
            val
          );
        }
      }

      if (dec === ',') {
        normalized = normalized.replace(',', '.');
      }

      const num = Number(normalized);
      if (Number.isNaN(num) || !Number.isFinite(num)) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Monetary price is not a finite number: "${val}"`,
          val
        );
      }
      const rounded = Number(num.toFixed(2));
      return Object.is(rounded, -0) ? 0 : rounded;
    }

    let normalized = working;
    const hasComma = working.includes(',');
    const hasDot = working.includes('.');
    const hasSpace = working.includes(' ');

    if (hasSpace) {
      if (!/^\d{1,3}( \d{3})+([.,]\d{1,2})?$/.test(working)) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Malformed space grouping in monetary price: "${val}"`,
          val
        );
      }
      normalized = working.replace(/ /g, '').replace(',', '.');
    } else if (hasComma && hasDot) {
      const lastComma = working.lastIndexOf(',');
      const lastDot = working.lastIndexOf('.');

      if (lastDot > lastComma) {
        if (!/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(working)) {
          throw new TransformationError(
            'INVALID_NUMERIC_VALUE',
            fieldName,
            `Malformed grouping in monetary price: "${val}"`,
            val
          );
        }
        normalized = working.replace(/,/g, '');
      } else {
        if (!/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(working)) {
          throw new TransformationError(
            'INVALID_NUMERIC_VALUE',
            fieldName,
            `Malformed grouping in monetary price: "${val}"`,
            val
          );
        }
        normalized = working.replace(/\./g, '').replace(',', '.');
      }
    } else if (hasComma) {
      if (/^\d+,\d{2}$/.test(working)) {
        normalized = working.replace(',', '.');
      } else if (/^\d{1,3}(,\d{3}){2,}$/.test(working)) {
        normalized = working.replace(/,/g, '');
      } else if (/^\d{1,3},\d{3}$/.test(working)) {
        throw new TransformationError(
          'AMBIGUOUS_NUMERIC_FORMAT',
          fieldName,
          `Ambiguous monetary format: "${val}". Configure explicit decimalSeparator or locale.`,
          val
        );
      } else if (/^\d+,\d{1}$/.test(working)) {
        normalized = working.replace(',', '.');
      } else {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Invalid monetary price format: "${val}"`,
          val
        );
      }
    } else if (hasDot) {
      if (/^\d+\.\d{1,2}$/.test(working)) {
        normalized = working;
      } else if (/^\d{1,3}(\.\d{3}){2,}$/.test(working)) {
        normalized = working.replace(/\./g, '');
      } else if (/^\d{1,3}\.\d{3}$/.test(working)) {
        throw new TransformationError(
          'AMBIGUOUS_NUMERIC_FORMAT',
          fieldName,
          `Ambiguous monetary format: "${val}". Configure explicit decimalSeparator or locale.`,
          val
        );
      } else {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Invalid monetary price format: "${val}"`,
          val
        );
      }
    } else {
      if (!/^\d+$/.test(working)) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          fieldName,
          `Invalid monetary price format: "${val}"`,
          val
        );
      }
    }

    const num = Number(normalized);
    if (Number.isNaN(num) || !Number.isFinite(num)) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Monetary price is not a finite number: "${val}"`,
        val
      );
    }
    if (num > 2_147_483_647) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        fieldName,
        `Monetary price (${num}) exceeds maximum allowed value 2147483647`,
        val
      );
    }
    const rounded = Number(num.toFixed(2));
    return Object.is(rounded, -0) ? 0 : rounded;
  }
}
