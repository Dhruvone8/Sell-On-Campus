"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { UserProfile } from "./types";
import { API_URL } from "./constants";
import { queryKeys } from "./query-keys";
import { useAuthStore } from "./stores/auth.store";
import { useInboxStore } from "./stores/inbox.store";
import { deleteSubscriptionFromServer } from "./push";
import { installAuthFetch, isSessionExpiredResponse, SESSION_EXPIRED_EVENT } from "./auth-fetch";

type AuthCheckStatus = "authed" | "unauthed" | "unknown";

// Patch window.fetch before any component can fire a request (client only).
installAuthFetch();

/** Fired after the tab returns from a long background period and the session was re-validated. */
export const SESSION_RESUMED_EVENT = "soc:session-resumed";
/** Minimum time hidden before we re-validate (access tokens last 15 min; sockets die when frozen). */
const RESUME_AFTER_HIDDEN_MS = 30_000;

export const authSyncChannel =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("soc_auth_sync")
    : null;

interface AuthContextType {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  // Kept for backward-compatibility; prefer useInboxStore() in new code
  unreadMessagesCount: number;
  setUnreadMessagesCount: React.Dispatch<React.SetStateAction<number>>;
  unreadNotificationsCount: number;
  setUnreadNotificationsCount: React.Dispatch<React.SetStateAction<number>>;
  checkAuth: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  // ── Zustand store setters ──────────────────────────────────────────────
  const setAuthUser = useAuthStore((s) => s.setUser);
  const setAuthIsAuthenticated = useAuthStore((s) => s.setIsAuthenticated);
  const setAuthIsLoading = useAuthStore((s) => s.setIsLoading);
  const resetAuth = useAuthStore((s) => s.reset);
  const bumpSessionGeneration = useAuthStore((s) => s.bumpSessionGeneration);

  const storeUnreadMessages = useInboxStore((s) => s.unreadMessagesCount);
  const storeSetUnreadMessages = useInboxStore((s) => s.setUnreadMessagesCount);
  const storeUnreadNotifications = useInboxStore((s) => s.unreadNotificationsCount);
  const storeSetUnreadNotifications = useInboxStore((s) => s.setUnreadNotificationsCount);
  const resetInbox = useInboxStore((s) => s.reset);

  // ── Local React state (mirrors store; keeps context interface stable) ──
  const [user, setUser] = React.useState<UserProfile | null>(null);
  const [isAuthenticated, setIsAuthenticated] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(true);

  // Sync local state up to the auth store so any component reading the store
  // stays up to date without subscribing to the context.
  React.useEffect(() => { setAuthUser(user); }, [user, setAuthUser]);
  React.useEffect(() => { setAuthIsAuthenticated(isAuthenticated); }, [isAuthenticated, setAuthIsAuthenticated]);
  React.useEffect(() => { setAuthIsLoading(isLoading); }, [isLoading, setAuthIsLoading]);

  // ── Badge-count wrappers that keep both context and store in sync ──────
  const setUnreadMessagesCount: React.Dispatch<React.SetStateAction<number>> =
    React.useCallback(
      (value) => storeSetUnreadMessages(value as number | ((prev: number) => number)),
      [storeSetUnreadMessages]
    );

  const setUnreadNotificationsCount: React.Dispatch<React.SetStateAction<number>> =
    React.useCallback(
      (value) => storeSetUnreadNotifications(value as number | ((prev: number) => number)),
      [storeSetUnreadNotifications]
    );

  const verifyAndRefreshAuth = React.useCallback(
    async (): Promise<{
      /**
       * "authed"   – session confirmed
       * "unauthed" – server definitively rejected the session (refresh token invalid / account blocked)
       * "unknown"  – inconclusive (offline, 5xx, refresh hiccup): callers must keep the current auth state
       */
      status: AuthCheckStatus;
      user: UserProfile | null;
      unreadMessages: number;
      unreadNotifications: number;
    }> => {
      const unknown = { status: "unknown" as const, user: null, unreadMessages: 0, unreadNotifications: 0 };
      const unauthed = { status: "unauthed" as const, user: null, unreadMessages: 0, unreadNotifications: 0 };
      try {
        // An expired access token is refreshed + retried transparently by the fetch wrapper (auth-fetch.ts).
        const userRes = await fetch(`${API_URL}/api/users/me`, {
          method: "GET",
          credentials: "include",
        });

        if (userRes.ok) {
          const userData = await userRes.json();
          const currentUser: UserProfile = userData.user;

          let totalUnreadMessages = 0;
          let totalUnreadNotifications = 0;

          try {
            const [convRes, notifRes] = await Promise.all([
              fetch(`${API_URL}/api/conversations?limit=20`, {
                method: "GET",
                credentials: "include",
              }).catch(() => null),
              fetch(`${API_URL}/api/notifications?limit=30`, {
                method: "GET",
                credentials: "include",
              }).catch(() => null),
            ]);

            if (convRes && convRes.ok) {
              const data = await convRes.json();
              if (Array.isArray(data.conversations)) {
                totalUnreadMessages = data.conversations.reduce(
                  (acc: number, conv: { unreadCount?: number }) => acc + (conv.unreadCount || 0),
                  0
                );
              }
            }

            if (notifRes && notifRes.ok) {
              const notifData = await notifRes.json();
              if (Array.isArray(notifData.notifications)) {
                totalUnreadNotifications = notifData.notifications.filter(
                  (n: { isRead: boolean }) => !n.isRead
                ).length;
              }
            }
          } catch {
            // Non-blocking parallel counts error
          }

          return {
            status: "authed" as const,
            user: currentUser,
            unreadMessages: totalUnreadMessages,
            unreadNotifications: totalUnreadNotifications,
          };
        }

        // Only a confirmed rejection counts as logged out. A 401 that the wrapper could not
        // resolve because refresh failed transiently (network/5xx) is inconclusive.
        if (userRes.status === 403 || (userRes.status === 401 && isSessionExpiredResponse(userRes))) {
          return unauthed;
        }
        return unknown;
      } catch {
        return unknown;
      }
    },
    []
  );

  /** Clear user-scoped state after the server has confirmed the session is over. */
  const markLoggedOut = React.useCallback(() => {
    setIsAuthenticated(false);
    setUser(null);
    setUnreadMessagesCount(0);
    setUnreadNotificationsCount(0);
    queryClient.removeQueries({ queryKey: queryKeys.users.all });
    queryClient.removeQueries({ queryKey: queryKeys.listings.mineAll() });
  }, [setUnreadMessagesCount, setUnreadNotificationsCount, queryClient]);

  /** Re-validates the session and syncs state. Inconclusive results never change auth state. */
  const syncAuth = React.useCallback(async (): Promise<AuthCheckStatus> => {
    const genBefore = useAuthStore.getState().sessionGeneration;
    try {
      const { status, user: authedUser, unreadMessages, unreadNotifications } = await verifyAndRefreshAuth();
      if (useAuthStore.getState().sessionGeneration !== genBefore) {
        return "unknown";
      }
      if (status === "authed" && authedUser) {
        setIsAuthenticated(true);
        setUser(authedUser);
        setUnreadMessagesCount(unreadMessages);
        setUnreadNotificationsCount(unreadNotifications);
        queryClient.setQueryData(queryKeys.users.me(), authedUser);
      } else if (status === "unauthed") {
        markLoggedOut();
      }
      return status;
    } finally {
      setIsLoading(false);
    }
  }, [verifyAndRefreshAuth, markLoggedOut, setUnreadMessagesCount, setUnreadNotificationsCount, queryClient]);

  const checkAuth = React.useCallback(async () => {
    await syncAuth();
  }, [syncAuth]);

  const logout = React.useCallback(async () => {
    // 1. Immediately bump session generation and notify other tabs so in-flight
    // push subscriptions or fetches in any tab are immediately invalidated.
    bumpSessionGeneration();
    try {
      authSyncChannel?.postMessage({ type: "LOGOUT_START" });
    } catch {
      // ignore channel broadcast errors
    }

    let activeEndpoint: string | null = null;

    // 2. Bound cleanup of push subscription before clearing auth cookies
    try {
      if (typeof window !== "undefined" && "serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          activeEndpoint = subscription.endpoint;

          // Attempt authenticated backend deletion with a 3-second deadline
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3000);
            await deleteSubscriptionFromServer(activeEndpoint, { signal: controller.signal });
            clearTimeout(timeoutId);
          } catch {
            // Non-blocking: proceed even if backend delete timed out or failed
          }

          // Unsubscribe browser locally independently
          try {
            await subscription.unsubscribe();
          } catch {
            // ignore local unsubscribe error
          }
        }
      }
    } catch (err) {
      console.warn("[Auth] Failed to clean up push subscription on logout:", err);
    }

    try {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ endpoint: activeEndpoint }),
      });
    } catch {
      // Ignore network errors on logout
    } finally {
      setIsAuthenticated(false);
      setUser(null);
      setUnreadMessagesCount(0);
      setUnreadNotificationsCount(0);
      resetAuth();
      resetInbox();
      void queryClient.cancelQueries();
      queryClient.clear();
      router.push("/login");
      router.refresh();
    }
  }, [router, setUnreadMessagesCount, setUnreadNotificationsCount, resetAuth, resetInbox, bumpSessionGeneration, queryClient]);

  React.useEffect(() => {
    let isMounted = true;

    async function initializeAuth() {
      const genBefore = useAuthStore.getState().sessionGeneration;
      const { status, user: authedUser, unreadMessages, unreadNotifications } = await verifyAndRefreshAuth();
      if (!isMounted) return;
      if (useAuthStore.getState().sessionGeneration !== genBefore) {
        setIsLoading(false);
        return;
      }
      // First load: there is no prior state to preserve, so anything but "authed" means signed out.
      const authed = status === "authed" && authedUser !== null;
      setIsAuthenticated(authed);
      setUser(authedUser);
      setUnreadMessagesCount(unreadMessages);
      setUnreadNotificationsCount(unreadNotifications);
      if (authed && authedUser) {
        queryClient.setQueryData(queryKeys.users.me(), authedUser);
      }
      setIsLoading(false);
    }

    initializeAuth();

    return () => {
      isMounted = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verifyAndRefreshAuth]);

  // ── Resume handling (mobile: backgrounded tabs, frozen pages, bfcache) ──
  // Keep latest values in refs so the listeners are registered exactly once.
  const isAuthenticatedRef = React.useRef(isAuthenticated);
  React.useEffect(() => { isAuthenticatedRef.current = isAuthenticated; }, [isAuthenticated]);
  const syncAuthRef = React.useRef(syncAuth);
  React.useEffect(() => { syncAuthRef.current = syncAuth; }, [syncAuth]);
  const markLoggedOutRef = React.useRef(markLoggedOut);
  React.useEffect(() => { markLoggedOutRef.current = markLoggedOut; }, [markLoggedOut]);

  React.useEffect(() => {
    let hiddenAt: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    let resuming = false;

    const resume = async (force: boolean) => {
      const hiddenFor = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (resuming || !isAuthenticatedRef.current) return;
      if (!force && hiddenFor < RESUME_AFTER_HIDDEN_MS) return;

      resuming = true;
      try {
        // Re-validate (the fetch wrapper refreshes an expired access token) and re-sync user + badges.
        // An inconclusive result (offline, 5xx, refresh hiccup) leaves auth state untouched, so a later
        // `online` / visibility event can retry. Only a confirmed rejection logs the user out.
        const status = await syncAuthRef.current();
        if (status === "authed") {
          // Cached query data may be stale or have failed with 401 while we were away.
          void queryClient.invalidateQueries();
          window.dispatchEvent(new Event(SESSION_RESUMED_EVENT));
        }
      } finally {
        resuming = false;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else {
        void resume(false);
      }
    };
    // bfcache restore: JS state is stale and no remount happens.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void resume(true);
    };
    const onOnline = () => void resume(true);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
    };
  }, [queryClient]);

  // Refresh token is dead/revoked (server answered 401/403 to /auth/refresh): drop to a logged-out UI
  // instead of showing "unauthorized" everywhere. No re-check needed, the rejection is already confirmed.
  React.useEffect(() => {
    const onExpired = () => {
      if (isAuthenticatedRef.current) markLoggedOutRef.current();
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isLoading,
        unreadMessagesCount: storeUnreadMessages,
        setUnreadMessagesCount,
        unreadNotificationsCount: storeUnreadNotifications,
        setUnreadNotificationsCount,
        checkAuth,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
