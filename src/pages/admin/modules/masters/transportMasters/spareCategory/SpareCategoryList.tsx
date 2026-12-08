import type { SpareCategory } from "./types";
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
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid, ExpandableDataTable
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, Layers, Ruler } from "lucide-react";

// Add/Edit open in a slide-over; loaded on first open only.
const SpareCategoryForm = lazy(() => import("./SpareCategoryForm"));

const SPARE_CATEGORY_COLUMN_FIELDS: Record<string, string[]> = {
  category_name: ["category_name", "categoryName"],
  unit: ["unit"],
  is_active: ["is_active", "status", "active_status"],
};

const recordsOf = (value: unknown): SpareCategory[] =>
  Array.isArray(value) ? value as SpareCategory[] : (value as { results?: SpareCategory[] })?.results ?? [];

export default function SpareCategoryList() {
  const { t } = useTranslation();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const [rows, setRows] = useState<SpareCategory[]>([]);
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

  const { showColumn: showCol } = useFieldVisibility(
    "transport-master",
    "spare-category",
    SPARE_CATEGORY_COLUMN_FIELDS
  );

  const statusFilter = useStatusFilter(() => setFirst(0));
  const statusValue = statusFilter.value;

  const loadRows = async (page: number, limit: number) => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (statusValue) params.is_active = String(statusValue);
    if (search) params.search = search;

    try {
      const response = await adminApi.spareCategories.readAllwithPaginated(page, limit, { params });
      if (requestId !== latestRequest.current) return;
      const list = recordsOf(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: unknown })?.count === "number"
          ? (response as { count: number }).count
          : list.length,
      );
    } catch { Swal.fire("Error", "Unable to load spare categories.", "error"); }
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

  const remove = async (row: SpareCategory) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;
    try {
      await adminApi.spareCategories.delete(row.unique_id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== row.unique_id));
      Swal.fire("Deleted", "Spare category deleted.", "success");
    } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Unable to delete spare category."), "error"); }
  };

  const statusTemplate = (row: SpareCategory) => {
    const updateStatus = async (value: boolean) => {
      try {
        await adminApi.spareCategories.update(row.unique_id, {
          company_id_input: row.company_id,
          project_id_input: row.project_id,
          category_name: row.category_name,
          unit: row.unit,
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

  const actionTemplate = (row: SpareCategory) => (
    <div className="flex justify-center"><ActionMenu onEdit={() => openFormDrawer(row.unique_id)} onDelete={() => void remove(row)} /></div>
  );

  const indexTemplate = (_: SpareCategory, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  const activeOnPage = rows.filter((row) => row.is_active).length;
  const unitsOnPage = new Set(rows.map((row) => row.unit).filter(Boolean)).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Spare Categories"
        subtitle="Manage spare-part categories and units."
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add"><AddButton label={t("admin.spare_category.add")} onClick={() => openFormDrawer(null)} /></Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Layers}
          tone="primary"
          label={t("admin.spare_category.stat_categories", "Categories")}
          value={rows.length}
          loading={isLoading && rows.length === 0}
          trend={t("common.ui_kit.on_this_page")}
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
          icon={Ruler}
          tone="blue"
          label={t("admin.spare_category.stat_units", "Units used")}
          value={unitsOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      {/* Every field fits in the row, so no expand panel (plain modern table). */}
      <ExpandableDataTable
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
        emptyMessage="No spare categories found."
        header={
          <FilterBar
            searchValue={searchText}
            onSearchChange={(value) => {
              setSearchText(value);
              setFirst(0);
            }}
            searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.spare_category") })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        fitWidth
        paginatorTemplate="CurrentPageReport RowsPerPageDropdown FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink"
        documentsSlot={exportSlot}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />

        {showCol("category_name") && (
          <Column
            header="Category Name"
            body={(row: SpareCategory) => <span className="font-semibold">{row.category_name}</span>}
          />
        )}

        {showCol("unit") && (
          <Column
            header="Unit"
            style={{ width: "20%" }}
            body={(row: SpareCategory) => row.unit}
          />
        )}

        {showCol("is_active") && (
          <Column
            header="Status"
            style={{ width: "7.5rem" }}
            body={statusTemplate}
          />
        )}

        <Column header="Actions" body={actionTemplate} style={{ width: "6.5rem", textAlign: "center" }} />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <SpareCategoryForm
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
