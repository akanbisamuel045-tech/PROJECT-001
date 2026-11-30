import test from 'node:test';
import assert from 'node:assert';
import {
  parsePrice,
  parseStock,
  parseStockStatus,
  validateRow,
  HIGH_VARIANCE_PERCENT,
  SEVERE_VARIANCE_PERCENT
} from '../../packages/engine/src/validators.ts';
import type { Product } from '../../packages/database/src/types.ts';

test('Validators & Row Engine Unit Tests', async (t) => {
  await t.test('parsePrice handles valid prices, currency formatting, and decimals', () => {
    assert.deepStrictEqual(parsePrice(199.99), { valid: true, value: 199.99 });
    assert.deepStrictEqual(parsePrice('  $249.50  '), { valid: true, value: 249.50 });
    assert.deepStrictEqual(parsePrice('₦310,000'), { valid: true, value: 310000 });
    assert.deepStrictEqual(parsePrice('€1,450.00'), { valid: true, value: 1450.00 });
    assert.deepStrictEqual(parsePrice('£89.95'), { valid: true, value: 89.95 });
  });

  await t.test('parsePrice rejects invalid, negative, empty, and infinite values', () => {
    assert.strictEqual(parsePrice(null).valid, false);
    assert.strictEqual(parsePrice('').valid, false);
    assert.strictEqual(parsePrice('FREE').valid, false);
    assert.strictEqual(parsePrice('NaN').valid, false);

    const negative = parsePrice(-50);
    assert.strictEqual(negative.valid, false);
    assert.match(negative.error || '', /negative/i);

    const extreme = parsePrice(2000000000);
    assert.strictEqual(extreme.valid, false);
    assert.match(extreme.error || '', /maximum threshold/i);
  });

  await t.test('parseStock validates whole numbers and defaults', () => {
    assert.deepStrictEqual(parseStock(120), { valid: true, value: 120 });
    assert.deepStrictEqual(parseStock('  45  '), { valid: true, value: 45 });
    assert.deepStrictEqual(parseStock('1,500'), { valid: true, value: 1500 });
    assert.deepStrictEqual(parseStock(''), { valid: true, value: 0 });
    assert.deepStrictEqual(parseStock(null), { valid: true, value: 0 });

    const invalid = parseStock('ten');
    assert.strictEqual(invalid.valid, false);
    assert.match(invalid.error || '', /whole integer/i);

    const negative = parseStock('-5');
    assert.strictEqual(negative.valid, false);
  });

  await t.test('parseStockStatus maps status text and quantities', () => {
    assert.strictEqual(parseStockStatus('in_stock', 50), 'in_stock');
    assert.strictEqual(parseStockStatus('out_of_stock', 0), 'out_of_stock');
    assert.strictEqual(parseStockStatus('low_stock', 3), 'low_stock');
    assert.strictEqual(parseStockStatus('oos', 0), 'out_of_stock');
    assert.strictEqual(parseStockStatus(null, 15), 'in_stock');
    assert.strictEqual(parseStockStatus(null, 3), 'low_stock');
    assert.strictEqual(parseStockStatus(null, 0), 'out_of_stock');
  });

  await t.test('validateRow detects missing required fields and sets VALIDATION_ERROR', () => {
    const seen = new Map<string, number>();
    const catalog = new Map<string, Product>();

    // Missing Name
    const r1 = validateRow({ sku: 'SKU-001', retail_price: '50.00' }, 2, seen, catalog);
    assert.strictEqual(r1.is_valid, false);
    assert.strictEqual(r1.action, 'VALIDATION_ERROR');
    assert.ok(r1.validation_errors.some(e => e.includes('Product name is required')));

    // Missing SKU
    const r2 = validateRow({ name: 'Gaming Mouse', retail_price: '50.00' }, 3, seen, catalog);
    assert.strictEqual(r2.is_valid, false);
    assert.strictEqual(r2.action, 'VALIDATION_ERROR');
    assert.ok(r2.validation_errors.some(e => e.includes('SKU is required')));

    // Missing Price
    const r3 = validateRow({ name: 'Gaming Mouse', sku: 'SKU-002' }, 4, seen, catalog);
    assert.strictEqual(r3.is_valid, false);
    assert.strictEqual(r3.action, 'VALIDATION_ERROR');
    assert.ok(r3.validation_errors.some(e => e.includes('Retail price is required')));
  });

  await t.test('validateRow detects in-file duplicate SKUs and flags row numbers', () => {
    const seen = new Map<string, number>();
    const catalog = new Map<string, Product>();

    const r1 = validateRow({ name: 'Item A', sku: 'DUPLICATE-SKU', retail_price: '100' }, 2, seen, catalog);
    assert.strictEqual(r1.is_valid, true);
    assert.strictEqual(seen.get('DUPLICATE-SKU'), 2);

    const r2 = validateRow({ name: 'Item B', sku: 'DUPLICATE-SKU', retail_price: '120' }, 7, seen, catalog);
    assert.strictEqual(r2.is_valid, false);
    assert.strictEqual(r2.action, 'VALIDATION_ERROR');
    assert.ok(r2.validation_errors.some(e => e.includes('Row 2 and Row 7')));
  });

  await t.test('validateRow diffs existing catalog and flags high / severe variance warnings', () => {
    const seen = new Map<string, number>();
    const catalog = new Map<string, Product>();

    const existingProduct: Product = {
      id: 'prod_1',
      tenant_id: 'tenant_1',
      sku: 'KEY-PRO-RGB',
      name: 'KeyPro Mechanical Keyboard',
      slug: 'keypro-mechanical-keyboard',
      retail_price: 100.00,
      cost_price: 50.00,
      currency: 'USD',
      stock_quantity: 40,
      stock_status: 'in_stock',
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    };
    catalog.set('KEY-PRO-RGB', existingProduct);

    // Normal diff (+5%)
    const r1 = validateRow({ name: 'KeyPro Mechanical Keyboard', sku: 'KEY-PRO-RGB', retail_price: '105.00' }, 2, seen, catalog);
    assert.strictEqual(r1.action, 'UPDATE_EXISTING');
    assert.strictEqual(r1.price_diff, 5.00);
    assert.strictEqual(r1.price_diff_percent, 5.0);
    assert.strictEqual(r1.variance_warning, 'NONE');

    // High variance (+35% > 30%)
    seen.clear();
    const r2 = validateRow({ name: 'KeyPro Mechanical Keyboard', sku: 'KEY-PRO-RGB', retail_price: '135.00' }, 2, seen, catalog);
    assert.strictEqual(r2.variance_warning, 'HIGH');
    assert.ok(r2.warnings.some(w => w.includes('High price variance')));

    // Severe variance (+120% > 100%)
    seen.clear();
    const r3 = validateRow({ name: 'KeyPro Mechanical Keyboard', sku: 'KEY-PRO-RGB', retail_price: '220.00' }, 2, seen, catalog);
    assert.strictEqual(r3.variance_warning, 'SEVERE');
    assert.ok(r3.warnings.some(w => w.includes('Severe price variance')));
  });

  await t.test('validateRow respects execution modes (create_only vs update_only)', () => {
    const seen = new Map<string, number>();
    const catalog = new Map<string, Product>();

    catalog.set('EXISTING-SKU', {
      id: 'prod_2',
      tenant_id: 'tenant_1',
      sku: 'EXISTING-SKU',
      name: 'Existing Item',
      slug: 'existing-item',
      retail_price: 50,
      cost_price: 25,
      currency: 'USD',
      stock_quantity: 10,
      stock_status: 'in_stock',
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    });

    // In 'create_only' mode, an existing SKU is SKIPPED
    const r1 = validateRow({ name: 'Existing Item', sku: 'EXISTING-SKU', retail_price: '55.00' }, 2, seen, catalog, 'create_only');
    assert.strictEqual(r1.action, 'SKIPPED');
    assert.ok(r1.warnings.some(w => w.includes('mode is "create_only"')));

    // In 'update_only' mode, a new SKU is SKIPPED
    seen.clear();
    const r2 = validateRow({ name: 'New Item', sku: 'BRAND-NEW-SKU', retail_price: '85.00' }, 3, seen, catalog, 'update_only');
    assert.strictEqual(r2.action, 'SKIPPED');
    assert.ok(r2.warnings.some(w => w.includes('mode is "update_only"')));
  });
});
