import { Queue } from 'bullmq';
import IORedis from 'ioredis';

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

export const redisConnection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
});

export const OUTREACH_QUEUE_NAME = 'vexim-outreach-emails';

export interface OutreachJobPayload {
  campaignId: string;
  campaignLeadId: string;
  leadId: string;
  sendingAccountId: string;
  stepOrder: number;
  subjectTemplate: string;
  bodyTemplate: string;
  plainTextOnly: boolean;
}

export const outreachQueue = new Queue<OutreachJobPayload>(OUTREACH_QUEUE_NAME, {
  connection: redisConnection as unknown as import('bullmq').ConnectionOptions,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 60000,
    },
    removeOnComplete: 500,
    removeOnFail: 200,
  },
});

export async function cancelPendingJobsForLead(leadId: string): Promise<number> {
  const delayed = await outreachQueue.getDelayed();
  const waiting = await outreachQueue.getWaiting();
  const allJobs = [...delayed, ...waiting];
  let removed = 0;

  for (const job of allJobs) {
    if (job.data?.leadId === leadId) {
      await job.remove();
      removed++;
    }
  }
  return removed;
}
