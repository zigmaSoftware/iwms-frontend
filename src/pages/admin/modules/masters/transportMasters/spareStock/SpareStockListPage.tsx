import type { SpareStock } from "./types";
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
import { CircleSlash, FileText, IndianRupee, PackagePlus, Receipt } from "lucide-react";
import SpareStockSummary from "./SpareStockSummary";

// Add/Edit open in a slide-over; loaded on first open only.
const SpareStockForm = lazy(() => import("./SpareStockForm"));

type InventoryTab = "summary" | "purchases";

const recordsOf = (value: unknown): SpareStock[] =>
  Array.isArray(value) ? value as SpareStock[] : (value as { results?: SpareStock[] })?.results ?? [];

const SPARE_STOCK_COLUMN_FIELDS: Record<string, string[]> = {
  item_name: ["item_name", "item_id_input", "item_id", "item"],
  received_date: ["received_date"],
  item_id_input: ["item_id_input", "item_id", "item"],
  company_id_input: ["company_id_input", "company_id", "company"],
  project_id_input: ["project_id_input", "project_id", "project"],
  received_quantity: ["received_quantity"],
  unit_price: ["unit_price"],
  total_amount: ["total_amount"],
  is_active: ["is_active", "status", "active_status"],
  document: ["document"],
};

const formatAmount = (value: unknown) => {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "-";
};

export default function SpareStockListPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const { showColumn: showCol } = useFieldVisibility(
    "transport-master",
    "spare-stock",
    SPARE_STOCK_COLUMN_FIELDS
  );

  const statusFilter = useStatusFilter(() => setFirst(0));
  const statusValue = statusFilter.value;

  const [activeTab, setActiveTab] = useState<InventoryTab>("purchases");
  const [rows, setRows] = useState<SpareStock[]>([]);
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

  const loadRows = async (page: number, limit: number) => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (statusValue) params.is_active = String(statusValue);
    if (search) params.search = search;

    try {
      const response = await adminApi.spareStocks.readAllwithPaginated(page, limit, { params });
      if (requestId !== latestRequest.current) return;
      const list = recordsOf(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: unknown })?.count === "number"
          ? (response as { count: number }).count
          : list.length,
      );
    } catch { Swal.fire("Error", "Unable to load spare stock records.", "error"); }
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

  const remove = async (row: SpareStock) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;
    try {
      await adminApi.spareStocks.delete(row.unique_id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== row.unique_id));
      Swal.fire("Deleted", "Spare stock record deleted.", "success");
    } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Unable to delete spare stock record."), "error"); }
  };

  const statusTemplate = (row: SpareStock) => {
    const updateStatus = async (value: boolean) => {
      try {
        await adminApi.spareStocks.update(row.unique_id, {
          company_id_input: row.company_id,
          project_id_input: row.project_id,
          item_id_input: row.item_id,
          received_date: row.received_date,
          received_quantity: row.received_quantity,
          unit_price: row.unit_price,
          supplier: row.supplier,
          remarks: row.remarks,
          is_active: value,
        } as Record<string, unknown>);
        setRows((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id ? { ...item, is_active: value } : item
          )
        );
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Failed to update status."), "error"); }
    };

    return (
      <Switch
        checked={row.is_active}
        onCheckedChange={updateStatus}
      />
    );
  };

  const actions = (row: SpareStock) => <div className="flex justify-center"><ActionMenu onEdit={() => openFormDrawer(row.unique_id)} onDelete={() => void remove(row)} /></div>;

  const documentLink = (row: SpareStock) =>
    row.document ? (
      <a
        href={row.document}
        target="_blank"
        rel="noopener noreferrer"
        title="View purchase document"
        aria-label="View purchase document"
        className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-blue-600 hover:text-blue-800"
      >
        <FileText className="h-4 w-4" aria-hidden />
        {t("admin.spare_stock.view_document", "View document")}
      </a>
    ) : null;

  const detailFields: DetailField<SpareStock>[] = [
    { key: "unit_price", label: "Unit Price", group: t("common.ui_kit.details"), value: (row) => formatAmount(row.unit_price), hidden: !showCol("unit_price") },
    { key: "supplier", label: "Supplier", group: t("common.ui_kit.details"), value: (row) => row.supplier, hidden: !showCol("supplier") },
    { key: "document", label: "Document", group: t("common.ui_kit.details"), value: documentLink, hidden: !showCol("document") },
    { key: "remarks", label: t("admin.spare_stock.remarks", "Remarks"), group: t("common.ui_kit.details"), value: (row) => row.remarks, full: true },
  ];

  const activeRows = rows.filter((row) => row.is_active);
  const receivedQty = activeRows.reduce((total, row) => total + (Number(row.received_quantity) || 0), 0);
  const purchaseValue = activeRows.reduce((total, row) => total + (Number(row.total_amount) || 0), 0);

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Spare Parts Inventory"
        subtitle="Current stock per item, and the purchase records that add to it. Issues reduce stock; returns and purchases add to it."
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            {activeTab === "purchases" && (
              <Can action="add"><AddButton label={t("admin.spare_stock.add")} onClick={() => openFormDrawer(null)} /></Can>
            )}
          </>
        }
      />

      <div role="tablist" aria-label="Inventory view" className="mb-4 flex gap-1 border-b border-gray-200 dark:border-gray-700">
        {([["summary", "Stock Summary"], ["purchases", "Purchases"]] as [InventoryTab, string][]).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab
                ? "border-green-600 text-green-700 dark:text-green-400"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "summary" ? (
        <SpareStockSummary
          companyUniqueId={companyUniqueId}
          projectId={projectId}
          companyProject={companyProject}
          documentsSlot={exportSlot}
        />
      ) : (
      <>
      <StatGrid>
        <StatCard
          index={0}
          icon={Receipt}
          tone="primary"
          label={t("admin.spare_stock.stat_purchases", "Purchases")}
          value={rows.length}
          loading={isLoading && rows.length === 0}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={1}
          icon={PackagePlus}
          tone="secondary"
          label={t("admin.spare_stock.stat_received_qty", "Received qty")}
          value={receivedQty}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={IndianRupee}
          tone="blue"
          label={t("admin.spare_stock.stat_purchase_value", "Purchase value")}
          value={purchaseValue}
          decimals={2}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={rows.length - activeRows.length}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={rows.length - activeRows.length > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<SpareStock>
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
        emptyMessage="No spare stock records found."
        header={
          <FilterBar
            searchValue={searchText}
            onSearchChange={(value) => {
              setSearchText(value);
              setFirst(0);
            }}
            searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.spare_stock") })}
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
        <Column header={t("common.s_no")} body={(_: SpareStock, { rowIndex }: { rowIndex: number }) => rowIndex + 1} style={{ width: "4.5rem" }} />

        {showCol("item_name") && (
          <Column
            header="Item"
            body={(row: SpareStock) => (
              <div className="min-w-0 text-right md:text-left">
                <div className="truncate font-semibold">{row.item_name ?? ""}</div>
                {row.item_code ? <div className="truncate text-[11.5px] text-gray-500">{row.item_code}</div> : null}
              </div>
            )}
          />
        )}

        {showCol("received_date") && (
          <Column
            header="Received Date"
            style={{ width: "15%" }}
            body={(row: SpareStock) => row.received_date}
          />
        )}

        {showCol("received_quantity") && (
          <Column
            header="Received Qty"
            style={{ width: "12%" }}
            body={(row: SpareStock) => String(row.received_quantity)}
          />
        )}

        {showCol("total_amount") && (
          <Column
            header="Total Amount"
            style={{ width: "14%" }}
            body={(row: SpareStock) => String(row.total_amount ?? "")}
          />
        )}

        {showCol("is_active") && (
          <Column
            header="Status"
            style={{ width: "7.5rem" }}
            body={statusTemplate}
          />
        )}
        <Column header="Actions" body={actions} style={{ width: "6.5rem", textAlign: "center" }} />
      </ExpandableDataTable>
      </>
      )}

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <SpareStockForm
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
