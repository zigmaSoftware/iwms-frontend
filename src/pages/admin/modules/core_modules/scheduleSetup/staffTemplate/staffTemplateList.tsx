import type { StaffTemplate } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";

import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";
import { Column } from "primereact/column";
import { CheckCircle2, CircleSlash, UserPlus, UsersRound } from "lucide-react";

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

import { ActionMenu } from "@/components/ui/ActionMenu";
import { useScreenAccess } from "@/contexts/screenPermission";
import { staffTemplateApi } from "@/helpers/admin";
import { Switch } from "@/components/ui/switch";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { FilterBar } from "@/components/common/FilterBar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters, useOptionFilter } from "@/components/filters/useOptionFilter";
import {
  exportRecordsToExcel,
  getAdminScreenExcelFilename,
} from "@/utils/exportExcel";

// Add/Edit open in a slide-over; loaded on first open only. The routed
// /new and /:id/edit pages still render the same form as a page.
const StaffTemplateForm = lazy(() => import("./staffTemplateForm"));

const STAFF_TEMPLATE_COLUMN_FIELDS: Record<string, string[]> = {
  unique_id: ["unique_id", "display_code", "template_id"],
  driver_name: ["driver_id", "driver_name", "primary_driver", "driver"],
  operator_name: ["operator_id", "operator_name", "primary_operator", "operator"],
  extra_operator_id: ["extra_operator_id", "extra_staff", "extra_operator"],
  status: ["status", "active_status"],
  created_at: ["created_at"],
  updated_at: ["updated_at"],
};

/* ================= COMPONENT ================= */

export default function StaffTemplateList() {
  const { t } = useTranslation();
  const { canAdd, canEdit } = useScreenAccess();
  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "staff-masters",
    "staff-template",
    STAFF_TEMPLATE_COLUMN_FIELDS
  );
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const [first, setFirst] = useState(0);
  const resetPage = () => setFirst(0);
  const companyProject = useCompanyProjectFilter(resetPage, {
    initialCompanyId:
      restoredState?.companyUniqueId ?? searchParams.get("company_unique_id") ?? undefined,
    initialProjectId: restoredState?.projectId ?? searchParams.get("project_id") ?? undefined,
  });
  const companyUniqueId = companyProject.companyId;
  const selectedProjectId = companyProject.projectId;
  const { companies, isSuperAdmin } = companyProject.selection;

  const statusFilter = useOptionFilter({
    param: "status",
    label: t("common.status"),
    options: [
      { label: t("common.active"), value: "ACTIVE" },
      { label: t("common.inactive"), value: "INACTIVE" },
    ],
    allLabel: t("common.all"),
    onAppliedChange: resetPage,
  });

  const [templates, setTemplates] = useState<StaffTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalRecords, setTotalRecords] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [globalSearchTerm, setGlobalSearchTerm] = useState("");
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

  const activeStatusParam = statusFilter.value;

  const ordering = sortField
    ? `${sortOrder === -1 ? "-" : ""}${sortField}`
    : undefined;

  /* ================= FETCH (server-side pagination) ================= */

  const loadRows = async (
    page: number,
    limit: number,
    search: string,
    status: string,
    orderingParam?: string,
  ) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (selectedProjectId) params.project_id = selectedProjectId;
      if (search) params.search = search;
      if (status) params.status = status;
      if (orderingParam) params.ordering = orderingParam;

      const response = await staffTemplateApi.readAllwithPaginated(page, limit, { params });
      if (requestId !== requestIdRef.current) return;

      const payload: any = response ?? [];
      const rows: StaffTemplate[] = Array.isArray(payload) ? payload : payload?.results ?? [];
      setTemplates(rows);
      setTotalRecords(typeof payload?.count === "number" ? payload.count : rows.length);
    } catch {
      if (requestId !== requestIdRef.current) return;
      Swal.fire(t("common.error"), t("common.load_failed"), "error");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) {
      requestIdRef.current += 1;
      setTemplates([]);
      setTotalRecords(0);
      setLoading(false);
      return;
    }

    if (!companyUniqueId && !isSuperAdmin) {
      requestIdRef.current += 1;
      setTemplates([]);
      setTotalRecords(0);
      setLoading(false);
      return;
    }

    void loadRows(first / rowsPerPage + 1, rowsPerPage, globalSearchTerm, activeStatusParam, ordering);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    companyUniqueId,
    companies.length,
    isSuperAdmin,
    selectedProjectId,
    first,
    rowsPerPage,
    globalSearchTerm,
    activeStatusParam,
    ordering,
    t,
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

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setGlobalSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  /* ================= FILTERS ================= */

  const onSearchValueChange = (value: string) => setGlobalFilterValue(value);

  // Feeds the table's single "Download Excel" button: the "All data" option
  // is exported on the server with the current filters, while "Current page"
  // uses the rows already on screen.
  const serverExport = (filename: string, sheetName: string) => {
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (selectedProjectId) params.project_id = selectedProjectId;
    if (globalSearchTerm) params.search = globalSearchTerm;
    if (activeStatusParam) params.status = activeStatusParam;

    return staffTemplateApi.exportToExcel({ params }, filename, sheetName);
  };

  /* ================= STATUS TOGGLE ================= */

  const statusBodyTemplate = (row: StaffTemplate) => {
    const updateStatus = async (checked: boolean) => {
      const id = row.unique_id;
      setPendingStatusId(id);
      setIsUpdating(true);
      try {
        await staffTemplateApi.update(id, filterPayload({ status: checked ? "ACTIVE" : "INACTIVE" }));
        setTemplates((current) =>
          current.map((item) =>
            item.unique_id === id ? { ...item, status: checked ? "ACTIVE" : "INACTIVE" } : item
          )
        );
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } catch {
        Swal.fire(t("common.error"), t("common.update_status_failed"), "error");
      } finally {
        setPendingStatusId(null);
        setIsUpdating(false);
      }
    };

    return (
      <Switch
        checked={row.status === "ACTIVE"}
        disabled={!canEdit || (isUpdating && pendingStatusId === row.unique_id)}
        onCheckedChange={(checked) => void updateStatus(checked)}
      />
    );
  };

  /* ================= ACTIONS ================= */

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await staffTemplateApi.delete(id, withDeleteReason(reason));
      setTemplates((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (row: StaffTemplate) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (_: StaffTemplate, { rowIndex }: any) => rowIndex + 1;

  const reloadRows = () =>
    loadRows(first / rowsPerPage + 1, rowsPerPage, globalSearchTerm, activeStatusParam, ordering);

  const extraCount = (row: StaffTemplate) => row.extra_operator_id?.length ?? 0;

  /* ================= OPTIONAL COLUMNS + EXPORT SLOT ================= */

  const columnState = useColumnVisibility(
    "staff-template",
    useMemo(
      () => [
        { key: "unique_id", label: t("admin.staff_template.columns.template_id"), locked: true },
        { key: "driver_name", label: t("admin.staff_template.columns.primary_driver") },
        { key: "operator_name", label: t("admin.staff_template.columns.primary_operator") },
        { key: "extra_operator_id", label: t("admin.staff_template.columns.extra_staff") },
        { key: "status", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const formatDateTime = (value?: string) => {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
  };

  /* ================= DETAIL PANEL ================= */

  const detailFields: DetailField<StaffTemplate>[] = [
    { key: "driver", label: t("admin.staff_template.columns.primary_driver"), group: t("admin.staff_template.crew_group", "Crew"), value: (row) => row.driver_name, hidden: !showCol("driver_name") || columnState.isVisible("driver_name") },
    { key: "operator", label: t("admin.staff_template.columns.primary_operator"), group: t("admin.staff_template.crew_group", "Crew"), value: (row) => row.operator_name, hidden: !showCol("operator_name") || columnState.isVisible("operator_name") },
    { key: "extra", label: t("admin.staff_template.columns.extra_staff"), group: t("admin.staff_template.crew_group", "Crew"), value: (row) => String(extraCount(row)), hidden: !showCol("extra_operator_id") || columnState.isVisible("extra_operator_id") },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
    { key: "created_at", label: t("admin.staff_template.columns.created_at"), group: t("common.ui_kit.details"), value: (row) => formatDateTime(row.created_at), hidden: !showCol("created_at") },
    { key: "updated_at", label: t("admin.staff_template.columns.updated_at"), group: t("common.ui_kit.details"), value: (row) => formatDateTime(row.updated_at), hidden: !showCol("updated_at") },
  ];

  const activeOnPage = templates.filter((row) => row.status === "ACTIVE").length;
  const withExtraOnPage = templates.filter((row) => extraCount(row) > 0).length;

  /* ================= RENDER ================= */

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.staff_template.list_title")}
        subtitle={t("admin.staff_template.list_subtitle")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            {canAdd ? (
              <AddButton
                label={t("admin.staff_template.create_button")}
                onClick={() => openFormDrawer(null)}
              />
            ) : null}
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={UsersRound}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.staff_template")}`}
          value={totalRecords}
          loading={loading && totalRecords === 0}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={templates.length - activeOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={templates.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={UserPlus}
          tone="blue"
          label={t("admin.staff_template.stat_with_extra", "With extra operators")}
          value={withExtraOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<StaffTemplate>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onSearchValueChange}
            searchPlaceholder={t("admin.staff_template.search_placeholder")}
          />
        }
        filterPanel={
          showCol("status")
            ? combineFilters(companyProject, statusFilter)
            : combineFilters(companyProject)
        }
        onServerExport={serverExport}
        value={templates}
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
        loading={loading}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("admin.staff_template.empty_message")}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={reloadRows}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />

        {showCol("unique_id") && (
          <Column
            field="unique_id"
            header={t("admin.staff_template.columns.template_id")}
            body={(r: StaffTemplate) => (
              <span className="font-semibold">{r.display_code ?? r.unique_id}</span>
            )}
            sortable
          />
        )}

        {showCol("driver_name") && columnState.isVisible("driver_name") && (
          <Column
            field="driver_name"
            header={t("admin.staff_template.columns.primary_driver")}
            body={(r: StaffTemplate) => r.driver_name}
          />
        )}

        {showCol("operator_name") && columnState.isVisible("operator_name") && (
          <Column
            field="operator_name"
            header={t("admin.staff_template.columns.primary_operator")}
            body={(r: StaffTemplate) => r.operator_name}
          />
        )}

        {showCol("extra_operator_id") && columnState.isVisible("extra_operator_id") && (
          <Column
            header={t("admin.staff_template.columns.extra_staff")}
            body={(r: StaffTemplate) => extraCount(r)}
            style={{ width: "8rem" }}
          />
        )}

        {showCol("status") && (
          <Column
            header={t("common.status")}
            body={statusBodyTemplate}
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
          <StaffTemplateForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={selectedProjectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void reloadRows();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
