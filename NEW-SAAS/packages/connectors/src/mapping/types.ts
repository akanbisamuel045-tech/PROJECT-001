/**
 * SyncPricer Phase 3.2: Declarative Field Mapping & Transformer Engine Type Contracts
 * Strict TypeScript contracts — zero `any`, erasable syntax compatible with Node native execution.
 */

export type JsonPrimitive = string | number | boolean | null;
export type JsonArray = readonly JsonValue[];
export type JsonObject = { readonly [key: string]: JsonValue };
export type JsonValue = JsonPrimitive | JsonObject | JsonArray;

export type NullProtoJsonObject = { [key: string]: JsonValue };

export type MappingType = 'inbound_catalog' | 'outbound_price' | 'outbound_inventory';

export type TransformOperatorName =
  | 'to_string'
  | 'trim'
  | 'to_number'
  | 'to_integer'
  | 'to_boolean'
  | 'parse_price'
  | 'cents_to_currency'
  | 'currency_to_cents'
  | 'normalize_sku'
  | 'stock_status_map'
  | 'coalesce'
  | 'regex_extract'
  | 'string_template'
  | 'value_map';

export const VALID_TRANSFORM_OPERATORS: ReadonlySet<TransformOperatorName> = new Set<TransformOperatorName>([
  'to_string',
  'trim',
  'to_number',
  'to_integer',
  'to_boolean',
  'parse_price',
  'cents_to_currency',
  'currency_to_cents',
  'normalize_sku',
  'stock_status_map',
  'coalesce',
  'regex_extract',
  'string_template',
  'value_map'
]);

export type CanonicalStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export const STOREFRONT_PERMITTED_FIELDS = [
  'sku',
  'name',
  'retailPrice',
  'compareAtPrice',
  'stockQuantity',
  'stockStatus',
  'category',
  'brand',
  'shortDescription',
  'description',
  'imageUrl',
  'externalProductId',
  'externalVariantId',
  'specifications',
  'customFields'
] as const;

export type StorefrontPermittedField = (typeof STOREFRONT_PERMITTED_FIELDS)[number];

export interface MonetaryParseOptions {
  readonly decimalSeparator?: '.' | ',';
  readonly thousandsSeparator?: ',' | '.' | ' ';
  /**
   * Optional canonical currency symbol or ISO 4217 code used strictly as a
   * validation and stripping hint. Must belong to SUPPORTED_CURRENCY_SYMBOLS
   * or SUPPORTED_CURRENCY_CODES (throws INVALID_CONFIGURATION otherwise).
   * Currency identity is NOT returned by LocaleAwareMonetaryParser.parse().
   */
  readonly currencySymbol?: string;
}

export interface SanitizedNestedResult {
  readonly value: NullProtoJsonObject;
  readonly exactSerializedBytes: number;
}

export interface StorefrontProductDto {
  readonly sku: string;
  readonly name: string;
  readonly retailPrice: number;
  readonly compareAtPrice?: number | null;
  readonly stockQuantity: number;
  readonly stockStatus: CanonicalStockStatus;
  readonly category?: string;
  readonly brand?: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly imageUrl?: string;
  readonly externalProductId?: string;
  readonly externalVariantId?: string;
  readonly specifications?: NullProtoJsonObject | null;
  readonly customFields?: NullProtoJsonObject | null;
}

export interface StorefrontPriceUpdateDto {
  readonly sku: string;
  readonly externalProductId?: string;
  readonly externalVariantId?: string;
  readonly newRetailPrice: number;
  readonly compareAtPrice?: number | null;
  readonly currency?: string;
}

export interface StorefrontInventoryUpdateDto {
  readonly sku: string;
  readonly externalProductId?: string;
  readonly externalVariantId?: string;
  readonly externalInventoryItemId?: string;
  readonly newStockQuantity: number;
  readonly stockStatus: CanonicalStockStatus;
}

export type TransformParamValue =
  | JsonPrimitive
  | readonly JsonPrimitive[]
  | { readonly [key: string]: JsonPrimitive };

export interface TransformStepConfig {
  readonly operator: TransformOperatorName;
  readonly params?: Readonly<Record<string, TransformParamValue>>;
  readonly description?: string;
}

export interface FieldMappingRule {
  readonly targetField: string;
  readonly sourcePath?: string;
  readonly sourcePaths?: readonly string[];
  readonly defaultValue?: JsonPrimitive;
  readonly transformChain?: readonly TransformStepConfig[];
  readonly operators?: readonly TransformStepConfig[];
  readonly isRequired?: boolean;
}

export interface InboundCatalogMappingConfig {
  readonly productsArrayPath: string;
  readonly fields: readonly FieldMappingRule[];
  readonly variantsArrayPath?: string;
  readonly variantFields?: readonly FieldMappingRule[];
}

export interface OutboundFieldMappingConfig {
  readonly priceFields?: readonly FieldMappingRule[];
  readonly inventoryFields?: readonly FieldMappingRule[];
  readonly productFields?: readonly FieldMappingRule[];
}

export interface StoreMappingConfiguration {
  readonly version: number;
  readonly lowStockThreshold?: number;
  readonly inbound?: {
    readonly catalog?: InboundCatalogMappingConfig;
  };
  readonly outbound?: OutboundFieldMappingConfig;
}

export type TransformationErrorCode =
  | 'INVALID_NUMERIC_VALUE'
  | 'AMBIGUOUS_NUMERIC_FORMAT'
  | 'NEGATIVE_PRICE_PROHIBITED'
  | 'NEGATIVE_STOCK_PROHIBITED'
  | 'MISSING_REQUIRED_VALUE'
  | 'INVALID_STOCK_STATUS'
  | 'INVALID_CONFIGURATION'
  | 'INPUT_LENGTH_EXCEEDED'
  | 'REDOS_PATTERN_VULNERABILITY'
  | 'RE2_NATIVE_INITIALIZATION_FAILED'
  | 'FINANCIAL_SECURITY_VIOLATION'
  | 'PROTOTYPE_POLLUTION_ATTEMPT'
  | 'ARRAY_LIMIT_EXCEEDED'
  | 'MULTIDIMENSIONAL_ARRAY_PROHIBITED'
  | 'ARRAY_SPARSE_INDEX_PROHIBITED'
  | 'ARRAY_SECURITY_VIOLATION'
  | 'PAYLOAD_DEPTH_EXCEEDED'
  | 'PAYLOAD_SIZE_EXCEEDED'
  | 'MAX_DEPTH_EXCEEDED'
  | 'AGGREGATE_KEY_LIMIT_EXCEEDED'
  | 'PAYLOAD_SIZE_LIMIT_EXCEEDED'
  | 'CIRCULAR_REFERENCE_DETECTED'
  | 'CYCLIC_REFERENCE_DETECTED'
  | 'UNSUPPORTED_DATA_TYPE'
  | 'UNKNOWN_OPERATOR';

export class TransformationError extends Error {
  public readonly errorCode: TransformationErrorCode;
  public readonly field: string;
  public readonly sourceValue?: unknown;

  constructor(
    errorCode: TransformationErrorCode,
    field: string,
    message: string,
    sourceValue?: unknown
  ) {
    super(`[${errorCode}] Field '${field}': ${message}`);
    this.name = 'TransformationError';
    this.errorCode = errorCode;
    this.field = field;
    this.sourceValue = sourceValue;
  }
}

export interface MappingValidationIssue {
  readonly errorCode: TransformationErrorCode;
  readonly field: string;
  readonly message: string;
}

export interface MappingValidationResult {
  readonly isValid: boolean;
  readonly errors: readonly MappingValidationIssue[];
}

export interface FieldTraceStep {
  readonly operator: string;
  readonly input: unknown;
  readonly output: unknown;
}

export interface FieldMappingTrace {
  readonly targetField: string;
  readonly matchedPath: string | null;
  readonly rawValue: unknown;
  readonly steps: readonly FieldTraceStep[];
  readonly finalValue: unknown;
  readonly error?: {
    readonly errorCode: TransformationErrorCode;
    readonly message: string;
  };
}

export interface RecordMappingError {
  readonly recordIndex: number;
  readonly field: string;
  readonly errorCode: TransformationErrorCode;
  readonly message: string;
  readonly sourceValue?: unknown;
}

export interface SchemaDiscoveryCandidate {
  readonly sourcePath: string;
  readonly sampleValue: JsonPrimitive;
  readonly valueType: string;
  readonly suggestedTargetField: string | null;
  readonly confidence: number;
  readonly isAmbiguous: boolean;
  readonly competingPaths: readonly string[];
  readonly requiresMerchantApproval: true;
}

export interface SchemaDiscoveryResult {
  readonly detectedArrayPath: string;
  readonly sampleRecordCount: number;
  readonly suggestions: readonly SchemaDiscoveryCandidate[];
  readonly autoActivated: false;
  readonly requiresMerchantApproval: true;
}
