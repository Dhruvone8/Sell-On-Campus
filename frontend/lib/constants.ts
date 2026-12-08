/**
 * Global application constants
 */

const DEFAULT_BRAND_LOGO_URL =
  "https://res.cloudinary.com/tiuyn5qd/image/upload/v1796752635/selloncampus-logo.png";

const DEFAULT_FAVICON_URL =
  "https://res.cloudinary.com/tiuyn5qd/image/upload/v1796754161/selloncampus-favicon.png";

export function optimizeCloudinaryUrl(url: string): string {
  if (!url || !url.includes("res.cloudinary.com")) {
    return url;
  }

  const uploadIndex = url.indexOf("/upload/");
  if (uploadIndex === -1) return url;

  const prefix = url.slice(0, uploadIndex + "/upload/".length);
  const remainder = url.slice(uploadIndex + "/upload/".length);

  // Strip any existing transformation segment before version/filename
  const versionOrFileMatch = remainder.match(/(v\d+\/.*|[^\/]+$)/);
  const path = versionOrFileMatch ? versionOrFileMatch[0] : remainder;

  // Trim excessive margin and apply clean 8% padding at best quality
  return `${prefix}e_trim:10/w_216,h_216,c_fit/w_256,h_256,c_pad,b_white,f_auto,q_auto:best/${path}`;
}

const rawLogoUrl = process.env.NEXT_PUBLIC_LOGO_URL || DEFAULT_BRAND_LOGO_URL;

export const APP_LOGO_URL = optimizeCloudinaryUrl(rawLogoUrl);

export function getFaviconUrl(url: string, size?: number, opaque = false): string {
  if (!url || !url.includes("res.cloudinary.com") || !size) {
    return url;
  }
  const uploadIndex = url.indexOf("/upload/");
  if (uploadIndex === -1) return url;
  const prefix = url.slice(0, uploadIndex + "/upload/".length);
  const remainder = url.slice(uploadIndex + "/upload/".length);
  const versionOrFileMatch = remainder.match(/(v\d+\/.*|[^\/]+$)/);
  const path = versionOrFileMatch ? versionOrFileMatch[0] : remainder;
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

