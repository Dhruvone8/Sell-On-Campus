import type { Request, Response, NextFunction } from "express";

export function requestLogger(req: Request, res: Response, next: NextFunction) {
    const start = process.hrtime.bigint();

    res.on("finish", () => {
        const path = req.originalUrl.split("?")[0] || req.path;

        // Avoid flooding logs with successful liveness probes
        if (path === "/api/health/live" && res.statusCode < 400) {
            return;
        }

        const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
        const level =
            res.statusCode >= 500
                ? "error"
                : res.statusCode >= 400
                ? "warn"
                : "info";

        const entry = {
            level,
            event: "http_request",
            requestId: req.requestId,
            method: req.method,
            path,
            status: res.statusCode,
            durationMs: Math.round(durationMs * 100) / 100,
        };

        if (level === "error") {
            console.error(JSON.stringify(entry));
        } else if (level === "warn") {
            console.warn(JSON.stringify(entry));
        } else {
            console.log(JSON.stringify(entry));
        }
    });

    next();
}
