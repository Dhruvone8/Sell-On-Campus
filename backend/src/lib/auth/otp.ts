import { randomInt } from "node:crypto";
import argon2 from "argon2";

export const OTP_LENGTH = 6;
export const OTP_REGEX = /^\d{6}$/;

export function generateOtp(): string {
    return randomInt(0, 1_000_000).toString().padStart(OTP_LENGTH, "0");
}

export async function hashOtp(otp: string): Promise<string> {
    return argon2.hash(otp);
}

export async function verifyOtp(otp: string, hashedOtp: string): Promise<boolean> {
    return argon2.verify(hashedOtp, otp);
}