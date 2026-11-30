import type { SpareStock } from "./types";
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { apiErrorMessage } from "@/utils/apiErrorMessage";
import { DataTable } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";
import { Button } from "primereact/button";
import { useTranslation } from "react-i18next";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useStatusFilter, combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { adminApi } from "@/helpers/admin/registry";
import { Switch } from "@/components/ui/switch";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { FileText } from "lucide-react";
import SpareStockSummary from "./SpareStockSummary";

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

export default function SpareStockListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const { encTransportMaster, encSpareStock } = getEncryptedRoute();
  const { newPath, editPath } = createCrudRoutePaths(encTransportMaster, encSpareStock);

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const { showColumn: showCol, filterPayload } = useFieldVisibility(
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
  const [isLoading, setIsLoading] = useState(false);
  const [refetchTrigger, setRefetchTrigger] = useState(0);

  useEffect(() => {
    setRefetchTrigger((prev) => prev + 1);
  }, [companyUniqueId, projectId, statusValue]);

  const loadRows = async (page: number, limit: number) => {
    setIsLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (statusValue) params.is_active = String(statusValue);

    try {
      const response = await adminApi.spareStocks.readAllwithPaginated(page, limit, { params });
      const list = recordsOf(response);
      setRows(list);
    } catch { Swal.fire("Error", "Unable to load spare stock records.", "error"); }
    finally { setIsLoading(false); }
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
    void loadRows(first + 1, rowsPerPage);
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length, first, rowsPerPage, statusValue]);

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
      setRefetchTrigger((prev) => prev + 1);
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
        } as any);
        setRows((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id ? { ...item, is_active: value } : item
          )
        );
      } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Failed to update status."), "error"); }
    };

    return (
      <Switch
        checked={row.is_active}
        onCheckedChange={updateStatus}
      />
    );
  };

  const actions = (row: SpareStock) => <div className="flex justify-center"><ActionMenu onEdit={() => navigate(editPath(row.unique_id))} onDelete={() => void remove(row)} /></div>;

  return (
    <div className="p-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-gray-800 mb-1">Spare Parts Inventory</h1>
          <p className="text-sm text-gray-500">
            Current stock per item, and the purchase records that add to it. Issues reduce stock; returns and purchases add to it.
          </p>
        </div>

        {activeTab === "purchases" && <div className="flex items-center gap-3">
          <Button
            label={t("admin.spare_stock.add")}
            icon="pi pi-plus"
            className="p-button-success"
            onClick={() => navigate(newPath, { state: { companyUniqueId, projectId } })}
          />
        </div>}
      </div>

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
        <SpareStockSummary companyUniqueId={companyUniqueId} projectId={projectId} companyProject={companyProject} />
      ) : (

      <DataTable
        value={rows}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        emptyMessage="No spare stock records found."
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
      >
        <Column header="#" body={(_: any, { rowIndex }: { rowIndex: number }) => rowIndex + 1} style={{ width: "5%" }} />

        {showCol("item_name") && (
          <Column
            header="Item"
            style={{ width: "25%" }}
            body={(row: SpareStock) => `${row.item_code ?? ""} - ${row.item_name ?? ""}`}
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
            style={{ width: "10%" }}
            body={(row: SpareStock) => String(row.received_quantity)}
          />
        )}

        {showCol("unit_price") && (
          <Column
            header="Unit Price"
            style={{ width: "12%" }}
            body={(row: SpareStock) => String(row.unit_price)}
          />
        )}

        {showCol("total_amount") && (
          <Column
            header="Total Amount"
            style={{ width: "12%" }}
            body={(row: SpareStock) => String(row.total_amount ?? "")}
          />
        )}

        {showCol("supplier") && (
          <Column
            header="Supplier"
            style={{ width: "20%" }}
            body={(row: SpareStock) => row.supplier || "-"}
          />
        )}

        {showCol("is_active") && (
          <Column
            header="Status"
            style={{ width: "10%" }}
            body={statusTemplate}
          />
        )}
        {showCol("document") && (
          <Column
            header="Document"
            style={{ width: "10%" }}
            body={(row: SpareStock) => {
              return row.document ? (
                <a
                  href={row.document}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="View purchase document"
                  aria-label="View purchase document"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-600 hover:bg-blue-50 hover:text-blue-800 dark:hover:bg-gray-800"
                >
                  <FileText className="h-5 w-5" />
                </a>
              ) : (
                <span className="text-gray-400 opacity-50">-</span>
              );
            }}
          />
        )}
        <Column header="Actions" body={actions} style={{ width: "12%" }} />
      </DataTable>
      )}
    </div>
  );
}
