import { lazy, Suspense, useEffect, useRef, useState } from "react";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

import {
  AddButton,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid, ExpandableDataTable
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, UserCog } from "lucide-react";
import { Column } from "primereact/column";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";

import type { UserType } from "../../screenManagement/shared/admin.types";

import { userTypeApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const UserTypeForm = lazy(() => import("./user-typeForm"));

const SORTABLE_FIELDS = new Set(["name"]);

const toRecordList = (value: unknown): UserType[] => {
  if (Array.isArray(value)) return value as UserType[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: UserType[] }).results;
  }
  return [];
};

export default function UserTypePage() {
  const { t } = useTranslation();
  const [userTypes, setUserTypes] = useState<UserType[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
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

  const ordering = sortField && SORTABLE_FIELDS.has(sortField)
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
    setUserTypes([]);
    try {
      const response = await userTypeApi.readAllwithPaginated(page, limit, {
        params: {
          ...(search ? { search } : {}),
          ...(status !== "all" ? { is_active: status === "active" } : {}),
          ...(order ? { ordering: order } : {}),
        },
      });
      if (requestId !== requestIdRef.current) return;

      const rows = toRecordList(response);
      setUserTypes(rows);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? (response as { count: number }).count
          : rows.length,
      );
    } catch {
      if (requestId !== requestIdRef.current) return;
      Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  const reloadCurrentPage = () =>
    loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, statusValue, ordering);

  useEffect(() => {
    void loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, statusValue, ordering);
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

  const indexTemplate = (_: UserType, { rowIndex }: { rowIndex: number }) =>
    rowIndex + 1;

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await userTypeApi.delete(id, withDeleteReason(reason));
      setUserTypes((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (row: UserType) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const updateStatus = async (row: UserType, checked: boolean) => {
    const id = String(row.unique_id);
    setPendingStatusId(id);
    setIsUpdating(true);

    try {
      await userTypeApi.update(row.unique_id, { is_active: checked });
      setUserTypes((current) =>
        current.map((item) =>
          item.unique_id === row.unique_id ? { ...item, is_active: checked } : item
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

  const statusTemplate = (row: UserType) => {
    const id = String(row.unique_id);
    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || (isUpdating && pendingStatusId === id)}
        onCheckedChange={(checked) => void updateStatus(row, checked)}
      />
    );
  };

  // Feeds the table's single "Download Excel" button: "All data" is built
  // server-side for the current filters, while "Current page" uses the rows
  // already on screen.
  const onServerExport = (filename: string, sheetName: string) =>
    userTypeApi.exportToExcel(
      {
        params: {
          ...(searchTerm ? { search: searchTerm } : {}),
          ...(statusValue !== "all" ? { is_active: statusValue === "active" } : {}),
        },
      },
      filename,
      sheetName,
    );

  const header = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={onGlobalFilterChange}
      searchPlaceholder={t("common.search_placeholder", {
        item: t("admin.nav.user_type"),
      })}
    />
  );

  const activeOnPage = userTypes.filter((row) => row.is_active).length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.user_type")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.user_type") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.user_type") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid className="xl:grid-cols-3">
        <StatCard
          index={0}
          icon={UserCog}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.user_type")}`}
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
          value={userTypes.length - activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={userTypes.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      {/* Name + status only, so there's nothing for an expand panel: plain
          table with the modern toolbar. */}
      <ExpandableDataTable<UserType>
        fitWidth
        paginatorTemplate="CurrentPageReport RowsPerPageDropdown FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink"
        filterPanel={combineFilters(statusFilter)}
        onServerExport={onServerExport}
        value={userTypes}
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
        loading={isLoading}
        rowsPerPageOptions={[5, 10, 25, 50]}
        header={header}
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.user_type"),
        })}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        documentsSlot={exportSlot}
        onRefresh={() => reloadCurrentPage()}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />
        <Column
          field="name"
          header={t("admin.nav.user_type")}
          sortable={SORTABLE_FIELDS.has("name")}
          body={(row: UserType) => <span className="font-semibold">{row.name}</span>}
        />
        <Column
          header={t("common.status")}
          body={statusTemplate}
          style={{ width: "7.5rem" }}
        />
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <UserTypeForm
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
