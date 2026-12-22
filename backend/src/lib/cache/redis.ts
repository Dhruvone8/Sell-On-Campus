import { Redis } from "ioredis";
import { env } from "../../config/env.js";
import { redisRetryStrategy } from "../queue/connection.js";

const redis = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 5_000,
    commandTimeout: 3_000,
    retryStrategy: redisRetryStrategy,
});

redis.on("error", (error) => {
    // Prevent unhandled error crashes
    console.warn("[Redis:Cache] Connection warning:", error.message || error);
});

export function isRedisReady(): boolean {
    return redis.status === "ready";
}

export async function connectRedis(): Promise<void> {
    if (redis.status === "wait" || redis.status === "end") {
        await redis.connect();
    }
}

export async function closeRedis(): Promise<void> {
    if (redis.status === "wait" || redis.status === "end") {
        return;
    }

    let timer: NodeJS.Timeout | undefined;
    try {
        await Promise.race([
            redis.quit(),
            new Promise<void>((resolve) => {
                timer = setTimeout(() => {
                    redis.disconnect();
                    resolve();
                }, 2_000);
                timer.unref();
            }),
        ]);
    } catch {
        redis.disconnect();
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export default redis;
