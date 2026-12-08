import type { SpareItem } from "./types";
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
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  type DetailField,
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, Layers, Package } from "lucide-react";

// Add/Edit open in a slide-over; loaded on first open only.
const SpareItemCreationForm = lazy(() => import("./SpareItemCreationForm"));

const recordsOf = (value: unknown): SpareItem[] =>
  Array.isArray(value) ? value as SpareItem[] : (value as { results?: SpareItem[] })?.results ?? [];

const SPARE_ITEM_COLUMN_FIELDS: Record<string, string[]> = {
  item_name: ["item_name", "itemName"],
  item_code: ["item_code", "itemCode"],
  reorder_level: ["reorder_level", "reorderLevel"],
  is_active: ["is_active", "status", "active_status"],
};

export default function SpareItemCreationListPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const [rows, setRows] = useState<SpareItem[]>([]);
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
    "spare-item",
    SPARE_ITEM_COLUMN_FIELDS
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
      const response = await adminApi.spareItems.readAllwithPaginated(page, limit, { params });
      if (requestId !== latestRequest.current) return;
      const list = recordsOf(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: unknown })?.count === "number"
          ? (response as { count: number }).count
          : list.length,
      );
    } catch { Swal.fire("Error", "Unable to load spare items.", "error"); }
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

  const remove = async (row: SpareItem) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;
    try {
      await adminApi.spareItems.delete(row.unique_id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== row.unique_id));
      Swal.fire("Deleted", "Spare item deleted.", "success");
    } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Unable to delete spare item."), "error"); }
  };

  const statusTemplate = (row: SpareItem) => {
    const updateStatus = async (value: boolean) => {
      try {
        await adminApi.spareItems.update(row.unique_id, {
          company_id_input: row.company_id,
          project_id_input: row.project_id,
          category_id_input: row.category_id,
          item_name: row.item_name,
          item_code: row.item_code,
          reorder_level: row.reorder_level,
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

  const actionTemplate = (row: SpareItem) => (
    <div className="flex justify-center"><ActionMenu onEdit={() => openFormDrawer(row.unique_id)} onDelete={() => void remove(row)} /></div>
  );

  const indexTemplate = (_: SpareItem, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  const activeOnPage = rows.filter((row) => row.is_active).length;
  const categoriesOnPage = new Set(rows.map((row) => row.category_name).filter(Boolean)).size;

  const detailFields: DetailField<SpareItem>[] = [
    { key: "category", label: t("admin.spare_item.category", "Category"), group: t("common.ui_kit.details"), value: (row) => row.category_name },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Spare Items"
        subtitle="Manage spare parts items and reorder levels."
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add"><AddButton label={t("admin.spare_item.add")} onClick={() => openFormDrawer(null)} /></Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Package}
          tone="primary"
          label={t("admin.spare_item.stat_items", "Items")}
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
          icon={Layers}
          tone="blue"
          label={t("admin.spare_item.stat_categories", "Categories")}
          value={categoriesOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<SpareItem>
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
        emptyMessage="No spare items found."
        header={
          <FilterBar
            searchValue={searchText}
            onSearchChange={(value) => {
              setSearchText(value);
              setFirst(0);
            }}
            searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.spare_item") })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />

        {showCol("item_name") && (
          <Column
            header="Item Name"
            body={(row: SpareItem) => <span className="font-semibold">{row.item_name}</span>}
          />
        )}

        {showCol("item_code") && (
          <Column
            header="Item Code"
            style={{ width: "18%" }}
            body={(row: SpareItem) => row.item_code}
          />
        )}

        {showCol("reorder_level") && (
          <Column
            header="Reorder Level"
            style={{ width: "14%" }}
            body={(row: SpareItem) => String(row.reorder_level)}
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
          <SpareItemCreationForm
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
