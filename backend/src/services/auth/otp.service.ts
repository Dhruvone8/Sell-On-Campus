import { prisma } from '../../lib/prisma.js';
import { OTP_REGEX, generateOtp, hashOtp, verifyOtp } from '../../lib/auth/otp.js';

const OTP_EXPIRATION_TIME = 5 * 60 * 1000; // 5 minutes in milliseconds
const MAX_OTP_ATTEMPTS = 5;

export async function cleanupOtp(email: string, purpose: "REGISTRATION" | "PASSWORD_RESET") {
    await prisma.verification.deleteMany({
        where: {
            email,
            purpose,
        },
    });
}

export async function requestOtp(email: string, purpose: "REGISTRATION" | "PASSWORD_RESET") {
    const otp = generateOtp();
    const hashedOtp = await hashOtp(otp);

    const expiresAt = new Date(Date.now() + OTP_EXPIRATION_TIME);

    // Replace any existing OTP for the same email and purpose atomically
    await prisma.$transaction([
        prisma.verification.deleteMany({
            where: {
                email,
                purpose
            },
        }),
        prisma.verification.create({
            data: {
                email,
                hashedOtp,
                purpose,
                expiresAt
            },
        }),
    ]);

    return otp; // Return the plain OTP to be sent to the user
}

export async function verifyOtpCode(email: string, otp: string, purpose: "REGISTRATION" | "PASSWORD_RESET") {
    if (typeof otp !== "string" || !OTP_REGEX.test(otp)) {
        return false;
    }

    // Atomically select the latest active OTP and reserve 1 attempt BEFORE running Argon2.
    // PostgreSQL locks the row during UPDATE, preventing parallel requests from bypassing MAX_OTP_ATTEMPTS.
    const reserved = await prisma.$queryRaw<{ id: string; hashedOtp: string }[]>`
        UPDATE "Verification"
        SET "attempts" = "attempts" + 1,
            "updatedAt" = NOW()
        WHERE "id" = (
            SELECT "id"
            FROM "Verification"
            WHERE "email" = ${email}
              AND "purpose" = ${purpose}::"VerificationPurpose"
              AND "verifiedAt" IS NULL
            ORDER BY "createdAt" DESC
            LIMIT 1
        )
          AND "expiresAt" > NOW()
          AND "attempts" < ${MAX_OTP_ATTEMPTS}
        RETURNING "id", "hashedOtp"
    `;

    const otpRecord = reserved[0];

    if (!otpRecord) {
        // Only remove expired unverified records here. Do NOT delete rows solely because
        // attempts reached MAX_OTP_ATTEMPTS, since the final reserved attempt may still be verifying.
        await prisma.verification.deleteMany({
            where: {
                email,
                purpose,
                verifiedAt: null,
                expiresAt: { lte: new Date() },
            },
        });
        return false;
    }

    const isValid = await verifyOtp(otp, otpRecord.hashedOtp);

    if (!isValid) {
        return false;
    }

    // Atomically mark verified once so concurrent valid requests cannot both redeem the same OTP
    const verifiedAt = new Date();
    const updated = await prisma.verification.updateMany({
        where: {
            id: otpRecord.id,
            verifiedAt: null,
            expiresAt: { gt: verifiedAt },
        },
        data: { verifiedAt },
    });

    return updated.count === 1 ? otpRecord.id : false;
}
