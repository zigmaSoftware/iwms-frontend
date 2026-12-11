import type { DailyTripCollectionPointRecord } from "./types";
import type { NamedRef } from "./types";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";
import type { DataTableFilterEvent } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import type { DataTableFilterMeta } from "primereact/datatable";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Can } from "@/contexts/ScreenPermissionContext";
import { dailyTripCollectionPointApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { StackCell } from "@/components/common/TableCells";
import {
  AddButton,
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
import { CheckCircle2, Clock, ListChecks, XCircle } from "lucide-react";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters, useOptionFilter } from "@/components/filters/useOptionFilter";


// A5: DailyTripCollectionPoint.STATUS_CHOICES (Pending/In Progress/Collected/Skipped/Missed).
const STATUS_OPTIONS = [
  { value: "Pending", label: "Pending" },
  { value: "In Progress", label: "In Progress" },
  { value: "Collected", label: "Collected" },
  { value: "Skipped", label: "Skipped" },
  { value: "Missed", label: "Missed" },
];

const STATUS_TONES: Record<string, StatusBadgeTone> = {
  Pending: "neutral",
  "In Progress": "info",
  Collected: "success",
  Skipped: "warning",
  Missed: "danger",
};

const Badge = ({ value }: { value?: string }) =>
  value ? (
    <StatusBadge tone={STATUS_TONES[value] ?? "neutral"} pulse={value === "In Progress"}>
      {value}
    </StatusBadge>
  ) : (
    <>-</>
  );

// Add/Edit open in a slide-over; loaded on first open only.
const DailyTripCollectionPointForm = lazy(() => import("./dailyTripCollectionPointForm"));

const text = (value: unknown): string =>
  value === null || value === undefined || String(value).trim() === ""
    ? "-"
    : String(value);

const nestedText = (obj: NamedRef, keys: string[]): string => {
  if (!obj || typeof obj !== "object") return "-";
  for (const key of keys) {
    const value = obj[key];
    if (value !== null && value !== undefined && String(value).trim() !== "") {
      return String(value);
    }
  }
  return "-";
};

const extractError = (error: unknown): string | null => {
  if (!error || typeof error !== "object") return null;
  const response = (error as { response?: { data?: unknown } }).response;
  const data = response?.data;
  if (!data) return null;
  if (typeof data === "string") return data;
  if (typeof data !== "object") return null;
  const detail = (data as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  const first = Object.values(data)[0];
  if (Array.isArray(first)) return String(first[0]);
  return typeof first === "string" ? first : null;
};

export default function DailyTripCollectionPointList() {
  const { t } = useTranslation();
  // Add/Edit drawer. `key` bumps on every open so the form starts fresh, and
  // the form stays mounted after closing so its slide-out can play.
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  });
  const openFormDrawer = (id: string | null) =>
    setFormDrawer((current) => ({ open: true, id, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));

  const location = useLocation();
  const restoredState = location.state as {
    companyUniqueId?: string;
    projectId?: string;
  } | null;
  const companyProject = useCompanyProjectFilter(undefined, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { isSuperAdmin } = companyProject.selection;
  // A5: backend viewset supports a status query-param filter.
  const statusPart = useOptionFilter({
    param: "status",
    label: "Status",
    options: STATUS_OPTIONS,
  });

  const [records, setRecords] = useState<DailyTripCollectionPointRecord[]>([]);
  const [filteredRows, setFilteredRows] = useState<DailyTripCollectionPointRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [filters, setFilters] = useState<DataTableFilterMeta>({
    global: { value: null as string | null, matchMode: FilterMatchMode.CONTAINS },
    unique_id: { value: null as string | null, matchMode: FilterMatchMode.CONTAINS },
    _trip: { value: null as string | null, matchMode: FilterMatchMode.CONTAINS },
    _collection_point: { value: null as string | null, matchMode: FilterMatchMode.CONTAINS },
    _bin: { value: null as string | null, matchMode: FilterMatchMode.CONTAINS },
    status: { value: null as string | null, matchMode: FilterMatchMode.CONTAINS },
  });

  const loadRecords = useCallback(() => {
    if (!companyUniqueId && !isSuperAdmin) {
      setRecords([]);
      return;
    }
    setLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (statusPart.value) params.status = statusPart.value;
    dailyTripCollectionPointApi
      .readAll({ params })
      .then((data) => setRecords(Array.isArray(data) ? data as DailyTripCollectionPointRecord[] : []))
      .catch((error: unknown) => {
        setRecords([]);
        Swal.fire(t("common.error"), extractError(error) ?? t("common.load_failed"), "error");
      })
      .finally(() => setLoading(false));
  }, [companyUniqueId, projectId, isSuperAdmin, statusPart.value, t]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await dailyTripCollectionPointApi.delete(id, withDeleteReason(reason));
      setRecords((current) => current.filter((item) => item.unique_id !== id));
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire(
        t("common.error"),
        extractError(error) ?? t("common.delete_failed"),
        "error",
      );
    }
  };

  // Company/project scoping is now applied server-side via params in
  // loadRecords — no client-side narrowing needed here.
  const rows = useMemo(
    () =>
      records
        .map((row) => {
          const tripAssign = row.trip_assignment as NamedRef;
          const tripPlan = (tripAssign?.trip_plan as NamedRef) ?? (tripAssign?.trip_plan_id as NamedRef);
          const collectionPt = row.collection_point as NamedRef;
          const binObj = row.bin as NamedRef;
          const wasteType = (binObj?.waste_type as NamedRef) ?? null;
          
          return {
            ...row,
            _trip: nestedText(tripPlan, ["display_code", "unique_id"]) !== "-"
              ? nestedText(tripPlan, ["display_code", "unique_id"])
              : nestedText(tripAssign, ["unique_id"]) !== "-" ? nestedText(tripAssign, ["unique_id"]) : text(row.trip_assignment_id),
            _collection_point: nestedText(collectionPt, ["cp_name", "collection_point_name", "name"]) !== "-"
              ? nestedText(collectionPt, ["cp_name", "collection_point_name", "name"])
              : text(row.collection_point_id),
            _bin: nestedText(binObj, ["bin_name", "name"]) !== "-"
              ? nestedText(binObj, ["bin_name", "name"])
              : text(row.bin_id),
            _waste_type: nestedText(wasteType, ["waste_type_name", "name"]),
          };
        }),
    [records],
  );

  // Keeps exported Excel rows in sync with the currently displayed
  // (filtered/searched) rows rather than the full unfiltered set.
  useEffect(() => {
    setFilteredRows(rows);
  }, [rows]);

  const onFilter = (event: DataTableFilterEvent) =>
    setFilters(event.filters as DataTableFilterMeta);

  const onGlobalFilterChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setFilters((prev) => ({ ...prev, global: { ...prev.global, value } }));
    setGlobalFilterValue(value);
  };

  type Row = (typeof rows)[number];

  const columnState = useColumnVisibility(
    "daily_trip_collection_points",
    useMemo(
      () => [
        { key: "collection_point", label: "Collection Point", locked: true },
        { key: "trip", label: "Trip" },
        { key: "weight", label: "Weight (kg)" },
        { key: "status", label: "Status", locked: true },
      ],
      [],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const detailGroup = t("common.ui_kit.details");
  const collectionGroup = t("admin.daily_trip_collection_point.collection_group", "Collection");
  const detailFields: DetailField<Row>[] = [
    { key: "unique_id", label: "ID", group: detailGroup, value: (row) => row.unique_id },
    { key: "trip", label: "Trip", group: detailGroup, value: (row) => row._trip, hidden: columnState.isVisible("trip") },
    { key: "bin", label: "Bin", group: detailGroup, value: (row) => row._bin },
    { key: "waste_type", label: "Waste Type", group: detailGroup, value: (row) => row._waste_type },
    { key: "sequence", label: "Seq", group: detailGroup, value: (row) => text(row.sequence) },
    { key: "weight", label: "Weight (kg)", group: collectionGroup, value: (row) => text(row.collected_weight_kg), hidden: columnState.isVisible("weight") },
    { key: "is_collected", label: "Collected", group: collectionGroup, value: (row) => (row.is_collected ? "Yes" : "No") },
    { key: "collected_at", label: "Collected At", group: collectionGroup, value: (row) => text(row.collected_at) },
    { key: "collected_by", label: "Collected By", group: collectionGroup, value: (row) => text(row.collected_by) },
    { key: "status_reason", label: "Reason", group: collectionGroup, value: (row) => text(row.status_reason), tone: "warn" },
    { key: "status_lat", label: "Status Latitude", group: collectionGroup, value: (row) => text(row.status_latitude) },
    { key: "status_lon", label: "Status Longitude", group: collectionGroup, value: (row) => text(row.status_longitude) },
  ];

  const collectedCount = rows.filter((row) => row.status === "Collected").length;
  const openCount = rows.filter((row) => row.status === "Pending" || row.status === "In Progress").length;
  const exceptionCount = rows.filter((row) => row.status === "Skipped" || row.status === "Missed").length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Daily Trip Collection Points"
        subtitle="Manage collection points assigned to daily trips"
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton label="New Collection Point" onClick={() => openFormDrawer(null)} />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={ListChecks}
          tone="primary"
          label={t("common.ui_kit.total")}
          value={rows.length}
          loading={loading && rows.length === 0}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label="Collected"
          value={collectedCount}
          loading={loading && rows.length === 0}
        />
        <StatCard
          index={2}
          icon={Clock}
          tone="blue"
          label={t("admin.daily_trip_collection_point.stat_open", "Pending / In Progress")}
          value={openCount}
          loading={loading && rows.length === 0}
        />
        <StatCard
          index={3}
          icon={XCircle}
          tone="amber"
          label={t("admin.daily_trip_collection_point.stat_exceptions", "Skipped / Missed")}
          value={exceptionCount}
          loading={loading && rows.length === 0}
          trendTone={exceptionCount > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<Row>
        value={rows}
        exportRows={filteredRows}
        onValueChange={(value) => setFilteredRows(value as typeof rows)}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={loading && rows.length === 0}
        filters={filters}
        onFilter={onFilter}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={(value) =>
              onGlobalFilterChange({ target: { value } } as React.ChangeEvent<HTMLInputElement>)
            }
            searchPlaceholder="Search trip collection points..."
          />
        }
        filterPanel={combineFilters(companyProject, statusPart)}
        stripedRows
        showGridlines
        emptyMessage="No daily trip collection points found."
        globalFilterFields={["unique_id", "_trip", "_collection_point", "_bin", "_waste_type", "status"]}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={loadRecords}
      >
        <Column header={t("common.s_no")} body={(_, options: { rowIndex: number }) => options.rowIndex + 1} style={{ width: "4.5rem" }} />
        <Column
          field="_collection_point"
          header="Collection Point"
          sortable
          body={(row: Row) => (
            <StackCell
              primary={<span className="font-semibold">{row._collection_point}</span>}
              lines={[{ label: "Bin", value: row._bin }]}
            />
          )}
        />
        {columnState.isVisible("trip") && (
          <Column field="_trip" header="Trip" sortable body={(row: Row) => row._trip} />
        )}
        {columnState.isVisible("weight") && (
          <Column field="collected_weight_kg" header="Weight (kg)" sortable body={(row: Row) => text(row.collected_weight_kg)} style={{ width: "8rem" }} />
        )}
        <Column
          field="status"
          header="Status"
          body={(row: Row) => <Badge value={row.status} />}
          sortable
          style={{ width: "9rem" }}
        />
        <Column
          header={t("common.actions")}
          body={(row: Row) => (
            <div className="flex justify-center">
              <ActionMenu
                onEdit={() => openFormDrawer(row.unique_id)}
                onDelete={() => void handleDelete(row.unique_id)}
              />
            </div>
          )}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <DailyTripCollectionPointForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              loadRecords();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
