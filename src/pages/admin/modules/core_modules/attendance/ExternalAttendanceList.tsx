import { useCallback, useEffect, useMemo, useState } from "react";
import { FilterMatchMode } from "primereact/api";
import { Column } from "primereact/column";
import type { DataTableFilterMeta } from "primereact/datatable";

import { api } from "@/api";
import {
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  type DetailField,
} from "@/components/common/kit";
import { CalendarDays, Fingerprint, ScanFace, Users } from "lucide-react";
import Swal from "@/lib/notify";
import { FilterBar } from "@/components/common/FilterBar";
import { StackCell } from "@/components/common/TableCells";
import { FilterSection, type ActiveFilterChip } from "@/components/common/ListToolbar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { applyTableFilters } from "@/utils/tableFilterMatch";

const GLOBAL_FIELDS = [
  "emp_id",
  "employee_id",
  "name",
  "employee_name",
  "recognition_date",
  "recognition_time",
  "records",
  "punch_type",
];

type AttendanceRecord = Record<string, unknown>;

type AttendanceResponse = {
  company_name: string;
  project_name: string;
  count: number;
  records: AttendanceRecord[];
};

type ApiError = {
  response?: {
    data?: {
      detail?: string;
    };
  };
};

const today = () => new Date().toISOString().slice(0, 10);

const DATE_INPUT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-background px-3 text-[13px]";

const text = (row: AttendanceRecord, ...keys: string[]) => {
  for (const key of keys) {
    const value = row[key];
    if (value !== null && value !== undefined && value !== "")
      return String(value);
  }
  return "-";
};

/** "2026-11-30 00:00:00" / "2026-11-30T05:45:20" → "2026-11-30". */
const recognitionDate = (row: AttendanceRecord) => {
  const value = text(row, "recognition_date", "date", "records");
  return value === "-" ? value : value.split(/[ T]/)[0];
};

/** Seconds since midnight (the provider's `recognition_time`, e.g. 20720)
 *  → "05:45:20". */
const secondsToClock = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), Math.floor(seconds % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");

/** The actual punch time. The provider sends it in `records`
 *  ("2026-11-30 05:45:20"); `recognition_time` is the same instant as
 *  seconds since midnight and is only the fallback. */
const punchTime = (row: AttendanceRecord) => {
  const records = text(row, "records");
  if (records !== "-") {
    const time = records.split(/[ T]/)[1];
    if (time) return time.slice(0, 8);
  }
  const raw = row.recognition_time ?? row.time;
  if (typeof raw === "number" || (typeof raw === "string" && /^\d+$/.test(raw))) {
    return secondsToClock(Number(raw));
  }
  return text(row, "recognition_time", "time");
};

export default function ExternalAttendanceList() {
  // Company / Project and the date range live in the table's Filters panel.
  // The attendance provider needs one company + project, so there is no
  // "All" choice: the first ones are picked by default, as before.
  const companyProject = useCompanyProjectFilter(undefined, {
    defaultToAll: false,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;

  // Both dates are required and default to today; Reset and the chips' ✕
  // go back to today rather than to an empty date.
  const [defaultDate] = useState(today);
  const dates = useDraftFilter({ empty: { from: defaultDate, to: defaultDate } });
  const { from: fromDate, to: toDate } = dates.applied;
  const dateChips: ActiveFilterChip[] = (
    [
      ["from", "From date"],
      ["to", "To date"],
    ] as const
  )
    .filter(([key]) => dates.applied[key] !== defaultDate)
    .map(([key, label]) => ({
      key,
      label,
      value: dates.applied[key],
      onRemove: () => dates.commit({ ...dates.applied, [key]: defaultDate }),
    }));
  const datePart = {
    ...dates,
    chips: dateChips,
    count: dateChips.length,
    // an emptied input falls back to today
    apply: () =>
      dates.commit({
        from: dates.draft.from || defaultDate,
        to: dates.draft.to || defaultDate,
      }),
    field: (
      <FilterSection label="Date range">
        {/* Inputs are not nested in <label>: the inline filter row hides
            labels, so each input carries its own accessible name. */}
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            aria-label="From date"
            title="From date"
            value={dates.draft.from}
            max={dates.draft.to || undefined}
            onChange={(event) => dates.setField("from", event.target.value)}
            className={DATE_INPUT_CLASS}
          />
          <input
            type="date"
            aria-label="To date"
            title="To date"
            value={dates.draft.to}
            min={dates.draft.from || undefined}
            onChange={(event) => dates.setField("to", event.target.value)}
            className={DATE_INPUT_CLASS}
          />
        </div>
      </FilterSection>
    ),
  };
  const [rows, setRows] = useState<AttendanceRecord[]>([]);
  const [companyName, setCompanyName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [loading, setLoading] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [filters, setFilters] = useState<DataTableFilterMeta>({
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
  });

  const fetchAttendance = useCallback(async () => {
    if (!companyUniqueId || !projectId) {
      setRows([]);
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.get<AttendanceResponse>(
        "/attendance/external-records/",
        {
          params: {
            company_id: companyUniqueId,
            project_id: projectId,
            from_date: fromDate,
            to_date: toDate,
          },
        },
      );
      setRows(Array.isArray(data.records) ? data.records : []);
      setCompanyName(data.company_name ?? "");
      setProjectName(data.project_name ?? "");
    } catch (error: unknown) {
      setRows([]);
      Swal.fire(
        "Attendance load failed",
        (error as ApiError).response?.data?.detail ??
          "Unable to load attendance records.",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [companyUniqueId, fromDate, projectId, toDate]);

  useEffect(() => {
    if (companyUniqueId && projectId) fetchAttendance();
  }, [companyUniqueId, fetchAttendance, projectId]);

  const filteredForExport = useMemo(
    () => applyTableFilters(rows, filters, GLOBAL_FIELDS),
    [rows, filters],
  );

  // ── Stats (from the loaded rows) ──────────────────────────────────────────
  const stats = useMemo(() => {
    const employees = new Set<string>();
    const days = new Set<string>();
    let scoreSum = 0;
    let scoreCount = 0;
    rows.forEach((row) => {
      const employee = text(row, "emp_id", "employee_id", "name", "employee_name");
      if (employee !== "-") employees.add(employee);
      const day = recognitionDate(row);
      if (day !== "-") days.add(day);
      const score = Number.parseFloat(String(row.similarity_score ?? ""));
      if (Number.isFinite(score)) {
        scoreSum += score;
        scoreCount += 1;
      }
    });
    return {
      employees: employees.size,
      days: days.size,
      avgScore: scoreCount ? scoreSum / scoreCount : null,
    };
  }, [rows]);

  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  // ── Expand panel ──────────────────────────────────────────────────────────
  const detailFields: DetailField<AttendanceRecord>[] = [
    { key: "punch_type", label: "Punch type", value: (row) => text(row, "punch_type", "type") },
    { key: "latitude", label: "Latitude", value: (row) => text(row, "latitude") },
    { key: "longitude", label: "Longitude", value: (row) => text(row, "longitude") },
    { key: "company", label: "Company", value: () => companyName },
    { key: "project", label: "Project", value: () => projectName },
  ];

  const scopeLabel = [companyName, projectName].filter(Boolean).join(" / ");

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Attendance"
        subtitle={`${scopeLabel || "Project"} recognized attendance records`}
        actions={<ExportSlot slotRef={setExportSlot} />}
      />

      <StatGrid>
        <StatCard index={0} icon={Fingerprint} tone="primary" label="Records" value={rows.length} loading={loading && rows.length === 0} trend={`${fromDate} – ${toDate}`} />
        <StatCard index={1} icon={Users} tone="secondary" label="Employees" value={stats.employees} loading={loading && rows.length === 0} trend="Distinct staff recognised" />
        <StatCard index={2} icon={CalendarDays} tone="blue" label="Days" value={stats.days} loading={loading && rows.length === 0} trend="With at least one punch" />
        <StatCard
          index={3}
          icon={ScanFace}
          tone="amber"
          label="Avg. similarity"
          value={stats.avgScore === null ? "—" : stats.avgScore}
          decimals={2}
          loading={loading && rows.length === 0}
          trend="Face-match score"
        />
      </StatGrid>

      <ExpandableDataTable<AttendanceRecord>
        loadExportRows={async () => filteredForExport}
        value={rows}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={loading}
        filters={filters}
        onFilter={(event) => setFilters(event.filters as DataTableFilterMeta)}
        globalFilterFields={[
          "emp_id",
          "name",
          "recognition_date",
          "recognition_time",
          "records",
          "punch_type",
        ]}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={(value) => {
              setGlobalFilterValue(value);
              setFilters({
                global: { value, matchMode: FilterMatchMode.CONTAINS },
              });
            }}
            searchPlaceholder="Search attendance..."
          />
        }
        filterPanel={combineFilters(companyProject, datePart)}
        documentsSlot={exportSlot}
        onRefresh={fetchAttendance}
        detailFields={detailFields}
        stripedRows
        showGridlines
        emptyMessage={
          companyUniqueId && projectId
            ? "No attendance records found."
            : "Select a company and project."
        }
        className="p-datatable-sm"
      >
        <Column
          header="S.No"
          body={(_: AttendanceRecord, options: { rowIndex: number }) =>
            options.rowIndex + 1
          }
          style={{ width: "4.5rem" }}
        />
        <Column
          field="name"
          header="Employee"
          sortable
          body={(row: AttendanceRecord) => (
            <StackCell
              primary={text(row, "name", "employee_name")}
              lines={[
                {
                  icon: "pi-id-card",
                  value: text(row, "emp_id", "employee_id"),
                },
              ]}
            />
          )}
        />
        <Column
          field="recognition_date"
          header="Date"
          sortable
          style={{ width: "16%" }}
          body={(row: AttendanceRecord) => recognitionDate(row)}
        />
        <Column
          field="records"
          header="Punch Time"
          sortable
          style={{ width: "18%" }}
          body={(row: AttendanceRecord) => {
            const punchType = text(row, "punch_type", "type");
            return (
              <StackCell
                primary={punchTime(row)}
                lines={
                  punchType === "-"
                    ? []
                    : [{ icon: "pi-sign-in", value: punchType }]
                }
              />
            );
          }}
        />
        <Column
          field="similarity_score"
          header="Similarity"
          body={(row: AttendanceRecord) => text(row, "similarity_score")}
          style={{ width: "14%" }}
        />
      </ExpandableDataTable>
    </div>
  );
}
