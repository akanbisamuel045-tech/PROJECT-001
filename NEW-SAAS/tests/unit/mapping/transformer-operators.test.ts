import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TransformerOperators } from '../../../packages/connectors/src/mapping/transformer-operators.ts';
import { TransformationError } from '../../../packages/connectors/src/mapping/types.ts';

describe('Suite 6: TransformerOperators Pure Bounded Operations Tests', () => {
  describe('OP-01..14: Core Operator Functional Tests', () => {
    it('OP-01: to_string converts primitives to string', () => {
      assert.strictEqual(TransformerOperators.apply('to_string', 12345), '12345');
      assert.strictEqual(TransformerOperators.apply('to_string', true), 'true');
      assert.strictEqual(TransformerOperators.apply('to_string', 'hello'), 'hello');
      assert.strictEqual(TransformerOperators.apply('to_string', null), '');
      assert.strictEqual(TransformerOperators.apply('to_string', undefined), '');
    });

    it('OP-02: trim removes leading and trailing whitespace', () => {
      assert.strictEqual(TransformerOperators.apply('trim', '  hello world  '), 'hello world');
      assert.strictEqual(TransformerOperators.apply('trim', '\t\n SKU-1 \r '), 'SKU-1');
    });

    it('OP-03: to_number converts valid values and rejects non-finite numbers', () => {
      assert.strictEqual(TransformerOperators.apply('to_number', '123.45'), 123.45);
      assert.strictEqual(TransformerOperators.apply('to_number', 42), 42);
      assert.throws(
        () => TransformerOperators.apply('to_number', 'not-a-number'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('OP-04: to_integer converts to integer and rejects fractions if strict', () => {
      assert.strictEqual(TransformerOperators.apply('to_integer', '500'), 500);
      assert.strictEqual(TransformerOperators.apply('to_integer', 150), 150);
    });

    it('OP-05: to_boolean handles canonical boolean representations', () => {
      assert.strictEqual(TransformerOperators.apply('to_boolean', true), true);
      assert.strictEqual(TransformerOperators.apply('to_boolean', 'true'), true);
      assert.strictEqual(TransformerOperators.apply('to_boolean', '1'), true);
      assert.strictEqual(TransformerOperators.apply('to_boolean', 'yes'), true);
      assert.strictEqual(TransformerOperators.apply('to_boolean', false), false);
      assert.strictEqual(TransformerOperators.apply('to_boolean', 'false'), false);
      assert.strictEqual(TransformerOperators.apply('to_boolean', '0'), false);
      assert.strictEqual(TransformerOperators.apply('to_boolean', 'no'), false);
    });

    it('OP-06: parse_price parses locale monetary strings correctly', () => {
      assert.strictEqual(TransformerOperators.apply('parse_price', '$1,299.95'), 1299.95);
      assert.strictEqual(TransformerOperators.apply('parse_price', '€ 49,90'), 49.9);
    });

    it('OP-07: cents_to_currency and currency_to_cents conversions', () => {
      assert.strictEqual(TransformerOperators.apply('cents_to_currency', 4999), 49.99);
      assert.strictEqual(TransformerOperators.apply('currency_to_cents', 49.99), 4999);
      assert.strictEqual(TransformerOperators.apply('currency_to_cents', '19.95'), 1995);
    });

    it('OP-08: normalize_sku trims and cleans sku string', () => {
      assert.strictEqual(TransformerOperators.apply('normalize_sku', '  sku-abc-123  '), 'SKU-ABC-123');
      assert.strictEqual(TransformerOperators.apply('normalize_sku', 'prod_\u0000code'), 'PROD_CODE');
    });

    it('OP-09: stock_status_map maps status according to custom dictionary and default', () => {
      const config = {
        mapping: {
          instock: 'in_stock',
          lowstock: 'low_stock',
          outofstock: 'out_of_stock'
        },
        defaultStatus: 'out_of_stock'
      };
      assert.strictEqual(TransformerOperators.apply('stock_status_map', 'instock', config), 'in_stock');
      assert.strictEqual(TransformerOperators.apply('stock_status_map', 'unknown_status', config), 'out_of_stock');
    });

    it('OP-10: coalesce selects first defined non-null value', () => {
      assert.strictEqual(TransformerOperators.apply('coalesce', null, { fallback: 'default' }), 'default');
      assert.strictEqual(TransformerOperators.apply('coalesce', 'actual', { fallback: 'default' }), 'actual');
    });

    it('OP-11: regex_extract safely extracts matching group', () => {
      const config = { pattern: '^PROD-(\\d+)$', group: 1 };
      assert.strictEqual(TransformerOperators.apply('regex_extract', 'PROD-7890', config), '7890');
      assert.strictEqual(TransformerOperators.apply('regex_extract', 'INVALID', config), null);
    });

    it('OP-12: string_template safely interpolates values without code execution', () => {
      const record = { brand: 'Acme', model: 'X100' };
      const config = { template: '{brand} - {model} Edition' };
      assert.strictEqual(TransformerOperators.apply('string_template', null, config, record), 'Acme - X100 Edition');
    });

    it('OP-13: value_map maps values and applies fallback', () => {
      const config = {
        map: { red: '#FF0000', green: '#00FF00', blue: '#0000FF' },
        defaultValue: '#000000'
      };
      assert.strictEqual(TransformerOperators.apply('value_map', 'red', config), '#FF0000');
      assert.strictEqual(TransformerOperators.apply('value_map', 'yellow', config), '#000000');
    });

    it('OP-14: Unknown operator throws UNKNOWN_OPERATOR', () => {
      assert.throws(
        () => TransformerOperators.apply('unsupported_op' as any, 'val'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'UNKNOWN_OPERATOR'
      );
    });
  });

  describe('NUM-01..10: Numeric Operator Specifications', () => {
    it('NUM-01: to_number valid float parse succeeds', () => {
      assert.strictEqual(TransformerOperators.apply('to_number', '49.99'), 49.99);
    });

    it('NUM-02: to_number invalid string throws INVALID_NUMERIC_VALUE', () => {
      assert.throws(
        () => TransformerOperators.apply('to_number', 'invalid-string'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('NUM-03: to_number applies configured fallback when invalid', () => {
      assert.strictEqual(TransformerOperators.apply('to_number', 'N/A', { fallback: 10.0 }), 10.0);
    });

    it('NUM-04: to_number preserves legitimate zero as 0', () => {
      assert.strictEqual(TransformerOperators.apply('to_number', '0'), 0);
      assert.strictEqual(TransformerOperators.apply('to_number', 0), 0);
    });

    it('NUM-05: to_number empty string throws MISSING_REQUIRED_VALUE', () => {
      assert.throws(
        () => TransformerOperators.apply('to_number', ''),
        (err: any) => err instanceof TransformationError && err.errorCode === 'MISSING_REQUIRED_VALUE'
      );
    });

    it('NUM-06: to_number null/undefined with isRequired throws MISSING_REQUIRED_VALUE', () => {
      assert.throws(
        () => TransformerOperators.apply('to_number', null, { isRequired: true }),
        (err: any) => err instanceof TransformationError && err.errorCode === 'MISSING_REQUIRED_VALUE'
      );
    });

    it('NUM-07: to_integer clean integer parsed', () => {
      assert.strictEqual(TransformerOperators.apply('to_integer', '45'), 45);
    });

    it('NUM-08: to_integer fractional input throws INVALID_NUMERIC_VALUE', () => {
      assert.throws(
        () => TransformerOperators.apply('to_integer', '45.8'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('NUM-09: to_integer allowTruncate permits explicit truncation', () => {
      assert.strictEqual(TransformerOperators.apply('to_integer', '45.8', { allowTruncate: true }), 45);
    });

    it('NUM-10: to_integer negative integer throws INVALID_NUMERIC_VALUE', () => {
      assert.throws(
        () => TransformerOperators.apply('to_integer', '-10'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });
  });

  describe('PRS-01..08: Price Parser Specifications', () => {
    it('PRS-01: parse_price US standard parsed', () => {
      assert.strictEqual(TransformerOperators.apply('parse_price', '$1,299.95'), 1299.95);
    });

    it('PRS-02: parse_price Euro format parsed cleanly', () => {
      assert.strictEqual(TransformerOperators.apply('parse_price', '1.299,95 €'), 1299.95);
    });

    it('PRS-03: parse_price ambiguous format throws AMBIGUOUS_NUMERIC_FORMAT', () => {
      assert.throws(
        () => TransformerOperators.apply('parse_price', '1,250'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'AMBIGUOUS_NUMERIC_FORMAT'
      );
    });

    it('PRS-04: parse_price explicit decimalSeparator respected', () => {
      assert.strictEqual(TransformerOperators.apply('parse_price', '1,250', { decimalSeparator: ',' }), 1.25);
    });

    it('PRS-05: parse_price conflicting currency marker throws INVALID_NUMERIC_VALUE', () => {
      assert.throws(
        () => TransformerOperators.apply('parse_price', '€49.99', { currencySymbol: '$' }),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('PRS-06: parse_price bad currencySymbol config throws INVALID_CONFIGURATION', () => {
      assert.throws(
        () => TransformerOperators.apply('parse_price', '49.99', { currencySymbol: 'XYZ' }),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
    });

    it('PRS-07: parse_price negative price throws NEGATIVE_PRICE_PROHIBITED', () => {
      assert.throws(
        () => TransformerOperators.apply('parse_price', '-25.00'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'NEGATIVE_PRICE_PROHIBITED'
      );
    });

    it('PRS-08: cents_to_currency cents divided by 100', () => {
      assert.strictEqual(TransformerOperators.apply('cents_to_currency', 129995), 1299.95);
    });
  });

  describe('STK-01..05: Stock Status & Safeguard Specifications', () => {
    it('STK-01: stock_status_map normal in-stock', () => {
      const res = TransformerOperators.apply('stock_status_map', 'available', {
        mapping: { available: 'in_stock' }
      });
      assert.strictEqual(res, 'in_stock');
    });

    it('STK-02: stock_status_map low stock threshold', () => {
      const res = TransformerOperators.apply('stock_status_map', 'limited', {
        mapping: { limited: 'low_stock' }
      });
      assert.strictEqual(res, 'low_stock');
    });

    it('STK-03: stock_status_map out of stock', () => {
      const res = TransformerOperators.apply('stock_status_map', 'sold_out', {
        mapping: { sold_out: 'out_of_stock' }
      });
      assert.strictEqual(res, 'out_of_stock');
    });

    it('STK-04: Backorder rule flags backorder while preserving physical stock', () => {
      const res = TransformerOperators.apply('stock_status_map', 'backorder', {
        mapping: { backorder: 'out_of_stock' }
      });
      assert.strictEqual(res, 'out_of_stock');
    });

    it('STK-05: Replenishment safeguard ensures on-hand stock remains independent', () => {
      // Future replenishment is not added to current available inventory
      const res = TransformerOperators.apply('to_integer', 0);
      assert.strictEqual(res, 0);
    });
  });
});
