import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCheck,
  CheckCircle2,
  Info,
  Truck,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { useNotifications } from "@/hooks/useNotifications";
import { complaintTicketApi } from "@/features/complaintTicketing/api";
import type { ComplaintTicket } from "@/features/complaintTicketing/types";
import { CHIP, statusTone, type Tone } from "./tones";
import { Card, Skeleton, mutedText } from "./ui";

const LOOKS: { match: RegExp; icon: LucideIcon; tone: Tone }[] = [
  { match: /REJECTED|EXPIRED|NOT_SCHEDULED|NO_COLLECTION/, icon: XCircle, tone: "red" },
  { match: /BREAKDOWN|DELAY|ESCALAT|REMINDER/, icon: AlertTriangle, tone: "amber" },
  { match: /APPROVED|AVAILABLE/, icon: CheckCircle2, tone: "success" },
  { match: /TEAM/, icon: Users, tone: "primary" },
  { match: /VEHICLE|RETRIP/, icon: Truck, tone: "primary" },
];
const lookFor = (type: string) => LOOKS.find((l) => l.match.test(type)) ?? { icon: Info, tone: "neutral" as Tone };

function useRelative() {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const rtf = new Intl.RelativeTimeFormat(i18n.language || "en", { numeric: "auto", style: "short" });
    return (iso?: string | null) => {
      if (!iso) return "";
      const diff = (new Date(iso).getTime() - Date.now()) / 1000;
      const abs = Math.abs(diff);
      if (abs < 60) return rtf.format(Math.round(diff), "second");
      if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
      if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
      return rtf.format(Math.round(diff / 86400), "day");
    };
  }, [i18n.language]);
}

/** Latest notifications for the signed-in staff login (same feed as the
 * header bell). */
export function NotificationsCard({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { items, unread, loading, unavailable, load, markRead, markAllRead } = useNotifications();
  const relative = useRelative();

  useEffect(() => {
    void load();
  }, [load]);

  const latest = items.slice(0, 6);

  return (
    <Card
      className={className}
      title={
        <span className="inline-flex items-center gap-2">
          {t("common.ui_kit.notifications", "Notifications")}
          {unread > 0 ? (
            <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-[18px] text-white">{unread > 99 ? "99+" : unread}</span>
          ) : null}
        </span>
      }
      icon={Bell}
      actions={
        unread > 0 ? (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-green-700 hover:bg-green-50 dark:text-green-300 dark:hover:bg-green-500/10"
          >
            <CheckCheck size={14} aria-hidden="true" />
            {t("admin.dashboards.new.mark_all_read", "Mark all read")}
          </button>
        ) : null
      }
    >
      {loading && !items.length ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      ) : unavailable ? (
        <Quiet icon={BellOff} text={t("common.ui_kit.notifications_unavailable", "Notifications are unavailable")} />
      ) : !latest.length ? (
        <Quiet icon={CheckCircle2} text={t("common.ui_kit.no_notifications", "You're all caught up")} />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {latest.map((item) => {
            const look = lookFor(item.notification_type);
            const Icon = look.icon;
            return (
              <li key={item.unique_id}>
                <button
                  type="button"
                  onClick={() => !item.is_read && void markRead(item.unique_id)}
                  className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--admin-surfaceMuted)]"
                >
                  <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg", CHIP[look.tone])}>
                    <Icon size={14} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[13px] text-[var(--admin-text)]", !item.is_read && "font-semibold")}>
                      {item.title}
                    </span>
                    {item.message ? <span className={cn("block truncate text-[12px]", mutedText)}>{item.message}</span> : null}
                  </span>
                  <span className={cn("flex shrink-0 items-center gap-1.5 text-[11px]", mutedText)}>
                    {relative(item.created_at)}
                    {!item.is_read ? <span className="h-2 w-2 rounded-full bg-green-600 dark:bg-green-400" aria-label={t("admin.dashboards.new.unread", "Unread")} /> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Quiet({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className={cn("flex h-full min-h-[140px] flex-col items-center justify-center gap-2 text-center text-[13px]", mutedText)}>
      <Icon size={22} aria-hidden="true" />
      {text}
    </div>
  );
}

const asTickets = (value: unknown): ComplaintTicket[] => {
  if (Array.isArray(value)) return value as ComplaintTicket[];
  const results = (value as { results?: unknown } | null)?.results;
  return Array.isArray(results) ? (results as ComplaintTicket[]) : [];
};

/** The newest few tickets, for the Complaints card. Hidden when the
 * endpoint refuses (no ticket permission) or returns nothing. */
export function RecentTickets({ companyId, projectId, refreshKey, limit = 3 }: { companyId?: string; projectId?: string; refreshKey: unknown; limit?: number }) {
  const { t } = useTranslation();
  const relative = useRelative();
  const [rows, setRows] = useState<ComplaintTicket[] | null>(null);

  useEffect(() => {
    let live = true;
    complaintTicketApi
      .readAllwithPaginated(1, limit, {
        silent: true,
        params: {
          ordering: "-created",
          ...(companyId ? { company_id: companyId } : {}),
          ...(projectId ? { project_id: projectId } : {}),
        },
      })
      .then((response: unknown) => live && setRows(asTickets(response).slice(0, limit)))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [companyId, projectId, refreshKey, limit]);

  if (rows === null) return <Skeleton className="h-16 w-full rounded-lg" />;
  if (!rows.length) return null;
  return (
    <div>
      <div className={cn("mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide", mutedText)}>
        {t("admin.dashboards.new.latest_tickets", "Latest tickets")}
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--admin-border)] p-0">
        {rows.map((ticket) => {
          const status = ticket.status_name || ticket.status_code || "";
          const overdue = typeof ticket.sla_time_remaining_seconds === "number" && ticket.sla_time_remaining_seconds < 0;
          return (
            <li key={ticket.unique_id} className="flex items-center gap-2 py-1.5 text-[12.5px]">
              <span className="shrink-0 font-semibold tabular-nums text-[var(--admin-text)]">{ticket.ticket_no ?? "—"}</span>
              <span className={cn("min-w-0 flex-1 truncate", mutedText)}>
                {ticket.category_name || ticket.title || ticket.customer_name || ""}
              </span>
              {overdue ? (
                <span className={cn("shrink-0 rounded-full px-2 text-[11px] font-medium leading-5", CHIP.red)}>
                  {t("admin.dashboards.overdue", "overdue")}
                </span>
              ) : status ? (
                <span className={cn("shrink-0 rounded-full px-2 text-[11px] font-medium leading-5", CHIP[statusTone(String(status))])}>{status}</span>
              ) : null}
              <span className={cn("hidden shrink-0 text-[11px] sm:inline", mutedText)}>{relative(ticket.created)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
