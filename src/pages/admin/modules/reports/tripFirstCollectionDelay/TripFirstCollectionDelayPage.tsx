import type {
  DelayStatus,
  TripFirstCollectionDelayResponse,
  TripFirstCollectionDelayRow,
} from "./types";
import { useEffect, useMemo, useState } from "react";
import ReportMultiSelect from "../wasteReports/ReportMultiSelect";
import { api } from "@/api";
import { zoneApi } from "@/helpers/admin";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import { exportRecordsToExcel } from "@/utils/exportExcel";
import { downloadRecordsPdf } from "@/utils/exportPdf";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";

const REPORT_URL = "/reports/trip-first-collection-delay/";
const THRESHOLD_OPTIONS = [15, 30, 45, 60, 90, 120];

type StatusTab = "all" | DelayStatus;

const STATUS_TABS: { key: StatusTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "delayed", label: "Delayed" },
  { key: "on_time", label: "On time" },
  { key: "no_collection", label: "No collection" },
];

const STATUS_LABEL: Record<DelayStatus, string> = {
  delayed: "Delayed",
  on_time: "On time",
  no_collection: "No collection",
};

const STATUS_BADGE: Record<DelayStatus, string> = {
  delayed: "bg-red-50 text-red-700 ring-red-200",
  on_time: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  no_collection: "bg-amber-50 text-amber-700 ring-amber-200",
};

const emptyReport: TripFirstCollectionDelayResponse = {
  period: { from_date: "", to_date: "" },
  threshold_minutes: 60,
  kpis: {
    trips: 0,
    delayed: 0,
    on_time: 0,
    no_collection: 0,
    punch_missing: 0,
    delayed_percent: 0,
    avg_delay_minutes: null,
    avg_punch_to_start_minutes: null,
    avg_start_to_first_collection_minutes: null,
    max_delay_minutes: null,
    max_delay_trip_id: null,
  },
  status_counts: { all: 0, delayed: 0, on_time: 0, no_collection: 0 },
  staff_breakdown: [],
  results: [],
  count: 0,
};

/* ── Helpers ─────────────────────────────────────────────────────── */
const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const defaultRange = () => {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - 6);
  return { from: isoDate(from), to: isoDate(to) };
};

const fmt = (n?: number | null) => (typeof n === "number" ? n.toLocaleString("en-IN") : "—");

/** 105 → "1 h 45 m"; 20 → "20 m". */
const fmtMins = (m?: number | null) => {
  if (m == null) return "—";
  const mins = Math.round(m);
  if (mins < 60) return `${mins} m`;
  const h = Math.floor(mins / 60);
  const rest = mins % 60;
  return rest ? `${h} h ${rest} m` : `${h} h`;
};

const fmtDate = (value: string) =>
  value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "";

const fmtClock = (value?: string | null) =>
  value
    ? new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })
    : "—";

const crewLabel = (r: TripFirstCollectionDelayRow) =>
  [r.driver_name, r.operator_name].filter(Boolean).join(" / ") || "—";

const measuredFromLabel = (r: TripFirstCollectionDelayRow) =>
  r.delay_measured_from === "punch" ? "from punch" : r.delay_measured_from === "trip_start" ? "from trip start" : "";

const delayLabel = (r: TripFirstCollectionDelayRow) => {
  if (r.delay_minutes != null) return fmtMins(r.delay_minutes);
  if (r.pending_minutes != null) return `${fmtMins(r.pending_minutes)} so far`;
  return "—";
};

const resolveId = (record: Record<string, unknown>): string => String(record?.unique_id ?? record?.id ?? "");
const toRecordList = (value: unknown): Record<string, unknown>[] => {
  if (Array.isArray(value)) return value.filter((x) => x && typeof x === "object");
  const r = (value as { results?: unknown } | null)?.results;
  return Array.isArray(r) ? r.filter((x) => x && typeof x === "object") : [];
};

type Filters = {
  fromDate: string;
  toDate: string;
  zoneIds: string[];
  threshold: number;
};

const initialFilters = (): Filters => {
  const range = defaultRange();
  return { fromDate: range.from, toDate: range.to, zoneIds: [], threshold: 60 };
};

/* ══════════════════════════════════════════════════════════════════
    MAIN PAGE
══════════════════════════════════════════════════════════════════ */
export default function TripFirstCollectionDelayPage() {
  const { t } = useTranslation();

  const {
    companyUniqueId,
    projectId,
    companies,
    projects,
    companiesLoaded,
    projectsLoaded,
    isSuperAdmin,
    showAllProjectsOption,
    onCompanyChange,
    setProjectId,
  } = useCompanyProjectSelection({ isEdit: false, defaultToAll: true });

  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [zoneRecords, setZoneRecords] = useState<Record<string, unknown>[]>([]);

  const [report, setReport] = useState<TripFirstCollectionDelayResponse>(emptyReport);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState<"" | "excel" | "pdf">("");

  const [bottomTab, setBottomTab] = useState<"trips" | "staff">("trips");
  const [activeTab, setActiveTab] = useState<StatusTab>("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  /* ── zone options follow the company/project scope ── */
  useEffect(() => {
    let active = true;
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    zoneApi
      .readAll({ params })
      .then((v) => active && setZoneRecords(toRecordList(v)))
      .catch(() => active && setZoneRecords([]));
    setFilters((f) => (f.zoneIds.length ? { ...f, zoneIds: [] } : f));
    return () => {
      active = false;
    };
  }, [companyUniqueId, projectId]);

  const zoneOptions = useMemo(
    () =>
      zoneRecords
        .filter((r) => resolveId(r))
        .map((r) => ({ value: resolveId(r), label: String(r.zone_name ?? r.name ?? resolveId(r)) })),
    [zoneRecords],
  );

  const buildParams = (): Record<string, string> => {
    const params: Record<string, string> = {
      from_date: filters.fromDate,
      to_date: filters.toDate,
      threshold_minutes: String(filters.threshold),
    };
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (filters.zoneIds.length) params.zone_id = filters.zoneIds.join(",");
    if (activeTab !== "all") params.status = activeTab;
    if (search) params.search = search;
    return params;
  };

  const fetchReport = async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get<TripFirstCollectionDelayResponse>(REPORT_URL, {
        params: { ...buildParams(), page: String(page), limit: String(pageSize) },
      });
      setReport({ ...emptyReport, ...data });
    } catch {
      setReport(emptyReport);
      setError("Unable to load the first collection delay report.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, companyUniqueId, projectId, activeTab, search, page, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [filters, companyUniqueId, projectId, activeTab, search, pageSize]);

  const setFilter = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  /* ── derived ── */
  const { kpis, period } = report;
  const pageCount = Math.max(1, Math.ceil(report.count / pageSize));
  const visiblePages = useMemo(() => {
    const visibleCount = Math.min(5, pageCount);
    const start = Math.max(1, Math.min(page - 2, pageCount - visibleCount + 1));
    return Array.from({ length: visibleCount }, (_, i) => start + i);
  }, [page, pageCount]);
  const firstRow = report.count ? (page - 1) * pageSize + 1 : 0;
  const lastRow = Math.min(page * pageSize, report.count);
  const periodLabel = period.from_date ? `${fmtDate(period.from_date)} – ${fmtDate(period.to_date)}` : "";

  /* ── exports ── */
  const fetchExportRows = async () => {
    const { data } = await api.get<TripFirstCollectionDelayResponse>(REPORT_URL, {
      params: { ...buildParams(), export: "1" },
    });
    return (data?.results ?? []).map((r) => ({
      Date: fmtDate(r.trip_date),
      Trip: r.trip_id,
      "Trip plan": r.trip_plan_name || "—",
      Zone: r.zone_name || "—",
      Vehicle: r.vehicle_no || "—",
      Driver: r.driver_name || "—",
      Operator: r.operator_name || "—",
      "Attendance punch": r.punch_at ? `${fmtClock(r.punch_at)}${r.punch_by_name ? ` (${r.punch_by_name})` : ""}` : r.punch_missing ? "Not punched" : "—",
      "Trip start": fmtClock(r.trip_start_at),
      "First collection": fmtClock(r.first_collection_at),
      "Punch → start": fmtMins(r.punch_to_start_minutes),
      "Start → first collection": fmtMins(r.start_to_first_collection_minutes),
      "Punch → first collection": fmtMins(r.punch_to_first_collection_minutes),
      "Delay (min)": r.delay_minutes ?? (r.pending_minutes != null ? `${r.pending_minutes} so far` : "—"),
      "Measured from": measuredFromLabel(r) || "—",
      Status: STATUS_LABEL[r.status],
    }));
  };

  const exportTitle = `First Collection Delay (${fmtDate(period.from_date)} to ${fmtDate(period.to_date)}, threshold ${report.threshold_minutes} min)`;
  const exportFile = `first-collection-delay-${period.from_date}-to-${period.to_date}`;

  const handleExcel = async () => {
    setExporting("excel");
    try {
      const rows = await fetchExportRows();
      await exportRecordsToExcel(rows, `${exportFile}.xlsx`, "First Collection Delay");
    } catch {
      Swal.fire(t("common.error"), "Failed to export the report.", "error");
    } finally {
      setExporting("");
    }
  };

  const handlePdf = async () => {
    setExporting("pdf");
    try {
      const rows = await fetchExportRows();
      if (!rows.length) {
        Swal.fire(t("common.error"), "There are no trips to download for these filters.", "info");
        return;
      }
      const columns = Object.keys(rows[0]).map((key) => ({ key, label: key }));
      await downloadRecordsPdf({ title: exportTitle, filename: exportFile, rows, columns });
    } catch {
      Swal.fire(t("common.error"), "Failed to download the PDF.", "error");
    } finally {
      setExporting("");
    }
  };

  /* ── styles ── */
  const card = "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm";
  const label = "mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400";
  const fieldCls = "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-teal-100";
  const iconBtn = "flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50";
  const th = "px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-left whitespace-nowrap";
  const td = "px-3 py-2 text-xs whitespace-nowrap";
  const spinner = (
    <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 text-xs text-slate-400">
      <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-slate-200 border-t-teal-600" />
      Loading…
    </div>
  );
  const empty = (msg: string) => <div className="flex h-full min-h-[160px] items-center justify-center text-xs text-slate-400">{msg}</div>;

  const kpiTiles = [
    { label: "Trips analysed", value: fmt(kpis.trips), sub: `${fmt(kpis.on_time)} on time`, tone: "text-slate-900" },
    { label: "Delayed", value: fmt(kpis.delayed), sub: `${kpis.delayed_percent.toFixed(1)}% over ${report.threshold_minutes} min`, tone: "text-red-600" },
    { label: "No collection", value: fmt(kpis.no_collection), sub: "punched / started, nothing collected", tone: "text-amber-600" },
    { label: "Avg delay", value: fmtMins(kpis.avg_delay_minutes), sub: "to first collection", tone: "text-sky-700" },
    { label: "Avg punch → start", value: fmtMins(kpis.avg_punch_to_start_minutes), sub: `start → collection ${fmtMins(kpis.avg_start_to_first_collection_minutes)}`, tone: "text-violet-700" },
    { label: "Worst delay", value: fmtMins(kpis.max_delay_minutes), sub: kpis.max_delay_trip_id ?? "—", tone: "text-red-700" },
  ];

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-[#F5F7FB] p-4 font-sans text-slate-900">
      {/* ── header ── */}
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">First Collection Delay</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Attendance punch / trip start to first collection{periodLabel && ` · ${periodLabel}`}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <div className="shrink-0">
            <span className={label}>Date range</span>
            <div className={`${fieldCls} flex items-center gap-1`}>
              <input
                type="date"
                value={filters.fromDate}
                max={filters.toDate || undefined}
                onChange={(e) => setFilter({ fromDate: e.target.value })}
                aria-label="From date"
                className="w-[104px] bg-transparent outline-none"
              />
              <span className="text-slate-400">–</span>
              <input
                type="date"
                value={filters.toDate}
                min={filters.fromDate || undefined}
                max={isoDate(new Date())}
                onChange={(e) => setFilter({ toDate: e.target.value })}
                aria-label="To date"
                className="w-[104px] bg-transparent outline-none"
              />
            </div>
          </div>

          {isSuperAdmin && (
            <div>
              <span className={label}>Company</span>
              <select value={companyUniqueId} onChange={(e) => onCompanyChange(e.target.value)} disabled={!companiesLoaded} className={`${fieldCls} max-w-[160px]`}>
                <option value="">All companies</option>
                {companies.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          )}
          <div>
            <span className={label}>Project</span>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={!projectsLoaded} className={`${fieldCls} max-w-[160px]`}>
              {showAllProjectsOption && <option value="">All projects</option>}
              {projects.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="w-[160px]">
            <span className={label}>Zone</span>
            <ReportMultiSelect
              value={filters.zoneIds}
              onChange={(zoneIds) => setFilter({ zoneIds })}
              options={zoneOptions}
              placeholder="All zones"
              ariaLabel="Zones"
            />
          </div>
          <div>
            <span className={label}>Delayed after</span>
            <select value={filters.threshold} onChange={(e) => setFilter({ threshold: Number(e.target.value) })} className={fieldCls}>
              {THRESHOLD_OPTIONS.map((m) => <option key={m} value={m}>{fmtMins(m)}</option>)}
            </select>
          </div>

          <button type="button" onClick={() => void fetchReport()} disabled={loading} className={iconBtn} aria-label="Refresh" title="Refresh">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button type="button" onClick={() => setFilters(initialFilters())} className={iconBtn} title="Reset filters (last 7 days, 1 h threshold)" aria-label="Reset filters">
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => window.print()} className={iconBtn} title="Print">
            <Printer className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={handleExcel} disabled={!report.count || !!exporting} className={iconBtn} title="Download Excel">
            <FileSpreadsheet className="h-3.5 w-3.5" /> {exporting === "excel" ? "…" : "Excel"}
          </button>
          <button type="button" onClick={handlePdf} disabled={!report.count || !!exporting} className={iconBtn} title="Download PDF">
            <Download className="h-3.5 w-3.5" /> {exporting === "pdf" ? "…" : "PDF"}
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>}

      {/* ── KPI strip ── */}
      <div className="grid shrink-0 grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpiTiles.map((k) => (
          <div key={k.label} className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">{k.label}</p>
            {loading ? (
              <>
                <span className="mt-2 block h-6 w-16 animate-pulse rounded-md bg-slate-100" />
                <span className="mt-2 block h-3 w-28 animate-pulse rounded-md bg-slate-100" />
              </>
            ) : (
              <>
                <p className={`mt-1 text-2xl font-bold tabular-nums tracking-tight ${k.tone}`}>{k.value}</p>
                <p className="mt-0.5 truncate text-[11px] text-slate-400" title={k.sub}>{k.sub}</p>
              </>
            )}
          </div>
        ))}
      </div>

      <p className="text-[11px] text-slate-500">
        A crew's first trip of the day is timed from its earliest attendance IN punch; later trips (and first trips with no punch) are timed from the trip start.
        The clock stops at the first bin / household stop marked collected.
      </p>

      {/* ── trips / staff ── */}
      <div className={`${card} min-h-[420px]`}>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              {([
                { key: "trips", label: "Trip register" },
                { key: "staff", label: "By staff" },
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setBottomTab(tab.key)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${bottomTab === tab.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-400"}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {bottomTab === "trips" && (
              <div className="flex flex-wrap gap-1 print:hidden" role="group" aria-label="Filter by status">
                {STATUS_TABS.map((tab) => {
                  const selected = tab.key === activeTab;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors ${
                        selected ? "border-teal-700 bg-teal-700 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {tab.label}
                      <span className={`rounded px-1 tabular-nums ${selected ? "bg-white/20" : "bg-slate-100"}`}>{fmt(report.status_counts[tab.key])}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {bottomTab === "trips" ? (
            <form
              className="flex h-8 w-64 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 print:hidden"
              onSubmit={(e) => {
                e.preventDefault();
                setSearch(searchInput.trim());
              }}
            >
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value) setSearch("");
                }}
                placeholder="Search trip, vehicle or staff"
                aria-label="Search trip, vehicle or staff"
                className="w-full bg-transparent text-xs outline-none"
              />
            </form>
          ) : (
            <span className="text-[11px] text-slate-400">{fmt(report.staff_breakdown.length)} staff · most delays first</span>
          )}
        </div>

        <div className="m-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200">
          <div className="min-h-0 flex-1 overflow-auto">
            {bottomTab === "trips" ? (
              loading && !report.results.length ? spinner : !report.results.length ? empty("No trips with a punch, start or collection in this period.") : (
                <table className="min-w-full">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-slate-400">
                    <tr>
                      <th className={th}>Date</th>
                      <th className={th}>Trip / Vehicle</th>
                      <th className={th}>Crew (Driver / Operator)</th>
                      <th className={th}>Punch</th>
                      <th className={th}>Trip start</th>
                      <th className={th}>First collection</th>
                      <th className={`${th} text-right`}>Punch → start</th>
                      <th className={`${th} text-right`}>Start → 1st coll.</th>
                      <th className={`${th} text-right`}>Delay</th>
                      <th className={th}>Status</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y divide-slate-100 ${loading ? "opacity-50" : ""}`}>
                    {report.results.map((r) => (
                      <tr key={r.trip_id} className="hover:bg-slate-50">
                        <td className={`${td} text-slate-500`}>{fmtDate(r.trip_date)}</td>
                        <td className={td}>
                          <div className="font-semibold text-slate-800">{r.trip_id}</div>
                          <div className="text-[11px] text-slate-400">
                            {[r.vehicle_no, r.trip_plan_name, r.zone_name].filter(Boolean).join(" · ") || "—"}
                            {!r.is_first_trip_of_day && <span className="ml-1 rounded bg-slate-100 px-1 text-slate-500">later trip</span>}
                          </div>
                        </td>
                        <td className={`${td} text-slate-700`}>{crewLabel(r)}</td>
                        <td className={td}>
                          {r.punch_at ? (
                            <span title={r.punch_by_name ? `Punched by ${r.punch_by_name}` : undefined} className="tabular-nums text-slate-700">{fmtClock(r.punch_at)}</span>
                          ) : r.punch_missing ? (
                            <span className="text-[11px] font-semibold text-orange-600">Not punched</span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className={`${td} tabular-nums text-slate-700`}>{fmtClock(r.trip_start_at)}</td>
                        <td className={`${td} tabular-nums text-slate-700`}>{fmtClock(r.first_collection_at)}</td>
                        <td className={`${td} text-right tabular-nums text-slate-600`}>{fmtMins(r.punch_to_start_minutes)}</td>
                        <td className={`${td} text-right tabular-nums text-slate-600`}>{fmtMins(r.start_to_first_collection_minutes)}</td>
                        <td className={`${td} text-right`}>
                          <div className={`font-bold tabular-nums ${r.status === "delayed" ? "text-red-600" : r.status === "no_collection" ? "text-amber-700" : "text-slate-800"}`}>{delayLabel(r)}</div>
                          <div className="text-[10px] text-slate-400">{measuredFromLabel(r)}</div>
                        </td>
                        <td className={td}>
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_BADGE[r.status]}`}>
                            {STATUS_LABEL[r.status]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : loading && !report.staff_breakdown.length ? spinner : !report.staff_breakdown.length ? empty("No staff activity in this period.") : (
              <table className="min-w-full">
                <thead className="sticky top-0 z-10 bg-slate-50 text-slate-400">
                  <tr>
                    <th className={th}>Staff</th>
                    <th className={th}>Role</th>
                    <th className={`${th} text-right`}>Trips</th>
                    <th className={`${th} text-right`}>Delayed</th>
                    <th className={`${th} text-right`}>No collection</th>
                    <th className={`${th} text-right`}>Not punched</th>
                    <th className={`${th} text-right`}>Avg delay</th>
                    <th className={`${th} text-right`}>Worst delay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.staff_breakdown.map((s) => (
                    <tr key={s.staff_id} className="hover:bg-slate-50">
                      <td className={`${td} font-semibold text-slate-800`}>{s.staff_name}</td>
                      <td className={`${td} text-slate-500`}>{s.roles.join(", ")}</td>
                      <td className={`${td} text-right tabular-nums text-slate-600`}>{fmt(s.trips)}</td>
                      <td className={`${td} text-right font-semibold tabular-nums text-red-600`}>{fmt(s.delayed)}</td>
                      <td className={`${td} text-right tabular-nums text-amber-700`}>{fmt(s.no_collection)}</td>
                      <td className={`${td} text-right tabular-nums text-orange-600`}>{fmt(s.punch_missing)}</td>
                      <td className={`${td} text-right tabular-nums text-slate-700`}>{fmtMins(s.avg_delay_minutes)}</td>
                      <td className={`${td} text-right font-semibold tabular-nums text-slate-800`}>{fmtMins(s.max_delay_minutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {bottomTab === "trips" && report.count > 0 && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 print:hidden">
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>Showing {firstRow}–{lastRow} of {fmt(report.count)}</span>
                <span className="inline-flex items-center gap-0.5" role="group" aria-label="Rows per page">
                  {[10, 25, 50, 100].map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setPageSize(size)}
                      aria-pressed={pageSize === size}
                      className={`h-6 rounded-md border px-1.5 text-[11px] font-semibold tabular-nums ${
                        pageSize === size ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-500"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                  <span className="ml-1">/ page</span>
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 disabled:opacity-40" aria-label="Previous page">
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                {visiblePages.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-current={n === page ? "page" : undefined}
                    onClick={() => setPage(n)}
                    className={`h-6 min-w-6 rounded-md border px-1.5 text-[11px] font-semibold tabular-nums ${
                      n === page ? "border-teal-700 bg-teal-700 text-white" : "border-slate-200 text-slate-600"
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button type="button" onClick={() => setPage((p) => Math.min(pageCount, p + 1))} disabled={page >= pageCount} className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 disabled:opacity-40" aria-label="Next page">
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
