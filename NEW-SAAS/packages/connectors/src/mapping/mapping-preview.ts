/**
 * MappingPreviewService — Dry-run mapping execution against supplied sample JSON payloads.
 * Strictly offline (zero remote HTTP fetches) and read-only (never activates or persists configs).
 */

import type {
  FieldMappingTrace,
  MappingValidationResult,
  RecordMappingError,
  StoreMappingConfiguration
} from './types.ts';
import { MappingConfigValidator } from './mapping-validator.ts';
import { FieldMapper, type MappedInboundProduct } from './field-mapper.ts';

export interface MappingPreviewResult {
  readonly isDryRun: true;
  readonly autoActivated: false;
  readonly validation: MappingValidationResult;
  readonly transformedProducts: readonly MappedInboundProduct[];
  readonly errors: readonly RecordMappingError[];
  readonly traces: readonly {
    readonly recordIndex: number;
    readonly fields: readonly FieldMappingTrace[];
  }[];
  readonly summary: {
    readonly totalRecords: number;
    readonly succeededCount: number;
    readonly failedCount: number;
  };
}

export class MappingPreviewService {
  /**
   * Executes a dry-run preview of an inbound mapping configuration against a supplied
   * sample JSON payload. Does NOT fetch remote URLs and does NOT persist or activate mappings.
   */
  public static previewInbound(
    samplePayload: unknown,
    config: StoreMappingConfiguration
  ): MappingPreviewResult {
    const validation = MappingConfigValidator.validate(config);
    if (!validation.isValid) {
      return {
        isDryRun: true,
        autoActivated: false,
        validation,
        transformedProducts: [],
        errors: [],
        traces: [],
        summary: {
          totalRecords: 0,
          succeededCount: 0,
          failedCount: 0
        }
      };
    }

    const mapped = FieldMapper.mapInboundCatalog(samplePayload, config);
    return {
      isDryRun: true,
      autoActivated: false,
      validation,
      transformedProducts: mapped.products,
      errors: mapped.errors,
      traces: mapped.traces,
      summary: {
        totalRecords: mapped.products.length + mapped.errors.length,
        succeededCount: mapped.products.length,
        failedCount: mapped.errors.length
      }
    };
  }
}
