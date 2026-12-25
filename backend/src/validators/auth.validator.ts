import { z } from "zod";
import { isCollegeEmail } from "../lib/validation/email.js";
import { OTP_LENGTH, OTP_REGEX } from "../lib/auth/otp.js";

const emailSchema = z
    .string({ message: "Email is required" })
    .trim()
    .min(1, "Email is required")
    .max(254, "Email must be at most 254 characters")
    .email("Must be a valid email address")
    .transform((val) => val.toLowerCase());

const collegeEmailSchema = emailSchema.refine(
    isCollegeEmail,
    "Email must be a valid VIT email address"
);

const passwordSchema = z
    .string({ message: "Password must be at least 6 characters long" })
    .min(6, "Password must be at least 6 characters long")
    .max(128, "Password must be at most 128 characters long");

const otpSchema = z
    .string({ message: `A valid ${OTP_LENGTH}-digit OTP code is required` })
    .regex(OTP_REGEX, `A valid ${OTP_LENGTH}-digit OTP code is required`);

export const requestRegistrationOtpSchema = z.object({
    email: collegeEmailSchema,
});

export const verifyRegistrationOtpSchema = z.object({
    email: collegeEmailSchema,
    otp: otpSchema,
});

export const registerSchema = z.object({
    name: z
        .string({ message: "Name is required" })
        .trim()
        .min(2, "Name must be at least 2 characters long")
        .max(50, "Name must be at most 50 characters long"),
    email: collegeEmailSchema,
    password: passwordSchema,
    registrationToken: z.string().trim().min(1).max(2048),
});

export const loginSchema = z.object({
    email: emailSchema,
    password: z
        .string({ message: "Password is required" })
        .min(6, "Password is required")
        .max(128, "Password must be at most 128 characters long"),
});

export const logoutSchema = z.object({
    endpoint: z.string().max(2048).nullable().optional(),
});

export const requestPasswordResetOtpSchema = z.object({
    email: collegeEmailSchema,
});

export const verifyPasswordResetOtpSchema = z.object({
    email: collegeEmailSchema,
    otp: otpSchema,
});

export const resetPasswordSchema = z.object({
    resetToken: z
        .string({ message: "Reset Token is required" })
        .trim()
        .min(1, "Reset Token is required")
        .max(2048, "Invalid reset token"),
    newPassword: passwordSchema,
});
