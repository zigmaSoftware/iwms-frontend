import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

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
import { Factory, Scale, Trash2, Weight } from "lucide-react";
import { useFormDrawerState } from "@/hooks/useFormDrawerState";

// Add/Edit open in the right-hand sheet; loaded on first open only.
const TripWeighmentForm = lazy(() => import("./tripWeighmentForm"));
import { Column } from "primereact/column";
import { Dialog } from "primereact/dialog";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";

import { tripWeighmentApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { StackCell } from "@/components/common/TableCells";
import { FilterSection } from "@/components/common/ListToolbar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { EvidenceImagePreview } from "@/components/common/EvidenceImagePreview";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { EyeIcon } from "@/icons";
import { kg, type TripWeighmentRecord } from "./types";

/**
 * Weighbridge readings entered against trips, and how each was split over
 * the trip's secondary bins. A weighment is the base the next one on the trip
 * subtracts, so only the trip's latest can be deleted or have its weight
 * edited; earlier ones open in the form for slip details only.
 */

const extractError = (error: unknown): string => {
  const data = (error as { response?: { data?: unknown } })?.response?.data as
    | string
    | { detail?: unknown; [key: string]: unknown }
    | undefined;
  if (!data) return "An unexpected error occurred.";
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data === "object") {
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return "An unexpected error occurred.";
};

const toRecordList = (value: unknown): TripWeighmentRecord[] => {
  if (Array.isArray(value)) return value as TripWeighmentRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: TripWeighmentRecord[] }).results;
  }
  return [];
};

// Must match TripWeighmentViewSet.ordering_fields.
const SORTABLE_FIELDS = new Set(["weighed_at", "trip_date", "net_weight_kg", "created_at"]);

const TYPE_TONES: Record<string, StatusBadgeTone> = {
  INTERMEDIATE: "info",
  PLANT: "success",
};

function AllocationDialog({ row, onClose }: { row: TripWeighmentRecord; onClose: () => void }) {
  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <div>
          <p className="text-lg font-bold text-gray-800">Weighment {row.unique_id}</p>
          <p className="text-xs text-gray-400 font-normal mt-0.5">
            Trip {row.trip_assignment_id} · {row.vehicle_no ?? "—"}
          </p>
        </div>
      }
      style={{ width: "min(640px, 95vw)" }}
      modal
      draggable={false}
      resizable={false}
    >
      {(row.slip_image_url || row.waste_types.length > 0) && (
        <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
          {row.slip_image_url && (
            <div className="flex items-center gap-2">
              <EvidenceImagePreview url={row.slip_image_url} label={`Weighbridge slip ${row.unique_id}`} />
              <span className="text-gray-500 text-xs">Weighbridge slip</span>
            </div>
          )}
          {row.waste_types.length > 0 && (
            <p><span className="text-gray-500 text-xs">Waste type: </span><strong>{row.waste_types.join(", ")}</strong></p>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm mb-4">
        <div><p className="text-gray-500 text-xs">Gross</p><p className="font-semibold">{kg(row.gross_weight_kg)}</p></div>
        <div><p className="text-gray-500 text-xs">Tare</p><p className="font-semibold">{kg(row.tare_weight_kg)}</p></div>
        <div><p className="text-gray-500 text-xs">Net</p><p className="font-semibold">{kg(row.net_weight_kg)}</p></div>
        <div>
          <p className="text-gray-500 text-xs">Previous net{row.is_cumulative ? "" : " (not subtracted)"}</p>
          <p className="font-semibold">{kg(row.previous_net_weight_kg)}</p>
        </div>
        {Number(row.existing_weight_kg) > 0 && (
          <div>
            <p className="text-gray-500 text-xs">Bins already weighed</p>
            <p className="font-semibold">{kg(row.existing_weight_kg)}</p>
          </div>
        )}
      </div>
      <p className="text-sm text-gray-700 mb-2">
        <strong>{kg(row.allocated_weight_kg)}</strong> split over <strong>{row.bin_count}</strong> bin(s) without weight
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-gray-500">
            <th className="py-1.5 pr-2">Collection Point</th>
            <th className="py-1.5 pr-2">Bin</th>
            <th className="py-1.5 pr-2">Waste Type</th>
            <th className="py-1.5 pr-2 text-right">Weight Before</th>
            <th className="py-1.5 text-right">Allocated</th>
          </tr>
        </thead>
        <tbody>
          {row.allocations.map((a) => (
            <tr key={a.trip_collection_point_id} className="border-b border-gray-100">
              <td className="py-1.5 pr-2">{a.collection_point_name ?? a.collection_point_id ?? "—"}</td>
              <td className="py-1.5 pr-2">{a.bin_name ?? a.bin_id ?? "—"}</td>
              <td className="py-1.5 pr-2">{a.waste_type_name ?? "—"}</td>
              <td className="py-1.5 pr-2 text-right text-gray-500">{kg(a.previous_weight_kg)}</td>
              <td className="py-1.5 text-right font-semibold">
                {kg(a.allocated_weight_kg)}
                {a.kept_existing_weight && <span className="block text-xs font-normal text-gray-400">own weight, subtracted</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {row.remarks && <p className="mt-3 text-sm text-gray-600">Remarks: {row.remarks}</p>}
    </Dialog>
  );
}

export default function TripWeighmentList() {
  const { t } = useTranslation();
  // Add/Edit open in the right-hand sheet.
  const { drawer, openDrawer, closeDrawer } = useFormDrawerState();


  const [rows, setRows] = useState<TripWeighmentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>("weighed_at");
  const [sortOrder, setSortOrder] = useState<SortOrder>(-1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [viewing, setViewing] = useState<TripWeighmentRecord | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestIdRef = useRef(0);

  const resetPage = () => setFirst(0);
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const companyProject = useCompanyProjectFilter(resetPage, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;

  const datePart = useDraftFilter({
    empty: { trip_date: "" },
    chips: { trip_date: { label: "Trip date" } },
    onAppliedChange: resetPage,
  });
  const tripDate = datePart.applied.trip_date as string;

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField) ? `${sortOrder === -1 ? "-" : ""}${sortField}` : undefined;

  // Nothing to scope the list to yet: show it empty rather than loading.
  const canLoad = !(isSuperAdmin && companies.length === 0) && !(!companyUniqueId && !isSuperAdmin);

  const loadRows = async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (searchTerm.trim()) params.search = searchTerm.trim();
    if (ordering) params.ordering = ordering;
    if (tripDate) params.trip_date = tripDate;
    try {
      const response = await tripWeighmentApi.readAllwithPaginated(first / rowsPerPage + 1, rowsPerPage, { params });
      if (requestId !== requestIdRef.current) return;
      const list = toRecordList(response);
      setRows(list);
      const count = (response as { count?: number })?.count;
      setTotalRecords(typeof count === "number" ? count : list.length);
    } catch {
      if (requestId === requestIdRef.current) Swal.fire(t("common.error"), t("common.load_failed"), "error");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!canLoad) {
      requestIdRef.current += 1;
      return;
    }
    void loadRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canLoad, companyUniqueId, projectId, first, rowsPerPage, searchTerm, ordering, tripDate, reloadKey, t]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };
  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  const handleDelete = async (row: TripWeighmentRecord) => {
    const confirm = await Swal.fire({
      title: `Delete ${row.unique_id}?`,
      text: "Each bin goes back to the weight it had before this weighment. Only the trip's latest weighment can be deleted.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Delete",
    });
    if (!confirm.isConfirmed) return;
    try {
      await tripWeighmentApi.delete(row.unique_id, {
        params: { ...(companyUniqueId ? { company_id: companyUniqueId } : {}), ...(projectId ? { project_id: projectId } : {}) },
      });
      setReloadKey((k) => k + 1);
      Swal.fire({ icon: "success", title: "Deleted", timer: 1500, showConfirmButton: false });
    } catch (err) {
      Swal.fire(t("common.error"), extractError(err), "error");
    }
  };

  // Three-dots row menu, same as the other Daily Operations lists.
  // ActionMenu itself hides Edit/Delete from users without those grants.
  const actionTemplate = (row: TripWeighmentRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        actions={[
          { key: "view", label: "View bins", icon: <EyeIcon />, onClick: () => setViewing(row) },
        ]}
        onEdit={() => openDrawer(row.unique_id)}
        editLabel={row.is_latest ? "Edit" : "Edit slip details"}
        onDelete={() => handleDelete(row)}
        deleteDisabled={!row.is_latest}
        deleteDisabledReason="Only the trip's latest weighment can be deleted — later weighments subtracted this one."
      />
    </div>
  );

  const dateField = (
    <FilterSection label="Trip date">
      <input
        type="date"
        value={datePart.draft.trip_date as string}
        onChange={(e) => datePart.setField("trip_date", e.target.value)}
        className="h-9 rounded-lg border border-gray-200 px-3 text-sm dark:border-gray-700 dark:bg-gray-900"
      />
    </FilterSection>
  );

  // ===========================
  //   Optional columns + Export slot in the page header
  // ===========================
  const columnState = useColumnVisibility(
    "trip_weighments",
    useMemo(
      () => [
        { key: "trip", label: t("admin.trip_weighment.trip", "Trip"), locked: true },
        { key: "weighbridge", label: t("admin.trip_weighment.weighbridge", "Weighbridge") },
        { key: "weighed_at", label: t("admin.trip_weighment.weighed_at", "Weighed At") },
        { key: "net_weight", label: t("admin.trip_weighment.net_weight", "Net Weight"), locked: true },
        { key: "split", label: t("admin.trip_weighment.split_over_bins", "Split over Bins"), defaultVisible: false },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const typeBadge = (r: TripWeighmentRecord) => (
    <StatusBadge tone={TYPE_TONES[r.weighment_type] ?? "neutral"}>{r.weighment_type_display}</StatusBadge>
  );
  const weighedAtText = (r: TripWeighmentRecord) =>
    new Date(r.weighed_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" });

  // ===========================
  //   Detail panel (fields not in the main row)
  // ===========================
  const groupWeighbridge = t("admin.trip_weighment.weighbridge", "Weighbridge");
  const groupWeights = t("admin.trip_weighment.weights", "Weights");
  const groupSplit = t("admin.trip_weighment.split_over_bins", "Split over Bins");
  const groupDetails = t("common.ui_kit.details");
  const detailFields: DetailField<TripWeighmentRecord>[] = [
    { key: "type", label: t("admin.trip_weighment.type", "Type"), group: groupWeighbridge, value: typeBadge, hidden: columnState.isVisible("weighbridge") },
    { key: "weighbridge_name", label: t("admin.trip_weighment.weighbridge_name", "Weighbridge Name"), group: groupWeighbridge, value: (r) => r.weighbridge_name, hidden: columnState.isVisible("weighbridge") },
    { key: "ticket_no", label: t("admin.trip_weighment.ticket_no", "Ticket No."), group: groupWeighbridge, value: (r) => r.ticket_no },
    { key: "weighed_at", label: t("admin.trip_weighment.weighed_at", "Weighed At"), group: groupWeighbridge, value: weighedAtText, hidden: columnState.isVisible("weighed_at") },
    {
      key: "slip",
      label: t("admin.trip_weighment.slip", "Slip"),
      group: groupWeighbridge,
      value: (r) =>
        r.slip_image_url ? <EvidenceImagePreview url={r.slip_image_url} label={`Weighbridge slip ${r.unique_id}`} /> : null,
    },
    { key: "gross", label: t("admin.trip_weighment.gross", "Gross"), group: groupWeights, value: (r) => (r.gross_weight_kg ? kg(r.gross_weight_kg) : null) },
    { key: "tare", label: t("admin.trip_weighment.tare", "Tare"), group: groupWeights, value: (r) => (r.tare_weight_kg ? kg(r.tare_weight_kg) : null) },
    { key: "net", label: t("admin.trip_weighment.net", "Net"), group: groupWeights, value: (r) => kg(r.net_weight_kg) },
    {
      key: "previous_net",
      label: t("admin.trip_weighment.less_previous", "Less previous"),
      group: groupWeights,
      value: (r) =>
        Number(r.previous_net_weight_kg) > 0
          ? `${kg(r.previous_net_weight_kg)}${r.is_cumulative ? "" : ` (${t("admin.trip_weighment.not_subtracted", "not subtracted")})`}`
          : null,
    },
    {
      key: "existing",
      label: t("admin.trip_weighment.less_bins_already_weighed", "Less bins already weighed"),
      group: groupWeights,
      value: (r) => (Number(r.existing_weight_kg) > 0 ? kg(r.existing_weight_kg) : null),
    },
    { key: "allocated", label: t("admin.trip_weighment.allocated", "Allocated"), group: groupSplit, value: (r) => `${kg(r.allocated_weight_kg)} ÷ ${r.bin_count}`, hidden: columnState.isVisible("split") },
    { key: "per_bin", label: t("admin.trip_weighment.per_bin", "Per bin"), group: groupSplit, value: (r) => kg(r.per_bin_weight_kg), hidden: columnState.isVisible("split") },
    { key: "waste_types", label: t("admin.trip_weighment.waste_type", "Waste Type"), group: groupSplit, value: (r) => r.waste_types.join(", ") },
    {
      key: "latest",
      label: t("admin.trip_weighment.position", "Position"),
      group: groupDetails,
      value: (r) =>
        r.is_latest ? (
          <StatusBadge tone="success">{t("admin.trip_weighment.latest", "Latest on trip")}</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">{t("admin.trip_weighment.earlier", "Earlier weighment")}</StatusBadge>
        ),
    },
    { key: "unique_id", label: "ID", group: groupDetails, value: (r) => r.unique_id },
    { key: "remarks", label: t("admin.trip_weighment.remarks", "Remarks"), group: groupDetails, value: (r) => r.remarks, full: true },
    { key: "company", label: t("common.company"), group: groupDetails, value: (r) => r.company_name },
    { key: "project", label: t("common.project"), group: groupDetails, value: (r) => r.project_name },
  ];

  const visibleRows = canLoad ? rows : [];
  const netOnPage = visibleRows.reduce((sum, r) => sum + (Number(r.net_weight_kg) || 0), 0);
  const plantOnPage = visibleRows.filter((r) => r.weighment_type === "PLANT").length;
  const binsOnPage = visibleRows.reduce((sum, r) => sum + (Number(r.bin_count) || 0), 0);

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.trip_weighment.title", "Weighbridge Weighments")}
        subtitle={t("admin.trip_weighment.subtitle", "Weighbridge readings split equally over each trip's secondary bins")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("admin.trip_weighment.new", "New Weighment")}
                onClick={() => openDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Scale}
          tone="primary"
          label={t("admin.trip_weighment.stat_total", "Total weighments")}
          value={canLoad ? totalRecords : 0}
          loading={loading && totalRecords === 0}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={Weight}
          tone="secondary"
          label={t("admin.trip_weighment.stat_net", "Net weight")}
          value={netOnPage}
          decimals={netOnPage % 1 === 0 ? 0 : 2}
          suffix=" kg"
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={Factory}
          tone="blue"
          label={t("admin.trip_weighment.stat_plant", "Plant weighments")}
          value={plantOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={Trash2}
          tone="amber"
          label={t("admin.trip_weighment.stat_bins", "Bins weighed")}
          value={binsOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<TripWeighmentRecord>
        value={visibleRows}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        totalRecords={canLoad ? totalRecords : 0}
        onPage={onPage}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={onSort}
        rowsPerPageOptions={[10, 25, 50]}
        loading={loading}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={setGlobalFilterValue}
            searchPlaceholder={t("admin.trip_weighment.search_placeholder", "Search trip, ticket, weighbridge…")}
          />
        }
        filterPanel={combineFilters(companyProject, { ...datePart, field: dateField })}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("admin.trip_weighment.empty", "No weighments entered.")}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => setReloadKey((k) => k + 1)}
      >
        <Column header={t("common.s_no")} body={(_: unknown, { rowIndex }: { rowIndex: number }) => rowIndex + 1} style={{ width: "4.5rem" }} />
        <Column
          field="trip_date"
          header={t("admin.trip_weighment.trip", "Trip")}
          sortable
          body={(r: TripWeighmentRecord) => (
            <StackCell
              primary={<span className="font-semibold">{r.trip_assignment_id}</span>}
              lines={[
                { icon: "pi-calendar", value: r.trip_date },
                { icon: "pi-truck", value: r.vehicle_no },
              ]}
            />
          )}
        />
        {columnState.isVisible("weighbridge") && (
          <Column
            header={t("admin.trip_weighment.weighbridge", "Weighbridge")}
            body={(r: TripWeighmentRecord) => (
              <div className="flex min-w-0 flex-col items-start gap-1">
                {typeBadge(r)}
                {r.weighbridge_name ? <span className="truncate text-[13px]">{r.weighbridge_name}</span> : null}
              </div>
            )}
          />
        )}
        {columnState.isVisible("weighed_at") && (
          <Column
            field="weighed_at"
            header={t("admin.trip_weighment.weighed_at", "Weighed At")}
            sortable
            body={weighedAtText}
          />
        )}
        <Column
          field="net_weight_kg"
          header={t("admin.trip_weighment.net_weight", "Net Weight")}
          sortable
          body={(r: TripWeighmentRecord) => <span className="font-semibold">{kg(r.net_weight_kg)}</span>}
        />
        {columnState.isVisible("split") && (
          <Column
            header={t("admin.trip_weighment.split_over_bins", "Split over Bins")}
            body={(r: TripWeighmentRecord) => (
              <StackCell
                primary={`${kg(r.allocated_weight_kg)} ÷ ${r.bin_count}`}
                lines={[{ label: t("admin.trip_weighment.per_bin", "Per bin"), value: kg(r.per_bin_weight_kg) }]}
              />
            )}
          />
        )}
        <Column header={t("common.actions")} body={actionTemplate} style={{ width: "6.5rem", textAlign: "center" }} />
      </ExpandableDataTable>

      {drawer.key > 0 && (
        <Suspense fallback={null}>
          <TripWeighmentForm
            key={drawer.key}
            variant="drawer"
            open={drawer.open}
            recordId={drawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeDrawer}
            onSaved={() => {
              closeDrawer();
              setReloadKey((k) => k + 1);
            }}
          />
        </Suspense>
      )}

      {viewing && <AllocationDialog row={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
