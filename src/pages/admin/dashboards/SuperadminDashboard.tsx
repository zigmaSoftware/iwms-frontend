import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  BadgeCheck,
  Building2,
  FolderKanban,
  House,
  KeyRound,
  LayoutDashboard,
  LogIn,
  MessageSquareWarning,
  Recycle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { adminEndpoints } from "@/helpers/admin/endpoints";
import { getStoredAuthUser } from "@/utils/authStorage";
import { isStoredSuperAdmin } from "@/utils/permissions";
import type { SuperadminDashboardData } from "./types";
import { fullDay, num, pct, rangeFor, rangeParams, shortDay, weight, type DateRange } from "./dashboardUtils";
import { useDashboardData } from "./useDashboardData";
import { NoAccess } from "./NoAccess";
import { HeadlineKpi } from "./admin/Cards";
import { PeriodPicker } from "./admin/controls";
import {
  CompaniesSection,
  MastersCard,
  OperationsCard,
  PlatformSetupCard,
  PlatformStaffCard,
  SigninCard,
} from "./admin/PlatformCards";
import { TrendCard } from "./admin/TrendCard";
import { CHIP, type Tone } from "./admin/tones";
import { cardClass, mutedText } from "./admin/ui";

const URL = `/${adminEndpoints.superadminDashboard}/`;

/** The whole platform at a glance: companies, projects, operations, people,
 * permissions and set-up. Platform super admins only. */
export default function SuperadminDashboard() {
  if (!isStoredSuperAdmin()) return <NoAccess kind="superadmin" />;
  return <SuperadminDashboardContent />;
}

function SuperadminDashboardContent() {
  const { t } = useTranslation();
  const [range, setRange] = useState<DateRange>(() => rangeFor("30d"));
  const params = useMemo(() => rangeParams(range), [range]);
  const { data, loading, error, refresh } = useDashboardData<SuperadminDashboardData>(URL, params);

  if (error === 403) return <NoAccess kind="superadmin" />;

  const busy = loading && !data;
  const p = data?.platform;
  const ops = data?.operations;
  const scope = data?.scope;
  const period = !scope ? "…" : scope.from_date === scope.to_date ? fullDay(scope.from_date) : `${shortDay(scope.from_date)} – ${shortDay(scope.to_date)}`;
  const updated = data?.generated_at ? new Date(data.generated_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : null;

  const companies = data?.companies ?? [];
  const withoutGrants = companies.reduce((sum, c) => sum + c.staff_without_grants, 0);
  const attention = ([
    { key: "nogrants", count: withoutGrants, label: t("admin.dashboards.new.att_no_access", "staff without any screen access"), icon: KeyRound, tone: "red" },
    { key: "failed", count: data?.activity.failed_logins ?? 0, label: t("admin.dashboards.new.att_failed", "failed sign-ins"), icon: LogIn, tone: "amber" },
    { key: "overdue", count: ops?.complaints.overdue_open ?? 0, label: t("admin.dashboards.new.att_overdue", "overdue complaints"), icon: MessageSquareWarning, tone: "red" },
    { key: "breakdowns", count: data?.fleet.open_breakdowns ?? 0, label: t("admin.dashboards.new.att_breakdowns", "open breakdowns"), icon: TriangleAlert, tone: "red" },
    { key: "insurance", count: data?.fleet.insurance_expired ?? 0, label: t("admin.dashboards.new.att_insurance_expired", "insurance expired"), icon: ShieldAlert, tone: "red" },
    { key: "inactive", count: Math.max((p?.companies ?? 0) - (p?.companies_active ?? 0), 0), label: t("admin.dashboards.new.att_inactive_companies", "inactive companies"), icon: Building2, tone: "neutral" },
  ] satisfies { key: string; count: number; label: string; icon: LucideIcon; tone: Tone }[]).filter((a) => a.count > 0);

  return (
    <div className="mx-auto max-w-[1600px] p-3 text-sm text-[var(--admin-text)] sm:p-4">
      {/* Header */}
      <header className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className={cn("m-0 text-[13px] font-medium", mutedText)}>{greeting(t)}</p>
          <h1 className="m-0 flex items-center gap-2 text-[24px] font-bold leading-tight sm:text-[28px]">
            <ShieldCheck size={24} aria-hidden="true" className="shrink-0 text-green-600 dark:text-green-400" />
            {t("admin.dashboards.new.platform_title", "Platform overview")}
          </h1>
          <p className={cn("m-0 mt-1 flex flex-wrap items-center gap-x-2 text-[13px]", mutedText)}>
            <span>{t("admin.dashboards.superadmin.subtitle", "All companies and projects")}</span>
            <span aria-hidden="true">·</span>
            <span>{period}</span>
            {updated ? (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {t("admin.dashboards.updated", "Updated")} {updated}
                </span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 [&>*]:max-sm:w-full">
          <PeriodPicker value={range} onChange={setRange} />
          <Link
            to="/admin"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] px-3 text-[13px] font-semibold text-green-700 hover:border-green-300 dark:text-green-300"
          >
            <LayoutDashboard size={15} aria-hidden="true" />
            {t("admin.dashboards.superadmin.open_admin", "Company / project view")}
          </Link>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            aria-label={t("admin.dashboards.refresh", "Refresh")}
            title={t("admin.dashboards.refresh", "Refresh")}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 text-[13px] font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-70"
          >
            <RefreshCw size={15} aria-hidden="true" className={loading ? "animate-spin" : ""} />
            <span className="sm:hidden">{t("admin.dashboards.refresh", "Refresh")}</span>
          </button>
        </div>
      </header>

      {/* Needs attention */}
      <div className={cn(cardClass, "mb-4 flex flex-wrap items-center gap-2 px-3 py-2.5")}>
        {busy ? (
          <span className={cn("text-[13px]", mutedText)}>…</span>
        ) : attention.length ? (
          <>
            <span className="mr-1 text-[12px] font-semibold uppercase tracking-wide text-[var(--admin-mutedText)]">
              {t("admin.dashboards.new.needs_attention", "Needs attention")}
            </span>
            {attention.map(({ key, count, label, icon: Icon, tone }) => (
              <span key={key} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-medium", CHIP[tone])}>
                <Icon size={14} aria-hidden="true" />
                <span className="font-bold tabular-nums">{num(count)}</span>
                {label}
              </span>
            ))}
          </>
        ) : (
          <span className="inline-flex items-center gap-2 text-[13px] font-medium text-success-700 dark:text-success-400">
            <BadgeCheck size={16} aria-hidden="true" />
            {t("admin.dashboards.new.all_clear", "All clear — nothing needs your attention right now")}
          </span>
        )}
      </div>

      {/* Headline numbers */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
        <HeadlineKpi
          loading={busy}
          icon={Building2}
          label={t("admin.dashboards.kpi.companies", "Companies")}
          value={`${num(p?.companies_active)} / ${num(p?.companies)}`}
          hint={t("admin.dashboards.new.active_cap_hint", "active")}
          ring={p?.companies ? (p.companies_active / p.companies) * 100 : null}
        />
        <HeadlineKpi
          loading={busy}
          icon={FolderKanban}
          label={t("admin.dashboards.kpi.projects", "Projects")}
          value={`${num(p?.projects_active)} / ${num(p?.projects)}`}
          hint={t("admin.dashboards.new.active_cap_hint", "active")}
          ring={p?.projects ? (p.projects_active / p.projects) * 100 : null}
        />
        <HeadlineKpi
          loading={busy}
          icon={Users}
          tone="success"
          label={t("admin.dashboards.kpi.staff_total", "Staff")}
          value={`${num(data?.staff.active)} / ${num(data?.staff.total)}`}
          hint={`${num(data?.staff.login_enabled)} ${t("admin.dashboards.login_enabled", "can sign in")}`}
        />
        <HeadlineKpi loading={busy} icon={House} tone="amber" label={t("admin.dashboards.kpi.customers", "Customers")} value={num(p?.customers)} hint={`${num(ops?.households.collected)} ${t("admin.dashboards.new.collected_lc", "collected in period")}`} />
        <HeadlineKpi
          loading={busy}
          icon={Truck}
          label={t("admin.dashboards.kpi.vehicles_total", "Vehicles")}
          value={`${num(data?.fleet.active)} / ${num(p?.vehicles)}`}
          hint={`${num(data?.fleet.on_trip_last_day)} ${t("admin.dashboards.new.on_trip_lc", "on trip")}`}
        />
        <HeadlineKpi
          loading={busy}
          icon={Recycle}
          tone="success"
          label={t("admin.dashboards.kpi.waste", "Waste collected")}
          value={weight(ops?.waste.total_kg)}
          hint={`${pct(ops?.trips.completion_rate)} ${t("admin.dashboards.new.trips_completed_lc", "trips completed")}`}
        />
      </div>

      {/* Trend + sign-ins */}
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <TrendCard daily={data?.daily ?? []} loading={busy} />
        </div>
        <SigninCard data={data} loading={busy} />
      </div>

      <CompaniesSection data={data} loading={busy} />

      {/* Operations, people and set-up: one row of equal cards. */}
      <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 md:[&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1">
        <OperationsCard data={data} loading={busy} />
        <PlatformStaffCard data={data} loading={busy} />
        <PlatformSetupCard data={data} loading={busy} />
      </div>

      <MastersCard data={data} loading={busy} />
    </div>
  );
}

function greeting(t: (key: string, fallback: string) => string) {
  const hour = new Date().getHours();
  const name = String(getStoredAuthUser()?.name ?? "").trim().split(/\s+/)[0];
  const base =
    hour < 12
      ? t("admin.dashboards.new.good_morning", "Good morning")
      : hour < 17
        ? t("admin.dashboards.new.good_afternoon", "Good afternoon")
        : t("admin.dashboards.new.good_evening", "Good evening");
  return name ? `${base}, ${name}` : base;
}
