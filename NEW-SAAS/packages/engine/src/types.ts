/**
 * SyncPricer Universal Spreadsheet Engine Types
 */

import type { ImportMode, RowAction, RowApprovalStatus, RowApplicationStatus } from '../../database/src/types.ts';

export interface ParsedProductRow {
  row_number: number;
  raw_sku: string;
  normalized_sku: string;
  name: string;
  brand: string;
  category: string;
  retail_price: number | null;
  cost_price: number;
  compare_at_price: number | null;
  stock_quantity: number;
  stock_status: 'in_stock' | 'low_stock' | 'out_of_stock';
  short_description: string;
  description: string;
  image_url: string;
  raw_data: Record<string, any>;

  // Validation & Integrity
  is_valid: boolean;
  action: RowAction;
  status_label: string;
  validation_errors: string[];
  warnings: string[];

  // Catalog Diffing (if matched against existing catalog)
  matched_product_id: string | null;
  old_retail_price: number | null;
  price_diff: number | null;
  price_diff_percent: number | null;
  old_stock_quantity: number | null;
  variance_warning: 'NONE' | 'HIGH' | 'SEVERE';

  // Staged Lifecycle
  approval_status: RowApprovalStatus;
  application_status: RowApplicationStatus;
}

export interface EngineParseSummary {
  total_rows: number;
  valid_rows: number;
  create_count: number;
  new_products_count: number;
  update_count: number;
  update_products_count: number;
  error_count: number;
  high_variance_count: number;
}

export interface EngineParseResult {
  success: boolean;
  filename: string;
  file_format: 'xlsx' | 'xls' | 'csv';
  detected_mapping: Record<string, string>;
  summary: EngineParseSummary;
  rows: ParsedProductRow[];
}

export interface ParseOptions {
  mode?: ImportMode;
  customMapping?: Record<string, string>;
  varianceThresholdPercent?: number;
}
