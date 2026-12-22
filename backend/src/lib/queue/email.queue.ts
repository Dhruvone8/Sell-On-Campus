import { Queue } from "bullmq";
import { queueConnection } from "./connection.js";

export const emailQueue = new Queue("email-queue", {
    connection: queueConnection,

    defaultJobOptions: {
        attempts: 4,

        backoff: {
            type: "exponential-jitter",
            delay: 2000,
        },

        removeOnComplete: {
            age: 3600,
            count: 1000,
        },

        removeOnFail: {
            age: 7 * 24 * 3600,
            count: 5000,
        },
    },
});

emailQueue.on("error", (error) => {
    console.error("[EmailQueue] Queue error:", error.message || error);
});