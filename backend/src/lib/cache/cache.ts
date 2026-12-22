import redis, { isRedisReady } from "./redis.js";

export async function getCache<T>(key: string): Promise<T | null> {
    if (!isRedisReady()) {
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
    } catch (error) {
        console.error(`Redis SET failed for key ${key}:`, error);
    }
}

export async function deleteCache(key: string): Promise<void> {
    if (!isRedisReady()) {
        return;
    }

    try {
        await redis.del(key);
    } catch (error) {
        console.error(`Redis DELETE failed for key ${key}:`, error);
    }
}