import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { saveAs } from "file-saver";
import {
  AlarmClock,
  Building2,
  CalendarDays,
  Download,
  List,
  Map as MapIcon,
  Navigation,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  Truck,
  Wrench,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { usePermission } from "@/contexts/PermissionContext";
import { useProjectSelector } from "@/contexts/ProjectSelectorContext";
import { adminEndpoints } from "@/helpers/admin/endpoints";
import { fullDay, humanize, iso, num, weight } from "../dashboardUtils";
import { useDashboardData } from "../useDashboardData";
import { NoAccess } from "../NoAccess";
import { SingleSelect } from "../admin/controls";
import { pickMainProject } from "../admin/mainProject";
import { BAR, CHIP, statusTone, type Tone } from "../admin/tones";
import { MiniStat, Skeleton, Tabs, cardClass, mutedText } from "../admin/ui";
import { FleetMap, type MapPoint } from "./FleetMap";
import { VehicleDrawer } from "./VehicleDrawer";
import type { FleetData, FleetRow, GpsFix, VehicleState } from "./types";
import { STATE_COLOR, clock, findFix, minutes, useLiveGps } from "./vehicleStatusUtils";
import { STATES, STATE_TONE, useVehicleLabels } from "./vsShared";

const URL = `/${adminEndpoints.vehicleStatusDashboard}/`;
const AUTO_REFRESH_MS = 60000;

/** Who supervises a vehicle: the vehicle master's supervisor, else the
 * supervisor of the trip plan it is running. */
const supervisorOf = (r: FleetRow) => r.supervisor ?? r.current_trip?.supervisor ?? null;

/** Where every vehicle is and what it is doing today. Status chips filter
 * the map and the list; a vehicle opens in a drawer. ?vehicle=<id>
 * (&project=<id>) opens that vehicle's drawer. Needs view on the
 * dashboard / vehicle-status-dashboard screen. */
export default function VehicleStatusDashboard() {
  const { hasPermission } = usePermission();
  if (!hasPermission("dashboard", "vehicle-status-dashboard", "view")) return <NoAccess kind="vehicle-status" />;
  return <VehicleStatusContent />;
}

function VehicleStatusContent() {
  const { t } = useTranslation();
  const { stateLabel } = useVehicleLabels();
  const { companyId, companyName, companies, setCompanyId, projectId, projects, setProjectId } = useProjectSelector();
  const [searchParams, setSearchParams] = useSearchParams();
  const [day, setDay] = useState(() => iso(new Date()));
  const [stateFilter, setStateFilter] = useState<VehicleState | "">("");
  const [supervisorFilter, setSupervisorFilter] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"list" | "map">("list");
  const [selected, setSelected] = useState<string | null>(() => searchParams.get("vehicle"));
  const isToday = day === iso(new Date());

  // A link with ?project= switches to that project first.
  const linkedProject = searchParams.get("project");
  useEffect(() => {
    if (linkedProject && linkedProject !== projectId && projects.some((p) => p.unique_id === linkedProject)) setProjectId(linkedProject);
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedProject]);

  const params = useMemo(
    () => ({
      date: day,
      ...(companyId ? { company_id: companyId } : {}),
      ...(projectId ? { project_id: projectId } : {}),
    }),
    [day, companyId, projectId],
  );
  const { data, loading, error, refresh } = useDashboardData<FleetData>(URL, params);
  const { fixes, configured: gpsConfigured, failed: gpsFailed, fetchedAt } = useLiveGps();

  // Today's view keeps itself current.
  useEffect(() => {
    if (!isToday) return;
    const timer = setInterval(refresh, AUTO_REFRESH_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isToday, params]);

  const rows = useMemo(() => data?.vehicles ?? [], [data]);
  const supervisorOnly = Boolean(data?.viewer?.supervisor_only);
  const supervisorOptions = useMemo(() => {
    const seen = new Map<string, string>();
    rows.forEach((r) => {
      const s = supervisorOf(r);
      if (s) seen.set(s.id, s.name);
    });
    return [
      { id: "", name: t("admin.dashboards.vehicle_status.all_supervisors", "All supervisors") },
      ...[...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    ];
  }, [rows, t]);

  const needle = query.trim().toLowerCase();
  const shownRows = rows
    .filter(
      (r) =>
        (!stateFilter || r.state === stateFilter) &&
        (!supervisorFilter || supervisorOf(r)?.id === supervisorFilter) &&
        (!needle || `${r.vehicle_no} ${r.driver?.name ?? ""} ${r.operator?.name ?? ""} ${r.current_trip?.plan_code ?? ""}`.toLowerCase().includes(needle)),
    )
    .sort((a, b) => STATES.indexOf(a.state) - STATES.indexOf(b.state) || a.vehicle_no.localeCompare(b.vehicle_no));

  const points: MapPoint[] = useMemo(
    () =>
      shownRows.flatMap((r) => {
        const fix = findFix(fixes, r.vehicle_no);
        if (!fix) return [];
        return [
          {
            id: r.vehicle_id,
            label: r.vehicle_no,
            lat: fix.lat,
            lng: fix.lng,
            color: STATE_COLOR[r.state],
            live: true,
            detail: [stateLabel(r.state), r.current_trip?.plan_code, `${num(fix.speed)} km/h`, fix.location].filter(Boolean).join(" · "),
          },
        ];
      }),
    [shownRows, fixes, stateLabel],
  );

  const mainProject = useMemo(() => pickMainProject(projects.map((p) => ({ id: p.unique_id, name: p.name })), {}), [projects]);

  if (error === 403) return <NoAccess kind="vehicle-status" />;

  const summary = data?.summary;
  const busy = loading && !data;
  const projectName = projects.find((p) => p.unique_id === projectId)?.name;
  const selectedRow = rows.find((r) => r.vehicle_id === selected);

  const openVehicle = (id: string) => setSelected(id);
  const closeVehicle = () => {
    setSelected(null);
    if (searchParams.has("vehicle") || searchParams.has("project")) setSearchParams({}, { replace: true });
  };

  const exportCsv = () => {
    const header = ["Vehicle", "Type", "Status", "GPS", "Speed (km/h)", "Location", "Driver", "Operator", "Alternative staff", "Supervisor", "Supervisor mobile", "Current trip", "Collection type", "Trip status", "Scheduled start", "Actual start", "Start delay (min)", "Trips done", "Trips", "Stops collected", "Stops planned", "Remaining", "Missed", "Weight day (kg)", "Weight month (kg)", "Breakdowns", "Open breakdowns", "Delays", "Delay minutes", "Re-trips", "Pending re-trips"];
    const lines = shownRows.map((r) => {
      const fix = findFix(fixes, r.vehicle_no);
      const trip = r.current_trip;
      return [
        r.vehicle_no,
        r.vehicle_type ?? "",
        stateLabel(r.state),
        fix ? humanize(fix.moving) : "",
        fix?.speed ?? "",
        fix?.location ?? "",
        r.driver?.name ?? "",
        r.operator?.name ?? "",
        r.on_alternative_staff ? "Yes" : "",
        supervisorOf(r)?.name ?? "",
        supervisorOf(r)?.mobile ?? "",
        trip?.plan_code ?? trip?.id ?? "",
        trip?.collection_type ? humanize(trip.collection_type) : "",
        trip?.status ?? "",
        trip?.scheduled_time ?? "",
        trip?.actual_start_at ? clock(trip.actual_start_at) : "",
        trip?.start_delay_min ?? trip?.overdue_min ?? "",
        r.trips.completed,
        r.trips.total,
        r.stops.collected,
        r.stops.planned,
        r.stops.remaining,
        r.stops.missed,
        r.weight_today_kg,
        r.weight_month_kg,
        r.breakdowns,
        r.open_breakdowns,
        r.delays,
        r.delay_minutes,
        r.retrips,
        r.pending_retrips,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",");
    });
    saveAs(new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" }), `vehicle-status-${day}.csv`);
  };

  const mapCard = (
    <section className={cn(cardClass, "flex h-full min-h-[420px] flex-col overflow-hidden")}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-border)] px-4 py-3">
        <h2 className="m-0 flex items-center gap-2 text-[15px] font-semibold">
          <MapIcon size={16} aria-hidden="true" className="text-green-600 dark:text-green-400" />
          {t("admin.dashboards.vehicle_status.live_map", "Live map")}
        </h2>
        <span className={cn("text-[12px]", mutedText)}>
          {!gpsConfigured
            ? t("admin.dashboards.vehicle_status.gps_not_configured", "The selected project has no GPS tracking API configured")
            : gpsFailed
              ? t("admin.dashboards.vehicle_status.gps_failed", "Could not reach the GPS provider; retrying")
              : `${num(points.length)} / ${num(shownRows.length)} ${t("admin.dashboards.vehicle_status.on_gps", "vehicles reporting GPS")}${fetchedAt ? ` · ${clock(fetchedAt.toISOString())}` : ""}`}
        </span>
      </header>
      <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 border-b border-[var(--admin-border)] px-4 py-2 text-[11.5px]">
        {STATES.map((s) => (
          <li key={s} className={cn("inline-flex items-center gap-1.5", mutedText)}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATE_COLOR[s] }} aria-hidden="true" />
            {stateLabel(s)}
          </li>
        ))}
      </ul>
      <div className="relative min-h-[360px] flex-1">
        {points.length ? (
          <div className="absolute inset-0 [&>div]:!h-full [&>div]:!rounded-none">
            <FleetMap key={view} points={points} selectedId={selected ?? undefined} onSelect={openVehicle} />
          </div>
        ) : (
          <div className={cn("absolute inset-0 grid place-items-center bg-[var(--admin-surfaceMuted)] px-6 text-center text-[13px]", mutedText)}>
            {gpsConfigured
              ? t("admin.dashboards.vehicle_status.no_fixes", "No vehicle of this list is reporting a GPS position")
              : t("admin.dashboards.vehicle_status.gps_not_configured", "The selected project has no GPS tracking API configured")}
          </div>
        )}
      </div>
    </section>
  );

  const listCard = (
    <section className={cn(cardClass, "flex h-full min-h-[420px] flex-col overflow-hidden")}>
      <header className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] px-4 py-3">
        <h2 className="m-0 mr-auto flex items-center gap-2 text-[15px] font-semibold">
          <List size={16} aria-hidden="true" className="text-green-600 dark:text-green-400" />
          {t("admin.dashboards.vehicle_status.fleet", "All vehicles")}
          <span className={cn("text-[12.5px] font-medium", mutedText)}>{num(shownRows.length)}</span>
        </h2>
        <label className="relative">
          <Search size={14} aria-hidden="true" className={cn("pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2", mutedText)} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("admin.dashboards.new.search_vehicle", "Vehicle, driver, trip…")}
            aria-label={t("admin.dashboards.search", "Search")}
            className="h-8 w-[180px] rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] pl-8 pr-2 text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
        <button
          type="button"
          onClick={exportCsv}
          disabled={!shownRows.length}
          title={t("admin.dashboards.new.export_csv", "Export CSV")}
          aria-label={t("admin.dashboards.new.export_csv", "Export CSV")}
          className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--admin-border)] text-[var(--admin-mutedText)] hover:border-green-300 hover:text-green-700 disabled:opacity-50"
        >
          <Download size={14} aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto lg:max-h-[calc(100vh-320px)]">
        {busy ? (
          <div className="space-y-2 p-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : !shownRows.length ? (
          <p className={cn("m-0 px-4 py-10 text-center text-[13px]", mutedText)}>
            {rows.length ? t("admin.dashboards.new.no_match", "No vehicle matches these filters") : t("admin.dashboards.vehicle_status.no_vehicles", "No vehicles in the selected project")}
          </p>
        ) : (
          <ul className="m-0 list-none divide-y divide-[var(--admin-border)] p-0">
            {shownRows.map((r) => (
              <VehicleItem key={r.vehicle_id} row={r} active={r.vehicle_id === selected} label={stateLabel(r.state)} fix={findFix(fixes, r.vehicle_no)} onOpen={() => openVehicle(r.vehicle_id)} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );

  return (
    <div className="mx-auto max-w-[1600px] p-3 text-sm text-[var(--admin-text)] sm:p-4">
      {/* Header */}
      <header className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <h1 className="m-0 flex items-center gap-2 text-[24px] font-bold leading-tight sm:text-[28px]">
            <Truck size={24} aria-hidden="true" className="shrink-0 text-green-600 dark:text-green-400" />
            {t("admin.dashboards.vehicle_status.title_short", "Vehicle status")}
          </h1>
          <p className={cn("m-0 mt-1 flex flex-wrap items-center gap-x-2 text-[13px]", mutedText)}>
            <span>{companyName || t("admin.dashboards.all_companies", "All companies")}</span>
            <span aria-hidden="true">·</span>
            <span>{projectName ?? t("admin.dashboards.all_projects", "All projects")}</span>
            <span aria-hidden="true">·</span>
            <span>{fullDay(day)}</span>
            {isToday ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-success-700 dark:text-success-400">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success-500 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-success-500" />
                </span>
                {t("admin.dashboards.new.live", "Live")}
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 [&>*]:max-sm:w-full">
          {companies.length > 1 ? (
            <SingleSelect
              label={t("admin.dashboards.company", "Company")}
              icon={<Building2 size={15} aria-hidden="true" className="shrink-0 text-green-600" />}
              options={companies.map((c) => ({ id: c.unique_id, name: c.name }))}
              value={companyId}
              onChange={setCompanyId}
              className="w-full sm:w-[200px]"
            />
          ) : null}
          {!supervisorOnly && supervisorOptions.length > 1 ? (
            <SingleSelect
              label={t("admin.dashboards.vehicle_status.supervisor", "Supervisor")}
              icon={<ShieldCheck size={15} aria-hidden="true" className="shrink-0 text-green-600" />}
              options={supervisorOptions}
              value={supervisorFilter}
              onChange={setSupervisorFilter}
              className="w-full sm:w-[200px]"
            />
          ) : null}
          <label className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] px-3">
            <CalendarDays size={15} aria-hidden="true" className="shrink-0 text-green-600" />
            <input
              type="date"
              aria-label={t("admin.dashboards.vehicle_status.date", "Date")}
              value={day}
              max={iso(new Date())}
              onChange={(e) => e.target.value && setDay(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          {!isToday ? (
            <button
              type="button"
              onClick={() => setDay(iso(new Date()))}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] px-3 text-[13px] font-semibold text-green-700 hover:border-green-300 dark:text-green-300"
            >
              {t("admin.dashboards.range.today", "Today")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            aria-label={t("admin.dashboards.refresh", "Refresh")}
            title={isToday ? t("admin.dashboards.vehicle_status.auto_refresh", "Refreshes every minute") : t("admin.dashboards.refresh", "Refresh")}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 text-[13px] font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-70"
          >
            <RefreshCw size={15} aria-hidden="true" className={loading ? "animate-spin" : ""} />
            <span className="sm:hidden">{t("admin.dashboards.refresh", "Refresh")}</span>
          </button>
        </div>
      </header>

      {/* Project switcher */}
      {projects.length > 1 ? (
        <nav aria-label={t("admin.dashboards.project", "Project")} className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {[...projects]
            .sort((a, b) => Number(b.unique_id === mainProject) - Number(a.unique_id === mainProject))
            .map((p) => {
              const active = p.unique_id === projectId;
              return (
                <button
                  key={p.unique_id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setProjectId(p.unique_id)}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13px] font-semibold transition-colors",
                    active
                      ? "border-green-600 bg-green-600 text-white shadow-sm"
                      : "border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] text-[var(--admin-mutedText)] hover:border-green-300 hover:text-[var(--admin-text)]",
                  )}
                >
                  {p.unique_id === mainProject ? <Star size={13} aria-hidden="true" className={cn("fill-current", !active && "text-amber-500")} /> : null}
                  {p.name}
                </button>
              );
            })}
        </nav>
      ) : null}

      {supervisorOnly ? (
        <div className={cn("mb-4 flex items-center gap-2 rounded-xl px-3 py-2 text-[13px]", CHIP.primary)}>
          <ShieldCheck size={15} aria-hidden="true" className="shrink-0" />
          {t("admin.dashboards.vehicle_status.supervisor_only", "Showing only the vehicles under your supervision")}
        </div>
      ) : null}

      {/* Status chips: filter map and list */}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        <StateChip active={!stateFilter} tone="primary" label={t("admin.dashboards.vehicle_status.all_trips", "All")} count={summary?.vehicles} onClick={() => setStateFilter("")} />
        {STATES.map((s) => (
          <StateChip key={s} active={stateFilter === s} tone={STATE_TONE[s]} label={stateLabel(s)} count={summary?.states[s]} dot onClick={() => setStateFilter(stateFilter === s ? "" : s)} />
        ))}
      </div>

      {/* Day summary */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">
        <MiniStat loading={busy} label={t("admin.dashboards.vehicle_status.trips_done", "Trips completed")} value={`${num(summary?.trips_completed)} / ${num(summary?.trips)}`} />
        <MiniStat loading={busy} label={t("admin.dashboards.new.late_starts", "Late starts")} value={num(summary?.late_starts)} tone={summary?.late_starts ? "amber" : undefined} />
        <MiniStat loading={busy} label={t("admin.dashboards.vehicle_status.stops", "Stops collected")} value={`${num(summary?.stops.collected)} / ${num(summary?.stops.planned)}`} />
        <MiniStat
          loading={busy}
          label={t("admin.dashboards.new.remaining_missed", "Remaining · missed")}
          value={`${num(summary?.stops.remaining)} · ${num(summary?.stops.missed)}`}
          tone={summary?.stops.missed ? "red" : undefined}
        />
        <MiniStat loading={busy} label={t("admin.dashboards.vehicle_status.weight_day", "Weight (day)")} value={weight(summary?.weight_today_kg)} tone="success" />
        <MiniStat loading={busy} label={t("admin.dashboards.vehicle_status.weight_month_col", "Weight (month)")} value={weight(summary?.weight_month_kg)} />
        <MiniStat
          loading={busy}
          label={t("admin.dashboards.new.issues_day", "Breakdowns · delays · re-trips")}
          value={`${num(summary?.breakdowns)} · ${num(summary?.delays)} · ${num(summary?.retrips)}`}
          tone={summary?.breakdowns ? "red" : summary?.delays || summary?.retrips ? "amber" : undefined}
        />
        <MiniStat loading={busy} label={t("admin.dashboards.vehicle_status.on_alt_staff", "On alternative staff")} value={num(summary?.on_alternative_staff)} tone={summary?.on_alternative_staff ? "amber" : undefined} />
      </div>

      {/* Phone: one of map / list. Desktop: side by side. */}
      <div className="mb-3 lg:hidden">
        <Tabs
          label={t("admin.dashboards.vehicle_status.fleet", "All vehicles")}
          value={view}
          onChange={setView}
          items={[
            { key: "list", label: t("admin.dashboards.new.list", "List") },
            { key: "map", label: t("admin.dashboards.new.map", "Map") },
          ]}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className={cn("min-w-0", view !== "map" && "max-lg:hidden")}>{mapCard}</div>
        <div className={cn("min-w-0", view !== "list" && "max-lg:hidden")}>{listCard}</div>
      </div>

      <VehicleDrawer
        vehicleId={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => (open ? null : closeVehicle())}
        params={params}
        fix={selectedRow ? findFix(fixes, selectedRow.vehicle_no) : undefined}
        gpsConfigured={gpsConfigured}
        reloadKey={selectedRow ? JSON.stringify(selectedRow) : ""}
      />
    </div>
  );
}

function StateChip({ active, tone, label, count, dot, onClick }: { active: boolean; tone: Tone; label: string; count?: number; dot?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors",
        active ? cn("border-transparent", CHIP[tone], "shadow-sm") : "border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] text-[var(--admin-text)] hover:border-green-300",
      )}
    >
      {dot ? <span className={cn("h-2 w-2 rounded-full", BAR[tone])} aria-hidden="true" /> : null}
      {label}
      <span className="font-bold tabular-nums">{num(count ?? 0)}</span>
    </button>
  );
}

function VehicleItem({ row, active, label, fix, onOpen }: { row: FleetRow; active: boolean; label: string; fix?: GpsFix; onOpen: () => void }) {
  const { t } = useTranslation();
  const { ctypeLabel } = useVehicleLabels();
  const trip = row.current_trip;
  const tone = STATE_TONE[row.state];
  const { planned, collected, missed, remaining } = row.stops;
  const supervisor = supervisorOf(row);
  return (
    <li>
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen();
          }
        }}
        className={cn(
          "block w-full cursor-pointer px-4 py-3 text-left outline-none transition-colors hover:bg-[var(--admin-surfaceMuted)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          active && "bg-[var(--admin-surfaceMuted)]",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="truncate text-[14px] font-semibold">{row.vehicle_no}</span>
              {row.vehicle_type ? <span className={cn("text-[11.5px]", mutedText)}>{row.vehicle_type}</span> : null}
              <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", CHIP[tone])}>
                <span className={cn("h-1.5 w-1.5 rounded-full", BAR[tone], row.state === "on_trip" && "animate-pulse")} aria-hidden="true" />
                {label}
              </span>
              {row.on_alternative_staff ? <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", CHIP.amber)}>{t("admin.dashboards.vehicle_status.alt", "Alternative")}</span> : null}
            </div>
            <div className={cn("truncate text-[12px]", mutedText)}>
              {row.driver || row.operator
                ? [row.driver?.name, row.operator?.name].filter(Boolean).join(" · ")
                : t("admin.dashboards.new.no_trip_today", "No trip today")}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[13px] font-semibold tabular-nums">{weight(row.weight_today_kg)}</div>
            <div className={cn("text-[11px] tabular-nums", mutedText)}>
              {weight(row.weight_month_kg)} {t("admin.dashboards.new.mtd", "MTD")}
            </div>
          </div>
        </div>

        {trip ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
            <span className="font-medium">{trip.plan_code ?? trip.id}</span>
            {trip.collection_type ? <span className={mutedText}>{ctypeLabel(trip.collection_type)}</span> : null}
            <span className={cn("rounded-full px-1.5 text-[11px] font-semibold", CHIP[statusTone(trip.status)])}>{trip.status}</span>
            <span className={cn("tabular-nums", mutedText)}>
              {trip.scheduled_time ?? "–"} → {clock(trip.actual_start_at)}
            </span>
            <span className={cn("tabular-nums", mutedText)}>
              · {num(row.trips.completed)}/{num(row.trips.total)} {t("admin.dashboards.trips_short", "trips")}
            </span>
          </div>
        ) : null}

        {planned ? (
          <div className="mt-2 flex items-center gap-2">
            <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--admin-surfaceAlt)] ring-1 ring-inset ring-[var(--admin-border)]">
              <div className={BAR.success} style={{ width: `${(collected / planned) * 100}%` }} />
              <div className={BAR.red} style={{ width: `${(missed / planned) * 100}%` }} />
            </div>
            <span className={cn("shrink-0 text-[11px] tabular-nums", mutedText)}>
              {num(collected)}/{num(planned)} · {num(remaining)} {t("admin.dashboards.vehicle_status.remaining", "remaining")}
              {missed ? <span className="text-red-600 dark:text-red-400"> · {num(missed)} {t("admin.dashboards.vehicle_status.missed", "missed")}</span> : null}
            </span>
          </div>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          {trip?.overdue_min ? (
            <span className={cn("rounded-md px-1.5 py-0.5 font-semibold", CHIP.red)}>
              {t("admin.dashboards.vehicle_status.not_started", "Not started")} · {minutes(trip.overdue_min)}
            </span>
          ) : trip?.late && trip.actual_start_at ? (
            <span className={cn("rounded-md px-1.5 py-0.5 font-semibold", CHIP.amber)}>
              {minutes(trip.start_delay_min)} {t("admin.dashboards.vehicle_status.late", "late")}
            </span>
          ) : trip?.actual_start_at ? (
            <span className={cn("rounded-md px-1.5 py-0.5 font-semibold", CHIP.success)}>{t("admin.dashboards.vehicle_status.on_time", "On time")}</span>
          ) : null}
          {row.breakdowns ? (
            <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold", CHIP[row.open_breakdowns ? "red" : "neutral"])}>
              <Wrench size={11} aria-hidden="true" />
              {num(row.breakdowns)}
            </span>
          ) : null}
          {row.delays ? (
            <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold", CHIP[row.open_delays ? "amber" : "neutral"])}>
              <AlarmClock size={11} aria-hidden="true" />
              {num(row.delays)} · {minutes(row.delay_minutes)}
            </span>
          ) : null}
          {row.retrips ? (
            <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold", CHIP[row.pending_retrips ? "amber" : "neutral"])}>
              <RotateCcw size={11} aria-hidden="true" />
              {num(row.retrips)}
            </span>
          ) : null}
          {supervisor ? (
            <span className={cn("inline-flex items-center gap-1", mutedText)}>
              <ShieldCheck size={11} aria-hidden="true" />
              {supervisor.name}
              {supervisor.mobile ? (
                <a href={`tel:${supervisor.mobile}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-0.5 text-green-700 hover:underline dark:text-green-300">
                  <Phone size={10} aria-hidden="true" />
                  {supervisor.mobile}
                </a>
              ) : null}
            </span>
          ) : null}
        </div>

        {fix ? (
          <div className={cn("mt-1 flex min-w-0 items-center gap-1.5 text-[11px]", mutedText)}>
            <Navigation size={11} aria-hidden="true" className="shrink-0 text-green-600" />
            <span className="shrink-0 font-medium">
              {humanize(fix.moving)} · {num(fix.speed)} km/h
            </span>
            {fix.location ? <span className="min-w-0 truncate">· {fix.location}</span> : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
