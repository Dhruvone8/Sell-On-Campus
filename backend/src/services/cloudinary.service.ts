import cloudinary from "../lib/cloudinary.js";
import { AppError } from "../lib/error.js";

const ALLOWED_IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp"];
const UPLOAD_TIMEOUT_MS = 15_000;
const DELETE_TIMEOUT_MS = 10_000;
const WEBP_RIFF_BYTES = Buffer.from([0x52, 0x49, 0x46, 0x46]); // "RIFF"
const WEBP_TAG_BYTES = Buffer.from([0x57, 0x45, 0x42, 0x50]); // "WEBP"

export function hasValidImageMagicBytes(buffer: Buffer): boolean {
    if (!buffer || buffer.length < 12) return false;

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return true;
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
    ) {
        return true;
    }

    // WebP: exact bytes "RIFF" .... "WEBP" (avoid ASCII decoding which strips high bits)
    if (
        buffer.subarray(0, 4).equals(WEBP_RIFF_BYTES) &&
        buffer.subarray(8, 12).equals(WEBP_TAG_BYTES)
    ) {
        return true;
    }

    return false;
}

export function uploadImage(
    buffer: Buffer,
    folder: string
): Promise<{ secure_url: string; public_id: string }> {
    if (!hasValidImageMagicBytes(buffer)) {
        return Promise.reject(new AppError("Only valid JPEG, PNG, and WebP image files are allowed", 400));
    }

    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            uploadStream.destroy(new Error(`Cloudinary upload timed out after ${UPLOAD_TIMEOUT_MS}ms`));
            reject(new AppError("Image upload timed out. Please try again.", 504, "EXTERNAL_TIMEOUT"));
        }, UPLOAD_TIMEOUT_MS);
        timer.unref();

        const uploadStream = cloudinary.uploader.upload_stream(
            {
                folder,
                resource_type: "image",
                allowed_formats: ALLOWED_IMAGE_FORMATS,
                timeout: UPLOAD_TIMEOUT_MS,
            },
            (error, result) => {
                clearTimeout(timer);
                if (settled) {
                    // Timeout already rejected the caller; clean up any asset Cloudinary still accepted
                    if (!error && result?.public_id) {
                        void deleteImage(result.public_id).catch((cleanupError) => {
                            console.warn(
                                `[Cloudinary] Failed to delete orphaned timed-out upload ${result.public_id}:`,
                                cleanupError
                            );
                        });
                    }
                    return;
                }
                settled = true;

                if (error) {
                    if (
                        typeof error.http_code === "number" &&
                        error.http_code >= 400 &&
                        error.http_code < 500
                    ) {
                        reject(new AppError("Only valid JPEG, PNG, and WebP image files are allowed", 400));
                        return;
                    }
                    reject(error);
                    return;
                }

                if (!result) {
                    reject(new Error("Cloudinary upload failed"));
                    return;
                }

                resolve({
                    secure_url: result.secure_url,
                    public_id: result.public_id,
                });
            }
        );

        uploadStream.on("error", (streamError) => {
            clearTimeout(timer);
            if (settled) return;
            settled = true;
            reject(streamError);
        });

        uploadStream.end(buffer);
    });
}

export async function deleteImage(publicId: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const destroyPromise = cloudinary.uploader.destroy(publicId);
    destroyPromise.catch(() => {});

    try {
        const result = (await Promise.race([
            destroyPromise,
            new Promise<never>((_, reject) => {
                timer = setTimeout(
                    () => reject(new Error(`Cloudinary destroy timed out after ${DELETE_TIMEOUT_MS}ms`)),
                    DELETE_TIMEOUT_MS
                );
                timer.unref();
            }),
        ])) as { result?: string } | undefined;

        if (result?.result && result.result !== "ok" && result.result !== "not found") {
            console.warn(`[Cloudinary] Unexpected destroy result for ${publicId}: ${result.result}`);
        }
    } finally {
        if (timer) clearTimeout(timer);
    }
}
