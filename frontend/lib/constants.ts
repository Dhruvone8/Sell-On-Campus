/**
 * Global application constants
 */

const DEFAULT_BRAND_LOGO_URL =
  "https://res.cloudinary.com/tiuyn5qd/image/upload/v1796798150/selloncampus-logo.svg";

const DEFAULT_FAVICON_URL =
  "https://res.cloudinary.com/tiuyn5qd/image/upload/v1796798150/selloncampus-logo.svg";

function extractCloudinaryAsset(url: string): { prefix: string; path: string } | null {
  if (!url || !url.includes("res.cloudinary.com")) {
    return null;
  }
  const uploadIndex = url.indexOf("/upload/");
  if (uploadIndex === -1) return null;

  const prefix = url.slice(0, uploadIndex + "/upload/".length);
  const remainder = url.slice(uploadIndex + "/upload/".length);
  const versionOrFileMatch = remainder.match(/(v\d+\/.*|[^\/]+$)/);
  const path = versionOrFileMatch ? versionOrFileMatch[0] : remainder;
  return { prefix, path };
}

export function optimizeCloudinaryUrl(url: string): string {
  const parsed = extractCloudinaryAsset(url);
  if (!parsed) return url;

  const { prefix, path } = parsed;
  if (path.toLowerCase().endsWith(".svg")) {
    return `${prefix}c_crop,w_420,h_420,g_center/w_256,h_256,c_fit,f_png,q_auto:best/${path}`;
  }

  // Fallback transform for raster brand assets
  return `${prefix}e_trim:10/w_216,h_216,c_fit/w_256,h_256,c_pad,b_white,f_auto,q_auto:best/${path}`;
}

const rawLogoUrl = process.env.NEXT_PUBLIC_LOGO_URL || DEFAULT_BRAND_LOGO_URL;

export const APP_LOGO_URL = optimizeCloudinaryUrl(rawLogoUrl);

export interface CloudinaryImageOptions {
  width?: number;
  height?: number;
  crop?: "limit" | "fill" | "fit";
  gravity?: "face" | "auto" | "center";
  quality?: "auto" | "auto:eco" | "auto:good" | "auto:best";
}

/**
 * Injects Cloudinary delivery optimizations (f_auto, q_auto, optional sizing)
 * into a Cloudinary /upload/ URL. Non-Cloudinary, blob, and data URLs are returned unchanged.
 */
export function transformCloudinaryImage(
  url: string | null | undefined,
  options: CloudinaryImageOptions = {}
): string {
  if (!url) return "";
  const parsed = extractCloudinaryAsset(url);
  if (!parsed) return url;

  const { prefix, path } = parsed;
  const transforms: string[] = [];

  if (options.crop) transforms.push(`c_${options.crop}`);
  else if (options.width || options.height) transforms.push("c_limit");

  if (options.width) transforms.push(`w_${options.width}`);
  if (options.height) transforms.push(`h_${options.height}`);
  if (options.gravity) transforms.push(`g_${options.gravity}`);

  transforms.push("f_auto", `q_${options.quality ?? "auto"}`);

  return `${prefix}${transforms.join(",")}/${path}`;
}

export function getFaviconUrl(url: string, size?: number, opaque = false): string {
  if (!size) return url;
  const parsed = extractCloudinaryAsset(url);
  if (!parsed) return url;

  const { prefix, path } = parsed;
  if (path.toLowerCase().endsWith(".svg")) {
    const cropSize = opaque ? 440 : 392;
    const bgTransform = opaque ? ",b_white" : "";
    return `${prefix}c_crop,w_${cropSize},h_${cropSize},g_center/w_${size},h_${size},c_fit${bgTransform},f_png,q_auto/${path}`;
  }

  const innerSize = Math.max(16, Math.round(size * 0.82));
  const background = opaque ? "b_white" : "b_transparent";
  return `${prefix}w_0.75,h_0.75,c_crop,g_center/e_trim:10/w_${innerSize},h_${innerSize},c_fit/w_${size},h_${size},c_pad,${background},q_auto/${path}`;
}

const rawFaviconUrl =
  process.env.NEXT_PUBLIC_FAVICON_URL || DEFAULT_FAVICON_URL;

export const APP_FAVICON_URL = getFaviconUrl(rawFaviconUrl, 192);

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");

export const API_URL = rawApiUrl || "http://localhost:5000";

const rawWsUrl = process.env.NEXT_PUBLIC_WS_URL?.trim().replace(/\/+$/, "");

export const WS_URL =
  rawWsUrl ||
  (API_URL.startsWith("https")
    ? API_URL.replace(/^https/, "wss")
    : API_URL.replace(/^http/, "ws"));

const rawSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") ||
  process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");

export const SITE_URL =
  rawSiteUrl ||
  (typeof window !== "undefined" && window.location.origin
    ? window.location.origin
    : "http://localhost:3000");

export function getListingShareUrl(id: string): string {
  if (typeof window !== "undefined" && window.location.origin) {
    return `${window.location.origin}/listings/${id}`;
  }
  return `${SITE_URL}/listings/${id}`;
}

