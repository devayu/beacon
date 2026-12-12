export interface Config {
  redis: {
    url: string;
    queueId: string;
    aiQueueId: string;
    maxRetriesPerRequest: number | null;
    enableReadyCheck: boolean;
  };
  storage: {
    uploadthingSecret?: string;
  };
  scanner: {
    defaultTimeout: number;
    defaultOutputDir: string;
    defaultViewport: {
      width: number;
      height: number;
    };
    defaultTags: string[];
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

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config: Config = {
  redis: {
    url: validateEnvVar("UPSTASH_REDIS_URL"),
    queueId: validateEnvVar("REDIS_SCAN_QUEUE_ID"),
    aiQueueId: validateEnvVar("REDIS_AI_QUEUE_ID"),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  },
  storage: {
    uploadthingSecret: process.env.UPLOADTHING_TOKEN,
  },
  scanner: {
    defaultTimeout: parsePositiveInt(process.env.SCANNER_TIMEOUT_MS, 60000),
    defaultOutputDir: "./accessibility-reports",
    defaultViewport: {
      width: 1920,
      height: 1080,
    },
    defaultTags: [
      "wcag2a",
      "wcag2aa",
      "wcag21a",
      "wcag21aa",
      "wcag22aa",
      "best-practice",
    ],
  },
  worker: {
    concurrency: parsePositiveInt(process.env.SCANNER_CONCURRENCY, 3),
    removeOnComplete: 10,
    removeOnFail: 50,
  },
};
