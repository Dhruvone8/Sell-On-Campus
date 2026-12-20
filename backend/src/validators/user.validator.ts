import { z } from "zod";
import { env } from "../config/env.js";

export function isAllowedProfileImageUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname !== "res.cloudinary.com") return false;
    if (parsed.port || parsed.username || parsed.password) return false;
    return parsed.pathname.startsWith(`/${env.CLOUDINARY_CLOUD_NAME}/image/upload/`);
  } catch {
    return false;
  }
}

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(50).optional(),
  department: z.preprocess(
    (val) => (val === "" ? null : val),
    z.string().trim().max(50).nullable().optional()
  ),
  year: z.preprocess(
    (val) => (val === "" ? null : val),
    z.coerce.number().int().min(1).max(6).nullable().optional()
  ),
  profileImageUrl: z.preprocess(
    (val) => (val === "" ? null : val),
    z
      .string()
      .trim()
      .max(2048)
      .refine(
        isAllowedProfileImageUrl,
        "profileImageUrl must be a valid HTTPS Cloudinary image URL for this application"
      )
      .nullable()
      .optional()
  ),
  removeProfileImage: z.preprocess(
    (val) => val === true || val === "true",
    z.boolean().optional()
  ),
});
