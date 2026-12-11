import type {
  StaticRouteAuditDetail as DetailRecord,
  StaticRouteAuditFilterOptions,
  StaticRouteAuditRecord,
} from "./types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import {
  ColumnVisibilityMenu,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  useColumnVisibility,
  type DetailField,
  type StatusBadgeTone,
} from "@/components/common/kit";
import { AlertTriangle, GitCompare, Route, Truck } from "lucide-react";
import { Column } from "primereact/column";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";

import { staticRouteAuditApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { StackCell } from "@/components/common/TableCells";
import { FormSelect } from "@/components/common/FormSelect";
import { FilterSection } from "@/components/common/ListToolbar";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import StaticRouteAuditDetail from "./StaticRouteAuditDetail";

const SORTABLE_FIELDS = new Set(["timestamp", "change_type", "distance_change_meters", "new_version"]);

const toRecordList = (value: unknown): StaticRouteAuditRecord[] => {
  if (Array.isArray(value)) return value as StaticRouteAuditRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: StaticRouteAuditRecord[] }).results;
  }
  return [];
};

const formatDateTime = (value?: string | null) => (value ? new Date(value).toLocaleString() : "-");

const formatKm = (meters?: number | null) =>
  meters == null ? "-" : `${(meters / 1000).toFixed(2)} km`;

const nameOf = (options: { label: string; value: string }[], value: string) =>
  options.find((option) => option.value === value)?.label ?? value;

const CHANGE_TONES: Record<string, StatusBadgeTone> = {
  CREATED: "success",
  DETOUR_ADDED: "info",
  DETOUR_MOVED: "warning",
  DETOUR_REMOVED: "danger",
  STOPS_CHANGED: "secondary",
  ROUTE_CHANGED: "warning",
  RESAVED: "neutral",
};

export default function StaticRouteAuditList() {
  const { t } = useTranslation();

  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterOptions, setFilterOptions] = useState<StaticRouteAuditFilterOptions | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<DetailRecord | null>(null);
  const [records, setRecords] = useState<StaticRouteAuditRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const requestIdRef = useRef(0);
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);

  const loading = isLoading && records.length === 0;

  const companyOptions = useMemo(
    () => (filterOptions?.companies ?? []).map((c) => ({ label: c.name, value: c.unique_id })),
    [filterOptions],
  );
  const projectOptions = useMemo(
    () => (filterOptions?.projects ?? []).map((p) => ({ label: p.name, value: p.unique_id })),
    [filterOptions],
  );
  const planOptions = useMemo(
    () => (filterOptions?.trip_plans ?? []).map((p) => ({ label: p.name, value: p.unique_id })),
    [filterOptions],
  );
  const changeTypeOptions = useMemo(
    () => (filterOptions?.change_types ?? []).map((c) => ({ label: c.name, value: c.unique_id })),
    [filterOptions],
  );
  const triggerOptions = useMemo(
    () => (filterOptions?.triggers ?? []).map((c) => ({ label: c.name, value: c.unique_id })),
    [filterOptions],
  );

  // Company → Project → Trip plan, Deviation type and Trigger, edited in the
  // Filters panel as a draft and sent once applied.
  const scope = useDraftFilter({
    empty: { company: "", project: "", plan: "", changeType: "", trigger: "" },
    chips: {
      company: { label: "Company", format: (v) => nameOf(companyOptions, v), clears: ["project", "plan"] },
      project: { label: "Project", format: (v) => nameOf(projectOptions, v), clears: ["plan"] },
      plan: { label: "Trip plan", format: (v) => nameOf(planOptions, v) },
      changeType: { label: "Deviation type", format: (v) => nameOf(changeTypeOptions, v) },
      trigger: { label: "Trigger", format: (v) => nameOf(triggerOptions, v) },
    },
    onAppliedChange: () => setFirst(0),
  });
  const {
    company: companyFilter,
    project: projectFilter,
    plan: planFilter,
    changeType: changeTypeFilter,
    trigger: triggerFilter,
  } = scope.applied;
  const draft = scope.draft;

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField) ? `${sortOrder === -1 ? "-" : ""}${sortField}` : undefined;

  const queryParams = useMemo(
    () => ({
      ...(searchTerm ? { search: searchTerm } : {}),
      ...(companyFilter ? { company_id: companyFilter } : {}),
      ...(projectFilter ? { project_id: projectFilter } : {}),
      ...(planFilter ? { trip_plan_id: planFilter } : {}),
      ...(changeTypeFilter ? { change_type: changeTypeFilter } : {}),
      ...(triggerFilter ? { trigger: triggerFilter } : {}),
    }),
    [searchTerm, companyFilter, projectFilter, planFilter, changeTypeFilter, triggerFilter],
  );

  const loadRows = useCallback(
    async (page: number, limit: number, params: Record<string, string>) => {
      const requestId = ++requestIdRef.current;
      setIsLoading(true);
      try {
        const response = await staticRouteAuditApi.readAllwithPaginated(page, limit, { params });
        if (requestId !== requestIdRef.current) return;
        const rows = toRecordList(response);
        setRecords(rows);
        setTotalRecords(typeof response?.count === "number" ? response.count : rows.length);
      } catch {
        if (requestId !== requestIdRef.current) return;
        Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
      } finally {
        if (requestId === requestIdRef.current) setIsLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    void loadRows(first / rowsPerPage + 1, rowsPerPage, {
      ...queryParams,
      ...(ordering ? { ordering } : {}),
    });
  }, [first, rowsPerPage, queryParams, ordering, loadRows]);

  useEffect(() => {
    let mounted = true;
    const loadFilterOptions = async () => {
      try {
        const data = (await staticRouteAuditApi.read("filter-options", {
          params: draft.company ? { company_id: draft.company } : {},
        })) as unknown as StaticRouteAuditFilterOptions;
        if (mounted && data) setFilterOptions(data);
      } catch {
        // Non-fatal
      }
    };
    void loadFilterOptions();
    return () => {
      mounted = false;
    };
  }, [draft.company]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  const serverExport = (filename: string, sheetName: string) =>
    staticRouteAuditApi.exportToExcel({ params: queryParams }, filename, sheetName);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  const openDetail = useCallback(
    async (row: StaticRouteAuditRecord) => {
      try {
        const detail = (await staticRouteAuditApi.read(String(row.id))) as unknown as DetailRecord;
        setSelectedDetail(detail);
      } catch {
        Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
      }
    },
    [t],
  );

  const changeTypeTemplate = useCallback(
    (row: StaticRouteAuditRecord) => (
      <StatusBadge tone={CHANGE_TONES[row.change_type] ?? "neutral"}>
        {row.change_type_label || row.change_type}
      </StatusBadge>
    ),
    [],
  );

  const versionTemplate = useCallback(
    (row: StaticRouteAuditRecord) => (
      <span className="font-mono text-xs">
        v{row.previous_version ?? "–"} → <span className="font-semibold">v{row.new_version}</span>
      </span>
    ),
    [],
  );

  const deviationTemplate = useCallback((row: StaticRouteAuditRecord) => {
    const s = row.summary;
    if (!s) return "-";
    const stopDelta = (s.stops_added ?? 0) - (s.stops_removed ?? 0) + (s.stops_moved ?? 0);
    const detourDelta = (s.detours_added ?? 0) - (s.detours_removed ?? 0) + (s.detours_moved ?? 0);
    return (
      <div className="flex flex-col text-xs">
        <span>
          stops <span className="text-green-700">+{s.stops_added ?? 0}</span>/
          <span className="text-red-700">−{s.stops_removed ?? 0}</span>
          {s.stops_moved ? <span className="text-amber-700"> ~{s.stops_moved}</span> : null}
          {s.stops_reordered ? <span className="text-blue-700"> ↕</span> : null}
          {stopDelta !== 0 ? <span className="text-gray-500"> ({stopDelta > 0 ? "+" : ""}{stopDelta})</span> : null}
        </span>
        <span>
          detours <span className="text-green-700">+{s.detours_added ?? 0}</span>/
          <span className="text-red-700">−{s.detours_removed ?? 0}</span>
          {s.detours_moved ? <span className="text-amber-700"> ~{s.detours_moved}</span> : null}
          {detourDelta !== 0 ? <span className="text-gray-500"> ({detourDelta > 0 ? "+" : ""}{detourDelta})</span> : null}
        </span>
      </div>
    );
  }, []);

  const distanceTemplate = useCallback(
    (row: StaticRouteAuditRecord) => (
      <div className="flex flex-col text-xs">
        <span>
          {formatKm(row.previous_distance_meters)} → {formatKm(row.new_distance_meters)}
        </span>
        <span className="text-gray-500">
          {row.distance_change_meters == null
            ? ""
            : `${row.distance_change_meters > 0 ? "+" : ""}${Math.round(row.distance_change_meters)} m`}
        </span>
      </div>
    ),
    [],
  );

  const changedOnPage = records.filter((r) => r.change_type !== "RESAVED").length;

  const scopeField = (
    <>
      <FilterSection label="Company & project">
        <div className="grid grid-cols-2 gap-2">
          <FormSelect
            label="Company"
            value={draft.company}
            onChange={(value) => scope.setDraft((d) => ({ ...d, company: value, project: "", plan: "" }))}
            options={companyOptions}
            placeholder={t("common.all")}
          />
          <FormSelect
            label="Project"
            value={draft.project}
            onChange={(value) => scope.setDraft((d) => ({ ...d, project: value, plan: "" }))}
            options={projectOptions}
            placeholder={t("common.all")}
          />
        </div>
      </FilterSection>
      <FilterSection label="Trip plan">
        <FormSelect
          value={draft.plan}
          onChange={(value) => scope.setField("plan", value)}
          options={planOptions}
          placeholder={t("common.all")}
        />
      </FilterSection>
      <FilterSection label="Deviation">
        <div className="grid grid-cols-2 gap-2">
          <FormSelect
            label="Deviation type"
            value={draft.changeType}
            onChange={(value) => scope.setField("changeType", value)}
            options={changeTypeOptions}
            placeholder={t("common.all")}
          />
          <FormSelect
            label="Trigger"
            value={draft.trigger}
            onChange={(value) => scope.setField("trigger", value)}
            options={triggerOptions}
            placeholder={t("common.all")}
          />
        </div>
      </FilterSection>
    </>
  );

  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);
  const reload = () =>
    loadRows(first / rowsPerPage + 1, rowsPerPage, {
      ...queryParams,
      ...(ordering ? { ordering } : {}),
    });
  const tripsMovedOnPage = records.reduce((sum, r) => sum + (r.affected_trip_count ?? 0), 0);
  const routingErrorsOnPage = records.filter((r) => Boolean(r.routing_error)).length;

  const columnState = useColumnVisibility(
    "static-route-audits",
    useMemo(
      () => [
        { key: "trip_plan", label: "Trip plan", locked: true },
        { key: "version", label: "Version", defaultVisible: false },
        { key: "deviation", label: "Deviation", locked: true },
        { key: "distance", label: "Distance", defaultVisible: false },
      ],
      [],
    ),
  );
  const detailGroup = t("common.ui_kit.details");
  const detailFields: DetailField<StaticRouteAuditRecord>[] = [
    { key: "version", label: "Version", group: detailGroup, value: versionTemplate, hidden: columnState.isVisible("version") },
    { key: "distance", label: "Distance", group: detailGroup, value: distanceTemplate, hidden: columnState.isVisible("distance") },
    { key: "trips", label: "Trips moved", group: detailGroup, value: (r) => String(r.affected_trip_count ?? 0) },
    {
      key: "duration",
      label: "Duration change",
      group: detailGroup,
      value: (r) =>
        r.duration_change_seconds == null
          ? ""
          : `${r.duration_change_seconds > 0 ? "+" : ""}${Math.round(r.duration_change_seconds / 60)} min`,
    },
    { key: "company", label: "Company", group: detailGroup, value: (r) => r.company_name || r.company_id },
    { key: "project", label: "Project", group: detailGroup, value: (r) => r.project_name || r.project_id },
    { key: "plan_id", label: "Trip plan id", group: detailGroup, value: (r) => r.trip_plan_id },
    { key: "routing_error", label: "Routing error", group: detailGroup, value: (r) => r.routing_error, tone: "danger", full: true },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Static Route Audit"
        subtitle="Every saved deviation of a trip plan's static route — previous route vs new route, what moved, and which daily trips followed."
        actions={<ExportSlot slotRef={setExportSlot} />}
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Route}
          tone="primary"
          label="Total deviations"
          value={totalRecords}
          loading={loading}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={GitCompare}
          tone="secondary"
          label="Changed"
          value={changedOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={Truck}
          tone="blue"
          label="Trips moved"
          value={tripsMovedOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={AlertTriangle}
          tone="red"
          label="Routing errors"
          value={routingErrorsOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={routingErrorsOnPage > 0 ? "red" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<StaticRouteAuditRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={setGlobalFilterValue}
            searchPlaceholder="Search plan code, plan id, user…"
          />
        }
        filterPanel={combineFilters({ ...scope, field: scopeField })}
        onServerExport={serverExport}
        value={records}
        dataKey="id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        rowsPerPageOptions={[5, 10, 25, 50]}
        totalRecords={totalRecords}
        onPage={onPage}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={onSort}
        loading={loading}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage="No static route deviations found"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={reload}
      >
        <Column header={t("common.s_no")} body={(_, { rowIndex }) => rowIndex + 1} style={{ width: "4.5rem" }} />
        <Column
          field="trip_plan_code"
          header="Trip plan"
          body={(r: StaticRouteAuditRecord) => (
            <StackCell
              primary={r.trip_plan_code || r.trip_plan_id}
              lines={[r.project_name || r.project_id]}
            />
          )}
        />
        {columnState.isVisible("version") && (
          <Column field="new_version" header="Version" body={versionTemplate} sortable style={{ width: "8rem" }} />
        )}
        <Column
          field="change_type"
          header="Deviation"
          body={(r: StaticRouteAuditRecord) => (
            <StackCell
              primary={changeTypeTemplate(r)}
              lines={[{ label: "Source", value: r.trigger_label || r.trigger }]}
            />
          )}
          sortable
        />
        <Column header="Route deviation" body={deviationTemplate} />
        {columnState.isVisible("distance") && (
          <Column
            field="distance_change_meters"
            header="Distance"
            body={(r: StaticRouteAuditRecord) => (
              <StackCell
                primary={distanceTemplate(r)}
                lines={[{ label: "Trips", value: String(r.affected_trip_count ?? 0) }]}
              />
            )}
            sortable
          />
        )}
        <Column
          field="timestamp"
          header="When"
          body={(r: StaticRouteAuditRecord) => (
            <StackCell
              primary={formatDateTime(r.timestamp)}
              lines={[
                { icon: "pi-user", title: "Updated by", value: r.updated_by_name || r.updated_by },
              ]}
            />
          )}
          sortable
          style={{ width: "12rem" }}
        />
        <Column
          header={t("common.actions")}
          body={(row: StaticRouteAuditRecord) => (
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => void openDetail(row)}
                className="text-sm font-medium text-blue-600 hover:text-blue-800 dark:text-blue-400"
              >
                Compare
              </button>
            </div>
          )}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      <StaticRouteAuditDetail record={selectedDetail} onClose={() => setSelectedDetail(null)} />
    </div>
  );
}
