import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FinancialKeyMatcher } from '../../../packages/connectors/src/mapping/financial-key-matcher.ts';

describe('Suite 4: FinancialKeyMatcher Boundary and Tokenization Tests (FIN-ADV-01..12)', () => {
  it('FIN-ADV-01: Correctly identifies canonical financial stems across common casing conventions', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('cost_price'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('costPrice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('CostPrice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('wholesale_price'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('wholesalePrice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('supplier_id'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('supplierCost'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('margin'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('profit_margin'), true);
  });

  it('FIN-ADV-02: Identifies financial stems with varied delimiters (kebab, dot, space, slash)', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('cost-price'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('product.cost'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('supplier code'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('wholesale.rate'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('pricing/cost'), true);
  });

  it('FIN-ADV-03: Handles acronym boundaries (COGSAmount -> COGS Amount)', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('COGSAmount'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('totalCOGS'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('productCOGSValue'), true);
  });

  it('FIN-ADV-04: Strong compound stems take precedence over exemptions', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('accostprice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('customerwholesaleprice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('customercost'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('costumecost'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('supplier_low_cost'), true);
  });

  it('FIN-ADV-05: Concatenated financial terms match accurately', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('wholesaleprice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('landedcost'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('internalmargin'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('suppliercost'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('costprice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('unitcost'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('vendorcogs'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('cogstotal'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('buyprice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('buyingprice'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('unitcostusd'), true);
  });

  it('FIN-ADV-06: Cross-delimiter benign keys (eco_storage, iceland_edition) are preserved', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('eco_storage'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('iceland_edition'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('eco_gs_rating'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('costume_theme'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('customer_type'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('custom_color'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('costume_design'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('customer_segment'), false);
  });

  it('FIN-ADV-07: Concatenated benign mid-word occurrences are preserved', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('customertheme'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('costumetheme'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('lacoste'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('ecostyle'), false);
  });

  it('FIN-ADV-08: Repeated occurrences with trailing stem are caught', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('costumecostumecost'), true);
  });

  it('FIN-ADV-09: Repeated occurrences of purely exempt words are safe', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('costumecostume'), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('customercustomer'), false);
  });

  it('FIN-ADV-10: Two-token financial phrases match', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('buy_price'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('buying_price'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('buy price'), true);
  });

  it('FIN-ADV-11: Array index notations are stripped before inspection', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('items[0].supplier_cost'), true);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey('items[*].custom_color'), false);
  });

  it('FIN-ADV-12: Null, undefined, empty, or non-string inputs safely return false', () => {
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey(null as any), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey(undefined as any), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey(''), false);
    assert.strictEqual(FinancialKeyMatcher.isProtectedFinancialKey(12345 as any), false);
  });
});
