import express, { type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/auth.routes.js";
import listingRoutes from "./routes/listing.routes.js";
import conversationRoutes from "./routes/conversation.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import userRoutes from "./routes/user.routes.js";
import reportRoutes from "./routes/report.routes.js";
import statsRoutes from "./routes/stats.routes.js";
import healthRoutes from "./routes/health.routes.js";
import { isAllowedOrigin } from "./utils/origin.util.js";
import { verifyMutationOrigin } from "./middleware/csrf.middleware.js";
import { attachRequestId, notFoundHandler, globalErrorHandler } from "./middleware/error.middleware.js";
import { requestLogger } from "./middleware/request-logger.middleware.js";

const app = express();

// Trust reverse proxy (Render, Vercel, Cloudflare, etc.) for accurate client IP resolution
app.set("trust proxy", 1);

// Attach correlation/request ID before parsing so every response (incl. 400/413/404) carries one
app.use(attachRequestId);
app.use(requestLogger);

app.use(
    cors({
        origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
            if (!origin) return callback(null, true);

            if (isAllowedOrigin(origin)) {
                return callback(null, true);
            }

            return callback(null, false);
        },
        credentials: true,
        exposedHeaders: ["Retry-After"],
    })
);

app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// Enforce Origin/Referer check on state-changing requests to mitigate CSRF with cross-site cookies
app.use("/api", verifyMutationOrigin);

// Routes
app.get("/api", (_req: Request, res: Response) => {
    res.send("SellOnCampus API is running!");
});

app.use("/api/health", healthRoutes);

app.use("/api/auth", authRoutes);
app.use("/api/listings", listingRoutes);
app.use("/api/conversations", conversationRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/users", userRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/stats", statsRoutes);

// Catch-all JSON 404 handler for unknown routes
app.use(notFoundHandler);

// Centralized JSON error handler (prevents stack trace / DB / HTML leakage)
app.use(globalErrorHandler);

export default app;