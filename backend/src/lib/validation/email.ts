import { env, isProduction } from "../../config/env.js";

export function normalizeEmail(email: unknown): string | null {
    if (typeof email !== "string" || !email.trim()) {
        return null;
    }

    return email.trim().toLowerCase();
}

export function isCollegeEmail(email: string): boolean {
    const isCollegeEmail = email.endsWith("@vit.edu.in");

    const isDevTestEmail =
        !isProduction &&
        Boolean(env.DEV_TEST_EMAIL) &&
        email === env.DEV_TEST_EMAIL;

    return isCollegeEmail || isDevTestEmail;
}