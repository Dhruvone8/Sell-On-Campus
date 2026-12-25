import { createHash, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../../config/env.js";

const accessSecret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const refreshSecret = new TextEncoder().encode(env.JWT_REFRESH_SECRET);
const resetSecret = new TextEncoder().encode(env.JWT_RESET_SECRET);

export const ACCESS_TOKEN_TTL_MS = 1000 * 60 * 15; // 15 minutes
export const REFRESH_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createAccessToken(userId: string, tokenVersion: number) {
  return new SignJWT({
    type: "access",
    tv: tokenVersion,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(accessSecret);
}

export async function createRefreshToken(userId: string, tokenVersion: number) {
  return new SignJWT({
    type: "refresh",
    tv: tokenVersion,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(refreshSecret);
}

export async function verifyAccessToken(token: string) {
  return jwtVerify(token, accessSecret, { algorithms: ["HS256"] });
}

export async function verifyRefreshToken(
  token: string
): Promise<{ userId: string; tokenVersion: number }> {
  const { payload } = await jwtVerify(token, refreshSecret, {
    algorithms: ["HS256"],
  });

  if (payload.type !== "refresh") {
    throw new Error("Invalid token type");
  }

  if (typeof payload.sub !== "string" || typeof payload.tv !== "number") {
    throw new Error("Invalid token payload");
  }

  return { userId: payload.sub, tokenVersion: payload.tv };
}

export async function createRegistrationToken(verificationId: string, email: string) {
  return new SignJWT({ type: "registration", email })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(verificationId)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(resetSecret);
}

export async function verifyRegistrationToken(token: string, email: string) {
  const { payload } = await jwtVerify(token, resetSecret, {
    algorithms: ["HS256"],
    requiredClaims: ["exp", "sub"],
  });
  if (payload.type !== "registration" || payload.email !== email || typeof payload.sub !== "string") {
    throw new Error("Invalid registration token");
  }
  return payload.sub;
}

export async function createPasswordResetToken(
  userId: string,
  tokenVersion: number
): Promise<string> {
  return new SignJWT({
    type: "password_reset",
    tv: tokenVersion,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(resetSecret);
}

export async function verifyPasswordResetToken(
  token: string
): Promise<{ userId: string; tokenVersion: number }> {
  const { payload } = await jwtVerify(token, resetSecret, {
    algorithms: ["HS256"],
  });

  if (payload.type !== "password_reset") {
    throw new Error("Invalid token type");
  }

  if (typeof payload.sub !== "string" || typeof payload.tv !== "number") {
    throw new Error("Invalid token payload");
  }

  return { userId: payload.sub, tokenVersion: payload.tv };
}
