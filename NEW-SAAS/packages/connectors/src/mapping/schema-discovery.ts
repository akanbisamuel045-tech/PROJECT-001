/**
 * SchemaDiscoveryEngine — Heuristic JSON schema discovery from supplied sample payloads.
 * Never performs remote HTTP fetches and never auto-activates discovered mappings.
 * All suggestions require explicit merchant approval.
 */

import { COLUMN_ALIASES } from '../../../engine/src/column-aliases.ts';
import { normalizeHeader } from '../../../engine/src/sanitizer.ts';
import {
  TransformationError,
  type JsonPrimitive,
  type SchemaDiscoveryCandidate,
  type SchemaDiscoveryResult
} from './types.ts';
import { SafePathExtractor } from './path-extractor.ts';
import { FinancialKeyMatcher } from './financial-key-matcher.ts';

interface FlattenedLeaf {
  readonly path: string;
  readonly leafKey: string;
  readonly value: JsonPrimitive;
  readonly valueType: string;
}

const CANONICAL_TARGET_MAP: Readonly<Record<string, string>> = {
  sku: 'sku',
  name: 'name',
  retail_price: 'retailPrice',
  compare_at_price: 'compareAtPrice',
  stock_quantity: 'stockQuantity',
  stock_status: 'stockStatus',
  category: 'category',
  brand: 'brand',
  short_description: 'shortDescription',
  description: 'description',
  image_url: 'imageUrl'
};

const COMMON_ARRAY_PATHS = [
  'data.items',
  'data.products',
  'payload.items',
  'payload.products',
  'data',
  'products',
  'items',
  'edges'
] as const;

export class SchemaDiscoveryEngine {
  public static readonly MAX_DISCOVERY_DEPTH = 5;

  /**
   * Analyzes a supplied sample JSON payload and generates ranked mapping suggestions.
   * Suggestions ALWAYS require explicit merchant approval and are NEVER auto-activated.
   */
  public static discover(samplePayload: unknown): SchemaDiscoveryResult {
    if (samplePayload === null || samplePayload === undefined || typeof samplePayload !== 'object') {
      throw new TransformationError(
        'UNSUPPORTED_DATA_TYPE',
        'samplePayload',
        'Sample payload must be a JSON object or array'
      );
    }

    const { arrayPath, records } = this.detectProductsArray(samplePayload);
    if (records.length === 0) {
      return {
        detectedArrayPath: arrayPath,
        sampleRecordCount: 0,
        suggestions: [],
        autoActivated: false,
        requiresMerchantApproval: true
      };
    }

    const leaves: FlattenedLeaf[] = [];
    const seenPaths = new Set<string>();
    const sampleSlice = records.slice(0, 5);

    for (const rec of sampleSlice) {
      if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
        this.flattenObject(rec as Record<string, unknown>, '', 0, leaves, seenPaths);
      }
    }

    const rawScored: {
      leaf: FlattenedLeaf;
      target: string | null;
      confidence: number;
    }[] = leaves.map(leaf => {
      // Never suggest internal financial fields for storefront mapping
      if (FinancialKeyMatcher.isProtectedFinancialKey(leaf.path)) {
        return { leaf, target: null, confidence: 0 };
      }
      const { target, confidence } = this.scoreLeaf(leaf);
      return { leaf, target, confidence };
    });

    // Detect ambiguity where multiple paths compete for the same target field
    const pathsByTarget = new Map<string, string[]>();
    for (const item of rawScored) {
      if (item.target && item.confidence >= 0.5) {
        const list = pathsByTarget.get(item.target) ?? [];
        list.push(item.leaf.path);
        pathsByTarget.set(item.target, list);
      }
    }

    const suggestions: SchemaDiscoveryCandidate[] = rawScored.map(item => {
      const competing =
        item.target && (pathsByTarget.get(item.target)?.length ?? 0) > 1
          ? (pathsByTarget.get(item.target) ?? []).filter(p => p !== item.leaf.path)
          : [];

      return {
        sourcePath: item.leaf.path,
        sampleValue: item.leaf.value,
        valueType: item.leaf.valueType,
        suggestedTargetField: item.target,
        confidence: Number(item.confidence.toFixed(2)),
        isAmbiguous: competing.length > 0,
        competingPaths: competing,
        requiresMerchantApproval: true
      };
    });

    return {
      detectedArrayPath: arrayPath,
      sampleRecordCount: records.length,
      suggestions,
      autoActivated: false,
      requiresMerchantApproval: true
    };
  }

  private static detectProductsArray(samplePayload: unknown): {
    arrayPath: string;
    records: readonly unknown[];
  } {
    if (Array.isArray(samplePayload)) {
      return { arrayPath: '$', records: samplePayload };
    }

    for (const candidatePath of COMMON_ARRAY_PATHS) {
      const val = SafePathExtractor.extract(samplePayload, candidatePath);
      if (Array.isArray(val) && val.length > 0) {
        return { arrayPath: candidatePath, records: val };
      }
    }

    // Fallback: single product object wrapped as 1-element array
    return { arrayPath: '$', records: [samplePayload] };
  }

  private static flattenObject(
    obj: Record<string, unknown>,
    prefix: string,
    depth: number,
    out: FlattenedLeaf[],
    seenPaths: Set<string>
  ): void {
    if (depth > this.MAX_DISCOVERY_DEPTH) return;

    for (const key of Object.keys(obj)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const desc = Object.getOwnPropertyDescriptor(obj, key);
      if (!desc || desc.get || desc.set || !('value' in desc)) continue;

      const fullPath = prefix ? `${prefix}.${key}` : key;
      const val = desc.value;

      if (val === null || typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        if (!seenPaths.has(fullPath)) {
          seenPaths.add(fullPath);
          out.push({
            path: fullPath,
            leafKey: key,
            value: val,
            valueType: val === null ? 'null' : typeof val
          });
        }
      } else if (Array.isArray(val) && val.length > 0) {
        const first = val[0];
        if (first && typeof first === 'object' && !Array.isArray(first)) {
          this.flattenObject(
            first as Record<string, unknown>,
            `${fullPath}[0]`,
            depth + 1,
            out,
            seenPaths
          );
        }
      } else if (val && typeof val === 'object') {
        this.flattenObject(val as Record<string, unknown>, fullPath, depth + 1, out, seenPaths);
      }
    }
  }

  private static scoreLeaf(leaf: FlattenedLeaf): { target: string | null; confidence: number } {
    const normalizedLeaf = normalizeHeader(
      leaf.leafKey.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    );

    let bestTarget: string | null = null;
    let bestScore = 0;

    for (const [aliasKey, canonicalTarget] of Object.entries(CANONICAL_TARGET_MAP)) {
      const normalizedCanonical = normalizeHeader(
        canonicalTarget.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      );
      let score = 0;

      // Exact leaf match: 1.0
      if (normalizedLeaf === normalizedCanonical || normalizedLeaf === aliasKey.replace(/_/g, ' ')) {
        score = 1.0;
      } else {
        // Alias dictionary match: 0.85
        const aliases = COLUMN_ALIASES[aliasKey] ?? [];
        if (aliases.includes(normalizedLeaf)) {
          score = 0.85;
        } else {
          // Fuzzy token overlap: 0.70
          const leafWords = new Set(normalizedLeaf.split(' ').filter(Boolean));
          for (const alias of aliases) {
            const aliasWords = alias.split(' ').filter(Boolean);
            if (aliasWords.some(w => w.length >= 3 && leafWords.has(w))) {
              score = Math.max(score, 0.70);
              break;
            }
          }
        }
      }

      // Value format heuristic bonus: +0.15
      if (score > 0 && this.matchesValueHeuristic(canonicalTarget, leaf.value)) {
        score = Math.min(1.0, score + 0.15);
      }

      if (score > bestScore) {
        bestScore = score;
        bestTarget = canonicalTarget;
      }
    }

    return { target: bestTarget, confidence: bestScore };
  }

  private static matchesValueHeuristic(target: string, val: JsonPrimitive): boolean {
    if (val === null) return false;
    const str = String(val).trim();
    if (target === 'retailPrice' || target === 'compareAtPrice') {
      return typeof val === 'number' || /^[$€£¥₦₹]?\s*\d[\d.,\s]*$/.test(str);
    }
    if (target === 'stockQuantity') {
      return (typeof val === 'number' && Number.isInteger(val) && val >= 0) || /^\d{1,3}(,\d{3})*$|^\d+$/.test(str);
    }
    if (target === 'imageUrl') {
      return /^https?:\/\//i.test(str);
    }
    return false;
  }
}
