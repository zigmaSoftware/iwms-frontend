import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ExpandableDataTable,
  StatCard,
  StatGrid,
  StatusBadge,
  type DetailField,
  type StatusBadgeTone,
} from "@/components/common/kit";
import { AlertTriangle, Layers, Package, PackageX } from "lucide-react";
import { Column } from "primereact/column";
import Swal from "@/lib/notify";
import { adminApi } from "@/helpers/admin/registry";
import { combineFilters, useOptionFilter, type FilterPart } from "@/components/filters/useOptionFilter";
import { FilterBar } from "@/components/common/FilterBar";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { SpareStockSummaryRow, StockStatus } from "./types";

const STOCK_STATUS_META: Record<StockStatus, { label: string; tone: StatusBadgeTone }> = {
  IN_STOCK: { label: "In Stock", tone: "success" },
  LOW_STOCK: { label: "Low Stock", tone: "warning" },
  OUT_OF_STOCK: { label: "Out of Stock", tone: "danger" },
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
  /** the page header's Export slot (moves the Documents menu there) */
  documentsSlot?: HTMLElement | null;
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
export default function SpareStockSummary({ companyUniqueId, projectId, companyProject, documentsSlot }: Props) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<SpareStockSummaryRow[]>([]);
  const [categories, setCategories] = useState<{ value: string; label: string }[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Item name / code search (server-side `?search=` on the summary action).
  const [searchText, setSearchText] = useState("");
  const search = useDebouncedValue(searchText.trim(), 350);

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
          ...(search ? { search } : {}),
        },
      })
      .then((data) => { if (!cancelled) setRows(Array.isArray(data) ? data : []); })
      .catch(() => { if (!cancelled) Swal.fire("Error", "Unable to load stock summary.", "error"); })
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId, categoryFilter.value, stockStatusFilter.value, search, reloadKey]);

  const totals = useMemo(() => ({
    items: rows.length,
    low: rows.filter((r) => r.stock_status === "LOW_STOCK").length,
    out: rows.filter((r) => r.stock_status === "OUT_OF_STOCK").length,
    categories: new Set(rows.map((r) => r.category_id).filter(Boolean)).size,
  }), [rows]);

  const qty = (value: number, row: SpareStockSummaryRow) => `${value}${row.unit ? ` ${row.unit}` : ""}`;

  const movementGroup = t("admin.spare_stock.movement", "Stock movement");
  const detailFields: DetailField<SpareStockSummaryRow>[] = [
    { key: "purchased", label: "Purchased", group: movementGroup, value: (r) => qty(r.purchased, r) },
    { key: "issued", label: "Issued", group: movementGroup, value: (r) => qty(r.issued, r) },
    { key: "returned", label: "Returned", group: movementGroup, value: (r) => qty(r.returned, r) },
    { key: "reorder_level", label: "Reorder Level", group: movementGroup, value: (r) => r.reorder_level },
  ];

  return (
    <div>
      <StatGrid>
        <StatCard index={0} icon={Package} tone="primary" label="Items" value={totals.items} loading={isLoading && rows.length === 0} />
        <StatCard
          index={1}
          icon={AlertTriangle}
          tone="amber"
          label="Low stock"
          value={totals.low}
          loading={isLoading && rows.length === 0}
          trendTone={totals.low > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={2}
          icon={PackageX}
          tone="red"
          label="Out of stock"
          value={totals.out}
          loading={isLoading && rows.length === 0}
          trendTone={totals.out > 0 ? "red" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Layers}
          tone="blue"
          label={t("admin.spare_stock.stat_categories", "Categories")}
          value={totals.categories}
          loading={isLoading && rows.length === 0}
        />
      </StatGrid>

      <ExpandableDataTable<SpareStockSummaryRow>
        value={rows}
        dataKey="item_id"
        paginator
        rows={10}
        rowsPerPageOptions={[10, 25, 50, 100]}
        loading={isLoading}
        emptyMessage="No spare items found."
        header={
          <FilterBar
            searchValue={searchText}
            onSearchChange={setSearchText}
            searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.spare_item") })}
          />
        }
        filterPanel={combineFilters(companyProject, categoryFilter, stockStatusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={documentsSlot}
        onRefresh={() => setReloadKey((key) => key + 1)}
      >
        <Column header={t("common.s_no")} body={(_: SpareStockSummaryRow, { rowIndex }: { rowIndex: number }) => rowIndex + 1} style={{ width: "4.5rem" }} />
        <Column
          field="item_name"
          header="Item Name"
          sortable
          body={(r: SpareStockSummaryRow) => (
            <div className="min-w-0 text-right md:text-left">
              <div className="truncate font-semibold">{r.item_name}</div>
              {r.item_code ? <div className="truncate text-[11.5px] text-gray-500">{r.item_code}</div> : null}
            </div>
          )}
        />
        <Column field="category_name" header="Category" sortable style={{ width: "18%" }} />
        <Column
          field="current_stock"
          header="Current Stock"
          sortable
          style={{ width: "16%" }}
          body={(r: SpareStockSummaryRow) => <span className="font-semibold">{qty(r.current_stock, r)}</span>}
        />
        <Column
          field="stock_status"
          header="Stock Status"
          sortable
          style={{ width: "16%" }}
          body={(r: SpareStockSummaryRow) => {
            const meta = STOCK_STATUS_META[r.stock_status];
            return meta ? (
              <StatusBadge tone={meta.tone} pulse={r.stock_status === "OUT_OF_STOCK"}>{meta.label}</StatusBadge>
            ) : null;
          }}
        />
      </ExpandableDataTable>
    </div>
  );
}
