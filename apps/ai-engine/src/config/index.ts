export interface Config {
  redis: {
    url: string;
    queueId: string;
    maxRetriesPerRequest: number | null;
    enableReadyCheck: boolean;
  };
  model: {
    openai?: string;
    gemini?: string;
    timeoutMs: number;
    batchSize: number;
    batchConcurrency: number;
    geminiThinkingBudget: number;
  };
  worker: {
    concurrency: number;
    removeOnComplete: number;
    removeOnFail: number;
  };
}

function validateEnvVar(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parseIntEnv(
  value: string | undefined,
  fallback: number,
  min = 0
): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

export const config: Config = {
  redis: {
    url: validateEnvVar("UPSTASH_REDIS_URL"),
    queueId: validateEnvVar("REDIS_AI_QUEUE_ID"),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  },
  model: {
    openai: process.env.OPENAI_API_KEY,
    gemini: process.env.AI_PROVIDER === "openai" ? undefined : process.env.GEMINI_API_KEY,
    timeoutMs: parseIntEnv(process.env.AI_TIMEOUT_MS, 25000, 1000),
    batchSize: parseIntEnv(process.env.AI_BATCH_SIZE, 15, 1),
    batchConcurrency: parseIntEnv(process.env.AI_BATCH_CONCURRENCY, 3, 1),
    geminiThinkingBudget: parseIntEnv(process.env.GEMINI_THINKING_BUDGET, 0, 0),
  },
  worker: {
    concurrency: parseIntEnv(process.env.AI_CONCURRENCY, 6, 1),
    removeOnComplete: 10,
    removeOnFail: 50,
  },
};
