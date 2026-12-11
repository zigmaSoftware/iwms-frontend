import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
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
import { Building2, CheckCircle2, CircleSlash, Layers } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { zoneApi } from "@/helpers/admin";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";
import {
  exportRecordsToExcel,
  getAdminScreenExcelFilename,
} from "@/utils/exportExcel";
import type { ZoneListRecord } from "./types";

// Add/Edit open in a slide-over; loaded on first open only.
const ZoneForm = lazy(() => import("./ZoneForm"));

const ZONE_COLUMN_FIELDS: Record<string, string[]> = {
  city_name: ["city_id"],
  zone_name: ["zone_name"],
  is_active: ["is_active"],
};

// ===========================
//   Component
// ===========================
export default function ZoneList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const { showColumn: showCol } = useFieldVisibility(
    "masters",
    "zones",
    ZONE_COLUMN_FIELDS,
  );

  const [allZones, setAllZones] = useState<ZoneListRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const requestIdRef = useRef(0);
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

  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      city_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      zone_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
    },
  });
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

  const loadZones = async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;

      const data = await zoneApi.readAll({ params });
      if (requestId === requestIdRef.current) setAllZones(data as ZoneListRecord[]);
    } catch (error) {
      if (requestId === requestIdRef.current) {
        const errorData = (error as { response?: { data?: unknown } })
          ?.response?.data;
        Swal.fire({
          icon: "error",
          title: t("common.error"),
          text: String(errorData ?? error),
        });
      }
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) return;
    if (!companyUniqueId && !isSuperAdmin) return;

    void loadZones();

    return () => {
      // Drop the in-flight response (same as the old `mounted` flag).
      requestIdRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length]);

  // Company/project scoping is now applied server-side (tenant users are
  // scoped automatically by the backend; superadmin scoping is passed via
  // company_id/project_id params above) — no client-side narrowing needed.
  const zones: ZoneListRecord[] =
    (isSuperAdmin && companies.length === 0) ||
    (!companyUniqueId && !isSuperAdmin)
      ? []
      : Array.isArray(allZones)
        ? (allZones as unknown as ZoneListRecord[])
        : [];

  // ===========================
  //   Export (respects current search/status filters)
  // ===========================

  const getFilteredExportRows = (): ZoneListRecord[] => {
    const search = globalFilterValue.trim().toLowerCase();
    return zones.filter((zone) => {
      if (statusValue !== "all") {
        const wantActive = statusValue === "active";
        if (Boolean(zone.is_active) !== wantActive) return false;
      }
      if (!search) return true;
      return [
        zone.zone_name,
        zone.city_name,
        zone.district_name,
        zone.state_name,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));
    });
  };

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  // ===========================
  //   Toggle Status
  // ===========================
  const updateStatus = async (row: ZoneListRecord, checked: boolean) => {
    const id = String(row.unique_id);
    setPendingStatusId(id);
    setIsUpdating(true);

    try {
      await zoneApi.update(row.unique_id, { is_active: checked });

      setAllZones((current) =>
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
    } catch (error) {
      console.error("Status update failed:", error);
      Swal.fire({
        icon: "error",
        title: t("common.error"),
        text: t("common.update_status_failed"),
      });
    } finally {
      setPendingStatusId(null);
      setIsUpdating(false);
    }
  };

  const statusTemplate = (row: ZoneListRecord) => (
    <Switch
      checked={row.is_active}
      disabled={
        !canEdit || (isUpdating && pendingStatusId === String(row.unique_id))
      }
      onCheckedChange={(checked) => void updateStatus(row, checked)}
    />
  );

  // ===========================
  //   Actions
  // ===========================
  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await zoneApi.delete(id, withDeleteReason(reason));
      setAllZones((current) => current.filter((item) => item.unique_id !== id));
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      const errorData = (error as { response?: { data?: unknown } })?.response
        ?.data;
      Swal.fire({
        icon: "error",
        title: t("common.delete_failed"),
        text: String(errorData ?? t("common.request_failed")),
      });
    }
  };

  const actionTemplate = (row: ZoneListRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (
    _: ZoneListRecord,
    { rowIndex }: { rowIndex: number },
  ) => rowIndex + 1;

  // ===========================
  //   Toolbar: optional columns + Export slot in the page header
  // ===========================
  const columnState = useColumnVisibility(
    "zones",
    useMemo(
      () => [
        { key: "zone_name", label: t("admin.nav.zone"), locked: true },
        { key: "location", label: t("common.location") },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  // ===========================
  //   Detail panel (fields not in the main row)
  // ===========================
  const locationInRow = columnState.isVisible("location");
  const detailFields: DetailField<ZoneListRecord>[] = [
    { key: "city", label: t("admin.nav.city"), group: t("common.location"), value: (row) => cap(row.city_name), hidden: !showCol("city_name") || locationInRow },
    { key: "district", label: t("admin.nav.district"), group: t("common.location"), value: (row) => cap(row.district_name), field: "district_name", hidden: locationInRow },
    { key: "state", label: t("admin.nav.state"), group: t("common.location"), value: (row) => cap(row.state_name), field: "state_name" },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
  ];

  const activeCount = zones.filter((row) => row.is_active).length;
  const cityCount = new Set(zones.map((row) => row.city_name).filter(Boolean)).size;
  const statsLoading = isLoading && zones.length === 0;

  // ===========================
  //   UI
  // ===========================
  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.zone")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.zone") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.zone") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Layers}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.zone")}`}
          value={zones.length}
          loading={statsLoading}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeCount}
          loading={statsLoading}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={zones.length - activeCount}
          loading={statsLoading}
          trendTone={zones.length - activeCount > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Building2}
          tone="blue"
          label={t("admin.nav.city")}
          value={cityCount}
          loading={statsLoading}
        />
      </StatGrid>

      <ExpandableDataTable<ZoneListRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.zone"),
            })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        loadExportRows={async () => getFilteredExportRows()}
        value={zones}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading && zones.length === 0}
        filters={filters}
        onFilter={onFilter}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.zone"),
        })}
        globalFilterFields={[
          "zone_name",
          "city_name",
          "district_name",
          "state_name",
          "company_name",
          "project_name",
        ]}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadZones()}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        {showCol("zone_name") && (
          <Column
            field="zone_name"
            header={t("admin.nav.zone")}
            sortable
            body={(row: ZoneListRecord) => <span className="font-semibold">{cap(row.zone_name)}</span>}
          />
        )}

        {locationInRow && locationColumn<ZoneListRecord>({
          header: t("common.location"),
          levels: [
            showCol("city_name") && {
              label: t("admin.nav.city"),
              value: (row) => cap(row.city_name),
            },
            // Second level like Ward (City + Zone): a zone without a city
            // still shows where it is instead of "-".
            {
              label: t("admin.nav.district"),
              value: (row) => cap(row.district_name),
            },
          ],
        })}

        {showCol("is_active") && (
          <Column
            header={t("common.status")}
            body={statusTemplate}
            style={{ width: "7.5rem" }}
          />
        )}

        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <ZoneForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadZones();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
