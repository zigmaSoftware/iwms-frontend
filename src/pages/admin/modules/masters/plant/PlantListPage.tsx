import type { PlantRecord } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
import { CheckCircle2, CircleSlash, Factory, FolderKanban } from "lucide-react";
import { Column } from "primereact/column";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters, useStatusFilter } from "@/components/filters/useOptionFilter";
import { plantApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

const toDisplay = (value: unknown): string =>
  value === null || value === undefined || String(value).trim() === ""
    ? "-"
    : String(value);

const toRecordList = (value: unknown): PlantRecord[] => {
  if (Array.isArray(value)) return value as PlantRecord[];
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { results?: unknown }).results)
  ) {
    return (value as { results: PlantRecord[] }).results;
  }
  return [];
};

// Add/Edit open in a slide-over; loaded on first open only.
const PlantForm = lazy(() => import("./PlantForm"));

const SORTABLE_FIELDS = new Set(["name", "is_active"]);

export default function PlantListPage() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [records, setRecords] = useState<PlantRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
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
  const statusFilter = useStatusFilter(() => setFirst(0));

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  const loadRows = async (
    page: number,
    limit: number,
    search: string,
    order?: string,
  ) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setRecords([]);
    try {
      const response = await plantApi.readAllwithPaginated(page, limit, {
        params: {
          company_id: companyUniqueId,
          project_id: projectId || undefined,
          ...(search ? { search } : {}),
          ...(order ? { ordering: order } : {}),
        },
      });
      if (requestId !== requestIdRef.current) return;
      setRecords(toRecordList(response));
      setTotalRecords(
        typeof response?.count === "number"
          ? response.count
          : toRecordList(response).length,
      );
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      console.error("Failed to fetch plants", error);
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) return;
    if (!companyUniqueId && !isSuperAdmin) return;

    void loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    companyUniqueId,
    projectId,
    isSuperAdmin,
    companies.length,
    first,
    rowsPerPage,
    searchTerm,
    ordering,
  ]);

  const rows = (() => {
    if (isSuperAdmin && companies.length === 0) return [] as PlantRecord[];
    if (!companyUniqueId && !isSuperAdmin) return [] as PlantRecord[];

    return records.filter(statusFilter.matches);
  })();

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  const indexTemplate = (_: PlantRecord, { rowIndex }: { rowIndex: number }) =>
    rowIndex + 1;

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await plantApi.delete(id, withDeleteReason(reason));
      setRecords((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (row: PlantRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(String(row.unique_id))}
        onDelete={() => void handleDelete(String(row.unique_id))}
      />
    </div>
  );

  const statusTemplate = (row: PlantRecord) => {
    const updateStatus = async (value: boolean) => {
      try {
        setPendingStatusId(String(row.unique_id));
        setIsUpdating(true);
        await plantApi.update(row.unique_id, { is_active: value });
        setRecords((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id
              ? { ...item, is_active: value }
              : item,
          ),
        );
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } catch (error) {
        console.error("Failed to update plant status", error);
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

    return (
      <Switch
        checked={Boolean(row.is_active)}
        disabled={
          !canEdit || (isUpdating && pendingStatusId === String(row.unique_id))
        }
        onCheckedChange={updateStatus}
      />
    );
  };

  // "All data" is exported server-side for the active filters, since the
  // table is lazily paginated and only holds one page.
  const onServerExport = (filename: string, sheetName: string) =>
    plantApi.exportToExcel(
      {
        params: {
          company_id: companyUniqueId,
          project_id: projectId || undefined,
          ...(searchTerm ? { search: searchTerm } : {}),
        },
      },
      filename,
      sheetName,
    );

  const reloadCurrentPage = () =>
    loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering);

  // ===========================
  //   Toolbar: optional columns + Export slot in the page header
  // ===========================
  const columnState = useColumnVisibility(
    "plants",
    useMemo(
      () => [
        { key: "name", label: "Plant Name", locked: true },
        { key: "project", label: t("admin.nav.project") },
        { key: "coordinates", label: t("admin.plant_list.coordinates", "Coordinates") },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  // ===========================
  //   Detail panel (fields not in the main row)
  // ===========================
  const projectInRow = columnState.isVisible("project");
  const coordinatesInRow = columnState.isVisible("coordinates");
  const detailFields: DetailField<PlantRecord>[] = [
    { key: "latitude", label: t("common.latitude"), group: t("common.location"), value: (row) => toDisplay(row.latitude), hidden: coordinatesInRow },
    { key: "longitude", label: t("common.longitude"), group: t("common.location"), value: (row) => toDisplay(row.longitude), hidden: coordinatesInRow },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => toDisplay(row.company_name) },
    { key: "project", label: t("admin.nav.project"), group: t("common.ui_kit.details"), value: (row) => toDisplay(row.project_name), hidden: projectInRow },
  ];

  const activeOnPage = rows.filter((row) => row.is_active).length;
  const projectsOnPage = new Set(rows.map((row) => row.project_name).filter(Boolean)).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.plant")}
        subtitle="Manage plant records"
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton label="Add Plant" onClick={() => openFormDrawer(null)} />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Factory}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.plant")}`}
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
        <StatCard
          index={3}
          icon={FolderKanban}
          tone="blue"
          label={t("admin.nav.project")}
          value={projectsOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<PlantRecord>
        onServerExport={onServerExport}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={setGlobalFilterValue}
            searchPlaceholder="Search plants…"
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        value={rows}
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
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage="No plants found"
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
        <Column
          field="name"
          header="Plant Name"
          sortable={SORTABLE_FIELDS.has("name")}
          body={(row: PlantRecord) => <span className="font-semibold">{toDisplay(row.name)}</span>}
        />
        {projectInRow && (
          <Column
            field="project_name"
            header={t("admin.nav.project")}
            body={(row: PlantRecord) => toDisplay(row.project_name)}
          />
        )}
        {coordinatesInRow && (
          <Column
            header={t("admin.plant_list.coordinates", "Coordinates")}
            body={(row: PlantRecord) => (
              <span className="tabular-nums text-gray-600 dark:text-gray-300">
                {toDisplay(row.latitude)}, {toDisplay(row.longitude)}
              </span>
            )}
          />
        )}
        <Column
          header={t("common.status")}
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
          <PlantForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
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
