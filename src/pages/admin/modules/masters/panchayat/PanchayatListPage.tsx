import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
import { Building2, CheckCircle2, CircleSlash, Landmark } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { panchayatApi } from "@/helpers/admin";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import type { PanchayatListRecord } from "./types";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { StackCell } from "@/components/common/TableCells";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

const PANCHAYAT_COLUMN_FIELDS: Record<string, string[]> = {
  panchayat_name: ["panchayat_name", "name"],
  state_name: ["state_id", "state", "state_name"],
  district_name: ["district_id", "district", "district_name"],
  city_name: ["city_id", "city", "city_name"],
  agreed_weight_kg: ["agreed_weight_kg"],
  weight_unit: ["weight_unit"],
  effective_from: ["effective_from"],
  is_active: ["is_active"],
};

// Add/Edit open in a slide-over; loaded on first open only.
const PanchayatForm = lazy(() => import("./PanchayatForm"));

const SORTABLE_FIELDS = new Set(["panchayat_name", "is_active"]);

const toRecordList = (value: unknown): PanchayatListRecord[] => {
  if (Array.isArray(value)) return value as PanchayatListRecord[];
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { results?: unknown }).results)
  ) {
    return (value as { results: PanchayatListRecord[] }).results;
  }
  return [];
};

export default function PanchayatListPage() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "masters",
    "panchayats",
    PANCHAYAT_COLUMN_FIELDS,
  );
  const [rows, setRows] = useState<PanchayatListRecord[]>([]);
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
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      panchayat_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      state_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      district_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      city_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      agreed_weight_kg: { value: null, matchMode: FilterMatchMode.CONTAINS },
      weight_unit: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      effective_from: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
    },
  });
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
  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  /* ── fetch, scoped server-side by company+project, search, sort, and pagination ── */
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

      const response = await panchayatApi.readAllwithPaginated(page, limit, {
        params,
      });
      if (requestId !== requestIdRef.current) return;
      const list = toRecordList(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? ((response as { count?: number }).count as number)
          : list.length,
      );
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      Swal.fire({
        icon: "error",
        title: t("common.error"),
        text: String(error),
      });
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
  }, [
    t,
    companyUniqueId,
    projectId,
    isSuperAdmin,
    companies.length,
    first,
    rowsPerPage,
    globalFilterValue,
    ordering,
  ]);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  // Company/project scoping, search, and ordering are applied server-side
  // (tenant users are scoped automatically by the backend; superadmin scoping
  // is passed via company_id/project_id params above).
  const data = rows;

  const exportRows = data.filter((row) => {
    if (
      statusValue !== "all" &&
      Boolean(row.is_active) !== (statusValue === "active")
    )
      return false;
    const search = globalFilterValue.trim().toLowerCase();
    return (
      !search ||
      Object.values(row).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(search),
      )
    );
  });

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  const displayValue = (value: unknown) =>
    value === null || value === undefined || value === "" ? "-" : String(value);

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await panchayatApi.delete(id, withDeleteReason(reason));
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

  const actionTemplate = (row: PanchayatListRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const statusTemplate = (row: PanchayatListRecord) => {
    const updateStatus = async (value: boolean) => {
      const id = String(row.unique_id);
      setPendingStatusId(id);
      setIsUpdating(true);

      try {
        await panchayatApi.update(
          row.unique_id,
          filterPayload({ is_active: value }) as { is_active: boolean },
        );
        setRows((current) =>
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
        console.error("Failed to update panchayat status", error);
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
        onCheckedChange={(checked) => void updateStatus(checked)}
      />
    );
  };

  const indexTemplate = (
    _: PanchayatListRecord,
    { rowIndex }: { rowIndex: number },
  ) => rowIndex + 1;

  const reloadCurrentPage = () => loadRows(first / rowsPerPage + 1, rowsPerPage);

  // ===========================
  //   Toolbar: optional columns + Export slot in the page header
  // ===========================
  const columnState = useColumnVisibility(
    "panchayats",
    useMemo(
      () => [
        { key: "panchayat_name", label: t("admin.nav.panchayat"), locked: true },
        { key: "location", label: t("common.location") },
        { key: "agreed_weight", label: t("admin.panchayat_list.agreed_weight", "Agreed Weight") },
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
  const weightInRow = columnState.isVisible("agreed_weight");
  const detailFields: DetailField<PanchayatListRecord>[] = [
    { key: "state", label: t("common.state"), group: t("common.location"), value: (row) => cap(row.state_name), hidden: !showCol("state_name") || locationInRow },
    { key: "district", label: t("common.district"), group: t("common.location"), value: (row) => cap(row.district_name), hidden: !showCol("district_name") || locationInRow },
    { key: "city", label: t("common.city"), group: t("common.location"), value: (row) => cap(row.city_name), hidden: !showCol("city_name") || locationInRow },
    { key: "agreed_weight_kg", label: "Agreed Weight", group: t("admin.panchayat_list.agreement", "Agreement"), value: (row) => displayValue(row.agreed_weight_kg), hidden: !showCol("agreed_weight_kg") || weightInRow },
    { key: "weight_unit", label: "Unit", group: t("admin.panchayat_list.agreement", "Agreement"), value: (row) => displayValue(row.weight_unit).toUpperCase(), hidden: !showCol("weight_unit") || weightInRow },
    { key: "effective_from", label: "Effective From", group: t("admin.panchayat_list.agreement", "Agreement"), value: (row) => displayValue(row.effective_from), hidden: !showCol("effective_from") || weightInRow },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
  ];

  const activeOnPage = data.filter((row) => row.is_active).length;
  const citiesOnPage = new Set(data.map((row) => row.city_name).filter(Boolean)).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.panchayat")}
        subtitle={t("common.manage_item_records", {
          item: t("admin.nav.panchayat"),
        })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.panchayat") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Landmark}
          tone="primary"
          label={`${t("common.ui_kit.total")} · PLB`}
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
          value={data.length - activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={data.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Building2}
          tone="blue"
          label={t("common.city")}
          value={citiesOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<PanchayatListRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.panchayat"),
            })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        value={data}
        exportRows={exportRows}
        exportSheetName="Panchayats"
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
        filters={filters}
        onFilter={onFilter}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.panchayat"),
        })}
        globalFilterFields={[
          "panchayat_name",
          "name",
          "city_name",
          "district_name",
          "state_name",
          "country_name",
          "company_name",
          "project_name",
          "agreed_weight_kg",
          "weight_unit",
          "effective_from",
        ]}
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
        {showCol("panchayat_name") && (
          <Column
            field="panchayat_name"
            header={t("admin.nav.panchayat")}
            sortable
            body={(row: PanchayatListRecord) => <span className="font-semibold">{cap(row.panchayat_name)}</span>}
          />
        )}
        {locationInRow && locationColumn<PanchayatListRecord>({
          header: t("common.location"),
          levels: [
            showCol("state_name") && {
              label: t("common.state"),
              value: (row) => cap(row.state_name),
            },
            showCol("district_name") && {
              label: t("common.district"),
              value: (row) => cap(row.district_name),
            },
            showCol("city_name") && {
              label: t("common.city"),
              value: (row) => cap(row.city_name),
            },
          ],
        })}
        {weightInRow &&
          (showCol("agreed_weight_kg") ||
          showCol("weight_unit") ||
          showCol("effective_from")) && (
          <Column
            field="agreed_weight_kg"
            header="Agreed Weight"
            body={(row: PanchayatListRecord) => (
              <StackCell
                primary={
                  showCol("agreed_weight_kg") &&
                  displayValue(row.agreed_weight_kg)
                }
                lines={[
                  showCol("weight_unit") && {
                    label: "Unit",
                    value: displayValue(row.weight_unit).toUpperCase(),
                  },
                  showCol("effective_from") && {
                    label: "Effective From",
                    value: displayValue(row.effective_from),
                  },
                ]}
              />
            )}
          />
        )}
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
          <PanchayatForm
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
