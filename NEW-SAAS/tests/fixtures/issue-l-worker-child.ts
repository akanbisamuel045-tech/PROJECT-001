import {
  SyncPricerPgRuntime,
  StaDatabaseService,
  SyncPricerRepository,
  LeaseReaperService,
  type StaSigningKeyConfig
} from '../../packages/database/src/index.ts';
import { SyncWorkerProcessor } from '../../workers/sync-worker/src/index.ts';

async function main() {
  const mode = process.env.ISSUE_L_CHILD_MODE;
  const host = process.env.ISSUE_L_PG_HOST || '127.0.0.1';
  const port = Number(process.env.ISSUE_L_PG_PORT);
  const database = process.env.ISSUE_L_PG_DB!;
  const appPassword = process.env.ISSUE_L_APP_PW || '';
  const authPassword = process.env.ISSUE_L_AUTH_PW || '';
  const retPassword = process.env.ISSUE_L_RET_PW || '';
  const workerId = process.env.ISSUE_L_WORKER_ID || `child-${process.pid}`;
  const keySecret = process.env.ISSUE_L_STA_KEY_HEX || '';

  if (mode === 'claim-race') {
    const runtime = new SyncPricerPgRuntime({
      poolMode: 'transaction',
      appUser: { host, port, database, user: 'syncpricer_app_user', password: appPassword, max: 2 }
    });
    const sta = new StaDatabaseService(runtime);
    const claimed: Array<{ jobId: string; leaseToken: string; tenantId: string; attemptCount: number }> = [];
    try {
      while (true) {
        const claim = await sta.claimNextJob({ jobType: 'sync', workerId, leaseSeconds: 30 });
        if (!claim) break;
        claimed.push({
          jobId: claim.jobId,
          leaseToken: claim.leaseToken,
          tenantId: claim.tenantId,
          attemptCount: claim.attemptCount
        });
      }
      process.stdout.write(JSON.stringify({ pid: process.pid, workerId, claimed }) + '\n');
    } finally {
      await runtime.close();
    }
    return;
  }

  if (mode === 'sigkill-sync') {
    const runtime = new SyncPricerPgRuntime({
      poolMode: 'transaction',
      authService: { host, port, database, user: 'syncpricer_auth_service', password: authPassword, max: 1 },
      appUser: { host, port, database, user: 'syncpricer_app_user', password: appPassword, max: 1 }
    });
    const sta = new StaDatabaseService(runtime);
    const signingConfig: StaSigningKeyConfig = {
      keyId: 'k2026_01',
      keySecret,
      cluster: 'sp-db-cluster-primary',
      database
    };

    try {
      const claim = await sta.claimNextJob({ jobType: 'sync', workerId, leaseSeconds: 5 });
      if (!claim) {
        process.stdout.write(JSON.stringify({ status: 'EMPTY' }) + '\n');
        return;
      }

      const processor = new SyncWorkerProcessor(new SyncPricerRepository(), {
        chunkSize: 2,
        durable: { staService: sta, signingConfig, workerId, leaseSeconds: 5, heartbeatIntervalMs: 20_000 },
        chunkDispatcher: async ({ chunkIndex }) => {
          if (chunkIndex === 1) {
            // Notify parent after chunk 0 checkpoint is persisted and job is RUNNING so parent issues SIGKILL
            process.stdout.write(JSON.stringify({ event: 'READY_FOR_SIGKILL', jobId: claim.jobId, pid: process.pid, leaseToken: claim.leaseToken }) + '\n');
            await new Promise((resolve) => setTimeout(resolve, 60_000));
          }
          return { syncedCount: 2, failedCount: 0 };
        }
      });

      const res = await processor.processClaimedDurableJob(claim);
      process.stdout.write(JSON.stringify({ event: 'COMPLETED', result: res }) + '\n');
    } finally {
      await runtime.close().catch(() => {});
    }
    return;
  }

  if (mode === 'reaper') {
    const runtime = new SyncPricerPgRuntime({
      poolMode: 'transaction',
      retentionWorker: { host, port, database, user: 'syncpricer_retention_worker', password: retPassword, max: 1 }
    });
    const sta = new StaDatabaseService(runtime);
    const reaper = new LeaseReaperService(sta, { reaperId: workerId, batchLimit: 100, pruneAbandonedContexts: false });
    try {
      const res = await reaper.runOnce();
      process.stdout.write(JSON.stringify({ pid: process.pid, reaperId: workerId, reapedLeases: res.reapedLeases }) + '\n');
    } finally {
      await runtime.close();
    }
    return;
  }

  throw new Error(`Unknown ISSUE_L_CHILD_MODE: ${mode}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
