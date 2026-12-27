import { Worker } from "bullmq";
import { Redis } from "ioredis";
import axios from "axios";

const connection = new Redis(process.env.QUEUE_REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null });
const aiUrl = process.env.AI_SERVICE_URL ?? "http://localhost:8001";
const secret = process.env.INTERNAL_SERVICE_SECRET ?? "development-internal-service-secret";

async function runJob(queueName: string, job: { id?: string; data: Record<string, unknown> }) {
  if (queueName === "ticket-classification") {
    await axios.post(`${aiUrl}/v1/classify`, {
      text: String(job.data.text ?? ""),
      organization_id: String(job.data.organizationId ?? "")
    }, { timeout: 10000, headers: { "x-internal-secret": secret } });
  }
  console.log(JSON.stringify({ event: "job_completed", queue: queueName, jobId: job.id, timestamp: new Date().toISOString() }));
}

for (const queueName of ["ticket-classification", "ai-response", "document-processing", "email-notifications", "ticket-escalation", "sla-monitoring", "analytics", "duplicate-detection"]) {
  new Worker(queueName, job => runJob(queueName, job), {
    connection,
    concurrency: Number(process.env.WORKER_CONCURRENCY ?? 5),
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 5000 }
  }).on("failed", (job, error) => console.error(JSON.stringify({ event: "job_failed", queue: queueName, jobId: job?.id, error: error.message })));
}

async function shutdown() {
  await connection.quit();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
