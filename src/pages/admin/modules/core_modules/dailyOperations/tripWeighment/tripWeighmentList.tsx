import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import { DataTable } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";
import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";

import { tripWeighmentApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { StackCell } from "@/components/common/TableCells";
import { FilterSection } from "@/components/common/ListToolbar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useScreenAccess } from "@/contexts/screenPermission";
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

const TYPE_STYLES: Record<string, string> = {
  INTERMEDIATE: "bg-blue-100 text-blue-800",
  PLANT: "bg-green-100 text-green-800",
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
  const navigate = useNavigate();
  const { canAdd } = useScreenAccess();

  const { encScheduleOperations, encTripWeighment } = getEncryptedRoute();
  const { newPath, editPath } = createCrudRoutePaths(encScheduleOperations, encTripWeighment);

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
        onEdit={() => navigate(editPath(row.unique_id), { state: { companyUniqueId, projectId } })}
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

  return (
    <div className="p-3">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800">Weighbridge Weighments</h1>
          <p className="text-sm text-gray-500">Weighbridge readings split equally over each trip's secondary bins</p>
        </div>
        {canAdd && (
          <Button
            label="New Weighment"
            icon="pi pi-plus"
            className="p-button-success p-button-sm"
            onClick={() => navigate(newPath, { state: { companyUniqueId, projectId } })}
          />
        )}
      </div>

      <DataTable
        value={(canLoad ? rows : []) as unknown as Record<string, unknown>[]}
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
        header={<FilterBar searchValue={globalFilterValue} onSearchChange={setGlobalFilterValue} searchPlaceholder="Search trip, ticket, weighbridge…" />}
        filterPanel={combineFilters(companyProject, { ...datePart, field: dateField })}
        stripedRows
        showGridlines
        fitWidth
        className="p-datatable-sm"
        emptyMessage="No weighments entered."
      >
        <Column header={t("common.s_no")} body={(_: unknown, { rowIndex }: { rowIndex: number }) => rowIndex + 1} style={{ width: "4%" }} />
        <Column
          field="trip_date"
          header="Trip"
          sortable
          style={{ width: "20%" }}
          body={(r: TripWeighmentRecord) => (
            <StackCell
              primary={r.trip_assignment_id}
              lines={[
                { icon: "pi-calendar", value: r.trip_date },
                { icon: "pi-truck", value: r.vehicle_no },
                { label: "Waste", value: r.waste_types.join(", ") || null },
              ]}
            />
          )}
        />
        <Column
          header="Weighbridge"
          style={{ width: "20%" }}
          body={(r: TripWeighmentRecord) => (
            <div>
              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TYPE_STYLES[r.weighment_type] ?? "bg-gray-100 text-gray-600"}`}>
                {r.weighment_type_display}
              </span>
              <StackCell
                primary={r.weighbridge_name ?? ""}
                lines={[{ label: "Ticket", value: r.ticket_no }, { label: "ID", value: r.unique_id }]}
              />
            </div>
          )}
        />
        <Column
          field="weighed_at"
          header="Weighed At"
          sortable
          style={{ width: "12%" }}
          body={(r: TripWeighmentRecord) => new Date(r.weighed_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}
        />
        <Column
          field="net_weight_kg"
          header="Net Weight"
          sortable
          style={{ width: "16%" }}
          body={(r: TripWeighmentRecord) => (
            <StackCell
              primary={kg(r.net_weight_kg)}
              lines={[
                { label: "Gross", value: r.gross_weight_kg ? kg(r.gross_weight_kg) : null },
                { label: "Tare", value: r.tare_weight_kg ? kg(r.tare_weight_kg) : null },
              ]}
            />
          )}
        />
        <Column
          header="Split over Bins"
          style={{ width: "18%" }}
          body={(r: TripWeighmentRecord) => (
            <StackCell
              primary={`${kg(r.allocated_weight_kg)} ÷ ${r.bin_count}`}
              lines={[
                { label: "Per bin", value: kg(r.per_bin_weight_kg) },
                { label: "Less previous", value: Number(r.previous_net_weight_kg) > 0 ? kg(r.previous_net_weight_kg) : null },
                { label: "Less bins already weighed", value: Number(r.existing_weight_kg) > 0 ? kg(r.existing_weight_kg) : null },
              ]}
            />
          )}
        />
        <Column
          header="Slip"
          style={{ width: "7%" }}
          body={(r: TripWeighmentRecord) => (
            <EvidenceImagePreview url={r.slip_image_url} label={`Weighbridge slip ${r.unique_id}`} />
          )}
        />
        <Column header={t("common.actions")} body={actionTemplate} style={{ width: "6%" }} />
      </DataTable>

      {viewing && <AllocationDialog row={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
