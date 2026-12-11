import type { WasteCollection } from "./types";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";

import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { adminApi } from "@/helpers/admin/registry";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { StackCell } from "@/components/common/TableCells";
import { formatKg } from "@/pages/admin/modules/core_modules/dailyOperations/dailyTripLog/tripLogSummary";
import { FilterSection } from "@/components/common/ListToolbar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { downloadRecordsPdf } from "@/utils/exportPdf";
import { formatTimeOnly } from "@/utils/formatTime";
import { WASTE_TYPE_COLORS } from "@/utils/wasteTypeColors";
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
  type StatusBadgeTone,
} from "@/components/common/kit";
import { CalendarCheck, Hourglass, ListChecks, Scale } from "lucide-react";

// Add/Edit open in a slide-over; loaded on first open only.
const WasteCollectedForm = lazy(() => import("./wasteCollectedDataForm"));

// ─── Types ────────────────────────────────────────────────────────────────────

// ─── Helpers ──────────────────────────────────────────────────────────────────

const cap = (str?: string) =>
  str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

const today = new Date().toISOString().split("T")[0];

// Fields the per-column PrimeReact filters + global search can target.
const FILTERABLE_FIELDS = [
  "customer_name",
  "zone_name",
  "ward_name",
  "panchayat_name",
  "city_name",
  "company_name",
  "project_name",
  "status",
] as const;
type FilterableField = (typeof FILTERABLE_FIELDS)[number];
const isFilterableField = (field: string): field is FilterableField =>
  (FILTERABLE_FIELDS as readonly string[]).includes(field);

// ─── Component ────────────────────────────────────────────────────────────────

export default function WasteCollectedDataList() {
  const { t } = useTranslation();
  const { canAdd, canEdit } = useScreenAccess();
  const location = useLocation();
  const restoredState = location.state as {
    companyUniqueId?: string;
    projectId?: string;
  } | null;


  const companyProject = useCompanyProjectFilter(undefined, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const companyUniqueId = companyProject.companyId;
  const projectId = companyProject.projectId;
  const { companies, isSuperAdmin } = companyProject.selection;

  const [wasteCollections, setWasteCollections] = useState<WasteCollection[]>(
    [],
  );
  const [loading, setLoading] = useState(false);
  // Bumped by Refresh and after a drawer save to re-run the load effect.
  const [reloadKey, setReloadKey] = useState(0);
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
  const collectionDate = useDraftFilter({
    empty: { collection_date: "" },
    chips: { collection_date: { label: "Collection date" } },
  });
  const collectionDateFilter = collectionDate.applied.collection_date;
  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      customer_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      zone_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      ward_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      panchayat_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      city_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      company_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      project_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      status: { value: null, matchMode: FilterMatchMode.CONTAINS },
    },
  });

  /* ── load data ── */
  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) {
      setWasteCollections([]);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      setWasteCollections([]);
      return;
    }
    let mounted = true;
    setLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    adminApi.wasteCollections
      .readAll({ params })
      .then((res: any) => {
        if (!mounted) return;
        const rows: WasteCollection[] = Array.isArray(res)
          ? res
          : (res?.results ?? []);
        setWasteCollections(rows);
      })
      .catch((err) => {
        if (mounted)
          Swal.fire({
            icon: "error",
            title: t("common.error"),
            text: String(err),
          });
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [companyUniqueId, projectId, isSuperAdmin, companies.length, t, reloadKey]);

  /* ── apply filters locally to get the visible subset ─────────────────────
     PrimeReact filters internally but doesn't expose the result. We replicate
     the same CONTAINS/EQUALS logic so the summary pills and export always
     match what's on screen — same pattern as Bin Collection Event. */
  // The date filter isn't a PrimeReact column filter, so the table has to be
  // handed rows that are already narrowed to the selected date.
  const dateFilteredRows = useMemo(
    () =>
      collectionDateFilter
        ? wasteCollections.filter(
            (row) => row.collection_date === collectionDateFilter,
          )
        : wasteCollections,
    [wasteCollections, collectionDateFilter],
  );

  const filteredRows = useMemo(() => {
    return dateFilteredRows.filter((row) => {
      for (const [field, filter] of Object.entries(filters)) {
        const val = (filter as { value: unknown })?.value;
        if (val === null || val === undefined || val === "") continue;
        if (field === "global") {
          const needle = String(val).toLowerCase();
          const hit = FILTERABLE_FIELDS.some((f) =>
            String(row[f] ?? "")
              .toLowerCase()
              .includes(needle),
          );
          if (!hit) return false;
        } else if (field === "is_active") {
          if (Boolean(row.is_active) !== Boolean(val)) return false;
        } else if (isFilterableField(field)) {
          const needle = String(val).toLowerCase();
          if (
            !String(row[field] ?? "")
              .toLowerCase()
              .includes(needle)
          )
            return false;
        }
      }
      return true;
    });
  }, [dateFilteredRows, filters]);

  /* ── summary stats — computed from filtered rows only, same pattern as
     Bin Collection Event's Daily / Overall / Records pills ── */
  const { dailyWeight, dailyCount, overallWeight, totalRecords, pendingCount } = useMemo(() => {
    let daily = 0;
    let dailyRecords = 0;
    let overall = 0;
    let pending = 0;
    filteredRows.forEach((row) => {
      const qty = Number(row.total_quantity ?? 0);
      overall += qty;
      if (!row.status || row.status === "Pending") pending += 1;
      if (row.collection_date === today) {
        daily += qty;
        dailyRecords += 1;
      }
    });
    return {
      dailyWeight: daily,
      dailyCount: dailyRecords,
      overallWeight: overall,
      totalRecords: filteredRows.length,
      pendingCount: pending,
    };
  }, [filteredRows]);

  const buildExportRows = () =>
    filteredRows.map((row) => ({
      "Customer Name": cap(row.customer_name) || "-",
      "Dry Waste (kg)": row.dry_waste ?? 0,
      "Wet Waste (kg)": row.wet_waste ?? 0,
      "Mixed Waste (kg)": row.mixed_waste ?? 0,
      "Sanitary Waste (kg)": row.sanitary_waste ?? 0,
      "Quantity (kg)": row.total_quantity ?? 0,
      "Collection Date": row.collection_date || "-",
      "Collection Time": formatTimeOnly(row.collection_time),
      Status: row.status || "Pending",
      Zone: cap(row.zone_name) || "-",
      Ward: cap(row.ward_name) || "-",
      Panchayat: cap(row.panchayat_name) || "-",
      City: cap(row.city_name) || "-",
    }));

  const handleDownloadPdf = async () => {
    if (filteredRows.length === 0) {
      Swal.fire(
        t("common.warning"),
        t("admin.waste_collected_data.empty_message"),
        "warning",
      );
      return;
    }
    const exportRows = buildExportRows();
    await downloadRecordsPdf({
      title: "Household Collections",
      filename: "household_collections.pdf",
      rows: exportRows,
      columns: Object.keys(exportRows[0]).map((key) => ({
        key,
        label: key,
      })),
    });
  };

  /* ── status toggle ── */
  const statusTemplate = (row: WasteCollection) => {
    const updateStatus = async (value: boolean) => {
      try {
        await adminApi.wasteCollections.update(row.unique_id, {
          is_active: value,
        });
        setWasteCollections((prev) =>
          prev.map((item) =>
            item.unique_id === row.unique_id
              ? { ...item, is_active: value }
              : item,
          ),
        );
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 2000 });
      } catch {
        Swal.fire(t("common.error"), t("common.update_status_failed"), "error");
      }
    };
    return (
      <Switch
        checked={!!row.is_active}
        disabled={!canEdit}
        onCheckedChange={updateStatus}
      />
    );
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await adminApi.wasteCollections.delete(id, withDeleteReason(reason));
      setWasteCollections((current) =>
        current.filter((item) => item.unique_id !== id),
      );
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

  const actionTemplate = (row: WasteCollection) => (
    <div className="flex justify-center">
      <ActionMenu
        // Existing records may have null company/project (saved before this
        // fix), so the drawer always gets the list's current company+project.
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (
    _: WasteCollection,
    { rowIndex }: { rowIndex: number },
  ) => rowIndex + 1;

  const wasteBadge = (value: number | undefined, colorClass: string) => (
    <span
      className={`inline-flex min-w-[3rem] justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${colorClass}`}
    >
      {value ?? 0} kg
    </span>
  );

  const STATUS_TONES: Record<string, StatusBadgeTone> = {
    Pending: "neutral",
    Collected: "success",
    "Collect Later": "warning",
    "Not Available": "danger",
  };

  // ── Toolbar: optional columns + Export slot in the page header ────────────
  const columnState = useColumnVisibility(
    "waste-collected-data",
    useMemo(
      () => [
        { key: "customer_name", label: t("admin.waste_collected_data.customer_name"), locked: true },
        { key: "location", label: t("common.location") },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const detailFields: DetailField<WasteCollection>[] = [
    { key: "dry", label: t("admin.waste_collected_data.dry_waste"), value: (row) => wasteBadge(row.dry_waste, WASTE_TYPE_COLORS.dry) },
    { key: "wet", label: t("admin.waste_collected_data.wet_waste"), value: (row) => wasteBadge(row.wet_waste, WASTE_TYPE_COLORS.wet) },
    { key: "mixed", label: t("admin.waste_collected_data.mixed_waste"), value: (row) => wasteBadge(row.mixed_waste, WASTE_TYPE_COLORS.mixed) },
    { key: "sanitary", label: t("admin.waste_collected_data.sanitary_waste", "Sanitary Waste"), value: (row) => wasteBadge(row.sanitary_waste, WASTE_TYPE_COLORS.sanitary) },
    { key: "city", label: t("common.city"), value: (row) => cap(row.city_name), hidden: columnState.isVisible("location") },
    { key: "plb", label: t("common.panchayat"), value: (row) => cap(row.panchayat_name), hidden: columnState.isVisible("location") },
    { key: "zone", label: t("common.zone"), value: (row) => cap(row.zone_name), hidden: columnState.isVisible("location") },
    { key: "ward", label: t("common.ward"), value: (row) => cap(row.ward_name), hidden: columnState.isVisible("location") },
    { key: "company", label: t("common.company"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), value: (row) => row.project_name },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.waste_collected_data.title")}
        subtitle={t("admin.waste_collected_data.subtitle")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            {canAdd && (
              <AddButton
                label={t("admin.waste_collected_data.add_new")}
                onClick={() => openFormDrawer(null)}
              />
            )}
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Scale}
          tone="primary"
          label="Overall weight"
          value={formatKg(overallWeight)}
          loading={loading && wasteCollections.length === 0}
          trend={`${totalRecords.toLocaleString()} collections`}
        />
        <StatCard
          index={1}
          icon={CalendarCheck}
          tone="blue"
          label="Today's weight"
          value={formatKg(dailyWeight)}
          loading={loading && wasteCollections.length === 0}
          trend={`${dailyCount.toLocaleString()} collections today`}
        />
        <StatCard
          index={2}
          icon={ListChecks}
          tone="secondary"
          label="Records"
          value={totalRecords}
          loading={loading && wasteCollections.length === 0}
          trend="Matching the current filters"
        />
        <StatCard
          index={3}
          icon={Hourglass}
          tone="amber"
          label="Pending"
          value={pendingCount}
          loading={loading && wasteCollections.length === 0}
          trend={pendingCount > 0 ? "Awaiting collection" : "All clear"}
          trendTone={pendingCount > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<WasteCollection>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("admin.waste_collected_data.search_placeholder")}
          />
        }
        filterPanel={combineFilters(
          companyProject,
          {
            ...collectionDate,
            field: (
              <FilterSection label="Collection date">
                <input
                  type="date"
                  value={collectionDate.draft.collection_date}
                  onChange={(e) =>
                    collectionDate.setField("collection_date", e.target.value)
                  }
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-[13px]"
                  aria-label="Collection date"
                />
              </FilterSection>
            ),
          },
          statusFilter,
        )}
        loadExportRows={async () => buildExportRows()}
        onPdfRequest={handleDownloadPdf}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => setReloadKey((key) => key + 1)}
        detailFields={detailFields}
        value={dateFilteredRows}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={loading && wasteCollections.length === 0}
        filters={filters}
        onFilter={onFilter}
        exportable={false}
        stripedRows
        showGridlines
        emptyMessage={t("admin.waste_collected_data.empty_message")}
        className="p-datatable-sm"
        globalFilterFields={[
          "customer_name",
          "zone_name",
          "ward_name",
          "panchayat_name",
          "city_name",
          "company_name",
          "project_name",
        ]}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />
        <Column
          field="customer_name"
          header={t("admin.waste_collected_data.customer_name")}
          body={(row: WasteCollection) => (
            <span className="font-semibold">{cap(row.customer_name) || "-"}</span>
          )}
          sortable
        />
        <Column
          field="collection_date"
          header={t("admin.waste_collected_data.collection_date", "Collection Date")}
          sortable
          style={{ width: "14%" }}
          body={(row: WasteCollection) => (
            <StackCell
              primary={row.collection_date}
              lines={[
                {
                  icon: "pi-clock",
                  title: t("admin.waste_collected_data.collection_time", "Collection Time"),
                  value: formatTimeOnly(row.collection_time),
                },
              ]}
            />
          )}
        />
        <Column
          field="total_quantity"
          header={t("admin.waste_collected_data.quantity")}
          sortable
          style={{ width: "11%" }}
          body={(row: WasteCollection) =>
            row.total_quantity == null ? "-" : (
              <span className="font-semibold">{Number(Number(row.total_quantity).toFixed(2))} kg</span>
            )
          }
        />
        {columnState.isVisible("location") &&
          locationColumn<WasteCollection>({
            header: t("common.location"),
            style: { width: "15%" },
            levels: [
              { label: t("common.city"), value: (row) => cap(row.city_name) },
              { label: t("common.panchayat"), value: (row) => cap(row.panchayat_name) },
              { label: t("common.zone"), value: (row) => cap(row.zone_name) },
              { label: t("common.ward"), value: (row) => cap(row.ward_name) },
            ],
          })}
        <Column
          field="status"
          header={t("admin.waste_collected_data.collection_status", "Collection")}
          sortable
          style={{ width: "13%" }}
          body={(row: WasteCollection) => (
            <StatusBadge tone={STATUS_TONES[row.status || "Pending"] ?? "neutral"} pulse={row.status === "Collect Later"}>
              {row.status || "Pending"}
            </StatusBadge>
          )}
        />
        <Column
          field="is_active"
          header={t("common.status")}
          body={statusTemplate}
          style={{ width: "7rem" }}
        />
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <WasteCollectedForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              setReloadKey((key) => key + 1);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
