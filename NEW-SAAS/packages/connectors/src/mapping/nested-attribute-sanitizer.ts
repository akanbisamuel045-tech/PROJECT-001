/**
 * NestedAttributeSanitizer — Hardened recursive sanitizer for nested JSON attributes.
 * Enforces null-prototype dictionaries, exact RFC 8259 / ECMA-262 UTF-8 serialized byte accounting
 * (zero double-counting; omitted structures cost 0 bytes), dense own-descriptor array security
 * (reads strictly from descriptor.value, rejecting sparse arrays & inherited getters), and cycle/size bounds.
 */

import {
  TransformationError,
  type JsonArray,
  type JsonValue,
  type NullProtoJsonObject,
  type SanitizedNestedResult
} from './types.ts';
import { FinancialKeyMatcher } from './financial-key-matcher.ts';

export interface SanitizerState {
  propertyCount: number;
  visited: Set<object>;
}

interface InternalSanitizedNode<T extends JsonValue> {
  readonly value: T;
  readonly bytes: number;
}

export class NestedAttributeSanitizer {
  public static readonly MAX_DEPTH = 5;
  public static readonly MAX_PROPERTIES = 250;
  public static readonly MAX_SERIALIZED_BYTES = 65536; // 64 KB
  public static readonly MAX_ARRAY_LENGTH = 50;
  private static readonly PROHIBITED_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

  /**
   * Deterministically calculates UTF-8 byte length for JSON-escaped strings including quotes.
   * Rejects malformed Unicode (unpaired surrogates).
   */
  public static computeJsonEscapedUtf8Length(str: string, field = 'string'): number {
    let bytes = 2; // Enclosing double quotes ""
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code === 0x22 || code === 0x5c) {
        bytes += 2; // \" or \\
      } else if (code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d) {
        bytes += 2; // \b, \t, \n, \f, \r
      } else if (code < 0x20) {
        bytes += 6; // \u00xx
      } else if (code <= 0x7f) {
        bytes += 1;
      } else if (code <= 0x7ff) {
        bytes += 2;
      } else if (code >= 0xd800 && code <= 0xdbff) {
        if (i + 1 < str.length) {
          const next = str.charCodeAt(i + 1);
          if (next >= 0xdc00 && next <= 0xdfff) {
            bytes += 4; // Valid 4-byte UTF-8 surrogate pair
            i++;
            continue;
          }
        }
        throw new TransformationError('UNSUPPORTED_DATA_TYPE', field, 'Malformed Unicode: unpaired high surrogate detected');
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        throw new TransformationError('UNSUPPORTED_DATA_TYPE', field, 'Malformed Unicode: unpaired low surrogate detected');
      } else {
        bytes += 3;
      }
    }
    return bytes;
  }

  /**
   * Normalizes finite numbers (-0 -> 0) and returns exact ECMA-262 JSON ASCII byte length.
   */
  public static normalizeAndMeasureNumber(val: number, field: string): { value: number; bytes: number } {
    if (!Number.isFinite(val) || Number.isNaN(val)) {
      throw new TransformationError('INVALID_NUMERIC_VALUE', field, `Numeric value is not finite: ${val}`, val);
    }
    const normalized = Object.is(val, -0) ? 0 : val;
    return { value: normalized, bytes: String(normalized).length };
  }

  /**
   * Public entry point returning the frozen NullProtoJsonObject (or null if null/undefined).
   */
  public static sanitizeNested(obj: unknown): NullProtoJsonObject | null {
    if (obj === null || obj === undefined) return null;
    const res = this.sanitizeNestedWithMetrics(obj);
    return res ? res.value : null;
  }

  /**
   * Measures exact UTF-8 serialized byte length of sanitized structure.
   */
  public static measureExactByteLength(obj: unknown): { serializedBytes: number } {
    if (obj === null || obj === undefined) return { serializedBytes: 0 };
    const res = this.sanitizeNestedWithMetrics(obj);
    return { serializedBytes: res ? res.exactSerializedBytes : 0 };
  }

  /**
   * Returns both the sanitized NullProtoJsonObject and its exact calculated serialized UTF-8 byte length.
   * Matches Buffer.byteLength(JSON.stringify(result.value), 'utf8').
   */
  public static sanitizeNestedWithMetrics(obj: unknown): SanitizedNestedResult | undefined {
    if (obj === null || obj === undefined) return undefined;
    const state: SanitizerState = { propertyCount: 0, visited: new Set() };
    const res = this.sanitizeObjectInternal(obj, 1, state, 0);
    if (!res) return undefined;
    return { value: res.value, exactSerializedBytes: res.bytes };
  }

  private static sanitizeObjectInternal(
    obj: unknown,
    currentDepth: number,
    state: SanitizerState,
    ancestorBytes: number
  ): InternalSanitizedNode<NullProtoJsonObject> | undefined {
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', 'nestedAttributes', 'Expected plain object');
    }

    // Defensive Prototype & Class Instance Check
    const proto = Object.getPrototypeOf(obj);
    if (proto !== null && proto !== Object.prototype) {
      throw new TransformationError(
        'UNSUPPORTED_DATA_TYPE',
        'nestedAttributes',
        `Non-plain object type rejected: ${(obj as { constructor?: { name?: string } }).constructor?.name ?? 'Unknown'}`
      );
    }

    // Symbol-Keyed Properties Check
    if (Object.getOwnPropertySymbols(obj).length > 0) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', 'nestedAttributes', 'Symbol-keyed properties are strictly prohibited');
    }

    // Cyclic Reference Check
    if (state.visited.has(obj)) {
      throw new TransformationError('CYCLIC_REFERENCE_DETECTED', 'nestedAttributes', 'Cyclic object reference detected');
    }
    state.visited.add(obj);

    try {
      if (currentDepth > this.MAX_DEPTH) {
        throw new TransformationError('MAX_DEPTH_EXCEEDED', 'nestedAttributes', `Nested object depth exceeds limit of ${this.MAX_DEPTH}`);
      }

      const result: NullProtoJsonObject = Object.create(null);
      const ownNames = Object.getOwnPropertyNames(obj);
      let localBytes = 2; // Enclosing {}
      let retainedCount = 0;

      for (const key of ownNames) {
        // 1. Prohibited Prototype Key Check
        if (this.PROHIBITED_KEYS.has(key)) {
          throw new TransformationError('PROTOTYPE_POLLUTION_ATTEMPT', key, `Prohibited prototype key '${key}' detected`);
        }

        // 2. Own Property Descriptor Check (Reject Getters/Setters/Non-Enumerable; Read Directly from descriptor.value)
        const descriptor = Object.getOwnPropertyDescriptor(obj, key);
        if (!descriptor) continue;
        if (descriptor.get || descriptor.set || !('value' in descriptor)) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', key, `Accessor properties (getters/setters) are strictly prohibited for key: "${key}"`);
        }
        if (!descriptor.enumerable) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', key, `Non-enumerable property '${key}' is prohibited`);
        }

        // 3. Aggregate Property Count Limit
        state.propertyCount++;
        if (state.propertyCount > this.MAX_PROPERTIES) {
          throw new TransformationError('AGGREGATE_KEY_LIMIT_EXCEEDED', key, `Total nested property count exceeds limit of ${this.MAX_PROPERTIES}`);
        }

        // 4. Financial Key Matching (Secondary Safeguard: omitted property contributes 0 bytes)
        if (FinancialKeyMatcher.isProtectedFinancialKey(key)) {
          continue;
        }

        // Read strictly from verified own data descriptor — never obj[key]
        const val: unknown = descriptor.value;
        if (val === undefined || val === null) {
          continue; // Omitted property contributes 0 bytes
        }

        if (typeof val === 'function' || typeof val === 'symbol' || typeof val === 'bigint') {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', key, `Unsupported property value type: ${typeof val}`);
        }

        const keyBytes = this.computeJsonEscapedUtf8Length(key, key);
        const keyPrefixBytes = (retainedCount > 0 ? 1 : 0) + keyBytes + 1; // [,] "key":

        if (Array.isArray(val)) {
          const childAncestorBytes = ancestorBytes + localBytes + keyPrefixBytes;
          const arrRes = this.sanitizeArrayInternal(val, currentDepth + 1, state, key, childAncestorBytes);
          if (!arrRes) continue; // Omitted empty array contributes 0 bytes
          localBytes += keyPrefixBytes + arrRes.bytes;
          result[key] = arrRes.value;
          retainedCount++;
        } else if (typeof val === 'object') {
          const childAncestorBytes = ancestorBytes + localBytes + keyPrefixBytes;
          const objRes = this.sanitizeObjectInternal(val, currentDepth + 1, state, childAncestorBytes);
          if (!objRes) continue; // Omitted empty object contributes 0 bytes
          localBytes += keyPrefixBytes + objRes.bytes;
          result[key] = objRes.value;
          retainedCount++;
        } else if (typeof val === 'string') {
          const valBytes = this.computeJsonEscapedUtf8Length(val, key);
          const nextLocalBytes = localBytes + keyPrefixBytes + valBytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_LIMIT_EXCEEDED', key, 'Nested attribute payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          result[key] = val;
          retainedCount++;
        } else if (typeof val === 'number') {
          const numInfo = this.normalizeAndMeasureNumber(val, key);
          const nextLocalBytes = localBytes + keyPrefixBytes + numInfo.bytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_LIMIT_EXCEEDED', key, 'Nested attribute payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          result[key] = numInfo.value;
          retainedCount++;
        } else if (typeof val === 'boolean') {
          const valBytes = val ? 4 : 5;
          const nextLocalBytes = localBytes + keyPrefixBytes + valBytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_LIMIT_EXCEEDED', key, 'Nested attribute payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          result[key] = val;
          retainedCount++;
        }
      }

      if (retainedCount === 0) return undefined; // Omitted empty object contributes 0 bytes
      return { value: Object.freeze(result), bytes: localBytes };
    } finally {
      state.visited.delete(obj);
    }
  }

  /**
   * Sanitizes arrays with strict dense own-data-descriptor verification.
   * Rejects sparse arrays, missing descriptors, accessors, symbols, named properties,
   * and unsupported prototypes. Reads element values strictly from descriptor.value.
   */
  private static sanitizeArrayInternal(
    arr: unknown,
    currentDepth: number,
    state: SanitizerState,
    parentKey: string,
    ancestorBytes: number
  ): InternalSanitizedNode<JsonArray> | undefined {
    if (!Array.isArray(arr) || Object.getPrototypeOf(arr) !== Array.prototype) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, 'Non-standard array or unsupported prototype rejected');
    }

    // Reject Symbol Properties on Array
    if (Object.getOwnPropertySymbols(arr).length > 0) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, 'Symbol-keyed properties on arrays are strictly prohibited');
    }

    // Cyclic Reference Check on Array
    if (state.visited.has(arr)) {
      throw new TransformationError('CYCLIC_REFERENCE_DETECTED', parentKey, 'Cyclic array reference detected');
    }
    state.visited.add(arr);

    try {
      if (arr.length > this.MAX_ARRAY_LENGTH) {
        throw new TransformationError('ARRAY_LIMIT_EXCEEDED', parentKey, `Array length (${arr.length}) exceeds maximum limit of ${this.MAX_ARRAY_LENGTH}`);
      }

      if (currentDepth > this.MAX_DEPTH) {
        throw new TransformationError('MAX_DEPTH_EXCEEDED', parentKey, `Array nesting depth exceeds limit of ${this.MAX_DEPTH}`);
      }

      // Reject Named / Non-Canonical Properties and Prohibited Prototype Keys on Array
      const ownNames = Object.getOwnPropertyNames(arr);
      for (const propName of ownNames) {
        if (propName === 'length') continue;
        if (this.PROHIBITED_KEYS.has(propName)) {
          throw new TransformationError('PROTOTYPE_POLLUTION_ATTEMPT', parentKey, `Prohibited prototype key '${propName}' detected on array`);
        }
        if (!/^(0|[1-9]\d*)$/.test(propName) || Number(propName) >= arr.length) {
          throw new TransformationError('ARRAY_SECURITY_VIOLATION', parentKey, `Named or non-index property '${propName}' on array is prohibited`);
        }
      }

      const sanitized: JsonValue[] = [];
      const appendItem = (val: JsonValue) => {
        Object.defineProperty(sanitized, sanitized.length, {
          value: val,
          writable: true,
          enumerable: true,
          configurable: true
        });
      };
      let localBytes = 2; // Enclosing []

      for (let idx = 0; idx < arr.length; idx++) {
        // Strict Dense Own Data Descriptor Verification — NEVER read arr[idx]
        const descriptor = Object.getOwnPropertyDescriptor(arr, String(idx));
        if (!descriptor) {
          throw new TransformationError('ARRAY_SPARSE_INDEX_PROHIBITED', parentKey, `Sparse array hole detected at index ${idx}`);
        }
        if (descriptor.get || descriptor.set || !('value' in descriptor)) {
          throw new TransformationError('ARRAY_SECURITY_VIOLATION', parentKey, `Accessor property (getter/setter) on array index ${idx} is prohibited`);
        }
        if (!descriptor.enumerable) {
          throw new TransformationError('ARRAY_SECURITY_VIOLATION', parentKey, `Non-enumerable array index ${idx} is prohibited`);
        }

        const item: unknown = descriptor.value;

        if (item === undefined) {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, 'Undefined is prohibited in array elements');
        }
        if (Array.isArray(item)) {
          throw new TransformationError('MULTIDIMENSIONAL_ARRAY_PROHIBITED', parentKey, 'Multidimensional arrays are strictly prohibited');
        }
        if (typeof item === 'function' || typeof item === 'symbol' || typeof item === 'bigint') {
          throw new TransformationError('UNSUPPORTED_DATA_TYPE', parentKey, `Unsupported array element type: ${typeof item}`);
        }

        const commaBytes = sanitized.length > 0 ? 1 : 0;

        if (item === null) {
          const nextLocalBytes = localBytes + commaBytes + 4; // null
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_LIMIT_EXCEEDED', parentKey, 'Array payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          appendItem(null);
        } else if (typeof item === 'object') {
          const childAncestorBytes = ancestorBytes + localBytes + commaBytes;
          const nested = this.sanitizeObjectInternal(item, currentDepth + 1, state, childAncestorBytes);
          if (!nested) continue; // Omitted empty nested object contributes 0 bytes
          localBytes += commaBytes + nested.bytes;
          appendItem(nested.value);
        } else if (typeof item === 'string') {
          const itemBytes = this.computeJsonEscapedUtf8Length(item, parentKey);
          const nextLocalBytes = localBytes + commaBytes + itemBytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_LIMIT_EXCEEDED', parentKey, 'Array payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          appendItem(item);
        } else if (typeof item === 'number') {
          const numInfo = this.normalizeAndMeasureNumber(item, parentKey);
          const nextLocalBytes = localBytes + commaBytes + numInfo.bytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_LIMIT_EXCEEDED', parentKey, 'Array payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          appendItem(numInfo.value);
        } else if (typeof item === 'boolean') {
          const itemBytes = item ? 4 : 5;
          const nextLocalBytes = localBytes + commaBytes + itemBytes;
          if (ancestorBytes + nextLocalBytes > this.MAX_SERIALIZED_BYTES) {
            throw new TransformationError('PAYLOAD_SIZE_LIMIT_EXCEEDED', parentKey, 'Array payload exceeds maximum limit of 64KB');
          }
          localBytes = nextLocalBytes;
          appendItem(item);
        }
      }

      if (sanitized.length === 0) return undefined; // Omitted empty array contributes 0 bytes
      return { value: Object.freeze(sanitized), bytes: localBytes };
    } finally {
      state.visited.delete(arr);
    }
  }
}
