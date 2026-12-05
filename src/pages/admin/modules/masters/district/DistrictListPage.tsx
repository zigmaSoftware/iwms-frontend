import type { DistrictApiRow } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import {
  AddButton,
  ColumnVisibilityMenu,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  useColumnVisibility,
  type DetailField,
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, Flag, Map as MapIcon } from "lucide-react";
import { Column } from "primereact/column";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";
import { useTranslation } from "react-i18next";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { districtApi } from "@/helpers/admin";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";
import {
  exportRecordsToExcel,
  getAdminScreenExcelFilename,
} from "@/utils/exportExcel";
import type { DistrictListRecord } from "./types";

// Add/Edit open in a slide-over; loaded on first open only.
const DistrictForm = lazy(() => import("./DistrictForm"));

/**
 * Maps each DataTable column to the backend field names that control its visibility.
 * A column is shown if allowed is null (no restrictions) OR if any of its fieldNames
 * are present in the allowed set.
 */
const DISTRICT_COLUMN_FIELDS: Record<string, string[]> = {
  countryName: ["country_id"],
  stateName: ["state_id"],
  name: ["name"],
  is_active: ["is_active"],
};

// Backend (district_viewset.py) only supports ordering on "name" and
// "is_active"; the DataTable's sortField values are the frontend column
// names, so map them onto the backend's ordering field names below.
const SORTABLE_FIELDS = new Set(["name", "is_active"]);
const BACKEND_ORDER_FIELD: Record<string, string> = {
  name: "name",
  is_active: "is_active",
};

export default function DistrictListPage() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const { showColumn: showCol } = useFieldVisibility(
    "masters",
    "districts",
    DISTRICT_COLUMN_FIELDS,
  );

  const [districts, setDistricts] = useState<DistrictListRecord[]>([]);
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
  // Add/Edit drawer. `key` bumps on every open so the form starts fresh, and
  // the form stays mounted after closing so its slide-out can play.
  const [formDrawer, setFormDrawer] = useState<{
    open: boolean;
    id: string | null;
    companyId: string | null;
    projectId: string | null;
    key: number;
  }>({ open: false, id: null, companyId: null, projectId: null, key: 0 });
  const openFormDrawer = (
    id: string | null,
    companyId: string | null | undefined,
    selectedProjectId: string | null | undefined,
  ) =>
    setFormDrawer((current) => ({
      open: true,
      id,
      companyId: companyId ?? null,
      projectId: selectedProjectId ?? null,
      key: current.key + 1,
    }));
  const closeFormDrawer = () =>
    setFormDrawer((current) => ({ ...current, open: false }));
  const location = useLocation();
  const restoredState = location.state as {
    companyUniqueId?: string;
    projectId?: string;
  } | null;
  const companyProject = useCompanyProjectFilter(() => setFirst(0), {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;

  const mapRow = (d: DistrictApiRow): DistrictListRecord => ({
    unique_id: String(d.unique_id ?? ""),
    countryName: String(d.country_name ?? ""),
    stateName: String(d.state_name ?? ""),
    name: String(d.name ?? ""),
    is_active: Boolean(d.is_active),
    company_id: d.company_id ? String(d.company_id) : undefined,
    company_unique_id: d.company_unique_id
      ? String(d.company_unique_id)
      : undefined,
    company_name: d.company_name ? String(d.company_name) : undefined,
    project_id: d.project_id ? String(d.project_id) : undefined,
    project_unique_id: d.project_unique_id
      ? String(d.project_unique_id)
      : undefined,
    project_name: d.project_name ? String(d.project_name) : undefined,
  });

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${BACKEND_ORDER_FIELD[sortField] ?? sortField}`
      : undefined;

  const loadRows = async (
    page: number,
    limit: number,
    search: string,
    order?: string,
  ) => {
    if (isSuperAdmin && companies.length === 0) {
      requestIdRef.current += 1;
      setDistricts([]);
      setTotalRecords(0);
      return;
    }

    if (!companyUniqueId && !isSuperAdmin) {
      requestIdRef.current += 1;
      setDistricts([]);
      setTotalRecords(0);
      return;
    }

    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setDistricts([]);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;
      if (search) params.search = search;
      if (order) params.ordering = order;

      const response = await districtApi.readAllwithPaginated(page, limit, {
        params,
      });
      if (requestId !== requestIdRef.current) return;
      const rows: DistrictApiRow[] = Array.isArray(response?.results)
        ? (response.results as unknown as DistrictApiRow[])
        : [];
      setDistricts(rows.map(mapRow));
      setTotalRecords(
        typeof response?.count === "number" ? response.count : rows.length,
      );
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      const errorData = (error as { response?: { data?: unknown } })?.response
        ?.data;
      Swal.fire({
        icon: "error",
        title: t("common.error"),
        text: String(errorData ?? error),
      });
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    first,
    rowsPerPage,
    searchTerm,
    ordering,
    companies.length,
    companyUniqueId,
    isSuperAdmin,
    projectId,
  ]);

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

  const onGlobalFilterChange = (value: string) => {
    setGlobalFilterValue(value);
  };

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  // Feeds the table's single "Download Excel" button: "All data" is built
  // server-side for the current company/project scope, while "Current page"
  // uses the rows already on screen.
  const onServerExport = (filename: string, sheetName: string) => {
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;

    return districtApi.exportToExcel(
      Object.keys(params).length ? { params } : undefined,
      filename,
      sheetName,
    );
  };

  const updateStatus = async (row: DistrictListRecord, checked: boolean) => {
    const id = String(row.unique_id);
    setPendingStatusId(id);
    setIsUpdating(true);

    try {
      await districtApi.update(row.unique_id, { is_active: checked });
      setDistricts((current) =>
        current.map((item) =>
          item.unique_id === row.unique_id
            ? { ...item, is_active: checked }
            : item,
        ),
      );
      Swal.fire({
        icon: "success",
        title: t("common.updated_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (e) {
      console.error("Toggle update failed:", e);
      Swal.fire({
        icon: "error",
        title: t("common.error"),
        text: t("common.update_status_failed"),
      });
    } finally {
      setPendingStatusId(null);
      setIsUpdating(false);
    }
  };

  const statusTemplate = (row: DistrictListRecord) => (
    <Switch
      checked={row.is_active}
      disabled={
        !canEdit || (isUpdating && pendingStatusId === String(row.unique_id))
      }
      onCheckedChange={(checked) => void updateStatus(row, checked)}
    />
  );

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await districtApi.delete(id, withDeleteReason(reason));
      setDistricts((current) => current.filter((item) => item.unique_id !== id));
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      const errorData = (error as { response?: { data?: unknown } })?.response
        ?.data;
      Swal.fire({
        icon: "error",
        title: t("common.delete_failed"),
        text: String(errorData ?? t("common.request_failed")),
      });
    }
  };

  const actionTemplate = (row: DistrictListRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() =>
          openFormDrawer(
            row.unique_id,
            row.company_id ?? row.company_unique_id,
            row.project_id ?? row.project_unique_id,
          )
        }
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (
    _: DistrictListRecord,
    { rowIndex }: { rowIndex: number },
  ) => rowIndex + 1;

  const reloadCurrentPage = () =>
    loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering);

  // ===========================
  //   Toolbar: optional columns + Export slot in the page header
  // ===========================
  const columnState = useColumnVisibility(
    "districts",
    useMemo(
      () => [
        { key: "name", label: t("admin.nav.district"), locked: true },
        { key: "location", label: t("common.location") },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  // ===========================
  //   Detail panel (fields not in the main row)
  // ===========================
  const locationInRow = columnState.isVisible("location");
  const detailFields: DetailField<DistrictListRecord>[] = [
    { key: "country", label: t("admin.nav.country"), group: t("common.location"), value: (row) => cap(row.countryName), hidden: !showCol("countryName") || locationInRow },
    { key: "state", label: t("admin.nav.state"), group: t("common.location"), value: (row) => cap(row.stateName), hidden: !showCol("stateName") || locationInRow },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
  ];

  const activeOnPage = districts.filter((row) => row.is_active).length;
  const statesOnPage = new Set(districts.map((row) => row.stateName).filter(Boolean)).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.district")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.district") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.district") })}
                onClick={() => openFormDrawer(null, companyUniqueId, projectId)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={MapIcon}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.district")}`}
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
          value={districts.length - activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={districts.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Flag}
          tone="blue"
          label={t("admin.nav.state")}
          value={statesOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<DistrictListRecord>
        onServerExport={onServerExport}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.district"),
            })}
          />
        }
        filterPanel={combineFilters(companyProject)}
        value={districts}
        dataKey="unique_id"
        lazy
        loading={isLoading}
        paginator
        first={first}
        rows={rowsPerPage}
        totalRecords={totalRecords}
        onPage={onPage}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={onSort}
        rowsPerPageOptions={[5, 10, 25, 50]}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.district"),
        })}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={reloadCurrentPage}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />
        {showCol("name") && (
          <Column
            field="name"
            header={t("admin.nav.district")}
            body={(row: DistrictListRecord) => <span className="font-semibold">{cap(row.name)}</span>}
            sortable
          />
        )}
        {locationInRow && locationColumn<DistrictListRecord>({
          header: t("common.location"),
          levels: [
            showCol("countryName") && {
              label: t("admin.nav.country"),
              value: (row) => cap(row.countryName),
            },
            showCol("stateName") && {
              label: t("admin.nav.state"),
              value: (row) => cap(row.stateName),
            },
          ],
        })}
        {showCol("is_active") && (
          <Column
            field="is_active"
            header={t("common.status")}
            body={statusTemplate}
            sortable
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
          <DistrictForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={formDrawer.companyId}
            initialProjectId={formDrawer.projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void reloadCurrentPage();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
