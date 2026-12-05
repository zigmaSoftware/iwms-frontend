import type { Fuel } from "./types";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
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
import { CheckCircle2, CircleSlash, Fuel as FuelIcon } from "lucide-react";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { useTranslation } from "react-i18next";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters, useStatusFilter } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { fuelApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const FuelForm = lazy(() => import("./fuelForm"));


const FUEL_COLUMN_FIELDS: Record<string, string[]> = {
  fuel_type: ["fuel_type", "fuel"],
  is_active: ["is_active", "active_status", "status"],
};

const SORTABLE_FIELDS = new Set(["fuel_type", "is_active"]);

// ─── Helpers ──────────────────────────────────────────────────────────────────

const cap = (str?: string) =>
  str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

const toRecordList = (value: unknown): Fuel[] => {
  if (Array.isArray(value)) return value as Fuel[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: Fuel[] }).results;
  }
  return [];
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function FuelList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "transport-master",
    "fuel",
    FUEL_COLUMN_FIELDS
  );

  const [rows, setRows] = useState<Fuel[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);

  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const requestIdRef = useRef(0);

  // ── Company / project selection ───────────────────────────────────────────
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const companyProject = useCompanyProjectFilter(() => setFirst(0), {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;
  // Applied status: "true" | "false" | "" (all) → `is_active`.
  const statusFilter = useStatusFilter(() => setFirst(0));
  const statusValue = statusFilter.value;

  // ── Add/Edit drawer (`key` bumps per open so the form starts fresh) ──────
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

  // ── Load data ─────────────────────────────────────────────────────────────
  const loadRows = async (page: number, limit: number) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setRows([]);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;
      if (searchTerm) params.search = searchTerm;
      if (statusValue) params.is_active = statusValue;
      if (ordering) params.ordering = ordering;

      const response = await fuelApi.readAllwithPaginated(page, limit, { params });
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
    if (isSuperAdmin && companies.length === 0) {
      requestIdRef.current += 1;
      setRows([]);
      setTotalRecords(0);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      requestIdRef.current += 1;
      setRows([]);
      setTotalRecords(0);
      return;
    }
    void loadRows(first / rowsPerPage + 1, rowsPerPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length, first, rowsPerPage, searchTerm, statusValue, ordering]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  // ── Pagination / sort handlers ────────────────────────────────────────────
  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  // ── Filter handlers ───────────────────────────────────────────────────────
  const onGlobalFilterChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setGlobalFilterValue(e.target.value);
  };

  // ── Status toggle ─────────────────────────────────────────────────────────
  const statusTemplate = (row: Fuel) => {
    const updateStatus = async (value: boolean) => {
      setPendingStatusId(row.unique_id);
      setIsUpdating(true);
      try {
        await fuelApi.update(
          row.unique_id,
          filterPayload({
            fuel_type: row.fuel_type,
            description: row.description,
            is_active: value,
          }) as Record<string, unknown>
        );
        setRows((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id ? { ...item, is_active: value } : item
          )
        );
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      } catch (err) {
        console.error("Failed to update status:", err);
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

  // ── Delete ────────────────────────────────────────────────────────────────
  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await fuelApi.delete(id, withDeleteReason(reason));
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

  // ── Action buttons ────────────────────────────────────────────────────────
  const actionTemplate = (row: Fuel) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (_: Fuel, { rowIndex }: { rowIndex: number }) =>
    rowIndex + 1;

  // ── Export ────────────────────────────────────────────────────────────────
  // "Excel (all data)" is built server-side for the full (unpaginated),
  // currently-filtered result set.
  const onServerExport = (filename: string, sheetName: string) => {
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (searchTerm) params.search = searchTerm;
    if (statusValue) params.is_active = statusValue;

    return fuelApi.exportToExcel({ params }, filename, sheetName);
  };

  // ── Table header ──────────────────────────────────────────────────────────
  const header = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={(value) =>
        onGlobalFilterChange({ target: { value } } as React.ChangeEvent<HTMLInputElement>)
      }
      searchPlaceholder={t("admin.fuel.search_placeholder")}
    />
  );

  // ── Expand panel ──────────────────────────────────────────────────────────
  const detailFields: DetailField<Fuel>[] = [
    { key: "description", label: t("common.description"), group: t("common.ui_kit.details"), value: (row) => row.description, full: true },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
  ];

  const activeOnPage = rows.filter((row) => row.is_active).length;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.fuel.title")}
        subtitle={t("admin.fuel.subtitle")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton label={t("admin.fuel.add")} onClick={() => openFormDrawer(null)} />
            </Can>
          </>
        }
      />

      <StatGrid className="xl:grid-cols-3">
        <StatCard
          index={0}
          icon={FuelIcon}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.fuel.fuel_type")}`}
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

      <ExpandableDataTable<Fuel>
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
        header={header}
        filterPanel={combineFilters(companyProject, statusFilter)}
        emptyMessage={t("admin.fuel.empty_message")}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        {showCol("fuel_type") && (
          <Column
            field="fuel_type"
            header={t("admin.fuel.fuel_type")}
            sortable={SORTABLE_FIELDS.has("fuel_type")}
            body={(row: Fuel) => <span className="font-semibold">{cap(row.fuel_type)}</span>}
          />
        )}

        {showCol("is_active") && (
          <Column
            field="is_active"
            header={t("common.status")}
            sortable={SORTABLE_FIELDS.has("is_active")}
            body={statusTemplate}
            style={{ width: "7.5rem" }}
          />
        )}

        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <FuelForm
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
