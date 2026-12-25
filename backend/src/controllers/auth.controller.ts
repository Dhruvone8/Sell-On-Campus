import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import { cleanupOtp, requestOtp, verifyOtpCode } from "../services/auth/otp.service.js";
import { sendPasswordResetOtpEmail, sendRegistrationOtpEmail } from "../services/email/email.service.js";
import argon2 from "argon2";
import {
    REFRESH_TOKEN_TTL_MS,
    createAccessToken,
    createPasswordResetToken,
    createRefreshToken,
    createRegistrationToken,
    hashToken,
    verifyAccessToken,
    verifyPasswordResetToken,
    verifyRefreshToken,
    verifyRegistrationToken,
} from "../lib/auth/tokens.js";
import { setAuthCookies, clearAuthCookies } from "../lib/auth/cookies.js";
import { normalizeEmail, isCollegeEmail } from "../lib/validation/email.js";
import { isValidPushEndpoint } from "../validators/notification.validator.js";
import { OTP_LENGTH, OTP_REGEX } from "../lib/auth/otp.js";
import { disconnectUserSockets } from "../websocket/websocket.manager.js";

const REFRESH_ROTATION_GRACE_MS = 60_000; // 60s grace window for slow/dropped responses (e.g. Render cold starts) and concurrent tabs

async function createAndStoreSessionTokens(userId: string, tokenVersion: number) {
    const accessToken = await createAccessToken(userId, tokenVersion);
    const refreshToken = await createRefreshToken(userId, tokenVersion);
    const tokenHash = hashToken(refreshToken);

    await prisma.refreshToken.create({
        data: {
            userId,
            tokenHash,
            familyId: randomUUID(),
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
        },
    });

    return { accessToken, refreshToken };
}

export async function requestRegistrationOtp(req: Request, res: Response) {
    try {
        const { email } = req.body;

        const normalizedEmail = normalizeEmail(email);

        if (!normalizedEmail) {
            return res.status(400).json({ message: "Email is required" });
        }

        if (!isCollegeEmail(normalizedEmail)) {
            return res.status(400).json({ message: "Email must be a valid VIT email address" });
        }

        const existingUser = await prisma.user.findUnique({
            where: {
                email: normalizedEmail,
            },
        });

        if (existingUser) {
            return res.status(400).json({ message: "User already exists" });
        }

        const otp = await requestOtp(normalizedEmail, "REGISTRATION");

        try {
            await sendRegistrationOtpEmail(normalizedEmail, otp);
        } catch (emailError) {
            await cleanupOtp(normalizedEmail, "REGISTRATION").catch((cleanupErr) => {
                console.error("Failed to clean up registration OTP after email failure:", cleanupErr);
            });
            throw emailError;
        }

        return res.status(200).json({ message: "OTP sent successfully" });

    } catch (error) {
        console.error("Error requesting registration OTP:", error);
        return res.status(500).json({ message: "Internal server error" });
    }
}

export async function verifyRegistrationOtp(req: Request, res: Response) {
    try {
        const { email, otp } = req.body;

        const normalizedEmail = normalizeEmail(email);

        if (!normalizedEmail) {
            return res.status(400).json({ message: "Email is required" });
        }

        if (typeof otp !== "string" || !OTP_REGEX.test(otp)) {
            return res.status(400).json({ message: `A valid ${OTP_LENGTH}-digit OTP code is required` });
        }

        const verificationId = await verifyOtpCode(normalizedEmail, otp, "REGISTRATION");

        if (!verificationId) {
            return res.status(400).json({ message: "Invalid or expired OTP" });
        }

        const registrationToken = await createRegistrationToken(verificationId, normalizedEmail);
        return res.status(200).json({ message: "Email verified successfully", registrationToken });

    } catch (error) {
        console.error("Error verifying registration OTP:", error);
        return res.status(500).json({ message: "Internal server error" });
    }
}

export async function register(req: Request, res: Response) {
    const invalidProof = () => res.status(400).json({
        code: "INVALID_REGISTRATION_TOKEN",
        message: "Please verify your email again to finish registration.",
    });
    try {
        const { name, email, password, registrationToken } = req.body;

        if (typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ message: "Name is required" });
        }

        const normalizedEmail = normalizeEmail(email);

        if (!normalizedEmail) {
            return res.status(400).json({ message: "Email is required" });
        }

        if (!isCollegeEmail(normalizedEmail)) {
            return res.status(400).json({ message: "Email must be a valid VIT email address" });
        }

        if (typeof password !== "string" || password.length < 6) {
            return res.status(400).json({ message: "Password must be at least 6 characters long" });
        }

        let verificationId: string;
        try {
            verificationId = await verifyRegistrationToken(registrationToken, normalizedEmail);
        } catch {
            return invalidProof();
        }

        const existingUser = await prisma.user.findUnique({
            where: {
                email: normalizedEmail,
            },
        });

        if (existingUser) {
            return res.status(400).json({ message: "User already exists" });
        }

        const hashedPassword = await argon2.hash(password);

        const user = await prisma.$transaction(async (tx) => {
            // Consume the exact verified OTP once. A failed signup rolls this deletion back.
            const verification = await tx.verification.delete({
                where: {
                    id: verificationId,
                    email: normalizedEmail,
                    purpose: "REGISTRATION",
                    verifiedAt: { not: null },
                },
                select: { verifiedAt: true },
            });
            const newUser = await tx.user.create({
                data: {
                    name: name.trim(),
                    email: normalizedEmail,
                    passwordHash: hashedPassword,
                    emailVerifiedAt: verification.verifiedAt!,
                },
            });

            await tx.emailOutbox.create({
                data: {
                    userId: newUser.id,
                    type: "WELCOME_EMAIL",
                    payload: {
                        email: newUser.email,
                        name: newUser.name,
                    },
                },
            });

            return newUser;
        });

        const { accessToken, refreshToken } = await createAndStoreSessionTokens(
            user.id,
            user.tokenVersion
        );

        setAuthCookies(res, accessToken, refreshToken);

        return res.status(201).json({ message: "Registration successful" });

    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
            return invalidProof();
        }
        console.error("Registration error:", error);
        return res.status(500).json({ message: "Internal server error" });
    }
}

export async function login(req: Request, res: Response) {
    try {
        const { email, password } = req.body;

        const normalizedEmail = normalizeEmail(email);

        if (!normalizedEmail) {
            return res.status(400).json({ message: "Email is required" });
        }

        if (typeof password !== "string" || password.length < 6) {
            return res.status(400).json({ message: "Password is required" });
        }

        const user = await prisma.user.findUnique({
            where: {
                email: normalizedEmail,
            },
        });

        if (!user || !user.passwordHash) {
            return res.status(401).json({ message: "Invalid Email or Password" });
        }

        const isPasswordValid = await argon2.verify(user.passwordHash, password);

        if (!isPasswordValid) {
            return res.status(401).json({ message: "Invalid Email or Password" });
        }

        if (user.status !== "ACTIVE") {
            return res.status(403).json({ message: "Account is Banned or Suspended" });
        }

        const { accessToken, refreshToken } = await createAndStoreSessionTokens(
            user.id,
            user.tokenVersion
        );

        setAuthCookies(res, accessToken, refreshToken);

        return res.status(200).json({ message: "Login Successful" });

    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({ message: "Internal Server Error" });
    }
}

export async function refreshAccessToken(req: Request, res: Response) {
    try {
        const refreshToken = req.cookies?.refreshToken;

        if (!refreshToken || typeof refreshToken !== "string") {
            return res.status(401).json({ message: "Unauthorized" });
        }

        let verified: { userId: string; tokenVersion: number };
        try {
            verified = await verifyRefreshToken(refreshToken);
        } catch {
            // Invalid/expired refresh token: the session is genuinely dead.
            clearAuthCookies(res);
            return res.status(401).json({ message: "Unauthorized" });
        }

        const { userId, tokenVersion } = verified;
        const incomingHash = hashToken(refreshToken);
        const now = new Date();

        const newAccessToken = await createAccessToken(userId, tokenVersion);
        const newRefreshToken = await createRefreshToken(userId, tokenVersion);
        const newRefreshHash = hashToken(newRefreshToken);

        const result = await prisma.$transaction(async (tx) => {
            const user = await tx.user.findUnique({
                where: { id: userId },
                select: { id: true, status: true, tokenVersion: true },
            });

            if (!user || user.tokenVersion !== tokenVersion) {
                return { kind: "unauthorized" as const };
            }

            if (user.status !== "ACTIVE") {
                return { kind: "forbidden" as const };
            }

            // Lock the presented token row so concurrent refreshes serialize cleanly
            const lockedRows = await tx.$queryRaw<
                {
                    id: string;
                    userId: string;
                    familyId: string;
                    expiresAt: Date;
                    revokedAt: Date | null;
                    replacedByHash: string | null;
                }[]
            >`
                SELECT "id", "userId", "familyId", "expiresAt", "revokedAt", "replacedByHash"
                FROM "RefreshToken"
                WHERE "tokenHash" = ${incomingHash}
                FOR UPDATE
            `;
            const stored = lockedRows[0];

            if (!stored || stored.userId !== user.id || stored.expiresAt <= now) {
                return { kind: "unauthorized" as const };
            }

            if (stored.revokedAt !== null) {
                // Multi-tab / lost-response grace window:
                // Valid only within REFRESH_ROTATION_GRACE_MS of the ORIGINAL rotation
                // AND only if the current replacement token in the chain is still active.
                const withinGrace =
                    Boolean(stored.replacedByHash) &&
                    now.getTime() - stored.revokedAt.getTime() <= REFRESH_ROTATION_GRACE_MS;

                if (withinGrace && stored.replacedByHash) {
                    const replacement = await tx.refreshToken.findUnique({
                        where: { tokenHash: stored.replacedByHash },
                        select: { id: true, userId: true, familyId: true, expiresAt: true, revokedAt: true },
                    });

                    if (
                        replacement &&
                        replacement.userId === user.id &&
                        replacement.familyId === stored.familyId &&
                        replacement.revokedAt === null &&
                        replacement.expiresAt > now
                    ) {
                        const rotatedReplacement = await tx.refreshToken.updateMany({
                            where: { id: replacement.id, revokedAt: null },
                            data: {
                                revokedAt: now,
                                replacedByHash: newRefreshHash,
                            },
                        });

                        if (rotatedReplacement.count === 1) {
                            await tx.refreshToken.create({
                                data: {
                                    userId: user.id,
                                    tokenHash: newRefreshHash,
                                    familyId: stored.familyId,
                                    expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
                                },
                            });

                            // Advance grace pointer WITHOUT resetting stored.revokedAt so the 10s window cannot be extended
                            await tx.refreshToken.update({
                                where: { id: stored.id },
                                data: { replacedByHash: newRefreshHash },
                            });

                            return { kind: "rotated" as const };
                        }
                    }

                    // Replacement was already revoked/expired — fail closed and revoke family
                    await tx.refreshToken.updateMany({
                        where: { familyId: stored.familyId, revokedAt: null },
                        data: { revokedAt: now },
                    });
                    return { kind: "unauthorized" as const };
                }

                // Reuse of a previously rotated/revoked token outside grace — revoke the entire session family
                await tx.refreshToken.updateMany({
                    where: { familyId: stored.familyId, revokedAt: null },
                    data: { revokedAt: now },
                });
                return { kind: "unauthorized" as const };
            }

            await tx.refreshToken.update({
                where: { id: stored.id },
                data: {
                    revokedAt: now,
                    replacedByHash: newRefreshHash,
                },
            });

            await tx.refreshToken.create({
                data: {
                    userId: user.id,
                    tokenHash: newRefreshHash,
                    familyId: stored.familyId,
                    expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
                },
            });

            return { kind: "rotated" as const };
        });

        if (result.kind === "forbidden") {
            clearAuthCookies(res);
            return res.status(403).json({ message: "Account is suspended or deactivated" });
        }

        if (result.kind === "unauthorized") {
            clearAuthCookies(res);
            return res.status(401).json({ message: "Unauthorized" });
        }

        setAuthCookies(res, newAccessToken, newRefreshToken);
        return res.status(200).json({ message: "Access token refreshed successfully" });

    } catch (error) {
        // Transient failure (e.g. DB): keep the cookies so the client can retry.
        console.error("Refresh token error:", error);
        return res.status(500).json({ message: "Could not refresh session" });
    }
}

export async function logout(req: Request, res: Response) {
    try {
        let userId: string | null = null;
        const refreshToken = req.cookies?.refreshToken;

        if (typeof refreshToken === "string" && refreshToken) {
            try {
                const verified = await verifyRefreshToken(refreshToken);
                userId = verified.userId;
                await prisma.refreshToken.updateMany({
                    where: {
                        tokenHash: hashToken(refreshToken),
                        userId: verified.userId,
                        revokedAt: null,
                    },
                    data: { revokedAt: new Date() },
                }).catch(() => {});
            } catch {
                // Invalid/expired refresh token; proceed to cookie clear
            }
        }

        const endpoint = req.body?.endpoint;
        if (typeof endpoint === "string" && isValidPushEndpoint(endpoint)) {
            if (!userId) {
                const accessToken = req.cookies?.accessToken;
                if (typeof accessToken === "string" && accessToken) {
                    try {
                        const { payload } = await verifyAccessToken(accessToken);
                        if (payload.type === "access" && typeof payload.sub === "string") {
                            userId = payload.sub;
                        }
                    } catch {
                        // Unauthenticated logout; do not delete any DB records
                    }
                }
            }

            if (userId) {
                await prisma.pushSubscription.deleteMany({
                    where: { endpoint, userId },
                }).catch(() => {});
            }
        }
    } catch {
        // ignore errors so cookies are always cleared
    } finally {
        clearAuthCookies(res);
        return res.status(200).json({ message: "Logout Successful" });
    }
}

export async function requestPasswordResetOtp(req: Request, res: Response) {
    try {
        const { email } = req.body;

        const normalizedEmail = normalizeEmail(email);

        if (!normalizedEmail) {
            return res.status(400).json({ message: "Email is required" });
        }

        if (!isCollegeEmail(normalizedEmail)) {
            return res.status(400).json({
                message: "Email must be a valid VIT email address"
            });
        }

        const user = await prisma.user.findUnique({
            where: {
                email: normalizedEmail,
            },
        });

        if (user) {
            const otp = await requestOtp(normalizedEmail, "PASSWORD_RESET");

            try {
                await sendPasswordResetOtpEmail(normalizedEmail, otp);
            } catch (emailError) {
                await cleanupOtp(normalizedEmail, "PASSWORD_RESET").catch((cleanupErr) => {
                    console.error("Failed to clean up password reset OTP after email failure:", cleanupErr);
                });
                throw emailError;
            }
        }

        return res.status(200).json({ message: "OTP sent for Password Reset" });

    } catch (error) {
        console.error("Password reset OTP error:", error);
        return res.status(500).json({ message: "Internal Server Error" });
    }
}

export async function verifyPasswordResetOtp(req: Request, res: Response) {
    try {
        const { email, otp } = req.body;

        const normalizedEmail = normalizeEmail(email);

        if (!normalizedEmail) {
            return res.status(400).json({ message: "Email is required" });
        }

        if (!isCollegeEmail(normalizedEmail)) {
            return res.status(400).json({ message: "Email must be a valid VIT email address" });
        }

        if (typeof otp !== "string" || !OTP_REGEX.test(otp)) {
            return res.status(400).json({ message: `A valid ${OTP_LENGTH}-digit OTP code is required` });
        }

        const isValid = await verifyOtpCode(normalizedEmail, otp, "PASSWORD_RESET");

        if (!isValid) {
            return res.status(400).json({ message: "Invalid or expired OTP" });
        }

        const user = await prisma.user.findUnique({
            where: {
                email: normalizedEmail,
            },
            select: {
                id: true,
                tokenVersion: true,
            },
        });

        if (!user) {
            return res.status(400).json({ message: "Invalid or expired OTP" });
        }

        const resetToken = await createPasswordResetToken(user.id, user.tokenVersion);

        return res.status(200).json({ message: "OTP verified successfully", resetToken });

    } catch (error) {
        console.error("Password reset OTP verification error: ", error);
        return res.status(500).json({ message: "Internal Server Error" });
    }
}

export async function resetPassword(req: Request, res: Response) {
    try {
        const { resetToken, newPassword } = req.body;

        if (typeof resetToken !== "string" || !resetToken.trim()) {
            return res.status(400).json({ message: "Reset Token is required" });
        }

        if (typeof newPassword !== "string" || newPassword.length < 6) {
            return res.status(400).json({ message: "Password must be atleast 6 characters long" });
        }

        let verified: { userId: string; tokenVersion: number };
        try {
            verified = await verifyPasswordResetToken(resetToken);
        } catch {
            return res.status(401).json({ message: "Invalid or expired reset token" });
        }

        const { userId, tokenVersion } = verified;
        const hashedPassword = await argon2.hash(newPassword);

        const updatedCount = await prisma.$transaction(async (tx) => {
            // Atomically match tokenVersion and increment it so the reset token is strictly single-use
            // and all previously issued access/refresh tokens become invalid immediately.
            const updated = await tx.user.updateMany({
                where: { id: userId, tokenVersion },
                data: {
                    passwordHash: hashedPassword,
                    tokenVersion: { increment: 1 },
                },
            });

            if (updated.count === 0) {
                return 0;
            }

            await tx.refreshToken.updateMany({
                where: { userId, revokedAt: null },
                data: { revokedAt: new Date() },
            });

            return updated.count;
        });

        if (updatedCount === 0) {
            return res.status(401).json({ message: "Invalid or expired reset token" });
        }

        disconnectUserSockets(userId, 1008, "Password changed");
        clearAuthCookies(res);

        return res.status(200).json({ message: "Password Reset Successfully" });

    } catch (error) {
        console.error("Password reset error: ", error);
        return res.status(500).json({ message: "Internal Server Error" });
    }
}
