/**
 * SyncPricer Billing & Paystack Subscription Foundation
 */

export interface SubscriptionQuota {
  maxProducts: number;
  maxMonthlyRows: number;
  maxStores: number;
}

export const PLAN_QUOTAS: Record<string, SubscriptionQuota> = {
  free_trial: { maxProducts: 100, maxMonthlyRows: 500, maxStores: 1 },
  starter: { maxProducts: 1000, maxMonthlyRows: 5000, maxStores: 2 },
  professional: { maxProducts: 10000, maxMonthlyRows: 50000, maxStores: 5 },
  enterprise: { maxProducts: 1000000, maxMonthlyRows: 1000000, maxStores: 100 }
};

