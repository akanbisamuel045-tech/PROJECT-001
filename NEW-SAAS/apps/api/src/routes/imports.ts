import type { ApiRequest, ApiResponse } from '../types.ts';
import type { SyncPricerRepository } from '../../../../packages/database/src/index.ts';
import { parseSpreadsheet } from '../../../../packages/engine/src/importer.ts';
import { applyApprovedImport } from '../../../../packages/engine/src/applicator.ts';
import { sendProblemResponse } from '../middleware/error-handler.ts';

export function registerImportRoutes(
  router: { addRoute: (method: string, path: string, handler: any, options?: any) => void },
  repository: SyncPricerRepository
) {
  // POST /api/v1/imports/upload
  router.addRoute('POST', '/api/v1/imports/upload', async (req: ApiRequest, res: ApiResponse) => {
    let fileBuffer: Buffer | null = null;
    let filename = 'import.xlsx';
    let importMode = req.body?.import_mode || 'all';

    // Support both direct JSON base64 payload and binary payload
    if (req.body?.file_base64) {
      fileBuffer = Buffer.from(req.body.file_base64, 'base64');
      filename = req.body.filename || filename;
    } else if (req.rawBody && req.rawBody.length > 0) {
      fileBuffer = req.rawBody;
      const contentDisp = req.headers['content-disposition'] || '';
      const match = contentDisp.match(/filename="?([^";]+)"?/i);
      if (match) filename = match[1];
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'Empty File Upload',
        status: 400,
        detail: 'No file buffer provided. Submit either raw binary file or JSON with "file_base64".',
        instance: req.url
      });
      return;
    }

    // 1. Create batch record in DB
    const batch = await repository.createImportBatch({
      filename,
      file_format: filename.endsWith('.csv') ? 'csv' : 'xlsx',
      file_size_bytes: fileBuffer.length,
      import_mode: importMode,
      uploaded_by: req.auth?.actorEmail
    });

    // 2. Fetch existing catalog for diffing
    const { products: existingCatalog } = await repository.getProducts({ limit: 50000 });

    // 3. Parse spreadsheet
    const parseResult = await parseSpreadsheet(fileBuffer, filename, existingCatalog, {
      mode: importMode
    });

    // 4. Save rows and update batch summary
    await repository.saveImportRows(batch.id, parseResult.rows as any);
    const updatedBatch = await repository.updateImportBatch(batch.id, {
      status: 'analysed',
      column_mapping: parseResult.detected_mapping,
      summary: parseResult.summary as any
    });

    // 5. Audit log
    await repository.createAuditLog({
      action: 'IMPORT_UPLOADED_AND_ANALYSED',
      entity_type: 'import_batch',
      entity_id: batch.id,
      details: `Uploaded and analyzed "${filename}": ${parseResult.summary.total_rows} total rows (${parseResult.summary.valid_rows} valid).`
    });

    res.sendJson(201, {
      success: true,
      data: {
        batchId: batch.id,
        filename,
        status: 'analysed',
        summary: updatedBatch.summary,
        detectedMapping: parseResult.detected_mapping
      }
    });
  }, { requiresAuth: true, requiredScopes: ['write:imports'], operation: 'imports.upload' });

  // GET /api/v1/imports/:batchId
  router.addRoute('GET', '/api/v1/imports/:batchId', async (req: ApiRequest, res: ApiResponse) => {
    const batchId = req.params.batchId;
    const batch = await repository.getImportBatchById(batchId);

    if (!batch) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Import Batch Not Found',
        status: 404,
        detail: `Import batch "${batchId}" does not exist in workspace.`,
        instance: req.url
      });
      return;
    }

    res.sendJson(200, {
      success: true,
      data: batch
    });
  }, { requiresAuth: true, requiredScopes: ['read:imports'], operation: 'imports.get' });

  // GET /api/v1/imports/:batchId/preview
  router.addRoute('GET', '/api/v1/imports/:batchId/preview', async (req: ApiRequest, res: ApiResponse) => {
    const batchId = req.params.batchId;
    const batch = await repository.getImportBatchById(batchId);

    if (!batch) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Import Batch Not Found',
        status: 404,
        detail: `Import batch "${batchId}" does not exist in workspace.`,
        instance: req.url
      });
      return;
    }

    const rows = await repository.getImportRows(batchId);
    const page = parseInt(req.query.page || '1', 10);
    const limit = Math.min(250, parseInt(req.query.limit || '50', 10));
    const offset = (page - 1) * limit;

    const paginated = rows.slice(offset, offset + limit);

    res.sendJson(200, {
      success: true,
      data: paginated,
      summary: batch.summary,
      pagination: {
        total: rows.length,
        page,
        limit,
        total_pages: Math.ceil(rows.length / limit)
      }
    });
  }, { requiresAuth: true, requiredScopes: ['read:imports'], operation: 'imports.preview' });

  // POST /api/v1/imports/:batchId/approve
  router.addRoute('POST', '/api/v1/imports/:batchId/approve', async (req: ApiRequest, res: ApiResponse) => {
    const batchId = req.params.batchId;
    const batch = await repository.getImportBatchById(batchId);

    if (!batch) {
      sendProblemResponse(res, 404, {
        type: 'https://api.syncpricer.io/errors/not-found',
        title: 'Import Batch Not Found',
        status: 404,
        detail: `Import batch "${batchId}" does not exist in workspace.`,
        instance: req.url
      });
      return;
    }

    const rows = await repository.getImportRows(batchId);
    let approvedCount = 0;

    for (const r of rows) {
      if (r.is_valid && r.action !== 'SKIPPED') {
        r.approval_status = 'approved';
        approvedCount++;
      }
    }

    await repository.saveImportRows(batchId, rows);
    await repository.updateImportBatch(batchId, {
      status: 'approved_for_application',
      approved_by: req.auth?.actorEmail,
      approved_at: new Date()
    });

    res.sendJson(200, {
      success: true,
      batchId,
      status: 'approved_for_application',
      approvedCount,
      data: {
        batchId,
        status: 'approved_for_application',
        approvedCount
      }
    });
  }, { requiresAuth: true, requiredScopes: ['write:imports'], operation: 'imports.approve' });

  // POST /api/v1/imports/:batchId/apply
  router.addRoute('POST', '/api/v1/imports/:batchId/apply', async (req: ApiRequest, res: ApiResponse) => {
    const batchId = req.params.batchId;
    const rows = await repository.getImportRows(batchId);

    if (rows.length === 0) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'No Rows to Apply',
        status: 400,
        detail: 'Batch has no parsed rows ready for application.',
        instance: req.url
      });
      return;
    }

    const result = await applyApprovedImport(
      batchId,
      rows as any,
      repository,
      req.auth?.actorEmail || 'api_user'
    );

    res.sendJson(200, {
      success: result.success,
      batchId,
      createdCount: result.createdCount,
      updatedCount: result.updatedCount,
      failedCount: result.failedCount,
      snapshotId: result.snapshotId,
      applied_rows: result.createdCount + result.updatedCount,
      data: {
        batchId,
        createdCount: result.createdCount,
        updatedCount: result.updatedCount,
        failedCount: result.failedCount,
        applied_rows: result.createdCount + result.updatedCount,
        snapshotId: result.snapshotId
      }
    });
  }, { requiresAuth: true, requiredScopes: ['write:imports'], operation: 'imports.apply' });

  // POST /api/v1/imports/:batchId/rollback
  router.addRoute('POST', '/api/v1/imports/:batchId/rollback', async (req: ApiRequest, res: ApiResponse) => {
    const batchId = req.params.batchId;
    const forceOverride = req.body?.forceConflictOverride === true;

    const rollbackResult = await repository.executeRollback(batchId, {
      rolledBackBy: req.auth?.actorEmail || 'api_user',
      forceConflictOverride: forceOverride
    });

    res.sendJson(200, {
      success: rollbackResult.status !== 'skipped_due_to_conflicts',
      batchId,
      status: rollbackResult.status,
      restoredCount: rollbackResult.restoredCount,
      skippedConflictCount: rollbackResult.skippedConflictCount,
      conflicts: rollbackResult.conflicts
    });
  }, { requiresAuth: true, requiredScopes: ['write:imports'], operation: 'imports.rollback' });
}
