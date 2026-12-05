import type { AlternativeStaffTemplate } from "./types";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";
import { Column } from "primereact/column";

import { adminApi } from "@/helpers/admin/registry";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { useScreenAccess } from "@/contexts/screenPermission";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { FilterBar } from "@/components/common/FilterBar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { AddButton, ColumnVisibilityMenu, ExpandableDataTable, ExportSlot, PageHeader, StatCard, StatGrid, useColumnVisibility, type DetailField } from "@/components/common/kit";
import { CalendarClock, UsersRound, UserRoundCheck, UserRoundCog } from "lucide-react";

const AlternativeStaffTemplateForm = lazy(() => import("./alternativeStaffTemplateForm"));

const ALTERNATIVE_STAFF_TEMPLATE_COLUMN_FIELDS: Record<string, string[]> = {
  unique_id: ["unique_id", "display_code"],
  staff_template: ["staff_template", "staff_template_display_code", "staff_template_id"],
  effective_date: ["effective_date"],
  driver_name: ["driver", "driver_id", "driver_name"],
  operator_name: ["operator", "operator_id", "operator_name"],
  extra_operator: ["extra_operator", "extra_operator_id", "extra_staff"],
  change_reason: ["change_reason"],
  approval_status: ["approval_status"],
  created_at: ["created_at"],
};


export default function AlternativeStaffTemplateList() {
  const { t } = useTranslation();
  const { canAdd } = useScreenAccess();
  const { showColumn: showCol } = useFieldVisibility(
    "staff-masters",
    "alternative-staff-template",
    ALTERNATIVE_STAFF_TEMPLATE_COLUMN_FIELDS
  );
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const [first, setFirst] = useState(0);
  const companyProject = useCompanyProjectFilter(() => setFirst(0), {
    initialCompanyId:
      restoredState?.companyUniqueId ?? searchParams.get("company_unique_id") ?? undefined,
    initialProjectId: restoredState?.projectId ?? searchParams.get("project_id") ?? undefined,
  });
  const companyUniqueId = companyProject.companyId;
  const selectedProjectId = companyProject.projectId;
  const { companies, isSuperAdmin } = companyProject.selection;

  const [records, setRecords] = useState<AlternativeStaffTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalRecords, setTotalRecords] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [globalSearchTerm, setGlobalSearchTerm] = useState("");
  const requestIdRef = useRef(0);
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; id: string | null; key: number }>({ open: false, id: null, key: 0 });
  const openFormDrawer = (id: string | null) => setFormDrawer((current) => ({ open: true, id, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));


  const ordering = sortField
    ? `${sortOrder === -1 ? "-" : ""}${sortField}`
    : undefined;

  /* ================= FETCH (server-side pagination) ================= */

  const loadRows = async (
    page: number,
    limit: number,
    search: string,
    orderingParam?: string,
  ) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (selectedProjectId) params.project_id = selectedProjectId;
      if (search) params.search = search;
      if (orderingParam) params.ordering = orderingParam;

      const response = await adminApi.alternativeStaffTemplate.readAllwithPaginated(page, limit, { params });
      if (requestId !== requestIdRef.current) return;

      const payload: any = response ?? [];
      const rows: AlternativeStaffTemplate[] = Array.isArray(payload) ? payload : payload?.results ?? [];
      setRecords(rows);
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
      setRecords([]);
      setTotalRecords(0);
      setLoading(false);
      return;
    }

    if (!companyUniqueId && !isSuperAdmin) {
      requestIdRef.current += 1;
      setRecords([]);
      setTotalRecords(0);
      setLoading(false);
      return;
    }

    void loadRows(first / rowsPerPage + 1, rowsPerPage, globalSearchTerm, ordering);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    companyUniqueId,
    companies.length,
    isSuperAdmin,
    selectedProjectId,
    first,
    rowsPerPage,
    globalSearchTerm,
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

  const onGlobalFilterChange = (value: string) => setGlobalFilterValue(value);

  // Feeds the table's single "Download Excel" button: the "All data" option
  // is exported on the server with the current filters, while "Current page"
  // uses the rows already on screen.
  const serverExport = (filename: string, sheetName: string) => {
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (selectedProjectId) params.project_id = selectedProjectId;
    if (globalSearchTerm) params.search = globalSearchTerm;

    return adminApi.alternativeStaffTemplate.exportToExcel(
      { params },
      filename,
      sheetName,
    );
  };

  const indexTemplate = (_: AlternativeStaffTemplate, { rowIndex }: any) =>
    rowIndex + 1;

  const actionTemplate = (row: AlternativeStaffTemplate) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
      />
    </div>
  );

  const columnState = useColumnVisibility("alternative-staff-templates", [
    { key: "driver", label: t("admin.alternative_staff_template.columns.driver") },
    { key: "operator", label: t("admin.alternative_staff_template.columns.operator") },
    { key: "reason", label: t("admin.alternative_staff_template.columns.change_reason") },
  ]);
  const detailFields: DetailField<AlternativeStaffTemplate>[] = [
    { key: "template", group: "Template", label: t("admin.alternative_staff_template.columns.staff_template"), value: (row) => row.staff_template_display_code ?? row.staff_template },
    { key: "driver", group: "Crew", label: t("admin.alternative_staff_template.columns.driver"), value: (row) => row.driver_name ?? row.driver, hidden: columnState.isVisible("driver") },
    { key: "operator", group: "Crew", label: t("admin.alternative_staff_template.columns.operator"), value: (row) => row.operator_name ?? row.operator, hidden: columnState.isVisible("operator") },
    { key: "reason", group: "Details", label: t("admin.alternative_staff_template.columns.change_reason"), value: (row) => row.change_reason, hidden: columnState.isVisible("reason") },
    { key: "approval", group: "Details", label: t("admin.alternative_staff_template.columns.approval_status"), value: (row) => row.approval_status },
  ];

  return (
    <div className="p-3">
      <PageHeader
        title={t("admin.alternative_staff_template.list_title")}
        subtitle={t("admin.alternative_staff_template.list_subtitle")}
        actions={
          <><ExportSlot slotRef={setExportSlot} />{canAdd ? <AddButton label={t("admin.alternative_staff_template.create_button")} onClick={() => openFormDrawer(null)} /> : null}</>
        }
        className="mb-4"
      />
      <StatGrid><StatCard index={0} icon={UsersRound} label="Alternative templates" value={totalRecords} loading={loading} /><StatCard index={1} icon={UserRoundCheck} tone="primary" label="Approved" value={records.filter((row) => row.approval_status === "APPROVED").length} loading={loading} /><StatCard index={2} icon={UserRoundCog} tone="secondary" label="Crew changes" value={records.length} loading={loading} /><StatCard index={3} icon={CalendarClock} tone="blue" label="Current page" value={records.length} loading={loading} /></StatGrid>

      <ExpandableDataTable<AlternativeStaffTemplate>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("admin.alternative_staff_template.search_placeholder")}
          />
        }
        filterPanel={combineFilters(companyProject)}
        onServerExport={serverExport}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => void loadRows(first / rowsPerPage + 1, rowsPerPage, globalSearchTerm, ordering)}
        value={records}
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
        fitWidth
        className="p-datatable-sm"
        emptyMessage={t("admin.alternative_staff_template.empty_message")}
        detailFields={detailFields}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "5%" }} />

        {(showCol("unique_id") || showCol("staff_template")) && (
          <Column
            header={t("admin.alternative_staff_template.columns.template_id")}
            style={{ width: "20%" }}
            body={(row: AlternativeStaffTemplate) => (
              <span className="font-semibold">{showCol("unique_id") && (row.display_code ?? row.unique_id)}</span>
            )}
          />
        )}

        {/* {showCol("effective_date") && (
          <Column
            field="effective_date"
            header={t("admin.alternative_staff_template.columns.effective_date")}
            filter
            showFilterMatchModes={false}
          />
        )} */}

        {columnState.isVisible("driver") && (showCol("driver_name") ||
          showCol("operator_name") ||
          showCol("extra_operator")) && (
          <Column
            field="driver_name"
            header="Crew"
            style={{ width: "30%" }}
            body={(row: AlternativeStaffTemplate) => {
              const names = Array.isArray(row.extra_operator_names)
                ? row.extra_operator_names
                : [];
              const extraOperators = names.length
                ? names.join(", ")
                : Array.isArray(row.extra_operator)
                  ? row.extra_operator.join(", ")
                  : row.extra_operator;
              return <div className="space-y-1 text-sm"><div>{row.driver_name ?? row.driver}</div><div>{row.operator_name ?? row.operator}</div><div className="text-xs text-gray-500">{extraOperators}</div></div>;
            }}
          />
        )}

        {columnState.isVisible("reason") && showCol("change_reason") && (
          <Column
            field="change_reason"
            header={t("admin.alternative_staff_template.columns.change_reason")}
            style={{ width: "25%" }}
          />
        )}

        {showCol("approval_status") && (
          <Column
            field="approval_status"
            header={t("admin.alternative_staff_template.columns.approval_status")}
            style={{ width: "12%" }}
          />
        )}



        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "8%" }}
        />
      </ExpandableDataTable>
      {formDrawer.key > 0 && <Suspense fallback={null}><AlternativeStaffTemplateForm key={formDrawer.key} variant="drawer" open={formDrawer.open} recordId={formDrawer.id} initialCompanyId={companyUniqueId} initialProjectId={selectedProjectId} onCancel={closeFormDrawer} onSaved={() => { closeFormDrawer(); void loadRows(first / rowsPerPage + 1, rowsPerPage, globalSearchTerm, ordering); }} /></Suspense>}
    </div>
  );
}
