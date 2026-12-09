import { API_URL } from "./constants";

/**
 * Transparent access-token refresh for every request to our API.
 *
 * The access token cookie lives 15 minutes. After a tab is backgrounded
 * (very common on mobile) the next request would 401 even though the 7-day
 * refresh token is still valid. This wraps `window.fetch` once so that any
 * API call that 401s triggers a single shared `/api/auth/refresh` and one retry.
 */

export const SESSION_EXPIRED_EVENT = "soc:session-expired";

type RefreshResult = "ok" | "expired" | "network";

let installed = false;
let inflightRefresh: Promise<RefreshResult> | null = null;
let nativeFetch: typeof fetch | null = null;

/** Single-flight refresh: concurrent callers share the same request. */
export function refreshSession(): Promise<RefreshResult> {
  if (inflightRefresh) return inflightRefresh;

  const doFetch = nativeFetch ?? fetch;
  inflightRefresh = doFetch(`${API_URL}/api/auth/refresh`, {
    method: "POST",
    credentials: "include",
  })
    .then((res): RefreshResult => {
      if (res.ok) return "ok";
      // 401/403 => refresh token missing/invalid/revoked. Anything else (5xx) is transient.
      return res.status === 401 || res.status === 403 ? "expired" : "network";
    })
    .catch((): RefreshResult => "network")
    .finally(() => {
      inflightRefresh = null;
    });

  return inflightRefresh;
}

function isApiAuthedRequest(input: RequestInfo | URL): boolean {
  let url: string;
  if (typeof input === "string") url = input;
  else if (input instanceof URL) url = input.toString();
  else return false; // Request objects: leave untouched (bodies can't be replayed safely)

  if (!url.startsWith(API_URL)) return false;
  // Never intercept the auth endpoints themselves (login, refresh, logout, OTP...)
  return !url.startsWith(`${API_URL}/api/auth/`);
}

export function installAuthFetch(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  nativeFetch = window.fetch.bind(window);
  const original = nativeFetch;

  window.fetch = async (input, init) => {
    const res = await original(input, init);
    if (res.status !== 401 || !isApiAuthedRequest(input)) return res;

    const result = await refreshSession();
    if (result === "ok") {
      return original(input, init);
    }
    if (result === "expired") {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    return res;
  };
}
