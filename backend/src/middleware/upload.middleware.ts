import multer from "multer";
import { handleMulterError } from "./multer-error.middleware.js";
import { hasValidImageMagicBytes } from "../services/cloudinary.service.js";
import { AppError } from "../lib/error.js";
import type { Request, Response, NextFunction } from "express";

const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp"
]);

export const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
    fileFilter: (_req, file, cb) => {
        if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Only JPEG, PNG, and WebP image files are allowed"));
        }
    }
});

function validateUploadedBuffers(req: Request, next: NextFunction): boolean {
    const files: Express.Multer.File[] = Array.isArray(req.files)
        ? req.files
        : req.file
            ? [req.file]
            : [];

    for (const file of files) {
        if (!hasValidImageMagicBytes(file.buffer)) {
            next(new AppError("Only valid JPEG, PNG, and WebP image files are allowed", 400));
            return false;
        }
    }

    return true;
}

export function uploadListingImages(req: Request, res: Response, next: NextFunction) {
    upload.array("images", 5)(req, res, (error) => {
        if (error) {
            return handleMulterError(error, req, res, next);
        }

        if (!validateUploadedBuffers(req, next)) return;
        next();
    });
}

function uploadSingleImage(fieldName: string) {
    return (req: Request, res: Response, next: NextFunction) => {
        upload.single(fieldName)(req, res, (error) => {
            if (error) {
                return handleMulterError(error, req, res, next);
            }

            if (!validateUploadedBuffers(req, next)) return;
            next();
        });
    };
}

export const uploadProfileImage = uploadSingleImage("image");
export const uploadChatImage = uploadSingleImage("image");