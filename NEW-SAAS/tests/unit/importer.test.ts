import test from 'node:test';
import assert from 'node:assert';
import ExcelJS from 'exceljs';
import { 
  parseSpreadsheet, 
  generateTemplateWorkbook,
  exportErrorsCsv,
  exportCatalogCsv 
} from '../../packages/engine/src/importer.ts';
import type { Product } from '../../packages/database/src/types.ts';

// Helper to create in-memory Excel workbook buffer
async function createExcelBuffer(headers: string[], rows: any[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(headers);
  for (const r of rows) {
    ws.addRow(r);
  }
  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

// Helper to create in-memory CSV buffer
function createCsvBuffer(headers: string[], rows: any[][]): Buffer {
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(r.map(val => (val === null || val === undefined ? '' : `"${String(val).replace(/"/g, '""')}"`)).join(','));
  }
  return Buffer.from(lines.join('\n'), 'utf8');
}

test('Universal Spreadsheet Engine (Excel & CSV) Unit Tests', async (t) => {
  await t.test('1. Valid Excel (.xlsx) file parses products, maps columns, and generates summary', async () => {
    const headers = ['Product Name', 'SKU', 'Selling Price', 'Cost Price', 'Stock Qty', 'Category', 'Brand'];
    const rows = [
      ['Ergonomic Office Chair', 'CHAIR-ERG-01', '249.99', '110.00', '35', 'Furniture', 'ErgoWorks'],
      ['Standing Desk 60-inch', 'DESK-STAND-60', '499.00', '230.00', '15', 'Furniture', 'DeskPro']
    ];
    const buffer = await createExcelBuffer(headers, rows);

    const result = await parseSpreadsheet(buffer, 'catalog.xlsx');
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.file_format, 'xlsx');
    assert.strictEqual(result.summary.total_rows, 2);
    assert.strictEqual(result.summary.valid_rows, 2);
    assert.strictEqual(result.summary.create_count, 2);
    assert.strictEqual(result.summary.error_count, 0);

    const first = result.rows[0];
    assert.strictEqual(first.name, 'Ergonomic Office Chair');
    assert.strictEqual(first.normalized_sku, 'CHAIR-ERG-01');
    assert.strictEqual(first.retail_price, 249.99);
    assert.strictEqual(first.cost_price, 110.00);
    assert.strictEqual(first.stock_quantity, 35);
    assert.strictEqual(first.is_valid, true);
    assert.strictEqual(first.action, 'CREATE_NEW');
  });

  await t.test('2. Valid CSV (.csv) file parses correctly using streams', async () => {
    const headers = ['Item Title', 'Product SKU', 'Retail Price', 'Quantity Available', 'Brand'];
    const rows = [
      ['Ultra HD 4K Webcam', 'CAM-4K-PRO', '129.50', '80', 'VisionTech'],
      ['Noise Cancelling Headset', 'AUDIO-NC-700', '199.00', '45', 'SonicWave']
    ];
    const buffer = createCsvBuffer(headers, rows);

    const result = await parseSpreadsheet(buffer, 'products.csv');
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.file_format, 'csv');
    assert.strictEqual(result.summary.total_rows, 2);
    assert.strictEqual(result.summary.valid_rows, 2);
    assert.strictEqual(result.rows[0].normalized_sku, 'CAM-4K-PRO');
    assert.strictEqual(result.rows[1].retail_price, 199.00);
  });

  await t.test('3. Empty file is rejected with clear error', async () => {
    await assert.rejects(
      async () => {
        await parseSpreadsheet(Buffer.alloc(0), 'empty.xlsx');
      },
      /file is empty/i
    );
  });

  await t.test('4. Malformed / corrupted Excel buffer is rejected with descriptive error', async () => {
    const corruptBuffer = Buffer.from('NOT_A_VALID_EXCEL_ZIP_PAYLOAD_123456');
    await assert.rejects(
      async () => {
        await parseSpreadsheet(corruptBuffer, 'corrupt.xlsx');
      },
      /Failed to parse Excel file/i
    );
  });

  await t.test('5. Missing mandatory columns (Name, SKU, Retail Price) are detected and reported', async () => {
    // Missing SKU and Price
    const headers = ['Product Name', 'Category', 'Brand'];
    const rows = [['USB-C Hub', 'Accessories', 'Anker']];
    const buffer = await createExcelBuffer(headers, rows);

    await assert.rejects(
      async () => {
        await parseSpreadsheet(buffer, 'missing_cols.xlsx');
      },
      /Missing mandatory columns: SKU, Retail Price/i
    );
  });

  await t.test('6. Unexpected / non-standard column names are mapped via flexible aliases or custom mapping', async () => {
    // Non-standard headers: 'item #', 'item title', 'msrp'
    const headers = ['Item Title', 'Item #', 'MSRP', 'Units Available'];
    const rows = [['Mechanical Keycaps', 'CAP-PBT-01', '35.00', '150']];
    const buffer = await createExcelBuffer(headers, rows);

    const result = await parseSpreadsheet(buffer, 'custom_names.xlsx');
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.rows[0].normalized_sku, 'CAP-PBT-01');
    assert.strictEqual(result.rows[0].name, 'Mechanical Keycaps');
    assert.strictEqual(result.rows[0].retail_price, 35.00);
    assert.strictEqual(result.rows[0].stock_quantity, 150);
  });

  await t.test('7. Duplicate SKUs within spreadsheet are detected and both row numbers reported', async () => {
    const headers = ['Name', 'SKU', 'Price'];
    const rows = [
      ['Item First Row', 'REPEAT-SKU-99', '50.00'],
      ['Item Second Row', 'UNIQUE-SKU-01', '75.00'],
      ['Item Third Row Conflicting', 'REPEAT-SKU-99', '60.00']
    ];
    const buffer = await createExcelBuffer(headers, rows);

    const result = await parseSpreadsheet(buffer, 'duplicate_skus.xlsx');
    assert.strictEqual(result.summary.total_rows, 3);
    assert.strictEqual(result.summary.valid_rows, 2); // Row 2 and Row 3 are valid, Row 4 fails duplicate check
    assert.strictEqual(result.summary.error_count, 1);

    const dupRow = result.rows[2];
    assert.strictEqual(dupRow.is_valid, false);
    assert.strictEqual(dupRow.action, 'VALIDATION_ERROR');
    assert.ok(dupRow.validation_errors.some(e => e.includes('Row 2 and Row 4')));
  });

  await t.test('8. Invalid prices (negative, non-numeric) are flagged with row-level errors', async () => {
    const headers = ['Name', 'SKU', 'Price'];
    const rows = [
      ['Negative Price Item', 'SKU-NEG', '-45.00'],
      ['Text Price Item', 'SKU-TXT', 'NotAPrice']
    ];
    const buffer = await createExcelBuffer(headers, rows);

    const result = await parseSpreadsheet(buffer, 'invalid_prices.xlsx');
    assert.strictEqual(result.summary.error_count, 2);
    assert.strictEqual(result.rows[0].is_valid, false);
    assert.ok(result.rows[0].validation_errors.some(e => e.includes('Negative price')));
    assert.ok(result.rows[1].validation_errors.some(e => e.includes('Invalid numeric price')));
  });

  await t.test('9. Invalid stock quantities are flagged with row-level errors', async () => {
    const headers = ['Name', 'SKU', 'Price', 'Stock'];
    const rows = [
      ['Bad Stock Item', 'SKU-STOCK', '99.00', 'TwentyUnits']
    ];
    const buffer = await createExcelBuffer(headers, rows);

    const result = await parseSpreadsheet(buffer, 'invalid_stock.xlsx');
    assert.strictEqual(result.rows[0].is_valid, false);
    assert.ok(result.rows[0].validation_errors.some(e => e.includes('whole integer')));
  });

  await t.test('10. Dangerous formulas and CSV injection characters are neutralized', async () => {
    const headers = ['Name', 'SKU', 'Price'];
    const rows = [
      ['=cmd|"/C calc"!A0', 'SKU-FORMULA', '45.00'],
      ['<script>alert("hack")</script>', 'SKU-XSS', '80.00']
    ];
    const buffer = await createExcelBuffer(headers, rows);

    const result = await parseSpreadsheet(buffer, 'formula_test.xlsx');
    assert.strictEqual(result.success, true);
    // Formula prefix '=' must be stripped
    assert.strictEqual(result.rows[0].name, 'cmd|"/C calc"!A0');
    // Script tag must be escaped
    assert.strictEqual(result.rows[1].name, '&lt;script&gt;alert("hack")&lt;/script&gt;');
  });

  await t.test('11. Large spreadsheet processing (1,000 items) executes in under 2 seconds', async () => {
    const headers = ['Product Name', 'SKU', 'Selling Price', 'Cost Price', 'Stock Quantity', 'Category', 'Brand'];
    const rows: any[][] = [];
    for (let i = 1; i <= 1000; i++) {
      rows.push([
        `Enterprise Product Model #${i}`,
        `SKU-PERF-${String(i).padStart(5, '0')}`,
        (10 + (i % 500) * 1.5).toFixed(2),
        (5 + (i % 500) * 0.75).toFixed(2),
        String(i % 100),
        'Hardware',
        'EnterpriseCore'
      ]);
    }

    const startBuild = Date.now();
    const buffer = await createExcelBuffer(headers, rows);
    const buildDuration = Date.now() - startBuild;

    const startParse = Date.now();
    const result = await parseSpreadsheet(buffer, 'large_catalog.xlsx');
    const parseDuration = Date.now() - startParse;

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.summary.total_rows, 1000);
    assert.strictEqual(result.summary.valid_rows, 1000);
    assert.strictEqual(result.summary.create_count, 1000);
    assert.strictEqual(result.summary.error_count, 0);

    // Parsing 1,000 items must be well under 2,000ms
    assert.ok(parseDuration < 2000, `Parse duration was ${parseDuration}ms (expected < 2000ms)`);
  });

  await t.test('12. Official template workbook generates valid Excel buffer with sample data', async () => {
    const templateBuffer = await generateTemplateWorkbook();
    assert.ok(templateBuffer.length > 1000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(templateBuffer);
    const sheet = wb.worksheets[0];
    assert.strictEqual(sheet.name, 'Products Catalog');
    assert.ok(sheet.rowCount >= 3); // Header + 2 samples
  });

  await t.test('13. exportErrorsCsv protects against formula injection in exported CSV', () => {
    const errorRows: any[] = [
      {
        row_number: 2,
        normalized_sku: 'SAFE-SKU-1',
        raw_sku: 'SAFE-SKU-1',
        name: '   =cmd|"/C calc"!A0',
        action: 'VALIDATION_ERROR',
        validation_errors: ['Invalid price: =1+1'],
        warnings: []
      },
      {
        row_number: 3,
        normalized_sku: 'EVIL-SKU',
        raw_sku: 'EVIL-SKU',
        name: '\t@SUM(A1:A10)',
        action: 'VALIDATION_ERROR',
        validation_errors: ['\u0000+calc_error'],
        warnings: ['|cmd|test warning']
      }
    ];

    const csvOutput = exportErrorsCsv(errorRows);
    assert.ok(csvOutput.includes('"\'=cmd|""/C calc""!A0"'), 'Product name formula must be escaped with single quote');
    assert.ok(csvOutput.includes('"\'@SUM(A1:A10)"'), 'Tab-prefixed formula must be escaped with single quote');
    assert.ok(csvOutput.includes('"\'+calc_error"'), 'Control char prefixed error must be escaped with single quote');
  });

  await t.test('14. exportCatalogCsv protects catalog product fields with formula injection defense', () => {
    const products: any[] = [
      {
        sku: 'SKU-001',
        name: 'Normal Product',
        retail_price: 199.99,
        cost_price: 100.00,
        stock_quantity: 50,
        stock_status: 'in_stock'
      },
      {
        sku: 'SKU-INJECT',
        name: '=HYPERLINK("http://attacker.com", "Click Here")',
        retail_price: 29.99,
        cost_price: null,
        stock_quantity: -5, // Pure negative number
        stock_status: 'out_of_stock'
      }
    ];

    const csvOutput = exportCatalogCsv(products);
    assert.ok(csvOutput.includes('"Normal Product"'));
    assert.ok(csvOutput.includes('"\'=HYPERLINK(""http://attacker.com"", ""Click Here"")"'), 'Hyperlink formula must be escaped with single quote');
    assert.ok(csvOutput.includes('"-5"'), 'Pure negative numbers must not be altered');
  });
});

