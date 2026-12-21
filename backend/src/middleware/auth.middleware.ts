import type { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "../lib/auth/tokens.js";
import { prisma } from "../lib/prisma.js";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const accessToken = req.cookies?.accessToken;

    if (!accessToken) {
        return res.status(401).json({ message: "Authentication required" });
    }

    let userId: string;
    let tokenVersion: number;
    try {
        const { payload } = await verifyAccessToken(accessToken);

        if (payload.type !== "access" || typeof payload.sub !== "string" || typeof payload.tv !== "number") {
            return res.status(401).json({ message: "Invalid access token" });
        }

        userId = payload.sub;
        tokenVersion = payload.tv;
    } catch {
        return res.status(401).json({ message: "Invalid access token" });
    }

    // Separate DB errors from token errors so outages return 500 via globalErrorHandler (not 401)
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { status: true, tokenVersion: true },
    });

    if (!user || user.tokenVersion !== tokenVersion) {
        return res.status(401).json({ message: "Invalid access token" });
    }

    if (user.status !== "ACTIVE") {
        return res.status(403).json({ message: "Account is inactive or suspended" });
    }

    req.userId = userId;
    next();
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
    try {
        if (!req.userId) {
            return res.status(401).json({ message: "Authentication required" });
        }

        const user = await prisma.user.findUnique({
            where: { id: req.userId },
            select: { role: true, status: true },
        });

        if (!user || user.status !== "ACTIVE") {
            return res.status(403).json({ message: "Account is inactive or suspended" });
        }

        if (user.role !== "ADMIN") {
            return res.status(403).json({ message: "Admin access required" });
        }

        next();
    } catch (error) {
        console.error("RequireAdmin middleware error:", error);
        return res.status(500).json({ message: "Internal server error" });
    }
}