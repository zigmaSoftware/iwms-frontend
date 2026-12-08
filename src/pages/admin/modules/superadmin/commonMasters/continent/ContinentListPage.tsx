import { lazy, Suspense, useEffect, useState } from "react";

import {
  AddButton,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid, ExpandableDataTable
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, Globe2 } from "lucide-react";
import { getLatestServerListMetadata } from "@/helpers/admin/serverListMode";
import { Switch } from "@/components/ui/switch";
import { adminApi } from "@/helpers/admin/registry";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { useTranslation } from "react-i18next";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";
import type { ContinentRecord } from "./types";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const ContinentForm = lazy(() => import("./ContinentForm"));

const CONTINENT_COLUMN_FIELDS: Record<string, string[]> = {
  name: ["name"],
  is_active: ["is_active"],
};

const extractErrorMessage = (error: unknown, fallback: string) => {
  const data = (error as { response?: { data?: unknown } }).response?.data;

  if (typeof data === "string") {
    return data;
  }

  if (Array.isArray(data)) {
    return data.join(", ");
  }

  if (data && typeof data === "object") {
    return Object.entries(data as Record<string, unknown>)
      .map(
        ([key, value]) =>
          `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`,
      )
      .join("\n");
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
};

export default function ContinentList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [continents, setContinents] = useState<ContinentRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
    },
  });
  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "masters",
    "continents",
    CONTINENT_COLUMN_FIELDS,
  );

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

  // Rows of the page the table is showing. On a server-paginated route the
  // table fetches pages itself; transformServerRows reports each one here so
  // the "on this page" stats follow it.
  const [pageRows, setPageRows] = useState<ContinentRecord[] | null>(null);

  const loadContinents = async () => {
    setIsLoading(true);
    try {
      const response = await adminApi.continents.readAll();
      setContinents(Array.isArray(response) ? response : []);
      setPageRows(null);
    } catch (error) {
      Swal.fire(
        t("common.error"),
        extractErrorMessage(error, t("common.fetch_failed")),
        "error",
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadContinents();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const getFilteredExportRows = (): ContinentRecord[] => {
    const search = globalFilterValue.trim().toLowerCase();
    return continents.filter((row) => {
      if (statusValue !== "all") {
        const wantActive = statusValue === "active";
        if (Boolean(row.is_active) !== wantActive) return false;
      }
      if (!search) return true;
      return String(row.name ?? "")
        .toLowerCase()
        .includes(search);
    });
  };

  const updateStatus = async (continent: ContinentRecord, checked: boolean) => {
    const continentId = String(continent.unique_id);

    setPendingStatusId(continentId);

    try {
      await adminApi.continents.update(
        continent.unique_id,
        filterPayload({ is_active: checked }),
      );
      setContinents((current) =>
        current.map((row) =>
          row.unique_id === continent.unique_id
            ? { ...row, is_active: checked }
            : row,
        ),
      );
      setPageRows((current) =>
        current?.map((row) =>
          row.unique_id === continent.unique_id ? { ...row, is_active: checked } : row,
        ) ?? null,
      );
      Swal.fire({
        icon: "success",
        title: t("common.updated_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire(
        t("common.error"),
        extractErrorMessage(error, t("common.update_status_failed")),
        "error",
      );
    } finally {
      setPendingStatusId(null);
    }
  };

  const statusBodyTemplate = (row: ContinentRecord) => {
    const continentId = String(row.unique_id);

    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || pendingStatusId === continentId}
        onCheckedChange={(checked) => {
          void updateStatus(row, checked);
        }}
      />
    );
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await adminApi.continents.delete(id, withDeleteReason(reason));
      setContinents((current) => current.filter((item) => item.unique_id !== id));
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire(
        t("common.error"),
        extractErrorMessage(error, t("common.delete_failed")),
        "error",
      );
    }
  };

  const actionBodyTemplate = (row: ContinentRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(String(row.unique_id))}
        onDelete={() => void handleDelete(String(row.unique_id))}
      />
    </div>
  );

  const indexTemplate = (_: ContinentRecord, options: { rowIndex: number }) =>
    options.rowIndex + 1;

  const statRows = pageRows ?? continents;
  const activeOnPage = statRows.filter((row) => row.is_active).length;
  const totalContinents =
    getLatestServerListMetadata(adminApi.continents)?.count ?? continents.length;
  const statsLoading = isLoading && continents.length === 0;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.continent")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.continent") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.continent") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid className="xl:grid-cols-3">
        <StatCard
          index={0}
          icon={Globe2}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.continent")}`}
          value={totalContinents}
          loading={statsLoading}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeOnPage}
          loading={statsLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={statRows.length - activeOnPage}
          loading={statsLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={statRows.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<ContinentRecord>
        fitWidth
        paginatorTemplate="CurrentPageReport RowsPerPageDropdown FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink"
        filterPanel={combineFilters(statusFilter)}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.continent"),
            })}
          />
        }
        loadExportRows={async () => getFilteredExportRows()}
        value={continents}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading && continents.length === 0}
        filters={filters}
        onFilter={onFilter}
        globalFilterFields={["name"]}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("common.no_items_found", { item: t("admin.nav.continent") })}
        documentsSlot={exportSlot}
        transformServerRows={(rows) => {
          setPageRows(rows as ContinentRecord[]);
          return rows;
        }}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        {showCol("name") && (
          <Column
            field="name"
            header={t("common.item_name", { item: t("admin.nav.continent") })}
            body={(record: ContinentRecord) => <span className="font-semibold">{record.name}</span>}
            sortable
          />
        )}

        {showCol("is_active") && (
          <Column
            header={t("common.status")}
            body={statusBodyTemplate}
            style={{ width: "7.5rem" }}
          />
        )}

        <Column
          header={t("common.actions")}
          body={actionBodyTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <ContinentForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadContinents();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
