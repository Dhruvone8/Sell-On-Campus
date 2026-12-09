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

/**
 * - "ok":      access cookie renewed
 * - "expired": refresh token definitively rejected (401/403) => session is dead
 * - "network": inconclusive (offline, 5xx). Must NOT be treated as logged out.
 */
export type RefreshResult = "ok" | "expired" | "network";

let installed = false;
let inflightRefresh: Promise<RefreshResult> | null = null;
let nativeFetch: typeof fetch | null = null;

/** 401 responses that are confirmed to mean "session is over" (vs. a transient refresh failure). */
const sessionExpiredResponses = new WeakSet<Response>();

export function isSessionExpiredResponse(res: Response): boolean {
  return sessionExpiredResponses.has(res);
}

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
      return res.status === 401 || res.status === 403 ? "expired" : "network";
    })
    .catch((): RefreshResult => "network")
    .then((result) => {
      if (result === "expired" && typeof window !== "undefined") {
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      }
      return result;
    })
    .finally(() => {
      inflightRefresh = null;
    });

  return inflightRefresh;
}

/**
 * Wait for `promise`, but let the caller's AbortSignal end the wait early.
 * The underlying promise (the shared refresh) is NOT cancelled, so other callers still benefit.
 */
function waitUnlessAborted<T>(promise: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return promise;
  const abortError = () => signal.reason ?? new DOMException("The operation was aborted.", "AbortError");
  if (signal.aborted) return Promise.reject(abortError());

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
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

    const result = await waitUnlessAborted(refreshSession(), init?.signal);
    if (result === "ok") {
      const retried = await original(input, init);
      // Fresh token still rejected: the session is genuinely invalid.
      if (retried.status === 401) sessionExpiredResponses.add(retried);
      return retried;
    }
    if (result === "expired") sessionExpiredResponses.add(res);
    return res;
  };
}
