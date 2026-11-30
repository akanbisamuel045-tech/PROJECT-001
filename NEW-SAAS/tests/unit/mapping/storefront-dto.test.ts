import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StorefrontDtoBuilder } from '../../../packages/connectors/src/mapping/storefront-dto-builder.ts';
import { LocaleAwareMonetaryParser } from '../../../packages/connectors/src/mapping/monetary-parser.ts';
import { TransformationError } from '../../../packages/connectors/src/mapping/types.ts';

describe('Suite 2: StorefrontDtoBuilder and Fail-Fast Numeric Safety Tests', () => {
  describe('DTO-NUM-01..18: Retail Price Validation', () => {
    it('DTO-NUM-01: Valid retail price float', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice(49.99), 49.99);
    });

    it('DTO-NUM-02: Valid retail price string US', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice('$1,299.95'), 1299.95);
    });

    it('DTO-NUM-03: Valid retail price string Euro', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice('1.299,95 €'), 1299.95);
    });

    it('DTO-NUM-04: Valid retail price ISO code & multi-char', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice('1299.95 USD'), 1299.95);
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice('R$ 49,90'), 49.9);
    });

    it('DTO-NUM-05: Configured canonical currencySymbol match', () => {
      const parsed = LocaleAwareMonetaryParser.parse('CAD 49.99', 'price', { currencySymbol: 'CAD' });
      assert.strictEqual(parsed, 49.99);
    });

    it('DTO-NUM-06: Bare numeric input with currencySymbol set', () => {
      const parsed = LocaleAwareMonetaryParser.parse('49.99', 'price', { currencySymbol: '$' });
      assert.strictEqual(parsed, 49.99);
    });

    it('DTO-NUM-07A: currencySymbol runtime type: null & explicit undefined', () => {
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(null as any),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(undefined as any),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
    });

    it('DTO-NUM-07B: currencySymbol runtime type: numbers & booleans', () => {
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(123 as any),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(0 as any),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(true as any),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(false as any),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
    });

    it('DTO-NUM-07C: currencySymbol runtime type: arrays & objects', () => {
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(['$'] as any),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol({} as any),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
    });

    it('DTO-NUM-07D: currencySymbol empty & whitespace-only strings', () => {
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(''),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol('   '),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol('\t\n'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
    });

    it('DTO-NUM-07E: currencySymbol unsupported non-empty string', () => {
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol('XYZ'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol('BTC'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
    });

    it('DTO-NUM-08: Unsupported currency marker in input', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('XYZ 49.99'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('BTC 1.50'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-NUM-09: Duplicated currency markers', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('$$49.99'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('$49.99 $'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-NUM-10: Conflicting currency markers', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('$49.99 EUR'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => LocaleAwareMonetaryParser.parse('€ 49.99', 'price', { currencySymbol: '$' }),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-NUM-11: Misplaced / embedded currency marker', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('12$99'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('12USD99'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-NUM-12: Trailing non-numeric characters', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('12.99abc'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('$12.99/mo'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-NUM-13: Malformed adjacent separators', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('12..99'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('12,,99'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-NUM-14: Ambiguous retail price string comma / dot', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('1,250'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'AMBIGUOUS_NUMERIC_FORMAT'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('1.250'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'AMBIGUOUS_NUMERIC_FORMAT'
      );
    });

    it('DTO-NUM-15: Missing retail price (undefined, null, "")', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice(undefined),
        (err: any) => err instanceof TransformationError && err.errorCode === 'MISSING_REQUIRED_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice(null),
        (err: any) => err instanceof TransformationError && err.errorCode === 'MISSING_REQUIRED_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice(''),
        (err: any) => err instanceof TransformationError && err.errorCode === 'MISSING_REQUIRED_VALUE'
      );
    });

    it('DTO-NUM-16: Invalid retail price string / NaN / Infinity', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('N/A'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice(NaN),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice(Infinity),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-NUM-17: Negative retail price', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice(-15.00),
        (err: any) => err instanceof TransformationError && err.errorCode === 'NEGATIVE_PRICE_PROHIBITED'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateRetailPrice('-15.00'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'NEGATIVE_PRICE_PROHIBITED'
      );
    });

    it('DTO-NUM-18: Explicit legitimate zero retail price', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice(0), 0);
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice('0'), 0);
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice('$0.00'), 0);
      assert.strictEqual(StorefrontDtoBuilder.validateRetailPrice(-0), 0);
    });
  });

  describe('DTO-CMP-01..05: Compare-at Price Validation', () => {
    it('DTO-CMP-01: Missing optional compareAtPrice', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateCompareAtPrice(undefined), null);
      assert.strictEqual(StorefrontDtoBuilder.validateCompareAtPrice(null), null);
      assert.strictEqual(StorefrontDtoBuilder.validateCompareAtPrice(''), null);
    });

    it('DTO-CMP-02: Valid compareAtPrice', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateCompareAtPrice('149.99'), 149.99);
      assert.strictEqual(StorefrontDtoBuilder.validateCompareAtPrice(149.99), 149.99);
    });

    it('DTO-CMP-03: Invalid compareAtPrice string', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateCompareAtPrice('invalid-compare'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-CMP-04: Negative compareAtPrice', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateCompareAtPrice('-20.00'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'NEGATIVE_PRICE_PROHIBITED'
      );
    });

    it('DTO-CMP-05: Explicit legitimate zero compareAtPrice', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateCompareAtPrice(0), 0);
      assert.strictEqual(StorefrontDtoBuilder.validateCompareAtPrice('0'), 0);
      assert.strictEqual(StorefrontDtoBuilder.validateCompareAtPrice('$0.00'), 0);
    });
  });

  describe('DTO-STK-01..07: Stock Quantity Validation', () => {
    it('DTO-STK-01: Missing stock quantity', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity(undefined),
        (err: any) => err instanceof TransformationError && err.errorCode === 'MISSING_REQUIRED_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity(null),
        (err: any) => err instanceof TransformationError && err.errorCode === 'MISSING_REQUIRED_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity(''),
        (err: any) => err instanceof TransformationError && err.errorCode === 'MISSING_REQUIRED_VALUE'
      );
    });

    it('DTO-STK-02: Explicit legitimate zero stock quantity', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateStockQuantity(0), 0);
      assert.strictEqual(StorefrontDtoBuilder.validateStockQuantity('0'), 0);
      assert.strictEqual(StorefrontDtoBuilder.validateStockQuantity(-0), 0);
    });

    it('DTO-STK-03: Valid stock integer & 3-digit groupings', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateStockQuantity(45), 45);
      assert.strictEqual(StorefrontDtoBuilder.validateStockQuantity('45'), 45);
      assert.strictEqual(StorefrontDtoBuilder.validateStockQuantity('1,000'), 1000);
      assert.strictEqual(StorefrontDtoBuilder.validateStockQuantity('1 250 000'), 1250000);
    });

    it('DTO-STK-04: Malformed stock grouping', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity('1,2'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity('1,2,3'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-STK-05: Fractional stock quantity', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity(12.5),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity('45.8'),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-STK-06: Negative / NaN / Infinity stock quantity', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity(-5),
        (err: any) => err instanceof TransformationError && err.errorCode === 'NEGATIVE_STOCK_PROHIBITED'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity(NaN),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });

    it('DTO-STK-07: Stock quantity exceeding 32-bit max', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateStockQuantity(2_147_483_648),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_NUMERIC_VALUE'
      );
    });
  });

  describe('DTO-THR & DTO-STS: Low Stock Threshold & Canonical Status', () => {
    it('DTO-THR-01: Default & valid lowStockThreshold', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateLowStockThreshold(undefined), 5);
      assert.strictEqual(StorefrontDtoBuilder.validateLowStockThreshold(0), 0);
      assert.strictEqual(StorefrontDtoBuilder.validateLowStockThreshold(10), 10);
      assert.strictEqual(StorefrontDtoBuilder.validateLowStockThreshold(10000), 10000);
    });

    it('DTO-THR-02: Invalid lowStockThreshold', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateLowStockThreshold(-1),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
      assert.throws(
        () => StorefrontDtoBuilder.validateLowStockThreshold(10001),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_CONFIGURATION'
      );
    });

    it('DTO-STS-01: Valid canonical stockStatus values', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateStockStatus('in_stock', 10, 5), 'in_stock');
      assert.strictEqual(StorefrontDtoBuilder.validateStockStatus('low_stock', 10, 5), 'low_stock');
      assert.strictEqual(StorefrontDtoBuilder.validateStockStatus('out_of_stock', 10, 5), 'out_of_stock');
    });

    it('DTO-STS-02: Invalid stockStatus string', () => {
      assert.throws(
        () => StorefrontDtoBuilder.validateStockStatus('available', 10, 5),
        (err: any) => err instanceof TransformationError && err.errorCode === 'INVALID_STOCK_STATUS'
      );
    });

    it('DTO-STS-03: Stock Precedence 1 (Physical Reality)', () => {
      // Qty: 0, External: "in_stock" -> returns out_of_stock
      assert.strictEqual(StorefrontDtoBuilder.validateStockStatus('in_stock', 0, 5), 'out_of_stock');
    });

    it('DTO-STS-04: Stock Precedence 2 (Administrative Hold)', () => {
      // Qty: 50, External: "out_of_stock" -> returns out_of_stock
      assert.strictEqual(StorefrontDtoBuilder.validateStockStatus('out_of_stock', 50, 5), 'out_of_stock');
    });

    it('DTO-STS-05: Stock Precedence 2 (Explicit External)', () => {
      // Qty: 10, External: "low_stock" -> returns low_stock
      assert.strictEqual(StorefrontDtoBuilder.validateStockStatus('low_stock', 10, 5), 'low_stock');
    });

    it('DTO-STS-06: Stock Derivation Fallback', () => {
      assert.strictEqual(StorefrontDtoBuilder.validateStockStatus(undefined, 8, 5), 'in_stock');
      assert.strictEqual(StorefrontDtoBuilder.validateStockStatus(undefined, 4, 5), 'low_stock');
    });
  });

  describe('DTO-ALW-01: Commercial Allowlist & Zero Spread Guarantee', () => {
    it('DTO-ALW-01: Completely strips costPrice, cost_price, and internal fields by construction', () => {
      const rawProduct = {
        sku: 'SKU-SECRET-01',
        name: 'Confidential Cost Product',
        retailPrice: 199.99,
        costPrice: 85.00,
        cost_price: 85.00,
        wholesalePrice: 90.00,
        supplierId: 'SUPPLIER-99',
        supplier_cost: 80.00,
        margin: 57.5,
        stockQuantity: 15,
        stockStatus: 'in_stock',
        category: 'Electronics',
        brand: 'TechBrand'
      };

      const dto = StorefrontDtoBuilder.buildStorefrontProductDto(rawProduct);

      assert.strictEqual(dto.sku, 'SKU-SECRET-01');
      assert.strictEqual(dto.name, 'Confidential Cost Product');
      assert.strictEqual(dto.retailPrice, 199.99);
      assert.strictEqual(dto.stockQuantity, 15);
      assert.strictEqual(dto.stockStatus, 'in_stock');

      assert.strictEqual('costPrice' in dto, false);
      assert.strictEqual('cost_price' in dto, false);
      assert.strictEqual('wholesalePrice' in dto, false);
      assert.strictEqual('supplierId' in dto, false);
      assert.strictEqual('supplier_cost' in dto, false);
      assert.strictEqual('margin' in dto, false);

      const jsonStr = JSON.stringify(dto);
      assert.strictEqual(jsonStr.includes('costPrice'), false);
      assert.strictEqual(jsonStr.includes('cost_price'), false);
      assert.strictEqual(jsonStr.includes('wholesalePrice'), false);
      assert.strictEqual(jsonStr.includes('supplierId'), false);
      assert.strictEqual(jsonStr.includes('margin'), false);
    });
  });
});
