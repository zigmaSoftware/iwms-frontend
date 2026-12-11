import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Database,
  FolderKanban,
  MessageSquareWarning,
  Recycle,
  Route,
  ShieldCheck,
  TriangleAlert,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { AdminDashboardData, CountMap, CrewRanked } from "../types";
import { humanize, num, pct, weight } from "../dashboardUtils";
import { RecentTickets } from "./FeedCards";
import { BAR, CHIP, statusTone, type Tone } from "./tones";
import { BarList, Card, MiniStat, OpenLink, Ring, SegmentBar, Skeleton, Tabs, cardClass, mutedText } from "./ui";

export type Links = Partial<Record<"complaints" | "fleetLive" | "vehicles" | "staff" | "attendance" | "tripLogs" | "breakdowns", string>>;

type Props = { data: AdminDashboardData | null; loading: boolean };

/* ---------- Small pieces ---------- */

const Label = ({ children }: { children: ReactNode }) => (
  <div className={cn("mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide", mutedText)}>{children}</div>
);

/** A titled status bar from a {status: count} map; nothing when empty. */
function StatusBlock({ label, counts, loading }: { label: string; counts?: CountMap; loading?: boolean }) {
  const segments = Object.entries(counts ?? {})
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([key, value]) => ({ label: humanize(key), value, tone: statusTone(key) }));
  if (!loading && !segments.length) return null;
  return (
    <div className="mt-4">
      <Label>{label}</Label>
      <SegmentBar loading={loading} segments={segments} />
    </div>
  );
}

const Grid = ({ children, cols = 3 }: { children: ReactNode; cols?: 2 | 3 }) => (
  <div className={cn("grid gap-2", cols === 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}>{children}</div>
);

const countsToRows = (counts?: CountMap, limit = 5) =>
  Object.entries(counts ?? {})
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, value]) => ({ id: key, name: humanize(key), value }));

/* ---------- Headline numbers ---------- */

export function HeadlineKpi({
  label,
  value,
  hint,
  icon: Icon,
  ring,
  tone = "primary",
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: LucideIcon;
  ring?: number | null;
  tone?: Tone;
  loading?: boolean;
}) {
  return (
    <div className={cn(cardClass, "flex items-center gap-3 p-4 transition-transform hover:-translate-y-0.5")}>
      <div className="min-w-0 flex-1">
        <div className={cn("mb-1 flex items-center gap-2 text-[12.5px] font-medium", mutedText)}>
          <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-md", CHIP[tone])}>
            <Icon size={13} aria-hidden="true" />
          </span>
          <span className="truncate">{label}</span>
        </div>
        <div className="truncate text-[19px] font-bold leading-tight sm:text-[22px] tabular-nums text-[var(--admin-text)]">
          {loading ? <Skeleton className="h-7 w-20" /> : value}
        </div>
        {hint ? <div className={cn("mt-0.5 truncate text-[12px]", mutedText)}>{loading ? "…" : hint}</div> : null}
      </div>
      {ring !== undefined ? (
        <span className="max-sm:hidden">
          <Ring value={loading ? null : ring} tone={tone} size={56} />
        </span>
      ) : null}
    </div>
  );
}

/* ---------- Trips ---------- */

export function TripsCard({ data, loading, link }: Props & { link?: string }) {
  const { t } = useTranslation();
  const tr = data?.operations.trips;
  const logs = data?.operations.trip_logs;
  const byType = Object.entries(tr?.by_collection_type ?? {}).filter(([, v]) => v.total > 0);
  return (
    <Card
      title={t("admin.dashboards.trips", "Trips")}
      icon={Route}
      footer={<OpenLink to={link}>{t("admin.dashboards.new.trip_logs", "Trip logs")}</OpenLink>}
    >
      <Grid>
        <MiniStat loading={loading} label={t("admin.dashboards.new.completion", "Completion")} value={pct(tr?.completion_rate)} tone="success" />
        <MiniStat loading={loading} label={t("admin.dashboards.new.on_time", "On-time trips")} value={pct(tr?.on_time_rate)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.late_starts", "Late starts")} value={num(tr?.late_start)} tone={tr?.late_start ? "amber" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.avg_duration", "Avg. trip duration")} value={`${num(tr?.avg_duration_min)} min`} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.per_day", "Trips per day")} value={num(tr?.per_day)} />
        <MiniStat
          loading={loading}
          label={t("admin.dashboards.new.logs_verified", "Logs verified")}
          value={`${num(logs?.verified)} / ${num(logs?.total)}`}
          tone={logs?.unverified ? "amber" : undefined}
        />
      </Grid>
      <div className="mt-4">
        <Label>{t("admin.dashboards.new.trip_status", "Trip status")}</Label>
        <SegmentBar
          loading={loading}
          segments={[
            { label: t("admin.dashboards.completed", "Completed"), value: tr?.completed ?? 0, tone: "success" },
            { label: t("admin.dashboards.new.in_progress_cap", "In progress"), value: tr?.in_progress ?? 0, tone: "primary" },
            { label: t("admin.dashboards.scheduled", "Scheduled"), value: tr?.scheduled ?? 0, tone: "amber" },
            { label: t("admin.dashboards.new.cancelled", "Cancelled"), value: tr?.cancelled ?? 0, tone: "red" },
          ]}
        />
      </div>
      {byType.length ? (
        <div className="mt-4">
          <Label>{t("admin.dashboards.charts.trips_by_type", "Trips by collection type")}</Label>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {byType.map(([key, v]) => (
              <li key={key} className="text-[12.5px]">
                <div className="mb-1 flex justify-between gap-2">
                  <span className="truncate">{humanize(key)}</span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {num(v.completed)} / {num(v.total)}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--admin-surfaceMuted)]">
                  <div className={cn("h-1.5 rounded-full", BAR.primary)} style={{ width: `${(v.completed / v.total) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <StatusBlock loading={loading} label={t("admin.dashboards.trip_approval", "Trip approval")} counts={tr?.approval} />
      <p className={cn("m-0 mt-3 text-[12px]", mutedText)}>
        {num(tr?.vehicles_used)} {t("admin.dashboards.new.vehicles_used_lc", "vehicles and")} {num(tr?.teams_used)} {t("admin.dashboards.new.teams_used_lc", "staff teams used")}
      </p>
    </Card>
  );
}

/* ---------- Collections ---------- */

export function CollectionsCard({ data, loading, link }: Props & { link?: string }) {
  const { t } = useTranslation();
  const o = data?.operations;
  const types = (o?.waste.by_waste_type ?? [])
    .slice()
    .sort((a, b) => b.kg - a.kg)
    .slice(0, 5)
    .map((w) => ({ id: w.name, name: w.name, value: w.kg, sub: pct(w.share) }));
  return (
    <Card
      title={t("admin.dashboards.new.collections", "Collections")}
      icon={Recycle}
      tone="success"
      footer={<OpenLink to={link}>{t("admin.dashboards.new.trip_logs", "Trip logs")}</OpenLink>}
    >
      <Grid>
        <MiniStat loading={loading} label={t("admin.dashboards.household", "Household")} value={weight(o?.waste.household_kg)} tone="success" />
        <MiniStat loading={loading} label={t("admin.dashboards.bins", "Bins")} value={weight(o?.waste.bin_kg)} tone="success" />
        <MiniStat loading={loading} label={t("admin.dashboards.avg_per_trip", "Avg. waste per trip")} value={weight(o?.waste.avg_kg_per_trip)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.households_done", "Households done")} value={`${num(o?.households.collected)} / ${num(o?.households.planned_stops)}`} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.points_done", "Points done")} value={`${num(o?.collection_points.collected)} / ${num(o?.collection_points.planned)}`} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.bins_lifted", "Bins lifted")} value={`${num(o?.bins.distinct_bins_collected)} · ${num(o?.bins.collected)}×`} />
      </Grid>
      <div className="mt-4">
        <Label>{t("admin.dashboards.charts.waste_by_type", "Waste by type")}</Label>
        <BarList rows={types} format={weight} empty={t("admin.dashboards.no_data", "No data for this period")} tone="success" />
      </div>
      <StatusBlock loading={loading} label={t("admin.dashboards.household_stops", "Household stops")} counts={o?.households.status} />
      <StatusBlock loading={loading} label={t("admin.dashboards.collection_points", "Collection points")} counts={o?.collection_points.status} />
      <StatusBlock loading={loading} label={t("admin.dashboards.bin_lifts", "Bin lifts")} counts={o?.bins.status} />
    </Card>
  );
}

/* ---------- Complaints ---------- */

export function ComplaintsCard({
  data,
  loading,
  link,
  companyId,
  projectId,
  refreshKey,
}: Props & { link?: string; companyId?: string; projectId?: string; refreshKey: unknown }) {
  const { t } = useTranslation();
  const c = data?.operations.complaints;
  return (
    <Card
      title={t("admin.dashboards.complaints", "Complaints")}
      icon={MessageSquareWarning}
      tone={c?.overdue_open ? "red" : "amber"}
      footer={<OpenLink to={link}>{t("admin.dashboards.new.open_complaints", "Open complaints")}</OpenLink>}
    >
      <Grid>
        <MiniStat loading={loading} label={t("admin.dashboards.new.raised", "Raised")} value={num(c?.raised)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.open", "Open")} value={num(c?.open)} tone={c?.open ? "amber" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.overdue", "Overdue")} value={num(c?.overdue_open)} tone={c?.overdue_open ? "red" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.escalated", "Escalated")} value={num(c?.escalated_open)} tone={c?.escalated_open ? "red" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.reopened", "Reopened")} value={num(c?.reopened)} tone={c?.reopened ? "amber" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.resolved", "Resolved")} value={num((c?.resolved ?? 0) + (c?.closed ?? 0))} tone="success" />
      </Grid>
      <StatusBlock loading={loading} label={t("admin.dashboards.complaint_status", "Complaints raised, by status")} counts={c?.by_status} />
      <div className="mt-4">
        <RecentTickets companyId={companyId} projectId={projectId} refreshKey={refreshKey} limit={5} />
      </div>
    </Card>
  );
}

/* ---------- Exceptions ---------- */

export function ExceptionsCard({ data, loading, link }: Props & { link?: string }) {
  const { t } = useTranslation();
  const e = data?.operations.exceptions;
  const reasons = countsToRows(e?.breakdown_reasons, 4);
  const delayReasons = countsToRows(e?.delay_reasons, 4);
  return (
    <Card
      title={t("admin.dashboards.new.exceptions", "Breakdowns & delays")}
      icon={TriangleAlert}
      tone={e?.breakdowns ? "red" : "neutral"}
      footer={<OpenLink to={link}>{t("admin.dashboards.new.open_breakdowns", "Vehicle breakdowns")}</OpenLink>}
    >
      <Grid>
        <MiniStat loading={loading} label={t("admin.dashboards.breakdowns", "Breakdowns")} value={num(e?.breakdowns)} tone={e?.breakdowns ? "red" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.delays", "Delays")} value={num(e?.delays)} tone={e?.delays ? "amber" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.avg_delay", "Avg. delay")} value={`${num(e?.avg_delay_min)} min`} />
      </Grid>
      <StatusBlock loading={loading} label={t("admin.dashboards.breakdown_status", "Breakdown status")} counts={e?.breakdown_status} />
      {reasons.length ? (
        <div className="mt-4">
          <Label>{t("admin.dashboards.breakdown_reasons", "Breakdown reasons")}</Label>
          <BarList rows={reasons} format={num} empty="" tone="red" />
        </div>
      ) : null}
      {delayReasons.length ? (
        <div className="mt-4">
          <Label>{t("admin.dashboards.delay_reasons", "Delay reasons")}</Label>
          <BarList rows={delayReasons} format={num} empty="" tone="amber" />
        </div>
      ) : null}
      <StatusBlock
        loading={loading}
        label={`${t("admin.dashboards.retrip_status", "Re-trip requests")} (${num(e?.retrips)})`}
        counts={e?.retrip_status}
      />
      {!loading && !e?.breakdowns && !e?.delays && !e?.retrips ? (
        <p className="m-0 mt-4 text-[13px] font-medium text-success-700 dark:text-success-400">
          {t("admin.dashboards.new.no_exceptions", "No breakdowns, delays or re-trips in this period")}
        </p>
      ) : null}
    </Card>
  );
}

/* ---------- Vehicles (fleet health) ---------- */

export function FleetCard({ data, loading, links }: Props & { links: Links }) {
  const { t } = useTranslation();
  const f = data?.fleet;
  const inactive = Math.max((f?.total ?? 0) - (f?.active ?? 0), 0);
  return (
    <Card
      title={t("admin.dashboards.new.fleet_health", "Fleet health")}
      icon={ShieldCheck}
      footer={<OpenLink to={links.vehicles}>{t("admin.dashboards.new.manage_vehicles", "Manage vehicles")}</OpenLink>}
    >
      <div className="mb-4 text-[28px] font-bold leading-none tabular-nums text-[var(--admin-text)]">
        {loading ? <Skeleton className="h-7 w-16" /> : num(f?.active)}
        <span className={cn("ml-1 text-[14px] font-medium", mutedText)}>
          / {num(f?.total)} {t("admin.dashboards.new.active_lc", "active")}
        </span>
      </div>
      <Label>{t("admin.dashboards.new.latest_day", "On the latest day")}</Label>
      <SegmentBar
        loading={loading}
        segments={[
          { label: t("admin.dashboards.new.on_trip", "On trip"), value: f?.on_trip_last_day ?? 0, tone: "primary" },
          { label: t("admin.dashboards.new.idle", "Idle"), value: f?.idle_last_day ?? 0, tone: "amber" },
          { label: t("admin.dashboards.new.inactive", "Inactive"), value: inactive, tone: "neutral" },
        ]}
      />
      <div className="mt-4">
        <Grid cols={2}>
          <MiniStat loading={loading} label={t("admin.dashboards.kpi.open_breakdowns", "Open breakdowns")} value={num(f?.open_breakdowns)} tone={f?.open_breakdowns ? "red" : undefined} />
          <MiniStat loading={loading} label={t("admin.dashboards.vehicles_used", "Vehicles used")} value={num(data?.operations.trips.vehicles_used)} />
          <MiniStat loading={loading} label={t("admin.dashboards.new.insurance_expired", "Insurance expired")} value={num(f?.insurance_expired)} tone={f?.insurance_expired ? "red" : undefined} />
          <MiniStat loading={loading} label={t("admin.dashboards.new.insurance_due", "Due in 30 days")} value={num(f?.insurance_due_30d)} tone={f?.insurance_due_30d ? "amber" : undefined} />
        </Grid>
      </div>
    </Card>
  );
}

/* ---------- Staff ---------- */

export function StaffCard({ data, loading, links }: Props & { links: Links }) {
  const { t } = useTranslation();
  const s = data?.staff;
  const a = data?.operations.attendance;
  const roles = countsToRows(s?.by_role, 8).map((r) => ({ ...r, name: r.id }));
  return (
    <Card
      title={t("admin.dashboards.new.staff", "Staff")}
      icon={Users}
      footer={
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <OpenLink to={links.staff}>{t("admin.dashboards.new.manage_staff", "Manage staff")}</OpenLink>
          <OpenLink to={links.attendance}>{t("admin.dashboards.new.attendance", "Attendance")}</OpenLink>
        </div>
      }
    >
      <div className="mb-4 flex items-center gap-4">
        <Ring value={loading ? null : a?.attendance_rate} tone="success" size={68} />
        <div className="min-w-0">
          <div className="text-[22px] font-bold leading-tight tabular-nums text-[var(--admin-text)]">
            {loading ? <Skeleton className="h-6 w-16" /> : num(a?.avg_present)}
            <span className={cn("ml-1 text-[13px] font-medium", mutedText)}>/ {num(a?.staff)}</span>
          </div>
          <div className={cn("text-[12px]", mutedText)}>{t("admin.dashboards.kpi.attendance", "Avg. staff present")}</div>
          <div className={cn("text-[12px]", mutedText)}>
            {num(a?.present_last_day)} {t("admin.dashboards.new.present_latest", "present on the latest day")}
          </div>
        </div>
      </div>
      <Grid cols={2}>
        <MiniStat loading={loading} label={t("admin.dashboards.new.active_staff", "Active staff")} value={`${num(s?.active)} / ${num(s?.total)}`} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.can_sign_in", "Can sign in")} value={num(s?.login_enabled)} />
      </Grid>
      <div className="mt-4">
        <Label>{t("admin.dashboards.staff_by_role", "Staff by role")}</Label>
        <BarList rows={roles} format={num} empty={t("admin.dashboards.no_data", "No data for this period")} />
      </div>
    </Card>
  );
}

/* ---------- Top performers ---------- */

type TopKey = "crews" | "wards" | "plbs";

export function TopCard({ data, className }: Props & { className?: string }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TopKey>("crews");
  const rows = tab === "crews" ? [] : (data?.top[tab] ?? []).slice(0, 6).map((r) => ({ id: r.id, name: r.name, value: r.kg }));
  return (
    <Card
      className={className}
      title={t("admin.dashboards.sections.top", "Top performers")}
      icon={Trophy}
      tone="amber"
      actions={
        <Tabs
          label={t("admin.dashboards.sections.top", "Top performers")}
          value={tab}
          onChange={setTab}
          items={[
            { key: "crews", label: t("admin.dashboards.new.crews", "Crews") },
            { key: "wards", label: t("admin.dashboards.new.wards", "Wards") },
            { key: "plbs", label: t("admin.dashboards.new.local_bodies", "Local bodies") },
          ]}
        />
      }
    >
      {tab === "crews" ? (
        <CrewList crews={(data?.top.crews ?? []).slice(0, 6)} />
      ) : (
        <BarList rows={rows} format={weight} empty={t("admin.dashboards.no_data", "No data for this period")} />
      )}
    </Card>
  );
}

/** Crews ranked by waste collected: team code, each member with their
 * role, trips and a bar against the top crew. */
function CrewList({ crews }: { crews: CrewRanked[] }) {
  const { t } = useTranslation();
  if (!crews.length) return <p className={cn("m-0 py-6 text-center text-[13px]", mutedText)}>{t("admin.dashboards.no_data", "No data for this period")}</p>;
  const max = Math.max(...crews.map((c) => c.kg), 0);
  const role = (r: string) =>
    r === "driver" ? t("admin.dashboards.vehicle_status.driver", "Driver") : r === "operator" ? t("admin.dashboards.vehicle_status.operator", "Operator") : t("admin.dashboards.vehicle_status.helper", "Helper");
  return (
    <ol className="m-0 flex list-none flex-col gap-3 p-0">
      {crews.map((c, i) => (
        <li key={c.id} className="flex items-start gap-3">
          <span
            className={cn(
              "grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-bold tabular-nums",
              i === 0 ? CHIP.amber : i < 3 ? CHIP.primary : CHIP.neutral,
            )}
          >
            {i + 1}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {c.code ? <span className="text-[13px] font-semibold text-[var(--admin-text)]">{c.code}</span> : null}
                  {c.alternative ? (
                    <span className={cn("rounded-full px-1.5 text-[10.5px] font-semibold", CHIP.amber)}>{t("admin.dashboards.vehicle_status.alt", "Alternative")}</span>
                  ) : null}
                  <span className={cn("text-[11.5px]", mutedText)}>
                    {num(c.trips)} {c.trips === 1 ? t("admin.dashboards.new.trip_one", "trip") : t("admin.dashboards.trips_short", "trips")}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px]">
                  {c.members.map((m) => (
                    <span key={m.id} className="min-w-0">
                      <span className={mutedText}>{role(m.role)}:</span> <span className="font-medium text-[var(--admin-text)]">{m.name}</span>
                    </span>
                  ))}
                </div>
              </div>
              <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[var(--admin-text)]">{weight(c.kg)}</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-[var(--admin-surfaceMuted)]">
              <div className={cn("h-1.5 rounded-full transition-[width] duration-700", BAR.primary)} style={{ width: max ? `${(c.kg / max) * 100}%` : "0%" }} />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ---------- Project setup (master counts) ---------- */

const SETUP_KEYS = ["wards", "panchayats", "collection_points", "bins", "customers", "vehicles", "staff", "trip_plans", "staff_templates", "plants"];

export function ProjectSetupCard({ data, loading }: Props) {
  const { t } = useTranslation();
  const rows = SETUP_KEYS.map((key) => data?.masters.find((m) => m.key === key)).filter((m): m is NonNullable<typeof m> => Boolean(m));
  return (
    <Card title={t("admin.dashboards.new.project_setup", "Project setup")} icon={Database} tone="neutral">
      {loading ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {rows.map((m) => (
            <MiniStat key={m.key} label={m.label} value={m.inactive ? `${num(m.active)} / ${num(m.total)}` : num(m.active)} />
          ))}
        </div>
      )}
    </Card>
  );
}

/* ---------- Projects (all-projects view) ---------- */

export function ProjectsCard({ data, onPick }: Props & { onPick: (id: string) => void }) {
  const { t } = useTranslation();
  const rows = (data?.projects ?? []).slice().sort((a, b) => b.total_kg - a.total_kg);
  return (
    <Card title={t("admin.dashboards.new.projects", "Projects at a glance")} icon={FolderKanban}>
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--admin-border)] p-0">
        {rows.map((p) => {
          const issues = p.open_complaints + p.breakdowns;
          return (
            <li key={p.project_id}>
              <button type="button" onClick={() => onPick(p.project_id)} className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-[var(--admin-surfaceMuted)]">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-[var(--admin-text)]">{p.project_name}</div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1.5 flex-1 rounded-full bg-[var(--admin-surfaceMuted)]">
                      <div className={cn("h-1.5 rounded-full", BAR.primary)} style={{ width: `${Math.min(p.completion_rate, 100)}%` }} />
                    </div>
                    <span className={cn("w-10 shrink-0 text-right text-[11px] tabular-nums", mutedText)}>{pct(p.completion_rate)}</span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[13px] font-semibold tabular-nums text-[var(--admin-text)]">{weight(p.total_kg)}</div>
                  <div className={cn("text-[11px]", issues ? "text-red-600 dark:text-red-400" : mutedText)}>
                    {t("admin.dashboards.new.issues_count", "{{count}} issues", { count: issues })}
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
