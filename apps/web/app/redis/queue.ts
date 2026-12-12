import { getRedisConnection } from "@beacon/redis";
import { Queue } from "bullmq";

let scanQueue: Queue | undefined;

export function getScanQueue() {
  const name = process.env.REDIS_SCAN_QUEUE_ID;
  if (!name) throw new Error("Missing REDIS_SCAN_QUEUE_ID");
  return (scanQueue ??= new Queue(name, {
    connection: getRedisConnection(),
    defaultJobOptions: { removeOnComplete: 10, removeOnFail: 50 },
  }));
}
