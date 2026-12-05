import type { ErrorWithResponse } from "./types";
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
import { CheckCircle2, CircleSlash, Layers, MapPinned } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { wardApi } from "@/helpers/admin";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import type { WardListRecord } from "./types";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const WardForm = lazy(() => import("./WardForm"));

const WARD_COLUMN_FIELDS: Record<string, string[]> = {
  zone_name: ["zone_id"],
  city_name: ["city_id"],
  ward_name: ["ward_name"],
  is_active: ["is_active"],
};


const extractErrorMessage = (error: unknown, fallbackMessage: string) => {
  if (!error) return fallbackMessage;
  if (typeof error === "string") return error;

  const data = (error as ErrorWithResponse)?.response?.data;

  if (typeof data === "string") return data;
  if (Array.isArray(data)) return data.join(", ");

  if (data && typeof data === "object") {
    return Object.entries(data as Record<string, unknown>)
      .map(([k, v]) =>
        Array.isArray(v) ? `${k}: ${v.join(", ")}` : `${k}: ${String(v)}`
      )
      .join("\n");
  }

  if (error instanceof Error && error.message) return error.message;

  return fallbackMessage;
};

export default function WardList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const { showColumn: showCol } = useFieldVisibility(
    "masters",
    "wards",
    WARD_COLUMN_FIELDS,
  );

  const [rows, setRows] = useState<WardListRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const requestIdRef = useRef(0);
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

  const {
    globalFilterValue, onGlobalFilterChange,
    statusValue, statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      zone_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      city_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      ward_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
    },
  });
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  // Set when the user applies a company/project (Apply, chip ✕, Reset), so
  // only their own choice is remembered — not the defaults as they load.
  const userAppliedRef = useRef(false);
  const companyProject = useCompanyProjectFilter(
    () => {
      userAppliedRef.current = true;
      setFirst(0);
    },
    {
      initialCompanyId: restoredState?.companyUniqueId,
      initialProjectId: restoredState?.projectId,
    },
  );
  const { companyId: companyUniqueId, projectId } = companyProject;
  const {
    companies,
    isSuperAdmin,
    projects,
    projectId: draftProjectId,
    setProjectId,
  } = companyProject.selection;

  // Page-scoped keys (not "selected_company_unique_id"/"selected_project_id")
  // — those global keys are read by useCompanyProjectSelection as a
  // cross-page session fallback, so writing this page's own filter there
  // leaked into every other form's initial company/project state.
  const WARD_FILTER_PROJECT_KEY = "ward_list_selected_project_id";

  // Restore the remembered project once the project list has loaded.
  const projectRestoredRef = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined" || projects.length === 0) return;
    if (projectRestoredRef.current) return;
    projectRestoredRef.current = true;
    const storedProjectId = localStorage.getItem(WARD_FILTER_PROJECT_KEY);
    if (
      storedProjectId &&
      storedProjectId !== draftProjectId &&
      projects.some((project) => project.value === storedProjectId)
    ) {
      setProjectId(storedProjectId);
    }
  }, [draftProjectId, projects, setProjectId]);

  // Remember the applied project (a company change applies with no project,
  // which forgets it).
  useEffect(() => {
    if (!userAppliedRef.current) return;
    if (projectId) localStorage.setItem(WARD_FILTER_PROJECT_KEY, projectId);
    else localStorage.removeItem(WARD_FILTER_PROJECT_KEY);
  },[companyUniqueId, projectId]);

  const toRecordList = (value: unknown): WardListRecord[] => {
    if (Array.isArray(value)) return value as WardListRecord[];
    if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
      return (value as { results: WardListRecord[] }).results;
    }
    return [];
  };

  const SORTABLE_FIELDS = new Set(["zone_name", "city_name", "ward_name"]);

  const ordering = sortField && SORTABLE_FIELDS.has(sortField)
    ? `${sortOrder === -1 ? "-" : ""}${sortField}`
    : undefined;

  // Company/project scoping, search, sort, and pagination are all applied
  // server-side (tenant users are scoped automatically by the backend;
  // superadmin scoping is passed via company_id/project_id params below).
  const loadRows = async (page: number, limit: number) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setRows([]);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;
      if (globalFilterValue.trim()) params.search = globalFilterValue.trim();
      if (ordering) params.ordering = ordering;

      const response = await wardApi.readAllwithPaginated(page, limit, { params });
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
      const errorData = (error as ErrorWithResponse)?.response?.data;
      Swal.fire({ icon: "error", title: t("common.error"), text: String(errorData ?? error) });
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
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length, first, rowsPerPage, globalFilterValue, ordering]);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  const wards = rows;

  // ===========================
  //   Search
  // ===========================
  const exportRows = wards.filter((row) => {
    if (statusValue !== "all" && row.is_active !== (statusValue === "active")) return false;
    const search = globalFilterValue.trim().toLowerCase();
    return !search || Object.values(row).some((value) =>
      String(value ?? "").toLowerCase().includes(search));
  });

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  // ===========================
  //   Toggle Status
  // ===========================
  const updateStatus = async (row: WardListRecord, checked: boolean) => {
    const id = String(row.unique_id);

    setPendingStatusId(id);
    setIsUpdating(true);

    try {
      await wardApi.update(row.unique_id, { is_active: checked });
      setRows((current) =>
        current.map((item) =>
          item.unique_id === row.unique_id ? { ...item, is_active: checked } : item
        )
      );
    } catch (error) {
      Swal.fire(
        t("common.error"),
        extractErrorMessage(error, t("common.update_status_failed")),
        "error"
      );
    } finally {
      setPendingStatusId(null);
      setIsUpdating(false);
    }
  };

  const statusTemplate = (row: WardListRecord) => (
    <Switch
      checked={row.is_active}
      disabled={
        !canEdit || (isUpdating && pendingStatusId === String(row.unique_id))
      }
      onCheckedChange={(checked) => {
        void updateStatus(row, checked);
      }}
    />
  );

  // ===========================
  //   Delete
  // ===========================
  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await wardApi.delete(id, withDeleteReason(reason));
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
        text: extractErrorMessage(error, t("common.request_failed")),
      });
    }
  };

  // ===========================
  //   Actions
  // ===========================
  const actionTemplate = (row: WardListRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (_: WardListRecord, { rowIndex }: { rowIndex: number }) =>
    rowIndex + 1;

  // ===========================
  //   Toolbar: optional columns + Export slot in the page header
  // ===========================
  const columnState = useColumnVisibility(
    "wards",
    useMemo(
      () => [
        { key: "ward_name", label: t("admin.nav.ward"), locked: true },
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
  const detailFields: DetailField<WardListRecord>[] = [
    { key: "city", label: t("admin.nav.city"), group: t("common.location"), value: (row) => cap(row.city_name ?? undefined), hidden: !showCol("city_name") || columnState.isVisible("location") },
    { key: "zone", label: t("admin.nav.zone"), group: t("common.location"), value: (row) => cap(row.zone_name ?? undefined), hidden: !showCol("zone_name") || columnState.isVisible("location") },
    { key: "panchayat", label: t("admin.nav.panchayat"), group: t("common.location"), value: (row) => cap(row.panchayat_name ?? undefined), field: "panchayat_name" },
    { key: "district", label: t("admin.nav.district"), group: t("common.location"), value: (row) => cap(row.district_name), field: "district_name" },
    { key: "state", label: t("admin.nav.state"), group: t("common.location"), value: (row) => cap(row.state_name), field: "state_name" },
    { key: "country", label: t("admin.nav.country"), group: t("common.location"), value: (row) => cap(row.country_name), field: "country_name" },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
  ];

  const activeOnPage = wards.filter((row) => row.is_active).length;
  const zonesOnPage = new Set(wards.map((row) => row.zone_name).filter(Boolean)).size;

  // ===========================
  //   UI
  // ===========================
  return (
    <div className="p-3 sm:p-4">

        <PageHeader
          title={t("admin.nav.ward")}
          subtitle={t("common.manage_item_records", { item: t("admin.nav.ward") })}
          actions={
            <>
              <ExportSlot slotRef={setExportSlot} />
              <Can action="add">
                <AddButton
                  label={t("common.add_item", { item: t("admin.nav.ward") })}
                  onClick={() => openFormDrawer(null)}
                />
              </Can>
            </>
          }
        />

        <StatGrid>
          <StatCard
            index={0}
            icon={MapPinned}
            tone="primary"
            label={`${t("common.ui_kit.total")} · ${t("admin.nav.ward")}`}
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
            value={wards.length - activeOnPage}
            loading={isLoading}
            trend={t("common.ui_kit.on_this_page")}
            trendTone={wards.length - activeOnPage > 0 ? "amber" : "neutral"}
          />
          <StatCard
            index={3}
            icon={Layers}
            tone="blue"
            label={t("admin.nav.zone")}
            value={zonesOnPage}
            loading={isLoading}
            trend={t("common.ui_kit.on_this_page")}
          />
        </StatGrid>

        <ExpandableDataTable<WardListRecord>
          header={
            <FilterBar searchValue={globalFilterValue} onSearchChange={onGlobalFilterChange}
              searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.ward") })} />
          }
          filterPanel={combineFilters(companyProject, statusFilter)}
          value={wards}
          exportRows={exportRows}
          exportSheetName="Wards"
          dataKey="unique_id"
          lazy
          paginator
          first={first}
          rows={rowsPerPage}
          totalRecords={totalRecords}
          onPage={onPage}
          rowsPerPageOptions={[5, 10, 25, 50]}
          loading={isLoading}
          sortField={sortField}
          sortOrder={sortOrder}
          onSort={onSort}
          stripedRows
          showGridlines
          emptyMessage={t("common.no_items_found", {
            item: t("admin.nav.ward"),
          })}
          className="p-datatable-sm"
          detailFields={detailFields}
          documentsSlot={exportSlot}
          toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
          onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
        >
          <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />

          {showCol("ward_name") && (
            <Column
              field="ward_name"
              header={t("admin.nav.ward")}
              sortable={SORTABLE_FIELDS.has("ward_name")}
              body={(row) => <span className="font-semibold">{cap(row.ward_name)}</span>}
            />
          )}

          {columnState.isVisible("location") && locationColumn<WardListRecord>({
            header: t("common.location"),
            levels: [
              showCol("city_name") && {
                label: t("admin.nav.city"),
                value: (row) => cap(row.city_name ?? undefined),
              },
              showCol("zone_name") && {
                label: t("admin.nav.zone"),
                value: (row) => cap(row.zone_name ?? undefined),
              },
            ],
          })}

          {showCol("is_active") && (
            <Column
              header={t("common.status")}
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
            <WardForm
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
