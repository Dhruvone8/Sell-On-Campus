import type { Response, Request, NextFunction } from 'express';
import { z } from "zod";

export const validate = (schema: z.ZodType) => {
    return (req: Request, res: Response, next: NextFunction) => {
        const result = schema.safeParse(req.body ?? {});

        if (!result.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                code: "VALIDATION_ERROR",
                requestId: req.requestId,
                errors: result.error.issues,
            });
        }

        req.body = result.data;
        next();
    };
};

export const validateQuery = (schema: z.ZodType) => {
    return (req: Request, res: Response, next: NextFunction) => {
        const result = schema.safeParse(req.query);

        if (!result.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                code: "VALIDATION_ERROR",
                requestId: req.requestId,
                errors: result.error.issues,
            });
        }

        res.locals.validatedQuery = result.data;

        next();
    };
};

export const validateParams = (schema: z.ZodType) => {
    return (req: Request, res: Response, next: NextFunction) => {
        const result = schema.safeParse(req.params);

        if (!result.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                code: "VALIDATION_ERROR",
                requestId: req.requestId,
                errors: result.error.issues,
            });
        }

        next();
    };
};

export const uuidParam = (name: string) =>
    z.object({
        [name]: z.string().uuid(`Invalid ${name}`),
    });