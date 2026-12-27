import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import type { JobRow } from '../db/schema.js';
import { processAssetJob } from '../services/asset-processor.js';
import { claimNextJob, completeJob, failJob, recoverOrphanedJobs } from './queue.js';

export interface WorkerLogger {
  info: (details: Record<string, unknown>, message?: string) => void;
  error: (details: Record<string, unknown>, message?: string) => void;
}

const DEFAULT_POLL_INTERVAL_MS = 1000;
const workerId = `worker-${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;

let workerRunning = false;
let stopRequested = false;
let loopPromise: Promise<void> | null = null;
let wakeTimer: NodeJS.Timeout | null = null;
let wakeResolve: (() => void) | null = null;
let logger: WorkerLogger | null = null;
let pollIntervalMs = DEFAULT_POLL_INTERVAL_MS;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function waitForWork(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    wakeResolve = resolve;
    wakeTimer = setTimeout(() => {
      wakeTimer = null;
      wakeResolve = null;
      resolve();
    }, ms);
    wakeTimer.unref?.();
  });
}

export function wakeWorker(): void {
  if (wakeTimer) {
    clearTimeout(wakeTimer);
    wakeTimer = null;
  }
  const resolve = wakeResolve;
  wakeResolve = null;
  resolve?.();
}

function assetIdFromPayload(payload: Record<string, unknown>): string {
  const assetId = payload.assetId;
  if (typeof assetId !== 'string' || assetId.length === 0) {
    throw new Error('process_asset job is missing an assetId');
  }
  return assetId;
}

async function executeJob(job: JobRow): Promise<void> {
  try {
    switch (job.type) {
      case 'process_asset': {
        await processAssetJob(assetIdFromPayload(job.payload));
        break;
      }
      default:
        throw new Error(`Unknown job type: ${job.type}`);
    }
    await completeJob(job.id);
    logger?.info({ jobId: job.id, type: job.type, attempts: job.attempts }, 'Job completed');
  } catch (error) {
    try {
      await failJob(job, error);
    } catch (failError) {
      logger?.error({ jobId: job.id, error: errorText(failError) }, 'Could not record job failure');
    }
    logger?.error(
      {
        jobId: job.id,
        type: job.type,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        error: errorText(error),
      },
      'Job failed',
    );
  }
}

async function loop(): Promise<void> {
  while (!stopRequested) {
    let job: JobRow | null = null;
    try {
      job = await claimNextJob(workerId);
    } catch (error) {
      logger?.error({ error: errorText(error) }, 'Could not claim a job');
      await waitForWork(Math.max(pollIntervalMs, 2000));
      continue;
    }
    if (!job) {
      await waitForWork(pollIntervalMs);
      continue;
    }
    await executeJob(job);
  }
}

export function startWorker(options: { logger?: WorkerLogger; pollIntervalMs?: number } = {}): void {
  if (workerRunning) return;
  workerRunning = true;
  stopRequested = false;
  logger = options.logger ?? null;
  pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  loopPromise = (async () => {
    try {
      const recovered = await recoverOrphanedJobs();
      if (recovered > 0) logger?.info({ recovered }, 'Recovered orphaned jobs');
    } catch (error) {
      logger?.error({ error: errorText(error) }, 'Could not recover orphaned jobs');
    }
    await loop();
  })();
}

export async function stopWorker(): Promise<void> {
  if (!workerRunning) return;
  stopRequested = true;
  wakeWorker();
  if (loopPromise) await loopPromise;
  loopPromise = null;
  workerRunning = false;
}
