import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SchemaDiscoveryEngine } from '../../../packages/connectors/src/mapping/schema-discovery.ts';
import { MappingPreviewService } from '../../../packages/connectors/src/mapping/mapping-preview.ts';
import type { StoreMappingConfiguration } from '../../../packages/connectors/src/mapping/types.ts';

describe('Suite 9: Schema Discovery and Dry-Run Preview Tests', () => {
  it('DISC-01: Heuristic discovery accurately identifies target fields and product array', () => {
    const samplePayload = {
      data: {
        products: [
          {
            sku: 'PROD-ALPHA-10',
            title: 'Wireless Ergonomic Keyboard',
            price: 79.99,
            quantity: 50,
            cost_price: 35.00
          }
        ]
      }
    };

    const discovery = SchemaDiscoveryEngine.discover(samplePayload);

    assert.strictEqual(discovery.autoActivated, false);
    assert.strictEqual(discovery.requiresMerchantApproval, true);
    assert.strictEqual(discovery.sampleRecordCount, 1);
    assert.strictEqual(discovery.detectedArrayPath, 'data.products');

    const skuCandidate = discovery.suggestions.find(s => s.suggestedTargetField === 'sku');
    assert.notStrictEqual(skuCandidate, undefined);
    assert.strictEqual(skuCandidate!.sourcePath, 'sku');

    const nameCandidate = discovery.suggestions.find(s => s.suggestedTargetField === 'name');
    assert.notStrictEqual(nameCandidate, undefined);
    assert.strictEqual(nameCandidate!.sourcePath, 'title');

    const priceCandidate = discovery.suggestions.find(s => s.suggestedTargetField === 'retailPrice');
    assert.notStrictEqual(priceCandidate, undefined);
    assert.strictEqual(priceCandidate!.sourcePath, 'price');

    // Confidential cost_price must never be suggested as a target mapping
    const costCandidate = discovery.suggestions.find(s => s.sourcePath.includes('cost_price') && s.suggestedTargetField !== null);
    assert.strictEqual(costCandidate, undefined);
  });

  it('PREV-01: Dry-run preview executes transformation without persisting or auto-activating', () => {
    const samplePayload = {
      items: [
        {
          id: '101',
          code: 'KEYBOARD-01',
          name: 'Mechanical Gaming Keyboard',
          retail: '$ 129.99',
          stock: '25'
        },
        {
          id: '102',
          code: 'MOUSE-02',
          name: 'Optical Gaming Mouse',
          retail: '$ 49.99',
          stock: '150'
        }
      ]
    };

    const config: StoreMappingConfiguration = {
      version: 1,
      inbound: {
        catalog: {
          productsArrayPath: 'items',
          fields: [
            { sourcePath: 'code', targetField: 'sku' },
            { sourcePath: 'name', targetField: 'name' },
            { sourcePath: 'retail', targetField: 'retailPrice', operators: [{ operator: 'parse_price' }] },
            { sourcePath: 'stock', targetField: 'stockQuantity', operators: [{ operator: 'to_integer' }] }
          ]
        }
      }
    };

    const preview = MappingPreviewService.previewInbound(samplePayload, config);

    assert.strictEqual(preview.isDryRun, true);
    assert.strictEqual(preview.autoActivated, false);
    assert.strictEqual(preview.validation.isValid, true);
    assert.strictEqual(preview.transformedProducts.length, 2);
    assert.strictEqual(preview.summary.totalRecords, 2);
    assert.strictEqual(preview.summary.succeededCount, 2);
    assert.strictEqual(preview.summary.failedCount, 0);

    const first = preview.transformedProducts[0];
    assert.strictEqual(first.sku, 'KEYBOARD-01');
    assert.strictEqual(first.title, 'Mechanical Gaming Keyboard');
    assert.strictEqual(first.variants[0].price, 129.99);
    assert.strictEqual(first.variants[0].stockQuantity, 25);
  });

  it('PREV-02: Dry-run preview isolates record errors and produces structured traces', () => {
    const samplePayload = {
      items: [
        {
          code: 'GOOD-1',
          name: 'Good Item',
          retail: '10.00',
          stock: '5'
        },
        {
          code: 'BAD-2',
          name: 'Bad Item',
          retail: 'not-a-price',
          stock: '5'
        }
      ]
    };

    const config: StoreMappingConfiguration = {
      version: 1,
      inbound: {
        catalog: {
          productsArrayPath: 'items',
          fields: [
            { sourcePath: 'code', targetField: 'sku' },
            { sourcePath: 'name', targetField: 'name' },
            { sourcePath: 'retail', targetField: 'retailPrice', operators: [{ operator: 'parse_price' }] },
            { sourcePath: 'stock', targetField: 'stockQuantity' }
          ]
        }
      }
    };

    const preview = MappingPreviewService.previewInbound(samplePayload, config);

    assert.strictEqual(preview.summary.totalRecords, 2);
    assert.strictEqual(preview.summary.succeededCount, 1);
    assert.strictEqual(preview.summary.failedCount, 1);
    assert.strictEqual(preview.errors.length, 1);
    assert.strictEqual(preview.errors[0].recordIndex, 1);
    assert.strictEqual(preview.errors[0].field, 'retailPrice');
  });
});
