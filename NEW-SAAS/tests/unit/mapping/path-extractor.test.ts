import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SafePathExtractor } from '../../../packages/connectors/src/mapping/path-extractor.ts';
import { TransformationError } from '../../../packages/connectors/src/mapping/types.ts';

describe('Suite 1: SafePathExtractor Security and Traversal Tests', () => {
  it('PATH-01: Extracts top-level and deeply nested dot paths', () => {
    const payload = {
      product: {
        meta: {
          identification: {
            sku: 'SKU-NESTED-99'
          }
        }
      }
    };
    const sku = SafePathExtractor.extract(payload, 'product.meta.identification.sku');
    assert.strictEqual(sku, 'SKU-NESTED-99');
  });

  it('PATH-02: Extracts bracket syntax with numeric indices and quoted keys', () => {
    const payload = {
      items: [
        { id: 101, name: 'Item A' },
        { id: 102, name: 'Item B' }
      ],
      'dotted.prop': {
        'hyphen-key': 'Special Value'
      }
    };

    assert.strictEqual(SafePathExtractor.extract(payload, 'items[1].name'), 'Item B');
    assert.strictEqual(SafePathExtractor.extract(payload, "['dotted.prop']['hyphen-key']"), 'Special Value');
  });

  it('PATH-03: Extracts wildcard arrays using items[*].field syntax', () => {
    const payload = {
      variants: [
        { sku: 'V-1', price: 10 },
        { sku: 'V-2', price: 20 },
        { sku: 'V-3', price: 30 }
      ]
    };
    const skus = SafePathExtractor.extract(payload, 'variants[*].sku');
    assert.deepStrictEqual(skus, ['V-1', 'V-2', 'V-3']);
  });

  it('PATH-04: Resolves cascading fallbacks', () => {
    const payload1 = { price: 49.99 };
    const payload2 = { retail_price: 39.99 };
    const payload3 = { amount: 29.99 };

    const path = 'pricing.sale_price || retail_price || price || amount';

    assert.strictEqual(SafePathExtractor.extract(payload1, path), 49.99);
    assert.strictEqual(SafePathExtractor.extract(payload2, path), 39.99);
    assert.strictEqual(SafePathExtractor.extract(payload3, path), 29.99);
  });

  it('PATH-05: Prototype pollution attempts throw PROTOTYPE_POLLUTION_ATTEMPT', () => {
    const payload = { a: { b: 1 } };

    assert.throws(
      () => SafePathExtractor.extract(payload, '__proto__.polluted'),
      (err: any) => err instanceof TransformationError && err.errorCode === 'PROTOTYPE_POLLUTION_ATTEMPT'
    );

    assert.throws(
      () => SafePathExtractor.extract(payload, 'a.constructor.prototype'),
      (err: any) => err instanceof TransformationError && err.errorCode === 'PROTOTYPE_POLLUTION_ATTEMPT'
    );

    assert.throws(
      () => SafePathExtractor.extract(payload, "items['prototype'].polluted"),
      (err: any) => err instanceof TransformationError && err.errorCode === 'PROTOTYPE_POLLUTION_ATTEMPT'
    );
  });

  it('PATH-06: Detects circular references and throws CIRCULAR_REFERENCE_DETECTED', () => {
    const objA: any = { name: 'A' };
    const objB: any = { ref: objA };
    objA.ref = objB;

    assert.throws(
      () => SafePathExtractor.extract(objA, 'ref.ref.ref.ref.ref.ref.ref.name'),
      (err: any) => err instanceof TransformationError && err.errorCode === 'CIRCULAR_REFERENCE_DETECTED'
    );
  });

  it('PATH-07: Exceeding maximum traversal depth throws MAX_DEPTH_EXCEEDED', () => {
    const payload = { a: { b: { c: { d: { e: { f: { g: { h: { i: { j: { k: 'deep' } } } } } } } } } } };

    assert.throws(
      () => SafePathExtractor.extract(payload, 'a.b.c.d.e.f.g.h.i.j.k'),
      (err: any) => err instanceof TransformationError && err.errorCode === 'MAX_DEPTH_EXCEEDED'
    );
  });

  it('PATH-08: Non-existent paths return undefined gracefully without throwing', () => {
    const payload = { product: { name: 'Widget' } };
    assert.strictEqual(SafePathExtractor.extract(payload, 'product.missing.path'), undefined);
    assert.strictEqual(SafePathExtractor.extract(null, 'product.name'), undefined);
    assert.strictEqual(SafePathExtractor.extract(undefined, 'product.name'), undefined);
  });
});
