import { lazy, Suspense, useEffect, useRef, useState } from "react";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

import {
  AddButton,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  type DetailField,
} from "@/components/common/kit";
import { Column } from "primereact/column";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";

import { mainScreenTypeApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";

import type { MainScreenType } from "../shared/admin.types";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const MainScreenTypeForm = lazy(() => import("./mainScreenTypeForm"));

const formatDateTime = (value?: unknown) =>
  typeof value === "string" && value ? new Date(value).toLocaleString() : "";

const SORTABLE_FIELDS = new Set(["type_name"]);

const unwrapRows = (response: unknown): MainScreenType[] => {
  if (Array.isArray(response)) return response as MainScreenType[];
  const results = (response as { results?: unknown } | null)?.results;
  return Array.isArray(results) ? (results as MainScreenType[]) : [];
};

export default function MainScreenTypeList() {
  const { t } = useTranslation();
  const [mainScreenTypes, setMainScreenTypes] = useState<MainScreenType[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const requestIdRef = useRef(0);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);

  const {
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters();

  const { canEdit } = useScreenAccess();
  // Add/Edit drawer. `key` bumps on every open so the form starts fresh, and
  // the form stays mounted after closing so its slide-out can play.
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
    setMainScreenTypes([]);
    try {
      const response = await mainScreenTypeApi.readAllwithPaginated(page, limit, {
        params: {
          ...(search ? { search } : {}),
          ...(status !== "all" ? { is_active: status === "active" } : {}),
          ...(order ? { ordering: order } : {}),
        },
      });
      if (requestId !== requestIdRef.current) return;

      const rows = unwrapRows(response);
      setMainScreenTypes(rows);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? (response as { count: number }).count
          : rows.length,
      );
    } catch {
      if (requestId !== requestIdRef.current) return;
      Swal.fire(t("common.error"), t("common.load_failed"), "error");
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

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

  // Feeds the table's single "Download Excel" button: "All data" is built
  // server-side for the current filters, while "Current page" uses the rows
  // already on screen.
  const onServerExport = (filename: string, sheetName: string) =>
    mainScreenTypeApi.exportToExcel(
      {
        params: {
          ...(searchTerm ? { search: searchTerm } : {}),
          ...(statusValue !== "all" ? { is_active: statusValue === "active" } : {}),
        },
      },
      filename,
      sheetName,
    );

  const indexTemplate = (_: MainScreenType, { rowIndex }: { rowIndex: number }) =>
    rowIndex + 1;

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await mainScreenTypeApi.delete(id, withDeleteReason(reason));
      setMainScreenTypes((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (row: MainScreenType) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const statusTemplate = (row: MainScreenType) => {
    const updateStatus = async (value: boolean) => {
      const id = String(row.unique_id);
      setPendingStatusId(id);

      try {
        await mainScreenTypeApi.update(row.unique_id, { is_active: value });
        setMainScreenTypes((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id ? { ...item, is_active: value } : item
          )
        );
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      } catch {
        Swal.fire(t("common.error"), t("common.update_status_failed"), "error");
      } finally {
        setPendingStatusId(null);
      }
    };

    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || pendingStatusId === String(row.unique_id)}
        onCheckedChange={updateStatus}
      />
    );
  };

  const header = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={onGlobalFilterChange}
      searchPlaceholder={t("common.search_placeholder", {
        item: t("admin.nav.main_screen_type"),
      })}
    />
  );

  const reload = () =>
    loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, statusValue, ordering);

  const detailFields: DetailField<MainScreenType>[] = [
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
    { key: "created_at", label: t("common.created_at", "Created at"), group: t("common.ui_kit.details"), value: (row) => formatDateTime(row.created_at) },
    { key: "updated_at", label: t("common.updated_at", "Updated at"), group: t("common.ui_kit.details"), value: (row) => formatDateTime(row.updated_at) },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.main_screen_type")}
        subtitle={t("common.manage_item_records", {
          item: t("admin.nav.main_screen_type"),
        })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", {
                  item: t("admin.nav.main_screen_type"),
                })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <ExpandableDataTable<MainScreenType>
        filterPanel={combineFilters(statusFilter)}
        onServerExport={onServerExport}
        value={mainScreenTypes}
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
          item: t("admin.nav.main_screen_type"),
        })}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={reload}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />
        <Column
          field="type_name"
          header={t("admin.nav.main_screen_type")}
          sortable={SORTABLE_FIELDS.has("type_name")}
          body={(row: MainScreenType) => <span className="font-semibold">{row.type_name}</span>}
        />
        <Column header={t("common.status")} body={statusTemplate} style={{ width: "7.5rem" }} />
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <MainScreenTypeForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void reload();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
