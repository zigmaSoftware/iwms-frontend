import type { Bin, BinApiRow } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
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
import { CheckCircle2, CircleSlash, QrCode, Trash2 } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { Switch } from "@/components/ui/switch";
import QrPreviewDialog from "@/components/common/QrPreviewDialog";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { binApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";
import {
  exportRecordsToExcel,
  getAdminScreenExcelFilename,
} from "@/utils/exportExcel";


const toRecordList = (value: unknown): Record<string, unknown>[] => {
  if (Array.isArray(value)) return value as Record<string, unknown>[];
  if (value && typeof value === "object") {
    const results = (value as { results?: unknown }).results;
    if (Array.isArray(results)) return results as Record<string, unknown>[];
  }
  return [];
};

// Add/Edit open in a slide-over; loaded on first open only.
const BinForm = lazy(() => import("./BinForm"));

const BIN_COLUMN_FIELDS: Record<string, string[]> = {
  bin_name: ["bin_name", "name"],
  bin_capacity: ["bin_capacity", "capacity_liters"],
  zone_name: ["zone_id", "zone", "zone_name"],
  ward_name: ["ward_id", "ward", "ward_name"],
  panchayat_name: ["panchayat_id", "panchayat", "panchayat_name"],
  waste_type_name: [
    "wastetype_id",
    "waste_type_id",
    "waste_type",
    "waste_type_name",
  ],
  qr_code: ["bin_qr", "qr_code"],
  is_active: ["is_active"],
};

// Matches bins_viewset.py's `ordering_fields`.
const SORTABLE_FIELDS = new Set(["bin_name", "bin_capacity", "is_active"]);

export default function BinList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [selectedQrBin, setSelectedQrBin] = useState<Bin | null>(null);
  const location = useLocation();
  const restoredState = location.state as {
    companyUniqueId?: string;
    projectId?: string;
  } | null;
  const [first, setFirst] = useState(0);
  const resetPage = () => setFirst(0);
  const companyProject = useCompanyProjectFilter(resetPage, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;

  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      bin_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      bin_capacity: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      ward_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      panchayat_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      waste_type_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
    },
  });


  // Bumped by Refresh / after a save to re-run the load effect.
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
  const [binRows, setBinRows] = useState<BinApiRow[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const requestIdRef = useRef(0);
  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "assets",
    "bins",
    BIN_COLUMN_FIELDS,
  );

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) {
      requestIdRef.current += 1;
      setBinRows([]);
      setTotalRecords(0);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      requestIdRef.current += 1;
      setBinRows([]);
      setTotalRecords(0);
      return;
    }

    let mounted = true;

    const loadBins = async (page: number, limit: number) => {
      const requestId = ++requestIdRef.current;
      setIsLoading(true);
      if (mounted) setBinRows([]);
      try {
        const response = await binApi.readAllwithPaginated(page, limit, {
          params: {
            company_id: companyUniqueId,
            project_id: projectId || undefined,
            ...(globalFilterValue.trim()
              ? { search: globalFilterValue.trim() }
              : {}),
            ...(ordering ? { ordering } : {}),
          },
        });
        if (requestId !== requestIdRef.current) return;
        if (mounted) {
          const list = toRecordList(response) as BinApiRow[];
          setBinRows(list);
          setTotalRecords(
            typeof (response as { count?: number })?.count === "number"
              ? ((response as { count?: number }).count as number)
              : list.length,
          );
        }
      } catch (error) {
        if (requestId !== requestIdRef.current) return;
        if (mounted) {
          const data = (error as { response?: { data?: unknown } })?.response
            ?.data;
          Swal.fire(t("common.error"), String(data ?? error), "error");
        }
      } finally {
        if (requestId === requestIdRef.current && mounted) setIsLoading(false);
      }
    };

    void loadBins(first / rowsPerPage + 1, rowsPerPage);

    return () => {
      mounted = false;
    };
  }, [
    companyUniqueId,
    projectId,
    isSuperAdmin,
    companies.length,
    first,
    rowsPerPage,
    globalFilterValue,
    ordering,
    t,
    reloadKey,
  ]);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  // Reset to the first page whenever the search changes so the paginator
  // doesn't stay stuck on a now out-of-range page.
  useEffect(() => {
    setFirst(0);
  }, [globalFilterValue]);

  const mapBinRows = (rows: BinApiRow[]): Bin[] =>
    rows.map((row) => ({
      unique_id: String(row.unique_id ?? ""),
      bin_name: String(row.bin_name ?? ""),
      bin_capacity: Number(row.bin_capacity ?? 0),
      bin_qr: row.bin_qr ? String(row.bin_qr) : null,
      company_id: row.company_id ? String(row.company_id) : null,
      company_unique_id: row.company_unique_id
        ? String(row.company_unique_id)
        : null,
      company_name: row.company_name ? String(row.company_name) : null,
      project_id: row.project_id ? String(row.project_id) : null,
      project_unique_id: row.project_unique_id
        ? String(row.project_unique_id)
        : null,
      project_name: row.project_name ? String(row.project_name) : null,
      panchayat_name: row.panchayat_name
        ? String(row.panchayat_name)
        : undefined,
      panchayat: row.panchayat ? String(row.panchayat) : undefined,
      zone_name: row.zone_name ? String(row.zone_name) : undefined,
      ward_name: String(row.ward_name ?? row.ward ?? ""),
      ward: row.ward ? String(row.ward) : undefined,
      bin_type: row.bin_type ? String(row.bin_type) : undefined,
      waste_type_name: row.waste_type_name
        ? String(row.waste_type_name)
        : undefined,
      wastetype_name: row.wastetype_name
        ? String(row.wastetype_name)
        : undefined,
      waste_type: row.waste_type ? String(row.waste_type) : undefined,
      bin_status: row.bin_status ? String(row.bin_status) : undefined,
      latitude: row.latitude as number | string | undefined,
      longitude: row.longitude as number | string | undefined,
      is_active: Boolean(row.is_active),
    }));

  // Company/project scoping is now applied server-side (tenant users are
  // scoped automatically by the backend; superadmin scoping is passed via
  // company_id/project_id params above) — no client-side narrowing needed.
  const bins = (() => {
    if (isSuperAdmin && companies.length === 0) return [] as Bin[];
    if (!companyUniqueId && !isSuperAdmin) return [] as Bin[];

    const rows = Array.isArray(binRows) ? binRows : [];
    return mapBinRows(rows);
  })();

  const fetchExportBins = async (): Promise<Bin[]> => {
    const data = await binApi.readAllForExport({
      params: {
        company_id: companyUniqueId,
        project_id: projectId || undefined,
      },
    });
    return mapBinRows(toRecordList(data) as BinApiRow[]);
  };

  const getFilteredExportRows = (rows: Bin[]): Bin[] => {
    const search = globalFilterValue.trim().toLowerCase();
    return rows.filter((bin) => {
      if (statusValue !== "all") {
        const wantActive = statusValue === "active";
        if (Boolean(bin.is_active) !== wantActive) return false;
      }
      if (!search) return true;
      return [
        bin.bin_name,
        bin.zone_name,
        bin.ward_name,
        bin.ward,
        bin.panchayat_name,
        bin.panchayat,
        bin.waste_type_name,
        bin.wastetype_name,
        bin.waste_type,
        bin.company_name,
        bin.project_name,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));
    });
  };

  const statusBodyTemplate = (row: Bin) => {
    const updateStatus = async (checked: boolean) => {
      try {
        setPendingStatusId(row.unique_id);
        setIsUpdating(true);
        await binApi.update(
          row.unique_id,
          filterPayload({
            bin_name: row.bin_name,
            bin_capacity: row.bin_capacity,
            is_active: checked,
          }) as { bin_name: string; bin_capacity: number; is_active: boolean },
        );
        setBinRows((current) =>
          current.map((item) =>
            String(item.unique_id ?? "") === row.unique_id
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

    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || (isUpdating && pendingStatusId === row.unique_id)}
        onCheckedChange={updateStatus}
      />
    );
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await binApi.delete(id, withDeleteReason(reason));
      setBinRows((current) =>
        current.filter((item) => String(item.unique_id ?? "") !== id),
      );
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      const data = (error as { response?: { data?: unknown } })?.response?.data;
      Swal.fire({
        icon: "error",
        title: t("common.delete_failed"),
        text: String(data ?? error ?? t("common.request_failed")),
      });
    }
  };

  const actionBodyTemplate = (row: Bin) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (_: Bin, options: { rowIndex: number }) =>
    options.rowIndex + 1;

  const qrTemplate = (bin: Bin) => {
    if (!bin.bin_qr) {
      return <span className="text-gray-400 text-xs">No QR</span>;
    }
    return (
      <button
        type="button"
        className="p-1 border rounded bg-white shadow-sm hover:bg-gray-50"
        onClick={() => setSelectedQrBin(bin)}
        title={t("admin.bin.qr_show")}
      >
        <img src={bin.bin_qr} alt="QR" className="w-12 h-12 object-contain" />
      </button>
    );
  };

  const wasteTypeTemplate = (row: Bin) =>
    row.waste_type_name ?? row.wastetype_name ?? row.waste_type ?? "-";

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  // Optional columns (Columns menu); hidden ones move into the expand panel.
  const columnState = useColumnVisibility(
    "bins",
    useMemo(
      () => [
        { key: "bin_name", label: t("admin.nav.bin_master"), locked: true },
        { key: "bin_capacity", label: t("common.bin_capacity"), defaultVisible: false },
        { key: "location", label: t("common.location") },
        { key: "waste_type_name", label: t("common.waste_type") },
        { key: "qr_code", label: t("admin.bin.qr_label"), defaultVisible: false },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const locationHidden = columnState.isVisible("location");
  const detailFields: DetailField<Bin>[] = [
    {
      key: "bin_capacity",
      label: t("common.bin_capacity"),
      group: t("common.ui_kit.details"),
      value: (row) => row.bin_capacity,
      hidden: !showCol("bin_capacity") || columnState.isVisible("bin_capacity"),
    },
    {
      key: "waste_type",
      label: t("common.waste_type"),
      group: t("common.ui_kit.details"),
      value: (row) => cap(wasteTypeTemplate(row)),
      hidden: !showCol("waste_type_name") || columnState.isVisible("waste_type_name"),
    },
    {
      key: "bin_type",
      label: t("common.bin_type"),
      group: t("common.ui_kit.details"),
      value: (row) => cap(row.bin_type),
    },
    {
      key: "qr_code",
      label: t("admin.bin.qr_label"),
      group: t("common.ui_kit.details"),
      value: (row) => qrTemplate(row),
      hidden: !showCol("qr_code") || columnState.isVisible("qr_code"),
    },
    {
      key: "panchayat",
      label: t("common.panchayat"),
      group: t("common.location"),
      value: (row) => cap(row.panchayat_name || row.panchayat),
      hidden: !showCol("panchayat_name") || locationHidden,
    },
    {
      key: "zone",
      label: t("admin.nav.zone"),
      group: t("common.location"),
      value: (row) => cap(row.zone_name),
      hidden: !showCol("zone_name") || locationHidden,
    },
    {
      key: "ward",
      label: t("admin.nav.ward"),
      group: t("common.location"),
      value: (row) => cap(row.ward_name || row.ward),
      hidden: !showCol("ward_name") || locationHidden,
    },
    {
      key: "latitude",
      label: t("common.latitude"),
      group: t("common.location"),
      value: (row) => row.latitude,
    },
    {
      key: "longitude",
      label: t("common.longitude"),
      group: t("common.location"),
      value: (row) => row.longitude,
    },
    { key: "company", label: t("common.company"), group: t("admin.bin.group_organisation", "Organisation"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("admin.bin.group_organisation", "Organisation"), value: (row) => row.project_name },
  ];

  const activeOnPage = bins.filter((bin) => bin.is_active).length;
  const withQrOnPage = bins.filter((bin) => Boolean(bin.bin_qr)).length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.bin_master")}
        subtitle={t("common.manage_item_records", {
          item: t("admin.nav.bin_master"),
        })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.bin_creation") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Trash2}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.bin_master")}`}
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
          value={bins.length - activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={bins.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={QrCode}
          tone="blue"
          label={t("admin.bin.stat_with_qr", "With QR code")}
          value={withQrOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<Bin>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.bin_master"),
            })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        loadExportRows={async () => getFilteredExportRows(bins)}
        value={bins}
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
        filters={filters}
        onFilter={onFilter}
        globalFilterFields={[
          "bin_name",
          "panchayat_name",
          "panchayat",
          "zone_name",
          "ward_name",
          "waste_type_name",
          "wastetype_name",
          "waste_type",
          "company_name",
          "project_name",
        ]}
        stripedRows
        showGridlines
        loading={isLoading}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => setReloadKey((key) => key + 1)}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />
        {showCol("bin_name") && (
          <Column
            field="bin_name"
            header={t("common.item_name", { item: t("admin.nav.bin_master") })}
            sortable
            body={(row: Bin) => <span className="font-semibold">{cap(row.bin_name)}</span>}
          />
        )}
        {showCol("bin_capacity") && columnState.isVisible("bin_capacity") && (
          <Column
            field="bin_capacity"
            header={t("common.bin_capacity")}
            sortable
            style={{ width: "8rem" }}
          />
        )}
        {columnState.isVisible("location") && locationColumn<Bin>({
          header: t("common.location"),
          levels: [
            showCol("panchayat_name") && {
              label: t("common.panchayat"),
              value: (row) => cap(row.panchayat_name || row.panchayat),
            },
            showCol("zone_name") && {
              label: t("admin.nav.zone"),
              value: (row) => cap(row.zone_name),
            },
            showCol("ward_name") && {
              label: t("admin.nav.ward"),
              value: (row) => cap(row.ward_name || row.ward),
            },
          ],
        })}
        {showCol("waste_type_name") && columnState.isVisible("waste_type_name") && (
          <Column
            field="waste_type_name"
            header={t("common.waste_type")}
            body={(row: Bin) => cap(wasteTypeTemplate(row))}
          />
        )}
        {showCol("qr_code") && columnState.isVisible("qr_code") && (
          <Column
            field="qr_code"
            header={t("admin.bin.qr_label")}
            body={(row: Bin) => qrTemplate(row)}
            style={{ width: "6rem", textAlign: "center" }}
          />
        )}
        {showCol("is_active") && (
          <Column
            field="is_active"
            header={t("common.status")}
            body={(row: Bin) => statusBodyTemplate(row)}
            style={{ width: "7.5rem" }}
          />
        )}
        <Column
          field="actions"
          header={t("common.actions")}
          body={(row: Bin) => actionBodyTemplate(row)}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <BinForm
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

      <QrPreviewDialog
        open={Boolean(selectedQrBin)}
        onOpenChange={(open) => !open && setSelectedQrBin(null)}
        title={t("admin.bin.qr_title")}
        qrImageUrl={selectedQrBin?.bin_qr}
        fileName={`${selectedQrBin?.unique_id || selectedQrBin?.bin_name || "bin"}_qr`}
        description={
          selectedQrBin && (
            <>
              <p className="font-semibold text-gray-800">
                {cap(selectedQrBin.bin_name)}
              </p>
              <p className="text-sm text-gray-500">{selectedQrBin.unique_id}</p>
            </>
          )
        }
      />
    </div>
  );
}
