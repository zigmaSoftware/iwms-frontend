import { useEffect, useMemo, useState } from "react";
import { DataTable } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";
import Swal from "@/lib/notify";
import { adminApi } from "@/helpers/admin/registry";
import { combineFilters, useOptionFilter, type FilterPart } from "@/components/filters/useOptionFilter";
import type { SpareStockSummaryRow, StockStatus } from "./types";

const STOCK_STATUS_META: Record<StockStatus, { label: string; className: string }> = {
  IN_STOCK: { label: "In Stock", className: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200" },
  LOW_STOCK: { label: "Low Stock", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  OUT_OF_STOCK: { label: "Out of Stock", className: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200" },
};

const STOCK_STATUS_OPTIONS = (Object.keys(STOCK_STATUS_META) as StockStatus[]).map((value) => ({
  value,
  label: STOCK_STATUS_META[value].label,
}));

type Props = {
  companyUniqueId: string;
  projectId: string;
  /** the page's company/project filter, so both tabs share one selection */
  companyProject: FilterPart;
};

/** Company/project are optional ("All"); the server still scopes to what the user may see. */
const scopeParams = (companyId: string, projectId: string) => ({
  ...(companyId ? { company_id: companyId } : {}),
  ...(projectId ? { project_id: projectId } : {}),
});

/**
 * Current stock per spare item. Balance = purchased + returned - issued,
 * computed on the server from active purchase and issue/return records.
 */
export default function SpareStockSummary({ companyUniqueId, projectId, companyProject }: Props) {
  const [rows, setRows] = useState<SpareStockSummaryRow[]>([]);
  const [categories, setCategories] = useState<{ value: string; label: string }[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const categoryFilter = useOptionFilter({ param: "category_id", label: "Category", options: categories });
  const stockStatusFilter = useOptionFilter({ param: "stock_status", label: "Stock Status", options: STOCK_STATUS_OPTIONS });

  useEffect(() => {
    let cancelled = false;
    adminApi.spareCategories.readAll({ params: scopeParams(companyUniqueId, projectId) })
      .then((res: any) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setCategories(list.map((c: any) => ({ value: c.unique_id, label: c.category_name })));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    adminApi.spareStocks
      .action<SpareStockSummaryRow[]>("summary", undefined, {
        params: {
          ...scopeParams(companyUniqueId, projectId),
          ...categoryFilter.applied,
          ...stockStatusFilter.applied,
        },
      })
      .then((data) => { if (!cancelled) setRows(Array.isArray(data) ? data : []); })
      .catch(() => { if (!cancelled) Swal.fire("Error", "Unable to load stock summary.", "error"); })
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId, categoryFilter.value, stockStatusFilter.value]);

  const totals = useMemo(() => ({
    items: rows.length,
    low: rows.filter((r) => r.stock_status === "LOW_STOCK").length,
    out: rows.filter((r) => r.stock_status === "OUT_OF_STOCK").length,
  }), [rows]);

  const qty = (value: number, row: SpareStockSummaryRow) => `${value}${row.unit ? ` ${row.unit}` : ""}`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryTile label="Items" value={totals.items} />
        <SummaryTile label="Low stock" value={totals.low} tone="text-amber-600" />
        <SummaryTile label="Out of stock" value={totals.out} tone="text-red-600" />
      </div>

      <DataTable
        value={rows}
        dataKey="item_id"
        paginator
        rows={10}
        rowsPerPageOptions={[10, 25, 50, 100]}
        loading={isLoading}
        emptyMessage="No spare items found."
        filterPanel={combineFilters(companyProject, categoryFilter, stockStatusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
      >
        <Column header="#" body={(_: any, { rowIndex }: { rowIndex: number }) => rowIndex + 1} style={{ width: "4%" }} />
        <Column field="item_code" header="Item Code" sortable />
        <Column field="item_name" header="Item Name" sortable />
        <Column field="category_name" header="Category" sortable />
        <Column field="purchased" header="Purchased" sortable body={(r: SpareStockSummaryRow) => qty(r.purchased, r)} />
        <Column field="issued" header="Issued" sortable body={(r: SpareStockSummaryRow) => qty(r.issued, r)} />
        <Column field="returned" header="Returned" sortable body={(r: SpareStockSummaryRow) => qty(r.returned, r)} />
        <Column
          field="current_stock"
          header="Current Stock"
          sortable
          body={(r: SpareStockSummaryRow) => <span className="font-semibold">{qty(r.current_stock, r)}</span>}
        />
        <Column field="reorder_level" header="Reorder Level" sortable />
        <Column
          field="stock_status"
          header="Stock Status"
          sortable
          body={(r: SpareStockSummaryRow) => {
            const meta = STOCK_STATUS_META[r.stock_status];
            return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.className}`}>{meta.label}</span>;
          }}
        />
      </DataTable>
    </div>
  );
}

function SummaryTile({ label, value, tone = "text-gray-800 dark:text-gray-100" }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-900">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-2xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}
