import type { CollectionPointRecord } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFormDrawerState } from "@/hooks/useFormDrawerState";

// Add/Edit open in the right-hand sheet; loaded on first open only.
const CollectionPointForm = lazy(() => import("./CollectionPointForm"));
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

import { Column } from "primereact/column";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { useScreenAccess } from "@/contexts/screenPermission";
import { Switch } from "@/components/ui/switch";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { collectionPointApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import {
  combineFilters,
  useOptionFilter,
  useStatusFilter,
} from "@/components/filters/useOptionFilter";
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
import { CheckCircle2, MapPinned, MapPin, Route } from "lucide-react";

const toDisplay = (value: unknown): string =>
  value === null || value === undefined || String(value).trim() === ""
    ? "-"
    : String(value);

const toOptionalString = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);

const toRecordList = (value: unknown): CollectionPointRecord[] => {
  if (Array.isArray(value)) return value as CollectionPointRecord[];
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { results?: unknown }).results)
  ) {
    return (value as { results: CollectionPointRecord[] }).results;
  }
  return [];
};

// Translation keys (translated at render time).
const COLLECTION_TYPE_LABEL_KEYS: Record<string, string> = {
  bin_collection: "admin.collection_point.type_bin_collection",
  household_collection: "admin.collection_point.type_household_collection",
};

const SORTABLE_FIELDS = new Set(["cp_name", "collection_type", "is_active"]);

const COLLECTION_POINT_COLUMN_FIELDS: Record<string, string[]> = {
  cp_name: ["cp_name", "collection_point_name", "name"],
  company_name: ["company_id", "company_name"],
  project_name: ["project_id", "project_name"],
  state_name: ["state_id", "state_name"],
  district_name: ["district_id", "district_name"],
  city_name: ["city_id", "city_name"],
  panchayat_name: ["panchayat_id", "panchayat_name"],
  zone_name: ["zone_id", "zone_name"],
  ward_name: ["ward_id", "ward_name"],
  latitude: ["latitude"],
  longitude: ["longitude"],
  is_active: ["is_active"],
};

export default function CollectionPointListPage() {
  const { t } = useTranslation();
  // Add/Edit open in the right-hand sheet.
  const { drawer, openDrawer, closeDrawer } = useFormDrawerState();
  const { canAdd, canEdit } = useScreenAccess();
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [records, setRecords] = useState<CollectionPointRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const requestIdRef = useRef(0);
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);
  const location = useLocation();
  const restoredState = location.state as {
    companyUniqueId?: string;
    projectId?: string;
  } | null;
  const resetPage = () => setFirst(0);
  const companyProject = useCompanyProjectFilter(resetPage, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const companyUniqueId = companyProject.companyId;
  const projectId = companyProject.projectId;
  const { companies, isSuperAdmin } = companyProject.selection;

  const collectionTypeFilter = useOptionFilter({
    param: "collection_type",
    label: t("admin.collection_point.collection_type"),
    options: [
      { value: "bin_collection", label: t("admin.collection_point.type_bin_collection") },
    ],
    allLabel: t("admin.collection_point.all_types"),
    onAppliedChange: resetPage,
  });
  const statusFilter = useStatusFilter(resetPage);

  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "masters",
    "collection-points",
    COLLECTION_POINT_COLUMN_FIELDS,
  );

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  const loadRows = async (
    page: number,
    limit: number,
    search: string,
    order?: string,
  ) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setRecords([]);
    try {
      const response = await collectionPointApi.readAllwithPaginated(
        page,
        limit,
        {
          params: {
            company_id: companyUniqueId,
            project_id: projectId || undefined,
            ...collectionTypeFilter.applied,
            ...(search ? { search } : {}),
            ...(order ? { ordering: order } : {}),
          },
        },
      );
      if (requestId !== requestIdRef.current) return;
      setRecords(toRecordList(response));
      setTotalRecords(
        typeof response?.count === "number"
          ? response.count
          : toRecordList(response).length,
      );
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      console.error("Failed to fetch collection points", error);
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) return;
    if (!companyUniqueId && !isSuperAdmin) return;

    void loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    companyUniqueId,
    projectId,
    isSuperAdmin,
    companies.length,
    collectionTypeFilter.value,
    first,
    rowsPerPage,
    searchTerm,
    ordering,
  ]);

  // Company/project and collection-type scoping are applied server-side
  // (tenant users are scoped automatically by the backend; superadmin
  // scoping and the collection-type filter are passed via query params
  // above) — only the local status filter still needs to be applied
  // client-side, since the backend has no is_active filter param.
  const rows = (() => {
    if (isSuperAdmin && companies.length === 0)
      return [] as CollectionPointRecord[];
    if (!companyUniqueId && !isSuperAdmin) return [] as CollectionPointRecord[];

    return records.filter(statusFilter.matches);
  })();

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  const onGlobalFilterChange = (value: string) => {
    setGlobalFilterValue(value);
  };

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  // Excel export needs the full filtered dataset, not just the current page,
  // so it re-fetches every page (readAllForExport) with the same server-side
  // filters used by the table, then applies the client-only status filter.
  const getFilteredExportRows = async (): Promise<CollectionPointRecord[]> => {
    const data = await collectionPointApi.readAllForExport({
      params: {
        company_id: companyUniqueId,
        project_id: projectId || undefined,
        ...collectionTypeFilter.applied,
        ...(searchTerm ? { search: searchTerm } : {}),
        ...(ordering ? { ordering } : {}),
      },
    });
    const exportRows = data as CollectionPointRecord[];
    return exportRows.filter(statusFilter.matches);
  };

  const indexTemplate = (
    _: CollectionPointRecord,
    { rowIndex }: { rowIndex: number },
  ) => rowIndex + 1;

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await collectionPointApi.delete(id, withDeleteReason(reason));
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

  const actionTemplate = (row: CollectionPointRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openDrawer(String(row.unique_id))}
        onDelete={() => void handleDelete(String(row.unique_id))}
      />
    </div>
  );

  const statusTemplate = (row: CollectionPointRecord) => {
    const updateStatus = async (value: boolean) => {
      try {
        setPendingStatusId(String(row.unique_id));
        setIsUpdating(true);
        await collectionPointApi.update(
          row.unique_id,
          filterPayload({ is_active: value }) as { is_active: boolean },
        );
        setRecords((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id
              ? { ...item, is_active: value }
              : item,
          ),
        );
      } catch (error) {
        console.error("Failed to update collection point status", error);
      } finally {
        setPendingStatusId(null);
        setIsUpdating(false);
      }
    };

    return (
      <Switch
        checked={Boolean(row.is_active)}
        disabled={
          !canEdit || (isUpdating && pendingStatusId === String(row.unique_id))
        }
        onCheckedChange={updateStatus}
      />
    );
  };

  const cap = (str?: string | null) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  const columnState = useColumnVisibility(
    "collection-points",
    useMemo(
      () => [
        { key: "location", label: t("common.location") },
        { key: "coordinates", label: t("admin.collection_point.coordinates") },
        { key: "status", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const activeCount = rows.filter((row) => row.is_active).length;
  const wardCount = new Set(
    rows.flatMap((row) => (Array.isArray(row.wards) ? row.wards.map((ward) => ward.unique_id) : [])),
  ).size;
  const detailFields: DetailField<CollectionPointRecord>[] = [
    { key: "location", group: t("common.location"), label: t("common.location"), value: (row) => [row.state_name, row.district_name, row.city_name, row.panchayat_name ?? row.zone_name].filter(Boolean).join(" · "), hidden: columnState.isVisible("location") },
    { key: "wards", group: t("common.location"), label: t("admin.nav.ward"), value: (row) => Array.isArray(row.wards) ? row.wards.map((ward) => ward.ward_name).filter(Boolean).join(", ") : toDisplay(row.ward_name) },
    { key: "latitude", group: t("admin.collection_point.coordinates"), label: t("admin.collection_point.lat_short"), value: (row) => toDisplay(row.latitude), hidden: columnState.isVisible("coordinates") },
    { key: "longitude", group: t("admin.collection_point.coordinates"), label: t("admin.collection_point.long_short"), value: (row) => toDisplay(row.longitude), hidden: columnState.isVisible("coordinates") },
    { key: "company", group: t("common.ui_kit.details"), label: t("common.company"), value: (row) => toDisplay(row.company_name) },
    { key: "project", group: t("common.ui_kit.details"), label: t("common.project"), value: (row) => toDisplay(row.project_name) },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.collection_point")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.collection_point") })}
        actions={<><ExportSlot slotRef={setExportSlot} />{canAdd ? <AddButton label={t("common.add_item", { item: t("admin.nav.collection_point") })} onClick={() => openDrawer(null)} /> : null}</>}
      />

      <StatGrid>
        <StatCard index={0} icon={MapPin} label={t("admin.nav.collection_point")} value={totalRecords} loading={isLoading && totalRecords === 0} trend={t("common.ui_kit.across_all_pages")} />
        <StatCard index={1} icon={CheckCircle2} tone="primary" label={t("common.ui_kit.active")} value={activeCount} loading={isLoading} trend={t("common.ui_kit.on_this_page")} />
        <StatCard index={2} icon={MapPinned} tone="secondary" label={t("admin.nav.ward")} value={wardCount} loading={isLoading} trend={t("common.ui_kit.on_this_page")} />
        <StatCard index={3} icon={Route} tone="blue" label={t("admin.collection_point.collection_type")} value={rows.length} loading={isLoading} trend={t("common.ui_kit.on_this_page")} />
      </StatGrid>

      <ExpandableDataTable<CollectionPointRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.collection_point"),
            })}
          />
        }
        filterPanel={combineFilters(
          companyProject,
          collectionTypeFilter,
          statusFilter,
        )}
        loadExportRows={async () => getFilteredExportRows()}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => void loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering)}
        value={rows}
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
        fitWidth
        className="p-datatable-sm"
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.collection_point"),
        })}
        detailFields={detailFields}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "5%" }}
        />
        <Column
          field={showCol("cp_name") ? "cp_name" : "collection_type"}
          header={
            showCol("cp_name") ? t("admin.nav.collection_point") : t("admin.collection_point.collection_type")
          }
          sortable={SORTABLE_FIELDS.has(
            showCol("cp_name") ? "cp_name" : "collection_type",
          )}
          style={{ width: "28%" }}
          body={(row: CollectionPointRecord) => {
            const type = row.collection_type;
            const isBin = !type || type === "bin_collection";
            return (
              <div className="min-w-0">
                <div className="truncate font-bold">{showCol("cp_name") && cap(toOptionalString(row.cp_name ?? row.collection_point_name))}</div>
                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${isBin ? "bg-blue-100 text-blue-800" : "bg-purple-100 text-purple-800"}`}>{t(COLLECTION_TYPE_LABEL_KEYS[type ?? "bin_collection"] ?? "", { defaultValue: type ?? "" })}</span>
              </div>
            );
          }}
        />
        {columnState.isVisible("location") && locationColumn<CollectionPointRecord>({
          header: t("common.location"),
          style: { width: "32%" },
          levels: [
            showCol("state_name") && {
              label: t("common.state"),
              value: (row) => cap(toOptionalString(row.state_name)),
            },
            showCol("district_name") && {
              label: t("common.district"),
              value: (row) => cap(toOptionalString(row.district_name)),
            },
            showCol("city_name") && {
              label: t("common.city"),
              value: (row) => cap(toOptionalString(row.city_name)),
            },
            showCol("panchayat_name") && {
              label: t("common.panchayat"),
              value: (row) => toOptionalString(row.panchayat_name),
            },
            showCol("zone_name") && {
              label: t("admin.nav.zone"),
              value: (row) => toOptionalString(row.zone_name),
            },
            showCol("ward_name") && {
              label: t("admin.nav.ward"),
              value: (row) => {
                const wards = row.wards as
                  | { unique_id: string; ward_name: string }[]
                  | undefined;
                if (wards && wards.length > 0) {
                  return (
                    <div className="flex flex-wrap gap-1">
                      {wards.map((w) => (
                        <span
                          key={w.unique_id}
                          className="inline-block bg-green-100 text-green-800 text-xs font-medium px-2 py-0.5 rounded-full"
                        >
                          {cap(w.ward_name)}
                        </span>
                      ))}
                    </div>
                  );
                }
                return toOptionalString(row.ward_name);
              },
            },
          ],
        })}
        {columnState.isVisible("coordinates") && (showCol("latitude") || showCol("longitude")) && (
          <Column
            field="latitude"
            header={t("admin.collection_point.coordinates")}
            style={{ width: "17%" }}
            body={(row: CollectionPointRecord) => (
              <div className="space-y-1 text-xs"><div>{showCol("latitude") ? `${t("admin.collection_point.lat_short")}: ${toDisplay(row.latitude)}` : null}</div><div>{showCol("longitude") ? `${t("admin.collection_point.long_short")}: ${toDisplay(row.longitude)}` : null}</div></div>
            )}
          />
        )}
        {showCol("is_active") && (
          <Column
            header={t("common.status")}
            body={statusTemplate}
            style={{ width: "10%" }}
          />
        )}
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "8%", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {drawer.key > 0 && (
        <Suspense fallback={null}>
          <CollectionPointForm
            key={drawer.key}
            variant="drawer"
            open={drawer.open}
            recordId={drawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeDrawer}
            onSaved={() => {
              closeDrawer();
              void loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
