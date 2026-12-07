import type { ApiRequest, ApiResponse } from '../types.ts';
import {
  resolveStaScopesForApiOperation,
  type SyncPricerRepository
} from '../../../../packages/database/src/index.ts';
import { sendProblemResponse } from '../middleware/error-handler.ts';

export function registerProductRoutes(
  router: { addRoute: (method: string, path: string, handler: any, options?: any) => void },
  repository: SyncPricerRepository
) {
  // GET /api/v1/products
  router.addRoute('GET', '/api/v1/products', async (req: ApiRequest, res: ApiResponse) => {
    const page = parseInt(req.query.page || '1', 10);
    const limit = Math.min(250, parseInt(req.query.limit || '50', 10));
    const search = req.query.search;
    const category = req.query.category;
    const stockStatus = req.query.stock_status;

    const result = await repository.getProducts({
      page,
      limit,
      search,
      category,
      stock_status: stockStatus
    });

    res.sendJson(200, {
      success: true,
      data: result.products,
      pagination: {
        total: result.total,
        page,
        limit,
        total_pages: Math.ceil(result.total / limit)
      }
    });
  }, { requiresAuth: true, requiredScopes: ['read:products'], operation: 'products.list' });

  // GET /api/v1/products/:sku
  router.addRoute('GET', '/api/v1/products/:sku', async (req: ApiRequest, res: ApiResponse) => {
    const sku = req.params.sku;
    const product = await repository.getProductBySku(sku);

    if (!product) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Product Not Found',
        status: 404,
        detail: `Product with SKU "${sku}" does not exist in this workspace.`,
        instance: req.url
      });
      return;
    }

    res.sendJson(200, {
      success: true,
      data: product
    });
  }, { requiresAuth: true, requiredScopes: ['read:products'], operation: 'products.get' });

  // POST /api/v1/products
  router.addRoute('POST', '/api/v1/products', async (req: ApiRequest, res: ApiResponse) => {
    const body = req.body || {};
    const { name, sku, retail_price, cost_price, compare_at_price, stock_quantity, stock_status, brand_name, category_name } = body;

    if (!name || !sku || retail_price === undefined || retail_price === null) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'Missing Required Product Fields',
        status: 400,
        detail: 'Product creation requires "name", "sku", and a numeric "retail_price".',
        instance: req.url,
        invalid_params: [
          ...(!name ? [{ name: 'name', reason: 'Product name is mandatory' }] : []),
          ...(!sku ? [{ name: 'sku', reason: 'Product SKU is mandatory' }] : []),
          ...(retail_price === undefined ? [{ name: 'retail_price', reason: 'Retail price is mandatory' }] : [])
        ]
      });
      return;
    }

    const priceNum = parseFloat(retail_price);
    if (isNaN(priceNum) || priceNum < 0) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'Invalid Retail Price',
        status: 400,
        detail: 'Retail price must be a non-negative number.',
        instance: req.url
      });
      return;
    }

    const parsedCostPrice = cost_price !== undefined && cost_price !== null ? parseFloat(cost_price) : undefined;
    const parsedComparePrice =
      compare_at_price !== undefined && compare_at_price !== null ? parseFloat(compare_at_price) : undefined;
    const parsedStockQuantity = stock_quantity !== undefined ? parseInt(stock_quantity, 10) : 0;
    const resolvedStockStatus = stock_status || 'in_stock';

    if (req.auth) {
      req.auth.staScopes = resolveStaScopesForApiOperation('products.create', req.auth.scopes, {
        productCreatePayload: {
          retail_price: priceNum,
          cost_price: parsedCostPrice ?? 0,
          compare_at_price: parsedComparePrice ?? null,
          currency: 'USD',
          stock_quantity: parsedStockQuantity,
          stock_status: resolvedStockStatus
        }
      });
    }

    const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const slug = `${baseSlug}-${sku.toLowerCase()}`;

    const created = await repository.createProduct({
      name,
      sku,
      slug,
      retail_price: priceNum,
      cost_price: parsedCostPrice,
      compare_at_price: parsedComparePrice,
      stock_quantity: parsedStockQuantity,
      stock_status: resolvedStockStatus,
      brand_name,
      category_name,
      currency: 'USD',
      is_active: true
    });

    res.sendJson(201, {
      success: true,
      data: created
    });
  }, { requiresAuth: true, requiredScopes: ['write:products'], operation: 'products.create' });

  // PATCH /api/v1/products/:sku
  router.addRoute('PATCH', '/api/v1/products/:sku', async (req: ApiRequest, res: ApiResponse) => {
    const sku = req.params.sku;
    const body = req.body || {};

    const existing = await repository.getProductBySku(sku);
    if (!existing) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Product Not Found',
        status: 404,
        detail: `Product with SKU "${sku}" does not exist in workspace.`,
        instance: req.url
      });
      return;
    }

    const updates: any = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.retail_price !== undefined) {
      const p = parseFloat(body.retail_price);
      if (isNaN(p) || p < 0) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Invalid Retail Price',
          status: 400,
          detail: 'Retail price must be a non-negative number.',
          instance: req.url
        });
        return;
      }
      updates.retail_price = p;
    }
    if (body.cost_price !== undefined) updates.cost_price = parseFloat(body.cost_price);
    if (body.compare_at_price !== undefined) updates.compare_at_price = parseFloat(body.compare_at_price);
    if (body.stock_quantity !== undefined) updates.stock_quantity = parseInt(body.stock_quantity, 10);
    if (body.stock_status !== undefined) updates.stock_status = body.stock_status;

    if (req.auth) {
      req.auth.staScopes = resolveStaScopesForApiOperation('products.update', req.auth.scopes, {
        productUpdatePayload: { ...body, ...updates }
      });
    }

    const updated = await repository.updateProduct(sku, updates);

    res.sendJson(200, {
      success: true,
      data: updated
    });
  }, { requiresAuth: true, requiredScopes: ['write:products'], operation: 'products.update' });

  // POST /api/v1/products/bulk-update
  router.addRoute('POST', '/api/v1/products/bulk-update', async (req: ApiRequest, res: ApiResponse) => {
    const items = Array.isArray(req.body) ? req.body : (req.body?.items || req.body?.updates);

    if (!items || !Array.isArray(items) || items.length === 0) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'Missing Bulk Update Items',
        status: 400,
        detail: 'Request payload must be a non-empty array of product updates or an object with "items".',
        instance: req.url
      });
      return;
    }

    if (req.auth) {
      req.auth.staScopes = resolveStaScopesForApiOperation('products.bulk_update', req.auth.scopes, {
        productBulkUpdateItems: items
      });
    }

    let updatedCount = 0;
    let failedCount = 0;
    const results: any[] = [];

    for (const item of items) {
      if (!item.sku) {
        failedCount++;
        results.push({ sku: null, success: false, error: 'Missing SKU in item payload' });
        continue;
      }

      try {
        const updates: any = {};
        if (item.retail_price !== undefined) updates.retail_price = parseFloat(item.retail_price);
        if (item.stock_quantity !== undefined) updates.stock_quantity = parseInt(item.stock_quantity, 10);
        if (item.name !== undefined) updates.name = item.name;

        const updated = await repository.updateProduct(item.sku, updates);
        updatedCount++;
        results.push({ sku: item.sku, success: true, updatedPrice: updated.retail_price });
      } catch (err: any) {
        failedCount++;
        results.push({ sku: item.sku, success: false, error: err.message });
      }
    }

    res.sendJson(200, {
      success: failedCount === 0,
      totalProcessed: items.length,
      total_processed: items.length,
      updatedCount,
      updated_count: updatedCount,
      failedCount,
      failed_count: failedCount,
      results
    });
  }, { requiresAuth: true, requiredScopes: ['write:products'], operation: 'products.bulk_update' });
}
