import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SyncPricerRepository,
  runWithTenant,
  TenantAccessViolationError
} from '../../packages/database/src/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Suite 7: Database & Repository Integration Tests (DB-01..07)', () => {
  let db: PGlite;
  const tenantAId = 'a0000000-0000-0000-0000-000000000001';
  const tenantBId = 'b0000000-0000-0000-0000-000000000002';
  const storeAId = '11111111-1111-1111-1111-111111111111';
  const storeBId = '22222222-2222-2222-2222-222222222222';

  before(async () => {
    db = new PGlite();
    const schemaPath = path.resolve(__dirname, '../../packages/database/src/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await db.exec(schemaSql);

    // Setup base tenants and stores in PGlite
    await db.exec(`
      INSERT INTO tenants (id, slug, name, company_email, currency)
      VALUES 
        ('${tenantAId}', 'tenant-alpha', 'Tenant Alpha Corp', 'alpha@example.com', 'USD'),
        ('${tenantBId}', 'tenant-beta', 'Tenant Beta LLC', 'beta@example.com', 'EUR');

      INSERT INTO stores (id, tenant_id, platform, name, url)
      VALUES 
        ('${storeAId}', '${tenantAId}', 'custom_api', 'Alpha Custom Store', 'https://store-a.example.com'),
        ('${storeBId}', '${tenantBId}', 'custom_api', 'Beta Custom Store', 'https://store-b.example.com');

      CREATE ROLE syncpricer_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
      GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO syncpricer_app;
      GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO syncpricer_app;
      SET ROLE syncpricer_app;
    `);
  });

  it('DB-01: Composite Foreign Key blocks cross-tenant mapping creation in PostgreSQL', async () => {
    // Under Tenant B session, attempt to link Tenant B mapping to Store A (owned by Tenant A)
    await db.exec(`SET app.current_tenant_id = '${tenantBId}';`);

    await assert.rejects(
      async () => {
        await db.query(`
          INSERT INTO store_field_mappings (tenant_id, store_id, mapping_type, version, is_active, config)
          VALUES ('${tenantBId}', '${storeAId}', 'inbound_catalog', 1, TRUE, '{"test": true}'::jsonb);
        `);
      },
      (err: any) => {
        // Must fail with foreign key violation, not RLS violation
        return err && (err.message.includes('violates foreign key') || err.message.includes('fk_store_field_mappings'));
      },
      'Composite FK must prohibit cross-tenant store mapping reference'
    );
  });

  it('DB-02: Partial Unique Index guarantees at most one active version per (tenant_id, store_id, mapping_type)', async () => {
    // Under Tenant A session, insert first active mapping
    await db.exec(`SET app.current_tenant_id = '${tenantAId}';`);

    await db.query(`
      INSERT INTO store_field_mappings (tenant_id, store_id, mapping_type, version, is_active, config)
      VALUES ('${tenantAId}', '${storeAId}', 'inbound_catalog', 1, TRUE, '{"v": 1}'::jsonb);
    `);

    // Attempt to insert second active mapping for same store and type without deactivating v1
    await assert.rejects(
      async () => {
        await db.query(`
          INSERT INTO store_field_mappings (tenant_id, store_id, mapping_type, version, is_active, config)
          VALUES ('${tenantAId}', '${storeAId}', 'inbound_catalog', 2, TRUE, '{"v": 2}'::jsonb);
        `);
      },
      (err: any) => {
        // Unique index violation error code 23505
        return err && (err.code === '23505' || err.message.includes('unique') || err.message.includes('idx_store_field_mappings_single_active'));
      },
      'Partial unique index must prevent multiple active versions'
    );
  });

  it('DB-03: In-memory repository creates versioned mapping with auto-incrementing versions', async () => {
    const repo = new SyncPricerRepository();
    repo.clear();

    const tenantA = await repo.createTenant({ slug: 'alpha', name: 'Alpha', company_email: 'a@test.com' });

    await runWithTenant({ tenantId: tenantA.id }, async () => {
      const store = await repo.createStore({
        platform: 'custom_api',
        name: 'Store Alpha',
        url: 'https://store-a.example.com',
        encrypted_credentials: {}
      });

      const v1 = await repo.createFieldMapping({
        store_id: store.id,
        mapping_type: 'inbound_catalog',
        config: { version: 1 }
      });
      assert.strictEqual(v1.version, 1);
      assert.strictEqual(v1.is_active, true);

      const v2 = await repo.createFieldMapping({
        store_id: store.id,
        mapping_type: 'inbound_catalog',
        config: { version: 2 }
      });
      assert.strictEqual(v2.version, 2);
      assert.strictEqual(v2.is_active, true);

      // Verify v1 is now deactivated
      const active = await repo.getActiveFieldMapping(store.id, 'inbound_catalog');
      assert.strictEqual(active?.version, 2);
    });
  });

  it('DB-04: In-memory repository activates target version and deactivates others', async () => {
    const repo = new SyncPricerRepository();
    repo.clear();

    const tenant = await repo.createTenant({ slug: 'test-ten', name: 'Test', company_email: 't@test.com' });

    await runWithTenant({ tenantId: tenant.id }, async () => {
      const store = await repo.createStore({
        platform: 'custom_api',
        name: 'Store 1',
        url: 'https://s1.example.com',
        encrypted_credentials: {}
      });

      await repo.createFieldMapping({ store_id: store.id, mapping_type: 'inbound_catalog', config: { v: 1 } });
      await repo.createFieldMapping({ store_id: store.id, mapping_type: 'inbound_catalog', config: { v: 2 } });
      await repo.createFieldMapping({ store_id: store.id, mapping_type: 'inbound_catalog', config: { v: 3 } });

      let active = await repo.getActiveFieldMapping(store.id, 'inbound_catalog');
      assert.strictEqual(active?.version, 3);

      // Activate version 1
      const activatedV1 = await repo.activateFieldMappingVersion(store.id, 'inbound_catalog', 1);
      assert.strictEqual(activatedV1.version, 1);
      assert.strictEqual(activatedV1.is_active, true);

      active = await repo.getActiveFieldMapping(store.id, 'inbound_catalog');
      assert.strictEqual(active?.version, 1);
    });
  });

  it('DB-05: In-memory repository lists all historical versions sorted descending', async () => {
    const repo = new SyncPricerRepository();
    repo.clear();

    const tenant = await repo.createTenant({ slug: 'list-ten', name: 'List', company_email: 'l@test.com' });

    await runWithTenant({ tenantId: tenant.id }, async () => {
      const store = await repo.createStore({
        platform: 'custom_api',
        name: 'Store 2',
        url: 'https://s2.example.com',
        encrypted_credentials: {}
      });

      await repo.createFieldMapping({ store_id: store.id, mapping_type: 'inbound_catalog', config: { v: 1 } });
      await repo.createFieldMapping({ store_id: store.id, mapping_type: 'inbound_catalog', config: { v: 2 } });
      await repo.createFieldMapping({ store_id: store.id, mapping_type: 'inbound_catalog', config: { v: 3 } });

      const versions = await repo.listFieldMappingVersions(store.id, 'inbound_catalog');
      assert.strictEqual(versions.length, 3);
      assert.strictEqual(versions[0].version, 3);
      assert.strictEqual(versions[1].version, 2);
      assert.strictEqual(versions[2].version, 1);
    });
  });

  it('DB-06: Cross-tenant access attempts throw TenantAccessViolationError', async () => {
    const repo = new SyncPricerRepository();
    repo.clear();

    const tenantA = await repo.createTenant({ slug: 'ta', name: 'Tenant A', company_email: 'ta@test.com' });
    const tenantB = await repo.createTenant({ slug: 'tb', name: 'Tenant B', company_email: 'tb@test.com' });

    let storeAId: string = '';
    await runWithTenant({ tenantId: tenantA.id }, async () => {
      const store = await repo.createStore({
        platform: 'custom_api',
        name: 'Store A',
        url: 'https://sa.example.com',
        encrypted_credentials: {}
      });
      storeAId = store.id;
      await repo.createFieldMapping({ store_id: store.id, mapping_type: 'inbound_catalog', config: { v: 1 } });
    });

    // Attempt to access Store A mapping from Tenant B context
    await runWithTenant({ tenantId: tenantB.id }, async () => {
      await assert.rejects(
        async () => {
          await repo.getActiveFieldMapping(storeAId, 'inbound_catalog');
        },
        (err: any) => err instanceof TenantAccessViolationError
      );

      await assert.rejects(
        async () => {
          await repo.createFieldMapping({
            store_id: storeAId,
            mapping_type: 'inbound_catalog',
            config: { v: 2 }
          });
        },
        (err: any) => err instanceof TenantAccessViolationError
      );

      await assert.rejects(
        async () => {
          await repo.listFieldMappingVersions(storeAId, 'inbound_catalog');
        },
        (err: any) => err instanceof TenantAccessViolationError
      );
    });
  });

  it('DB-07: PostgreSQL RLS prevents uninitialized and cross-tenant queries', async () => {
    // Reset tenant setting
    await db.exec("SET app.current_tenant_id = '';");
    let res = await db.query('SELECT * FROM store_field_mappings;');
    assert.strictEqual(res.rows.length, 0, 'Uninitialized session must return 0 mappings under RLS');

    // Tenant Alpha session: reads only Tenant Alpha mappings
    await db.exec(`SET app.current_tenant_id = '${tenantAId}';`);
    res = await db.query('SELECT * FROM store_field_mappings;');
    assert.strictEqual(res.rows.length, 1);
    assert.strictEqual((res.rows[0] as any).tenant_id, tenantAId);

    // Tenant Beta session: reads 0 mappings (none created for Tenant Beta)
    await db.exec(`SET app.current_tenant_id = '${tenantBId}';`);
    res = await db.query('SELECT * FROM store_field_mappings;');
    assert.strictEqual(res.rows.length, 0);
  });
});
