/**
 * FieldMapper — Execution coordinator for bidirectional declarative field mapping.
 * Provides per-record error isolation on inbound catalog sync and strict DTO-first
 * outbound field projection ensuring zero financial data leakage.
 */

import type { ExternalProduct, ExternalVariant } from '../types.ts';
import {
  TransformationError,
  type FieldMappingRule,
  type FieldMappingTrace,
  type FieldTraceStep,
  type NullProtoJsonObject,
  type RecordMappingError,
  type StoreMappingConfiguration,
  type StorefrontInventoryUpdateDto,
  type StorefrontPriceUpdateDto,
  type StorefrontProductDto
} from './types.ts';
import { SafePathExtractor } from './path-extractor.ts';
import { TransformerOperators } from './transformer-operators.ts';
import { StorefrontDtoBuilder } from './storefront-dto-builder.ts';
import { NestedAttributeSanitizer } from './nested-attribute-sanitizer.ts';
import { MappingConfigValidator } from './mapping-validator.ts';

export interface MappedInboundProduct extends ExternalProduct {
  readonly stockStatus?: 'in_stock' | 'low_stock' | 'out_of_stock';
  readonly specifications?: NullProtoJsonObject;
  readonly customFields?: NullProtoJsonObject;
}

export interface InboundMappingExecutionResult {
  readonly products: readonly MappedInboundProduct[];
  readonly errors: readonly RecordMappingError[];
  readonly traces: readonly {
    readonly recordIndex: number;
    readonly fields: readonly FieldMappingTrace[];
  }[];
}

export class FieldMapper {
  /**
   * Executes inbound catalog mapping from an arbitrary supported JSON payload
   * into SyncPricer canonical ExternalProduct records with per-record error isolation.
   */
  public static mapInboundCatalog(
    rawPayload: unknown,
    config: StoreMappingConfiguration
  ): InboundMappingExecutionResult {
    const validation = MappingConfigValidator.validate(config);
    if (!validation.isValid) {
      const first = validation.errors[0];
      throw new TransformationError(first.errorCode, first.field, first.message);
    }

    const catalogConfig = config.inbound?.catalog;
    if (!catalogConfig) {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        'inbound.catalog',
        'Inbound catalog mapping configuration is required'
      );
    }

    const lowStockThreshold = StorefrontDtoBuilder.validateLowStockThreshold(
      config.lowStockThreshold
    );

    const extracted = SafePathExtractor.extract(rawPayload, catalogConfig.productsArrayPath);
    if (!Array.isArray(extracted)) {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        'inbound.catalog.productsArrayPath',
        `Path "${catalogConfig.productsArrayPath}" did not resolve to an array`
      );
    }

    const products: MappedInboundProduct[] = [];
    const errors: RecordMappingError[] = [];
    const traces: { recordIndex: number; fields: FieldMappingTrace[] }[] = [];

    for (let recordIndex = 0; recordIndex < extracted.length; recordIndex++) {
      const rawRecord = extracted[recordIndex];
      const fieldTraces: FieldMappingTrace[] = [];

      try {
        if (typeof rawRecord !== 'object' || rawRecord === null || Array.isArray(rawRecord)) {
          throw new TransformationError(
            'UNSUPPORTED_DATA_TYPE',
            'record',
            `Catalog record at index ${recordIndex} must be a JSON object`
          );
        }

        const mappedFields: Record<string, unknown> = Object.create(null);

        for (const rule of catalogConfig.fields) {
          const { value, trace } = this.evaluateRule(
            rawRecord,
            rule,
            mappedFields,
            lowStockThreshold
          );
          fieldTraces.push(trace);
          if (value !== undefined) {
            mappedFields[rule.targetField] = value;
          }
        }

        // Validate core canonical numeric/stock invariants
        const skuVal = mappedFields['sku'];
        if (skuVal === undefined || skuVal === null || String(skuVal).trim() === '') {
          throw new TransformationError('MISSING_REQUIRED_VALUE', 'sku', 'Mapped SKU is required');
        }
        const sku = String(skuVal).trim();

        const titleVal = mappedFields['title'] ?? mappedFields['name'];
        const title =
          titleVal !== undefined && titleVal !== null && String(titleVal).trim() !== ''
            ? String(titleVal).trim()
            : sku;

        const idVal = mappedFields['externalProductId'] ?? mappedFields['id'] ?? sku;
        const id = String(idVal);

        let variants: ExternalVariant[] = [];
        let resolvedStockStatus: 'in_stock' | 'low_stock' | 'out_of_stock' | undefined;

        if (catalogConfig.variantsArrayPath && catalogConfig.variantFields) {
          const rawVariants = SafePathExtractor.extract(rawRecord, catalogConfig.variantsArrayPath);
          if (Array.isArray(rawVariants)) {
            for (const rawVar of rawVariants) {
              const varFields: Record<string, unknown> = Object.create(null);
              for (const vRule of catalogConfig.variantFields) {
                const { value } = this.evaluateRule(
                  rawVar,
                  vRule,
                  varFields,
                  lowStockThreshold
                );
                if (value !== undefined) {
                  varFields[vRule.targetField] = value;
                }
              }
              const vPrice = StorefrontDtoBuilder.validateRetailPrice(
                varFields['retailPrice'] ?? varFields['price']
              );
              const vCompare = StorefrontDtoBuilder.validateCompareAtPrice(
                varFields['compareAtPrice']
              );
              const vStock = StorefrontDtoBuilder.validateStockQuantity(
                varFields['stockQuantity'] ?? 0
              );
              const vSku = String(varFields['sku'] ?? sku).trim();
              variants.push({
                id: String(varFields['externalVariantId'] ?? varFields['id'] ?? vSku),
                sku: vSku,
                price: vPrice,
                compareAtPrice: vCompare,
                stockQuantity: vStock,
                title: varFields['title'] ? String(varFields['title']) : undefined
              });
            }
          }
        }

        if (variants.length === 0) {
          const price = StorefrontDtoBuilder.validateRetailPrice(
            mappedFields['retailPrice'] ?? mappedFields['price']
          );
          const compareAtPrice = StorefrontDtoBuilder.validateCompareAtPrice(
            mappedFields['compareAtPrice']
          );
          const stockQuantity = StorefrontDtoBuilder.validateStockQuantity(
            mappedFields['stockQuantity']
          );

          resolvedStockStatus = StorefrontDtoBuilder.validateStockStatus(
            mappedFields['stockStatus'],
            stockQuantity,
            lowStockThreshold
          );

          variants = [
            {
              id: String(mappedFields['externalVariantId'] ?? id),
              sku,
              price,
              compareAtPrice,
              stockQuantity
            }
          ];
        }

        const specifications =
          mappedFields['specifications'] !== undefined
            ? NestedAttributeSanitizer.sanitizeNested(mappedFields['specifications'])
            : undefined;
        const customFields =
          mappedFields['customFields'] !== undefined
            ? NestedAttributeSanitizer.sanitizeNested(mappedFields['customFields'])
            : undefined;

        const product: MappedInboundProduct = {
          id,
          title,
          sku,
          status: mappedFields['status'] === 'draft' || mappedFields['status'] === 'archived'
            ? mappedFields['status']
            : 'active',
          category: mappedFields['category'] ? String(mappedFields['category']) : undefined,
          brand: mappedFields['brand'] ? String(mappedFields['brand']) : undefined,
          variants,
          ...(resolvedStockStatus ? { stockStatus: resolvedStockStatus } : {}),
          ...(specifications ? { specifications } : {}),
          ...(customFields ? { customFields } : {})
        };

        products.push(product);
      } catch (err: unknown) {
        if (err instanceof TransformationError) {
          errors.push({
            recordIndex,
            field: err.field,
            errorCode: err.errorCode,
            message: err.message,
            sourceValue: err.sourceValue
          });
        } else {
          errors.push({
            recordIndex,
            field: 'record',
            errorCode: 'UNSUPPORTED_DATA_TYPE',
            message: err instanceof Error ? err.message : String(err)
          });
        }
      }

      traces.push({ recordIndex, fields: fieldTraces });
    }

    return { products, errors, traces };
  }

  /**
   * Projects canonical storefront products through StorefrontDtoBuilder (primary allowlist)
   * and optional outbound field mapping rules. Internal financial fields are excluded by construction.
   */
  public static mapOutboundProducts(
    rawProducts: readonly unknown[],
    config?: StoreMappingConfiguration
  ): readonly Record<string, unknown>[] {
    if (config) {
      const validation = MappingConfigValidator.validate(config);
      if (!validation.isValid) {
        const first = validation.errors[0];
        throw new TransformationError(first.errorCode, first.field, first.message);
      }
    }

    const lowStockThreshold = StorefrontDtoBuilder.validateLowStockThreshold(
      config?.lowStockThreshold
    );
    const rules = config?.outbound?.productFields;

    return rawProducts.map(raw => {
      const dto: StorefrontProductDto = StorefrontDtoBuilder.buildStorefrontProductDto(raw, {
        lowStockThreshold
      });

      if (!rules || rules.length === 0) {
        return { ...dto };
      }

      const projected: Record<string, unknown> = Object.create(null);
      for (const rule of rules) {
        const { value } = this.evaluateRule(dto, rule, projected, lowStockThreshold);
        if (value !== undefined) {
          projected[rule.targetField] = value;
        }
      }
      return projected;
    });
  }

  public static mapOutboundPrices(
    rawUpdates: readonly unknown[],
    config?: StoreMappingConfiguration
  ): readonly Record<string, unknown>[] {
    if (config) {
      const validation = MappingConfigValidator.validate(config);
      if (!validation.isValid) {
        const first = validation.errors[0];
        throw new TransformationError(first.errorCode, first.field, first.message);
      }
    }

    const rules = config?.outbound?.priceFields;
    const lowStockThreshold = StorefrontDtoBuilder.validateLowStockThreshold(
      config?.lowStockThreshold
    );

    return rawUpdates.map(raw => {
      const dto: StorefrontPriceUpdateDto = StorefrontDtoBuilder.buildStorefrontPriceUpdateDto(raw);
      if (!rules || rules.length === 0) {
        return {
          sku: dto.sku,
          externalProductId: dto.externalProductId,
          externalVariantId: dto.externalVariantId,
          price: dto.newRetailPrice,
          compareAtPrice: dto.compareAtPrice ?? null
        };
      }
      const projected: Record<string, unknown> = Object.create(null);
      for (const rule of rules) {
        const { value } = this.evaluateRule(dto, rule, projected, lowStockThreshold);
        if (value !== undefined) {
          projected[rule.targetField] = value;
        }
      }
      return projected;
    });
  }

  public static mapOutboundInventory(
    rawUpdates: readonly unknown[],
    config?: StoreMappingConfiguration
  ): readonly Record<string, unknown>[] {
    if (config) {
      const validation = MappingConfigValidator.validate(config);
      if (!validation.isValid) {
        const first = validation.errors[0];
        throw new TransformationError(first.errorCode, first.field, first.message);
      }
    }

    const lowStockThreshold = StorefrontDtoBuilder.validateLowStockThreshold(
      config?.lowStockThreshold
    );
    const rules = config?.outbound?.inventoryFields;

    return rawUpdates.map(raw => {
      const dto: StorefrontInventoryUpdateDto = StorefrontDtoBuilder.buildStorefrontInventoryUpdateDto(
        raw,
        { lowStockThreshold }
      );
      if (!rules || rules.length === 0) {
        return {
          sku: dto.sku,
          externalProductId: dto.externalProductId,
          stockQuantity: dto.newStockQuantity,
          stockStatus: dto.stockStatus
        };
      }
      const projected: Record<string, unknown> = Object.create(null);
      for (const rule of rules) {
        const { value } = this.evaluateRule(dto, rule, projected, lowStockThreshold);
        if (value !== undefined) {
          projected[rule.targetField] = value;
        }
      }
      return projected;
    });
  }

  private static evaluateRule(
    source: unknown,
    rule: FieldMappingRule,
    mappedSoFar: Readonly<Record<string, unknown>>,
    lowStockThreshold: number
  ): { value: unknown; trace: FieldMappingTrace } {
    const candidatePaths: string[] = [];
    if (rule.sourcePath) candidatePaths.push(rule.sourcePath);
    if (rule.sourcePaths) {
      for (const p of rule.sourcePaths) {
        if (!candidatePaths.includes(p)) candidatePaths.push(p);
      }
    }

    const { matchedPath, value: rawValue } =
      candidatePaths.length > 0
        ? SafePathExtractor.extractCascadeWithMatch(source, candidatePaths, rule.defaultValue)
        : { matchedPath: null, value: rule.defaultValue };

    const steps: FieldTraceStep[] = [];
    let current: unknown = rawValue;

    try {
      if (rule.isRequired && (current === undefined || current === null || current === '')) {
        throw new TransformationError(
          'MISSING_REQUIRED_VALUE',
          rule.targetField,
          `Required field '${rule.targetField}' is missing`
        );
      }

      if (rule.transformChain && rule.transformChain.length > 0) {
        const isOptionalAbsent =
          !rule.isRequired && (current === undefined || current === null || current === '');

        for (const step of rule.transformChain) {
          if (isOptionalAbsent && step.operator !== 'coalesce') {
            break;
          }
          const inputBefore = current;
          const stockQty =
            typeof mappedSoFar['stockQuantity'] === 'number'
              ? mappedSoFar['stockQuantity']
              : undefined;
          current = TransformerOperators.executeStep(current, step, {
            fieldName: rule.targetField,
            stockQuantity: stockQty,
            lowStockThreshold,
            record: mappedSoFar
          });
          steps.push({
            operator: step.operator,
            input: inputBefore,
            output: current
          });
        }
      }

      return {
        value: current,
        trace: {
          targetField: rule.targetField,
          matchedPath,
          rawValue,
          steps,
          finalValue: current
        }
      };
    } catch (err: unknown) {
      if (err instanceof TransformationError) {
        const trace: FieldMappingTrace = {
          targetField: rule.targetField,
          matchedPath,
          rawValue,
          steps,
          finalValue: undefined,
          error: {
            errorCode: err.errorCode,
            message: err.message
          }
        };
        void trace;
        throw err;
      }
      throw err;
    }
  }
}
