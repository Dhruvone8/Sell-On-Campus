import "dotenv/config";
import { z } from "zod";

const emptyToUndefined = (val: unknown) =>
    typeof val === "string" && val.trim() === "" ? undefined : val;

const optionalString = (schema: z.ZodType<string>) =>
    z.preprocess(emptyToUndefined, schema.optional());

const isValidHttpUrl = (val: string) => {
    try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
};

const isValidPostgresUrl = (val: string) => {
    try {
        const parsed = new URL(val);
        return parsed.protocol === "postgres:" || parsed.protocol === "postgresql:";
    } catch {
        return false;
    }
};

const isValidRedisUrl = (val: string) => {
    try {
        const parsed = new URL(val);
        return parsed.protocol === "redis:" || parsed.protocol === "rediss:";
    } catch {
        return false;
    }
};

const isValidVapidSubject = (val: string) =>
    val.startsWith("mailto:") || isValidHttpUrl(val);

const envSchema = z
    .object({
        NODE_ENV: z
            .preprocess(emptyToUndefined, z.enum(["development", "production", "test"]))
            .default("development"),
        PORT: z
            .preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535))
            .default(5000),

        DATABASE_URL: z
            .string()
            .min(1, "DATABASE_URL is required")
            .refine(isValidPostgresUrl, "Must be a valid postgres:// or postgresql:// URL"),

        REDIS_URL: optionalString(
            z.string().refine(isValidRedisUrl, "Must be a valid redis:// or rediss:// URL")
        ),

        JWT_ACCESS_SECRET: z
            .string()
            .min(32, "Must be at least 32 characters long"),
        JWT_REFRESH_SECRET: z
            .string()
            .min(32, "Must be at least 32 characters long"),
        JWT_RESET_SECRET: z
            .string()
            .min(32, "Must be at least 32 characters long"),

        RESEND_API_KEY: z.string().min(1, "RESEND_API_KEY is required"),
        SMTP_FROM: z
            .preprocess(emptyToUndefined, z.string().min(1))
            .default("SellOnCampus <noreply@selloncampus.site>"),

        CLOUDINARY_CLOUD_NAME: z.string().min(1, "CLOUDINARY_CLOUD_NAME is required"),
        CLOUDINARY_API_KEY: z.string().min(1, "CLOUDINARY_API_KEY is required"),
        CLOUDINARY_API_SECRET: z.string().min(1, "CLOUDINARY_API_SECRET is required"),

        FRONTEND_URL: optionalString(
            z.string().refine(isValidHttpUrl, "Must be a valid http:// or https:// URL")
        ),
        ALLOWED_ORIGINS: optionalString(
            z.string().refine(
                (val) =>
                    val
                        .split(",")
                        .map((o) => o.trim())
                        .filter(Boolean)
                        .every(isValidHttpUrl),
                "Each comma-separated entry must be a valid http:// or https:// URL"
            )
        ),
        ALLOW_VERCEL_PREVIEWS: z
            .preprocess(emptyToUndefined, z.enum(["true", "false"]).optional())
            .transform((val) => val === "true"),
        VERCEL_PROJECT_PREFIX: optionalString(
            z
                .string()
                .trim()
                .toLowerCase()
                .regex(/^[a-z0-9][a-z0-9-]*$/, "Must contain only lowercase letters, numbers, and hyphens")
        ),

        ADMIN_EMAIL: optionalString(z.string().email("Must be a valid email address")),
        DEV_TEST_EMAIL: optionalString(z.string().email("Must be a valid email address")),

        VAPID_PUBLIC_KEY: optionalString(z.string().min(1)),
        VAPID_PRIVATE_KEY: optionalString(z.string().min(1)),
        VAPID_SUBJECT: z
            .preprocess(
                emptyToUndefined,
                z.string().refine(isValidVapidSubject, "Must be a mailto: or http(s):// URI")
            )
            .default("https://selloncampus.site"),
    })
    .superRefine((data, ctx) => {
        if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
            ctx.addIssue({
                code: "custom",
                path: ["JWT_REFRESH_SECRET"],
                message: "Must be distinct from JWT_ACCESS_SECRET",
            });
        }
        if (data.JWT_ACCESS_SECRET === data.JWT_RESET_SECRET) {
            ctx.addIssue({
                code: "custom",
                path: ["JWT_RESET_SECRET"],
                message: "Must be distinct from JWT_ACCESS_SECRET",
            });
        }
        if (data.JWT_REFRESH_SECRET === data.JWT_RESET_SECRET) {
            ctx.addIssue({
                code: "custom",
                path: ["JWT_RESET_SECRET"],
                message: "Must be distinct from JWT_REFRESH_SECRET",
            });
        }

        const hasPublic = Boolean(data.VAPID_PUBLIC_KEY);
        const hasPrivate = Boolean(data.VAPID_PRIVATE_KEY);
        if (hasPublic !== hasPrivate) {
            ctx.addIssue({
                code: "custom",
                path: [hasPublic ? "VAPID_PRIVATE_KEY" : "VAPID_PUBLIC_KEY"],
                message: "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must both be set or both be omitted",
            });
        }

        if (data.ALLOW_VERCEL_PREVIEWS && !data.VERCEL_PROJECT_PREFIX) {
            ctx.addIssue({
                code: "custom",
                path: ["VERCEL_PROJECT_PREFIX"],
                message: "Required when ALLOW_VERCEL_PREVIEWS=true to avoid allowing arbitrary *.vercel.app origins",
            });
        }

        if (data.NODE_ENV === "production") {
            if (!data.FRONTEND_URL) {
                ctx.addIssue({
                    code: "custom",
                    path: ["FRONTEND_URL"],
                    message: "Required in production",
                });
            }
            if (!data.REDIS_URL) {
                ctx.addIssue({
                    code: "custom",
                    path: ["REDIS_URL"],
                    message: "Required in production",
                });
            }
        }
    });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
    console.error("[Config] Invalid environment configuration:");
    for (const issue of parsed.error.issues) {
        const key = issue.path.join(".") || "ENV";
        console.error(`  - ${key}: ${issue.message}`);
    }
    process.exit(1);
}

const data = parsed.data;

export const env = Object.freeze({
    ...data,
    REDIS_URL: data.REDIS_URL ?? "redis://localhost:6379",
    FRONTEND_URL: (data.FRONTEND_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
});

export const isProduction = env.NODE_ENV === "production";
