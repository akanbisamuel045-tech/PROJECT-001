import test from 'node:test';
import assert from 'node:assert';
import {
  SyncPricerRepository,
  runWithTenant,
  getTenantStore
} from '../../packages/database/src/index.ts';

test('Database Repository & Tenant Store Unit Tests', async (t) => {
  const repo = new SyncPricerRepository();

  await t.test('Tenant and User management functions', async () => {
    const tenant = await repo.createTenant({
      slug: 'megacorp',
      name: 'MegaCorp Retail',
      company_email: 'admin@megacorp.com',
      currency: 'EUR'
    });
    assert.strictEqual(tenant.slug, 'megacorp');
    assert.strictEqual(tenant.currency, 'EUR');

    // Duplicate tenant slug rejection
    await assert.rejects(
      async () => {
        await repo.createTenant({
          slug: 'megacorp',
          name: 'MegaCorp Duplicate',
          company_email: 'admin2@megacorp.com'
        });
      },
      /already exists/i
    );

    // Retrieve by ID and Slug
    const byId = await repo.getTenantById(tenant.id);
    assert.strictEqual(byId?.name, 'MegaCorp Retail');

    const bySlug = await repo.getTenantBySlug('megacorp');
    assert.strictEqual(bySlug?.id, tenant.id);

    const nonExistent = await repo.getTenantBySlug('unknown-slug');
    assert.strictEqual(nonExistent, null);

    // User creation & duplicates
    const user = await repo.createUser({
      email: 'john@megacorp.com',
      password_hash: 'hashed_pw_123',
      first_name: 'John',
      last_name: 'Doe'
    });
    assert.strictEqual(user.email, 'john@megacorp.com');

    await assert.rejects(
      async () => {
        await repo.createUser({
          email: 'john@megacorp.com',
          password_hash: 'hashed_pw_456'
        });
      },
      /already exists/i
    );

    // Membership creation
    const mem = await repo.createMembership(tenant.id, user.id, 'admin');
    assert.strictEqual(mem.role, 'admin');
  });

  await t.test('Catalog search, pagination, and error branches', async () => {
    const tenant = await repo.createTenant({
      slug: 'search-store',
      name: 'Search Store',
      company_email: 'search@store.com'
    });

    await runWithTenant({ tenantId: tenant.id }, async () => {
      // Create products
      await repo.createProduct({
        sku: 'SEARCH-ALPHA-01',
        name: 'Alpha Wireless Headset',
        slug: 'alpha-wireless-headset',
        retail_price: 150.00,
        cost_price: 80.00,
        currency: 'USD',
        stock_quantity: 10,
        stock_status: 'in_stock',
        is_active: true
      });

      await repo.createProduct({
        sku: 'SEARCH-BETA-02',
        name: 'Beta Wired Microphone',
        slug: 'beta-wired-microphone',
        retail_price: 90.00,
        cost_price: 45.00,
        currency: 'USD',
        stock_quantity: 5,
        stock_status: 'in_stock',
        is_active: true
      });

      // Duplicate SKU rejection
      await assert.rejects(
        async () => {
          await repo.createProduct({
            sku: 'SEARCH-ALPHA-01',
            name: 'Alpha Duplicate',
            slug: 'alpha-duplicate',
            retail_price: 160.00,
            cost_price: 85.00,
            currency: 'USD',
            stock_quantity: 5,
            stock_status: 'in_stock',
            is_active: true
          });
        },
        /already exists/i
      );

      // Search filter
      const searchRes = await repo.getProducts({ search: 'Headset' });
      assert.strictEqual(searchRes.total, 1);
      assert.strictEqual(searchRes.products[0].sku, 'SEARCH-ALPHA-01');

      // Update non-existent product error
      await assert.rejects(
        async () => {
          await repo.updateProduct('NON-EXISTENT-SKU', { retail_price: 100 });
        },
        /not found in workspace/i
      );

      // Import Batch and Rows
      const batch = await repo.createImportBatch({
        filename: 'rows_test.xlsx',
        file_format: 'xlsx',
        file_size_bytes: 5000
      });

      await repo.saveImportRows(batch.id, [
        {
          id: 'row_1',
          tenant_id: tenant.id,
          import_batch_id: batch.id,
          row_number: 2,
          raw_sku: 'SEARCH-ALPHA-01',
          normalized_sku: 'SEARCH-ALPHA-01',
          raw_name: 'Alpha Headset',
          raw_data: {},
          action: 'UPDATE_EXISTING',
          is_valid: true,
          validation_errors: [],
          warnings: [],
          variance_warning: 'NONE',
          approval_status: 'unapproved',
          application_status: 'pending',
          created_at: new Date()
        }
      ]);

      const rows = await repo.getImportRows(batch.id);
      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0].normalized_sku, 'SEARCH-ALPHA-01');

      // Get store context
      const store = getTenantStore();
      assert.strictEqual(store?.tenantId, tenant.id);
    });
  });
});

