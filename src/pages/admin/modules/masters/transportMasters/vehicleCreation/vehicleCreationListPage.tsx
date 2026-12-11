import type { VehicleCreationRecord, VehicleDocumentHistoryRecord } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

import type { DataTableFilterEvent } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";
import { Dialog } from "primereact/dialog";
import { FilterMatchMode } from "primereact/api";
import type { DataTableFilterMeta } from "primereact/datatable";
import { FilterBar } from "@/components/common/FilterBar";
import {
  ColumnVisibilityMenu,
  ExpandableDataTable,
  AddButton,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  useColumnVisibility,
  type DetailField,
} from "@/components/common/kit";
import { Gauge, History, ShieldAlert, Truck, Wrench, X } from "lucide-react";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import {
  combineFilters,
  useOptionFilter,
} from "@/components/filters/useOptionFilter";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { useTranslation } from "react-i18next";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { vehicleCreationApi } from "@/helpers/admin";
import { fileNameFromUrl, resolveMediaUrl } from "@/utils/mediaUrl";
import { adminApi } from "@/helpers/admin/registry";
import { recordExcelAudit } from "@/helpers/admin/commonAudit";
import {
  excelFileToCsvFile,
  exportTemplateToExcel,
  getAdminScreenExcelFilename,
  readExcelRows,
  type ExcelTemplateColumn,
} from "@/utils/exportExcel";
import BulkUploadResultDialog from "@/components/common/BulkUploadResultDialog";
import VehicleMaintenanceHistoryDialog from "./VehicleMaintenanceHistoryDialog";
import { VehicleTodaySummary } from "@/pages/admin/dashboards/vehicleStatus/VehicleTodaySummary";
import BulkRejectedPanel from "@/components/common/BulkRejectedPanel";
import {
  clearBulkResult,
  loadBulkResult,
  normalizeBulkErrors,
  saveBulkResult,
  type BulkUploadResult,
} from "@/utils/bulkUpload";
import { runBulkUpload } from "@/utils/backgroundJobs";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Keep this sizeable form out of the list bundle until a user opens it.
const VehicleCreationForm = lazy(() => import("./vehicleCreationForm"));

// ─── Types ────────────────────────────────────────────────────────────────────


const VEHICLE_CREATION_COLUMN_FIELDS: Record<string, string[]> = {
  vehicle_no: ["vehicle_no", "vehicle"],
  vehicle_type_name: ["vehicle_type_id", "vehicle_type_name", "vehicle_type"],
  fuel_type_name: ["fuel_type_id", "fuel_type_name", "fuel_type"],
  capacity: ["capacity"],
  mileage_per_liter: ["mileage_per_liter", "mileage"],
  fuel_tank_capacity: ["fuel_tank_capacity"],
  tare_weight_kg: ["tare_weight_kg"],
  vehicle_condition: ["vehicle_condition"],
  insurance_expiry_date: ["insurance_expiry_date"],
  rc_upload: ["rc_upload"],
  vehicle_insurance_file: ["vehicle_insurance_file"],
  is_active: ["is_active", "status", "active_status"],
  // Shown in the row's expand panel (redesign phase 1).
  supervisor_name: ["supervisor_id", "supervisor"],
  vehicle_insurance: ["vehicle_insurance"],
  service_record: ["service_record"],
};

/** Optional main-row columns (Columns menu); unticked ones move to the expand panel. */
const VEHICLE_OPTIONAL_COLUMNS = ["operational_status", "insurance_expiry_date", "fuel_type_name"] as const;

// ─── Constants ────────────────────────────────────────────────────────────────

const VEHICLE_BULK_TEMPLATE_COLUMNS: ExcelTemplateColumn[] = [
  { field: "vehicle_no", header: "vehicle_no", required: true, sample: "KA01AB1234" },
  {
    field: "vehicle_type",
    header: "vehicle_type",
    sample: "Compactor",
    notes: "Enter the vehicle type name as shown in Vehicle Type master (e.g. Compactor). The unique ID also still works.",
  },
  {
    field: "fuel_type",
    header: "fuel_type",
    sample: "Diesel",
    notes: "Enter the fuel type name as shown in Fuel master (e.g. Diesel). The unique ID also still works.",
  },
  { field: "capacity", header: "capacity", sample: "7500" },
  { field: "mileage_per_liter", header: "mileage_per_liter", sample: "5.4" },
  { field: "service_record", header: "service_record", sample: "Service at 2024-11-30" },
  { field: "vehicle_insurance", header: "vehicle_insurance", sample: "ICICI Lombard" },
  { field: "insurance_expiry_date", header: "insurance_expiry_date", sample: "2026-05-31" },
  { field: "vehicle_condition", header: "vehicle_condition", sample: "NEW" },
  { field: "fuel_tank_capacity", header: "fuel_tank_capacity", sample: "400" },
  { field: "tare_weight_kg", header: "tare_weight_kg", sample: "8000", notes: "Empty vehicle weight in kg (weighbridge tare)." },
  { field: "is_active", header: "is_active", sample: "true" },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatDate = (value?: string | null) =>
  value ? String(value).split("T")[0] : "-";

const isImageUrl = (url?: string | null) => {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".webp")
  );
};

/** Whole days from today until `value` (negative once past), or null. */
const daysUntil = (value?: string | null): number | null => {
  if (!value) return null;
  const date = new Date(`${String(value).split("T")[0]}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((date.getTime() - today.getTime()) / 86_400_000);
};

const INSURANCE_WARN_DAYS = 30;

const toNumber = (value?: string | null) => {
  const parsed = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const toHistoryList = (value: unknown): VehicleDocumentHistoryRecord[] => {
  if (Array.isArray(value)) return value as VehicleDocumentHistoryRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: VehicleDocumentHistoryRecord[] }).results;
  }
  return [];
};

/** View + download buttons for one stored document. */
function FileActions({
  value,
  onOpenFile,
  align = "center",
}: {
  value?: string | null;
  onOpenFile: (fileUrl?: string | null) => void;
  align?: "center" | "start";
}) {
  const url = resolveMediaUrl(value);
  if (!url) return <span className="text-gray-400">-</span>;
  const name = fileNameFromUrl(value);
  return (
    <div className={`flex items-center gap-1.5 ${align === "start" ? "justify-start" : "justify-center"}`}>
      <button
        type="button"
        aria-label={`View ${name}`}
        title="View"
        onClick={() => onOpenFile(url)}
        className="inline-flex h-8 w-8 items-center justify-center rounded border border-blue-100 text-blue-700 hover:bg-blue-50 hover:text-blue-900"
      >
        <span className={isImageUrl(url) ? "pi pi-image" : "pi pi-file-pdf"} aria-hidden="true" />
      </button>
      <a
        href={url}
        download={name}
        aria-label={`Download ${name}`}
        title="Download"
        className="inline-flex h-8 w-8 items-center justify-center rounded border border-green-100 text-green-700 hover:bg-green-50 hover:text-green-900"
      >
        <span className="pi pi-download" aria-hidden="true" />
      </a>
    </div>
  );
}

function DocumentHistoryDialog({
  vehicle,
  rows,
  loading,
  error,
  onClose,
  onOpenFile,
}: {
  vehicle: VehicleCreationRecord;
  rows: VehicleDocumentHistoryRecord[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onOpenFile: (fileUrl?: string | null) => void;
}) {
  const documentLabel = (value?: string | null) => {
    if (value === "INSURANCE") return "Insurance";
    if (value === "RC") return "RC";
    return value || "-";
  };

  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <div>
          <p className="text-lg font-semibold text-gray-800">Document History</p>
          <p className="mt-0.5 text-xs font-normal text-gray-500">{vehicle.vehicle_no}</p>
        </div>
      }
      style={{ width: "min(980px, 94vw)" }}
      modal
      draggable={false}
      resizable={false}
    >
      <div className="pt-2">
        {loading && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading document history">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-12 rounded-md bg-gray-100 animate-pulse" />
            ))}
          </div>
        )}

        {!loading && error && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && rows.length === 0 && (
          <div className="rounded-md border border-gray-200 bg-gray-50 px-4 py-8 text-center">
            <p className="text-sm font-medium text-gray-700">No document history yet</p>
            <p className="mt-1 text-xs text-gray-500">
              Renewed insurance or RC changes will appear here after the vehicle is updated.
            </p>
          </div>
        )}

        {!loading && !error && rows.length > 0 && (
          <div className="max-h-[60vh] overflow-auto rounded-md border border-gray-200">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="sticky top-0 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-3 py-2">Document</th>
                  <th className="px-3 py-2">Old No.</th>
                  <th className="px-3 py-2">New No.</th>
                  <th className="px-3 py-2">Old Expiry</th>
                  <th className="px-3 py-2">New Expiry</th>
                  <th className="px-3 py-2">Old File</th>
                  <th className="px-3 py-2">New File</th>
                  <th className="px-3 py-2">Updated By</th>
                  <th className="px-3 py-2">Updated At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {rows.map((item) => (
                  <tr key={item.unique_id} className="align-top">
                    <td className="px-3 py-3 font-medium text-gray-800">{documentLabel(item.document_type)}</td>
                    <td className="px-3 py-3 text-gray-600">{item.previous_document_number || "-"}</td>
                    <td className="px-3 py-3 text-gray-800">{item.new_document_number || "-"}</td>
                    <td className="px-3 py-3 text-gray-600">{formatDate(item.previous_expiry_date)}</td>
                    <td className="px-3 py-3 text-gray-800">{formatDate(item.new_expiry_date)}</td>
                    <td className="px-3 py-3"><FileActions value={item.previous_file} onOpenFile={onOpenFile} /></td>
                    <td className="px-3 py-3"><FileActions value={item.new_file} onOpenFile={onOpenFile} /></td>
                    <td className="px-3 py-3 text-gray-600">{item.changed_by_name || item.changed_by_id || "-"}</td>
                    <td className="px-3 py-3 text-gray-600">{formatDate(item.changed_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Dialog>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function VehicleCreationListPage() {
  const { t } = useTranslation();
  const { canEdit, canAdd, canImport } = useScreenAccess();
  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "transport-master",
    "vehicle-creation",
    VEHICLE_CREATION_COLUMN_FIELDS,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [modalImage, setModalImage] = useState<string | null>(null);
  const [historyVehicle, setHistoryVehicle] = useState<VehicleCreationRecord | null>(null);
  const [maintenanceVehicle, setMaintenanceVehicle] = useState<VehicleCreationRecord | null>(null);
  const [historyRows, setHistoryRows] = useState<VehicleDocumentHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [filteredRows, setFilteredRows] = useState<VehicleCreationRecord[]>([]);
  const [filters, setFilters] = useState<DataTableFilterMeta>({
    global: {
      value: null as string | null,
      matchMode: FilterMatchMode.CONTAINS,
    },
    vehicle_no: {
      value: null as string | null,
      matchMode: FilterMatchMode.STARTS_WITH,
    },
    vehicle_type_name: {
      value: null as string | null,
      matchMode: FilterMatchMode.STARTS_WITH,
    },
    fuel_type_name: {
      value: null as string | null,
      matchMode: FilterMatchMode.STARTS_WITH,
    },
    vehicle_condition: {
      value: null as string | null,
      matchMode: FilterMatchMode.STARTS_WITH,
    },
    insurance_expiry_date: {
      value: null as string | null,
      matchMode: FilterMatchMode.STARTS_WITH,
    },
    is_active: {
      value: null as boolean | null,
      matchMode: FilterMatchMode.EQUALS,
    },
  });

  const [allVehicles, setAllVehicles] = useState<VehicleCreationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [refetchTrigger, setRefetchTrigger] = useState(0);
  const requestIdRef = useRef(0);
  const BULK_KEY = "vehicle-creation";
  const [uploadResult, setUploadResult] = useState<BulkUploadResult | null>(
    () => loadBulkResult(BULK_KEY),
  );
  const [resultOpen, setResultOpen] = useState(false);
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  // ── Company / Project ─────────────────────────────────────────────────────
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
  const { companies, isSuperAdmin } = companyProject.selection;

  // Add/Edit uses the same persistent, lazy-loaded drawer pattern as Ward.
  // It preserves the list's company/project scope and refreshes only after save.
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  });
  const openFormDrawer = (id: string | null) =>
    setFormDrawer((current) => ({ open: true, id, key: current.key + 1 }));
  const closeFormDrawer = () =>
    setFormDrawer((current) => ({ ...current, open: false }));

  // ── Load data ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) {
      requestIdRef.current += 1;
      setAllVehicles([]);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      requestIdRef.current += 1;
      setAllVehicles([]);
      return;
    }

    let mounted = true;
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;

    vehicleCreationApi
      .readAll({ params })
      .then((data: unknown) => {
        if (!mounted || requestId !== requestIdRef.current) return;
        const list = Array.isArray(data)
          ? (data as VehicleCreationRecord[])
          : [];
        const seen = new Set<string>();
        setAllVehicles(
          list.filter((row) => {
            const key = row.unique_id?.toString();
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
          }),
        );
      })
      .catch((error: unknown) => {
        if (!mounted || requestId !== requestIdRef.current) return;
        Swal.fire({
          icon: "error",
          title: t("common.error"),
          text: String(error),
        });
      })
      .finally(() => {
        if (mounted && requestId === requestIdRef.current) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [t, refetchTrigger, companyUniqueId, projectId, isSuperAdmin, companies.length]);

  // Company/project scoping is now applied server-side via params above —
  // no client-side narrowing needed.
  const rows: VehicleCreationRecord[] = useMemo(
    () =>
      (isSuperAdmin && companies.length === 0) || (!companyUniqueId && !isSuperAdmin)
        ? []
        : allVehicles,
    [allVehicles, companies.length, companyUniqueId, isSuperAdmin],
  );

  // Keeps exported Excel rows in sync with the currently displayed
  // (filtered/searched) rows rather than the full unfiltered set.
  useEffect(() => {
    setFilteredRows(rows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allVehicles, companyUniqueId, isSuperAdmin, companies.length]);

  // ── Filter handlers ───────────────────────────────────────────────────────
  const onFilter = (e: DataTableFilterEvent) => setFilters(e.filters);

  const onGlobalFilterChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setGlobalFilterValue(value);
    setFilters((prev) => ({
      ...prev,
      global: { value, matchMode: FilterMatchMode.CONTAINS },
    }));
  };

  // Active / Inactive in the Filters panel; applied to the table's
  // `is_active` column filter.
  const statusFilter = useOptionFilter({
    param: "is_active",
    label: "Status",
    options: [
      { label: "Active", value: "active" },
      { label: "Inactive", value: "inactive" },
    ],
    onAppliedChange: (value) =>
      setFilters((prev) => ({
        ...prev,
        is_active: {
          value: value ? value === "active" : null,
          matchMode: FilterMatchMode.EQUALS,
        },
      })),
  });

  // ── Bulk upload ───────────────────────────────────────────────────────────
  const downloadVehicleTemplate = async () => {
    await exportTemplateToExcel(
      VEHICLE_BULK_TEMPLATE_COLUMNS,
      getAdminScreenExcelFilename("template"),
      "Vehicles",
    );
  };

  const handleVehicleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const originalRows = (await readExcelRows(file)) as Record<
        string,
        unknown
      >[];
      const csvFile = await excelFileToCsvFile(file, "vehicle_bulk_upload.csv");
      const formData = new FormData();
      formData.append("file", csvFile);
      if (companyUniqueId) formData.append("company_id_input", companyUniqueId);
      if (projectId) formData.append("project_id_input", projectId);

      const res = await runBulkUpload(adminApi.vehicleCreations, formData);

      const errors = normalizeBulkErrors(res.errors, originalRows);
      const successCount = Number(res.success_count ?? 0);
      recordExcelAudit("upload_excel", {
        file_name: file.name,
        status: "completed",
        success_count: successCount,
        error_count: errors.length,
      });
      const result: BulkUploadResult = {
        fileName: file.name,
        successCount,
        errors,
        originalRows,
      };
      // Persist rejected rows so they stay visible across refetch / reload.
      if (errors.length > 0) saveBulkResult(BULK_KEY, result);
      else clearBulkResult(BULK_KEY);
      setUploadResult(result);
      setResultOpen(true);

      Swal.fire({
        icon: errors.length > 0 ? "warning" : "success",
        title: "Upload Completed",
        text: `Success: ${successCount} · Rejected: ${errors.length}. ${errors.length > 0 ? "See rejected list below." : ""}`,
      });

      setRefetchTrigger((prev) => prev + 1);
    } catch (err) {
      console.error("Vehicle bulk upload failed:", err);
      recordExcelAudit("upload_excel", {
        file_name: file.name,
        status: "failed",
      });
      Swal.fire("Error", "Upload failed", "error");
    } finally {
      event.target.value = "";
    }
  };

  // ── Delete ────────────────────────────────────────────────────────────────
  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await vehicleCreationApi.delete(id, withDeleteReason(reason));
      setAllVehicles((current) =>
        current.filter((item) => item.unique_id !== id),
      );
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      console.error("Failed to delete vehicle:", error);
      Swal.fire({
        icon: "error",
        title: t("common.delete_failed"),
        text: t("common.request_failed"),
      });
    }
  };

  // ── File preview ──────────────────────────────────────────────────────────
  const openFile = (fileUrl?: string | null) => {
    if (!fileUrl) return;
    if (isImageUrl(fileUrl)) {
      setModalImage(fileUrl);
    } else {
      window.open(fileUrl, "_blank", "noopener,noreferrer");
    }
  };

  const openDocumentHistory = async (row: VehicleCreationRecord) => {
    setHistoryVehicle(row);
    setHistoryRows([]);
    setHistoryError(null);
    setHistoryLoading(true);

    try {
      const response = await vehicleCreationApi.read(`${row.unique_id}/document-history/`);
      setHistoryRows(toHistoryList(response));
    } catch (error) {
      console.error("Failed to load vehicle document history:", error);
      setHistoryError(t("common.request_failed"));
    } finally {
      setHistoryLoading(false);
    }
  };

  // ── Status toggle ─────────────────────────────────────────────────────────
  const statusTemplate = (row: VehicleCreationRecord) => {
    const updateStatus = async (value: boolean) => {
      setPendingStatusId(row.unique_id);
      setIsUpdating(true);
      try {
        await vehicleCreationApi.update(
          row.unique_id,
          filterPayload({
            vehicle_no: row.vehicle_no,
            vehicle_type_id: row.vehicle_type_id ?? null,
            fuel_type_id: row.fuel_type_id ?? null,
            capacity: row.capacity ?? null,
            mileage_per_liter: row.mileage_per_liter ?? null,
            service_record: row.service_record ?? null,
            vehicle_insurance: row.vehicle_insurance ?? null,
            insurance_expiry_date: row.insurance_expiry_date ?? null,
            vehicle_condition: row.vehicle_condition ?? "NEW",
            fuel_tank_capacity: row.fuel_tank_capacity ?? null,
            tare_weight_kg: row.tare_weight_kg ?? null,
            is_active: value,
          }) as Record<string, unknown>,
        );
        setAllVehicles((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id
              ? { ...item, is_active: value }
              : item,
          ),
        );
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          text: row.vehicle_no,
          timer: 2000,
        });
      } catch (error) {
        console.error("Status update failed:", error);
        Swal.fire({
          icon: "error",
          title: t("common.update_status_failed"),
          text: t("common.request_failed"),
        });
      } finally {
        setPendingStatusId(null);
        setIsUpdating(false);
      }
    };

    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || (isUpdating && pendingStatusId === row.unique_id)}
        onCheckedChange={updateStatus}
      />
    );
  };

  // ── Action buttons ────────────────────────────────────────────────────────
  const actionTemplate = (row: VehicleCreationRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
        actions={[
          {
            key: "document-history",
            label: t("admin.vehicle_creation.document_history"),
            icon: <span className="pi pi-history text-sm" aria-hidden="true" />,
            onClick: () => void openDocumentHistory(row),
          },
          {
            key: "maintenance-history",
            label: t("admin.vehicle_creation.maintenance_history"),
            icon: <span className="pi pi-wrench text-sm" aria-hidden="true" />,
            onClick: () => setMaintenanceVehicle(row),
          },
        ]}
      />
    </div>
  );

  const conditionLabel = (value?: string | null) => {
    if (value === "SECOND_HAND")
      return t("admin.vehicle_creation.condition_second_hand");
    if (value === "NEW") return t("admin.vehicle_creation.condition_new");
    return value || "-";
  };

  // ── Column visibility (per viewer) ────────────────────────────────────────
  const columnState = useColumnVisibility(
    "vehicle-creation",
    useMemo(
      () => [
        { key: "vehicle_no", label: t("admin.vehicle_creation.vehicle_no"), locked: true },
        ...VEHICLE_OPTIONAL_COLUMNS.filter((key) => showCol(key)).map((key) => ({
          key,
          label:
            key === "operational_status"
              ? t("admin.vehicle_creation.operational_status")
              : key === "insurance_expiry_date"
                ? t("admin.vehicle_creation.insurance_expiry_date")
                : t("admin.vehicle_creation.fuel_type"),
        })),
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [showCol, t],
    ),
  );
  const inRow = (key: (typeof VEHICLE_OPTIONAL_COLUMNS)[number]) =>
    (key === "operational_status" || showCol(key)) && columnState.isVisible(key);

  // ── Stats (computed from the loaded list; no aggregate endpoint) ─────────
  const stats = useMemo(() => {
    let active = 0;
    let breakdown = 0;
    let expiring = 0;
    let expired = 0;
    let capacity = 0;
    rows.forEach((row) => {
      if (row.is_active) {
        active += 1;
        capacity += toNumber(row.capacity);
      }
      if (row.operational_status === "BREAKDOWN") breakdown += 1;
      const days = daysUntil(row.insurance_expiry_date);
      if (days !== null && days < 0) expired += 1;
      else if (days !== null && days <= INSURANCE_WARN_DAYS) expiring += 1;
    });
    return { active, inactive: rows.length - active, breakdown, expiring, expired, capacity };
  }, [rows]);
  const statsLoading = isLoading && rows.length === 0;

  // ── Cells ─────────────────────────────────────────────────────────────────
  const operationalBadge = (row: VehicleCreationRecord) =>
    row.operational_status === "BREAKDOWN" ? (
      <StatusBadge tone="danger" pulse>
        {t("admin.vehicle_creation.operational_status_breakdown")}
      </StatusBadge>
    ) : (
      <StatusBadge tone="success">{t("admin.vehicle_creation.operational_status_active")}</StatusBadge>
    );

  const insuranceCell = (row: VehicleCreationRecord) => {
    const days = daysUntil(row.insurance_expiry_date);
    if (days === null) return <span className="text-gray-400">-</span>;
    return (
      <div className="flex flex-col items-end gap-1 md:items-start">
        <span className="font-medium tabular-nums">{formatDate(row.insurance_expiry_date)}</span>
        {days < 0 ? (
          <StatusBadge tone="danger">{t("admin.vehicle_creation.expired")}</StatusBadge>
        ) : days <= INSURANCE_WARN_DAYS ? (
          <StatusBadge tone="warning" pulse>
            {t("admin.vehicle_creation.expires_in", { count: days })}
          </StatusBadge>
        ) : null}
      </div>
    );
  };

  // ── Expand panel: every field not in the main row ─────────────────────────
  const specsGroup = t("admin.vehicle_creation.specifications");
  const assignmentGroup = t("admin.vehicle_creation.assignment");
  const documentsGroup = t("admin.vehicle_creation.documents");
  const detailFields: DetailField<VehicleCreationRecord>[] = [
    { key: "fuel", group: specsGroup, label: t("admin.vehicle_creation.fuel_type"), value: (r) => r.fuel_type_name, field: "fuel_type_name", hidden: !showCol("fuel_type_name") || inRow("fuel_type_name") },
    { key: "condition", group: specsGroup, label: t("admin.vehicle_creation.vehicle_condition"), value: (r) => conditionLabel(r.vehicle_condition), field: "vehicle_condition", hidden: !showCol("vehicle_condition") },
    { key: "capacity", group: specsGroup, label: t("admin.vehicle_creation.capacity"), value: (r) => r.capacity, field: "capacity", hidden: !showCol("capacity") },
    { key: "mileage", group: specsGroup, label: t("admin.vehicle_creation.mileage_per_liter"), value: (r) => r.mileage_per_liter, field: "mileage_per_liter", hidden: !showCol("mileage_per_liter") },
    { key: "tank", group: specsGroup, label: t("admin.vehicle_creation.fuel_tank_capacity"), value: (r) => r.fuel_tank_capacity, field: "fuel_tank_capacity", hidden: !showCol("fuel_tank_capacity") },
    { key: "tare", group: specsGroup, label: t("admin.vehicle_creation.tare_weight_kg"), value: (r) => r.tare_weight_kg, field: "tare_weight_kg", hidden: !showCol("tare_weight_kg") },
    { key: "operational", group: specsGroup, label: t("admin.vehicle_creation.operational_status"), value: operationalBadge, hidden: inRow("operational_status") },
    { key: "supervisor", group: assignmentGroup, label: t("admin.vehicle_creation.supervisor"), value: (r) => r.supervisor_name, hidden: !showCol("supervisor_name") },
    { key: "company", group: assignmentGroup, label: t("common.company"), value: (r) => r.company_name },
    { key: "project", group: assignmentGroup, label: t("common.project"), value: (r) => r.project_name },
    { key: "insurance", group: documentsGroup, label: t("admin.vehicle_creation.vehicle_insurance"), value: (r) => r.vehicle_insurance, hidden: !showCol("vehicle_insurance") },
    { key: "insurance_expiry", group: documentsGroup, label: t("admin.vehicle_creation.insurance_expiry_date"), value: (r) => formatDate(r.insurance_expiry_date), tone: "warn", hidden: !showCol("insurance_expiry_date") || inRow("insurance_expiry_date") },
    { key: "rc", group: documentsGroup, label: t("admin.vehicle_creation.rc_upload"), value: (r) => (r.rc_upload ? <FileActions value={r.rc_upload} onOpenFile={openFile} align="start" /> : null), hidden: !showCol("rc_upload") },
    { key: "insurance_file", group: documentsGroup, label: t("admin.vehicle_creation.vehicle_insurance_file"), value: (r) => (r.vehicle_insurance_file ? <FileActions value={r.vehicle_insurance_file} onOpenFile={openFile} align="start" /> : null), hidden: !showCol("vehicle_insurance_file") },
    { key: "service", group: documentsGroup, label: t("admin.vehicle_creation.service_record"), value: (r) => r.service_record, full: true, hidden: !showCol("service_record") },
  ];

  const detailFooter = (row: VehicleCreationRecord) => (
    <>
      <button
        type="button"
        onClick={() => void openDocumentHistory(row)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:border-green-300 hover:text-green-700 dark:text-gray-200"
      >
        <History className="h-3.5 w-3.5" aria-hidden />
        {t("admin.vehicle_creation.document_history")}
      </button>
      <button
        type="button"
        onClick={() => setMaintenanceVehicle(row)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:border-green-300 hover:text-green-700 dark:text-gray-200"
      >
        <Wrench className="h-3.5 w-3.5" aria-hidden />
        {t("admin.vehicle_creation.maintenance_history")}
      </button>
    </>
  );

  // ── Table header ──────────────────────────────────────────────────────────
  const renderHeader = () => (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={(value) =>
        onGlobalFilterChange({ target: { value } } as React.ChangeEvent<HTMLInputElement>)
      }
      searchPlaceholder={t("admin.vehicle_creation.search_placeholder")}
    />
  );

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.vehicle_creation.title")}
        subtitle={t("admin.vehicle_creation.subtitle")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("admin.vehicle_creation.add")}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Truck}
          tone="primary"
          label={t("admin.vehicle_creation.stat_active")}
          value={stats.active}
          loading={statsLoading}
          trend={t("admin.vehicle_creation.stat_inactive", { count: stats.inactive })}
          trendTone="neutral"
        />
        <StatCard
          index={1}
          icon={Wrench}
          tone="red"
          label={t("admin.vehicle_creation.stat_breakdown")}
          value={stats.breakdown}
          loading={statsLoading}
          trend={
            stats.breakdown > 0
              ? t("admin.vehicle_creation.stat_review")
              : t("admin.vehicle_creation.stat_breakdown_ok")
          }
          trendTone={stats.breakdown > 0 ? "red" : "neutral"}
        />
        <StatCard
          index={2}
          icon={ShieldAlert}
          tone="amber"
          label={t("admin.vehicle_creation.stat_insurance")}
          value={stats.expiring}
          loading={statsLoading}
          trend={
            stats.expired > 0
              ? t("admin.vehicle_creation.stat_insurance_expired", { count: stats.expired })
              : t("admin.vehicle_creation.stat_all_clear")
          }
          trendTone={stats.expired > 0 ? "red" : stats.expiring > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Gauge}
          tone="secondary"
          label={t("admin.vehicle_creation.stat_capacity")}
          value={stats.capacity}
          loading={statsLoading}
          trend={t("admin.vehicle_creation.stat_capacity_hint")}
        />
      </StatGrid>

      {uploadResult && uploadResult.errors.length > 0 && (
        <BulkRejectedPanel
          result={uploadResult}
          onClear={() => {
            clearBulkResult(BULK_KEY);
            setUploadResult(null);
          }}
          onReupload={
            canAdd && canImport ? () => fileInputRef.current?.click() : undefined
          }
          onViewAll={() => setResultOpen(true)}
          downloadFilename="vehicle_rejected.xlsx"
        />
      )}

      {/* Table */}
      <ExpandableDataTable<VehicleCreationRecord>
        value={rows}
        exportRows={filteredRows}
        onValueChange={(value) => setFilteredRows(value as VehicleCreationRecord[])}
        bulkImportable={false}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading && rows.length === 0}
        filters={filters}
        onFilter={onFilter}
        header={renderHeader()}
        filterPanel={combineFilters(companyProject, statusFilter)}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => setRefetchTrigger((current) => current + 1)}
        documentActions={{
          // the vehicle bulk upload (CSV conversion + company/project inputs)
          downloadTemplate: { onClick: () => void downloadVehicleTemplate() },
          uploadExcel: { onClick: () => fileInputRef.current?.click() },
        }}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        globalFilterFields={[
          ...(showCol("vehicle_no") ? ["vehicle_no"] : []),
          ...(showCol("vehicle_type_name") ? ["vehicle_type_name"] : []),
          ...(showCol("fuel_type_name") ? ["fuel_type_name"] : []),
          "company_name",
          "project_name",
        ]}
        emptyMessage={t("admin.vehicle_creation.empty_message")}
        detailFields={detailFields}
        detailFooter={detailFooter}
        renderDetail={(row) =>
          row.is_active ? (
            <VehicleTodaySummary
              vehicleId={row.unique_id}
              projectId={row.project_unique_id ?? row.project_id}
              companyId={row.company_unique_id ?? row.company_id}
            />
          ) : null
        }
      >
        <Column
          header={t("common.s_no")}
          body={(
            _: VehicleCreationRecord,
            { rowIndex }: { rowIndex: number },
          ) => rowIndex + 1}
          style={{ width: "4rem" }}
        />
        {showCol("vehicle_no") && (
          <Column
            field="vehicle_no"
            header={t("admin.vehicle_creation.vehicle_no")}
            sortable
            body={(row: VehicleCreationRecord) => (
              <div className="min-w-0 text-right md:text-left">
                <div className="truncate font-bold text-gray-900 dark:text-gray-50">{row.vehicle_no}</div>
                {showCol("vehicle_type_name") && row.vehicle_type_name ? (
                  <div className="truncate text-[11.5px] text-gray-500">{row.vehicle_type_name}</div>
                ) : null}
              </div>
            )}
          />
        )}
        {inRow("fuel_type_name") && (
          <Column
            field="fuel_type_name"
            header={t("admin.vehicle_creation.fuel_type")}
            sortable
            style={{ width: "13%" }}
          />
        )}
        {inRow("operational_status") && (
          <Column
            field="operational_status"
            header={t("admin.vehicle_creation.operational_status")}
            style={{ width: "17%" }}
            body={operationalBadge}
            sortable
          />
        )}
        {inRow("insurance_expiry_date") && (
          <Column
            field="insurance_expiry_date"
            header={t("admin.vehicle_creation.insurance_expiry_date")}
            style={{ width: "17%" }}
            body={insuranceCell}
            sortable
          />
        )}
        {showCol("is_active") && (
          <Column
            field="is_active"
            header={t("common.status")}
            body={statusTemplate}
            style={{ width: "7rem" }}
          />
        )}
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6rem" }}
        />
      </ExpandableDataTable>
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        hidden
        onChange={handleVehicleFileUpload}
      />

      <BulkUploadResultDialog
        visible={resultOpen}
        onClose={() => setResultOpen(false)}
        title="Vehicle bulk upload — rejected records"
        result={uploadResult}
        downloadFilename="vehicle_rejected.xlsx"
      />

      {/* Image preview */}
      {modalImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalImage(null)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setModalImage(null);
          }}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-xl rounded-2xl bg-white p-3 shadow-2xl dark:bg-gray-900"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              autoFocus
              aria-label={t("common.ui_kit.close")}
              className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg bg-white/90 text-gray-600 shadow hover:text-gray-900 dark:bg-gray-800 dark:text-gray-300"
              onClick={() => setModalImage(null)}
            >
              <X className="h-4 w-4" />
            </button>
            <img src={modalImage} alt="" className="max-h-[80vh] w-full rounded-xl object-contain" />
          </div>
        </div>
      )}

      {maintenanceVehicle && (
        <VehicleMaintenanceHistoryDialog vehicle={maintenanceVehicle} onClose={() => setMaintenanceVehicle(null)} />
      )}

      {historyVehicle && (
        <DocumentHistoryDialog
          vehicle={historyVehicle}
          rows={historyRows}
          loading={historyLoading}
          error={historyError}
          onClose={() => setHistoryVehicle(null)}
          onOpenFile={openFile}
        />
      )}

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <VehicleCreationForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              setRefetchTrigger((current) => current + 1);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
