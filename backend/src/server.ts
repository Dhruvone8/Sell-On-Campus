import { env } from "./config/env.js";
import http from "http";
import app from "./app.js";
import { initializeWebSocketServer, closeWebSocketServer } from "./websocket/websocket.server.js";
import { connectRedis, closeRedis } from "./lib/cache/redis.js";
import { startEmailOutboxDispatcher, stopEmailOutboxDispatcher } from "./workers/email-outbox.dispatcher.js";
import { startRetentionCleanup, stopRetentionCleanup } from "./workers/retention.cleanup.js";
import { emailQueue } from "./lib/queue/email.queue.js";
import { connectQueueConnection, closeQueueConnections } from "./lib/queue/connection.js";
import { prisma, disconnectDatabase } from "./lib/prisma.js";
import { startEmailWorker, closeEmailWorker } from "./workers/email.worker.js";

const PORT = env.PORT;

async function verifyDatabaseConnection(timeoutMs = 5000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Database ping timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
        timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

try {
  await verifyDatabaseConnection();
  console.log("Connected to PostgreSQL successfully");
} catch (error) {
  console.error("[Server] Fatal: PostgreSQL connectivity check failed during startup:", error);
  await Promise.race([
    Promise.allSettled([
      closeRedis(),
      closeQueueConnections(),
      disconnectDatabase(),
    ]),
    new Promise((resolve) => {
      const t = setTimeout(resolve, 2000);
      t.unref();
    }),
  ]);
  process.exit(1);
}

const server = http.createServer(app);

initializeWebSocketServer(server);

try {
  await connectRedis();
  console.log("Connected to Redis (cache/rate-limit) successfully");
} catch (error) {
  console.warn("⚠️ Redis connection failed. Server will continue with caching and rate limiting degraded:", error);
}

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);

  void connectQueueConnection().catch((error) => {
    console.warn("[Server] Queue Redis initial connect failed (will auto-retry):", error?.message || error);
  });
  void startEmailWorker().catch((error) => {
    console.error("[Server] Failed to start email worker:", error);
  });
  startEmailOutboxDispatcher();
  startRetentionCleanup();
});

let isShuttingDown = false;

async function gracefulShutdown(signal: string) {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(`\n[Server] ${signal} received. Starting graceful shutdown...`);

  // Hard deadline to prevent shutdown from hanging indefinitely
  const shutdownTimeout = setTimeout(() => {
    console.error("[Server] Graceful shutdown deadline exceeded (10s). Forcing process exit.");
    process.exit(1);
  }, 10000);
  shutdownTimeout.unref();

  try {
    // 1. Stop background schedulers from picking up new work
    stopEmailOutboxDispatcher();
    stopRetentionCleanup();

    // 2. Close WebSocket clients gracefully before terminating HTTP server
    await closeWebSocketServer(2000);

    // 3. Stop accepting new HTTP connections and wait for in-flight requests
    await new Promise<void>((resolve) => {
      server.close((error) => {
        if (error) {
          console.error("[Server] HTTP server shutdown error:", error);
        } else {
          console.log("[Server] HTTP server closed.");
        }
        resolve();
      });

      if (typeof server.closeIdleConnections === "function") {
        server.closeIdleConnections();
      }
    });

    // 4. Stop BullMQ worker and wait for active jobs
    await closeEmailWorker();
    console.log("[Server] Email worker closed.");

    // 5. Close BullMQ queue
    await emailQueue.close().catch((err) => console.warn("[Server] Warning closing email queue:", err));
    console.log("[Server] Email queue closed.");

    // 6. Close cache Redis and BullMQ Redis connections (with safety timeout)
    await closeRedis();
    console.log("[Server] Cache Redis connection closed.");

    await closeQueueConnections();
    console.log("[Server] BullMQ Redis connections closed.");

    // 7. Disconnect Prisma and pg Pool
    await disconnectDatabase();
    console.log("[Server] Prisma and DB pool disconnected.");

    clearTimeout(shutdownTimeout);
    console.log("[Server] Graceful shutdown complete.");
    process.exit(0);
  } catch (error) {
    console.error("[Server] Error during shutdown:", error);
    process.exit(1);
  }
}

process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => void gracefulShutdown("SIGINT"));