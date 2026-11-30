/**
 * BullMQ Job Types, Retry Policies & Progress Contracts
 */

export interface ImportJobData {
  jobId: string;
  tenantId: string;
  batchId: string;
  fileBufferBase64: string;
  filename: string;
  fileFormat: 'xlsx' | 'xls' | 'csv';
  importMode: 'all' | 'create_only' | 'update_only';
  customMapping?: Record<string, string>;
  idempotencyKey?: string;
}

export interface SyncJobData {
  jobId: string;
  tenantId: string;
  storeId: string;
  storePlatform: 'shopify' | 'woocommerce' | 'custom_api';
  batchId?: string;
  productPayloads: Array<{
    sku: string;
    name: string;
    retailPrice: number;
    stockQuantity: number;
    stockStatus: string;
  }>;
  idempotencyKey?: string;
}

export interface JobProgress {
  progressPercent: number;
  stage: 'ingesting' | 'parsing' | 'validating' | 'diffing' | 'dispatching' | 'completed';
  processedItems: number;
  totalItems: number;
  currentMessage?: string;
}

export interface JobExecutionResult {
  success: boolean;
  jobId: string;
  tenantId: string;
  processedCount: number;
  errorCount: number;
  errorMessage?: string;
  completedAt: Date;
}

export const QUEUE_RETRY_POLICY = {
  attempts: 3,
  backoff: {
    type: 'exponential' as const,
    delay: 2000 // 2s, 4s, 8s
  },
  removeOnComplete: 1000,
  removeOnFail: 5000
};

