import { and, asc, eq, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { jobs, type JobRow } from '../db/schema.js';

export interface EnqueueJobInput {
  type: string;
  payload: Record<string, unknown>;
  runAt?: Date;
  maxAttempts?: number;
}

export async function enqueueJob(input: EnqueueJobInput): Promise<JobRow> {
  const [row] = await db
    .insert(jobs)
    .values({
      type: input.type,
      payload: input.payload,
      runAt: input.runAt ?? new Date(),
      maxAttempts: input.maxAttempts ?? 3,
    })
    .returning();
  return row;
}

export async function claimNextJob(workerId: string): Promise<JobRow | null> {
  const now = new Date();
  const claimed = await db.transaction(async (tx) => {
    const [candidate] = await tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.status, 'queued'), lte(jobs.runAt, now)))
      .orderBy(asc(jobs.runAt), asc(jobs.createdAt))
      .limit(1)
      .for('update', { skipLocked: true });
    if (!candidate) return null;
    const [updated] = await tx
      .update(jobs)
      .set({
        status: 'running',
        attempts: candidate.attempts + 1,
        lockedAt: now,
        lockedBy: workerId,
        updatedAt: now,
      })
      .where(eq(jobs.id, candidate.id))
      .returning();
    return updated;
  });
  return claimed;
}

export async function completeJob(id: string): Promise<void> {
  const now = new Date();
  await db
    .update(jobs)
    .set({
      status: 'succeeded',
      finishedAt: now,
      lockedAt: null,
      lockedBy: null,
      lastError: null,
      updatedAt: now,
    })
    .where(eq(jobs.id, id));
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : 'Unknown job error';
}

export function retryDelayMs(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);
  return Math.min(5 * 60_000, 2000 * 2 ** exponent);
}

export async function failJob(job: JobRow, error: unknown): Promise<void> {
  const now = new Date();
  const message = errorMessage(error).slice(0, 1000);
  if (job.attempts >= job.maxAttempts) {
    await db
      .update(jobs)
      .set({
        status: 'failed',
        finishedAt: now,
        lockedAt: null,
        lockedBy: null,
        lastError: message,
        updatedAt: now,
      })
      .where(eq(jobs.id, job.id));
    return;
  }
  await db
    .update(jobs)
    .set({
      status: 'queued',
      runAt: new Date(Date.now() + retryDelayMs(job.attempts)),
      lockedAt: null,
      lockedBy: null,
      lastError: message,
      updatedAt: now,
    })
    .where(eq(jobs.id, job.id));
}

export async function recoverOrphanedJobs(): Promise<number> {
  const now = new Date();
  await db
    .update(jobs)
    .set({
      status: 'failed',
      finishedAt: now,
      lockedAt: null,
      lockedBy: null,
      lastError: sql`coalesce(${jobs.lastError}, 'Worker stopped before the job finished.')`,
      updatedAt: now,
    })
    .where(and(eq(jobs.status, 'running'), sql`${jobs.attempts} >= ${jobs.maxAttempts}`));

  const recovered = await db
    .update(jobs)
    .set({
      status: 'queued',
      runAt: now,
      lockedAt: null,
      lockedBy: null,
      updatedAt: now,
    })
    .where(eq(jobs.status, 'running'))
    .returning({ id: jobs.id });
  return recovered.length;
}
