import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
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
import { Building, CheckCircle2, CircleSlash, IdCard } from "lucide-react";
import { Column } from "primereact/column";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";
import { Switch } from "@/components/ui/switch";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { designationApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const DesignationForm = lazy(() => import("./DesignationForm"));

type DesignationRecord = {
  unique_id: string | number;
  designation_name?: string;
  department_id?: string | number | null;
  department_name?: string;
  description?: string;
  is_active?: boolean;
};

const unwrapRows = (response: unknown): DesignationRecord[] => {
  if (Array.isArray(response)) return response as DesignationRecord[];
  const results = (response as { results?: unknown } | null)?.results;
  return Array.isArray(results) ? (results as DesignationRecord[]) : [];
};

const SORTABLE_FIELDS = new Set(["designation_name"]);

export default function DesignationListPage() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  // Add/Edit drawer: `key` bumps on every open so the form starts fresh; the
  // form stays mounted after closing so its slide-out can play.
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  });
  const openFormDrawer = (id: string | null) =>
    setFormDrawer((current) => ({ open: true, id, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);
  const [records, setRecords] = useState<DesignationRecord[]>([]);

  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const requestIdRef = useRef(0);

  const {
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters();

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  const loadRows = async (
    page: number,
    limit: number,
    search: string,
    status: typeof statusValue,
    order?: string,
  ) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setRecords([]);
    try {
      const response = await designationApi.readAllwithPaginated(page, limit, {
        params: {
          ...(search ? { search } : {}),
          ...(status !== "all" ? { is_active: status === "active" } : {}),
          ...(order ? { ordering: order } : {}),
        },
      });
      if (requestId !== requestIdRef.current) return;
      const rows = unwrapRows(response);
      setRecords(rows);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? (response as { count?: number }).count!
          : rows.length,
      );
    } catch {
      if (requestId !== requestIdRef.current) return;
      Swal.fire("Error", "Failed to load designations", "error");
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRows(
      first / rowsPerPage + 1,
      rowsPerPage,
      searchTerm,
      statusValue,
      ordering,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, rowsPerPage, searchTerm, statusValue, ordering]);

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

  const reloadCurrentPage = () =>
    loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, statusValue, ordering);

  const toggleStatus = async (row: DesignationRecord, value: boolean) => {
    await designationApi.update(row.unique_id, {
      designation_name: row.designation_name,
      department_id: row.department_id ?? null,
      description: row.description ?? "",
      status: value ? "active" : "inactive",
    });
    Swal.fire({
      icon: "success",
      title: t("common.updated_success"),
      timer: 1500,
      showConfirmButton: false,
    });
    await reloadCurrentPage();
  };

  const handleDelete = async (id: string | number) => {
    const reason = await confirmDeleteWithReason({
      title: "Are you sure?",
      text: "This record will be permanently deleted!",
    });
    if (reason === null) return;

    try {
      await designationApi.delete(id, withDeleteReason(reason));
      setRecords((current) => current.filter((item) => item.unique_id !== id));
      Swal.fire({
        icon: "success",
        title: "Deleted successfully!",
        timer: 1500,
        showConfirmButton: false,
      });
    } catch {
      Swal.fire("Error", "Failed to delete designation", "error");
    }
  };

  // Feeds the table's single "Download Excel" button: "All data" is built
  // server-side for the current filters, while "Current page" uses the rows
  // already on screen.
  const onServerExport = (filename: string, sheetName: string) =>
    designationApi.exportToExcel(
      {
        params: {
          ...(searchTerm ? { search: searchTerm } : {}),
          ...(statusValue !== "all"
            ? { is_active: statusValue === "active" }
            : {}),
        },
      },
      filename,
      sheetName,
    );

  // Optional columns (remembered per viewer); unticked ones move to the
  // row's expand panel.
  const columnState = useColumnVisibility(
    "designations",
    useMemo(
      () => [
        { key: "designation_name", label: "Designation Name", locked: true },
        { key: "department_name", label: "Department" },
        { key: "description", label: "Description", defaultVisible: false },
        { key: "is_active", label: "Status", locked: true },
      ],
      [],
    ),
  );

  const detailFields: DetailField<DesignationRecord>[] = [
    {
      key: "department_name",
      label: "Department",
      value: (row) => row.department_name,
      hidden: columnState.isVisible("department_name"),
    },
    {
      key: "description",
      label: "Description",
      value: (row) => row.description,
      full: true,
      hidden: columnState.isVisible("description"),
    },
  ];
  const hasDetails = detailFields.some((field) => !field.hidden);

  const activeOnPage = records.filter((row) => row.is_active).length;
  const departmentsOnPage = new Set(
    records.map((row) => row.department_id ?? row.department_name).filter(Boolean),
  ).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.designation")}
        subtitle="Define roles and connect them to the right department."
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton label="Add Designation" onClick={() => openFormDrawer(null)} />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={IdCard}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.designation")}`}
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
          icon={Building}
          tone="blue"
          label="Department"
          value={departmentsOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<DesignationRecord>
        filterPanel={combineFilters(statusFilter)}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder="Search designations"
          />
        }
        onServerExport={onServerExport}
        value={records}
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
        emptyMessage={t("common.no_items_found", { item: t("admin.nav.designation") })}
        detailFields={detailFields}
        canExpand={() => hasDetails}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => reloadCurrentPage()}
      >
        <Column header="S.No" body={(_, opts) => opts.rowIndex + 1} style={{ width: "4.5rem" }} />
        <Column
          field="designation_name"
          header="Designation Name"
          sortable={SORTABLE_FIELDS.has("designation_name")}
          body={(row: DesignationRecord) => <span className="font-semibold">{row.designation_name}</span>}
        />
        {columnState.isVisible("department_name") && (
          <Column field="department_name" header="Department" />
        )}
        {columnState.isVisible("description") && (
          <Column field="description" header="Description" />
        )}
        <Column
          header="Status"
          style={{ width: "7.5rem" }}
          body={(row) => (
            <Switch
              checked={Boolean(row.is_active)}
              disabled={!canEdit}
              onCheckedChange={(value) => toggleStatus(row, value)}
            />
          )}
        />
        <Column
          header="Action"
          style={{ width: "6.5rem", textAlign: "center" }}
          body={(row) => (
            <div className="flex justify-center">
              <ActionMenu
                onEdit={() => openFormDrawer(String(row.unique_id))}
                onDelete={() => void handleDelete(row.unique_id)}
              />
            </div>
          )}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <DesignationForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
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
