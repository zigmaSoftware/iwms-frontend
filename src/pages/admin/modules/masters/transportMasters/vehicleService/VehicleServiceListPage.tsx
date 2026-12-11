import type { VehicleService } from "./types";
import { Can } from "@/contexts/ScreenPermissionContext";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { apiErrorMessage } from "@/utils/apiErrorMessage";
import { Column } from "primereact/column";
import { useTranslation } from "react-i18next";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useStatusFilter, combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { FilterBar } from "@/components/common/FilterBar";
import { adminApi } from "@/helpers/admin/registry";
import { Switch } from "@/components/ui/switch";
import { ActionMenu } from "@/components/ui/ActionMenu";
import {
  AddButton,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  type DetailField,
  type StatusBadgeTone,
} from "@/components/common/kit";
import { BatteryCharging, ClipboardList, FileText, IndianRupee, Wrench } from "lucide-react";

// Add/Edit open in a slide-over; loaded on first open only.
const VehicleServiceForm = lazy(() => import("./VehicleServiceForm"));

const recordsOf = (value: unknown): VehicleService[] =>
  Array.isArray(value) ? value as VehicleService[] : (value as { results?: VehicleService[] })?.results ?? [];

const TYRE_BATTERY_COLUMN_FIELDS: Record<string, string[]> = {
  service_date: ["service_date"],
  item_type_id: ["item_type_id", "itemType"],
  vehicle_id_input: ["vehicle_id_input", "vehicle_id", "vehicle"],
  item_name: ["item_name", "item_id", "item"],
  item_code: ["item_code"],
  vehicle_no: ["vehicle_no", "vehicle_id", "vehicle"],
  service_cost: ["service_cost"],
  is_active: ["is_active", "status", "active_status"],
  document: ["document"],
};

const SERVICE_TYPE_META: Record<VehicleService["item_type"], { label: string; tone: StatusBadgeTone }> = {
  TYRE: { label: "Tyre", tone: "info" },
  BATTERY: { label: "Battery", tone: "secondary" },
  REPAIR: { label: "Repair", tone: "warning" },
  GENERAL: { label: "General Service", tone: "neutral" },
};

const formatCost = (value: VehicleService["service_cost"]) =>
  value == null || value === ""
    ? "-"
    : Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function VehicleServiceListPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const { showColumn: showCol } = useFieldVisibility(
    "transport-master",
    "vehicle-services",
    TYRE_BATTERY_COLUMN_FIELDS
  );

  const statusFilter = useStatusFilter(() => setFirst(0));
  const statusValue = statusFilter.value;

  const [rows, setRows] = useState<VehicleService[]>([]);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  // Server total for the paginator ("1–10 of N") — the list is server-paged.
  const [totalRecords, setTotalRecords] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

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
  // Search box (server-side `?search=`), debounced so typing does not refetch per key.
  const [searchText, setSearchText] = useState("");
  const search = useDebouncedValue(searchText.trim(), 350);
  // Only the newest request may update the table (older, slower ones are dropped).
  const latestRequest = useRef(0);

  const loadRows = async (page: number, limit: number) => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (statusValue) params.is_active = String(statusValue);
    if (search) params.search = search;

    try {
      const response = await adminApi.vehicleServices.readAllwithPaginated(page, limit, { params });
      if (requestId !== latestRequest.current) return;
      const list = recordsOf(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: unknown })?.count === "number"
          ? (response as { count: number }).count
          : list.length,
      );
    } catch { Swal.fire("Error", "Unable to load tyre/battery records.", "error"); }
    finally { if (requestId === latestRequest.current) setIsLoading(false); }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) {
      setRows([]);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      setRows([]);
      return;
    }
    void loadRows(first / rowsPerPage + 1, rowsPerPage);
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length, first, rowsPerPage, statusValue, search]);

  const remove = async (row: VehicleService) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;
    try {
      await adminApi.vehicleServices.delete(row.unique_id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== row.unique_id));
      Swal.fire("Deleted", "Vehicle service record deleted.", "success");
    } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Unable to delete vehicle service record."), "error"); }
  };

  const statusTemplate = (row: VehicleService) => {
    const updateStatus = async (value: boolean) => {
      try {
        await adminApi.vehicleServices.update(row.unique_id, {
          company_id_input: row.company_id,
          project_id_input: row.project_id,
          vehicle_id_input: row.vehicle_id,
          item_type_id: row.item_type,
          item_id_input: row.item_id ?? "",
          service_date: row.service_date,
          remarks: row.remarks,
          is_active: value,
        } as Record<string, unknown>);
        setRows((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id ? { ...item, is_active: value } : item
          )
        );
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      } catch { Swal.fire("Error", "Failed to update status.", "error"); }
    };

    return (
      <Switch
        checked={row.is_active}
        onCheckedChange={updateStatus}
      />
    );
  };

  const actionTemplate = (row: VehicleService) => (
    <div className="flex justify-center"><ActionMenu onEdit={() => openFormDrawer(row.unique_id)} onDelete={() => void remove(row)} /></div>
  );

  const indexTemplate = (_: VehicleService, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  const typeBadge = (row: VehicleService) => {
    const meta = SERVICE_TYPE_META[row.item_type];
    return meta ? <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge> : row.item_type;
  };

  const documentLink = (row: VehicleService) =>
    row.document ? (
      <a
        href={row.document}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="View document"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-800"
      >
        <FileText className="h-4 w-4" aria-hidden />
        {t("admin.tyre_battery.view_document", "View document")}
      </a>
    ) : null;

  const detailFields: DetailField<VehicleService>[] = [
    { key: "item", label: "Item", group: t("common.ui_kit.details"), value: (row) => row.item_name, hidden: !showCol("item_name") },
    { key: "item_code", label: "Item Code", group: t("common.ui_kit.details"), value: (row) => row.item_code, hidden: !showCol("item_code") },
    { key: "document", label: "Document", group: t("common.ui_kit.details"), value: documentLink, hidden: !showCol("document") },
    { key: "remarks", label: t("admin.tyre_battery.remarks", "Remarks"), group: t("common.ui_kit.details"), value: (row) => row.remarks, full: true },
  ];

  const activeRows = rows.filter((row) => row.is_active);
  const countType = (...types: VehicleService["item_type"][]) =>
    activeRows.filter((row) => types.includes(row.item_type)).length;
  const totalCost = activeRows.reduce((total, row) => total + (Number(row.service_cost) || 0), 0);

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Vehicle Service"
        subtitle="Manage vehicle repairs, tyres, batteries, and general services."
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add"><AddButton label={t("admin.tyre_battery.add")} onClick={() => openFormDrawer(null)} /></Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={ClipboardList}
          tone="primary"
          label={t("admin.tyre_battery.stat_services", "Service records")}
          value={rows.length}
          loading={isLoading && rows.length === 0}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={1}
          icon={BatteryCharging}
          tone="blue"
          label={t("admin.tyre_battery.stat_tyre_battery", "Tyre & battery")}
          value={countType("TYRE", "BATTERY")}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={Wrench}
          tone="amber"
          label={t("admin.tyre_battery.stat_repairs", "Repairs & general")}
          value={countType("REPAIR", "GENERAL")}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={IndianRupee}
          tone="secondary"
          label={t("admin.tyre_battery.stat_cost", "Service cost")}
          value={totalCost}
          decimals={2}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<VehicleService>
        value={rows}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        totalRecords={totalRecords}
        onPage={(event) => {
          setFirst(event.first);
          setRowsPerPage(event.rows);
        }}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        emptyMessage="No tyre/battery records found."
        header={
          <FilterBar
            searchValue={searchText}
            onSearchChange={(value) => {
              setSearchText(value);
              setFirst(0);
            }}
            searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.tyre_battery") })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />

        {showCol("vehicle_no") && (
          <Column
            header="Vehicle"
            body={(row: VehicleService) => <span className="font-semibold">{row.vehicle_no}</span>}
          />
        )}

        {showCol("item_type") && (
          <Column
            header="Service Type"
            style={{ width: "16%" }}
            body={typeBadge}
          />
        )}

        {showCol("service_date") && (
          <Column
            header="Service Date"
            style={{ width: "15%" }}
            body={(row: VehicleService) => row.service_date}
          />
        )}

        {showCol("service_cost") && (
          <Column
            header="Service Cost"
            style={{ width: "14%" }}
            bodyClassName="md:text-right"
            body={(row: VehicleService) => formatCost(row.service_cost)}
          />
        )}

        {showCol("is_active") && (
          <Column
            header="Status"
            style={{ width: "7.5rem" }}
            body={statusTemplate}
          />
        )}
        <Column
          header="Actions"
          style={{ width: "6.5rem", textAlign: "center" }}
          body={actionTemplate}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <VehicleServiceForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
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
