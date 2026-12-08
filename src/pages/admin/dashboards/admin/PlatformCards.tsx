// Cards for the Superadmin Dashboard (whole platform).

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  Building2,
  ChevronDown,
  Database,
  FolderKanban,
  KeyRound,
  LogIn,
  MapPinned,
  Scale,
  Settings2,
  Fingerprint,
  Users,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { CompanyRow, ProjectRow, SuperadminDashboardData } from "../types";
import { humanize, num, pct, shortDay, weight } from "../dashboardUtils";
import { BAR, CHIP, type Tone } from "./tones";
import { BarList, Card, MiniStat, Ring, SegmentBar, Skeleton, Tabs, mutedText } from "./ui";

type Props = { data: SuperadminDashboardData | null; loading: boolean };

const Label = ({ children }: { children: string }) => (
  <div className={cn("mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide", mutedText)}>{children}</div>
);

function Meter({ value, tone = "primary" }: { value: number; tone?: Tone }) {
  return (
    <div className="h-1.5 flex-1 rounded-full bg-[var(--admin-surfaceMuted)]">
      <div className={cn("h-1.5 rounded-full transition-[width] duration-700", BAR[tone])} style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }} />
    </div>
  );
}

function useRelative() {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const rtf = new Intl.RelativeTimeFormat(i18n.language || "en", { numeric: "auto", style: "short" });
    return (iso?: string | null) => {
      if (!iso) return "—";
      const diff = (new Date(iso).getTime() - Date.now()) / 1000;
      const abs = Math.abs(diff);
      if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
      if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
      return rtf.format(Math.round(diff / 86400), "day");
    };
  }, [i18n.language]);
}

/* ---------- Sign-ins ---------- */

export function SigninCard({ data, loading }: Props) {
  const { t } = useTranslation();
  const a = data?.activity;
  const days = a?.per_day ?? [];
  const max = Math.max(...days.map((d) => d.success + d.failed), 0);
  const total = (a?.logins ?? 0) + (a?.failed_logins ?? 0);
  const failRate = total ? ((a?.failed_logins ?? 0) / total) * 100 : 0;
  const every = Math.max(1, Math.ceil(days.length / 6));
  return (
    <Card title={t("admin.dashboards.new.signins", "Sign-in activity")} icon={LogIn}>
      <div className="mb-4 grid grid-cols-3 gap-2">
        <MiniStat loading={loading} label={t("admin.dashboards.new.successful", "Successful")} value={num(a?.logins)} tone="success" />
        <MiniStat loading={loading} label={t("admin.dashboards.failed", "Failed")} value={num(a?.failed_logins)} tone={a?.failed_logins ? "red" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.active_users", "Active users")} value={num(a?.active_users)} />
      </div>
      {loading ? (
        <Skeleton className="h-[120px] w-full rounded-xl" />
      ) : max === 0 ? (
        <div className={cn("grid h-[120px] place-items-center rounded-xl bg-[var(--admin-surfaceMuted)] text-[13px]", mutedText)}>
          {t("admin.dashboards.no_data", "No data for this period")}
        </div>
      ) : (
        <>
          <div className="flex h-[120px] items-end gap-[2px] border-b border-[var(--admin-border)]">
            {days.map((d) => (
              <div
                key={d.date}
                title={`${shortDay(d.date)} · ${d.success} ✓ · ${d.failed} ✕`}
                className="flex min-w-0 flex-1 flex-col-reverse overflow-hidden rounded-t-sm"
                style={{ height: `${((d.success + d.failed) / max) * 100}%` }}
              >
                <span className={BAR.success} style={{ height: `${(d.success / (d.success + d.failed || 1)) * 100}%` }} />
                <span className={BAR.red} style={{ height: `${(d.failed / (d.success + d.failed || 1)) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-[2px]">
            {days.map((d, i) => (
              <span key={d.date} className={cn("min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[10px]", mutedText, i % (every * 2) !== 0 && "max-sm:invisible")}>
                {i % every === 0 ? shortDay(d.date) : ""}
              </span>
            ))}
          </div>
        </>
      )}
      <div className="mt-4 flex items-center gap-2 text-[12px]">
        <span className={mutedText}>{t("admin.dashboards.new.fail_rate", "Failure rate")}</span>
        <Meter value={failRate} tone={failRate > 10 ? "red" : "amber"} />
        <span className="w-12 text-right font-semibold tabular-nums">{pct(failRate)}</span>
      </div>
    </Card>
  );
}

/* ---------- Companies ---------- */

const SHOW_COMPANIES = 6;
const SHOW_PROJECTS = 5;

/** One wide card per company with its projects inside. Two per row on wide
 * screens; a lone or odd last card spans the row, so the grid never leaves
 * a hole. */
export function CompaniesSection({ data, loading }: Props) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const rows = (data?.companies ?? []).slice().sort((a, b) => Number(b.is_active) - Number(a.is_active) || b.total_kg - a.total_kg);
  const shown = all ? rows : rows.slice(0, SHOW_COMPANIES);
  const projectsOf = (id: string) => (data?.projects ?? []).filter((p) => p.company_id === id).sort((a, b) => b.total_kg - a.total_kg);
  return (
    <section className="mb-4">
      <div className="mb-3">
        <h2 className="m-0 flex items-center gap-2 text-[17px] font-bold">
          <Building2 size={18} aria-hidden="true" className="text-green-600 dark:text-green-400" />
          {t("admin.dashboards.new.companies_projects", "Companies and projects")}
          <span className={cn("text-[13px] font-medium", mutedText)}>
            {num(rows.length)} · {num(data?.projects.length ?? 0)}
          </span>
        </h2>
        <p className={cn("m-0 text-[12.5px]", mutedText)}>{t("admin.dashboards.new.companies_hint", "Open a company or project to see it in the Admin Dashboard")}</p>
      </div>
      {loading ? (
        <Skeleton className="h-[260px] w-full rounded-2xl" />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:[&>*:last-child:nth-child(odd)]:col-span-2">
          {shown.map((c) => (
            <CompanyCard key={c.company_id} c={c} projects={projectsOf(c.company_id)} />
          ))}
        </div>
      )}
      {rows.length > SHOW_COMPANIES ? (
        <button
          type="button"
          onClick={() => setAll((x) => !x)}
          className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-green-700 hover:text-green-800 dark:text-green-300"
        >
          <ChevronDown size={15} aria-hidden="true" className={cn("transition-transform", all && "rotate-180")} />
          {all ? t("admin.dashboards.new.show_less", "Show less") : t("admin.dashboards.new.show_all_companies", "Show all {{count}} companies", { count: rows.length })}
        </button>
      ) : null}
    </section>
  );
}

function CompanyCard({ c, projects }: { c: CompanyRow; projects: ProjectRow[] }) {
  const { t } = useTranslation();
  const relative = useRelative();
  const issues = c.open_complaints + c.breakdowns;
  const companyLink = `/admin?company=${encodeURIComponent(c.company_id)}`;
  return (
    <div className="@container rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] p-4 text-[var(--admin-text)] shadow-sm sm:p-5">
      <div className="grid grid-cols-1 gap-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* Company */}
        <div className="flex min-w-0 flex-col">
          <div className="mb-3 flex items-start justify-between gap-2">
            <Link to={companyLink} className="group flex min-w-0 items-center gap-2.5">
              <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[15px] font-bold", CHIP.primary)}>
                {c.company_name.trim().charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1 truncate text-[16px] font-semibold group-hover:text-green-700 dark:group-hover:text-green-300">
                  {c.company_name}
                  <ArrowUpRight size={15} aria-hidden="true" className="shrink-0 opacity-60" />
                </div>
                <div className={cn("text-[12px]", mutedText)}>
                  {t("admin.dashboards.new.last_signin", "last sign-in")} {relative(c.last_login)} · {num(c.logins)} {t("admin.dashboards.new.signins_lc", "sign-ins")}
                </div>
              </div>
            </Link>
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", c.is_active ? CHIP.success : CHIP.neutral)}>
              {c.is_active ? t("admin.dashboards.active_cap", "Active") : t("admin.dashboards.inactive_cap", "Inactive")}
            </span>
          </div>
          <div className="mb-3 grid grid-cols-3 gap-2">
            <MiniStat label={t("admin.dashboards.waste", "Waste")} value={weight(c.total_kg)} tone="success" />
            <MiniStat label={t("admin.dashboards.new.staff", "Staff")} value={num(c.staff_active)} />
            <MiniStat label={t("admin.dashboards.new.vehicles", "Vehicles")} value={num(c.vehicles)} />
            <MiniStat label={t("admin.dashboards.customers", "Customers")} value={num(c.customers)} />
            <MiniStat label={t("admin.dashboards.bins", "Bins")} value={num(c.bins)} />
            <MiniStat label={t("admin.dashboards.issues", "Issues")} value={num(issues)} tone={issues ? "red" : undefined} />
          </div>
          <div className="mt-auto flex flex-col gap-1.5 text-[12px]">
            <div className="flex items-center gap-2">
              <span className={cn("w-[92px] shrink-0", mutedText)}>{t("admin.dashboards.new.trip_completion", "Trip completion")}</span>
              <Meter value={c.completion_rate} />
              <span className="w-12 shrink-0 text-right font-semibold tabular-nums">{pct(c.completion_rate)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className={cn("w-[92px] shrink-0", mutedText)}>{t("admin.dashboards.new.screens", "Screens")}</span>
              <Meter value={c.screen_coverage} tone="amber" />
              <span className="w-12 shrink-0 text-right font-semibold tabular-nums">{pct(c.screen_coverage)}</span>
            </div>
            {c.staff_without_grants || c.failed_logins ? (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {c.staff_without_grants ? <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", CHIP.red)}>{num(c.staff_without_grants)} {t("admin.dashboards.new.no_access_lc", "without access")}</span> : null}
                {c.failed_logins ? <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", CHIP.amber)}>{num(c.failed_logins)} {t("admin.dashboards.new.failed_signins_lc", "failed sign-ins")}</span> : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Its projects */}
        <div className="min-w-0 border-t border-[var(--admin-border)] pt-4 @3xl:border-l @3xl:border-t-0 @3xl:pl-5 @3xl:pt-0">
          <div className={cn("mb-2 flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wide", mutedText)}>
            <FolderKanban size={13} aria-hidden="true" />
            {t("admin.dashboards.sections.projects_all", "Projects")} · {num(c.projects_active)} / {num(c.projects)}
          </div>
          {!projects.length ? (
            <p className={cn("m-0 py-4 text-[13px]", mutedText)}>{t("admin.dashboards.new.no_projects", "No projects yet")}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {projects.slice(0, SHOW_PROJECTS).map((p) => (
                <ProjectRowItem key={p.project_id} p={p} />
              ))}
            </ul>
          )}
          {projects.length > SHOW_PROJECTS ? (
            <Link to={companyLink} className="mt-2 inline-block text-[12.5px] font-semibold text-green-700 hover:underline dark:text-green-300">
              {t("admin.dashboards.new.more_projects", "+{{count}} more projects", { count: projects.length - SHOW_PROJECTS })}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ProjectRowItem({ p }: { p: ProjectRow }) {
  const { t } = useTranslation();
  const issues = p.open_complaints + p.breakdowns;
  const integ: { key: "gps" | "weighment" | "attendance"; icon: typeof MapPinned; label: string }[] = [
    { key: "gps", icon: MapPinned, label: "GPS" },
    { key: "weighment", icon: Scale, label: t("admin.dashboards.new.weighment", "Weighment") },
    { key: "attendance", icon: Fingerprint, label: t("admin.dashboards.new.attendance", "Attendance") },
  ];
  return (
    <li>
      <Link
        to={`/admin?company=${encodeURIComponent(p.company_id)}&project=${encodeURIComponent(p.project_id)}`}
        className="block rounded-xl bg-[var(--admin-surfaceMuted)] px-3 py-2.5 transition-colors hover:ring-1 hover:ring-green-300"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-semibold text-[var(--admin-text)]">{p.project_name}</span>
              {p.is_active === false ? <span className={cn("rounded-full px-1.5 text-[10.5px] font-semibold", CHIP.neutral)}>{t("admin.dashboards.inactive_cap", "Inactive")}</span> : null}
            </div>
            <div className={cn("truncate text-[11.5px]", mutedText)}>
              {num(p.staff)} {t("admin.dashboards.staff", "staff")} · {num(p.vehicles)} {t("admin.dashboards.vehicles_lc", "vehicles")} · {num(p.customers)} {t("admin.dashboards.customers_lc", "customers")}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[13px] font-semibold tabular-nums text-[var(--admin-text)]">{weight(p.total_kg)}</div>
            <div className={cn("text-[11px]", issues ? "text-red-600 dark:text-red-400" : mutedText)}>
              {t("admin.dashboards.new.issues_count", "{{count}} issues", { count: issues })}
            </div>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Meter value={p.completion_rate} />
          <span className={cn("w-10 shrink-0 text-right text-[11px] tabular-nums", mutedText)}>{pct(p.completion_rate)}</span>
          <span className="flex shrink-0 items-center gap-1">
            {integ.map(({ key, icon: Icon, label }) => (
              <span
                key={key}
                title={`${label}: ${p.integrations?.[key] ? "on" : "off"}`}
                className={cn("grid h-5 w-5 place-items-center rounded-md", p.integrations?.[key] ? CHIP.success : "text-[var(--admin-mutedText)] opacity-40")}
              >
                <Icon size={11} aria-hidden="true" />
              </span>
            ))}
          </span>
        </div>
      </Link>
    </li>
  );
}

/* ---------- Operations snapshot ---------- */

export function OperationsCard({ data, loading }: Props) {
  const { t } = useTranslation();
  const o = data?.operations;
  return (
    <Card title={t("admin.dashboards.sections.operations", "Operations in this period")} icon={Activity} tone="success">
      <div className="grid grid-cols-2 gap-2">
        <MiniStat loading={loading} label={t("admin.dashboards.kpi.trips", "Trips completed")} value={`${num(o?.trips.completed)} / ${num(o?.trips.total)}`} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.on_time", "On-time trips")} value={pct(o?.trips.on_time_rate)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.households_done", "Households done")} value={num(o?.households.collected)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.bins_lifted", "Bins lifted")} value={num(o?.bins.distinct_bins_collected)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.logs_verified", "Logs verified")} value={pct(o?.trip_logs.verification_rate)} tone={o?.trip_logs.unverified ? "amber" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.kpi.open_complaints", "Open complaints")} value={num(o?.complaints.open)} tone={o?.complaints.open ? "amber" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.breakdowns", "Breakdowns")} value={num(o?.exceptions.breakdowns)} tone={o?.exceptions.breakdowns ? "red" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.delays", "Delays")} value={num(o?.exceptions.delays)} tone={o?.exceptions.delays ? "amber" : undefined} />
      </div>
      <div className="mt-4">
        <Label>{t("admin.dashboards.charts.waste_by_type", "Waste by type")}</Label>
        <BarList
          rows={(o?.waste.by_waste_type ?? []).slice(0, 4).map((w) => ({ id: w.name, name: w.name, value: w.kg }))}
          format={weight}
          empty={t("admin.dashboards.no_data", "No data for this period")}
          tone="success"
        />
      </div>
    </Card>
  );
}

/* ---------- Staff & access ---------- */

export function PlatformStaffCard({ data, loading }: Props) {
  const { t } = useTranslation();
  const s = data?.staff;
  const a = data?.operations.attendance;
  const ch = data?.permissions.changes;
  const withoutGrants = (data?.companies ?? []).reduce((sum, c) => sum + c.staff_without_grants, 0);
  const roles = Object.entries(s?.by_role ?? {})
    .sort((x, y) => y[1] - x[1])
    .slice(0, 4)
    .map(([name, value]) => ({ id: name, name, value }));
  const actionTone: Record<string, Tone> = { CREATED: "success", UPDATED: "primary", DELETED: "red" };
  return (
    <Card title={t("admin.dashboards.new.staff_access", "Staff and access")} icon={Users}>
      <div className="mb-4 flex items-center gap-4">
        <Ring value={loading ? null : a?.attendance_rate} tone="success" size={60} />
        <div>
          <div className="text-[22px] font-bold leading-tight tabular-nums">
            {loading ? <Skeleton className="h-6 w-16" /> : num(s?.active)}
            <span className={cn("ml-1 text-[13px] font-medium", mutedText)}>/ {num(s?.total)}</span>
          </div>
          <div className={cn("text-[12px]", mutedText)}>
            {t("admin.dashboards.new.active_staff", "Active staff")} · {pct(a?.attendance_rate)} {t("admin.dashboards.new.attendance_lc", "attendance")}
          </div>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <MiniStat loading={loading} label={t("admin.dashboards.new.can_sign_in", "Can sign in")} value={num(s?.login_enabled)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.signed_in_period", "Signed in (period)")} value={num(data?.activity.active_users)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.staff_no_access", "Without access")} value={num(withoutGrants)} tone={withoutGrants ? "red" : undefined} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.permission_changes", "Permission changes")} value={num(ch?.total)} />
      </div>
      {ch && ch.total ? (
        <div className="mb-4">
          <Label>{t("admin.dashboards.new.changes_by_action", "Permission changes by action")}</Label>
          <SegmentBar
            loading={loading}
            segments={Object.entries(ch.by_action).map(([k, v]) => ({ label: humanize(k), value: v, tone: actionTone[k] ?? "neutral" }))}
          />
        </div>
      ) : null}
      <Label>{t("admin.dashboards.staff_by_role", "Staff by role")}</Label>
      <BarList rows={roles} format={num} empty={t("admin.dashboards.no_data", "No data for this period")} />
    </Card>
  );
}

/* ---------- Platform setup ---------- */

export function PlatformSetupCard({ data, loading }: Props) {
  const { t } = useTranslation();
  const p = data?.platform;
  const seeded = p && p.screens ? (p.screens_seeded / p.screens) * 100 : 0;
  const projects = p?.projects ?? 0;
  const companies = (data?.companies ?? []).slice().sort((a, b) => a.screen_coverage - b.screen_coverage).slice(0, 4);
  const integ = [
    { label: "GPS", value: p?.integrations.gps ?? 0, icon: MapPinned },
    { label: t("admin.dashboards.new.weighment", "Weighment"), value: p?.integrations.weighment ?? 0, icon: Scale },
    { label: t("admin.dashboards.new.attendance", "Attendance"), value: p?.integrations.attendance ?? 0, icon: Fingerprint },
  ];
  return (
    <Card title={t("admin.dashboards.new.platform_setup", "Platform setup")} icon={Settings2} tone="neutral">
      <div className="mb-4 flex items-center gap-4">
        <Ring value={loading ? null : seeded} size={60} />
        <div>
          <div className="text-[18px] font-bold tabular-nums">
            {num(p?.screens_seeded)} / {num(p?.screens)}
          </div>
          <div className={cn("text-[12px]", mutedText)}>{t("admin.dashboards.new.screens_seeded", "permission screens seeded")}</div>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <MiniStat loading={loading} label={t("admin.dashboards.modules_cap", "Modules")} value={`${num(p?.modules)} · ${num(p?.app_modules)} ${t("admin.dashboards.new.app_lc", "app")}`} />
        <MiniStat loading={loading} label={t("admin.dashboards.kpi.platform_admins", "Platform admins")} value={num(p?.platform_admins)} />
        <MiniStat loading={loading} label={t("admin.dashboards.new.access_configs", "Access configs")} value={num(p?.staff_access_configs)} />
        <MiniStat loading={loading} label={t("admin.dashboards.kpi.customers", "Customers")} value={num(p?.customers)} />
      </div>
      <Label>{t("admin.dashboards.new.integrations", "Projects with integrations")}</Label>
      <ul className="m-0 mb-4 flex list-none flex-col gap-2 p-0">
        {integ.map(({ label, value, icon: Icon }) => (
          <li key={label} className="flex items-center gap-2 text-[12.5px]">
            <Icon size={14} aria-hidden="true" className={mutedText} />
            <span className="w-[86px] shrink-0">{label}</span>
            <Meter value={projects ? (value / projects) * 100 : 0} tone="success" />
            <span className="w-14 shrink-0 text-right font-semibold tabular-nums">
              {num(value)} / {num(projects)}
            </span>
          </li>
        ))}
      </ul>
      <Label>{t("admin.dashboards.new.screen_coverage", "Screen coverage by company")}</Label>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {companies.map((c) => (
          <li key={c.company_id} className="flex items-center gap-2 text-[12.5px]">
            <KeyRound size={14} aria-hidden="true" className={mutedText} />
            <span className="w-[86px] shrink-0 truncate">{c.company_name}</span>
            <Meter value={c.screen_coverage} tone={c.screen_coverage < 50 ? "amber" : "primary"} />
            <span className="w-14 shrink-0 text-right font-semibold tabular-nums">{pct(c.screen_coverage)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ---------- Master data ---------- */

export function MastersCard({ data, loading }: Props) {
  const { t } = useTranslation();
  const groups = useMemo(() => {
    const map = new Map<string, NonNullable<typeof data>["masters"]>();
    for (const m of data?.masters ?? []) map.set(m.group, [...(map.get(m.group) ?? []), m]);
    return [...map.entries()];
  }, [data]);
  const [group, setGroup] = useState<string>("");
  const current = groups.find(([g]) => g === group) ?? groups[0];
  return (
    <Card title={t("admin.dashboards.sections.masters", "Master data")} icon={Database} tone="neutral">
      {groups.length ? (
        <div className="mb-4">
          <Tabs label={t("admin.dashboards.sections.masters", "Master data")} value={current?.[0] ?? ""} onChange={setGroup} items={groups.map(([g]) => ({ key: g, label: g }))} />
        </div>
      ) : null}
      {loading ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {(current?.[1] ?? []).map((m) => (
            <MiniStat key={m.key} label={m.label} value={m.inactive ? `${num(m.active)} / ${num(m.total)}` : num(m.total)} />
          ))}
        </div>
      )}
    </Card>
  );
}
