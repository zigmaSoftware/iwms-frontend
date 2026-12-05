import type { HistoryRow, RawVehicle, VehicleDistanceRow, VehicleOption } from "./types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyTableFilters } from "@/utils/tableFilterMatch";

import "./monthlydistance.css";

import {
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
} from "@/components/common/kit";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import { useTranslation } from "react-i18next";
import { Activity, Gauge, Route, Truck } from "lucide-react";
import { useProjectSelector } from "@/contexts/ProjectSelectorContext";
import { ProjectSelectorBar } from "@/components/common/ProjectSelectorBar";
import { FilterBar } from "@/components/common/FilterBar";
import { FilterSection, type ActiveFilterChip } from "@/components/common/ListToolbar";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters, type FilterPart } from "@/components/filters/useOptionFilter";
import { buildTripSummaryUrl, buildVehicleTrackingUrl } from "@/config/gpsApiConfig";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

/* ================= TYPES ================= */


/* ================= CONSTANTS ================= */

// Note: API endpoints are now loaded from project configuration
// Fallback vehicles for when roster API is unavailable

const FALLBACK_VEHICLES: VehicleOption[] = [
  { id: "UP16KT1737", label: "UP16KT1737" },
  { id: "UP16KT1738", label: "UP16KT1738" },
  { id: "UP16KT1739", label: "UP16KT1739" },
];

const CHUNK_SIZE = 6;


/* ================= DATE HELPERS ================= */

const pad = (v: number) => String(v).padStart(2, "0");

const formatMonthInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

const IST_DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
});

const DISPLAY_DAY = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  timeZone: "Asia/Kolkata",
});

const buildMonthDays = (monthValue: string) => {
  const [y, m] = monthValue.split("-").map(Number);
  if (!y || !m) return [];
  const days = new Date(y, m, 0).getDate();
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(y, m - 1, i + 1);
    return {
      iso: IST_DAY_KEY.format(d),
      label: DISPLAY_DAY.format(d).replace(" ", "-"),
    };
  });
};

/* ================= UTILS ================= */

const normalizeVehicle = (r: RawVehicle): VehicleOption | null => {
  const id =
    r?.vehicleId ||
    r?.vehicle_id ||
    r?.vehicleNo ||
    r?.regNo ||
    r?.vehicle_number;
  if (!id) return null;
  return { id: String(id), label: String(id) };
};

const parseTripTimestamp = (v?: number | string) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

const formatCellValue = (v?: number) =>
  typeof v === "number" && v > 0 ? v.toFixed(2) : "-";

/* ===== FIXED CONCURRENCY (NO RACE) ===== */

const runWithConcurrency = async <T,>(
  items: T[],
  limit: number,
  handler: (item: T) => Promise<void>
) => {
  const queue = [...items];

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      if (!item) return;
      await handler(item);
    }
  });

  await Promise.all(workers);
};

/* ================= COMPONENT ================= */

export default function MonthlyDistance() {
  const { t, i18n } = useTranslation();
  const { gpsVehicleTrackingApi, gpsTripSummaryApi, gpsProviderName, gpsFcode, gpsTripUserId, loading: contextLoading } = useProjectSelector();
  const TRACKING_API_URL = buildVehicleTrackingUrl(
    { providerName: gpsProviderName, fcode: gpsFcode },
    gpsVehicleTrackingApi
  );
  const TRIP_SUMMARY_API_URL = gpsTripSummaryApi;
  const [vehicles, setVehicles] = useState<VehicleOption[]>(FALLBACK_VEHICLES);
  const [defaultMonth] = useState(() => formatMonthInput(new Date()));
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [loadingFleet, setLoadingFleet] = useState(false);

  const [fleetRows, setFleetRows] = useState<VehicleDistanceRow[]>([]);
  const [rosterError, setRosterError] = useState("");
  const [fetchError, setFetchError] = useState("");
  const isLoading = loadingVehicles || loadingFleet;

  // The month is required: the Filters panel edits a draft, Reset (and
  // removing the chip) goes back to the current month.
  const monthFilter = useDraftFilter({ empty: { month: defaultMonth } });
  const monthChips: ActiveFilterChip[] =
    monthFilter.applied.month !== defaultMonth
      ? [
          {
            key: "month",
            label: t("admin.reports.monthly_distance.filters.month"),
            value: monthFilter.applied.month,
            onRemove: () => monthFilter.commit({ month: defaultMonth }),
          },
        ]
      : [];
  const monthFilterPart: FilterPart = {
    field: (
      <FilterSection label={t("admin.reports.monthly_distance.filters.month")}>
        <input
          type="month"
          value={monthFilter.draft.month}
          onChange={(e) => monthFilter.setField("month", e.target.value)}
          className="h-9 w-full rounded-lg border border-input bg-background px-3 text-[13px]"
          aria-label={t("admin.reports.monthly_distance.filters.month")}
        />
      </FilterSection>
    ),
    chips: monthChips,
    count: monthChips.length,
    // an emptied month input falls back to the current month
    apply: () => monthFilter.commit({ month: monthFilter.draft.month || defaultMonth }),
    reset: () => monthFilter.commit({ month: defaultMonth }),
  };
  const selectedMonth = monthFilter.applied.month;

  /* ===== PrimeReact Filters ===== */

  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [filters, setFilters] = useState<any>({
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
  });

  /* ===== VEHICLE + MONTH CACHE ===== */

  const cacheRef = useRef<Record<string, VehicleDistanceRow>>({});
  const requestIdRef = useRef(0);

  const monthDays = useMemo(
    () => buildMonthDays(selectedMonth),
    [selectedMonth]
  );

  const monthHeadline = useMemo(() => {
    const [y, m] = selectedMonth.split("-").map(Number);
    const formatter = new Intl.DateTimeFormat(i18n.language || "en-US", {
      month: "long",
      year: "numeric",
    });
    return y && m
      ? formatter.format(new Date(y, m - 1, 1))
      : "";
  }, [i18n.language, selectedMonth]);

  // Day column headers in the active language (en keeps the en-GB "01-Jan" style).
  const dayLabels = useMemo(() => {
    const lang = i18n.language || "en";
    const formatter = new Intl.DateTimeFormat(lang.startsWith("en") ? "en-GB" : lang, {
      day: "2-digit",
      month: "short",
      timeZone: "Asia/Kolkata",
    });
    const map: Record<string, string> = {};
    const [y, m] = selectedMonth.split("-").map(Number);
    monthDays.forEach((d, i) => {
      map[d.iso] =
        y && m ? formatter.format(new Date(y, m - 1, i + 1)).replace(" ", "-") : d.label;
    });
    return map;
  }, [i18n.language, monthDays, selectedMonth]);

  /* ================= LOAD VEHICLES ================= */

  useEffect(() => {
    setLoadingVehicles(true);
    if (!TRACKING_API_URL) {
      setVehicles([]);
      setLoadingVehicles(false);
      return;
    }

    fetch(TRACKING_API_URL)
      .then((r) => r.json())
      .then((res) => {
        const list = (Array.isArray(res) ? res : res?.data || [])
          .map(normalizeVehicle)
          .filter(Boolean) as VehicleOption[];

        const deduped = Array.from(
          new Map(list.map((item) => [item.id, item])).values(),
        );

        setVehicles(deduped.length ? deduped : FALLBACK_VEHICLES);
        setRosterError(
          deduped.length ? "" : "admin.reports.monthly_distance.error_fallback",
        );
      })
      .catch(() => {
        setVehicles(FALLBACK_VEHICLES);
        setRosterError("admin.reports.monthly_distance.error_unavailable");
      })
      .finally(() => {
        setLoadingVehicles(false);
      });
  }, [TRACKING_API_URL]);

  /* ================= FETCH MONTH DATA (FAST) ================= */

  const fetchFleetData = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (!vehicles.length || !monthDays.length) {
      if (requestId === requestIdRef.current) {
        setLoadingFleet(false);
      }
      return;
    }

    setFleetRows([]);
    setFetchError("");
    setLoadingFleet(true);

    const [y, m] = selectedMonth.split("-").map(Number);
    const from = new Date(y, m - 1, 1).getTime();
    const to = new Date(y, m, 0, 23, 59, 59).getTime();

    const rowMap = new Map<string, VehicleDistanceRow>();

    const commitRow = (row: VehicleDistanceRow) => {
      if (requestId !== requestIdRef.current) return;
      rowMap.set(row.vehicleId, row);
      setFleetRows((prev) => {
        if (requestId !== requestIdRef.current) return prev;
        return Array.from(rowMap.values()).sort((a, b) =>
          a.vehicleId.localeCompare(b.vehicleId)
        );
      });
    };

    try {
      await runWithConcurrency(vehicles, CHUNK_SIZE, async (v) => {
        if (requestId !== requestIdRef.current) return;
        const cacheKey = `${selectedMonth}_${v.id}`;

        if (cacheRef.current[cacheKey]) {
          commitRow(cacheRef.current[cacheKey]);
          return;
        }

        try {
          const url = buildTripSummaryUrl(
            v.id,
            from,
            to,
            { userId: gpsTripUserId, duration: "0" },
            TRIP_SUMMARY_API_URL
          );
          const res = await fetch(url);
          const json = await res.json();

          const history: HistoryRow[] =
            json?.data?.historyConsilated || [];

          const totals: Record<string, number> = {};
          monthDays.forEach((d) => (totals[d.iso] = 0));

          for (const h of history) {
            const ts = parseTripTimestamp(h.startTime ?? h.endTime);
            if (!ts) continue;
            const key = IST_DAY_KEY.format(ts);
            if (key in totals) {
              totals[key] += Number(h.tripDistance || 0);
            }
          }

          const total = Object.values(totals).reduce((a, b) => a + b, 0);

          const row: VehicleDistanceRow = {
            vehicleId: v.id,
            vehicleName: v.label,
            distances: totals,
            total,
          };

          cacheRef.current[cacheKey] = row;

          commitRow(row);
        } catch {
          if (requestId === requestIdRef.current) {
            setFetchError("admin.reports.monthly_distance.error_partial");
          }
        }
      });
    } finally {
      if (requestId === requestIdRef.current) {
        setLoadingFleet(false);
      }
    }
  }, [vehicles, monthDays, selectedMonth, TRIP_SUMMARY_API_URL, gpsTripUserId]);

  useEffect(() => {
    fetchFleetData();
  }, [fetchFleetData]);

  /* ================= SEARCH ================= */

  const onGlobalFilterChange = (value: string) => {
    setFilters({ global: { value, matchMode: FilterMatchMode.CONTAINS } });
    setGlobalFilterValue(value);
  };

  const filteredRows = useMemo(
    () => applyTableFilters(fleetRows, filters, ["vehicleId"]),
    [fleetRows, filters],
  );

  /* ================= EXPORT ================= */
  const exportLabels = useMemo(
    () => ({
      index: t("admin.reports.monthly_distance.columns.index"),
      vehicle: t("admin.reports.monthly_distance.columns.vehicle_id"),
      total: t("admin.reports.monthly_distance.columns.total"),
      sheetName: t("admin.reports.monthly_distance.export_sheet"),
      filePrefix: t("admin.reports.monthly_distance.export_file_prefix"),
    }),
    [i18n.language, t],
  );

  const exportRows = useMemo(
    () => filteredRows.map((r, i) => {
      const rec: Record<string, string> = {
        [exportLabels.index]: String(i + 1),
        [exportLabels.vehicle]: r.vehicleId,
      };
      monthDays.forEach((d) => {
        rec[dayLabels[d.iso] ?? d.label] = formatCellValue(r.distances[d.iso]);
      });
      rec[exportLabels.total] = formatCellValue(r.total);
      return rec;
    }),
    [dayLabels, exportLabels, filteredRows, monthDays],
  );

  /* ===== Per-vehicle summaries (row) and fleet stats (cards) ===== */
  const activeDays = (row: VehicleDistanceRow) =>
    monthDays.filter((d) => (row.distances[d.iso] ?? 0) > 0).length;
  const bestDay = (row: VehicleDistanceRow) => {
    let best: { iso: string; km: number } | null = null;
    monthDays.forEach((d) => {
      const km = row.distances[d.iso] ?? 0;
      if (km > 0 && (!best || km > best.km)) best = { iso: d.iso, km };
    });
    return best as { iso: string; km: number } | null;
  };

  const fleetStats = useMemo(() => {
    const total = fleetRows.reduce((sum, row) => sum + (row.total || 0), 0);
    const moving = fleetRows.filter((row) => row.total > 0).length;
    return {
      total,
      moving,
      average: fleetRows.length ? total / fleetRows.length : 0,
    };
  }, [fleetRows]);

  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  /** Refresh skips the per-month cache so distances are re-fetched. */
  const refresh = () => {
    Object.keys(cacheRef.current)
      .filter((key) => key.startsWith(`${selectedMonth}_`))
      .forEach((key) => delete cacheRef.current[key]);
    return fetchFleetData();
  };

  /* The 28–31 day columns used to scroll sideways; they now live in the
     expand panel as a day grid. Export still has every day column. */
  const dayGrid = (row: VehicleDistanceRow) => (
    <div className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-11">
      {monthDays.map((d) => {
        const km = row.distances[d.iso] ?? 0;
        return (
          <div
            key={d.iso}
            className={`rounded-lg border px-2 py-1.5 text-center ${
              km > 0
                ? "border-green-200 bg-green-50 dark:border-green-500/30 dark:bg-green-500/10"
                : "border-border bg-card"
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
              {dayLabels[d.iso] ?? d.label}
            </div>
            <div className={`text-[13px] font-semibold tabular-nums ${km > 0 ? "text-gray-900 dark:text-gray-100" : "text-gray-300 dark:text-gray-600"}`}>
              {formatCellValue(km)}
            </div>
          </div>
        );
      })}
    </div>
  );

  /* ================= UI ================= */

  if (!contextLoading && (!TRACKING_API_URL || !TRIP_SUMMARY_API_URL)) {
    return (
      <div className="p-3">
        <ProjectSelectorBar />
        <div className="flex flex-col items-center justify-center py-20 text-gray-400">
          <p className="text-base font-medium">{t("admin.reports.monthly_distance.gps_not_configured")}</p>
          <p className="text-sm mt-1">{t("admin.reports.monthly_distance.gps_not_configured_hint")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-4">
      <ProjectSelectorBar />
      <PageHeader
        title={t("admin.reports.monthly_distance.title_with_unit")}
        subtitle={monthHeadline}
        actions={<ExportSlot slotRef={setExportSlot} />}
      />

      {rosterError && (
        <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[13px] text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">
          {t(rosterError)}
        </div>
      )}
      {fetchError && (
        <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
          {t(fetchError)}
        </div>
      )}

      <StatGrid>
        <StatCard index={0} icon={Truck} tone="primary" label="Vehicles" value={fleetRows.length} loading={isLoading && fleetRows.length === 0} trend={monthHeadline} />
        <StatCard index={1} icon={Route} tone="secondary" label="Fleet distance" value={fleetStats.total} decimals={2} suffix=" km" loading={isLoading && fleetRows.length === 0} trend="All vehicles this month" />
        <StatCard index={2} icon={Gauge} tone="blue" label="Avg. per vehicle" value={fleetStats.average} decimals={2} suffix=" km" loading={isLoading && fleetRows.length === 0} trend="Monthly distance" />
        <StatCard
          index={3}
          icon={Activity}
          tone="amber"
          label="Vehicles moved"
          value={fleetStats.moving}
          loading={isLoading && fleetRows.length === 0}
          trend={fleetRows.length - fleetStats.moving > 0 ? `${fleetRows.length - fleetStats.moving} with no distance` : "All vehicles moved"}
          trendTone={fleetRows.length - fleetStats.moving > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <div className="relative">
        {isLoading ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/70 backdrop-blur-sm dark:bg-black/40">
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-lg">
              <div className="relative h-7 w-7">
                <Truck className="h-6 w-6 animate-bounce text-green-600" />
                <span className="absolute -bottom-1 left-0 right-0 h-1 animate-pulse rounded-full bg-green-200" />
              </div>
              <div className="text-sm">
                <div className="font-semibold text-gray-800 dark:text-gray-100">
                  {loadingFleet
                    ? t("admin.reports.monthly_distance.loading_distances")
                    : t("admin.reports.monthly_distance.loading_vehicles")}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t("admin.reports.monthly_distance.title")}
                </div>
              </div>
            </div>
          </div>
        ) : null}
        <ExpandableDataTable<VehicleDistanceRow>
          value={fleetRows}
          dataKey="vehicleId"
          exportRows={exportRows}
          exportSheetName={exportLabels.sheetName}
          documentsSlot={exportSlot}
          onRefresh={refresh}
          renderDetail={dayGrid}
          loading={false}
          paginator
          rows={10}
          rowsPerPageOptions={[5, 10, 25, 50]}
          filters={filters}
          header={
            <FilterBar
              searchValue={globalFilterValue}
              onSearchChange={onGlobalFilterChange}
              searchPlaceholder={t("admin.reports.monthly_distance.search_placeholder")}
            />
          }
          stripedRows
          showGridlines
          globalFilterFields={["vehicleId"]}
          filterPanel={combineFilters(monthFilterPart)}
          className="p-datatable-sm"
        >
          <Column
            header={t("admin.reports.monthly_distance.columns.index")}
            body={(_, o) => o.rowIndex + 1}
            style={{ width: "4.5rem" }}
          />
          <Column
            field="vehicleId"
            header={t("admin.reports.monthly_distance.columns.vehicle_id")}
            sortable
            body={(r: VehicleDistanceRow) => <span className="font-semibold">{r.vehicleId}</span>}
          />
          <Column
            field="total"
            header={t("admin.reports.monthly_distance.columns.total")}
            sortable
            style={{ width: "16%" }}
            body={(r: VehicleDistanceRow) => (
              <span className="font-semibold tabular-nums">{formatCellValue(r.total)}</span>
            )}
          />
          <Column
            header="Active days"
            style={{ width: "14%" }}
            body={(r: VehicleDistanceRow) => `${activeDays(r)} / ${monthDays.length}`}
          />
          <Column
            header="Best day"
            style={{ width: "18%" }}
            body={(r: VehicleDistanceRow) => {
              const best = bestDay(r);
              return best ? (
                <span>
                  {dayLabels[best.iso] ?? best.iso}{" "}
                  <span className="text-gray-400">·</span>{" "}
                  <span className="tabular-nums">{best.km.toFixed(2)}</span>
                </span>
              ) : (
                "-"
              );
            }}
          />
        </ExpandableDataTable>
      </div>
    </div>
  );
}
