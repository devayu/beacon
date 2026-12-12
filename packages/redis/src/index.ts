import { Redis } from "ioredis";
import { logger } from "@beacon/logger";

export interface RedisConfig {
  url: string;
  maxRetriesPerRequest: number | null;
  enableReadyCheck: boolean;
}

let redisInstance: Redis | null = null;

function validateEnvVar(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}
function defaultRedisConnection(): RedisConfig {
  return {
    url: validateEnvVar("UPSTASH_REDIS_URL"),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}
export function getRedisConnection(
  config: RedisConfig = defaultRedisConnection()
): Redis {
  if (!redisInstance) {
    redisInstance = new Redis(config.url, {
      maxRetriesPerRequest: config.maxRetriesPerRequest,
      enableReadyCheck: config.enableReadyCheck,
      lazyConnect: true,
    });

    redisInstance.on("connect", () => {
      logger.info("Redis connected successfully");
    });

    redisInstance.on("error", (error) => {
      logger.error("Redis connection error:", error);
    });

    redisInstance.on("close", () => {
      logger.info("Redis connection closed");
    });
  }

  return redisInstance;
}

export function closeRedisConnection(): void {
  if (redisInstance) {
    redisInstance.disconnect();
    redisInstance = null;
  }
}
export const setCache = async (key: string, value: unknown, ttl?: number) => {
  const redis = getRedisConnection();
  return ttl
    ? redis.set(key, JSON.stringify(value), "EX", ttl)
    : redis.set(key, JSON.stringify(value));
};

export const getCache = async <T>(key: string): Promise<T | null> => {
  const redis = getRedisConnection();
  const data = await redis.get(key);
  return data ? JSON.parse(data) : null;
};

export const delCache = async (key: string): Promise<number> => {
  const redis = getRedisConnection();
  return redis.del(key);
};
export { Redis };
