import { Redis } from "ioredis";
import { env } from "../../config/env.js";

const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

connection.on("error", (error) => {
    console.error("BullMQ Redis Connection Error: ", error);
});

export default connection;