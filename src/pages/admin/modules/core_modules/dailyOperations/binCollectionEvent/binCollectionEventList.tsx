import type { BinCERecord } from "./types";
import type { TableFilters } from "./types";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import type { DataTableFilterEvent } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { binCollectionEventApi } from "@/helpers/admin";
import { formatKg } from "../dailyTripLog/tripLogSummary";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { StackCell } from "@/components/common/TableCells";
import { EvidenceImagePreview } from "@/components/common/EvidenceImagePreview";
import { FilterSection } from "@/components/common/ListToolbar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters, useOptionFilter } from "@/components/filters/useOptionFilter";
import { downloadRecordsPdf } from "@/utils/exportPdf";
import { formatTimeOnly } from "@/utils/formatTime";
import { wasteTypeColorClass } from "@/utils/wasteTypeColors";
import { useScreenAccess } from "@/contexts/screenPermission";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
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
import { CalendarCheck, CircleX, ListChecks, Scale } from "lucide-react";

// Add/Edit open in a slide-over; loaded on first open only.
const BinCollectionEventForm = lazy(() => import("./binCollectionEventForm"));

const extractError = (error: unknown): string | null => {
  const data = (error as any)?.response?.data;
  if (!data) return null;
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data === "object") {
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return null;
};

const BreakdownCell = ({ row }: { row: BinCERecord }) => {
  const { t } = useTranslation();
  const bd = row.breakdown_info;
  if (!bd) return <span className="text-xs text-gray-300">—</span>;

  const isApproved = bd.approval_status === "APPROVED";
  const isPending = bd.approval_status === "PENDING";

  return (
    <div className="space-y-1">
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          isApproved
            ? "bg-green-100 text-green-700"
            : isPending
              ? "bg-orange-100 text-orange-700"
              : "bg-red-100 text-red-700"
        }`}
      >
        {isApproved
          ? `✓ ${t("admin.bin_collection_event.breakdown_replaced")}`
          : isPending
            ? `⚠ ${t("admin.bin_collection_event.breakdown_pending")}`
            : `✕ ${t("admin.bin_collection_event.breakdown_rejected")}`}
      </span>
      {isApproved && bd.replacement_vehicle_no && (
        <div className="text-[10px] text-gray-600 leading-tight">
          <span className="font-medium">{t("admin.bin_collection_event.abbr_vehicle")}:</span> {bd.replacement_vehicle_no}
        </div>
      )}
      {isApproved && (bd.replacement_driver || bd.replacement_operator) && (
        <div className="text-[10px] text-gray-600 leading-tight">
          {bd.replacement_driver && (
            <span>
              <span className="font-medium">{t("admin.bin_collection_event.abbr_driver")}:</span> {bd.replacement_driver}
            </span>
          )}
          {bd.replacement_driver && bd.replacement_operator && (
            <span className="mx-1">·</span>
          )}
          {bd.replacement_operator && (
            <span>
              <span className="font-medium">{t("admin.bin_collection_event.abbr_operator")}:</span>{" "}
              {bd.replacement_operator}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

const formatDate = (val?: string) => {
  if (!val) return "-";
  return new Date(val).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

// A5: BinCollectionEvent.STATUS_CHOICES (values are API enums; labels translated at render).
const STATUS_VALUES = ["Collected", "Not Collected", "Collect Later"] as const;

const statusLabelKey = (value: string) =>
  `admin.bin_collection_event.status_values.${value.toLowerCase().replace(/\s+/g, "_")}`;

const STATUS_TONES: Record<string, StatusBadgeTone> = {
  Collected: "success",
  "Not Collected": "danger",
  "Collect Later": "warning",
};

const CollectionStatus = ({ value }: { value?: string }) => {
  const { t } = useTranslation();
  const status = value ?? "Collected";
  return (
    <StatusBadge tone={STATUS_TONES[status] ?? "neutral"} pulse={status === "Collect Later"}>
      {t(statusLabelKey(status), { defaultValue: status })}
    </StatusBadge>
  );
};

const today = new Date().toISOString().split("T")[0];

const N = "admin.bin_collection_event.";

export default function BinCollectionEventList() {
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
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;
  const datePart = useDraftFilter({
    empty: { collection_date: "" },
    chips: { collection_date: { label: t("common.date") } },
  });
  const statusOptions = useMemo(
    () =>
      STATUS_VALUES.map((value) => ({
        value,
        label: t(statusLabelKey(value), { defaultValue: value }),
      })),
    [t],
  );
  // A5: viewset supports ward_id/zone_id/status query-param filters.
  const statusPart = useOptionFilter({
    param: "status",
    label: t("common.status"),
    options: statusOptions,
  });
  const dateFilter = datePart.applied.collection_date;
  const statusFilter = statusPart.value;

  const [records, setRecords] = useState<BinCERecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [filters, setFilters] = useState<TableFilters>({
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
    _trip_plan: { value: null, matchMode: FilterMatchMode.CONTAINS },
    _collection_point: { value: null, matchMode: FilterMatchMode.CONTAINS },
    _bin: { value: null, matchMode: FilterMatchMode.CONTAINS },
    _waste_type: { value: null, matchMode: FilterMatchMode.CONTAINS },
    _panchayat: { value: null, matchMode: FilterMatchMode.CONTAINS },
    _ward: { value: null, matchMode: FilterMatchMode.CONTAINS },
    _zone: { value: null, matchMode: FilterMatchMode.CONTAINS },
    collection_date: { value: null, matchMode: FilterMatchMode.CONTAINS },
    status: { value: null, matchMode: FilterMatchMode.CONTAINS },
  });

  const loadRecords = useCallback(() => {
    if (isSuperAdmin && companies.length === 0) {
      setRecords([]);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      setRecords([]);
      return;
    }
    setLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (dateFilter) params.collection_date = dateFilter;
    if (statusFilter) params.status = statusFilter;
    binCollectionEventApi
      .readAll({ params })
      .then((data) =>
        setRecords(Array.isArray(data) ? (data as BinCERecord[]) : []),
      )
      .catch((error) => {
        setRecords([]);
        Swal.fire(
          t("common.error"),
          extractError(error) ?? t("common.fetch_failed"),
          "error",
        );
      })
      .finally(() => setLoading(false));
  }, [
    companyUniqueId,
    projectId,
    isSuperAdmin,
    companies.length,
    dateFilter,
    statusFilter,
    t,
  ]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const rows = useMemo(
    () =>
      records.map((r) => ({
        ...r,
        _trip_plan: r.trip_plan?.display_code ?? r.trip_assignment_id ?? "-",
        _collection_point:
          r.collection_point?.cp_name ?? r.collection_point_id ?? "-",
        _bin: r.bin?.bin_name ?? "-",
        _waste_type: r.waste_type?.waste_type_name ?? "-",
        _vehicle: r.vehicle?.vehicle_no ?? "-",
        _panchayat: r.panchayat_name ?? r.panchayat_id ?? "-",
        _ward: r.ward_name ?? r.ward_id ?? "-",
        _zone:
          typeof r.zone_name === "object" && r.zone_name !== null
            ? ((r.zone_name as Record<string, unknown>).zone_name ?? "-")
            : (r.zone_name ?? "-"),
        collection_date: r.collection_date ?? "",
        status: r.status ?? "Collected",
      })),
    [records],
  );

  /* ── apply filters locally to get the visible subset ─────────────────────
     PrimeReact filters internally but doesn't expose the result. We replicate
     the same CONTAINS logic so the summary pills always match what's on screen. */
  const GLOBAL_FIELDS = [
    "_trip_plan",
    "_collection_point",
    "_bin",
    "_waste_type",
    "_panchayat",
    "_ward",
    "_zone",
    "collection_date",
    "status",
  ] as const;
  type FilterableField = (typeof GLOBAL_FIELDS)[number];
  const isFilterableField = (field: string): field is FilterableField =>
    (GLOBAL_FIELDS as readonly string[]).includes(field);

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      for (const [field, filter] of Object.entries(filters)) {
        const val = filter.value;
        if (!val) continue;
        const needle = String(val).toLowerCase();
        if (field === "global") {
          const hit = GLOBAL_FIELDS.some((f) =>
            String(row[f] ?? "")
              .toLowerCase()
              .includes(needle),
          );
          if (!hit) return false;
        } else if (isFilterableField(field)) {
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
  }, [rows, filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const buildExportRows = () =>
    filteredRows.map((r) => ({
      [t(`${N}trip_plan`)]: r._trip_plan,
      [t(`${N}collection_point`)]: r._collection_point,
      [t(`${N}plb`)]: r._panchayat,
      [t("common.ward")]: r._ward,
      [t("common.zone")]: r._zone,
      [t(`${N}bin`)]: r._bin,
      [t("common.waste_type")]: r._waste_type,
      [t("common.vehicle")]: r._vehicle,
      [t(`${N}weight_kg`)]: r.collected_weight_kg ?? "-",
      [t(`${N}collection_date`)]: r.collection_date,
      [t(`${N}collection_time`)]: formatTimeOnly(r.collection_time),
      [t("common.status")]: t(statusLabelKey(r.status ?? "Collected"), {
        defaultValue: r.status ?? "Collected",
      }),
    }));

  const handleDownloadPdf = async () => {
    const exportRows = buildExportRows();
    if (exportRows.length === 0) {
      Swal.fire({
        icon: "warning",
        title: t(`${N}no_records_title`),
        text: t(`${N}no_records_export`),
      });
      return;
    }
    await downloadRecordsPdf({
      title: t(`${N}title`),
      filename: "secondary_bin_collection_events.pdf",
      rows: exportRows,
      columns: Object.keys(exportRows[0]).map((key) => ({ key, label: key })),
    });
  };

  /* ── summary stats — computed from filtered rows only ── */
  const { dailyWeight, dailyCount, overallWeight, totalRecords, notCollected } = useMemo(() => {
    let daily = 0;
    let dailyEvents = 0;
    let overall = 0;
    let missed = 0;
    filteredRows.forEach((r) => {
      const w = Number(r.collected_weight_kg ?? 0);
      overall += w;
      if (r.status === "Not Collected") missed += 1;
      if (r.collection_date === today) {
        daily += w;
        dailyEvents += 1;
      }
    });
    return {
      dailyWeight: daily,
      dailyCount: dailyEvents,
      overallWeight: overall,
      totalRecords: filteredRows.length,
      notCollected: missed,
    };
  }, [filteredRows]);

  const dateField = (
    <FilterSection label={t(`${N}collection_date`)}>
      <input
        type="date"
        value={datePart.draft.collection_date}
        onChange={(e) => datePart.setField("collection_date", e.target.value)}
        className="h-9 w-full rounded-lg border border-input bg-background px-3 text-[13px]"
        aria-label={t(`${N}collection_date`)}
      />
    </FilterSection>
  );

  // ── Add/Edit drawer ───────────────────────────────────────────────────────
  // `key` bumps on every open so the form starts fresh; the form stays
  // mounted after closing so its slide-out can play.
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  });
  const openFormDrawer = (id: string | null) =>
    setFormDrawer((current) => ({ open: true, id, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));

  // ── Toolbar: optional columns + Export slot in the page header ────────────
  const columnState = useColumnVisibility(
    "bin-collection-events",
    useMemo(
      () => [
        { key: "_trip_plan", label: t(`${N}trip_plan`), locked: true },
        { key: "location", label: t("common.location") },
        { key: "_vehicle", label: t("common.vehicle") },
        { key: "status", label: t("common.status"), locked: true },
        { key: "_photos", label: t(`${N}photos`) },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  type Row = (typeof rows)[number];
  // status_evidence_image is the bin's "before" photo; after_image the emptied bin.
  const renderBeforeAfter = (row: Row) => {
    const photos = [
      { url: row.status_evidence_image_url, label: t("admin.daily_trip_log.before") },
      { url: row.status === "Collected" ? row.after_image_url : null, label: t("admin.daily_trip_log.after") },
    ].filter((photo) => Boolean(photo.url));
    if (photos.length === 0) return <span className="text-xs text-gray-400">-</span>;
    return (
      <div className="flex flex-nowrap items-start gap-1.5">
        {photos.map((photo) => (
          <div key={photo.label} className="flex flex-col items-center gap-0.5">
            <EvidenceImagePreview url={photo.url} label={`${photo.label} - ${row.unique_id ?? ""}`} />
            <span className="text-[10px] leading-none text-gray-500">{photo.label}</span>
          </div>
        ))}
      </div>
    );
  };
  const detailFields: DetailField<Row>[] = [
    { key: "bin", label: t(`${N}bin`), value: (row) => row._bin },
    { key: "plb", label: t("common.panchayat"), value: (row) => String(row._panchayat), hidden: columnState.isVisible("location") },
    { key: "zone", label: t("common.zone"), value: (row) => String(row._zone), hidden: columnState.isVisible("location") },
    { key: "ward", label: t("common.ward"), value: (row) => String(row._ward), hidden: columnState.isVisible("location") },
    {
      key: "vehicle",
      label: t("common.vehicle"),
      value: (row) => (
        <div className="space-y-1">
          <div>{row._vehicle}</div>
          {row.breakdown_info ? <BreakdownCell row={row} /> : null}
        </div>
      ),
      hidden: columnState.isVisible("_vehicle"),
    },
    {
      key: "photos",
      label: t(`${N}photos`),
      value: (row) => renderBeforeAfter(row),
      hidden: columnState.isVisible("_photos"),
    },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t(`${N}title`)}
        subtitle={t(`${N}subtitle`)}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            {canAdd && <AddButton label={t(`${N}add_button`)} onClick={() => openFormDrawer(null)} />}
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Scale}
          tone="primary"
          label={t(`${N}kpi_overall_weight`)}
          value={formatKg(overallWeight)}
          loading={loading && rows.length === 0}
          trend={t(`${N}kpi_overall_hint`, { count: totalRecords, formattedCount: totalRecords.toLocaleString() })}
        />
        <StatCard
          index={1}
          icon={CalendarCheck}
          tone="blue"
          label={t(`${N}kpi_today_weight`)}
          value={formatKg(dailyWeight)}
          loading={loading && rows.length === 0}
          trend={t(`${N}kpi_today_hint`, { count: dailyCount, formattedCount: dailyCount.toLocaleString() })}
        />
        <StatCard
          index={2}
          icon={ListChecks}
          tone="secondary"
          label={t(`${N}stat_events`, "Collection events")}
          value={totalRecords}
          loading={loading && rows.length === 0}
          trend={t(`${N}stat_events_hint`, "Matching the current filters")}
        />
        <StatCard
          index={3}
          icon={CircleX}
          tone="red"
          label={t(statusLabelKey("Not Collected"), { defaultValue: "Not Collected" })}
          value={notCollected}
          loading={loading && rows.length === 0}
          trend={notCollected > 0 ? t(`${N}stat_review`, "Review needed") : t(`${N}stat_all_clear`, "All clear")}
          trendTone={notCollected > 0 ? "red" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<Row>
        loadExportRows={async () => buildExportRows()}
        onPdfRequest={handleDownloadPdf}
        value={rows}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={loading}
        filters={filters}
        onFilter={(e: DataTableFilterEvent) =>
          setFilters(e.filters as TableFilters)
        }
        globalFilterFields={[
          "_trip_plan",
          "_collection_point",
          "_bin",
          "_waste_type",
          "_panchayat",
          "_ward",
          "_zone",
          "collection_date",
        ]}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={(value) => {
              setGlobalFilterValue(value);
              setFilters((f) => ({
                ...f,
                global: { value, matchMode: FilterMatchMode.CONTAINS },
              }));
            }}
            searchPlaceholder={t("common.search_placeholder")}
          />
        }
        filterPanel={combineFilters(
          companyProject,
          { ...datePart, field: dateField },
          statusPart,
        )}
        exportable={false}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={loadRecords}
        detailFields={detailFields}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t(`${N}empty_message`)}
      >
        <Column
          header={t("common.s_no")}
          body={(_, { rowIndex }) => rowIndex + 1}
          style={{ width: "4.5rem" }}
        />
        <Column
          field="_trip_plan"
          header={t(`${N}trip_plan`)}
          style={{ width: "17%", minWidth: "12rem" }}
          body={(row: Row) => (
            <StackCell
              primary={<span className="font-semibold">{row._trip_plan}</span>}
              lines={[
                { icon: "pi-map-marker", value: row._collection_point, title: t(`${N}collection_point`) },
              ]}
            />
          )}
        />
        {columnState.isVisible("location") &&
          locationColumn<Row>({
            header: t("common.location"),
            style: { width: "13%" },
            levels: [
              { label: t("common.panchayat"), value: (row) => String(row._panchayat) },
              { label: t("common.zone"), value: (row) => String(row._zone) },
              { label: t("common.ward"), value: (row) => String(row._ward) },
            ],
          })}
        <Column
          field="_waste_type"
          header={t("common.waste_type")}
          style={{ width: "10%" }}
          body={(row: Row) => (
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${wasteTypeColorClass(row._waste_type)}`}
            >
              {row._waste_type ?? "-"}
            </span>
          )}
        />
        {columnState.isVisible("_vehicle") && (
          <Column
            field="_vehicle"
            header={t("common.vehicle")}
            style={{ width: "11%" }}
            body={(row: Row) => (
              <StackCell
                primary={row._vehicle}
                lines={[row.breakdown_info ? <BreakdownCell row={row} /> : null]}
              />
            )}
          />
        )}
        <Column
          field="collection_date"
          header={t(`${N}collected_on`)}
          sortable
          style={{ width: "11%" }}
          body={(row: Row) => (
            <StackCell
              primary={formatDate(row.collection_date)}
              lines={[
                { icon: "pi-clock", value: formatTimeOnly(row.collection_time) },
              ]}
            />
          )}
        />
        <Column
          field="collected_weight_kg"
          header={t(`${N}weight_kg`)}
          style={{ width: "10%" }}
          body={(row: Row) =>
            row.collected_weight_kg != null && row.collected_weight_kg !== ""
              ? formatKg(Number(row.collected_weight_kg))
              : "-"
          }
        />
        <Column
          field="status"
          header={t("common.status")}
          style={{ width: "10%" }}
          body={(row: Row) => <CollectionStatus value={row.status} />}
        />
        {columnState.isVisible("_photos") && (
          <Column
            header={t(`${N}photos`)}
            style={{ width: "8.5rem", minWidth: "8.5rem" }}
            body={(row: Row) => renderBeforeAfter(row)}
          />
        )}
        <Column
          header={t("common.actions")}
          style={{ width: "6rem" }}
          body={(row: Row) => (
            <div className="flex justify-center">
              <ActionMenu
                onEdit={canEdit ? () => openFormDrawer(row.unique_id ?? null) : undefined}
                onDelete={canEdit ? async () => {
                  const reason = await confirmDeleteWithReason();
                  if (reason === null) return;
                  try {
                    await binCollectionEventApi.delete(row.unique_id ?? "", withDeleteReason(reason));
                    Swal.fire({
                      icon: "success",
                      title: t("common.deleted_success"),
                      timer: 1500,
                      showConfirmButton: false,
                    });
                    loadRecords();
                  } catch (err) {
                    Swal.fire({
                      icon: "error",
                      title: t("common.delete_failed"),
                      text: extractError(err) ?? t("common.delete_failed"),
                    });
                  }
                } : undefined}
              />
            </div>
          )}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <BinCollectionEventForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              loadRecords();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
