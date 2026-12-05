import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFormDrawerState } from "@/hooks/useFormDrawerState";

// Add/Edit open in the right-hand sheet; loaded on first open only.
const StaffAccessConfigForm = lazy(() => import("./StaffAccessConfigForm"));
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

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
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, ShieldCheck, Smartphone } from "lucide-react";
import { Column } from "primereact/column";
import { useTranslation } from "react-i18next";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { staffAccessConfigurationApi } from "@/helpers/admin";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";

import type { StaffAccessConfigRecord } from "./types";
import { Can } from "@/contexts/ScreenPermissionContext";

type ListRow = StaffAccessConfigRecord;

// Backend allow-lists `ordering` to these dotted paths (see
// StaffAccessConfigurationViewSet.ordering_fields) — the serializer's flat
// response field names (employee_name / staff_unique_id / doj) don't match
// the model paths 1:1, so sortable columns are mapped to the backend's
// actual ordering param values here.
const SORTABLE_FIELD_ORDERING: Record<string, string> = {
  staff_name: "staff_id__employee_name",
  staff_id: "staff_id__staff_unique_id",
};

const toRecordList = (value: unknown): StaffAccessConfigRecord[] => {
  if (Array.isArray(value)) return value as StaffAccessConfigRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: StaffAccessConfigRecord[] }).results;
  }
  return [];
};

const extractErrorMessage = (error: unknown, fallback: string): string => {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  if (typeof data === "string") return data;
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.detail === "string") return record.detail;
    return Object.entries(record)
      .map(([key, value]) =>
        Array.isArray(value) ? `${key}: ${value.join(", ")}` : `${key}: ${String(value)}`
      )
      .join("\n");
  }
  return fallback;
};

export default function StaffAccessConfigList() {
  const { t } = useTranslation();
  // Add/Edit open in the right-hand sheet.
  const { drawer, openDrawer, closeDrawer } = useFormDrawerState();

  const [rows, setRows] = useState<StaffAccessConfigRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const requestIdRef = useRef(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);

  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const companyProject = useCompanyProjectFilter(() => setFirst(0), {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { projectsLoaded, projectsCompanyId, companiesLoaded } =
    companyProject.selection;

  // The company/project selection resolves asynchronously after mount. Firing
  // the list + export fetches before it settles sends duplicate unscoped
  // requests that are immediately re-fired with the real scope, so gate both
  // effects until the hook reports the scope as settled. `projectsCompanyId`
  // also guards the company-switch gap (project list still from the previous
  // company for one render). Once settled it stays settled: later company
  // edits are a Filters-panel draft and only reach the list when applied.
  const [scopeReady, setScopeReady] = useState(false);
  if (
    !scopeReady &&
    companiesLoaded &&
    projectsLoaded &&
    projectsCompanyId === companyProject.selection.companyUniqueId
  ) {
    setScopeReady(true);
  }

  const {
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({ statusField: "is_active" });

  // A newly applied status starts again from page 1.
  const [pagedStatus, setPagedStatus] = useState(statusValue);
  if (pagedStatus !== statusValue) {
    setPagedStatus(statusValue);
    setFirst(0);
  }


  const ordering = sortField && SORTABLE_FIELD_ORDERING[sortField]
    ? `${sortOrder === -1 ? "-" : ""}${SORTABLE_FIELD_ORDERING[sortField]}`
    : undefined;

  const loadRows = async (page: number, limit: number) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setRows([]);
    try {
      const params: Record<string, string | number> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;
      if (searchTerm) params.search = searchTerm;
      if (statusValue !== "all") params.is_active = statusValue === "active" ? "true" : "false";
      if (ordering) params.ordering = ordering;

      const response = await staffAccessConfigurationApi.readAllwithPaginated(page, limit, { params });
      if (requestId !== requestIdRef.current) return;

      const list = toRecordList(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? (response as { count?: number }).count as number
          : list.length,
      );
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      Swal.fire(t("common.error"), extractErrorMessage(error, t("common.load_failed")), "error");
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!scopeReady) return;
    void loadRows(first / rowsPerPage + 1, rowsPerPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeReady, companyUniqueId, projectId, first, rowsPerPage, searchTerm, statusValue, ordering, t]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  // "All data" is built server-side with the list's current scope and
  // filters; "Current page" uses the rows already on screen.
  const onServerExport = (filename: string, sheetName: string) => {
    const params: Record<string, string | number> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (searchTerm) params.search = searchTerm;
    if (statusValue !== "all") params.is_active = statusValue === "active" ? "true" : "false";
    return staffAccessConfigurationApi.exportToExcel({ params }, filename, sheetName);
  };

  const records = rows;

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await staffAccessConfigurationApi.delete(id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== id));
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire(t("common.error"), extractErrorMessage(error, t("common.delete_failed")), "error");
    }
  };

  const actionTemplate = (row: ListRow) => {
    const staffUniqueId = String(row.staff_unique_id ?? row.staff_id ?? "");
    return (
      <div className="flex justify-center">
        <ActionMenu
          onEdit={() => openDrawer(staffUniqueId)}
          onDelete={() => void handleDelete(String(row.unique_id))}
        />
      </div>
    );
  };

  const roleTemplate = (row: ListRow) => {
    const record = row as Record<string, unknown>;
    return String(
      row.staffusertype_name || record.role_name || record.user_type_name || row.staffusertype_id || "-"
    );
  };

  const projectTemplate = (row: ListRow) => {
    const names = row.project_names ?? [];
    return names.length > 0 ? names.join(", ") : "All Projects";
  };

  const isRowActive = (row: ListRow) => {
    const record = row as Record<string, unknown>;
    return record.active_status !== false && record.is_active !== false;
  };

  const statusTemplate = (row: ListRow) => {
    const active = isRowActive(row);
    return (
      <StatusBadge tone={active ? "success" : "danger"}>
        {active ? "Active" : "Inactive"}
      </StatusBadge>
    );
  };

  const indexTemplate = (_: unknown, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  const openNewPage = () => openDrawer(null);
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const permissionsTemplate = (row: ListRow) => row.screen_count ?? row.main_screen_count ?? "-";
  const joinNames = (names?: string[]) => (names && names.length > 0 ? names.join(", ") : null);

  // Optional columns (remembered per viewer); unticked ones move to the
  // row's expand panel.
  const columnState = useColumnVisibility(
    "staff-access-configuration",
    useMemo(
      () => [
        { key: "staff_id", label: "ID" },
        { key: "staff_name", label: t("admin.staff_access_configuration.staff_name"), locked: true },
        { key: "company", label: t("admin.nav.company") },
        { key: "permissions", label: "Permissions" },
        { key: "status", label: "Status", locked: true },
      ],
      [t],
    ),
  );

  const detailFields: DetailField<ListRow>[] = [
    { key: "staff_id", label: "ID", group: t("common.ui_kit.details"), value: (row) => row.staff_id, hidden: columnState.isVisible("staff_id") },
    { key: "role", label: "Role", group: t("common.ui_kit.details"), value: roleTemplate },
    { key: "username", label: t("admin.staff_access_configuration.username", "Username"), group: t("common.ui_kit.details"), value: (row) => row.username },
    { key: "app_module", label: t("admin.staff_access_configuration.app_module", "Mobile app"), group: t("common.ui_kit.details"), value: (row) => row.app_module_label ?? row.app_module_key },
    { key: "permissions", label: "Permissions", group: t("common.ui_kit.details"), value: permissionsTemplate, hidden: columnState.isVisible("permissions") },
    { key: "company", label: t("admin.nav.company"), group: t("admin.staff_access_configuration.scope", "Access scope"), value: (row) => row.company_name, hidden: columnState.isVisible("company") },
    { key: "projects", label: t("admin.nav.project"), group: t("admin.staff_access_configuration.scope", "Access scope"), value: projectTemplate, hidden: columnState.isVisible("company") },
    { key: "states", label: t("admin.nav.state"), group: t("admin.staff_access_configuration.scope", "Access scope"), value: (row) => joinNames(row.state_names) },
    { key: "districts", label: t("admin.nav.district"), group: t("admin.staff_access_configuration.scope", "Access scope"), value: (row) => joinNames(row.district_names) },
    { key: "cities", label: t("admin.nav.city"), group: t("admin.staff_access_configuration.scope", "Access scope"), value: (row) => joinNames(row.city_names) },
    { key: "zones", label: t("admin.nav.zone"), group: t("admin.staff_access_configuration.scope", "Access scope"), value: (row) => joinNames(row.zone_names) },
    { key: "panchayats", label: t("admin.nav.panchayat"), group: t("admin.staff_access_configuration.scope", "Access scope"), value: (row) => joinNames(row.panchayat_names) },
    { key: "wards", label: t("admin.nav.ward"), group: t("admin.staff_access_configuration.scope", "Access scope"), value: (row) => joinNames(row.ward_names), full: true },
  ];

  const activeOnPage = records.filter(isRowActive).length;
  const mobileOnPage = records.filter((row) => Boolean(row.app_module_id || row.app_module_key)).length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.staff_access_configuration.title")}
        subtitle={t("admin.staff_access_configuration.subtitle")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", {
                  item: t("admin.staff_access_configuration.item_label"),
                })}
                onClick={openNewPage}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={ShieldCheck}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.staff_access_configuration.item_label")}`}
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
          value={records.length - activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={records.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Smartphone}
          tone="blue"
          label={t("admin.staff_access_configuration.stat_mobile_access", "Mobile app access")}
          value={mobileOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<ListRow>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder")}
          />
        }
        value={records}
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
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        emptyMessage={t("common.no_items_found", {
          item: t("admin.staff_access_configuration.item_label"),
        })}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />
        {columnState.isVisible("staff_id") && (
          <Column
            field="staff_id"
            header="ID"
            sortable={Boolean(SORTABLE_FIELD_ORDERING.staff_id)}
          />
        )}
        <Column
          field="staff_name"
          header={t("admin.staff_access_configuration.staff_name")}
          sortable={Boolean(SORTABLE_FIELD_ORDERING.staff_name)}
          body={(row: ListRow) => (
            <StackCell
              primary={row.staff_name}
              lines={[{ label: "Role", value: roleTemplate(row) }]}
            />
          )}
        />
        {columnState.isVisible("company") && (
          <Column
            field="company_name"
            header={t("admin.nav.company")}
            body={(row: ListRow) => (
              <StackCell
                primary={row.company_name}
                lines={[{ label: t("admin.nav.project"), value: projectTemplate(row) }]}
              />
            )}
          />
        )}
        {columnState.isVisible("permissions") && (
          <Column
            header="Permissions"
            body={permissionsTemplate}
            style={{ width: "7.5rem" }}
          />
        )}
        <Column header="Status" body={statusTemplate} style={{ width: "7.5rem" }} />
        <Column header={t("common.actions")} body={actionTemplate} style={{ width: "6.5rem", textAlign: "center" }} />
      </ExpandableDataTable>

      {drawer.key > 0 && (
        <Suspense fallback={null}>
          <StaffAccessConfigForm
            key={drawer.key}
            variant="drawer"
            open={drawer.open}
            recordId={drawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeDrawer}
            onSaved={() => {
              closeDrawer();
              void loadRows(first / rowsPerPage + 1, rowsPerPage);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
