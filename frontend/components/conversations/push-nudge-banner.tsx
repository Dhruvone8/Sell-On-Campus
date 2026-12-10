"use client";

import * as React from "react";
import { Bell, Loader2, X } from "lucide-react";
import { usePushNotifications } from "@/lib/hooks/use-push-notifications";
import { cn } from "@/lib/utils";

const DISMISS_STORAGE_KEY = "soc_chat_push_nudge_dismissed_at";
const DISMISS_COOLDOWN_MS = 2 * 24 * 60 * 60 * 1000; // 2 days
const DISMISS_SYNC_EVENT = "soc:push-nudge-dismissed";

function readDismissedSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt)) return false;
    return Date.now() - dismissedAt < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function subscribeToDismiss(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === DISMISS_STORAGE_KEY) {
      onStoreChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(DISMISS_SYNC_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(DISMISS_SYNC_EVENT, onStoreChange);
  };
}

export interface PushNudgeBannerProps {
  otherUserName?: string;
  className?: string;
}

export function PushNudgeBanner({ otherUserName, className }: PushNudgeBannerProps) {
  const {
    isSupported,
    isChecking,
    isSubscribed,
    permission,
    isLoading,
    subscribe,
  } = usePushNotifications();

  const isCooldownDismissed = React.useSyncExternalStore(
    subscribeToDismiss,
    readDismissedSnapshot,
    () => false
  );
  const [fallbackDismissed, setFallbackDismissed] = React.useState(false);

  if (
    !isSupported ||
    isChecking ||
    isSubscribed ||
    permission === "denied" ||
    isCooldownDismissed ||
    fallbackDismissed
  ) {
    return null;
  }

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
      window.dispatchEvent(new Event(DISMISS_SYNC_EVENT));
    } catch {
      setFallbackDismissed(true);
    }
  };

  const firstName = otherUserName?.trim().split(/\s+/)[0];
  const promptText = firstName
    ? `Get instant alerts when ${firstName} replies`
    : "Get instant alerts when the seller replies";

  return (
    <div
      className={cn(
        "px-3 sm:px-4 py-2 bg-brand-50/75 border-t border-brand-200/70 flex items-center justify-between gap-2.5 shrink-0 animate-in fade-in-20 duration-150",
        className
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-6 h-6 rounded-lg bg-brand-100/90 text-brand-600 flex items-center justify-center shrink-0">
          <Bell className="w-3.5 h-3.5" />
        </span>
        <p className="text-xs font-medium text-charcoal-800 truncate">
          {promptText}
        </p>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => void subscribe()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 active:scale-95 text-white text-[11px] font-bold transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Enabling...</span>
            </>
          ) : (
            <span>Enable</span>
          )}
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          disabled={isLoading}
          aria-label="Dismiss notification prompt"
          title="Remind me in 2 days"
          className="p-1 rounded-md text-charcoal-400 hover:text-charcoal-700 hover:bg-white/80 transition-colors cursor-pointer disabled:opacity-40"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
