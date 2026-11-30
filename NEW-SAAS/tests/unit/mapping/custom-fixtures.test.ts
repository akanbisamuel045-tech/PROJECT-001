import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FieldMapper } from '../../../packages/connectors/src/mapping/field-mapper.ts';
import type { StoreMappingConfiguration } from '../../../packages/connectors/src/mapping/types.ts';

describe('Suite 8: Real-World Ecommerce Payload Fixtures Tests', () => {
  it('FIX-01: Laravel Bagisto REST API catalog mapping', () => {
    const bagistoPayload = {
      data: [
        {
          id: 42,
          sku: 'BAGISTO-LAPTOP-01',
          name: 'Pro Ultrabook 14"',
          price: '$ 1,299.00',
          special_price: null,
          inventories: [
            { qty: 35 }
          ],
          supplier_cost: 850.00,
          custom_fields: {
            color: 'Space Gray'
          }
        }
      ]
    };

    const config: StoreMappingConfiguration = {
      version: 1,
      inbound: {
        catalog: {
          productsArrayPath: 'data',
          fields: [
            { sourcePath: 'sku', targetField: 'sku', operators: [{ operator: 'normalize_sku' }] },
            { sourcePath: 'name', targetField: 'name', operators: [{ operator: 'trim' }] },
            { sourcePath: 'price', targetField: 'retailPrice', operators: [{ operator: 'parse_price' }] },
            { sourcePath: 'special_price', targetField: 'compareAtPrice' },
            { sourcePath: 'inventories[0].qty', targetField: 'stockQuantity', operators: [{ operator: 'to_integer' }] }
          ]
        }
      }
    };

    const result = FieldMapper.mapInboundCatalog(bagistoPayload, config);
    assert.strictEqual(result.errors.length, 0);
    assert.strictEqual(result.products.length, 1);

    const product = result.products[0];
    assert.strictEqual(product.sku, 'BAGISTO-LAPTOP-01');
    assert.strictEqual(product.title, 'Pro Ultrabook 14"');
    assert.strictEqual(product.variants[0].price, 1299.00);
    assert.strictEqual(product.variants[0].compareAtPrice, null);
    assert.strictEqual(product.variants[0].stockQuantity, 35);
    assert.strictEqual(product.variants[0].sku, 'BAGISTO-LAPTOP-01');
  });

  it('FIX-02: Django Saleor GraphQL edges structure mapping', () => {
    const saleorPayload = {
      data: {
        products: {
          edges: [
            {
              node: {
                id: 'UHJvZHVjdDox',
                name: 'Saleor Organic Cotton T-Shirt',
                defaultVariant: {
                  sku: 'TSHIRT-ORG-M',
                  pricing: {
                    price: {
                      gross: {
                        amount: 35.50
                      }
                    }
                  },
                  quantityAvailable: 120
                }
              }
            }
          ]
        }
      }
    };

    const config: StoreMappingConfiguration = {
      version: 1,
      inbound: {
        catalog: {
          productsArrayPath: 'data.products.edges[*].node',
          fields: [
            { sourcePath: 'defaultVariant.sku', targetField: 'sku' },
            { sourcePath: 'name', targetField: 'name' },
            { sourcePath: 'defaultVariant.pricing.price.gross.amount', targetField: 'retailPrice' },
            { sourcePath: 'defaultVariant.quantityAvailable', targetField: 'stockQuantity' }
          ]
        }
      }
    };

    const result = FieldMapper.mapInboundCatalog(saleorPayload, config);
    assert.strictEqual(result.errors.length, 0);
    assert.strictEqual(result.products.length, 1);

    const product = result.products[0];
    assert.strictEqual(product.sku, 'TSHIRT-ORG-M');
    assert.strictEqual(product.title, 'Saleor Organic Cotton T-Shirt');
    assert.strictEqual(product.variants[0].price, 35.50);
    assert.strictEqual(product.variants[0].stockQuantity, 120);
  });

  it('FIX-03: Node.js Express Custom Payload with confidential cost stripping', () => {
    const expressPayload = {
      items: [
        {
          item_code: 'NODE-SRV-900',
          title: 'Rackmount Server 1U',
          pricing: {
            msrp: '2,499.99',
            cost_price: 1500.00,
            wholesale: 1800.00
          },
          inventory_levels: {
            on_hand: 12
          }
        }
      ]
    };

    const config: StoreMappingConfiguration = {
      version: 1,
      inbound: {
        catalog: {
          productsArrayPath: 'items',
          fields: [
            { sourcePath: 'item_code', targetField: 'sku' },
            { sourcePath: 'title', targetField: 'name' },
            { sourcePath: 'pricing.msrp', targetField: 'retailPrice', operators: [{ operator: 'parse_price' }] },
            { sourcePath: 'inventory_levels.on_hand', targetField: 'stockQuantity' }
          ]
        }
      }
    };

    const result = FieldMapper.mapInboundCatalog(expressPayload, config);
    assert.strictEqual(result.errors.length, 0);
    assert.strictEqual(result.products.length, 1);

    const product = result.products[0];
    assert.strictEqual(product.sku, 'NODE-SRV-900');
    assert.strictEqual(product.title, 'Rackmount Server 1U');
    assert.strictEqual(product.variants[0].price, 2499.99);
    assert.strictEqual(product.variants[0].stockQuantity, 12);
  });

  it('FIX-04: Java Spring Boot Enterprise Payload with currency string parsing', () => {
    const springPayload = {
      payload: {
        content: [
          {
            partNumber: 'IND-VALVE-505',
            description: 'Hydraulic Control Valve 2"',
            standardPrice: '1,499.00 USD',
            stockCount: 85
          }
        ]
      }
    };

    const config: StoreMappingConfiguration = {
      version: 1,
      inbound: {
        catalog: {
          productsArrayPath: 'payload.content',
          fields: [
            { sourcePath: 'partNumber', targetField: 'sku' },
            { sourcePath: 'description', targetField: 'name' },
            { sourcePath: 'standardPrice', targetField: 'retailPrice', operators: [{ operator: 'parse_price' }] },
            { sourcePath: 'stockCount', targetField: 'stockQuantity' }
          ]
        }
      }
    };

    const result = FieldMapper.mapInboundCatalog(springPayload, config);
    assert.strictEqual(result.errors.length, 0);
    assert.strictEqual(result.products.length, 1);

    const product = result.products[0];
    assert.strictEqual(product.sku, 'IND-VALVE-505');
    assert.strictEqual(product.title, 'Hydraulic Control Valve 2"');
    assert.strictEqual(product.variants[0].price, 1499.00);
    assert.strictEqual(product.variants[0].stockQuantity, 85);
  });
});
