"use client";

import type { InferResponseType } from "hono/client";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { authClient } from "@/lib/auth-client";

type NotificationListResponse = InferResponseType<
  typeof apiClient.notification.$get,
  200
>;
type NotificationItem = NotificationListResponse["notifications"][number];

type NotificationsContextValue = {
  notifications: NotificationItem[];
  unreadCount: number;
  isLoaded: boolean;
  markRead: (id: string) => void;
  markAllRead: () => void;
  /** Browser (OS) notification permission; "unsupported" without the API. */
  browserPermission: NotificationPermission | "unsupported";
  enableBrowserNotifications: () => Promise<void>;
};

const NotificationsContext = createContext<NotificationsContextValue | null>(
  null,
);
/** How often to check while the tab is visible / in the background. */
const POLL_VISIBLE_MS = 20_000;
const POLL_HIDDEN_MS = 60_000;

function currentPermission(): NotificationPermission | "unsupported" {
  return typeof window !== "undefined" && "Notification" in window
    ? Notification.permission
    : "unsupported";
}

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session, isPending: isSessionPending } =
    authClient.useSession();
  const userId = session?.user?.id ?? null;
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const router = useRouter();
  // Ids already shown; null until the first load so old items don't pop up.
  const seenIds = useRef<Set<string> | null>(null);

  useEffect(() => setBrowserPermission(currentPermission()), []);

  const announce = useCallback(
    (item: NotificationItem) => {
      const open = () => {
        if (item.link) router.push(item.link as never);
      };
      if (
        document.visibilityState === "hidden" &&
        currentPermission() === "granted"
      ) {
        const shown = new Notification(item.title, {
          body: item.body ?? undefined,
          icon: "/favicon.ico",
          tag: item.id,
        });
        shown.onclick = () => {
          window.focus();
          open();
          shown.close();
        };
        return;
      }
      toast(item.title, {
        description: item.body ?? undefined,
        action: item.link ? { label: "Open", onClick: open } : undefined,
      });
    },
    [router],
  );

  const loadNotifications = useCallback(async () => {
    try {
      const response = await apiClient.notification.$get();
      const { payload } =
        await readApiResponse<NotificationListResponse>(response);

      if (response.ok && payload) {
        const fresh = payload.notifications.filter(
          (item) =>
            !item.readAt && seenIds.current && !seenIds.current.has(item.id),
        );
        seenIds.current = new Set(payload.notifications.map((item) => item.id));
        // Oldest first, and at most three so a backlog doesn't flood.
        for (const item of fresh.slice(0, 3).reverse()) announce(item);
        setNotifications(payload.notifications);
        setUnreadCount(payload.unreadCount);
      }
    } catch {
      // Notifications are non-critical; keep whatever was last loaded.
    } finally {
      setIsLoaded(true);
    }
  }, [announce]);

  useEffect(() => {
    if (isSessionPending) {
      return;
    }

    if (!userId) {
      seenIds.current = null;
      setNotifications([]);
      setUnreadCount(0);
      setIsLoaded(true);
      return;
    }

    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(
        async () => {
          await loadNotifications();
          schedule();
        },
        document.visibilityState === "visible"
          ? POLL_VISIBLE_MS
          : POLL_HIDDEN_MS,
      );
    };
    // Coming back to the tab refreshes straight away.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void loadNotifications();
      schedule();
    };

    void loadNotifications();
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, isSessionPending, loadNotifications]);

  const enableBrowserNotifications = useCallback(async () => {
    if (currentPermission() === "unsupported") return;
    setBrowserPermission(await Notification.requestPermission());
  }, []);

  const markRead = useCallback((id: string) => {
    setNotifications((current) => {
      const target = current.find((item) => item.id === id);

      if (!target || target.readAt) {
        return current;
      }

      setUnreadCount((count) => Math.max(0, count - 1));

      return current.map((item) =>
        item.id === id ? { ...item, readAt: new Date().toISOString() } : item,
      );
    });

    void apiClient.notification[":id"].read.$post({ param: { id } });
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((current) =>
      current.map((item) =>
        item.readAt ? item : { ...item, readAt: new Date().toISOString() },
      ),
    );
    setUnreadCount(0);

    void apiClient.notification["read-all"].$post();
  }, []);

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        unreadCount,
        isLoaded,
        markRead,
        markAllRead,
        browserPermission,
        enableBrowserNotifications,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);

  if (!context) {
    throw new Error(
      "useNotifications must be used within a NotificationsProvider.",
    );
  }

  return context;
}
