import { env, isProduction } from "../config/env.js";

function normalizeOrigin(raw: string): string {
    const trimmed = raw.trim().replace(/\/+$/, "");
    try {
        return new URL(trimmed).origin;
    } catch {
        return trimmed;
    }
}

export function getAllowedOrigins(): string[] {
    const configuredOrigins: string[] = [];

    if (env.FRONTEND_URL) {
        configuredOrigins.push(normalizeOrigin(env.FRONTEND_URL));
    }

    if (env.ALLOWED_ORIGINS) {
        const parts = env.ALLOWED_ORIGINS.split(",")
            .map((o) => o.trim())
            .filter(Boolean)
            .map(normalizeOrigin);
        configuredOrigins.push(...parts);
    }

    return Array.from(new Set(configuredOrigins));
}

export function isAllowedOrigin(origin?: string): boolean {
    if (!origin) return false;

    const normalized = origin.trim().replace(/\/$/, "");
    const allowed = getAllowedOrigins();

    if (allowed.includes(normalized)) {
        return true;
    }

    // Optional: Allow Vercel preview deployments scoped strictly to this project's prefix
    if (env.ALLOW_VERCEL_PREVIEWS && env.VERCEL_PROJECT_PREFIX) {
        const previewPattern = new RegExp(
            `^https://${env.VERCEL_PROJECT_PREFIX}(?:-[a-z0-9-]+)?\\.vercel\\.app$`,
            "i"
        );
        if (previewPattern.test(normalized)) {
            return true;
        }
    }

    // Allow local development origins in non-production
    if (!isProduction) {
        if (
            normalized === "http://localhost:3000" ||
            normalized === "http://127.0.0.1:3000" ||
            /^http:\/\/localhost:\d+$/.test(normalized) ||
            /^http:\/\/127\.0\.0\.1:\d+$/.test(normalized) ||
            /^http:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(normalized) ||
            /^http:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(normalized) ||
            /^http:\/\/172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(normalized)
        ) {
            return true;
        }
    }

    return false;
}
