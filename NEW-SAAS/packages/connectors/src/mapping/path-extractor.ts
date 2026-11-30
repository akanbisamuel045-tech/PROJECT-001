/**
 * SafePathExtractor — Prototype-pollution defended JSON path extractor.
 * Supports dot notation, bracket indices, wildcards ([*]), quoted keys, root ($), and fallback cascades (||).
 */

import { TransformationError } from './types.ts';

export class SafePathExtractor {
  public static readonly MAX_EXTRACTION_DEPTH = 10;

  private static readonly PROHIBITED_KEYS = new Set<string>([
    '__proto__',
    'constructor',
    'prototype'
  ]);

  /**
   * Parses a path string into an ordered array of path tokens.
   * Examples:
   *  - "attributes.pricing.retail" -> ["attributes", "pricing", "retail"]
   *  - "images[0].url" -> ["images", "0", "url"]
   *  - "variants[*].id" -> ["variants", "*", "id"]
   *  - 'attributes["product:code"]' -> ["attributes", "product:code"]
   *  - "$.data.items" -> ["data", "items"]
   */
  public static tokenizePath(path: string): readonly string[] {
    if (typeof path !== 'string') return [];
    const trimmed = path.trim();
    if (!trimmed || trimmed === '$') return [];

    let normalized = trimmed;
    if (normalized.startsWith('$.')) {
      normalized = normalized.slice(2);
    } else if (normalized.startsWith('$[')) {
      normalized = normalized.slice(1);
    }

    const tokens: string[] = [];
    let i = 0;

    while (i < normalized.length) {
      const ch = normalized[i];

      if (ch === '.') {
        i++;
        continue;
      }

      if (ch === '[') {
        i++; // skip '['
        if (i >= normalized.length) break;

        const quote = normalized[i];
        if (quote === '"' || quote === "'") {
          i++; // skip opening quote
          let key = '';
          while (i < normalized.length) {
            if (normalized[i] === '\\' && i + 1 < normalized.length) {
              key += normalized[i + 1];
              i += 2;
              continue;
            }
            if (normalized[i] === quote) {
              i++; // skip closing quote
              break;
            }
            key += normalized[i];
            i++;
          }
          // advance to ']'
          while (i < normalized.length && normalized[i] !== ']') {
            i++;
          }
          if (i < normalized.length && normalized[i] === ']') i++;
          tokens.push(key);
        } else {
          let bracketContent = '';
          while (i < normalized.length && normalized[i] !== ']') {
            bracketContent += normalized[i];
            i++;
          }
          if (i < normalized.length && normalized[i] === ']') i++;
          const cleaned = bracketContent.trim();
          if (cleaned.length > 0) {
            tokens.push(cleaned);
          }
        }
      } else {
        let segment = '';
        while (i < normalized.length && normalized[i] !== '.' && normalized[i] !== '[') {
          segment += normalized[i];
          i++;
        }
        const cleaned = segment.trim();
        if (cleaned.length > 0) {
          tokens.push(cleaned);
        }
      }
    }

    return tokens;
  }

  /**
   * Checks whether a path references any prohibited prototype key.
   */
  public static containsProhibitedKey(path: string): boolean {
    const tokens = this.tokenizePath(path);
    for (const token of tokens) {
      if (this.PROHIBITED_KEYS.has(token)) return true;
    }
    return false;
  }

  /**
   * Safely extracts a value from a nested JSON structure using dot/bracket path syntax or fallback cascades (||).
   * Throws PROTOTYPE_POLLUTION_ATTEMPT for prototype keys.
   * Throws MAX_DEPTH_EXCEEDED for paths deeper than 10.
   * Throws CIRCULAR_REFERENCE_DETECTED for circular references.
   * Returns `undefined` for missing paths.
   */
  public static extract(source: unknown, path: string): unknown {
    if (typeof path !== 'string') return undefined;
    const trimmed = path.trim();
    if (!trimmed) return undefined;

    // Handle cascading fallbacks (e.g. "pricing.sale_price || retail_price || price")
    if (trimmed.includes('||')) {
      const candidates = trimmed.split('||').map(s => s.trim()).filter(Boolean);
      return this.extractCascade(source, candidates);
    }

    if (trimmed === '$') return source;

    const tokens = this.tokenizePath(trimmed);
    if (tokens.length === 0) return undefined;

    for (const token of tokens) {
      if (this.PROHIBITED_KEYS.has(token)) {
        throw new TransformationError(
          'PROTOTYPE_POLLUTION_ATTEMPT',
          path,
          `Path '${path}' contains prohibited prototype key '${token}'`
        );
      }
    }

    if (tokens.length > this.MAX_EXTRACTION_DEPTH) {
      throw new TransformationError(
        'MAX_DEPTH_EXCEEDED',
        path,
        `Path traversal depth of ${tokens.length} exceeds maximum allowed depth of ${this.MAX_EXTRACTION_DEPTH}`
      );
    }

    return this.extractAtTokens(source, tokens, 0, new Set<unknown>());
  }

  private static extractAtTokens(
    current: unknown,
    tokens: readonly string[],
    index: number,
    visited: Set<unknown>
  ): unknown {
    if (index >= tokens.length) return current;
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }

    if (visited.has(current)) {
      throw new TransformationError(
        'CIRCULAR_REFERENCE_DETECTED',
        tokens.join('.'),
        'Circular object reference detected during path extraction'
      );
    }
    visited.add(current);

    const token = tokens[index];
    if (this.PROHIBITED_KEYS.has(token)) {
      throw new TransformationError(
        'PROTOTYPE_POLLUTION_ATTEMPT',
        token,
        `Prohibited prototype key '${token}' encountered in path traversal`
      );
    }

    if (token === '*') {
      if (!Array.isArray(current)) return undefined;
      const collected: unknown[] = [];
      for (let i = 0; i < current.length; i++) {
        const desc = Object.getOwnPropertyDescriptor(current, String(i));
        if (!desc || desc.get || desc.set || !('value' in desc)) continue;
        const branchVisited = new Set<unknown>(visited);
        const extracted = this.extractAtTokens(desc.value, tokens, index + 1, branchVisited);
        if (extracted !== undefined) {
          collected.push(extracted);
        }
      }
      return collected;
    }

    if (Array.isArray(current)) {
      if (!/^(0|[1-9]\d*)$/.test(token)) {
        return undefined;
      }
      const arrIdx = Number(token);
      if (arrIdx < 0 || arrIdx >= current.length) {
        return undefined;
      }
      const desc = Object.getOwnPropertyDescriptor(current, String(arrIdx));
      if (!desc || desc.get || desc.set || !('value' in desc)) {
        return undefined;
      }
      const branchVisited = new Set<unknown>(visited);
      return this.extractAtTokens(desc.value, tokens, index + 1, branchVisited);
    }

    // Plain object / null-proto object: inspect own data property descriptor only
    const desc = Object.getOwnPropertyDescriptor(current, token);
    if (!desc || desc.get || desc.set || !('value' in desc)) {
      return undefined;
    }

    const branchVisited = new Set<unknown>(visited);
    return this.extractAtTokens(desc.value, tokens, index + 1, branchVisited);
  }

  /**
   * Evaluates candidate paths in priority order, returning the first non-null,
   * non-undefined, non-empty-string value (preserving explicit 0 and false).
   */
  public static extractCascade(
    source: unknown,
    paths: readonly string[],
    defaultValue?: unknown
  ): unknown {
    const res = this.extractCascadeWithMatch(source, paths, defaultValue);
    return res.value;
  }

  /**
   * Variant returning both the matched path and extracted value for preview traces.
   */
  public static extractCascadeWithMatch(
    source: unknown,
    paths: readonly string[],
    defaultValue?: unknown
  ): { matchedPath: string | null; value: unknown } {
    for (const p of paths) {
      const val = this.extract(source, p);
      if (val !== undefined && val !== null && val !== '') {
        return { matchedPath: p, value: val };
      }
    }
    return { matchedPath: null, value: defaultValue };
  }
}
