/**
 * StorefrontDtoBuilder — Primary outbound confidentiality boundary and fail-fast numeric/stock validator.
 * Constructs explicit typed StorefrontProductDto / StorefrontPriceUpdateDto / StorefrontInventoryUpdateDto
 * without object spread, ensuring internal financial fields (costPrice, cost_price, supplier IDs, margins)
 * never leak to external storefronts.
 */

import {
  TransformationError,
  type CanonicalStockStatus,
  type MonetaryParseOptions,
  type NullProtoJsonObject,
  type StorefrontInventoryUpdateDto,
  type StorefrontPriceUpdateDto,
  type StorefrontProductDto
} from './types.ts';
import { LocaleAwareMonetaryParser } from './monetary-parser.ts';
import { NestedAttributeSanitizer } from './nested-attribute-sanitizer.ts';

export interface DtoBuildOptions {
  readonly lowStockThreshold?: number;
  readonly monetaryOptions?: MonetaryParseOptions;
}

export class StorefrontDtoBuilder {
  public static readonly DEFAULT_LOW_STOCK_THRESHOLD = 5;
  public static readonly MAX_LOW_STOCK_THRESHOLD = 10_000;
  public static readonly MAX_SUPPORTED_INVENTORY_QUANTITY = 2_147_483_647; // 32-bit signed int max

  private static readonly VALID_STOCK_STATUSES = new Set<CanonicalStockStatus>([
    'in_stock',
    'low_stock',
    'out_of_stock'
  ]);

  public static validateRetailPrice(val: unknown, options?: MonetaryParseOptions): number {
    return LocaleAwareMonetaryParser.parse(val, 'retailPrice', options);
  }

  public static validateCompareAtPrice(val: unknown, options?: MonetaryParseOptions): number | null {
    if (val === null || val === undefined || val === '') return null;
    return LocaleAwareMonetaryParser.parse(val, 'compareAtPrice', options);
  }

  public static validateStockQuantity(val: unknown): number {
    if (val === null || val === undefined || val === '') {
      throw new TransformationError(
        'MISSING_REQUIRED_VALUE',
        'stockQuantity',
        'Stock quantity is required for inventory synchronization'
      );
    }

    let num: number;
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || Number.isNaN(val) || !Number.isInteger(val)) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          'stockQuantity',
          `Stock quantity must be a finite non-fractional integer: ${val}`,
          val
        );
      }
      num = Object.is(val, -0) ? 0 : val;
    } else if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) {
        throw new TransformationError(
          'MISSING_REQUIRED_VALUE',
          'stockQuantity',
          'Stock quantity cannot be empty string'
        );
      }
      if (trimmed.includes('.') || /,\d{1,2}$/.test(trimmed)) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          'stockQuantity',
          `Stock quantity cannot be fractional: '${trimmed}'`,
          val
        );
      }
      let normalized = trimmed;
      if (trimmed.includes(',')) {
        if (!/^\d{1,3}(,\d{3})+$/.test(trimmed)) {
          throw new TransformationError(
            'INVALID_NUMERIC_VALUE',
            'stockQuantity',
            `Malformed thousands grouping in stock quantity: '${trimmed}'`,
            val
          );
        }
        normalized = trimmed.replace(/,/g, '');
      } else if (trimmed.includes(' ')) {
        if (!/^\d{1,3}( \d{3})+$/.test(trimmed)) {
          throw new TransformationError(
            'INVALID_NUMERIC_VALUE',
            'stockQuantity',
            `Malformed space grouping in stock quantity: '${trimmed}'`,
            val
          );
        }
        normalized = trimmed.replace(/ /g, '');
      } else if (!/^-?\d+$/.test(trimmed)) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          'stockQuantity',
          `Stock quantity string must contain only digits: '${trimmed}'`,
          val
        );
      }

      num = Number(normalized);
      if (!Number.isFinite(num) || Number.isNaN(num) || !Number.isInteger(num)) {
        throw new TransformationError(
          'INVALID_NUMERIC_VALUE',
          'stockQuantity',
          `Stock quantity '${trimmed}' is not a valid integer`,
          val
        );
      }
      num = Object.is(num, -0) ? 0 : num;
    } else {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        'stockQuantity',
        `Stock quantity must be a number or string: ${typeof val}`,
        val
      );
    }

    if (num < 0) {
      throw new TransformationError(
        'NEGATIVE_STOCK_PROHIBITED',
        'stockQuantity',
        `Stock quantity cannot be negative: ${num}`,
        val
      );
    }
    if (!Number.isSafeInteger(num) || num > this.MAX_SUPPORTED_INVENTORY_QUANTITY) {
      throw new TransformationError(
        'INVALID_NUMERIC_VALUE',
        'stockQuantity',
        `Stock quantity exceeds maximum supported inventory: ${num}`,
        val
      );
    }

    return num;
  }

  public static validateLowStockThreshold(val: unknown): number {
    if (val === undefined || val === null) {
      return this.DEFAULT_LOW_STOCK_THRESHOLD;
    }
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      Number.isNaN(val) ||
      !Number.isInteger(val) ||
      val < 0 ||
      val > this.MAX_LOW_STOCK_THRESHOLD
    ) {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        'lowStockThreshold',
        `lowStockThreshold must be a finite, non-negative integer <= ${this.MAX_LOW_STOCK_THRESHOLD}: ${String(val)}`,
        val
      );
    }
    return Object.is(val, -0) ? 0 : val;
  }

  public static validateStockStatus(
    rawStatus: unknown,
    stockQuantity: number,
    lowStockThreshold?: unknown
  ): CanonicalStockStatus {
    const threshold = this.validateLowStockThreshold(lowStockThreshold);

    // Rule 1: Physical Reality Rule — on-hand 0 is ALWAYS out_of_stock
    if (stockQuantity === 0) return 'out_of_stock';

    // Rule 2: Explicit External Status Precedence when stockQuantity > 0
    if (rawStatus !== null && rawStatus !== undefined && rawStatus !== '') {
      const statusStr = String(rawStatus).trim().toLowerCase();
      if (this.VALID_STOCK_STATUSES.has(statusStr as CanonicalStockStatus)) {
        return statusStr as CanonicalStockStatus;
      }
      throw new TransformationError(
        'INVALID_STOCK_STATUS',
        'stockStatus',
        `Invalid stock status '${String(rawStatus)}'. Must be one of: in_stock, low_stock, out_of_stock`,
        rawStatus
      );
    }

    // Rule 3: Derivation Fallback
    return stockQuantity > threshold ? 'in_stock' : 'low_stock';
  }

  private static readOwnField(source: Record<string, unknown>, ...keys: string[]): unknown {
    for (const k of keys) {
      const desc = Object.getOwnPropertyDescriptor(source, k);
      if (desc && 'value' in desc && desc.value !== undefined) {
        return desc.value;
      }
    }
    return undefined;
  }

  private static optionalString(val: unknown): string | undefined {
    if (val === null || val === undefined || val === '') return undefined;
    return String(val);
  }

  /**
   * Builds a strictly allowlisted StorefrontProductDto from an untrusted/canonical product source.
   * Object spread is strictly prohibited; costPrice, cost_price, supplier IDs, and internal fields
   * are excluded by construction.
   */
  public static buildStorefrontProductDto(
    rawSource: unknown,
    options: DtoBuildOptions = {}
  ): StorefrontProductDto {
    if (typeof rawSource !== 'object' || rawSource === null || Array.isArray(rawSource)) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', 'product', 'Product source must be an object');
    }
    const source = rawSource as Record<string, unknown>;

    const rawSku = this.readOwnField(source, 'sku');
    if (rawSku === null || rawSku === undefined || String(rawSku).trim() === '') {
      throw new TransformationError('MISSING_REQUIRED_VALUE', 'sku', 'Product SKU is required');
    }

    const rawName = this.readOwnField(source, 'name', 'title');
    if (rawName === null || rawName === undefined || String(rawName).trim() === '') {
      throw new TransformationError('MISSING_REQUIRED_VALUE', 'name', 'Product name is required');
    }

    const retailPrice = this.validateRetailPrice(
      this.readOwnField(source, 'retailPrice', 'retail_price'),
      options.monetaryOptions
    );

    const compareAtPrice = this.validateCompareAtPrice(
      this.readOwnField(source, 'compareAtPrice', 'compare_at_price'),
      options.monetaryOptions
    );

    const stockQuantity = this.validateStockQuantity(
      this.readOwnField(source, 'stockQuantity', 'stock_quantity')
    );

    const rawStatus = this.readOwnField(source, 'stockStatus', 'stock_status');
    const rawBackorder = this.readOwnField(source, 'backorderAllowed', 'backorder_allowed');
    const isBackorderStatus =
      typeof rawStatus === 'string' && rawStatus.trim().toLowerCase() === 'on_backorder';

    const effectiveRawStatus = isBackorderStatus ? undefined : rawStatus;
    const stockStatus = this.validateStockStatus(
      effectiveRawStatus,
      stockQuantity,
      options.lowStockThreshold
    );

    const rawSpecs = this.readOwnField(source, 'specifications');
    let specifications = NestedAttributeSanitizer.sanitizeNested(rawSpecs);

    // Backorder segregation: store backorder_allowed in specifications while keeping on-hand stock intact
    if (rawBackorder === true || isBackorderStatus) {
      const merged: NullProtoJsonObject = Object.create(null);
      if (specifications) {
        for (const key of Object.keys(specifications)) {
          merged[key] = specifications[key];
        }
      }
      merged['backorder_allowed'] = true;
      specifications = Object.freeze(merged);
    }

    const rawCustomFields = this.readOwnField(source, 'customFields', 'custom_fields');
    const customFields = NestedAttributeSanitizer.sanitizeNested(rawCustomFields);

    const dto: {
      sku: string;
      name: string;
      retailPrice: number;
      compareAtPrice?: number | null;
      stockQuantity: number;
      stockStatus: CanonicalStockStatus;
      category?: string;
      brand?: string;
      shortDescription?: string;
      description?: string;
      imageUrl?: string;
      externalProductId?: string;
      externalVariantId?: string;
      specifications?: NullProtoJsonObject | null;
      customFields?: NullProtoJsonObject | null;
    } = {
      sku: String(rawSku).trim(),
      name: String(rawName).trim(),
      retailPrice,
      stockQuantity,
      stockStatus
    };

    if (compareAtPrice !== null) dto.compareAtPrice = compareAtPrice;
    const category = this.optionalString(this.readOwnField(source, 'category'));
    if (category !== undefined) dto.category = category;
    const brand = this.optionalString(this.readOwnField(source, 'brand'));
    if (brand !== undefined) dto.brand = brand;
    const shortDescription = this.optionalString(
      this.readOwnField(source, 'shortDescription', 'short_description')
    );
    if (shortDescription !== undefined) dto.shortDescription = shortDescription;
    const description = this.optionalString(this.readOwnField(source, 'description'));
    if (description !== undefined) dto.description = description;
    const imageUrl = this.optionalString(this.readOwnField(source, 'imageUrl', 'image_url'));
    if (imageUrl !== undefined) dto.imageUrl = imageUrl;
    const externalProductId = this.optionalString(
      this.readOwnField(source, 'externalProductId', 'external_product_id')
    );
    if (externalProductId !== undefined) dto.externalProductId = externalProductId;
    const externalVariantId = this.optionalString(
      this.readOwnField(source, 'externalVariantId', 'external_variant_id')
    );
    if (externalVariantId !== undefined) dto.externalVariantId = externalVariantId;
    if (specifications !== undefined && specifications !== null) dto.specifications = specifications;
    if (customFields !== undefined && customFields !== null) dto.customFields = customFields;

    return Object.freeze(dto);
  }

  public static buildStorefrontPriceUpdateDto(
    rawSource: unknown,
    options: DtoBuildOptions = {}
  ): StorefrontPriceUpdateDto {
    if (typeof rawSource !== 'object' || rawSource === null || Array.isArray(rawSource)) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', 'priceUpdate', 'Price update source must be an object');
    }
    const source = rawSource as Record<string, unknown>;
    const rawSku = this.readOwnField(source, 'sku');
    if (rawSku === null || rawSku === undefined || String(rawSku).trim() === '') {
      throw new TransformationError('MISSING_REQUIRED_VALUE', 'sku', 'SKU is required');
    }

    const newRetailPrice = this.validateRetailPrice(
      this.readOwnField(source, 'newRetailPrice', 'retailPrice', 'price'),
      options.monetaryOptions
    );
    const compareAtPrice = this.validateCompareAtPrice(
      this.readOwnField(source, 'compareAtPrice', 'compare_at_price'),
      options.monetaryOptions
    );

    const dto: {
      sku: string;
      externalProductId?: string;
      externalVariantId?: string;
      newRetailPrice: number;
      compareAtPrice?: number | null;
      currency?: string;
    } = {
      sku: String(rawSku).trim(),
      newRetailPrice
    };

    if (compareAtPrice !== null) dto.compareAtPrice = compareAtPrice;
    const extProdId = this.optionalString(this.readOwnField(source, 'externalProductId'));
    if (extProdId !== undefined) dto.externalProductId = extProdId;
    const extVarId = this.optionalString(this.readOwnField(source, 'externalVariantId'));
    if (extVarId !== undefined) dto.externalVariantId = extVarId;
    const currency = this.optionalString(this.readOwnField(source, 'currency'));
    if (currency !== undefined) dto.currency = currency;

    return Object.freeze(dto);
  }

  public static buildStorefrontInventoryUpdateDto(
    rawSource: unknown,
    options: DtoBuildOptions = {}
  ): StorefrontInventoryUpdateDto {
    if (typeof rawSource !== 'object' || rawSource === null || Array.isArray(rawSource)) {
      throw new TransformationError('UNSUPPORTED_DATA_TYPE', 'inventoryUpdate', 'Inventory update source must be an object');
    }
    const source = rawSource as Record<string, unknown>;
    const rawSku = this.readOwnField(source, 'sku');
    if (rawSku === null || rawSku === undefined || String(rawSku).trim() === '') {
      throw new TransformationError('MISSING_REQUIRED_VALUE', 'sku', 'SKU is required');
    }

    const newStockQuantity = this.validateStockQuantity(
      this.readOwnField(source, 'newStockQuantity', 'stockQuantity', 'stock_quantity')
    );
    const rawStatus = this.readOwnField(source, 'stockStatus', 'stock_status');
    const effectiveStatus =
      typeof rawStatus === 'string' && rawStatus.trim().toLowerCase() === 'on_backorder'
        ? undefined
        : rawStatus;

    const stockStatus = this.validateStockStatus(
      effectiveStatus,
      newStockQuantity,
      options.lowStockThreshold
    );

    const dto: {
      sku: string;
      externalProductId?: string;
      externalVariantId?: string;
      externalInventoryItemId?: string;
      newStockQuantity: number;
      stockStatus: CanonicalStockStatus;
    } = {
      sku: String(rawSku).trim(),
      newStockQuantity,
      stockStatus
    };

    const extProdId = this.optionalString(this.readOwnField(source, 'externalProductId'));
    if (extProdId !== undefined) dto.externalProductId = extProdId;
    const extVarId = this.optionalString(this.readOwnField(source, 'externalVariantId'));
    if (extVarId !== undefined) dto.externalVariantId = extVarId;
    const extInvId = this.optionalString(this.readOwnField(source, 'externalInventoryItemId'));
    if (extInvId !== undefined) dto.externalInventoryItemId = extInvId;

    return Object.freeze(dto);
  }
}
