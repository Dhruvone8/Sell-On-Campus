import { createHash } from "node:crypto";
import type { Request } from "express";
import { rateLimit } from "../middleware/rate-limit.middleware.js";

const emailKey = (req: Request) => {
    const raw = typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";
    if (!raw) {
        return `ip:${req.ip || "unknown"}`;
    }
    return createHash("sha256").update(raw.slice(0, 320)).digest("hex").slice(0, 32);
};

export const authRateLimiters = {
    otpRequest: [
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 5, keyPrefix: "otp-request-ip", failClosed: true }),
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 3, keyPrefix: "otp-request-email", keyGenerator: emailKey, failClosed: true }),
    ],
    otpVerify: [
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 10, keyPrefix: "otp-verify-ip", failClosed: true }),
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 5, keyPrefix: "otp-verify-email", keyGenerator: emailKey, failClosed: true }),
    ],
    register: [
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 5, keyPrefix: "register-ip", failClosed: true }),
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 3, keyPrefix: "register-email", keyGenerator: emailKey, failClosed: true }),
    ],
    login: [
        rateLimit({ windowSeconds: 60, maxRequests: 5, keyPrefix: "login", failClosed: true }),
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 10, keyPrefix: "login-email", keyGenerator: emailKey, failClosed: true }),
    ],
    refresh: rateLimit({ windowSeconds: 60, maxRequests: 60, keyPrefix: "refresh-ip", failClosed: false }),
    forgotPassword: [
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 5, keyPrefix: "forgot-password-ip", failClosed: true }),
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 3, keyPrefix: "forgot-password-email", keyGenerator: emailKey, failClosed: true }),
    ],
    forgotPasswordVerify: [
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 10, keyPrefix: "forgot-password-verify-ip", failClosed: true }),
        rateLimit({ windowSeconds: 15 * 60, maxRequests: 5, keyPrefix: "forgot-password-verify-email", keyGenerator: emailKey, failClosed: true }),
    ],
    resetPassword: rateLimit({ windowSeconds: 15 * 60, maxRequests: 10, keyPrefix: "reset-password-ip", failClosed: true }),
};

export const statsRateLimiters = {
    getVisitors: rateLimit({ windowSeconds: 60, maxRequests: 60, keyPrefix: "stats-visitors-ip", failClosed: false }),
    recordVisit: rateLimit({ windowSeconds: 60, maxRequests: 20, keyPrefix: "stats-visit-ip", failClosed: false }),
};

export const listingRateLimiters = {
    createListing: rateLimit({
        windowSeconds: 60 * 60,
        maxRequests: 10,
        keyPrefix: "create-listing-user",
        keyGenerator: (req: Request) => req.userId || "unknown",
    }),
};

export const conversationRateLimiters = {
    sendMessage: rateLimit({
        windowSeconds: 60,
        maxRequests: 30,
        keyPrefix: "send-message-user",
        keyGenerator: (req: Request) => req.userId || "unknown",
    }),
    editMessage: rateLimit({
        windowSeconds: 60,
        maxRequests: 20,
        keyPrefix: "edit-message-user",
        keyGenerator: (req: Request) => req.userId || "unknown",
    }),
};

export const reportRateLimiters = {
    createReport: rateLimit({
        windowSeconds: 60 * 60,
        maxRequests: 5,
        keyPrefix: "create-report-user",
        keyGenerator: (req: Request) => req.userId || req.ip || "unknown",
    }),
};

