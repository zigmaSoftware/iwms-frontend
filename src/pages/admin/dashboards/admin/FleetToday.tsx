import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Truck, TriangleAlert, Timer, RotateCcw } from "lucide-react";

import { cn } from "@/lib/utils";
import { adminEndpoints } from "@/helpers/admin/endpoints";
import type { FleetData, FleetRow, VehicleState } from "../vehicleStatus/types";
import { fullDay, iso, num, weight } from "../dashboardUtils";
import { useDashboardData } from "../useDashboardData";
import { BAR, CHIP, type Tone } from "./tones";
import { Card, MiniStat, OpenLink, Skeleton, mutedText } from "./ui";
import { VehicleDrawer } from "../vehicleStatus/VehicleDrawer";
import { STATE_TONE } from "../vehicleStatus/vsShared";

const URL = `/${adminEndpoints.vehicleStatusDashboard}/`;
const SHOW = 8;

const ORDER: VehicleState[] = ["breakdown", "on_trip", "scheduled", "completed", "idle"];

/** Every vehicle of the project on the period's last day: state, crew,
 * trips, stops, weight and issues. */
export function FleetToday({
  companyId,
  projectId,
  day,
  liveLink,
  refreshKey,
}: {
  companyId?: string;
  projectId?: string;
  day: string;
  liveLink?: string;
  refreshKey: unknown;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const drawerParams = useMemo(
    () => ({ date: day, ...(companyId ? { company_id: companyId } : {}), ...(projectId ? { project_id: projectId } : {}) }),
    [day, companyId, projectId],
  );
  const params = useMemo(
    () => ({
      date: day,
      ...(companyId ? { company_id: companyId } : {}),
      ...(projectId ? { project_id: projectId } : {}),
      _r: String(refreshKey ?? ""),
    }),
    [day, companyId, projectId, refreshKey],
  );
  const { data, loading, error } = useDashboardData<FleetData>(URL, params);
  if (error === 403) return null;

  const stateLabel: Record<VehicleState, string> = {
    breakdown: t("admin.dashboards.new.state_breakdown", "Breakdown"),
    on_trip: t("admin.dashboards.new.on_trip", "On trip"),
    scheduled: t("admin.dashboards.new.state_scheduled", "Not started"),
    completed: t("admin.dashboards.new.state_completed", "Done"),
    idle: t("admin.dashboards.new.idle", "Idle"),
  };
  const rows = (data?.vehicles ?? [])
    .slice()
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.vehicle_no.localeCompare(b.vehicle_no));
  const shown = all ? rows : rows.slice(0, SHOW);
  const s = data?.summary;
  const busy = loading && !data;
  const isToday = data?.date === iso(new Date());

  return (
    <Card
      title={
        <span>
          {isToday ? t("admin.dashboards.new.fleet_today", "Today's vehicles") : t("admin.dashboards.new.fleet_on", "Vehicles on the day")}
          {data?.date ? <span className={cn("ml-2 text-[12px] font-normal", mutedText)}>{fullDay(data.date)}</span> : null}
        </span>
      }
      icon={Truck}
      actions={<OpenLink to={liveLink}>{t("admin.dashboards.new.live_status", "Live status")}</OpenLink>}
    >
      {/* Day summary */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <MiniStat loading={busy} label={t("admin.dashboards.new.vehicles", "Vehicles")} value={num(s?.vehicles)} />
        <MiniStat loading={busy} label={t("admin.dashboards.kpi.trips", "Trips completed")} value={`${num(s?.trips_completed)} / ${num(s?.trips)}`} />
        <MiniStat
          loading={busy}
          label={t("admin.dashboards.new.stops_collected", "Stops collected")}
          value={`${num(s?.stops.collected)} / ${num(s?.stops.planned)}`}
        />
        <MiniStat loading={busy} label={t("admin.dashboards.new.missed_stops", "Missed stops")} value={num(s?.stops.missed)} tone={s?.stops.missed ? "red" : undefined} />
        <MiniStat loading={busy} label={t("admin.dashboards.new.weight_day", "Collected (day)")} value={weight(s?.weight_today_kg)} tone="success" />
        <MiniStat loading={busy} label={t("admin.dashboards.new.late_starts", "Late starts")} value={num(s?.late_starts)} tone={s?.late_starts ? "amber" : undefined} />
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {ORDER.map((state) => (
          <span key={state} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium", CHIP[STATE_TONE[state]])}>
            <span className={cn("h-1.5 w-1.5 rounded-full", BAR[STATE_TONE[state]])} aria-hidden="true" />
            {stateLabel[state]} <span className="font-bold tabular-nums">{num(s?.states[state] ?? 0)}</span>
          </span>
        ))}
      </div>

      {busy ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11 w-full rounded-lg" />
          ))}
        </div>
      ) : !rows.length ? (
        <p className={cn("m-0 py-8 text-center text-[13px]", mutedText)}>{t("admin.dashboards.new.no_vehicles", "No vehicles in this project")}</p>
      ) : (
        <>
          {/* Desktop/tablet: table */}
          <div className="hidden md:block">
            <table className="w-full table-fixed border-collapse text-[12.5px]">
              <thead>
                <tr className={cn("text-left text-[11px] uppercase tracking-wide", mutedText)}>
                  <th className="w-[17%] pb-2 font-semibold">{t("admin.dashboards.new.vehicle", "Vehicle")}</th>
                  <th className="w-[12%] pb-2 font-semibold">{t("admin.dashboards.new.status", "Status")}</th>
                  <th className="w-[19%] pb-2 font-semibold">{t("admin.dashboards.new.crew", "Crew")}</th>
                  <th className="w-[11%] pb-2 font-semibold">{t("admin.dashboards.trips", "Trips")}</th>
                  <th className="w-[18%] pb-2 font-semibold">{t("admin.dashboards.new.stops", "Stops")}</th>
                  <th className="w-[11%] pb-2 text-right font-semibold">{t("admin.dashboards.waste", "Waste")}</th>
                  <th className="w-[12%] pb-2 text-right font-semibold">{t("admin.dashboards.issues", "Issues")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--admin-border)]">
                {shown.map((v) => (
                  <tr key={v.vehicle_id} onClick={() => setOpenId(v.vehicle_id)} className="cursor-pointer align-middle transition-colors hover:bg-[var(--admin-surfaceMuted)]">
                    <td className="py-2 pr-2">
                      <button type="button" onClick={() => setOpenId(v.vehicle_id)} className="block max-w-full truncate text-left font-semibold hover:text-green-700 hover:underline dark:hover:text-green-300">
                        {v.vehicle_no}
                      </button>
                      <div className={cn("truncate text-[11px]", mutedText)}>{v.vehicle_type ?? "—"}</div>
                    </td>
                    <td className="py-2 pr-2">
                      <StateBadge state={v.state} label={stateLabel[v.state]} />
                    </td>
                    <td className="py-2 pr-2">
                      <div className="truncate">{v.driver?.name ?? "—"}</div>
                      <div className={cn("truncate text-[11px]", mutedText)}>
                        {v.operator?.name ?? ""}
                        {v.on_alternative_staff ? ` · ${t("admin.dashboards.new.alt_crew", "alt. crew")}` : ""}
                      </div>
                    </td>
                    <td className="py-2 pr-2 tabular-nums">
                      <div className="font-semibold">
                        {num(v.trips.completed)} / {num(v.trips.total)}
                      </div>
                      {v.trips.late_starts ? (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300">
                          {num(v.trips.late_starts)} {t("admin.dashboards.new.late", "late")}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3">
                      <Stops row={v} />
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <div className="font-semibold">{weight(v.weight_today_kg)}</div>
                      <div className={cn("text-[11px]", mutedText)}>
                        {weight(v.weight_month_kg)} {t("admin.dashboards.new.mtd", "MTD")}
                      </div>
                    </td>
                    <td className="py-2 text-right">
                      <Issues row={v} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone: cards */}
          <ul className="m-0 flex list-none flex-col gap-2 p-0 md:hidden">
            {shown.map((v) => (
              <li key={v.vehicle_id} onClick={() => setOpenId(v.vehicle_id)} className="cursor-pointer rounded-xl border border-[var(--admin-border)] p-3 transition-colors hover:border-green-300">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button type="button" onClick={() => setOpenId(v.vehicle_id)} className="block max-w-full truncate text-left font-semibold">
                      {v.vehicle_no}
                    </button>
                    <div className={cn("truncate text-[11.5px]", mutedText)}>{v.driver?.name ?? "—"}</div>
                  </div>
                  <StateBadge state={v.state} label={stateLabel[v.state]} />
                </div>
                <Stops row={v} />
                <div className="mt-2 flex items-center justify-between text-[12px]">
                  <span className="tabular-nums">
                    {t("admin.dashboards.trips", "Trips")} <b>{num(v.trips.completed)} / {num(v.trips.total)}</b> · <b>{weight(v.weight_today_kg)}</b>
                  </span>
                  <Issues row={v} />
                </div>
              </li>
            ))}
          </ul>

          {rows.length > SHOW ? (
            <button
              type="button"
              onClick={() => setAll((x) => !x)}
              className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-green-700 hover:text-green-800 dark:text-green-300"
            >
              <ChevronDown size={15} aria-hidden="true" className={cn("transition-transform", all && "rotate-180")} />
              {all
                ? t("admin.dashboards.new.show_less", "Show less")
                : t("admin.dashboards.new.show_all_vehicles", "Show all {{count}} vehicles", { count: rows.length })}
            </button>
          ) : null}
        </>
      )}
      <VehicleDrawer
        vehicleId={openId}
        open={Boolean(openId)}
        onOpenChange={(open) => (open ? null : setOpenId(null))}
        params={drawerParams}
        showLiveLink={Boolean(liveLink)}
        reloadKey={refreshKey}
      />
    </Card>
  );
}

function StateBadge({ state, label }: { state: VehicleState; label: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium", CHIP[STATE_TONE[state]])}>
      <span className={cn("h-1.5 w-1.5 rounded-full", BAR[STATE_TONE[state]], state === "on_trip" && "animate-pulse")} aria-hidden="true" />
      {label}
    </span>
  );
}

function Stops({ row }: { row: FleetRow }) {
  const { t } = useTranslation();
  const { planned, collected, missed } = row.stops;
  if (!planned) return <span className={cn("text-[12px]", mutedText)}>—</span>;
  return (
    <div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-[var(--admin-surfaceMuted)]">
        <div className={BAR.success} style={{ width: `${(collected / planned) * 100}%` }} />
        <div className={BAR.red} style={{ width: `${(missed / planned) * 100}%` }} />
      </div>
      <div className={cn("mt-1 text-[11px] tabular-nums", mutedText)}>
        {num(collected)}/{num(planned)}
        {missed ? <span className="text-red-600 dark:text-red-400"> · {num(missed)} {t("admin.dashboards.new.missed", "missed")}</span> : null}
      </div>
    </div>
  );
}

function Issues({ row }: { row: FleetRow }) {
  const { t } = useTranslation();
  const items = [
    { n: row.open_breakdowns || row.breakdowns, icon: TriangleAlert, tone: "red" as Tone, label: t("admin.dashboards.breakdowns", "Breakdowns") },
    { n: row.delays, icon: Timer, tone: "amber" as Tone, label: t("admin.dashboards.new.delays", "Delays") },
    { n: row.retrips, icon: RotateCcw, tone: "amber" as Tone, label: t("admin.dashboards.new.retrips", "Re-trips") },
  ].filter((i) => i.n > 0);
  if (!items.length) return <span className={cn("text-[12px]", mutedText)}>—</span>;
  return (
    <span className="inline-flex flex-wrap justify-end gap-1">
      {items.map(({ n, icon: Icon, tone, label }) => (
        <span key={label} title={label} className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold", CHIP[tone])}>
          <Icon size={11} aria-hidden="true" />
          {n}
        </span>
      ))}
    </span>
  );
}
