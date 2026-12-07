import type { ApiRequest, ApiResponse } from '../types.ts';
import type { SyncPricerRepository, StoreMappingType } from '../../../../packages/database/src/index.ts';
import {
  MappingConfigValidator,
  MappingPreviewService,
  SchemaDiscoveryEngine,
  type StoreMappingConfiguration
} from '../../../../packages/connectors/src/mapping/index.ts';
import { sendProblemResponse, handleRouteError } from '../middleware/error-handler.ts';

const VALID_MAPPING_TYPES: ReadonlySet<string> = new Set<string>([
  'inbound_catalog',
  'outbound_price',
  'outbound_inventory'
]);

export function registerMappingRoutes(
  router: { addRoute: (method: string, path: string, handler: any, options?: any) => void },
  repository: SyncPricerRepository
) {
  // 1. POST /api/v1/stores/:storeId/mappings - Create versioned mapping
  router.addRoute('POST', '/api/v1/stores/:storeId/mappings', async (req: ApiRequest, res: ApiResponse) => {
    try {
      const storeId = req.params.storeId;
      const body = req.body || {};
      const { mapping_type, config, is_active } = body;

      if (!storeId) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Missing Store ID',
          status: 400,
          detail: 'Store ID is required in URL path.',
          instance: req.url,
          code: 'MISSING_STORE_ID'
        });
        return;
      }

      if (!mapping_type || !VALID_MAPPING_TYPES.has(mapping_type)) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Invalid Mapping Type',
          status: 400,
          detail: `mapping_type must be one of: ${Array.from(VALID_MAPPING_TYPES).join(', ')}.`,
          instance: req.url,
          code: 'INVALID_MAPPING_TYPE'
        });
        return;
      }

      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Missing Mapping Configuration',
          status: 400,
          detail: 'config object is required.',
          instance: req.url,
          code: 'MISSING_CONFIGURATION'
        });
        return;
      }

      // Design-time schema and security validation
      const validation = MappingConfigValidator.validate(config as StoreMappingConfiguration);
      if (!validation.isValid) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Mapping Configuration Validation Failed',
          status: 400,
          detail: validation.errors.map(e => `${e.field}: ${e.message}`).join('; '),
          instance: req.url,
          code: validation.errors[0]?.errorCode || 'INVALID_CONFIGURATION',
          invalid_params: validation.errors.map(e => ({ name: e.field, reason: e.message }))
        });
        return;
      }

      const mapping = await repository.createFieldMapping({
        store_id: storeId,
        mapping_type: mapping_type as StoreMappingType,
        config: config as Record<string, any>,
        is_active: is_active !== false
      });

      res.sendJson(201, {
        success: true,
        data: mapping
      });
    } catch (err: any) {
      handleRouteError(err, res, req.url || '');
    }
  }, { requiresAuth: true, requiredScopes: ['write:stores'], operation: 'mappings.create' });

  // 2. GET /api/v1/stores/:storeId/mappings/:mappingType - Get active mapping
  router.addRoute('GET', '/api/v1/stores/:storeId/mappings/:mappingType', async (req: ApiRequest, res: ApiResponse) => {
    try {
      const { storeId, mappingType } = req.params;

      if (!VALID_MAPPING_TYPES.has(mappingType)) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Invalid Mapping Type',
          status: 400,
          detail: `mappingType must be one of: ${Array.from(VALID_MAPPING_TYPES).join(', ')}.`,
          instance: req.url || '',
          code: 'INVALID_MAPPING_TYPE'
        });
        return;
      }

      const mapping = await repository.getActiveFieldMapping(storeId, mappingType as StoreMappingType);
      if (!mapping) {
        sendProblemResponse(res, 404, {
          type: 'https://api.syncpricer.io/errors/not-found',
          title: 'Active Mapping Not Found',
          status: 404,
          detail: `No active field mapping found for store "${storeId}" and type "${mappingType}".`,
          instance: req.url || '',
          code: 'MAPPING_NOT_FOUND'
        });
        return;
      }

      res.sendJson(200, {
        success: true,
        data: mapping
      });
    } catch (err: any) {
      handleRouteError(err, res, req.url || '');
    }
  }, { requiresAuth: true, requiredScopes: ['read:stores'], operation: 'mappings.get_active' });

  // 3. GET /api/v1/stores/:storeId/mappings/:mappingType/versions - List mapping versions
  router.addRoute('GET', '/api/v1/stores/:storeId/mappings/:mappingType/versions', async (req: ApiRequest, res: ApiResponse) => {
    try {
      const { storeId, mappingType } = req.params;

      if (!VALID_MAPPING_TYPES.has(mappingType)) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Invalid Mapping Type',
          status: 400,
          detail: `mappingType must be one of: ${Array.from(VALID_MAPPING_TYPES).join(', ')}.`,
          instance: req.url || '',
          code: 'INVALID_MAPPING_TYPE'
        });
        return;
      }

      const versions = await repository.listFieldMappingVersions(storeId, mappingType as StoreMappingType);

      res.sendJson(200, {
        success: true,
        data: versions
      });
    } catch (err: any) {
      handleRouteError(err, res, req.url || '');
    }
  }, { requiresAuth: true, requiredScopes: ['read:stores'], operation: 'mappings.list_versions' });

  // 4. POST /api/v1/stores/:storeId/mappings/:mappingType/activate - Activate mapping version
  router.addRoute('POST', '/api/v1/stores/:storeId/mappings/:mappingType/activate', async (req: ApiRequest, res: ApiResponse) => {
    try {
      const { storeId, mappingType } = req.params;
      const body = req.body || {};
      const { version } = body;

      if (!VALID_MAPPING_TYPES.has(mappingType)) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Invalid Mapping Type',
          status: 400,
          detail: `mappingType must be one of: ${Array.from(VALID_MAPPING_TYPES).join(', ')}.`,
          instance: req.url || '',
          code: 'INVALID_MAPPING_TYPE'
        });
        return;
      }

      if (typeof version !== 'number' || !Number.isInteger(version) || version <= 0) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Invalid Version Number',
          status: 400,
          detail: 'version must be a positive integer.',
          instance: req.url || '',
          code: 'INVALID_VERSION'
        });
        return;
      }

      const activated = await repository.activateFieldMappingVersion(
        storeId,
        mappingType as StoreMappingType,
        version
      );

      res.sendJson(200, {
        success: true,
        data: activated
      });
    } catch (err: any) {
      if (err.message?.includes('conflict') || err.message?.includes('23505')) {
        sendProblemResponse(res, 409, {
          type: 'https://api.syncpricer.io/errors/conflict',
          title: 'Mapping Activation Conflict',
          status: 409,
          detail: 'A concurrent mapping activation conflict occurred. Please retry.',
          instance: req.url || '',
          code: 'CONCURRENT_ACTIVATION_CONFLICT'
        });
        return;
      }
      handleRouteError(err, res, req.url || '');
    }
  }, { requiresAuth: true, requiredScopes: ['write:stores'], operation: 'mappings.activate' });

  // 5. POST /api/v1/stores/:storeId/mappings/preview - Dry-run mapping preview
  router.addRoute('POST', '/api/v1/stores/:storeId/mappings/preview', async (req: ApiRequest, res: ApiResponse) => {
    try {
      const storeId = req.params.storeId;
      const body = req.body || {};
      const { sample_payload, config, limit } = body;

      if (!sample_payload) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Missing Sample Payload',
          status: 400,
          detail: 'sample_payload is required for preview execution.',
          instance: req.url,
          code: 'MISSING_SAMPLE_PAYLOAD'
        });
        return;
      }

      // If config is not supplied in body, attempt to fetch store's active mapping
      let effectiveConfig = config as StoreMappingConfiguration;
      if (!effectiveConfig) {
        const activeMapping = await repository.getActiveFieldMapping(storeId, 'inbound_catalog');
        if (!activeMapping) {
          sendProblemResponse(res, 400, {
            type: 'https://api.syncpricer.io/errors/validation-failed',
            title: 'No Configuration Provided',
            status: 400,
            detail: 'Either supply "config" in request body or ensure the store has an active inbound_catalog mapping.',
            instance: req.url,
            code: 'MISSING_CONFIGURATION'
          });
          return;
        }
        effectiveConfig = activeMapping.config as unknown as StoreMappingConfiguration;
      }

      const maxRecords = typeof limit === 'number' && limit > 0 ? Math.min(limit, 50) : 10;
      const previewResult = MappingPreviewService.previewInbound(sample_payload, effectiveConfig);

      res.sendJson(200, {
        success: true,
        data: previewResult
      });
    } catch (err: any) {
      handleRouteError(err, res, req.url || '');
    }
  }, { requiresAuth: true, requiredScopes: ['read:stores'], operation: 'mappings.preview' });

  // 6. POST /api/v1/stores/:storeId/mappings/discover - Heuristic schema discovery (Human Gate)
  router.addRoute('POST', '/api/v1/stores/:storeId/mappings/discover', async (req: ApiRequest, res: ApiResponse) => {
    try {
      const body = req.body || {};
      const { sample_payload } = body;

      if (!sample_payload) {
        sendProblemResponse(res, 400, {
          type: 'https://api.syncpricer.io/errors/validation-failed',
          title: 'Missing Sample Payload',
          status: 400,
          detail: 'sample_payload is required for schema discovery.',
          instance: req.url || '',
          code: 'MISSING_SAMPLE_PAYLOAD'
        });
        return;
      }

      const discoveryResult = SchemaDiscoveryEngine.discover(sample_payload);

      // Human gate: returned suggestions are purely advisory and never automatically applied
      res.sendJson(200, {
        success: true,
        human_gate_required: true,
        data: discoveryResult
      });
    } catch (err: any) {
      handleRouteError(err, res, req.url || '');
    }
  }, { requiresAuth: true, requiredScopes: ['read:stores'], operation: 'mappings.discover' });
}
