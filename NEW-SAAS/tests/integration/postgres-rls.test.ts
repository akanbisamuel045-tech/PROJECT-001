import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Real PostgreSQL 16 Engine Row-Level Security (RLS) Isolation Tests', () => {
  let db: PGlite;
  const tenantAId = 'a0000000-0000-0000-0000-000000000001';
  const tenantBId = 'b0000000-0000-0000-0000-000000000002';
  let productA1Id: string;

  before(async () => {
    db = new PGlite();
    // Load and execute production PostgreSQL schema directly from packages/database/src/schema.sql
    const schemaPath = path.resolve(__dirname, '../../packages/database/src/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await db.exec(schemaSql);

    // Create the two test tenants in the tenants table
    await db.query(`
      INSERT INTO tenants (id, slug, name, company_email, currency)
      VALUES 
        ('${tenantAId}', 'tenant-alpha', 'Tenant Alpha Corp', 'alpha@example.com', 'USD'),
        ('${tenantBId}', 'tenant-beta', 'Tenant Beta LLC', 'beta@example.com', 'EUR');
    `);

    // In PostgreSQL, table owners/superusers bypass RLS.
    // SyncPricer production applications connect as a standard non-superuser application role.
    await db.exec(`
      CREATE ROLE syncpricer_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
      GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO syncpricer_app;
      GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO syncpricer_app;
      SET ROLE syncpricer_app;
    `);
  });

  it('1. Uninitialized Context: Queries return 0 rows when app.current_tenant_id is not set', async () => {
    // Reset session setting to empty
    await db.exec("SET app.current_tenant_id = '';");

    const res = await db.query('SELECT * FROM products;');
    assert.strictEqual(res.rows.length, 0, 'Uninitialized session must not expose any products');

    const imports = await db.query('SELECT * FROM import_batches;');
    assert.strictEqual(imports.rows.length, 0, 'Uninitialized session must not expose any import batches');
  });

  it('2. Tenant Alpha Session: Can insert and read its own products', async () => {
    await db.exec(`SET app.current_tenant_id = '${tenantAId}';`);

    const insertRes = await db.query(`
      INSERT INTO products (tenant_id, sku, name, slug, retail_price, stock_quantity)
      VALUES ('${tenantAId}', 'SKU-ALPHA-100', 'Alpha Widget 100', 'alpha-widget-100', 99.99, 50)
      RETURNING id, sku, retail_price;
    `);

    assert.strictEqual(insertRes.rows.length, 1);
    productA1Id = (insertRes.rows[0] as any).id;
    assert.strictEqual((insertRes.rows[0] as any).sku, 'SKU-ALPHA-100');

    // Query products under Tenant Alpha
    const selectRes = await db.query('SELECT sku, retail_price FROM products;');
    assert.strictEqual(selectRes.rows.length, 1);
    assert.strictEqual((selectRes.rows[0] as any).sku, 'SKU-ALPHA-100');
  });

  it('3. Negative Intrusion Test: Tenant Beta CANNOT see Tenant Alpha records (Cross-Tenant SELECT)', async () => {
    // Switch active session to Tenant Beta
    await db.exec(`SET app.current_tenant_id = '${tenantBId}';`);

    // Standard SELECT
    const selectRes = await db.query('SELECT * FROM products;');
    assert.strictEqual(selectRes.rows.length, 0, 'Tenant Beta must see 0 products when querying products table');

    // Targeted SELECT attempting to probe Tenant Alpha by tenant_id or ID
    const probeRes = await db.query(`SELECT * FROM products WHERE tenant_id = '${tenantAId}';`);
    assert.strictEqual(probeRes.rows.length, 0, 'Targeted probe for Tenant Alpha records must return 0 rows under RLS');

    const probeById = await db.query(`SELECT * FROM products WHERE id = '${productA1Id}';`);
    assert.strictEqual(probeById.rows.length, 0, 'Targeted probe by product UUID must return 0 rows under RLS');
  });

  it('4. Negative Intrusion Test: Tenant Beta CANNOT mutate Tenant Alpha records (Cross-Tenant UPDATE)', async () => {
    await db.exec(`SET app.current_tenant_id = '${tenantBId}';`);

    // Attempt to update Tenant Alpha product price to 0.01
    const updateRes = await db.query(`
      UPDATE products 
      SET retail_price = 0.01 
      WHERE sku = 'SKU-ALPHA-100';
    `);

    assert.strictEqual(updateRes.affectedRows || 0, 0, 'RLS must reject cross-tenant update (0 rows affected)');

    // Verify Tenant Alpha product was NOT altered
    await db.exec(`SET app.current_tenant_id = '${tenantAId}';`);
    const checkRes = await db.query(`SELECT retail_price FROM products WHERE sku = 'SKU-ALPHA-100';`);
    assert.strictEqual(Number((checkRes.rows[0] as any).retail_price), 99.99, 'Product price must remain 99.99');
  });

  it('5. Negative Intrusion Test: Tenant Beta CANNOT delete Tenant Alpha records (Cross-Tenant DELETE)', async () => {
    await db.exec(`SET app.current_tenant_id = '${tenantBId}';`);

    const deleteRes = await db.query(`DELETE FROM products WHERE sku = 'SKU-ALPHA-100';`);
    assert.strictEqual(deleteRes.affectedRows || 0, 0, 'RLS must reject cross-tenant delete (0 rows affected)');

    // Verify Tenant Alpha product still exists
    await db.exec(`SET app.current_tenant_id = '${tenantAId}';`);
    const checkRes = await db.query(`SELECT id FROM products WHERE sku = 'SKU-ALPHA-100';`);
    assert.strictEqual(checkRes.rows.length, 1, 'Product must still exist');
  });

  it('6. Negative Intrusion Test: Tenant Beta CANNOT spoof Tenant Alpha (Cross-Tenant INSERT WITH CHECK violation)', async () => {
    await db.exec(`SET app.current_tenant_id = '${tenantBId}';`);

    // Tenant Beta tries to insert a row using Tenant Alpha's tenant_id
    await assert.rejects(
      async () => {
        await db.query(`
          INSERT INTO products (tenant_id, sku, name, slug, retail_price)
          VALUES ('${tenantAId}', 'MALICIOUS-INSERT', 'Injected Product', 'injected-product', 1.00);
        `);
      },
      (err: any) => {
        // Must fail PostgreSQL RLS WITH CHECK policy constraint
        return err.message.includes('row-level security policy') || err.message.includes('violates');
      },
      'PostgreSQL RLS WITH CHECK policy must reject inserting rows with another tenant_id'
    );
  });

  it('7. Multi-Tenant SKU Independence: Tenant Beta can create identical SKU without collision', async () => {
    await db.exec(`SET app.current_tenant_id = '${tenantBId}';`);

    // Tenant Beta inserts its OWN product with identical SKU 'SKU-ALPHA-100'
    await db.query(`
      INSERT INTO products (tenant_id, sku, name, slug, retail_price, stock_quantity)
      VALUES ('${tenantBId}', 'SKU-ALPHA-100', 'Beta Independent Product', 'beta-independent', 249.00, 15);
    `);

    // Tenant Beta sees its own version
    const betaView = await db.query("SELECT sku, name, retail_price FROM products WHERE sku = 'SKU-ALPHA-100';");
    assert.strictEqual(betaView.rows.length, 1);
    assert.strictEqual((betaView.rows[0] as any).name, 'Beta Independent Product');
    assert.strictEqual(Number((betaView.rows[0] as any).retail_price), 249.00);

    // Switch to Tenant Alpha: sees its own original version
    await db.exec(`SET app.current_tenant_id = '${tenantAId}';`);
    const alphaView = await db.query("SELECT sku, name, retail_price FROM products WHERE sku = 'SKU-ALPHA-100';");
    assert.strictEqual(alphaView.rows.length, 1);
    assert.strictEqual((alphaView.rows[0] as any).name, 'Alpha Widget 100');
    assert.strictEqual(Number((alphaView.rows[0] as any).retail_price), 99.99);
  });

  it('8. RLS across Import Batches and Audit Logs: Strictly isolated in PostgreSQL', async () => {
    // Tenant Alpha creates an import batch and audit log
    await db.exec(`SET app.current_tenant_id = '${tenantAId}';`);
    await db.query(`
      INSERT INTO import_batches (tenant_id, filename, file_format, file_size_bytes)
      VALUES ('${tenantAId}', 'alpha_catalog.xlsx', 'xlsx', 45000);
    `);
    await db.query(`
      INSERT INTO audit_logs (tenant_id, action, entity_type, entity_id, details)
      VALUES ('${tenantAId}', 'IMPORT_CREATED', 'import_batch', 'batch-1', 'Alpha import started');
    `);

    // Switch to Tenant Beta: cannot see Alpha's batches or audit logs
    await db.exec(`SET app.current_tenant_id = '${tenantBId}';`);
    const batches = await db.query('SELECT * FROM import_batches;');
    assert.strictEqual(batches.rows.length, 0, 'Tenant Beta must not see Tenant Alpha import batches');

    const logs = await db.query('SELECT * FROM audit_logs;');
    assert.strictEqual(logs.rows.length, 0, 'Tenant Beta must not see Tenant Alpha audit logs');
  });
});
