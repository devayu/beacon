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
export function createRedisConnection(
  config: RedisConfig = defaultRedisConnection()
): Redis {
  const client = new Redis(config.url, {
    // Railway private DNS can return only AAAA records. Let Node choose the family.
    family: 0,
    maxRetriesPerRequest: config.maxRetriesPerRequest,
    enableReadyCheck: config.enableReadyCheck,
    lazyConnect: true,
  });

  client.on("connect", () => {
    logger.info("Redis connected successfully");
  });

  client.on("error", (error) => {
    logger.error("Redis connection error:", error);
  });

  client.on("close", () => {
    logger.info("Redis connection closed");
  });

  return client;
}

export function getRedisConnection(
  config: RedisConfig = defaultRedisConnection()
): Redis {
  if (!redisInstance) {
    redisInstance = createRedisConnection(config);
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
  if (!data) return null;
  try {
    return JSON.parse(data) as T;
  } catch {
    return null;
  }
};

export const mgetCache = async <T>(keys: string[]): Promise<(T | null)[]> => {
  if (keys.length === 0) return [];
  const redis = getRedisConnection();
  const values = await redis.mget(...keys);
  return values.map((data) => {
    if (!data) return null;
    try {
      return JSON.parse(data) as T;
    } catch {
      return null;
    }
  });
};

export const delCache = async (key: string): Promise<number> => {
  const redis = getRedisConnection();
  return redis.del(key);
};
export { Redis };
