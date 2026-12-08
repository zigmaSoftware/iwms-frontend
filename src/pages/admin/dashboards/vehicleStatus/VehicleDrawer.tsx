import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { saveAs } from "file-saver";
import {
  AlarmClock,
  ArrowUpRight,
  Download,
  Navigation,
  Pencil,
  Phone,
  RotateCcw,
  Users,
  Wrench,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { FormDrawer } from "@/components/common/FormDrawer";
import { usePermission } from "@/contexts/PermissionContext";
import { dateTime, fullDay, humanize, iso, num, shortDay, weight } from "../dashboardUtils";
import { BAR, CHIP, statusTone } from "../admin/tones";
import { BarList, MiniStat, Skeleton, Tabs, mutedText } from "../admin/ui";
import { FleetMap } from "./FleetMap";
import type { AltCrew, Crew, GpsFix, StaffRef, StopCounts, TripDetail, VehicleDetailData } from "./types";
import { STATE_COLOR, clock, minutes } from "./vehicleStatusUtils";
import { COLLECTION_TYPES, STATE_TONE, liveStatusLink, useVehicleDetail, useVehicleLabels, vehicleEditLink } from "./vsShared";

type Tab = "trips" | "crew" | "waste" | "issues";

/** One vehicle in a right-hand drawer: where it is, today's numbers, then
 * Trips / Crew / Waste / Issues tabs. Used by the Vehicle Status page and
 * the Admin Dashboard's "Today's vehicles". */
export function VehicleDrawer({
  vehicleId,
  open,
  onOpenChange,
  params,
  fix,
  gpsConfigured,
  showLiveLink,
  reloadKey,
}: {
  vehicleId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** date / company_id / project_id, as the fleet list was loaded with. */
  params: Record<string, string>;
  fix?: GpsFix;
  gpsConfigured?: boolean;
  /** Offer "Open live status" (when not already on that page). */
  showLiveLink?: boolean;
  reloadKey?: unknown;
}) {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const { stateLabel } = useVehicleLabels();
  const { data, loading, error } = useVehicleDetail(open ? vehicleId : null, params, reloadKey);
  const canEdit = hasPermission("transport-masters", "vehicle-creation", "edit");

  const v = data?.vehicle;
  const title = v ? (
    <span className="inline-flex flex-wrap items-center gap-2">
      {v.vehicle_no}
      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-semibold", CHIP[STATE_TONE[data.state]])}>
        <span className={cn("h-1.5 w-1.5 rounded-full", BAR[STATE_TONE[data.state]], data.state === "on_trip" && "animate-pulse")} aria-hidden="true" />
        {stateLabel(data.state)}
      </span>
    </span>
  ) : (
    t("admin.dashboards.vehicle_status.detail", "Vehicle details")
  );

  const footer =
    v && (canEdit || showLiveLink) ? (
      <>
        {showLiveLink ? (
          <Link
            to={liveStatusLink(v.id, v.project_id)}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--admin-border)] px-3 text-[13px] font-semibold text-green-700 hover:border-green-300 dark:text-green-300"
          >
            <ArrowUpRight size={15} aria-hidden="true" />
            {t("admin.dashboards.new.open_live_status", "Open live status")}
          </Link>
        ) : null}
        {canEdit ? (
          <Link
            to={vehicleEditLink(v.id)}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 text-[13px] font-semibold text-white hover:bg-green-700"
          >
            <Pencil size={14} aria-hidden="true" />
            {t("admin.dashboards.new.edit_vehicle", "Edit vehicle")}
          </Link>
        ) : null}
      </>
    ) : null;

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      width="lg"
      title={title}
      description={v ? [v.vehicle_type, v.capacity !== null ? `${num(v.capacity)} kg` : null, v.project_name, data && fullDay(data.date)].filter(Boolean).join(" · ") : undefined}
      footer={footer}
    >
      {error === 404 || error === 403 ? (
        <p className={cn("m-0 py-10 text-center text-[13px]", mutedText)}>
          {t("admin.dashboards.new.vehicle_out_of_scope", "This vehicle is not in the selected project, or you can't see it.")}
        </p>
      ) : !data ? (
        <div className="space-y-3">
          <Skeleton className="h-[200px] w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      ) : (
        <DrawerBody data={data} fix={fix} gpsConfigured={gpsConfigured} refreshing={loading} />
      )}
    </FormDrawer>
  );
}

const LAST_SEEN_SOURCE: Record<string, string> = {
  bin_scan: "Last bin scan",
  household_stop: "Last household stop",
  breakdown: "Breakdown report",
};

function DrawerBody({ data, fix, gpsConfigured, refreshing }: { data: VehicleDetailData; fix?: GpsFix; gpsConfigured?: boolean; refreshing: boolean }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("trips");
  const v = data.vehicle;
  const trips = data.trips;
  const stops = data.stops.total;
  const point = fix ? { lat: fix.lat, lng: fix.lng, live: true } : data.last_seen ? { lat: data.last_seen.lat, lng: data.last_seen.lng, live: false } : null;
  const supervisor = v.supervisor ?? trips.find((x) => x.id === data.current_trip_id)?.supervisor ?? null;
  const crew = data.staff.assigned[0];
  const issues = data.breakdowns.length + data.delays.length + data.retrips.length;
  const insuranceExpired = Boolean(v.insurance_expiry_date && v.insurance_expiry_date < data.date);
  const isToday = data.date === iso(new Date());
  const lateToday = trips.filter((x) => x.late).length;
  const delaysToday = data.delays.filter((d) => d.trip_date === data.date).length;
  const retripsToday = data.retrips.filter((r) => r.trip_date === data.date).length;
  const breakdownsToday = data.breakdowns.filter((b) => b.date === data.date).length;

  return (
    <div className={cn("space-y-4 transition-opacity", refreshing && "opacity-70")}>
      {/* Where */}
      <div className="overflow-hidden rounded-xl border border-[var(--admin-border)]">
        {point ? (
          <FleetMap height={200} selectedId={v.id} points={[{ id: v.id, label: v.vehicle_no, ...point, color: STATE_COLOR[data.state] }]} />
        ) : (
          <div className={cn("grid h-[120px] place-items-center bg-[var(--admin-surfaceMuted)] px-4 text-center text-[12.5px]", mutedText)}>
            {gpsConfigured
              ? t("admin.dashboards.vehicle_status.no_position", "No GPS position or geotagged activity for this vehicle on this day")
              : t("admin.dashboards.vehicle_status.no_gps", "This project has no GPS tracking API configured, and the vehicle has no geotagged activity on this day")}
          </div>
        )}
        {fix || data.last_seen ? (
          <div className="flex items-start gap-2 border-t border-[var(--admin-border)] px-3 py-2 text-[12.5px]">
            <Navigation size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-green-600" />
            {fix ? (
              <span className="min-w-0">
                <span className="block truncate font-medium">{fix.location || `${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}`}</span>
                <span className={mutedText}>
                  {t("admin.dashboards.vehicle_status.live_gps", "Live GPS")} · {humanize(fix.moving)} · {num(fix.speed)} km/h
                  {fix.updatedAt ? ` · ${t("admin.dashboards.new.gps_updated", "updated")} ${fix.updatedAt}` : ""}
                </span>
              </span>
            ) : data.last_seen ? (
              <span className="min-w-0">
                <span className="block font-medium">
                  {data.last_seen.lat.toFixed(5)}, {data.last_seen.lng.toFixed(5)}
                </span>
                <span className={mutedText}>
                  {t(`admin.dashboards.vehicle_status.seen.${data.last_seen.source}`, LAST_SEEN_SOURCE[data.last_seen.source] ?? humanize(data.last_seen.source))} · {dateTime(data.last_seen.at)}
                  {isToday && gpsConfigured ? ` · ${t("admin.dashboards.vehicle_status.not_on_gps", "not reported by GPS")}` : ""}
                </span>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Today in numbers */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <MiniStat
          label={t("admin.dashboards.vehicle_status.trips_today", "Trips today")}
          value={`${num(trips.filter((x) => x.status === "Completed").length)} / ${num(trips.length)}${lateToday ? ` · ${num(lateToday)} ${t("admin.dashboards.vehicle_status.late", "late")}` : ""}`}
          tone={lateToday ? "amber" : undefined}
        />
        <MiniStat label={t("admin.dashboards.vehicle_status.stops", "Stops collected")} value={`${num(stops.collected)} / ${num(stops.planned)}`} />
        <MiniStat
          label={t("admin.dashboards.new.remaining_missed_carried", "Remaining · missed · carried")}
          value={`${num(stops.remaining)} · ${num(stops.missed)} · ${num(stops.carried)}`}
          tone={stops.missed ? "red" : undefined}
        />
        <MiniStat label={t("admin.dashboards.vehicle_status.weight_today", "Weight today")} value={weight(data.weight.today.total_kg)} tone="success" />
        <MiniStat label={t("admin.dashboards.vehicle_status.weight_month", "Weight this month")} value={weight(data.weight.month.total_kg)} />
        <MiniStat
          label={t("admin.dashboards.vehicle_status.month_trips", "Trips this month")}
          value={`${num(data.month_trips.completed)} / ${num(data.month_trips.total)}${data.month_trips.late_starts ? ` · ${num(data.month_trips.late_starts)} ${t("admin.dashboards.vehicle_status.late", "late")}` : ""}`}
        />
        <MiniStat
          label={t("admin.dashboards.new.issues_today", "Breakdowns · delays · re-trips today")}
          value={`${num(breakdownsToday)} · ${num(delaysToday)} · ${num(retripsToday)}`}
          tone={breakdownsToday ? "red" : delaysToday || retripsToday ? "amber" : undefined}
        />
        <MiniStat label={t("admin.dashboards.vehicle_status.condition", "Condition")} value={v.condition ? humanize(v.condition) : "–"} />
        <MiniStat
          label={t("admin.dashboards.vehicle_status.insurance", "Insurance expiry")}
          value={v.insurance_expiry_date ? shortDay(v.insurance_expiry_date) : "–"}
          tone={insuranceExpired ? "red" : undefined}
        />
      </div>

      {/* People to call */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Contact role={t("admin.dashboards.vehicle_status.supervisor", "Supervisor")} staff={supervisor} />
        <Contact role={t("admin.dashboards.vehicle_status.driver", "Driver")} staff={crew?.driver ?? null} />
      </div>

      <Tabs<Tab>
        label={t("admin.dashboards.vehicle_status.detail", "Vehicle details")}
        value={tab}
        onChange={setTab}
        items={[
          { key: "trips", label: `${t("admin.dashboards.trips", "Trips")} · ${trips.length}` },
          { key: "crew", label: t("admin.dashboards.vehicle_status.crew", "Crew") },
          { key: "waste", label: t("admin.dashboards.new.waste_stops", "Waste & stops") },
          { key: "issues", label: `${t("admin.dashboards.issues", "Issues")} · ${issues}` },
        ]}
      />

      {tab === "trips" ? <TripsTab data={data} /> : null}
      {tab === "crew" ? <CrewTab data={data} /> : null}
      {tab === "waste" ? <WasteTab data={data} /> : null}
      {tab === "issues" ? <IssuesTab data={data} /> : null}
    </div>
  );
}

/* ---------- pieces ---------- */

function Contact({ role, staff }: { role: string; staff: StaffRef | null }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--admin-surfaceMuted)] px-3 py-2">
      <div className="min-w-0">
        <div className={cn("text-[11.5px]", mutedText)}>{role}</div>
        <div className="truncate text-[13px] font-semibold">{staff?.name ?? "–"}</div>
      </div>
      {staff?.mobile ? (
        <a
          href={`tel:${staff.mobile}`}
          aria-label={`${role}: ${staff.mobile}`}
          title={staff.mobile}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-green-600 text-white hover:bg-green-700"
        >
          <Phone size={14} aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}

function Pill({ tone, children }: { tone: keyof typeof CHIP; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", CHIP[tone])}>{children}</span>;
}

function StopBar({ s }: { s: StopCounts }) {
  if (!s.planned) return <span className={cn("text-[12px]", mutedText)}>–</span>;
  return (
    <div className="flex items-center gap-2">
      <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--admin-surfaceMuted)]">
        <div className={BAR.success} style={{ width: `${(s.collected / s.planned) * 100}%` }} />
        <div className={BAR.red} style={{ width: `${(s.missed / s.planned) * 100}%` }} />
        <div className={BAR.amber} style={{ width: `${(s.carried / s.planned) * 100}%` }} />
      </div>
      <span className={cn("shrink-0 text-[11.5px] tabular-nums", mutedText)}>
        {num(s.collected)}/{num(s.planned)}
      </span>
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className={cn("m-0 py-8 text-center text-[13px]", mutedText)}>{children}</p>;

const TRIP_STATUSES = ["Scheduled", "In Progress", "Completed", "Cancelled"] as const;

function TripsTab({ data }: { data: VehicleDetailData }) {
  const { t } = useTranslation();
  const { ctypeLabel } = useVehicleLabels();
  const [status, setStatus] = useState("");
  if (!data.trips.length) return <Empty>{t("admin.dashboards.vehicle_status.no_trips", "No trips assigned to this vehicle on this day")}</Empty>;
  const counts: Record<string, number> = {};
  data.trips.forEach((trip) => (counts[trip.status] = (counts[trip.status] ?? 0) + 1));
  const label: Record<string, string> = {
    "": t("admin.dashboards.vehicle_status.all_trips", "All"),
    Scheduled: t("admin.dashboards.vehicle_status.trip_scheduled", "Scheduled"),
    "In Progress": t("admin.dashboards.vehicle_status.trip_in_progress", "In progress"),
    Completed: t("admin.dashboards.vehicle_status.trip_completed", "Completed"),
    Cancelled: t("admin.dashboards.vehicle_status.trip_cancelled", "Cancelled"),
  };
  const keys = ["", ...TRIP_STATUSES.filter((s) => s !== "Cancelled" || counts[s])];
  const shown = status ? data.trips.filter((trip) => trip.status === status) : data.trips;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("admin.dashboards.vehicle_status.trip_status", "Trip status")}>
        {keys.map((key) => (
          <button
            key={key || "all"}
            type="button"
            role="tab"
            aria-selected={status === key}
            onClick={() => setStatus(key)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors",
              status === key ? "border-green-600 bg-green-600 text-white" : "border-[var(--admin-border)] hover:border-green-300",
            )}
          >
            {label[key]}
            <span className="font-bold tabular-nums">{num(key ? (counts[key] ?? 0) : data.trips.length)}</span>
          </button>
        ))}
      </div>
      {shown.length ? (
        <ol className="m-0 flex list-none flex-col gap-0 p-0">
          {shown.map((trip, i) => (
            <li key={trip.id} className="relative pb-4 pl-6 last:pb-0">
              <span className={cn("absolute left-[5px] top-1.5 h-3 w-3 rounded-full ring-4 ring-[var(--admin-surfaceAlt)]", BAR[statusTone(trip.status)])} aria-hidden="true" />
              {i < shown.length - 1 ? <span className="absolute bottom-0 left-[10px] top-5 w-px bg-[var(--admin-border)]" aria-hidden="true" /> : null}
              <TripItem trip={trip} current={trip.id === data.current_trip_id} ctypeLabel={ctypeLabel} />
            </li>
          ))}
        </ol>
      ) : (
        <Empty>{t("admin.dashboards.vehicle_status.no_trips_status", "No {{status}} trips on this day", { status: label[status].toLowerCase() })}</Empty>
      )}
    </div>
  );
}

function TripItem({ trip, current, ctypeLabel }: { trip: TripDetail; current: boolean; ctypeLabel: (k: string) => string }) {
  const { t } = useTranslation();
  const late = trip.actual_start_at ? trip.late : Boolean(trip.overdue_min);
  const s = trip.stops_total;
  const crewLine = (c: Crew | AltCrew | null) =>
    c ? [c.driver?.name, c.operator?.name, ...c.extra_operators.map((x) => x.name)].filter(Boolean).join(", ") : "";
  return (
    <div className={cn("rounded-xl border border-[var(--admin-border)] p-3", current && "border-green-300 ring-1 ring-green-300")}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="font-semibold">{trip.plan_code ?? trip.id}</span>
          {current ? <Pill tone="primary">{t("admin.dashboards.vehicle_status.current", "Current")}</Pill> : null}
          {trip.trip_number > 1 ? <Pill tone="amber">{t("admin.dashboards.vehicle_status.retrip_no", "Re-trip")} #{trip.trip_number}</Pill> : null}
        </div>
        <Pill tone={statusTone(trip.status)}>{trip.status}</Pill>
      </div>
      <div className={cn("mb-2 text-[11.5px]", mutedText)}>
        {t("admin.dashboards.new.trip_id", "Trip ID")}: {trip.id}
      </div>
      <div className={cn("mb-2 text-[12px]", mutedText)}>
        {[
          trip.collection_type ? ctypeLabel(trip.collection_type) : null,
          trip.waste_types.join(", ") || null,
          trip.panchayat,
          trip.wards.length ? `${t("admin.dashboards.vehicle_status.wards", "Wards")}: ${trip.wards.join(", ")}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </div>
      <div className="mb-2 grid grid-cols-3 gap-2 text-[12px]">
        <div>
          <div className={mutedText}>{t("admin.dashboards.new.start", "Start")}</div>
          <div className="font-semibold tabular-nums">
            {trip.scheduled_time ?? "–"} → {clock(trip.actual_start_at)}
          </div>
          {late ? (
            <div className="text-red-600 dark:text-red-400">
              {trip.actual_start_at
                ? `${minutes(trip.start_delay_min)} ${t("admin.dashboards.vehicle_status.late", "late")}`
                : `${t("admin.dashboards.vehicle_status.not_started", "Not started")} · ${minutes(trip.overdue_min)}`}
            </div>
          ) : trip.actual_start_at ? (
            <div className="text-success-700 dark:text-success-400">{t("admin.dashboards.vehicle_status.on_time", "On time")}</div>
          ) : null}
        </div>
        <div>
          <div className={mutedText}>{t("admin.dashboards.vehicle_status.ended", "Ended")}</div>
          <div className="font-semibold tabular-nums">{clock(trip.actual_end_at)}</div>
          <div className={mutedText}>{minutes(trip.duration_min)}</div>
        </div>
        <div className="text-right">
          <div className={mutedText}>{t("admin.dashboards.vehicle_status.weight", "Weight")}</div>
          <div className="font-semibold tabular-nums">{weight(trip.weight_kg)}</div>
        </div>
      </div>
      <StopBar s={s} />
      {s.planned ? (
        <div className={cn("mt-1 text-[11.5px] tabular-nums", mutedText)}>
          {num(s.remaining)} {t("admin.dashboards.vehicle_status.remaining", "remaining")} · {num(s.missed)} {t("admin.dashboards.vehicle_status.missed", "missed")} · {num(s.carried)}{" "}
          {t("admin.dashboards.vehicle_status.carried", "carried over")}
        </div>
      ) : null}
      <dl className="m-0 mt-2 grid grid-cols-1 gap-1.5 border-t border-[var(--admin-border)] pt-2 text-[12px] sm:grid-cols-2">
        <div>
          <dt className={mutedText}>{t("admin.dashboards.vehicle_status.trip_supervisor", "Trip supervisor")}</dt>
          <dd className="m-0 font-medium">
            {trip.supervisor?.name ?? "–"}
            {trip.supervisor?.mobile ? (
              <a href={`tel:${trip.supervisor.mobile}`} className="ml-1.5 inline-flex items-center gap-0.5 text-[11.5px] font-normal text-green-700 hover:underline dark:text-green-300">
                <Phone size={10} aria-hidden="true" />
                {trip.supervisor.mobile}
              </a>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className={mutedText}>{t("admin.dashboards.vehicle_status.regular_staff", "Regular staff")}</dt>
          <dd className="m-0 font-medium">{crewLine(trip.staff) || "–"}</dd>
        </div>
        {trip.alternative_staff ? (
          <div className="sm:col-span-2">
            <dt className={mutedText}>
              {t("admin.dashboards.vehicle_status.alternative_staff", "Alternative staff")}{" "}
              <Pill tone={statusTone(trip.alternative_staff.approval_status)}>{humanize(trip.alternative_staff.approval_status)}</Pill>
            </dt>
            <dd className="m-0 font-medium">
              {crewLine(trip.alternative_staff)}
              {trip.alternative_staff.reason ? <span className={cn("font-normal", mutedText)}> · {trip.alternative_staff.reason}</span> : null}
            </dd>
          </div>
        ) : null}
      </dl>
      {trip.remarks ? <p className={cn("m-0 mt-2 text-[12px]", mutedText)}>{trip.remarks}</p> : null}
    </div>
  );
}

function CrewTab({ data }: { data: VehicleDetailData }) {
  const { t } = useTranslation();
  const { assigned, alternatives } = data.staff;
  if (!assigned.length && !alternatives.length) return <Empty>{t("admin.dashboards.vehicle_status.no_staff", "No staff template is linked to this vehicle")}</Empty>;
  return (
    <div className="space-y-3">
      {assigned.map((c) => (
        <CrewCard key={c.template_id} crew={c} />
      ))}
      {alternatives.length ? (
        <>
          <div className={cn("pt-1 text-[11.5px] font-semibold uppercase tracking-wide", mutedText)}>{t("admin.dashboards.vehicle_status.alternative_staff", "Alternative staff")}</div>
          {alternatives.map((c) => (
            <CrewCard key={c.template_id} crew={c} alt />
          ))}
        </>
      ) : null}
    </div>
  );
}

function CrewCard({ crew, alt }: { crew: Crew | AltCrew; alt?: boolean }) {
  const { t } = useTranslation();
  const a = alt ? (crew as AltCrew) : null;
  const people: [string, StaffRef | null][] = [
    [t("admin.dashboards.vehicle_status.driver", "Driver"), crew.driver],
    [t("admin.dashboards.vehicle_status.operator", "Operator"), crew.operator],
    ...crew.extra_operators.map((s) => [t("admin.dashboards.vehicle_status.helper", "Helper"), s] as [string, StaffRef]),
  ];
  return (
    <div className="rounded-xl border border-[var(--admin-border)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[13px]">
        <Users size={14} aria-hidden="true" className={mutedText} />
        <span className="font-semibold">{crew.code ?? crew.template_id}</span>
        {a ? (
          <>
            <Pill tone={statusTone(a.approval_status)}>{humanize(a.approval_status)}</Pill>
            <span className={cn("text-[12px]", mutedText)}>
              {a.from_date ? shortDay(a.from_date) : "…"} – {a.to_date ? shortDay(a.to_date) : "…"}
              {a.reason ? ` · ${a.reason}` : ""}
            </span>
          </>
        ) : null}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {people
          .filter(([, s]) => s)
          .map(([role, s]) => (
            <li key={`${role}-${s!.id}`} className="flex items-center justify-between gap-2 text-[13px]">
              <span className="min-w-0">
                <span className={cn("mr-2 inline-block w-[64px] text-[11.5px]", mutedText)}>{role}</span>
                <span className="font-medium">{s!.name}</span>
                {s!.emp_id ? <span className={cn("ml-1.5 text-[11.5px]", mutedText)}>{s!.emp_id}</span> : null}
              </span>
              {s!.mobile ? (
                <a href={`tel:${s!.mobile}`} className="inline-flex shrink-0 items-center gap-1 text-[12px] text-green-700 hover:underline dark:text-green-300">
                  <Phone size={12} aria-hidden="true" />
                  {s!.mobile}
                </a>
              ) : null}
            </li>
          ))}
      </ul>
    </div>
  );
}

function WasteTab({ data }: { data: VehicleDetailData }) {
  const { t } = useTranslation();
  const { ctypeLabel } = useVehicleLabels();
  const [period, setPeriod] = useState<"today" | "month">("today");
  const w = data.weight[period];
  const types = COLLECTION_TYPES.filter((c) => w.by_collection_type[c] > 0);
  const byType = types.map((c) => ({ id: c, name: ctypeLabel(c), value: w.by_collection_type[c] }));
  const byWaste = w.by_waste_type.map((x) => ({ id: x.name, name: x.name, value: x.kg }));
  const daily = data.weight.daily;
  const max = Math.max(...daily.map((d) => d.kg), 0);
  const every = Math.max(1, Math.ceil(daily.length / 6));
  const ctypeStops = COLLECTION_TYPES.map((c) => ({ name: ctypeLabel(c), s: data.stops.by_collection_type[c] })).filter((r) => r.s?.planned);
  const wasteStops = data.stops.by_waste_type.filter((r) => r.planned).map((r) => ({ name: r.name, s: r }));
  const label = (s: string) => <div className={cn("mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide", mutedText)}>{s}</div>;
  const stopList = (rows: { name: string; s: StopCounts }[]) => (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {rows.map((r) => (
        <li key={r.name} className="text-[12.5px]">
          <div className="mb-1 flex flex-wrap justify-between gap-x-2">
            <span className="font-medium">{r.name}</span>
            <span className={cn("tabular-nums", mutedText)}>
              {num(r.s.remaining)} {t("admin.dashboards.vehicle_status.remaining", "remaining")} · {num(r.s.missed)} {t("admin.dashboards.vehicle_status.missed", "missed")} · {num(r.s.carried)}{" "}
              {t("admin.dashboards.vehicle_status.carried_col", "carried")} · <b className="text-[var(--admin-text)]">{Math.round(r.s.completion_rate)}%</b>
            </span>
          </div>
          <StopBar s={r.s} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-5">
      <Tabs
        label={t("admin.dashboards.waste", "Waste")}
        value={period}
        onChange={setPeriod}
        items={[
          { key: "today", label: `${t("admin.dashboards.vehicle_status.day", "Day")} · ${weight(data.weight.today.total_kg)}` },
          { key: "month", label: `${t("admin.dashboards.vehicle_status.month", "Month to date")} · ${weight(data.weight.month.total_kg)}` },
        ]}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          {label(t("admin.dashboards.vehicle_status.weight_by_collection_type", "By collection type"))}
          <BarList rows={byType} format={weight} empty={t("admin.dashboards.no_data", "No data for this period")} />
        </div>
        <div>
          {label(t("admin.dashboards.vehicle_status.weight_by_waste_type", "By waste type"))}
          <BarList rows={byWaste} format={weight} empty={t("admin.dashboards.no_data", "No data for this period")} tone="success" />
        </div>
      </div>
      {types.length ? (
        <div>
          {label(t("admin.dashboards.vehicle_status.weight_matrix", "Collection type × waste type"))}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {types.map((c) => (
              <div key={c} className="rounded-xl bg-[var(--admin-surfaceMuted)] px-3 py-2 text-[12.5px]">
                <div className="mb-1 flex justify-between font-semibold">
                  <span>{ctypeLabel(c)}</span>
                  <span className="tabular-nums">{weight(w.by_collection_type[c])}</span>
                </div>
                <ul className="m-0 list-none space-y-0.5 p-0">
                  {(w.by_collection_and_waste_type[c] ?? []).map((x) => (
                    <li key={x.name} className={cn("flex justify-between", mutedText)}>
                      <span>{x.name}</span>
                      <span className="tabular-nums">{weight(x.kg)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {max > 0 ? (
        <div>
          {label(`${t("admin.dashboards.vehicle_status.weight_per_day", "Weight per day this month")} (${shortDay(data.month_start)} – ${shortDay(data.date)})`)}
          <div className="flex h-[90px] items-end gap-[2px] border-b border-[var(--admin-border)]">
            {daily.map((d) => (
              <span
                key={d.date}
                title={`${shortDay(d.date)}: ${weight(d.kg)}`}
                className={cn("min-w-0 flex-1 rounded-t-sm", d.date === data.date ? BAR.primary : BAR.success)}
                style={{ height: `${(d.kg / max) * 100}%` }}
              />
            ))}
          </div>
          <div className="mt-1 flex gap-[2px]">
            {daily.map((d, i) => (
              <span key={d.date} className={cn("min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[10px]", mutedText)}>
                {i % every === 0 ? shortDay(d.date) : ""}
              </span>
            ))}
          </div>
        </div>
      ) : null}
      {ctypeStops.length ? (
        <div>
          {label(`${t("admin.dashboards.vehicle_status.stops_section", "Stops collected and remaining")} · ${t("admin.dashboards.vehicle_status.by_collection_type", "By collection type")}`)}
          {stopList(ctypeStops)}
        </div>
      ) : null}
      {wasteStops.length ? (
        <div>
          {label(`${t("admin.dashboards.vehicle_status.stops_section", "Stops collected and remaining")} · ${t("admin.dashboards.vehicle_status.by_waste_type", "By waste type")}`)}
          {stopList(wasteStops)}
        </div>
      ) : null}
      {ctypeStops.length || wasteStops.length ? (
        <p className={cn("m-0 text-[11.5px]", mutedText)}>
          {t("admin.dashboards.vehicle_status.stops_hint", "Carried over = moved to a re-trip or replacement vehicle, so not remaining on this trip")}
        </p>
      ) : null}
    </div>
  );
}

function IssuesTab({ data }: { data: VehicleDetailData }) {
  const { t } = useTranslation();
  if (!data.breakdowns.length && !data.delays.length && !data.retrips.length) {
    return <Empty>{t("admin.dashboards.new.no_vehicle_issues", "No breakdowns, delays or re-trips this month")}</Empty>;
  }
  const head = (icon: ReactNode, text: string, count: number) => (
    <div className={cn("mb-2 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wide", mutedText)}>
      {icon}
      {text} · {count}
    </div>
  );
  const tripRef = (id: string | null, next: string | null) =>
    id ? `${t("admin.dashboards.vehicle_status.trip", "Trip")} ${id}${next ? ` → ${next}` : ""}` : null;

  const exportCsv = () => {
    const header = ["Type", "Date", "Time", "Trip", "Continuation trip", "Reason", "Remarks", "Location", "Status", "Approval / review", "Reported / requested by", "Replacement vehicle", "Replacement crew", "Collected before (kg)", "Est. delay (min)", "Pending bins", "Pending households"];
    const rows: (string | number | null | undefined)[][] = [
      ...data.breakdowns.map((b) => [
        b.role === "broke_down" ? "Breakdown" : "Replacement",
        b.date,
        b.time ?? clock(b.reported_at),
        b.trip_id,
        b.continuation_trip_id,
        b.reason,
        b.remarks,
        b.location ?? (b.lat !== null ? `${b.lat}, ${b.lng}` : ""),
        b.status,
        b.approval_status,
        "",
        b.replacement_vehicle_no,
        [b.replacement_driver?.name, b.replacement_operator?.name].filter(Boolean).join(", "),
        b.collected_before_kg,
        "",
        "",
        "",
      ]),
      ...data.delays.map((d) => ["Delay", d.trip_date, d.time ?? clock(d.reported_at), d.trip_id, "", d.reason, d.remarks, d.location, d.status, d.supervisor_remarks, d.reported_by?.name, "", "", "", d.estimated_minutes, "", ""]),
      ...data.retrips.map((r) => ["Re-trip", r.trip_date, clock(r.requested_at), r.trip_id, r.continuation_trip_id, r.reason, "", "", r.status, [r.review_remarks, r.reviewed_at ? dateTime(r.reviewed_at) : null].filter(Boolean).join(" · "), r.requested_by?.name, "", "", "", "", r.pending_bins, r.pending_households]),
    ];
    const csv = [header, ...rows].map((line) => line.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    saveAs(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${data.vehicle.vehicle_no}-issues-${data.date}.csv`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={cn("m-0 text-[12px]", mutedText)}>{t("admin.dashboards.vehicle_status.month_hint", "This month up to the selected day")}</p>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--admin-border)] px-2.5 text-[12px] font-semibold text-green-700 hover:border-green-300 dark:text-green-300"
        >
          <Download size={13} aria-hidden="true" />
          {t("admin.dashboards.new.export_csv", "Export CSV")}
        </button>
      </div>
      {data.breakdowns.length ? (
        <section>
          {head(<Wrench size={13} aria-hidden="true" />, t("admin.dashboards.vehicle_status.breakdowns", "Breakdowns"), data.breakdowns.length)}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {data.breakdowns.map((b) => (
              <IssueItem
                key={b.id}
                when={`${shortDay(b.date)} ${b.time ?? clock(b.reported_at)}`}
                title={
                  b.role === "broke_down"
                    ? humanize(b.reason ?? "") || t("admin.dashboards.vehicle_status.broke_down", "Broke down")
                    : `${t("admin.dashboards.vehicle_status.replacement", "Replacement")} ${t("admin.dashboards.vehicle_status.for", "for")} ${b.broken_vehicle_no ?? "–"}`
                }
                lines={[
                  b.remarks,
                  b.location ?? (b.lat !== null ? `${b.lat}, ${b.lng}` : null),
                  b.replacement_vehicle_no
                    ? `${t("admin.dashboards.vehicle_status.replacement_col", "Replacement")}: ${b.replacement_vehicle_no}${b.replacement_driver || b.replacement_operator ? ` (${[b.replacement_driver?.name, b.replacement_operator?.name].filter(Boolean).join(", ")})` : ""}`
                    : null,
                  b.collected_before_kg ? `${t("admin.dashboards.vehicle_status.before_kg", "Collected before")}: ${weight(b.collected_before_kg)}` : null,
                  tripRef(b.trip_id, b.continuation_trip_id),
                ]}
                status={b.status}
                approval={b.approval_status}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {data.delays.length ? (
        <section>
          {head(<AlarmClock size={13} aria-hidden="true" />, t("admin.dashboards.vehicle_status.delays", "Trip delays"), data.delays.length)}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {data.delays.map((d) => (
              <IssueItem
                key={d.id}
                when={`${shortDay(d.trip_date)} ${d.time ?? clock(d.reported_at)}`}
                title={`${humanize(d.reason)} · ${minutes(d.estimated_minutes)}`}
                lines={[
                  d.remarks,
                  d.location,
                  d.reported_by ? `${t("admin.dashboards.vehicle_status.reported_by", "Reported by")}: ${d.reported_by.name}` : null,
                  d.supervisor_remarks ? `${t("admin.dashboards.vehicle_status.supervisor", "Supervisor")}: ${d.supervisor_remarks}` : null,
                  tripRef(d.trip_id, null),
                ]}
                status={d.status}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {data.retrips.length ? (
        <section>
          {head(<RotateCcw size={13} aria-hidden="true" />, t("admin.dashboards.vehicle_status.retrips", "Re-trips"), data.retrips.length)}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {data.retrips.map((r) => (
              <IssueItem
                key={r.id}
                when={`${shortDay(r.trip_date)} ${clock(r.requested_at)}`}
                title={r.reason}
                lines={[
                  `${t("admin.dashboards.vehicle_status.pending_stops", "Pending stops")}: ${num(r.pending_bins)} ${t("admin.dashboards.bins_lc", "bins")} · ${num(r.pending_households)} ${t("admin.dashboards.new.households_lc", "households")}`,
                  r.requested_by ? `${t("admin.dashboards.vehicle_status.requested_by", "Requested by")}: ${r.requested_by.name}` : null,
                  r.review_remarks || r.reviewed_at
                    ? `${t("admin.dashboards.new.reviewed", "Reviewed")}${r.reviewed_at ? ` ${dateTime(r.reviewed_at)}` : ""}${r.review_remarks ? `: ${r.review_remarks}` : ""}`
                    : null,
                  tripRef(r.trip_id, r.continuation_trip_id),
                ]}
                status={r.status}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function IssueItem({ when, title, lines, status, approval }: { when: string; title: string; lines: (string | null | undefined)[]; status: string; approval?: string }) {
  const shown = lines.filter(Boolean);
  return (
    <li className="rounded-xl border border-[var(--admin-border)] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className={cn("text-[11.5px] tabular-nums", mutedText)}>{when}</div>
          <div className="text-[13px] font-semibold">{title}</div>
          {shown.map((line, i) => (
            <div key={i} className={cn("text-[12px]", mutedText)}>
              {line}
            </div>
          ))}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Pill tone={statusTone(status)}>{humanize(status)}</Pill>
          {approval ? <Pill tone={statusTone(approval)}>{humanize(approval)}</Pill> : null}
        </div>
      </div>
    </li>
  );
}
