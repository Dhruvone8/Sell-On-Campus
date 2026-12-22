import pg from "pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../config/env.js";

const { Pool } = pg;

export const pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
    query_timeout: 10_000,
});

pool.on("error", (error) => {
    // Prevent unhandled error crashes on idle client disconnects (common on serverless Postgres)
    console.error("[DatabasePool] Unexpected idle client error:", error.message || error);
});

const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({
    adapter,
});

export async function disconnectDatabase(): Promise<void> {
    await prisma.$disconnect().catch((err) => {
        console.warn("[DatabasePool] Warning disconnecting Prisma:", err);
    });
    await pool.end().catch(() => {
        // pool may already be ended by Prisma adapter dispose
    });
}
