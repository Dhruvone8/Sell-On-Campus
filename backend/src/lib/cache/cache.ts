import { randomUUID } from "node:crypto";
import redis, { isRedisReady } from "./redis.js";

const MAX_PENDING_INVALIDATIONS = 5_000;
const OVERFLOW_SCAN_PATTERNS = ["listings:*", "stats:*"];

const listingFeedKeys = new Map([8, 10, 12].map(limit => [limit, `listings:feed:p1:l${limit}:newest`]));

const feedVersionKey = "listings:feed:version";

export function invalidateListingFeeds() {
    return deleteCache(feedVersionKey, ...listingFeedKeys.values());
}

// A miss gets a shared version before the database read. Deleting that version
// invalidates every outstanding fill, even if another API process started it.
export async function readListingFeed<T>(limit: number) {
    const key = listingFeedKeys.get(limit);
    if (!key || !isRedisReady() || needsPrefixFlushOnReconnect ||
        pendingInvalidations.has(key) || pendingInvalidations.has(feedVersionKey)) return;

    try {
        const [value, version] = await redis.eval(`
            local value = redis.call('GET', KEYS[1])
            if value then return {value} end
            redis.call('SET', KEYS[2], ARGV[1], 'NX', 'EX', 120)
            return {false, redis.call('GET', KEYS[2])}
        `, 2, key, feedVersionKey, randomUUID()) as [string] | [null, string];

        if (value !== null) return { value: JSON.parse(value) as T };
        return { fill: { key, version } };
    } catch (error) {
        console.error("Redis listing feed lookup failed:", error);
    }
}

export async function fillListingFeed<T>(fill: { key: string; version: string }, data: T) {
    if (!isRedisReady() || needsPrefixFlushOnReconnect || pendingInvalidations.has(feedVersionKey)) return;
    try {
        await redis.eval(`
            if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
            return redis.call('SET', KEYS[2], ARGV[2], 'EX', 60)
        `, 2, feedVersionKey, fill.key, fill.version, JSON.stringify(data));
    } catch (error) {
        console.error("Redis listing feed write failed:", error);
    }
}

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

export async function deleteCache(...keys: string[]): Promise<void> {
    if (!isRedisReady()) {
        keys.forEach(recordPendingInvalidation);
        return;
    }

    try {
        await redis.del(...keys);
        for (const key of keys) pendingInvalidations.delete(key);
    } catch (error) {
        keys.forEach(recordPendingInvalidation);
        console.error("Redis DELETE failed for keys:", keys, error);
    }
}
