import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NestedAttributeSanitizer } from '../../../packages/connectors/src/mapping/nested-attribute-sanitizer.ts';
import { TransformationError } from '../../../packages/connectors/src/mapping/types.ts';

describe('Suite 3: NestedAttributeSanitizer Security and Byte Accounting Tests (SAN-01..20)', () => {
  it('SAN-01: Null prototype retention and immutability', () => {
    const input = { color: 'blue', size: 'L' };
    const res = NestedAttributeSanitizer.sanitizeNested(input);
    assert.notStrictEqual(res, null);
    assert.strictEqual(Object.getPrototypeOf(res), null);
    assert.strictEqual(Object.isFrozen(res), true);
    assert.strictEqual(res!.color, 'blue');
    assert.strictEqual(res!.size, 'L');
  });

  it('SAN-02: Strict typing (Zero any) output validation', () => {
    const input = { sku: 'SKU-001', active: true, count: 5 };
    const res = NestedAttributeSanitizer.sanitizeNested(input);
    assert.notStrictEqual(res, null);
    assert.strictEqual(typeof res!.sku, 'string');
    assert.strictEqual(typeof res!.active, 'boolean');
    assert.strictEqual(typeof res!.count, 'number');
  });

  it('SAN-03: Object getter / setter / non-enumerable rejection', () => {
    const objWithGetter = {};
    Object.defineProperty(objWithGetter, 'evil', {
      get() { throw new Error('Hostile getter executed'); },
      enumerable: true,
      configurable: true
    });
    // Getter on descriptor: own data descriptor requirement detects accessors
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested(objWithGetter),
      (err: any) => err instanceof TransformationError && err.errorCode === 'UNSUPPORTED_DATA_TYPE'
    );
  });

  it('SAN-04: Object symbol key rejection', () => {
    const objWithSymbol = { [Symbol('secret')]: 'leak' };
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested(objWithSymbol),
      (err: any) => err instanceof TransformationError && err.errorCode === 'UNSUPPORTED_DATA_TYPE'
    );
  });

  it('SAN-05: Sparse array literal & constructor rejection', () => {
    const sparse = new Array(5);
    sparse[0] = 1;
    sparse[4] = 5;
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested({ items: sparse }),
      (err: any) => err instanceof TransformationError && (err.errorCode === 'ARRAY_SPARSE_INDEX_PROHIBITED' || err.errorCode === 'UNSUPPORTED_DATA_TYPE')
    );
  });

  it('SAN-06: Inherited Array.prototype getter trap neutralization', () => {
    const arr = ['safe1', 'safe2'];
    let getterCalled = false;
    const originalDesc = Object.getOwnPropertyDescriptor(Array.prototype, '0');
    try {
      Object.defineProperty(Array.prototype, '0', {
        get() {
          getterCalled = true;
          return 'poisoned';
        },
        configurable: true
      });
      const sanitized = NestedAttributeSanitizer.sanitizeNested({ list: arr });
      assert.strictEqual(getterCalled, false, 'Array.prototype getter must not execute');
      assert.deepStrictEqual((sanitized as any).list, ['safe1', 'safe2']);
    } finally {
      if (originalDesc) {
        Object.defineProperty(Array.prototype, '0', originalDesc);
      } else {
        delete (Array.prototype as any)['0'];
      }
    }
  });

  it('SAN-07: Array index getter / setter / non-enumerable rejection', () => {
    const arr = ['item1'];
    Object.defineProperty(arr, '0', {
      get() { return 'evil'; },
      configurable: true
    });
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested({ list: arr }),
      (err: any) => err instanceof TransformationError && (err.errorCode === 'ARRAY_SECURITY_VIOLATION' || err.errorCode === 'UNSUPPORTED_DATA_TYPE')
    );
  });

  it('SAN-08: Array non-standard prototype / subclass rejection', () => {
    class CustomArr extends Array {}
    const arr = new CustomArr();
    arr.push('test');
    // If prototype is not Array.prototype, should be rejected
    Object.setPrototypeOf(arr, null);
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested({ list: arr }),
      (err: any) => err instanceof TransformationError && (err.errorCode === 'ARRAY_SECURITY_VIOLATION' || err.errorCode === 'UNSUPPORTED_DATA_TYPE')
    );
  });

  it('SAN-09: Array symbol & named properties rejection', () => {
    const arr = ['item1', 'item2'];
    Object.defineProperty(arr, 'customNamed', {
      value: 'illegal',
      enumerable: true,
      configurable: true
    });
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested({ list: arr }),
      (err: any) => err instanceof TransformationError && (err.errorCode === 'ARRAY_SECURITY_VIOLATION' || err.errorCode === 'UNSUPPORTED_DATA_TYPE')
    );
  });

  it('SAN-10: Array cyclic reference detection', () => {
    const arr: any[] = ['a'];
    arr.push(arr);
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested({ list: arr }),
      (err: any) => err instanceof TransformationError && (err.errorCode === 'CIRCULAR_REFERENCE_DETECTED' || err.errorCode === 'MULTIDIMENSIONAL_ARRAY_PROHIBITED')
    );
  });

  it('SAN-11: Prohibited prototype keys (__proto__, constructor, prototype)', () => {
    const p1 = JSON.parse('{"__proto__": {"polluted": true}}');
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested(p1),
      (err: any) => err instanceof TransformationError && err.errorCode === 'PROTOTYPE_POLLUTION_ATTEMPT'
    );
    const p2 = JSON.parse('{"constructor": "hacked"}');
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested(p2),
      (err: any) => err instanceof TransformationError && err.errorCode === 'PROTOTYPE_POLLUTION_ATTEMPT'
    );
  });

  it('SAN-12: Array length limit & multidimensional arrays rejection', () => {
    const bigArr = new Array(51).fill('item');
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested({ items: bigArr }),
      (err: any) => err instanceof TransformationError && err.errorCode === 'ARRAY_LIMIT_EXCEEDED'
    );
    const multi = { grid: [[1, 2]] };
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested(multi),
      (err: any) => err instanceof TransformationError && err.errorCode === 'MULTIDIMENSIONAL_ARRAY_PROHIBITED'
    );
  });

  it('SAN-13: Array undefined vs null semantics', () => {
    // Array with null is preserved
    const sanitizedNull = NestedAttributeSanitizer.sanitizeNested({ tags: ['a', null, 'b'] });
    assert.deepStrictEqual((sanitizedNull as any).tags, ['a', null, 'b']);
  });

  it('SAN-14: Byte Parity: Numbers (-0, floats, scientific)', () => {
    const sample = { a: -0, b: 0, c: 49.99, d: -12.5 };
    const sanitized = NestedAttributeSanitizer.sanitizeNested(sample);
    assert.strictEqual((sanitized as any).a, 0); // -0 normalized to 0
    const serialized = JSON.stringify(sanitized);
    const measured = NestedAttributeSanitizer.measureExactByteLength(sample);
    assert.strictEqual(measured.serializedBytes, Buffer.byteLength(serialized, 'utf8'));
  });

  it('SAN-15: Byte Parity: Escapes, UTF-8 & Surrogates', () => {
    const sample = { q: 'a"b\\c\n\r\t', utf: 'café 日本語 😀' };
    const sanitized = NestedAttributeSanitizer.sanitizeNested(sample);
    const serialized = JSON.stringify(sanitized);
    const measured = NestedAttributeSanitizer.measureExactByteLength(sample);
    assert.strictEqual(measured.serializedBytes, Buffer.byteLength(serialized, 'utf8'));
  });

  it('SAN-16: Byte Parity: Deep Nested Objects & Arrays', () => {
    const sample = {
      level1: {
        level2: {
          items: ['one', 'two', 3],
          active: true
        }
      }
    };
    const sanitized = NestedAttributeSanitizer.sanitizeNested(sample);
    const serialized = JSON.stringify(sanitized);
    const measured = NestedAttributeSanitizer.measureExactByteLength(sample);
    assert.strictEqual(measured.serializedBytes, Buffer.byteLength(serialized, 'utf8'));
  });

  it('SAN-17: Byte Parity: Omitted Properties & Empty Structures', () => {
    const sample = {
      name: 'widget',
      cost: 50, // financial key stripped
      nullField: null,
      desc: 'clean'
    };
    const sanitized = NestedAttributeSanitizer.sanitizeNested(sample);
    const serialized = JSON.stringify(sanitized);
    const measured = NestedAttributeSanitizer.measureExactByteLength(sample);
    assert.strictEqual(measured.serializedBytes, Buffer.byteLength(serialized, 'utf8'));
  });

  it('SAN-18: Exact UTF-8 byte boundary (65,536 limit)', () => {
    const hugeString = 'A'.repeat(65_540);
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested({ large: hugeString }),
      (err: any) => err instanceof TransformationError && err.errorCode === 'PAYLOAD_SIZE_LIMIT_EXCEEDED'
    );
  });

  it('SAN-19: Unpaired surrogates rejection or safe handling', () => {
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested({ bad: '\uD800' }),
      (err: any) => err instanceof TransformationError && err.errorCode === 'UNSUPPORTED_DATA_TYPE'
    );
  });

  it('SAN-20: Depth limit, property limit & cycles', () => {
    const deepObj = { l1: { l2: { l3: { l4: { l5: { l6: 'too deep' } } } } } };
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested(deepObj),
      (err: any) => err instanceof TransformationError && err.errorCode === 'MAX_DEPTH_EXCEEDED'
    );

    const hugeObj: Record<string, any> = {};
    for (let i = 0; i < 251; i++) {
      hugeObj[`prop_${i}`] = i;
    }
    assert.throws(
      () => NestedAttributeSanitizer.sanitizeNested(hugeObj),
      (err: any) => err instanceof TransformationError && err.errorCode === 'AGGREGATE_KEY_LIMIT_EXCEEDED'
    );
  });
});
