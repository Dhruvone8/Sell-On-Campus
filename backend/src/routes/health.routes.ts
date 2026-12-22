import { Router, type Request, type Response } from "express";
import { prisma } from "../lib/prisma.js";
import redis, { isRedisReady } from "../lib/cache/redis.js";

const router = Router();

const CHECK_TIMEOUT_MS = 2000;

interface DependencyCheck {
    status: "ok" | "down";
    latencyMs: number;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    // Prevent unhandled rejection if timeout wins the race and the underlying call rejects later
    promise.catch(() => {});
    try {
        return await Promise.race([
            promise,
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error("Check timed out")), timeoutMs);
                timer.unref();
            }),
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

async function checkDatabase(): Promise<DependencyCheck> {
    const start = Date.now();
    try {
        await withTimeout(prisma.$queryRaw`SELECT 1`, CHECK_TIMEOUT_MS);
        return { status: "ok", latencyMs: Date.now() - start };
    } catch {
        return { status: "down", latencyMs: Date.now() - start };
    }
}

async function checkRedis(): Promise<DependencyCheck> {
    const start = Date.now();
    try {
        if (!isRedisReady()) {
            return { status: "down", latencyMs: Date.now() - start };
        }
        await withTimeout(redis.ping(), CHECK_TIMEOUT_MS);
        return { status: "ok", latencyMs: Date.now() - start };
    } catch {
        return { status: "down", latencyMs: Date.now() - start };
    }
}

function livenessHandler(_req: Request, res: Response) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
        status: "ok",
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
    });
}

async function readinessHandler(_req: Request, res: Response) {
    res.setHeader("Cache-Control", "no-store");

    const [database, redisCheck] = await Promise.all([
        checkDatabase(),
        checkRedis(),
    ]);

    const isReady = database.status === "ok";
    const status = !isReady
        ? "error"
        : redisCheck.status === "ok"
        ? "ok"
        : "degraded";

    return res.status(isReady ? 200 : 503).json({
        status,
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        checks: {
            database,
            redis: redisCheck,
        },
    });
}

router.get("/live", livenessHandler);
router.get("/ready", readinessHandler);
router.get("/", readinessHandler);

export default router;
