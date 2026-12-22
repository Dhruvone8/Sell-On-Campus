import { Redis } from "ioredis";
import { env } from "../../config/env.js";

/**
 * Capped exponential backoff with jitter. Never returns null so Redis clients
 * always recover automatically after transient outages.
 */
export function redisRetryStrategy(times: number): number {
    const baseDelay = Math.min(500 * 2 ** Math.min(times - 1, 6), 30_000);
    const jitter = Math.floor(Math.random() * 500);
    return baseDelay + jitter;
}

// Producer connection (Queue / dispatcher): fail fast when Redis is unavailable
// so emailQueue.add() never hangs indefinitely.
export const queueConnection = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    retryStrategy: redisRetryStrategy,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 5_000,
    commandTimeout: 5_000,
});

// Consumer connection (Worker): BullMQ requires maxRetriesPerRequest: null
// for blocking commands waiting on new jobs.
export const workerConnection = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    retryStrategy: redisRetryStrategy,
    maxRetriesPerRequest: null,
    connectTimeout: 10_000,
});

queueConnection.on("error", (error) => {
    console.error("[Redis:Queue] Connection error:", error.message || error);
});

workerConnection.on("error", (error) => {
    console.error("[Redis:Worker] Connection error:", error.message || error);
});

export async function connectQueueConnection(): Promise<void> {
    if (queueConnection.status === "wait" || queueConnection.status === "end") {
        await queueConnection.connect();
    }
}

export async function connectWorkerConnection(): Promise<void> {
    if (workerConnection.status === "wait" || workerConnection.status === "end") {
        await workerConnection.connect();
    }
}

async function closeClient(client: Redis): Promise<void> {
    if (client.status === "wait" || client.status === "end") {
        return;
    }

    let timer: NodeJS.Timeout | undefined;
    try {
        await Promise.race([
            client.quit(),
            new Promise<void>((resolve) => {
                timer = setTimeout(() => {
                    client.disconnect();
                    resolve();
                }, 2_000);
                timer.unref();
            }),
        ]);
    } catch {
        client.disconnect();
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export async function closeQueueConnections(): Promise<void> {
    await Promise.allSettled([
        closeClient(queueConnection),
        closeClient(workerConnection),
    ]);
}
