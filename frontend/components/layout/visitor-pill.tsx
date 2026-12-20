"use client";

import * as React from "react";
import { API_URL } from "@/lib/constants";

function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem("soc_visitor_id");
    if (!id || id.length < 8) {
      id = "vis_" + Math.random().toString(36).substring(2, 11) + Date.now().toString(36);
      localStorage.setItem("soc_visitor_id", id);
    }
    return id;
  } catch {
    return "";
  }
}

function hasRecordedSession(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return sessionStorage.getItem("soc_visit_recorded") === "1";
  } catch {
    // If storage is unavailable / denied by policy, route to GET-only path
    return true;
  }
}

function markSessionRecorded(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem("soc_visit_recorded", "1");
  } catch {
    // Gracefully ignore storage write failures
  }
}

const VISITOR_COUNT_CACHE_KEY = "soc_visitor_count";

function readCachedVisitorCount(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(VISITOR_COUNT_CACHE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedVisitorCount(count: number): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(VISITOR_COUNT_CACHE_KEY, String(count));
  } catch {
    // Gracefully ignore storage write failures
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function VisitorPill() {
  const [visitorCount, setVisitorCount] = React.useState<number | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    const cached = readCachedVisitorCount();
    const seedFrame =
      cached !== null
        ? requestAnimationFrame(() => {
            if (!controller.signal.aborted) {
              setVisitorCount((prev) => (prev === null ? cached : prev));
            }
          })
        : null;

    async function fetchCount(url: string, init?: RequestInit): Promise<number | "retry" | "stop"> {
      try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.totalVisitors === "number") {
            return data.totalVisitors;
          }
          return "stop";
        }
        return res.status >= 500 ? "retry" : "stop";
      } catch {
        return controller.signal.aborted ? "stop" : "retry";
      }
    }

    async function recordOrFetchVisit() {
      const visitorId = getOrCreateVisitorId();
      const shouldRecordVisit = !hasRecordedSession() && Boolean(visitorId);
      const maxAttempts = 3;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (controller.signal.aborted) return;

        if (shouldRecordVisit) {
          const postResult = await fetchCount(`${API_URL}/api/stats/visit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ visitorId }),
          });
          if (typeof postResult === "number") {
            if (!controller.signal.aborted) {
              setVisitorCount(postResult);
              writeCachedVisitorCount(postResult);
              markSessionRecorded();
            }
            return;
          }
          if (postResult === "stop") {
            // Non-5xx HTTP error on POST: break to read-only GET fallback
            break;
          }
        } else {
          const getResult = await fetchCount(`${API_URL}/api/stats/visitors`);
          if (typeof getResult === "number") {
            if (!controller.signal.aborted) {
              setVisitorCount(getResult);
              writeCachedVisitorCount(getResult);
            }
            return;
          }
          if (getResult === "stop") return;
        }

        if (attempt < maxAttempts - 1) {
          const ok = await sleep(2000 * 2 ** attempt, controller.signal);
          if (!ok) return;
        }
      }

      // If POST failed (non-5xx or all retries exhausted), fall back to read-only GET (can serve Redis-cached count)
      if (shouldRecordVisit && !controller.signal.aborted) {
        const getResult = await fetchCount(`${API_URL}/api/stats/visitors`);
        if (typeof getResult === "number" && !controller.signal.aborted) {
          setVisitorCount(getResult);
          writeCachedVisitorCount(getResult);
        }
      }
    }

    void recordOrFetchVisit();

    return () => {
      if (seedFrame !== null) cancelAnimationFrame(seedFrame);
      controller.abort();
    };
  }, []);

  return (
    <div
      className="inline-flex items-center gap-1.5 px-2 sm:px-3 h-8 sm:h-9 rounded-xl bg-charcoal-50/70 border border-charcoal-200/80 text-charcoal-700 select-none shrink-0 transition-colors"
      title={visitorCount !== null ? `${visitorCount.toLocaleString()} unique visitors` : "Live visitors"}
      aria-label="Unique visitor counter"
    >
      <span className="relative flex h-2 w-2 shrink-0">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
      </span>

      {visitorCount !== null ? (
        <div className="flex items-center gap-1 leading-none text-xs sm:text-sm">
          <span className="font-bold text-charcoal-900 font-jakarta tracking-tight">
            {visitorCount.toLocaleString()}
          </span>
          <span className="hidden lg:inline text-charcoal-500 font-medium">
            visitors
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-1 leading-none text-xs sm:text-sm">
          <span className="inline-block w-4 sm:w-8 h-3 bg-charcoal-200/60 rounded animate-pulse" />
          <span className="hidden lg:inline text-charcoal-400 font-medium">
            visitors
          </span>
        </div>
      )}
    </div>
  );
}

