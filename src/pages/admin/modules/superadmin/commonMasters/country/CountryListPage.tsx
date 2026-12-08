import type { CountryRecord, ErrorWithResponse } from "./types";

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

import {
  AddButton,
  ColumnVisibilityMenu,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  useColumnVisibility,
  type DetailField,
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, Flag, Globe2 } from "lucide-react";
import { Column } from "primereact/column";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { countryApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const CountryForm = lazy(() => import("./CountryForm"));

const COUNTRY_COLUMN_FIELDS: Record<string, string[]> = {
  continent_name: ["continent_id"],
  name: ["name"],
  currency: ["currency"],
  mob_code: ["mob_code"],
  is_active: ["is_active"],
};

const SORTABLE_FIELDS = new Set(["name"]);

const unwrapRows = (response: unknown): CountryRecord[] => {
  if (Array.isArray(response)) return response as CountryRecord[];
  const results = (response as { results?: unknown } | null)?.results;
  return Array.isArray(results) ? (results as CountryRecord[]) : [];
};

const extractErrorMessage = (error: unknown, fallback: string) => {
  const data = (error as ErrorWithResponse).response?.data;

  if (typeof data === "string") return data;
  if (Array.isArray(data)) return data.join(", ");

  if (data && typeof data === "object") {
    return Object.entries(data as Record<string, unknown>)
      .map(
        ([key, value]) =>
          `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`,
      )
      .join("\n");
  }

  if (error instanceof Error && error.message) return error.message;

  return fallback;
};

export default function CountryList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();

  const [countries, setCountries] = useState<CountryRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const requestIdRef = useRef(0);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "masters",
    "countries",
    COUNTRY_COLUMN_FIELDS,
  );

  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);

  const {
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters();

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

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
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
    setCountries([]);
    try {
      const response = await countryApi.readAllwithPaginated(page, limit, {
        params: {
          ...(search ? { search } : {}),
          ...(status !== "all" ? { is_active: status === "active" } : {}),
          ...(order ? { ordering: order } : {}),
        },
      });
      if (requestId !== requestIdRef.current) return;

      const rows = unwrapRows(response);
      setCountries(rows);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? (response as { count?: number }).count!
          : rows.length,
      );
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      Swal.fire(
        t("common.error"),
        extractErrorMessage(error, t("common.fetch_failed")),
        "error",
      );
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  const reloadCurrentPage = () =>
    loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, statusValue, ordering);

  useEffect(() => {
    void loadRows(
      first / rowsPerPage + 1,
      rowsPerPage,
      searchTerm,
      statusValue,
      ordering,
    );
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
    countryApi.exportToExcel(
      {
        params: {
          ...(searchTerm ? { search: searchTerm } : {}),
          ...(statusValue !== "all"
            ? { is_active: statusValue === "active" }
            : {}),
        },
      },
      filename,
      sheetName,
    );

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  const updateStatus = async (row: CountryRecord, checked: boolean) => {
    const countryId = String(row.unique_id);
    setPendingStatusId(countryId);
    setIsUpdating(true);

    try {
      await countryApi.update(
        row.unique_id,
        filterPayload({ is_active: checked }) as {
          is_active: boolean;
        },
      );
      setCountries((current) =>
        current.map((item) =>
          item.unique_id === row.unique_id
            ? { ...item, is_active: checked }
            : item,
        ),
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

  const statusTemplate = (row: CountryRecord) => {
    const countryId = String(row.unique_id);
    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || (isUpdating && pendingStatusId === countryId)}
        onCheckedChange={(checked) => void updateStatus(row, checked)}
      />
    );
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await countryApi.delete(id, withDeleteReason(reason));
      setCountries((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (c: CountryRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(String(c.unique_id))}
        onDelete={() => void handleDelete(String(c.unique_id))}
      />
    </div>
  );

  const indexTemplate = (_: CountryRecord, options: { rowIndex: number }) =>
    options.rowIndex + 1;

  // Optional columns (remembered per viewer); unticked ones move to the
  // row's expand panel.
  const columnState = useColumnVisibility(
    "countries",
    useMemo(
      () => [
        { key: "name", label: t("admin.nav.country"), locked: true },
        { key: "continent", label: t("admin.nav.continent") },
        { key: "mob_code", label: t("common.mobile_code") },
        { key: "currency", label: t("common.currency"), defaultVisible: false },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );

  const detailFields: DetailField<CountryRecord>[] = [
    {
      key: "continent",
      label: t("admin.nav.continent"),
      value: (row) => cap(row.continent_name ?? undefined),
      hidden: !showCol("continent_name") || columnState.isVisible("continent"),
    },
    {
      key: "mob_code",
      label: t("common.mobile_code"),
      value: (row) => row.mob_code,
      hidden: !showCol("mob_code") || columnState.isVisible("mob_code"),
    },
    {
      key: "currency",
      label: t("common.currency"),
      value: (row) => row.currency,
      hidden: !showCol("currency") || columnState.isVisible("currency"),
    },
  ];
  const hasDetails = detailFields.some((field) => !field.hidden);

  const activeOnPage = countries.filter((row) => row.is_active).length;
  const continentsOnPage = new Set(
    countries.map((row) => row.continent_name).filter(Boolean),
  ).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.country")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.country") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.country") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Flag}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.country")}`}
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
          value={countries.length - activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={countries.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Globe2}
          tone="blue"
          label={t("admin.nav.continent")}
          value={continentsOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<CountryRecord>
        filterPanel={combineFilters(statusFilter)}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.country"),
            })}
          />
        }
        onServerExport={onServerExport}
        value={countries}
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
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("common.no_items_found", { item: t("admin.nav.country") })}
        detailFields={detailFields}
        canExpand={() => hasDetails}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => reloadCurrentPage()}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        {showCol("name") && (
          <Column
            field="name"
            header={t("admin.nav.country")}
            sortable={SORTABLE_FIELDS.has("name")}
            body={(r: CountryRecord) => <span className="font-semibold">{cap(r.name)}</span>}
          />
        )}

        {columnState.isVisible("continent") && locationColumn<CountryRecord>({
          header: t("admin.nav.continent"),
          levels: [
            showCol("continent_name") && {
              label: t("admin.nav.continent"),
              value: (row) => cap(row.continent_name ?? undefined),
            },
          ],
        })}

        {showCol("mob_code") && columnState.isVisible("mob_code") && (
          <Column field="mob_code" header={t("common.mobile_code")} />
        )}

        {showCol("currency") && columnState.isVisible("currency") && (
          <Column field="currency" header={t("common.currency")} />
        )}

        {showCol("is_active") && (
          <Column header={t("common.status")} body={statusTemplate} style={{ width: "7.5rem" }} />
        )}

        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <CountryForm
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
