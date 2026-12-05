import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  ArrowUpRight,
  Info,
  RefreshCw,
  Truck,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNotifications, type AppNotification } from "@/hooks/useNotifications";
import { cn } from "@/lib/utils";
import { notificationTarget } from "./notificationTargets";

type Look = { icon: LucideIcon; chip: string };

const LOOKS: { match: RegExp; look: Look }[] = [
  { match: /REJECTED|EXPIRED|NOT_SCHEDULED|NO_COLLECTION|NOT_ASSIGNED/, look: { icon: XCircle, chip: "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400" } },
  { match: /BREAKDOWN|DELAY|ESCALAT|REMINDER/, look: { icon: AlertTriangle, chip: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" } },
  { match: /APPROVED|AVAILABLE|EXTRA_COLLECTION_ASSIGNED/, look: { icon: CheckCircle2, chip: "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300" } },
  { match: /TEAM/, look: { icon: Users, chip: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300" } },
  { match: /VEHICLE|RETRIP|EXTRA_COLLECTION|STOP_REASSIGNED/, look: { icon: Truck, chip: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300" } },
];
const DEFAULT_LOOK: Look = { icon: Info, chip: "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300" };
const lookFor = (type: string) => LOOKS.find((entry) => entry.match.test(type))?.look ?? DEFAULT_LOOK;

const DAY = 86_400_000;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function useRelativeTime() {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const rtf = new Intl.RelativeTimeFormat(i18n.language || "en", { numeric: "auto" });
    return (iso: string) => {
      const diff = (new Date(iso).getTime() - Date.now()) / 1000;
      const abs = Math.abs(diff);
      if (abs < 60) return rtf.format(Math.round(diff), "second");
      if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
      if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
      return rtf.format(Math.round(diff / 86400), "day");
    };
  }, [i18n.language]);
}

export function NotificationBell({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { items, unread, loading, unavailable, load, markRead, markAllRead } = useNotifications();
  const relative = useRelativeTime();
  const navigate = useNavigate();

  // Click: mark read, then open the related page (when the user may view it).
  const openItem = (item: AppNotification, path?: string) => {
    if (!item.is_read) void markRead(item.unique_id);
    if (!path) return;
    setOpen(false);
    navigate(path);
  };

  const groups = useMemo(() => {
    const today = startOfDay(new Date());
    const buckets: { label: string; items: AppNotification[] }[] = [
      { label: t("common.ui_kit.today"), items: [] },
      { label: t("common.ui_kit.yesterday"), items: [] },
      { label: t("common.ui_kit.earlier"), items: [] },
    ];
    items.forEach((item) => {
      const day = startOfDay(new Date(item.created_at));
      const bucket = day >= today ? 0 : day >= today - DAY ? 1 : 2;
      buckets[bucket].items.push(item);
    });
    return buckets.filter((bucket) => bucket.items.length > 0);
  }, [items, t]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            unread > 0
              ? `${t("common.ui_kit.notifications")} (${t("common.ui_kit.unread_count", { count: unread })})`
              : t("common.ui_kit.notifications")
          }
          className={cn(
            "relative grid h-8 w-8 place-items-center rounded-lg text-gray-600 transition-[transform,background-color] hover:bg-white/80 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-gray-200 dark:hover:bg-white/[0.06]",
            className,
          )}
        >
          <Bell className="h-4 w-4" aria-hidden />
          <AnimatePresence>
            {unread > 0 ? (
              <motion.span
                key="badge"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                transition={{ type: "spring", stiffness: 500, damping: 25 }}
                className="absolute -right-1 -top-1 grid h-[17px] min-w-[17px] place-items-center rounded-full border-2 border-white bg-red-600 px-1 text-[9.5px] font-bold leading-none text-white dark:border-gray-900"
              >
                {unread > 99 ? "99+" : unread}
              </motion.span>
            ) : null}
          </AnimatePresence>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={10}
        collisionPadding={12}
        className="flex max-h-[70vh] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl shadow-[0_24px_48px_-12px_rgba(15,23,42,0.22)]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold">{t("common.ui_kit.notifications")}</p>
            {unread > 0 ? (
              <p className="text-[11px] text-gray-500">{t("common.ui_kit.unread_count", { count: unread })}</p>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void load()}
              aria-label="refresh"
              className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} aria-hidden />
            </button>
            {/* Always shown; greyed out once everything is read. */}
            <button
              type="button"
              onClick={() => void markAllRead()}
              disabled={unread === 0}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-bold text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent dark:text-green-300 dark:hover:bg-green-500/10 dark:disabled:text-gray-500"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden />
              {t("common.ui_kit.mark_all_read")}
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {unavailable && items.length === 0 ? (
            <EmptyState icon={BellOff} text={t("common.ui_kit.notifications_unavailable")} />
          ) : loading && items.length === 0 ? (
            <div className="space-y-2 p-2">
              {[0, 1, 2].map((key) => (
                <div key={key} className="h-12 animate-pulse rounded-lg bg-gray-100 dark:bg-white/5" />
              ))}
            </div>
          ) : groups.length === 0 ? (
            <EmptyState icon={CheckCircle2} text={t("common.ui_kit.no_notifications")} />
          ) : (
            groups.map((group) => (
              <div key={group.label} className="mb-1">
                <p className="px-2.5 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-[0.08em] text-gray-400">
                  {group.label}
                </p>
                {group.items.map((item, index) => {
                  const look = lookFor(item.notification_type);
                  const Icon = look.icon;
                  const target = notificationTarget(item.notification_type, item.data);
                  const pageName = target ? t(target.nameKey) : "";
                  return (
                    <motion.div
                      key={item.unique_id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.03 }}
                      className="relative flex w-full gap-2.5 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-gray-100 dark:hover:bg-white/5"
                    >
                      {!item.is_read ? (
                        <span className="iwms-blink absolute left-0.5 top-[22px] h-1.5 w-1.5 rounded-full bg-indigo-500" aria-hidden />
                      ) : null}
                      <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", look.chip)}>
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "text-[12.5px] leading-snug",
                            target && "pr-7",
                            item.is_read ? "font-medium text-gray-600 dark:text-gray-400" : "font-semibold text-gray-900 dark:text-gray-50",
                          )}
                        >
                          {item.title}
                        </p>
                        {item.message ? (
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] text-gray-500">{item.message}</p>
                        ) : null}
                        <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px]">
                          <span className="text-gray-400">{relative(item.created_at)}</span>
                          {item.is_read ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-green-700 dark:text-green-300">
                              <CheckCheck className="h-3.5 w-3.5" aria-hidden />
                              {t("common.ui_kit.read")}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void markRead(item.unique_id)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-indigo-600 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden />
                              {t("common.ui_kit.mark_read")}
                            </button>
                          )}
                        </div>
                      </div>
                      {target ? (
                        <button
                          type="button"
                          onClick={() => openItem(item, target.path)}
                          title={`${t("common.ui_kit.open_page")} ${pageName}`}
                          aria-label={`${t("common.ui_kit.open_page")} ${pageName}`}
                          className="absolute right-2 top-2 grid h-7 w-7 cursor-pointer place-items-center rounded-md text-gray-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
                        >
                          <ArrowUpRight className="h-4 w-4" aria-hidden />
                        </button>
                      ) : null}
                    </motion.div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function EmptyState({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-full bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <p className="text-[12.5px] font-medium text-gray-500">{text}</p>
    </div>
  );
}

export default NotificationBell;
