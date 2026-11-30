import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { cleanCellValue, sanitizeForSpreadsheetExport } from './sanitizer.ts';
import { matchFieldKey } from './column-aliases.ts';
import { validateRow } from './validators.ts';
import type { EngineParseResult, ParseOptions, ParsedProductRow } from './types.ts';
import type { Product } from '../../database/src/types.ts';

export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_DATA_ROWS = 50000; // 50,000 items

/**
 * Universal Spreadsheet Parser (.xlsx and .csv)
 */
export async function parseSpreadsheet(
  buffer: Buffer,
  filename: string,
  existingCatalog: Product[] = [],
  options: ParseOptions = {}
): Promise<EngineParseResult> {
  if (!buffer || buffer.length === 0) {
    throw new Error('Spreadsheet file is empty. Please upload a valid .xlsx or .csv file.');
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new Error(`File size (${(buffer.length / 1024 / 1024).toFixed(1)}MB) exceeds maximum limit of 25MB.`);
  }

  const isCsv = /\.csv$/i.test(filename);
  const fileFormat = isCsv ? 'csv' : 'xlsx';
  const workbook = new ExcelJS.Workbook();

  if (isCsv) {
    const stream = Readable.from(buffer);
    await workbook.csv.read(stream);
  } else {
    try {
      await workbook.xlsx.load(buffer);
    } catch (err: any) {
      throw new Error(`Failed to parse Excel file: ${err.message || 'Corrupted or unsupported format'}`);
    }
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount < 2) {
    throw new Error('Spreadsheet must contain a header row and at least one product data row.');
  }

  // 1. Identify and map columns from header row
  const headerRow = worksheet.getRow(1);
  const colIndexToKey: Record<number, string> = {};
  const detectedMapping: Record<string, string> = {};

  headerRow.eachCell((cell, colNumber) => {
    const rawText = cleanCellValue(cell.value);
    const matchedKey = matchFieldKey(rawText, options.customMapping || {});
    if (matchedKey) {
      colIndexToKey[colNumber] = matchedKey;
      detectedMapping[matchedKey] = rawText;
    }
  });

  // Verify mandatory columns
  const missingRequired: string[] = [];
  if (!detectedMapping.name) missingRequired.push('Product Name');
  if (!detectedMapping.sku) missingRequired.push('SKU');
  if (!detectedMapping.retail_price) missingRequired.push('Retail Price');

  if (missingRequired.length > 0) {
    throw new Error(`Missing mandatory columns: ${missingRequired.join(', ')}. Please map columns or use the official template.`);
  }

  // 2. Build in-memory lookup map of existing active catalog products
  const catalogMap = new Map<string, Product>();
  for (const prod of existingCatalog) {
    if (prod.sku) {
      catalogMap.set(prod.sku.trim().toUpperCase(), prod);
    }
  }

  // 3. Parse and validate each row
  const parsedRows: ParsedProductRow[] = [];
  const seenSkusInFile = new Map<string, number>();
  const totalRowsInSheet = Math.min(worksheet.rowCount, MAX_DATA_ROWS + 1);

  for (let rowNumber = 2; rowNumber <= totalRowsInSheet; rowNumber++) {
    const row = worksheet.getRow(rowNumber);

    // Skip entirely empty rows
    let hasAnyCell = false;
    row.eachCell(() => { hasAnyCell = true; });
    if (!hasAnyCell) continue;

    const rowData: Record<string, any> = {};
    for (const [colIndex, key] of Object.entries(colIndexToKey)) {
      rowData[key] = cleanCellValue(row.getCell(Number(colIndex)).value);
    }

    const validated = validateRow(
      rowData,
      rowNumber,
      seenSkusInFile,
      catalogMap,
      options.mode || 'all'
    );
    parsedRows.push(validated);
  }

  // 4. Compute reconciliation summary statistics
  const validRows = parsedRows.filter(r => r.is_valid && r.action !== 'SKIPPED');
  const createCount = validRows.filter(r => r.action === 'CREATE_NEW').length;
  const updateCount = validRows.filter(r => r.action === 'UPDATE_EXISTING').length;
  const errorCount = parsedRows.filter(r => !r.is_valid).length;
  const highVarianceCount = parsedRows.filter(r => r.variance_warning && r.variance_warning !== 'NONE').length;

  const summary = {
    total_rows: parsedRows.length,
    valid_rows: validRows.length,
    create_count: createCount,
    new_products_count: createCount,
    update_count: updateCount,
    update_products_count: updateCount,
    error_count: errorCount,
    high_variance_count: highVarianceCount
  };

  return {
    success: true,
    filename,
    file_format: fileFormat,
    detected_mapping: detectedMapping,
    summary,
    rows: parsedRows
  };
}

/**
 * Generates official standardized Excel import template with sample multi-channel products
 */
export async function generateTemplateWorkbook(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SyncPricer Automation Engine';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Products Catalog', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  sheet.columns = [
    { header: 'Product Name *', key: 'name', width: 36 },
    { header: 'SKU *', key: 'sku', width: 20 },
    { header: 'Retail Price (USD) *', key: 'retail_price', width: 20, style: { numFmt: '#,##0.00', alignment: { horizontal: 'right' } } },
    { header: 'Cost Price (USD)', key: 'cost_price', width: 18, style: { numFmt: '#,##0.00', alignment: { horizontal: 'right' } } },
    { header: 'Compare At Price', key: 'compare_at_price', width: 18, style: { numFmt: '#,##0.00', alignment: { horizontal: 'right' } } },
    { header: 'Stock Quantity', key: 'stock_quantity', width: 16, style: { alignment: { horizontal: 'right' } } },
    { header: 'Stock Status', key: 'stock_status', width: 16, style: { alignment: { horizontal: 'center' } } },
    { header: 'Category', key: 'category', width: 22 },
    { header: 'Brand', key: 'brand', width: 20 },
    { header: 'Short Description', key: 'short_description', width: 40 },
    { header: 'Full Description', key: 'description', width: 50 },
    { header: 'Image URL', key: 'image_url', width: 36 }
  ];

  // Header styling
  const headerRow = sheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' } // Slate Navy
    };
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // Sample multi-channel ecommerce hardware products
  const samples = [
    {
      name: 'Wireless Ergonomic Mechanical Keyboard',
      sku: 'KEY-MECH-RGB-01',
      retail_price: 129.99,
      cost_price: 65.00,
      compare_at_price: 149.99,
      stock_quantity: 85,
      stock_status: 'in_stock',
      category: 'Electronics',
      brand: 'KeyPro',
      short_description: 'Tri-mode wireless hot-swappable mechanical keyboard with RGB backlighting.',
      description: 'Engineered for developers and power users, featuring custom pre-lubed switches and 4000mAh battery.',
      image_url: 'https://images.example.com/products/keyboard.jpg'
    },
    {
      name: 'Precision Wireless Gaming Mouse',
      sku: 'MOUSE-PREC-PRO',
      retail_price: 79.99,
      cost_price: 38.00,
      compare_at_price: 89.99,
      stock_quantity: 120,
      stock_status: 'in_stock',
      category: 'Electronics',
      brand: 'SwiftPoint',
      short_description: 'Ultra-lightweight 58g gaming mouse with 26K DPI optical sensor.',
      description: 'Zero-latency 2.4GHz wireless connection with PTFE glide feet and 70-hour battery life.',
      image_url: 'https://images.example.com/products/mouse.jpg'
    }
  ];

  samples.forEach(s => sheet.addRow(s));

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * Safely exports spreadsheet error rows to CSV with OWASP formula injection protection
 */
export function exportErrorsCsv(rows: ParsedProductRow[]): string {
  const headers = ['Row Number', 'SKU', 'Product Name', 'Action', 'Errors', 'Warnings'];
  const lines: string[] = [headers.join(',')];

  for (const row of rows) {
    const errorMsg = (row.validation_errors || []).join('; ');
    const warningMsg = (row.warnings || []).join('; ');
    const fields = [
      row.row_number,
      sanitizeForSpreadsheetExport(row.normalized_sku || row.raw_sku || ''),
      sanitizeForSpreadsheetExport(row.name || row.raw_name || ''),
      row.action,
      sanitizeForSpreadsheetExport(errorMsg),
      sanitizeForSpreadsheetExport(warningMsg)
    ];

    const escapedFields = fields.map(f => `"${String(f).replace(/"/g, '""')}"`);
    lines.push(escapedFields.join('\r\n'));
  }

  return lines.join('\r\n');
}

/**
 * Safely exports products to CSV with OWASP formula injection protection
 */
export function exportCatalogCsv(products: Product[]): string {
  const headers = ['SKU', 'Name', 'Retail Price', 'Cost Price', 'Stock Quantity', 'Stock Status'];
  const lines: string[] = [headers.join(',')];

  for (const p of products) {
    const fields = [
      sanitizeForSpreadsheetExport(p.sku),
      sanitizeForSpreadsheetExport(p.name),
      sanitizeForSpreadsheetExport(p.retail_price),
      p.cost_price !== null && p.cost_price !== undefined ? sanitizeForSpreadsheetExport(p.cost_price) : '',
      sanitizeForSpreadsheetExport(p.stock_quantity),
      sanitizeForSpreadsheetExport(p.stock_status)
    ];

    const escapedFields = fields.map(f => `"${String(f).replace(/"/g, '""')}"`);
    lines.push(escapedFields.join(','));
  }

  return lines.join('\r\n');
}
