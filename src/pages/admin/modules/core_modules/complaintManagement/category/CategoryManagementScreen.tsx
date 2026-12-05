/* eslint-disable @typescript-eslint/no-explicit-any */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { AxiosRequestConfig } from "axios";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, CircleSlash, FolderTree, ListTree } from "lucide-react";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { Column } from "primereact/column";
import { FilterBar } from "@/components/common/FilterBar";
import { FilterMatchMode } from "primereact/api";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { complaintCategoryApi, complaintSubcategoryApi } from "@/features/complaintTicketing/api";
import { asArray, errorText, idOf, yesNo } from "../utils";
import { MASTER_CONFIG } from "../masters/masterConfig";
import { useScreenAccess } from "@/contexts/screenPermission";
import {
  AddButton,
  ColumnVisibilityMenu,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  useColumnVisibility,
  type DetailField,
} from "@/components/common/kit";

// Add/Edit open in a slide-over; loaded on first open only.
const MasterForm = lazy(() => import("../masters/MasterForm"));

type DrawerState = {
  open: boolean;
  kind: "category" | "subcategory";
  id: string | null;
  categoryId: string | null;
  key: number;
};

/**
 * "Categories & Subcategories" — merges what used to be two separate
 * sidebar screens into one master-detail page. A Subcategory has no
 * independent identity (it's always scoped to exactly one Category), so
 * browsing them on separate pages meant re-navigating and re-finding the
 * parent category every time. Here, selecting a category shows its
 * subcategories immediately below.
 *
 * The underlying `categories`/`subcategories` routes, list/edit forms, and
 * APIs are unchanged — this screen is the new `categories` `list` component
 * (see `CategoryList.tsx`); `subcategories` stays reachable directly for
 * back-compat and is exactly where "Add/Edit Subcategory" here still
 * navigates to.
 */
export default function CategoryManagementScreen() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const { canAdd } = useScreenAccess();
  // Add/Edit drawer (category or subcategory). `key` bumps on every open so
  // the form starts fresh; it stays mounted after closing so the slide-out plays.
  const [formDrawer, setFormDrawer] = useState<DrawerState>({
    open: false,
    kind: "category",
    id: null,
    categoryId: null,
    key: 0,
  });
  const openFormDrawer = (kind: DrawerState["kind"], id: string | null, categoryId: string | null = null) =>
    setFormDrawer((current) => ({ open: true, kind, id, categoryId, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));
  const [isLoading, setIsLoading] = useState(true);

  const [categories, setCategories] = useState<any[]>([]);
  const [subcategories, setSubcategories] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<any>({
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
  });
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    searchParams.get("selected"),
  );

  const loadAll = useCallback(() =>
    Promise.all([
      complaintCategoryApi.readAll(),
      complaintSubcategoryApi.readAll(),
    ])
      .then(([categoryRes, subcategoryRes]) => {
        setCategories(asArray(categoryRes));
        setSubcategories(asArray(subcategoryRes));
      })
      .catch((err) => Swal.fire("Error", errorText(err, "Unable to load categories"), "error"))
      .finally(() => setIsLoading(false)),
  []);
  const refresh = () => {
    setIsLoading(true);
    return loadAll();
  };

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedCategory = useMemo(
    () => categories.find((item) => item.unique_id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  );

  const [subQuery, setSubQuery] = useState("");
  const scopedSubcategories = useMemo(() => {
    if (!selectedCategoryId) return [];
    const term = subQuery.trim().toLowerCase();
    return subcategories.filter(
      (item) =>
        idOf(item.category_id) === selectedCategoryId &&
        (!term ||
          [item.subcategory_code, item.subcategory_name, item.default_priority_code]
            .some((value) => String(value ?? "").toLowerCase().includes(term))),
    );
  }, [subcategories, selectedCategoryId, subQuery]);

  const editCategory = (row: any) => openFormDrawer("category", String(row.unique_id));
  const editSubcategory = (row: any) => openFormDrawer("subcategory", String(row.unique_id));
  const addSubcategory = () => {
    if (!selectedCategoryId) return;
    openFormDrawer("subcategory", null, selectedCategoryId);
  };

  const deleteRecord = async (api: { delete: (id: string, config?: AxiosRequestConfig) => Promise<void> }, id: string) => {
    const reason = await confirmDeleteWithReason({
      title: "Are you sure?",
      text: "This record will be permanently deleted!",
    });
    if (reason === null) return false;

    try {
      await api.delete(id, withDeleteReason(reason));
      Swal.fire({
        icon: "success",
        title: "Deleted successfully!",
        timer: 1500,
        showConfirmButton: false,
      });
      return true;
    } catch (error) {
      Swal.fire("Error", errorText(error, "Unable to delete record"), "error");
      return false;
    }
  };

  const deleteCategory = async (row: any) => {
    const ok = await deleteRecord(complaintCategoryApi, row.unique_id);
    if (ok) {
      setCategories((current) => current.filter((item) => item.unique_id !== row.unique_id));
      if (selectedCategoryId === row.unique_id) setSelectedCategoryId(null);
    }
  };

  const deleteSubcategory = async (row: any) => {
    const ok = await deleteRecord(complaintSubcategoryApi, row.unique_id);
    if (ok) {
      setSubcategories((current) => current.filter((item) => item.unique_id !== row.unique_id));
    }
  };

  const columnState = useColumnVisibility(
    "complaint_categories",
    useMemo(
      () => [
        { key: "module_name", label: t("admin.complaint.master.col_module", "Module") },
        { key: "default_priority_code", label: t("admin.complaint.master.col_default_priority", "Default Priority"), defaultVisible: false },
        { key: "default_department_name", label: t("admin.complaint.master.col_default_department", "Default Department"), defaultVisible: false },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const activeBadge = (row: any) =>
    row.is_active !== false ? (
      <StatusBadge tone="success">{t("common.active")}</StatusBadge>
    ) : (
      <StatusBadge tone="neutral">{t("common.inactive")}</StatusBadge>
    );

  const detailGroup = t("common.ui_kit.details");
  const categoryDetailFields: DetailField<any>[] = [
    ...MASTER_CONFIG.category.columns
      .filter((column) => column.field in { module_name: 1, default_priority_code: 1, default_department_name: 1 })
      .map((column) => ({
        key: column.field,
        label: column.header,
        group: detailGroup,
        value: (row: any) => row[column.field],
        hidden: columnState.isVisible(column.field),
      })),
    { key: "requires_location", label: t("admin.complaint.master.requires_location", "Requires location"), group: detailGroup, value: (row) => yesNo(row.requires_location) },
    { key: "requires_media", label: t("admin.complaint.master.requires_media", "Requires media"), group: detailGroup, value: (row) => yesNo(row.requires_media) },
    {
      key: "subcategories",
      label: t("admin.complaint.category.subcategory_count", "Subcategories"),
      group: detailGroup,
      value: (row) => String(subcategories.filter((item) => idOf(item.category_id) === row.unique_id).length),
    },
    { key: "description", label: t("common.description"), group: detailGroup, full: true, value: (row) => row.description },
  ];

  const activeCategories = categories.filter((row) => row.is_active !== false).length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.complaint.category.title", "Categories & Subcategories")}
        subtitle={t("admin.complaint.master.subtitle", "Complaint ticketing setup")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            {canAdd && (
              <AddButton
                label={t("admin.complaint.category.add_category", "Add Category")}
                onClick={() => openFormDrawer("category", null)}
              />
            )}
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={FolderTree}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.complaint.category.categories", "Categories")}`}
          value={categories.length}
          loading={isLoading && categories.length === 0}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeCategories}
          loading={isLoading && categories.length === 0}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={categories.length - activeCategories}
          loading={isLoading && categories.length === 0}
          trendTone={categories.length - activeCategories > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={ListTree}
          tone="blue"
          label={t("admin.complaint.category.subcategory_count", "Subcategories")}
          value={subcategories.length}
          loading={isLoading && subcategories.length === 0}
        />
      </StatGrid>

      <ExpandableDataTable<any>
        value={categories}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        filters={filters}
        onFilter={(event: any) => setFilters(event.filters)}
        globalFilterFields={MASTER_CONFIG.category.searchFields}
        selectionMode="single"
        selection={selectedCategory}
        onSelectionChange={(event: any) => setSelectedCategoryId(event.value?.unique_id ?? null)}
        header={
          <FilterBar
            searchValue={query}
            onSearchChange={(value) => {
              setQuery(value);
              setFilters((prev: any) => ({ ...prev, global: { ...prev.global, value } }));
            }}
            searchPlaceholder={t("common.search_placeholder")}
          />
        }
        loading={isLoading}
        emptyMessage={t("admin.complaint.category.empty", "No categories found")}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        detailFields={categoryDetailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={async () => {
          await refresh();
        }}
      >
        <Column header={t("common.s_no")} body={(_, options) => options.rowIndex + 1} style={{ width: "4.5rem" }} />
        {MASTER_CONFIG.category.columns
          .filter((column) => !(column.field in { module_name: 1, default_priority_code: 1, default_department_name: 1 }) || columnState.isVisible(column.field))
          .map((column) => (
            <Column
              key={column.field}
              field={column.field}
              header={column.header}
              sortable={column.sortable}
              body={column.field === "category_name" ? (row: any) => <span className="font-semibold">{row.category_name}</span> : undefined}
            />
          ))}
        <Column header={t("common.status")} body={activeBadge} style={{ width: "7.5rem" }} />
        <Column
          header={t("common.actions")}
          body={(row) => (
            <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
              <ActionMenu
                onEdit={() => editCategory(row)}
                onDelete={() => void deleteCategory(row)}
              />
            </div>
          )}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      <div className="mt-6 sm:mt-8">
        <PageHeader
          className="sm:mb-4"
          title={
            <span className="text-lg">
              {selectedCategory
                ? t("admin.complaint.category.subcategories_of", {
                    defaultValue: 'Subcategories of "{{name}}"',
                    name: selectedCategory.category_name,
                  })
                : t("admin.complaint.category.subcategory_count", "Subcategories")}
            </span>
          }
          subtitle={
            selectedCategory
              ? undefined
              : t("admin.complaint.category.select_hint", "Select a category above to manage its subcategories.")
          }
          actions={
            selectedCategory && canAdd ? (
              <AddButton
                label={t("admin.complaint.category.add_subcategory", "Add Subcategory")}
                onClick={addSubcategory}
              />
            ) : undefined
          }
        />

        {selectedCategory && (
          <ExpandableDataTable<any>
            value={scopedSubcategories}
            header={
              <FilterBar
                searchValue={subQuery}
                onSearchChange={setSubQuery}
                searchPlaceholder={t("common.search_placeholder")}
              />
            }
            dataKey="unique_id"
            paginator
            rows={10}
            emptyMessage={t("admin.complaint.category.empty_subcategories", "No subcategories found for this category")}
            stripedRows
            showGridlines
            className="p-datatable-sm"
          >
            <Column header={t("common.s_no")} body={(_, options) => options.rowIndex + 1} style={{ width: "4.5rem" }} />
            <Column field="subcategory_code" header="Code" sortable />
            <Column
              field="subcategory_name"
              header="Subcategory"
              sortable
              body={(row) => <span className="font-semibold">{row.subcategory_name}</span>}
            />
            <Column field="default_priority_code" header="Default Priority" />
            <Column header={t("common.status")} body={activeBadge} style={{ width: "7.5rem" }} />
            <Column
              header={t("common.actions")}
              body={(row) => (
                <div className="flex justify-center">
                  <ActionMenu
                    onEdit={() => editSubcategory(row)}
                    onDelete={() => void deleteSubcategory(row)}
                  />
                </div>
              )}
              style={{ width: "6.5rem", textAlign: "center" }}
            />
          </ExpandableDataTable>
        )}
      </div>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <MasterForm
            key={formDrawer.key}
            kind={formDrawer.kind}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCategoryId={formDrawer.categoryId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void refresh();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
