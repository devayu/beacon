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

export const config: Config = {
  redis: {
    url: validateEnvVar("UPSTASH_REDIS_URL"),
    queueId: validateEnvVar("REDIS_AI_QUEUE_ID"),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  },
  model: {
    openai: process.env.OPENAI_API_KEY,
    gemini: process.env.GEMINI_API_KEY,
  },
  worker: {
    concurrency: 1,
    removeOnComplete: 10,
    removeOnFail: 50,
  },
};
