import type { Response } from "express";
import { isProduction } from "../../config/env.js";
import { ACCESS_TOKEN_TTL_MS, REFRESH_TOKEN_TTL_MS } from "./tokens.js";

export const baseCookieOptions = {
    httpOnly: true,
    secure: isProduction,
    sameSite: (isProduction ? "none" : "lax") as "none" | "lax",
    path: "/",
};

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
    res.cookie("accessToken", accessToken, {
        ...baseCookieOptions,
        maxAge: ACCESS_TOKEN_TTL_MS,
    });

    res.cookie("refreshToken", refreshToken, {
        ...baseCookieOptions,
        maxAge: REFRESH_TOKEN_TTL_MS,
    });
}

export function setAccessTokenCookie(res: Response, accessToken: string) {
    res.cookie("accessToken", accessToken, {
        ...baseCookieOptions,
        maxAge: ACCESS_TOKEN_TTL_MS,
    });
}

export function clearAuthCookies(res: Response) {
    res.clearCookie("accessToken", baseCookieOptions);
    res.clearCookie("refreshToken", baseCookieOptions);
}