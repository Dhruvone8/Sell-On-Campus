import redis, { isRedisReady } from "./redis.js";

const MAX_PENDING_INVALIDATIONS = 5_000;
const OVERFLOW_SCAN_PATTERNS = ["listing:*", "listings:*", "stats:*"];

const pendingInvalidations = new Set<string>();
let needsPrefixFlushOnReconnect = false;
let isFlushingInvalidations = false;

function recordPendingInvalidation(key: string): void {
    if (pendingInvalidations.has(key)) return;
    if (pendingInvalidations.size >= MAX_PENDING_INVALIDATIONS) {
        needsPrefixFlushOnReconnect = true;
        pendingInvalidations.clear();
        return;
    }
    pendingInvalidations.add(key);
}

async function deleteByPattern(pattern: string): Promise<void> {
    let cursor = "0";
    do {
        const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
        cursor = nextCursor;
        if (keys.length > 0) {
            await redis.del(...keys);
        }
    } while (cursor !== "0");
}

export async function flushPendingInvalidations(): Promise<void> {
    if (isFlushingInvalidations || !isRedisReady()) return;
    if (!needsPrefixFlushOnReconnect && pendingInvalidations.size === 0) return;

    isFlushingInvalidations = true;
    try {
        if (needsPrefixFlushOnReconnect) {
            for (const pattern of OVERFLOW_SCAN_PATTERNS) {
                await deleteByPattern(pattern);
            }
            needsPrefixFlushOnReconnect = false;
        }

        const keys = Array.from(pendingInvalidations);
        for (let i = 0; i < keys.length; i += 100) {
            const batch = keys.slice(i, i + 100);
            await redis.del(...batch);
            for (const key of batch) {
                pendingInvalidations.delete(key);
            }
        }
    } catch (error) {
        console.error("Redis pending invalidation flush failed:", error);
    } finally {
        isFlushingInvalidations = false;
    }
}

redis.on("ready", () => {
    void flushPendingInvalidations();
});

export async function getCache<T>(key: string): Promise<T | null> {
    if (!isRedisReady() || needsPrefixFlushOnReconnect || pendingInvalidations.has(key)) {
        return null;
    }

    try {
        const value = await redis.get(key);

        if (!value) {
            return null;
        }

        return JSON.parse(value) as T;
    } catch (error) {
        console.error(`Redis GET failed for key ${key}:`, error);
        return null;
    }
}

export async function setCache<T>(key: string, value: T, ttl: number): Promise<void> {
    if (!isRedisReady()) {
        return;
    }

    try {
        await redis.set(key, JSON.stringify(value), "EX", ttl);
        pendingInvalidations.delete(key);
    } catch (error) {
        console.error(`Redis SET failed for key ${key}:`, error);
    }
}

export async function deleteCache(key: string): Promise<void> {
    if (!isRedisReady()) {
        recordPendingInvalidation(key);
        return;
    }

    try {
        await redis.del(key);
        pendingInvalidations.delete(key);
    } catch (error) {
        recordPendingInvalidation(key);
        console.error(`Redis DELETE failed for key ${key}:`, error);
    }
}