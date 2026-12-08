import type { VehicleTypeRecord } from "./types";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";

import { Column } from "primereact/column";
import {
  AddButton,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  type DetailField,
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, Truck } from "lucide-react";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { vehicleTypeApi } from "@/helpers/admin";
import { FilterBar, type StatusFilterValue } from "@/components/common/FilterBar";
import { combineFilters, useOptionFilter } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const VehicleTypeCreationForm = lazy(() => import("./vechicle-typeCreationForm"));

const SORTABLE_FIELDS = new Set(["vehicleType", "is_active"]);

const cap = (str?: string | null) =>
  str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

const toRecordList = (value: unknown): VehicleTypeRecord[] => {
  if (Array.isArray(value)) return value as VehicleTypeRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: VehicleTypeRecord[] }).results;
  }
  return [];
};

export default function VehicleTypeCreationList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();

  const [rows, setRows] = useState<VehicleTypeRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);

  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusValue, setStatusValue] = useState<StatusFilterValue>("all");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const requestIdRef = useRef(0);

  // Add/Edit drawer (`key` bumps per open so the form starts fresh).
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  });
  const openFormDrawer = (id: string | null) =>
    setFormDrawer((current) => ({ open: true, id, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const ordering = sortField && SORTABLE_FIELDS.has(sortField)
    ? `${sortOrder === -1 ? "-" : ""}${sortField}`
    : undefined;

  const loadRows = async (page: number, limit: number) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setRows([]);
    try {
      const params: Record<string, string> = {};
      if (searchTerm) params.search = searchTerm;
      if (statusValue !== "all") params.is_active = statusValue === "active" ? "true" : "false";
      if (ordering) params.ordering = ordering;

      const response = await vehicleTypeApi.readAllwithPaginated(page, limit, { params });
      if (requestId !== requestIdRef.current) return;

      const list = toRecordList(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? (response as { count?: number }).count as number
          : list.length,
      );
    } catch (error: unknown) {
      if (requestId !== requestIdRef.current) return;
      Swal.fire({ icon: "error", title: t("common.error"), text: String(error) });
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRows(first / rowsPerPage + 1, rowsPerPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, first, rowsPerPage, searchTerm, statusValue, ordering]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  // "Excel (all data)" is built server-side for the full (unpaginated),
  // currently-filtered result set.
  const onServerExport = (filename: string, sheetName: string) => {
    const params: Record<string, string> = {};
    if (searchTerm) params.search = searchTerm;
    if (statusValue !== "all") params.is_active = statusValue === "active" ? "true" : "false";

    return vehicleTypeApi.exportToExcel({ params }, filename, sheetName);
  };

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  const onGlobalFilterChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setGlobalFilterValue(e.target.value);
  };

  const onStatusFilterChange = (value: StatusFilterValue) => {
    setStatusValue(value);
    setFirst(0);
  };

  const statusFilter = useOptionFilter({
    param: "is_active",
    label: t("common.status"),
    options: [
      { label: "Active", value: "active" },
      { label: "Inactive", value: "inactive" },
    ],
    onAppliedChange: (value) =>
      onStatusFilterChange((value || "all") as StatusFilterValue),
  });

  const statusTemplate = (row: VehicleTypeRecord) => {
    const updateStatus = async (value: boolean) => {
      setPendingStatusId(row.unique_id);
      setIsUpdating(true);
      try {
        await vehicleTypeApi.update(row.unique_id, {
          vehicleType: row.vehicleType,
          description: row.description,
          is_active: value,
        });
        setRows((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id ? { ...item, is_active: value } : item
          )
        );
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      } catch (error) {
        console.error("Failed to update vehicle type status:", error);
      } finally {
        setPendingStatusId(null);
        setIsUpdating(false);
      }
    };

    return (
      <Switch
        checked={Boolean(row.is_active)}
        disabled={!canEdit || (isUpdating && pendingStatusId === row.unique_id)}
        onCheckedChange={updateStatus}
      />
    );
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await vehicleTypeApi.delete(id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== id));
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire({
        icon: "error",
        title: t("common.delete_failed"),
        text: String(error ?? t("common.request_failed")),
      });
    }
  };

  const actionTemplate = (row: VehicleTypeRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (
    _: VehicleTypeRecord,
    { rowIndex }: { rowIndex: number }
  ) => rowIndex + 1;

  const renderHeader = () => (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={(value) =>
        onGlobalFilterChange({ target: { value } } as React.ChangeEvent<HTMLInputElement>)
      }
      searchPlaceholder={t("admin.vehicle_type.search_placeholder")}
    />
  );

  const detailFields: DetailField<VehicleTypeRecord>[] = [
    { key: "description", label: t("common.description"), group: t("common.ui_kit.details"), value: (row) => row.description, full: true },
  ];

  const activeOnPage = rows.filter((row) => row.is_active).length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.vehicle_type.title")}
        subtitle={t("admin.vehicle_type.subtitle")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton label={t("admin.vehicle_type.add")} onClick={() => openFormDrawer(null)} />
            </Can>
          </>
        }
      />

      <StatGrid className="xl:grid-cols-3">
        <StatCard
          index={0}
          icon={Truck}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.vehicle_type.label")}`}
          value={totalRecords}
          loading={isLoading && totalRecords === 0}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={rows.length - activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={rows.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<VehicleTypeRecord>
        filterPanel={combineFilters(statusFilter)}
        value={rows}
        onServerExport={onServerExport}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        totalRecords={totalRecords}
        onPage={onPage}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={onSort}
        loading={isLoading}
        rowsPerPageOptions={[5, 10, 25, 50]}
        header={renderHeader()}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("admin.vehicle_type.empty_message")}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        <Column
          field="vehicleType"
          header={t("admin.vehicle_type.label")}
          sortable={SORTABLE_FIELDS.has("vehicleType")}
          body={(row: VehicleTypeRecord) => <span className="font-semibold">{cap(row.vehicleType)}</span>}
        />

        <Column
          field="is_active"
          header={t("common.status")}
          sortable={SORTABLE_FIELDS.has("is_active")}
          body={statusTemplate}
          style={{ width: "7.5rem" }}
        />

        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <VehicleTypeCreationForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadRows(first / rowsPerPage + 1, rowsPerPage);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
