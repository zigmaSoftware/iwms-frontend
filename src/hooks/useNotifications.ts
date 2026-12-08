import { useCallback, useEffect, useRef, useState } from "react";

import { adminApi } from "@/helpers/admin/registry";

export type AppNotification = {
  unique_id: string;
  notification_type: string;
  notification_type_display?: string;
  title: string;
  message?: string | null;
  data?: Record<string, unknown>;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
};

const POLL_MS = 60_000;
// Background calls: never trigger the global "saving" overlay.
const SILENT = { silent: true };
const PAGE_SIZE = 20;

const toList = (value: unknown): AppNotification[] => {
  if (Array.isArray(value)) return value as AppNotification[];
  const results = (value as { results?: unknown } | null)?.results;
  return Array.isArray(results) ? (results as AppNotification[]) : [];
};

/**
 * Feed for the header NotificationBell, backed by the existing
 * `schedule-operations/staff-notifications` endpoint (list, unread-count,
 * read, mark-all-read). The backend scopes it to the logged-in staff login;
 * accounts without a staff link get an empty list, which the bell shows as
 * "all caught up". If the endpoint errors, polling stops and the panel says
 * notifications are unavailable.
 */
export function useNotifications() {
  const api = adminApi.staffNotifications;
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const stopped = useRef(false);

  const refreshCount = useCallback(async () => {
    if (stopped.current) return;
    try {
      const data = await api.action<{ unread_count?: number }>("unread-count", undefined, SILENT);
      setUnread(Number(data?.unread_count ?? 0));
    } catch {
      stopped.current = true;
      setUnavailable(true);
    }
  }, [api]);

  const load = useCallback(async () => {
    if (stopped.current) return;
    setLoading(true);
    try {
      const response = await api.readAllwithPaginated(1, PAGE_SIZE, { ...SILENT, params: { page_size: PAGE_SIZE } });
      const list = toList(response);
      setItems(list);
      setUnread(list.filter((item) => !item.is_read).length);
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    } finally {
      setLoading(false);
    }
  }, [api]);

  const markRead = useCallback(
    async (id: string) => {
      setItems((current) => current.map((item) => (item.unique_id === id ? { ...item, is_read: true } : item)));
      setUnread((count) => Math.max(0, count - 1));
      try {
        await api.action(`${id}/read`, {}, SILENT);
      } catch {
        void refreshCount();
      }
    },
    [api, refreshCount],
  );

  const markAllRead = useCallback(async () => {
    setItems((current) => current.map((item) => ({ ...item, is_read: true })));
    setUnread(0);
    try {
      await api.action("mark-all-read", {}, SILENT);
    } catch {
      void refreshCount();
    }
  }, [api, refreshCount]);

  useEffect(() => {
    void refreshCount();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshCount();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [refreshCount]);

  return { items, unread, loading, unavailable, load, markRead, markAllRead };
}
