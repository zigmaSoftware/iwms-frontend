import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

import {
  AddButton,
  ColumnVisibilityMenu,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  useColumnVisibility,
  type DetailField,
} from "@/components/common/kit";
import { Column } from "primereact/column";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { mainScreenApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters, useOptionFilter } from "@/components/filters/useOptionFilter";
import { filterRowsForExport } from "@/utils/adminListExport";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

import type { MainScreen } from "../shared/admin.types"; // Correct import

// Add/Edit open in a slide-over; loaded on first open only.
const MainScreenForm = lazy(() => import("./mainScreenForm"));

const MAIN_SCREEN_SEARCH_FIELDS = [
  "mainscreen_name",
  "mainscreentype_name",
  "icon_name",
  "description",
];

const toRecordList = (value: unknown): MainScreen[] => {
  if (Array.isArray(value)) return value as MainScreen[];
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.results)) return record.results as MainScreen[];
    if (Array.isArray(record.data)) return record.data as MainScreen[];
  }
  return [];
};

export default function MainScreenList() {
  const { t } = useTranslation();
  const [records, setRecords] = useState<MainScreen[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const {
    filters,
    onFilter,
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

  // Main screen type: a dropdown over the types present in the loaded list
  // (the list is loaded whole, so this filters client-side).
  const typeOptions = useMemo(() => {
    const seen = new Map<string, string>();
    records.forEach((row) => {
      if (row.mainscreentype_id && !seen.has(String(row.mainscreentype_id))) {
        seen.set(String(row.mainscreentype_id), row.mainscreentype_name || String(row.mainscreentype_id));
      }
    });
    return [...seen.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [records]);
  const typeFilter = useOptionFilter({
    param: "mainscreentype_id",
    label: t("admin.nav.main_screen_type"),
    options: typeOptions,
    allLabel: t("common.all"),
  });
  const visibleRecords = useMemo(
    () =>
      typeFilter.value
        ? records.filter((row) => String(row.mainscreentype_id) === typeFilter.value)
        : records,
    [records, typeFilter.value],
  );

  const loadRecords = async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const response = await mainScreenApi.readAll();
      if (requestId !== requestIdRef.current) return;
      setRecords(toRecordList(response));
    } catch {
      if (requestId !== requestIdRef.current) return;
      Swal.fire(t("common.error"), t("common.load_failed"), "error");
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------
      STATUS SWITCH
  ------------------------------ */
  const statusTemplate = (row: MainScreen) => {
    const updateStatus = async (value: boolean) => {
      setUpdatingStatusId(row.unique_id);
      try {
        await mainScreenApi.update(row.unique_id, {
          mainscreen_name: row.mainscreen_name,
          mainscreentype_id: row.mainscreentype_id,
          icon_name: row.icon_name,
          order_no: row.order_no,
          description: row.description,
          is_active: value,
        });
        setRecords((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id
              ? { ...item, is_active: value }
              : item
          )
        );
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      } catch {
        Swal.fire(t("common.error"), t("common.update_status_failed"), "error");
      } finally {
        setUpdatingStatusId(null);
      }
    };

    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || updatingStatusId === row.unique_id}
        onCheckedChange={updateStatus}
      />
    );
  };

  /* ------------------------------
      ACTION BUTTONS
  ------------------------------ */
  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await mainScreenApi.delete(id, withDeleteReason(reason));
      setRecords((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (row: MainScreen) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  /* ------------------------------
      Table Header
  ------------------------------ */
  const header = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={onGlobalFilterChange}
      searchPlaceholder={t("common.search_placeholder")}
    />
  );

  const exportRows = useMemo(
    () => filterRowsForExport(visibleRecords, MAIN_SCREEN_SEARCH_FIELDS, globalFilterValue, statusValue),
    [visibleRecords, globalFilterValue, statusValue],
  );

  const columnState = useColumnVisibility(
    "main-screens",
    useMemo(
      () => [
        { key: "mainscreen_name", label: t("admin.nav.main_screen"), locked: true },
        { key: "mainscreentype_name", label: t("admin.nav.main_screen_type") },
        { key: "order_no", label: t("common.order_no") },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );

  const detailFields: DetailField<MainScreen>[] = [
    { key: "type", label: t("admin.nav.main_screen_type"), group: t("common.ui_kit.details"), value: (row) => row.mainscreentype_name, hidden: columnState.isVisible("mainscreentype_name") },
    { key: "order", label: t("common.order_no"), group: t("common.ui_kit.details"), value: (row) => (row.order_no == null ? "" : String(row.order_no)), hidden: columnState.isVisible("order_no") },
    { key: "icon", label: t("common.icon_name"), group: t("common.ui_kit.details"), value: (row) => row.icon_name },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
    { key: "description", label: t("common.description"), group: t("common.ui_kit.details"), value: (row) => row.description, full: true },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.main_screen")}
        subtitle={t("common.manage_item_records", {
          item: t("admin.nav.main_screen"),
        })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.main_screen") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <ExpandableDataTable<MainScreen>
        filterPanel={combineFilters(typeFilter, statusFilter)}
        value={visibleRecords}
        exportRows={exportRows}
        dataKey="unique_id"
        paginator
        rows={10}
        loading={isLoading}
        filters={filters}
        onFilter={onFilter}
        rowsPerPageOptions={[5, 10, 25, 50]}
        globalFilterFields={MAIN_SCREEN_SEARCH_FIELDS}
        header={header}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.main_screen"),
        })}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={loadRecords}
      >
        <Column
          header={t("common.s_no")}
          body={(_, { rowIndex }) => rowIndex + 1}
          style={{ width: "4.5rem" }}
        />
        <Column
          field="mainscreen_name"
          header={t("common.item_name", { item: t("admin.nav.main_screen") })}
          sortable
          body={(row: MainScreen) => <span className="font-semibold">{row.mainscreen_name}</span>}
        />
        {columnState.isVisible("mainscreentype_name") && (
          <Column
            field="mainscreentype_name"
            header={t("admin.nav.main_screen_type")}
            sortable
          />
        )}
        {columnState.isVisible("order_no") && (
          <Column
            field="order_no"
            header={t("common.order_no")}
            sortable
            style={{ width: "7rem" }}
          />
        )}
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
          <MainScreenForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadRecords();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
