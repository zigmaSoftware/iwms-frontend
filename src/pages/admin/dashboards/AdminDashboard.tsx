import { useMemo, useState, type ReactNode } from "react";
import { firstPermittedAdminPath } from "@/layouts/admin/adminLanding";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import {
  BadgeCheck,
  Building2,
  ClipboardCheck,
  FolderKanban,
  House,
  Lock,
  MapPin,
  MessageSquareWarning,
  RefreshCw,
  Recycle,
  Route,
  ShieldAlert,
  Star,
  TriangleAlert,
  UserCheck,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { usePermission } from "@/contexts/PermissionContext";
import { adminEndpoints } from "@/helpers/admin/endpoints";
import { getStoredAuthUser } from "@/utils/authStorage";
import { getEncryptedRoute } from "@/utils/routeCache";
import type { AdminDashboardData } from "./types";
import { MultiSelect, PeriodPicker, SingleSelect } from "./admin/controls";
import { fullDay, num, pct, rangeFor, rangeParams, shortDay, weight, type DateRange } from "./dashboardUtils";
import { useDashboardData } from "./useDashboardData";
import { NoAccess } from "./NoAccess";
import {
  CollectionsCard,
  ComplaintsCard,
  ExceptionsCard,
  FleetCard,
  HeadlineKpi,
  ProjectSetupCard,
  ProjectsCard,
  StaffCard,
  TopCard,
  TripsCard,
  type Links,
} from "./admin/Cards";
import { NotificationsCard } from "./admin/FeedCards";
import { FleetToday } from "./admin/FleetToday";
import { TrendCard } from "./admin/TrendCard";
import { pickMainProject, writePinned } from "./admin/mainProject";
import { CHIP, type Tone } from "./admin/tones";
import { cardClass, mutedText } from "./admin/ui";

const URL = `/${adminEndpoints.adminDashboard}/`;
const ALL = "__all__";

const idsFrom = (raw: string | null) => (raw ?? "").split(",").filter(Boolean);

/** The sidebar "Dashboard". Opens on the viewer's main project (Palakkad BP
 * by default, or the one pinned with ★) and shows that project in depth;
 * "All projects" switches to the combined view.
 * Needs view on the dashboard / admin-dashboard screen. */
export default function AdminDashboard() {
  const { hasPermission } = usePermission();
  if (!hasPermission("dashboard", "admin-dashboard", "view")) {
    // Not granted: open the user's first permitted screen instead; only
    // explain the missing access when nothing at all is granted.
    const fallback = firstPermittedAdminPath();
    if (fallback && fallback !== "/admin") return <Navigate to={fallback} replace />;
    return <NoAccess kind="admin" />;
  }
  return <AdminDashboardContent />;
}

function AdminDashboardContent() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const [range, setRange] = useState<DateRange>(() => rangeFor("7d"));
  // ?company=a,b&project=c preselects the filters (the Superadmin
  // Dashboard's company cards link here that way).
  const [searchParams] = useSearchParams();
  const [companyIds, setCompanyIds] = useState<string[]>(() => idsFrom(searchParams.get("company")));
  // null = not chosen yet → the main project once the project list is known.
  const [picked, setPicked] = useState<string | null>(() => idsFrom(searchParams.get("project"))[0] ?? null);
  const [pinVersion, setPinVersion] = useState(0);

  // The first response (no project filter) lists the projects; the main one
  // is then derived and requested. The hook keeps the last response while
  // the next one loads.
  const [params, setParamsSource] = useState<Record<string, string>>(() => ({
    ...rangeParams(range),
    ...(companyIds.length ? { company_id: companyIds.join(",") } : {}),
    ...(picked && picked !== ALL ? { project_id: picked } : {}),
  }));
  const { data: lastData, loading, error, refresh } = useDashboardData<AdminDashboardData>(URL, params);
  const response = lastData;
  const projectList = useMemo(() => lastData?.filters.projects ?? [], [lastData]);
  const mainProject = useMemo(() => {
    void pinVersion;
    const kg = Object.fromEntries((lastData?.projects ?? []).map((p) => [p.project_id, p.total_kg]));
    return pickMainProject(projectList, kg);
  }, [projectList, lastData, pinVersion]);
  const projectId = picked === ALL ? "" : (picked ?? mainProject ?? "");
  const waiting = picked === null && !lastData;

  const wanted = useMemo(
    () => ({
      ...rangeParams(range),
      ...(companyIds.length ? { company_id: companyIds.join(",") } : {}),
      ...(projectId ? { project_id: projectId } : {}),
    }),
    [range, companyIds, projectId],
  );
  if (JSON.stringify(wanted) !== JSON.stringify(params)) setParamsSource(wanted);

  // Never show one project's numbers under another's name while loading.
  const data = response && (projectId ? response.scope.project_id === projectId : !response.scope.project_id || projectList.length <= 1) ? response : null;
  const busy = waiting || !data;
  const ops = data?.operations;

  const links: Links = useMemo(() => {
    const r = getEncryptedRoute();
    const can = (module: string, screen: string) => hasPermission(module, screen, "view");
    return {
      complaints: can("complaint-ticket", "tickets") ? `/${r.encComplaintTicket}/${r.encComplaint}` : undefined,
      fleetLive: can("dashboard", "vehicle-status-dashboard") ? "/admin/vehicle-status" : undefined,
      vehicles: can("transport-masters", "vehicle-creation") ? `/${r.encTransportMaster}/${r.encVehicleCreation}` : undefined,
      staff: can("staff-creations", "staffcreation") ? `/${r.encStaffMasters}/${r.encStaffCreation}` : undefined,
      attendance: can("attendance", "attendance") ? `/${r.encAttendance}/${r.encAttendance}` : undefined,
      tripLogs: can("schedule-operations", "daily-trip-logs") ? `/${r.encScheduleOperations}/${r.encDailyTripLog}` : undefined,
      breakdowns: can("schedule-operations", "vehicle-breakdowns") ? `/${r.encScheduleOperations}/${r.encVehicleBreakdown}` : undefined,
    };
  }, [hasPermission]);
  const canSeeFleet = hasPermission("dashboard", "vehicle-status-dashboard", "view");

  const companyOptions = useMemo(() => (lastData?.filters.companies ?? []).map((c) => ({ id: c.id, name: c.name })), [lastData]);

  if (error === 403) return <NoAccess kind="admin" />;

  const scope = data?.scope ?? lastData?.scope;
  const canPickCompany = Boolean(lastData?.filters.can_pick_company);
  const canPickProject = lastData ? lastData.filters.can_pick_project !== false && projectList.length > 1 : false;
  const projectName = projectId ? (projectList.find((p) => p.id === projectId)?.name ?? scope?.project_name ?? "…") : t("admin.dashboards.all_projects", "All projects");
  const companyName = projectId ? (projectList.find((p) => p.id === projectId)?.company_name ?? scope?.company_name) : scope?.company_name;
  const period = !scope ? "…" : scope.from_date === scope.to_date ? fullDay(scope.from_date) : `${shortDay(scope.from_date)} – ${shortDay(scope.to_date)}`;
  const updated = data?.generated_at ? new Date(data.generated_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : null;
  const isMain = Boolean(projectId) && projectId === mainProject;

  const pickCompanies = (ids: string[]) => {
    setCompanyIds(ids);
    setPicked(null);
  };
  const pinMain = () => {
    if (!projectId) return;
    writePinned(projectId);
    setPinVersion((n) => n + 1);
  };

  const attention = ([
    { key: "overdue", count: ops?.complaints.overdue_open ?? 0, label: t("admin.dashboards.new.att_overdue", "overdue complaints"), icon: MessageSquareWarning, tone: "red", to: links.complaints },
    { key: "escalated", count: ops?.complaints.escalated_open ?? 0, label: t("admin.dashboards.new.att_escalated", "escalated complaints"), icon: MessageSquareWarning, tone: "amber", to: links.complaints },
    { key: "breakdowns", count: data?.fleet.open_breakdowns ?? 0, label: t("admin.dashboards.new.att_breakdowns", "open breakdowns"), icon: TriangleAlert, tone: "red", to: links.breakdowns },
    { key: "ins-exp", count: data?.fleet.insurance_expired ?? 0, label: t("admin.dashboards.new.att_insurance_expired", "insurance expired"), icon: ShieldAlert, tone: "red", to: links.vehicles },
    { key: "ins-due", count: data?.fleet.insurance_due_30d ?? 0, label: t("admin.dashboards.new.att_insurance_due", "insurance due in 30 days"), icon: ShieldAlert, tone: "amber", to: links.vehicles },
    { key: "logs", count: ops?.trip_logs.unverified ?? 0, label: t("admin.dashboards.new.att_logs", "unverified trip logs"), icon: ClipboardCheck, tone: "amber", to: links.tripLogs },
  ] satisfies (Attention & { key: string })[]).filter((item) => item.count > 0);

  const singleCompany = companyIds.length === 1 ? companyIds[0] : (scope?.company_id ?? undefined);
  const fleetDay = scope?.to_date ?? range.to;

  return (
    <div className="mx-auto max-w-[1600px] p-3 text-sm text-[var(--admin-text)] sm:p-4">
      {/* Header: project name front and centre, filters on the right. */}
      <header className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className={cn("m-0 text-[13px] font-medium", mutedText)}>{greeting(t)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="m-0 flex min-w-0 items-center gap-2 text-[24px] font-bold leading-tight sm:text-[28px]">
              <MapPin size={22} aria-hidden="true" className="shrink-0 text-green-600 dark:text-green-400" />
              <span className="truncate">{waiting ? "…" : projectName}</span>
            </h1>
            {isMain ? (
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold", CHIP.amber)}>
                <Star size={12} aria-hidden="true" className="fill-current" />
                {t("admin.dashboards.new.main_project", "Main project")}
              </span>
            ) : projectId && canPickProject ? (
              <button
                type="button"
                onClick={pinMain}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--admin-border)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--admin-mutedText)] hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300"
              >
                <Star size={12} aria-hidden="true" />
                {t("admin.dashboards.new.set_main", "Set as main project")}
              </button>
            ) : null}
          </div>
          <p className={cn("m-0 mt-1 flex flex-wrap items-center gap-x-2 text-[13px]", mutedText)}>
            {companyName ? (
              <>
                <span>{companyName}</span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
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
          {canPickCompany ? (
            <MultiSelect
              label={t("admin.dashboards.company", "Company")}
              icon={<Building2 size={15} aria-hidden="true" className="shrink-0 text-green-600" />}
              options={companyOptions}
              value={companyIds}
              onChange={pickCompanies}
              allLabel={t("admin.dashboards.all_companies", "All companies")}
            />
          ) : null}
          {canPickProject && projectList.length > 5 ? (
            <SingleSelect
              label={t("admin.dashboards.project", "Project")}
              icon={<FolderKanban size={15} aria-hidden="true" className="shrink-0 text-green-600" />}
              options={[...projectList.map((p) => ({ id: p.id, name: p.name })), { id: ALL, name: t("admin.dashboards.all_projects", "All projects") }]}
              value={projectId || ALL}
              onChange={setPicked}
              className="w-[220px]"
            />
          ) : !canPickProject && lastData ? (
            <span className={cn(cardClass, "inline-flex h-10 items-center gap-2 rounded-md px-3 shadow-none")}>
              <FolderKanban size={15} aria-hidden="true" className="shrink-0 text-green-600" />
              <span className="max-w-[200px] truncate">{projectName}</span>
              <Lock size={12} aria-hidden="true" className={mutedText} />
            </span>
          ) : null}
          <PeriodPicker value={range} onChange={setRange} />
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            aria-label={t("admin.dashboards.refresh", "Refresh")}
            title={t("admin.dashboards.refresh", "Refresh")}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-green-600 px-3 text-[13px] font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-70"
          >
            <RefreshCw size={15} aria-hidden="true" className={loading ? "animate-spin" : ""} />
            <span className="sm:hidden">{t("admin.dashboards.refresh", "Refresh")}</span>
          </button>
        </div>
      </header>

      {/* Project switcher (few projects): main project first, then the rest. */}
      {canPickProject && projectList.length <= 5 ? (
        <nav aria-label={t("admin.dashboards.project", "Project")} className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {[...projectList]
            .sort((a, b) => Number(b.id === mainProject) - Number(a.id === mainProject))
            .map((p) => (
              <ProjectPill key={p.id} active={projectId === p.id} main={p.id === mainProject} onClick={() => setPicked(p.id)}>
                {p.name}
              </ProjectPill>
            ))}
          <ProjectPill active={!projectId && !waiting} onClick={() => setPicked(ALL)}>
            {t("admin.dashboards.all_projects", "All projects")}
          </ProjectPill>
        </nav>
      ) : null}

      {/* Needs attention */}
      <div className={cn(cardClass, "mb-4 flex flex-wrap items-center gap-2 px-3 py-2.5")}>
        {busy ? (
          <span className={cn("text-[13px]", mutedText)}>…</span>
        ) : attention.length ? (
          <>
            <span className="mr-1 text-[12px] font-semibold uppercase tracking-wide text-[var(--admin-mutedText)]">
              {t("admin.dashboards.new.needs_attention", "Needs attention")}
            </span>
            {attention.map(({ key, ...item }) => (
              <AttentionChip key={key} {...item} />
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
          icon={Recycle}
          tone="success"
          label={t("admin.dashboards.kpi.waste", "Waste collected")}
          value={weight(ops?.waste.total_kg)}
          hint={`${weight(ops?.waste.avg_kg_per_day)} / ${t("admin.dashboards.day", "day")}`}
        />
        <HeadlineKpi
          loading={busy}
          icon={Route}
          label={t("admin.dashboards.kpi.trips", "Trips completed")}
          value={`${num(ops?.trips.completed)} / ${num(ops?.trips.total)}`}
          hint={`${num(ops?.trips.in_progress)} ${t("admin.dashboards.new.in_progress", "in progress")}`}
          ring={ops?.trips.completion_rate}
        />
        <HeadlineKpi
          loading={busy}
          icon={House}
          tone="amber"
          label={t("admin.dashboards.new.household_coverage", "Household coverage")}
          value={`${num(ops?.households.collected)} / ${num(ops?.households.planned_stops)}`}
          hint={`${num(ops?.households.customers_served)} ${t("admin.dashboards.customers_weighed", "customers weighed")}`}
          ring={ops?.households.coverage_rate}
        />
        <HeadlineKpi
          loading={busy}
          icon={MapPin}
          label={t("admin.dashboards.new.point_coverage", "Collection points")}
          value={`${num(ops?.collection_points.collected)} / ${num(ops?.collection_points.planned)}`}
          hint={`${num(ops?.bins.distinct_bins_collected)} ${t("admin.dashboards.new.bins_lc", "bins lifted")}`}
          ring={ops?.collection_points.coverage_rate}
        />
        <HeadlineKpi
          loading={busy}
          icon={UserCheck}
          tone="success"
          label={t("admin.dashboards.kpi.attendance", "Avg. staff present")}
          value={`${num(ops?.attendance.avg_present)} / ${num(ops?.attendance.staff)}`}
          hint={pct(ops?.attendance.attendance_rate)}
          ring={ops?.attendance.attendance_rate}
        />
        <HeadlineKpi
          loading={busy}
          icon={MessageSquareWarning}
          tone={ops?.complaints.overdue_open ? "red" : "amber"}
          label={t("admin.dashboards.kpi.open_complaints", "Open complaints")}
          value={num(ops?.complaints.open)}
          hint={`${num(ops?.complaints.raised)} ${t("admin.dashboards.raised", "raised")} · ${num(ops?.complaints.overdue_open)} ${t("admin.dashboards.overdue", "overdue")}`}
        />
      </div>

      {/* Trend + notifications */}
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <TrendCard daily={data?.daily ?? []} loading={busy} />
        </div>
        {/* Same height as the trend card; the list scrolls inside. */}
        <div className="relative min-h-[320px] max-lg:[&>section]:max-h-[420px]">
          <NotificationsCard className="lg:absolute lg:inset-0 [&>div]:min-h-0 [&>div]:overflow-y-auto" />
        </div>
      </div>

      {/* Vehicles on the period's last day */}
      {canSeeFleet && !waiting ? (
        <div className="mb-4">
          <FleetToday companyId={singleCompany} projectId={projectId || undefined} day={fleetDay} liveLink={links.fleetLive} refreshKey={data?.generated_at} />
        </div>
      ) : null}

      {/* Operations in detail */}
      <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 md:[&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1">
        <TripsCard data={data} loading={busy} link={links.tripLogs} />
        <CollectionsCard data={data} loading={busy} link={links.tripLogs} />
        <ComplaintsCard
          data={data}
          loading={busy}
          link={links.complaints}
          companyId={singleCompany}
          projectId={projectId || undefined}
          refreshKey={data?.generated_at}
        />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 md:[&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1">
        <ExceptionsCard data={data} loading={busy} link={links.breakdowns} />
        <StaffCard data={data} loading={busy} links={links} />
        <FleetCard data={data} loading={busy} links={links} />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <TopCard data={data} loading={busy} className="xl:col-span-2" />
        {projectId ? <ProjectSetupCard data={data} loading={busy} /> : <ProjectsCard data={data} loading={busy} onPick={setPicked} />}
      </div>
    </div>
  );
}

function ProjectPill({ active, main, onClick, children }: { active: boolean; main?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13px] font-semibold transition-colors",
        active
          ? "border-green-600 bg-green-600 text-white shadow-sm"
          : "border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] text-[var(--admin-mutedText)] hover:border-green-300 hover:text-[var(--admin-text)]",
      )}
    >
      {main ? <Star size={13} aria-hidden="true" className={cn("fill-current", !active && "text-amber-500")} /> : null}
      {children}
    </button>
  );
}

type Attention = { count: number; label: string; icon: LucideIcon; tone: Tone; to?: string };

function AttentionChip({ count, label, icon: Icon, tone, to }: Attention) {
  const body: ReactNode = (
    <>
      <Icon size={14} aria-hidden="true" />
      <span className="font-bold tabular-nums">{num(count)}</span>
      <span>{label}</span>
    </>
  );
  const className = cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-medium", CHIP[tone]);
  return to ? (
    <Link to={to} className={cn(className, "transition-transform hover:-translate-y-px hover:shadow-sm")}>
      {body}
    </Link>
  ) : (
    <span className={className}>{body}</span>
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
