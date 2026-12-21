import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../lib/error.js";

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

export function attachRequestId(req: Request, res: Response, next: NextFunction) {
    const incoming = req.headers["x-request-id"];
    const requestId =
        typeof incoming === "string" && SAFE_REQUEST_ID_REGEX.test(incoming)
            ? incoming
            : randomUUID();

    req.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);
    next();
}

function sendErrorResponse(
    res: Response,
    req: Request,
    statusCode: number,
    message: string,
    code: string
) {
    return res.status(statusCode).json({
        success: false,
        message,
        code,
        requestId: req.requestId,
    });
}

export function notFoundHandler(req: Request, res: Response) {
    return sendErrorResponse(res, req, 404, "Route not found", "ROUTE_NOT_FOUND");
}

function mapPrismaError(
    error: Prisma.PrismaClientKnownRequestError
): { statusCode: number; message: string; code: string } | null {
    switch (error.code) {
        case "P2002":
            return {
                statusCode: 409,
                message: "A record with this value already exists",
                code: "CONFLICT",
            };
        case "P2025":
            return {
                statusCode: 404,
                message: "Requested resource was not found",
                code: "RESOURCE_NOT_FOUND",
            };
        case "P2003":
            return {
                statusCode: 400,
                message: "Referenced resource does not exist",
                code: "INVALID_REFERENCE",
            };
        case "P2000":
            return {
                statusCode: 400,
                message: "Input value exceeds maximum allowed length",
                code: "VALUE_TOO_LONG",
            };
        case "P2007":
            return {
                statusCode: 400,
                message: "Invalid input format",
                code: "INVALID_INPUT",
            };
        default:
            return null;
    }
}

export function globalErrorHandler(
    err: unknown,
    req: Request,
    res: Response,
    next: NextFunction
) {
    if (res.headersSent) {
        return next(err);
    }

    if (err instanceof AppError) {
        if (err.statusCode >= 500) {
            console.error(`[Error ${req.requestId}]`, err);
        }
        return sendErrorResponse(res, req, err.statusCode, err.message, err.code);
    }

    const bodyParserErr = err as { type?: string; status?: number } | null;

    if (bodyParserErr?.type === "entity.too.large" || bodyParserErr?.status === 413) {
        return sendErrorResponse(
            res,
            req,
            413,
            "Request payload is too large (max 1MB)",
            "PAYLOAD_TOO_LARGE"
        );
    }

    if (
        (err instanceof SyntaxError && "body" in err) ||
        bodyParserErr?.type === "entity.parse.failed"
    ) {
        return sendErrorResponse(res, req, 400, "Invalid JSON payload", "INVALID_JSON");
    }

    if (
        bodyParserErr?.type === "charset.unsupported" ||
        bodyParserErr?.type === "encoding.unsupported"
    ) {
        return sendErrorResponse(
            res,
            req,
            415,
            "Unsupported request encoding",
            "UNSUPPORTED_MEDIA_TYPE"
        );
    }

    if (err instanceof Prisma.PrismaClientKnownRequestError) {
        const mapped = mapPrismaError(err);
        if (mapped) {
            return sendErrorResponse(
                res,
                req,
                mapped.statusCode,
                mapped.message,
                mapped.code
            );
        }
    }

    if (err instanceof Prisma.PrismaClientValidationError) {
        console.error(`[PrismaValidation ${req.requestId}]`, err.message);
        return sendErrorResponse(res, req, 400, "Invalid request parameters", "INVALID_INPUT");
    }

    console.error(`[UnhandledError ${req.requestId}]`, err);
    return sendErrorResponse(res, req, 500, "Internal server error", "INTERNAL_ERROR");
}
