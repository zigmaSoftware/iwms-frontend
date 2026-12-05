import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Activity, ArrowUpRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { usePermission } from "@/contexts/PermissionContext";
import { iso, num, weight } from "../dashboardUtils";
import { BAR, CHIP } from "../admin/tones";
import { MiniStat, Skeleton, mutedText } from "../admin/ui";
import { STATE_TONE, liveStatusLink, useVehicleDetail, useVehicleLabels } from "./vsShared";

/** "Today" strip for a vehicle master row (Vehicle Creation's expand
 * panel): status, trips, stops and weight, with a link to the live page.
 * Shown only to viewers of the Vehicle Status dashboard. */
export function VehicleTodaySummary({ vehicleId, projectId, companyId }: { vehicleId: string; projectId?: string | null; companyId?: string | null }) {
  const { hasPermission } = usePermission();
  if (!hasPermission("dashboard", "vehicle-status-dashboard", "view")) return null;
  return <Summary vehicleId={vehicleId} projectId={projectId} companyId={companyId} />;
}

function Summary({ vehicleId, projectId, companyId }: { vehicleId: string; projectId?: string | null; companyId?: string | null }) {
  const { t } = useTranslation();
  const { stateLabel } = useVehicleLabels();
  const params = useMemo(
    () => ({ date: iso(new Date()), ...(companyId ? { company_id: companyId } : {}), ...(projectId ? { project_id: projectId } : {}) }),
    [companyId, projectId],
  );
  const { data, loading, error } = useVehicleDetail(vehicleId, params);

  if (error) return null;
  if (loading && !data) return <Skeleton className="h-[92px] w-full rounded-xl" />;
  if (!data) return null;

  const trips = data.trips;
  const stops = data.stops.total;
  const tone = STATE_TONE[data.state];
  const breakdownsToday = data.breakdowns.filter((b) => b.date === data.date).length;
  const driver = data.staff.assigned[0]?.driver?.name;

  return (
    <section className="rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] p-3">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
          <Activity size={15} aria-hidden="true" className="text-green-600 dark:text-green-400" />
          {t("admin.dashboards.range.today", "Today")}
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-semibold", CHIP[tone])}>
            <span className={cn("h-1.5 w-1.5 rounded-full", BAR[tone], data.state === "on_trip" && "animate-pulse")} aria-hidden="true" />
            {stateLabel(data.state)}
          </span>
          {driver ? <span className={cn("text-[12px] font-normal", mutedText)}>{driver}</span> : null}
        </div>
        <Link
          to={liveStatusLink(vehicleId, projectId)}
          className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-green-700 hover:text-green-800 dark:text-green-300"
        >
          {t("admin.dashboards.new.open_live_status", "Open live status")}
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <MiniStat label={t("admin.dashboards.vehicle_status.trips_today", "Trips today")} value={`${num(trips.filter((x) => x.status === "Completed").length)} / ${num(trips.length)}`} />
        <MiniStat label={t("admin.dashboards.vehicle_status.stops", "Stops collected")} value={`${num(stops.collected)} / ${num(stops.planned)}`} tone={stops.missed ? "amber" : undefined} />
        <MiniStat label={t("admin.dashboards.vehicle_status.weight_today", "Weight today")} value={weight(data.weight.today.total_kg)} tone="success" />
        <MiniStat label={t("admin.dashboards.vehicle_status.weight_month", "Weight this month")} value={weight(data.weight.month.total_kg)} />
        <MiniStat label={t("admin.dashboards.new.breakdowns_today", "Breakdowns today")} value={num(breakdownsToday)} tone={breakdownsToday ? "red" : undefined} />
      </div>
    </section>
  );
}
