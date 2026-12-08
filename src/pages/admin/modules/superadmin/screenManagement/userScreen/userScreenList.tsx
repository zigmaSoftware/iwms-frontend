import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { userScreenApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters, useOptionFilter } from "@/components/filters/useOptionFilter";
import { filterRowsForExport } from "@/utils/adminListExport";

import type { UserScreen } from "../shared/admin.types";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const UserScreenForm = lazy(() => import("./userScreenForm"));

const USER_SCREEN_SEARCH_FIELDS = ["userscreen_name", "mainscreen_name", "folder_name"];

export default function UserScreenList() {
  const { t } = useTranslation();
  const [screens, setScreens] = useState<UserScreen[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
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

  // Stale responses (unmount, or a newer reload) are dropped by request id.
  const loadScreens = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const data = await userScreenApi.readAll();
      if (requestId !== requestIdRef.current) return;
      setScreens(data as UserScreen[]);
    } catch {
      if (requestId !== requestIdRef.current) return;
      Swal.fire(t("common.error"), t("common.load_failed"), "error");
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadScreens();
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadScreens]);

  // Main screen: a dropdown over the main screens present in the loaded list
  // (the list is loaded whole, so this filters client-side).
  const mainScreenOptions = useMemo(() => {
    const seen = new Map<string, string>();
    screens.forEach((row) => {
      if (row.mainscreen_id && !seen.has(String(row.mainscreen_id))) {
        seen.set(String(row.mainscreen_id), row.mainscreen_name || String(row.mainscreen_id));
      }
    });
    return [...seen.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [screens]);
  const mainScreenFilter = useOptionFilter({
    param: "mainscreen_id",
    label: t("admin.nav.main_screen"),
    options: mainScreenOptions,
    allLabel: t("common.all"),
  });
  const visibleScreens = useMemo(
    () =>
      mainScreenFilter.value
        ? screens.filter((row) => String(row.mainscreen_id) === mainScreenFilter.value)
        : screens,
    [screens, mainScreenFilter.value],
  );

  const indexTemplate = (_: UserScreen, { rowIndex }: { rowIndex: number }) =>
    rowIndex + 1;

  const statusTemplate = (row: UserScreen) => {
    const updateStatus = async (value: boolean) => {
      const id = String(row.unique_id);
      setPendingStatusId(id);

      try {
        await userScreenApi.update(row.unique_id, { is_active: value });
        setScreens((current) =>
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

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await userScreenApi.delete(id, withDeleteReason(reason));
      setScreens((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (row: UserScreen) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const header = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={onGlobalFilterChange}
      searchPlaceholder={t("common.search_placeholder", {
        item: t("admin.nav.user_screen"),
      })}
    />
  );

  const exportRows = useMemo(
    () => filterRowsForExport(visibleScreens, USER_SCREEN_SEARCH_FIELDS, globalFilterValue, statusValue),
    [visibleScreens, globalFilterValue, statusValue],
  );

  const columnState = useColumnVisibility(
    "user-screens",
    useMemo(
      () => [
        { key: "userscreen_name", label: t("admin.nav.user_screen"), locked: true },
        { key: "mainscreen_name", label: t("admin.nav.main_screen") },
        { key: "folder_name", label: t("common.folder") },
        { key: "order_no", label: t("common.order"), defaultVisible: false },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );

  const detailFields: DetailField<UserScreen>[] = [
    { key: "main_screen", label: t("admin.nav.main_screen"), group: t("common.ui_kit.details"), value: (row) => row.mainscreen_name, hidden: columnState.isVisible("mainscreen_name") },
    { key: "folder", label: t("common.folder"), group: t("common.ui_kit.details"), value: (row) => row.folder_name, hidden: columnState.isVisible("folder_name") },
    { key: "order", label: t("common.order"), group: t("common.ui_kit.details"), value: (row) => (row.order_no == null ? "" : String(row.order_no)), hidden: columnState.isVisible("order_no") },
    { key: "icon", label: t("common.icon"), group: t("common.ui_kit.details"), value: (row) => row.icon_name },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
    { key: "description", label: t("common.description"), group: t("common.ui_kit.details"), value: (row) => (typeof row.description === "string" ? row.description : ""), full: true },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.user_screen")}
        subtitle={t("common.manage_item_records", {
          item: t("admin.nav.user_screen"),
        })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", {
                  item: t("admin.nav.user_screen"),
                })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <ExpandableDataTable<UserScreen>
        filterPanel={combineFilters(mainScreenFilter, statusFilter)}
        value={visibleScreens}
        exportRows={exportRows}
        dataKey="unique_id"
        paginator
        rows={10}
        loading={isLoading}
        filters={filters}
        onFilter={onFilter}
        globalFilterFields={USER_SCREEN_SEARCH_FIELDS}
        rowsPerPageOptions={[5, 10, 25, 50]}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        header={header}
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.user_screen"),
        })}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={loadScreens}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />
        <Column
          field="userscreen_name"
          header={t("admin.nav.user_screen")}
          sortable
          body={(row: UserScreen) => <span className="font-semibold">{row.userscreen_name}</span>}
        />
        {columnState.isVisible("mainscreen_name") && (
          <Column
            field="mainscreen_name"
            header={t("admin.nav.main_screen")}
            sortable
          />
        )}
        {columnState.isVisible("folder_name") && (
          <Column
            field="folder_name"
            header={t("common.folder")}
            sortable
          />
        )}
        {columnState.isVisible("order_no") && (
          <Column
            field="order_no"
            header={t("common.order")}
            sortable
            style={{ width: "6rem" }}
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
          <UserScreenForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadScreens();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
