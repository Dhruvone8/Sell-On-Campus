import { create } from "zustand";
import { devtools } from "zustand/middleware";
import toast from "react-hot-toast";
import type { NotificationData } from "@/components/notifications/notification-item";
import { API_URL } from "@/lib/constants";
import { fetchApiJson } from "@/lib/query-client";
import { useAuthStore } from "./auth.store";
import { useInboxStore } from "./inbox.store";

type NotificationPage = {
  notifications: NotificationData[];
  totalUnread: number;
  pagination: { nextCursor: string | null; hasMore: boolean };
};

type View = "recent" | "page" | "more";

const initialState = {
  notifications: [] as NotificationData[],
  nextCursor: null as string | null,
  isLoading: false,
  isLoadingMore: false,
  isLoadingRecent: false,
  isMarkingAll: false,
};

interface Actions {
  load: (view: View) => Promise<void>;
  receive: (notification: NotificationData) => void;
  markRead: (id?: string) => Promise<void>;
  reset: () => void;
}

export const useNotificationsStore = create<typeof initialState & Actions>()(
  devtools((set, get) => {
    const pending = new Set<string>();
    const arrivedDuringMarkAll = new Set<string>();
    let revision = 0;

    return {
      ...initialState,

      load: async (view) => {
        const flag = view === "more" ? "isLoadingMore" : view === "page" ? "isLoading" : "isLoadingRecent";
        const cursor = view === "more" ? get().nextCursor : null;
        if (get()[flag] || (view === "more" && !cursor)) return;
        const gen = useAuthStore.getState().sessionGeneration;
        const before = get().notifications;
        const version = revision;
        const params = new URLSearchParams({ limit: view === "recent" ? "8" : "25" });
        if (cursor) params.set("cursor", cursor);
        set({ [flag]: true });
        try {
          const data = await fetchApiJson<NotificationPage>(`${API_URL}/api/notifications?${params}`);
          if (gen !== useAuthStore.getState().sessionGeneration) return;
          const existing = get().notifications;
          let rows = data.notifications;
          // Preserve reads and live arrivals that happened after the request started.
          if (version !== revision) {
            const read = new Set(existing.filter(n => n.isRead).map(n => n.id));
            rows = rows.map(n => read.has(n.id) ? { ...n, isRead: true } : n);
            if (!cursor) {
              const known = new Set([...before, ...rows].map(n => n.id));
              rows = [...existing.filter(n => !known.has(n.id)), ...rows];
            }
          }
          if (view === "recent") {
            // Refresh the bell without dropping older pages or moving their cursor.
            const ids = new Set(rows.map(n => n.id));
            set({ notifications: [...rows, ...existing.filter(n => !ids.has(n.id))] });
          } else {
            const ids = new Set(existing.map(n => n.id));
            set({
              notifications: cursor ? [...existing, ...rows.filter(n => !ids.has(n.id))] : rows,
              nextCursor: data.pagination.hasMore ? data.pagination.nextCursor : null,
            });
          }
          if (version === revision) useInboxStore.getState().setUnreadNotificationsCount(data.totalUnread);
        } catch {
          if (gen === useAuthStore.getState().sessionGeneration) toast.error("Couldn’t load notifications.");
        } finally {
          if (gen === useAuthStore.getState().sessionGeneration) set({ [flag]: false });
        }
      },

      receive: (notification) => {
        if (!notification?.id || get().notifications.some(n => n.id === notification.id)) return;
        revision++;
        if (get().isMarkingAll && !notification.isRead) arrivedDuringMarkAll.add(notification.id);
        set({ notifications: [notification, ...get().notifications] });
        if (!notification.isRead) useInboxStore.getState().setUnreadNotificationsCount(n => n + 1);
      },

      markRead: async (id) => {
        if (get().isMarkingAll) return;
        if (id && (pending.has(id) || !get().notifications.some(n => n.id === id && !n.isRead))) return;
        const gen = useAuthStore.getState().sessionGeneration;
        if (id) pending.add(id);
        else set({ isMarkingAll: true });
        try {
          const path = id ? `${encodeURIComponent(id)}/read` : "read-all";
          await fetchApiJson(`${API_URL}/api/notifications/${path}`, { method: "PATCH" });
          if (gen !== useAuthStore.getState().sessionGeneration) return;
          const current = get().notifications;
          if (id && current.some(n => n.id === id && n.isRead)) return;
          revision++;
          set({ notifications: current.map(n =>
            (id ? n.id === id : !arrivedDuringMarkAll.has(n.id)) ? { ...n, isRead: true } : n
          ) });
          useInboxStore.getState().setUnreadNotificationsCount(count =>
            id ? Math.max(0, count - 1) : arrivedDuringMarkAll.size
          );
          if (!id && arrivedDuringMarkAll.size) void get().load("recent");
        } catch {
          if (gen === useAuthStore.getState().sessionGeneration) {
            toast.error("Couldn’t mark notifications as read. Please try again.");
          }
        } finally {
          if (gen === useAuthStore.getState().sessionGeneration) {
            if (id) pending.delete(id);
            else {
              arrivedDuringMarkAll.clear();
              set({ isMarkingAll: false });
            }
          }
        }
      },

      reset: () => {
        pending.clear();
        arrivedDuringMarkAll.clear();
        revision++;
        set(initialState);
      },
    };
  }, { name: "NotificationsStore" })
);
