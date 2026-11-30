/**
 * MappingConfigValidator — Design-time & persistence-time schema and security validator
 * for StoreMappingConfiguration.
 */

import {
  TransformationError,
  VALID_TRANSFORM_OPERATORS,
  type FieldMappingRule,
  type MappingValidationIssue,
  type MappingValidationResult,
  type StoreMappingConfiguration,
  type TransformStepConfig
} from './types.ts';
import { SafePathExtractor } from './path-extractor.ts';
import { StorefrontDtoBuilder } from './storefront-dto-builder.ts';
import { ReDoSGuard } from './redos-guard.ts';
import { LocaleAwareMonetaryParser } from './monetary-parser.ts';
import { FinancialKeyMatcher } from './financial-key-matcher.ts';

export class MappingConfigValidator {
  public static validate(rawConfig: unknown): MappingValidationResult {
    const errors: MappingValidationIssue[] = [];

    if (typeof rawConfig !== 'object' || rawConfig === null || Array.isArray(rawConfig)) {
      return {
        isValid: false,
        errors: [
          {
            errorCode: 'INVALID_CONFIGURATION',
            field: 'config',
            message: 'Mapping configuration must be a plain JSON object'
          }
        ]
      };
    }

    const config = rawConfig as Partial<StoreMappingConfiguration>;

    if (
      typeof config.version !== 'number' ||
      !Number.isInteger(config.version) ||
      config.version < 1
    ) {
      errors.push({
        errorCode: 'INVALID_CONFIGURATION',
        field: 'version',
        message: 'Mapping version must be a positive integer >= 1'
      });
    }

    if (Object.prototype.hasOwnProperty.call(config, 'lowStockThreshold')) {
      try {
        StorefrontDtoBuilder.validateLowStockThreshold(config.lowStockThreshold);
      } catch (err: unknown) {
        if (err instanceof TransformationError) {
          errors.push({ errorCode: err.errorCode, field: err.field, message: err.message });
        }
      }
    }

    // Validate inbound catalog config
    if (config.inbound?.catalog) {
      const cat = config.inbound.catalog;
      if (typeof cat.productsArrayPath !== 'string' || cat.productsArrayPath.trim() === '') {
        errors.push({
          errorCode: 'INVALID_CONFIGURATION',
          field: 'inbound.catalog.productsArrayPath',
          message: 'productsArrayPath must be a non-empty string'
        });
      } else if (SafePathExtractor.containsProhibitedKey(cat.productsArrayPath)) {
        errors.push({
          errorCode: 'PROTOTYPE_POLLUTION_ATTEMPT',
          field: 'inbound.catalog.productsArrayPath',
          message: `Prohibited prototype key in productsArrayPath: "${cat.productsArrayPath}"`
        });
      }

      if (!Array.isArray(cat.fields)) {
        errors.push({
          errorCode: 'INVALID_CONFIGURATION',
          field: 'inbound.catalog.fields',
          message: 'inbound.catalog.fields must be an array'
        });
      } else {
        for (const rule of cat.fields) {
          this.validateRule(rule, 'inbound', errors);
        }
      }

      if (cat.variantsArrayPath !== undefined) {
        if (typeof cat.variantsArrayPath !== 'string' || cat.variantsArrayPath.trim() === '') {
          errors.push({
            errorCode: 'INVALID_CONFIGURATION',
            field: 'inbound.catalog.variantsArrayPath',
            message: 'variantsArrayPath must be a non-empty string when provided'
          });
        } else if (SafePathExtractor.containsProhibitedKey(cat.variantsArrayPath)) {
          errors.push({
            errorCode: 'PROTOTYPE_POLLUTION_ATTEMPT',
            field: 'inbound.catalog.variantsArrayPath',
            message: `Prohibited prototype key in variantsArrayPath: "${cat.variantsArrayPath}"`
          });
        }
      }

      if (Array.isArray(cat.variantFields)) {
        for (const rule of cat.variantFields) {
          this.validateRule(rule, 'inbound', errors);
        }
      }
    }

    // Validate outbound config
    if (config.outbound) {
      const ruleGroups: readonly (readonly FieldMappingRule[] | undefined)[] = [
        config.outbound.priceFields,
        config.outbound.inventoryFields,
        config.outbound.productFields
      ];
      for (const group of ruleGroups) {
        if (group !== undefined) {
          if (!Array.isArray(group)) {
            errors.push({
              errorCode: 'INVALID_CONFIGURATION',
              field: 'outbound',
              message: 'Outbound field rule groups must be arrays'
            });
          } else {
            for (const rule of group) {
              this.validateRule(rule, 'outbound', errors);
            }
          }
        }
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  private static validateRule(
    rule: unknown,
    direction: 'inbound' | 'outbound',
    errors: MappingValidationIssue[]
  ): void {
    if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) {
      errors.push({
        errorCode: 'INVALID_CONFIGURATION',
        field: 'rule',
        message: 'Each field mapping rule must be an object'
      });
      return;
    }

    const r = rule as Partial<FieldMappingRule>;
    if (typeof r.targetField !== 'string' || r.targetField.trim() === '') {
      errors.push({
        errorCode: 'INVALID_CONFIGURATION',
        field: 'targetField',
        message: 'Rule targetField must be a non-empty string'
      });
      return;
    }

    const fieldName = r.targetField;

    if (SafePathExtractor.containsProhibitedKey(fieldName)) {
      errors.push({
        errorCode: 'PROTOTYPE_POLLUTION_ATTEMPT',
        field: fieldName,
        message: `Prohibited prototype key in targetField: "${fieldName}"`
      });
    }

    const pathsToCheck: string[] = [];
    if (typeof r.sourcePath === 'string') pathsToCheck.push(r.sourcePath);
    if (Array.isArray(r.sourcePaths)) {
      for (const p of r.sourcePaths) {
        if (typeof p === 'string') pathsToCheck.push(p);
      }
    }

    for (const p of pathsToCheck) {
      if (SafePathExtractor.containsProhibitedKey(p)) {
        errors.push({
          errorCode: 'PROTOTYPE_POLLUTION_ATTEMPT',
          field: fieldName,
          message: `Prohibited prototype key in source path: "${p}"`
        });
      }
      if (direction === 'outbound' && FinancialKeyMatcher.isProtectedFinancialKey(p)) {
        errors.push({
          errorCode: 'FINANCIAL_SECURITY_VIOLATION',
          field: fieldName,
          message: `Outbound storefront mapping cannot read protected financial field: "${p}"`
        });
      }
    }

    if (direction === 'outbound' && FinancialKeyMatcher.isProtectedFinancialKey(fieldName)) {
      errors.push({
        errorCode: 'FINANCIAL_SECURITY_VIOLATION',
        field: fieldName,
        message: `Outbound storefront mapping cannot target protected financial field: "${fieldName}"`
      });
    }

    if (r.transformChain !== undefined) {
      if (!Array.isArray(r.transformChain)) {
        errors.push({
          errorCode: 'INVALID_CONFIGURATION',
          field: fieldName,
          message: 'transformChain must be an array'
        });
      } else {
        for (const step of r.transformChain) {
          this.validateStep(step, fieldName, errors);
        }
      }
    }
  }

  private static validateStep(
    step: unknown,
    fieldName: string,
    errors: MappingValidationIssue[]
  ): void {
    if (typeof step !== 'object' || step === null || Array.isArray(step)) {
      errors.push({
        errorCode: 'INVALID_CONFIGURATION',
        field: fieldName,
        message: 'Transform step must be an object'
      });
      return;
    }

    const s = step as Partial<TransformStepConfig>;
    if (typeof s.operator !== 'string' || !VALID_TRANSFORM_OPERATORS.has(s.operator)) {
      errors.push({
        errorCode: 'UNKNOWN_OPERATOR',
        field: fieldName,
        message: `Unknown transformation operator '${String(s.operator)}'`
      });
      return;
    }

    const params = s.params ?? {};

    if (s.operator === 'regex_extract') {
      try {
        ReDoSGuard.validatePattern(params.pattern, fieldName);
      } catch (err: unknown) {
        if (err instanceof TransformationError) {
          errors.push({ errorCode: err.errorCode, field: err.field, message: err.message });
        }
      }
    }

    if (
      (s.operator === 'parse_price' || s.operator === 'currency_to_cents') &&
      Object.prototype.hasOwnProperty.call(params, 'currencySymbol')
    ) {
      try {
        LocaleAwareMonetaryParser.validateConfiguredCurrencySymbol(params.currencySymbol);
      } catch (err: unknown) {
        if (err instanceof TransformationError) {
          errors.push({ errorCode: err.errorCode, field: err.field, message: err.message });
        }
      }
    }
  }
}
