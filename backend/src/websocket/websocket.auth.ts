export function getAccessTokenFromCookie(cookieHeader?: string): string | null {
    return cookieHeader?.match(/(?:^|;\s*)accessToken=([^;]+)/)?.[1]?.trim() || null;
}