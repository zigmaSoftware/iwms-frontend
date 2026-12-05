import type { CityRecord, CityWithRelations } from "./types";
import { lazy, Suspense, useEffect, useState, useMemo, useRef } from "react";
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
import { Building2, CheckCircle2, CircleSlash, Map as MapIcon } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { cityApi } from "@/helpers/admin";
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

// Add/Edit open in a slide-over; loaded on first open only.
const CityForm = lazy(() => import("./CityForm"));

const CITY_COLUMN_FIELDS: Record<string, string[]> = {
  country_name: ["country_id"],
  state_name: ["state_id"],
  district_name: ["district_id"],
  name: ["name"],
  is_active: ["is_active"],
};

export default function CityList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const { showColumn: showCol } = useFieldVisibility(
    "masters",
    "cities",
    CITY_COLUMN_FIELDS,
  );

  const [allCities, setAllCities] = useState<CityRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  // Add/Edit drawer. `key` bumps on every open so the form starts fresh, and
  // the form stays mounted after closing so its slide-out can play.
  const [formDrawer, setFormDrawer] = useState<{
    open: boolean;
    id: string | null;
    companyId: string | null;
    projectId: string | null;
    key: number;
  }>({ open: false, id: null, companyId: null, projectId: null, key: 0 });
  const openFormDrawer = (
    id: string | null,
    companyId: string | null,
    selectedProjectId: string | null,
  ) =>
    setFormDrawer((current) => ({
      open: true,
      id,
      companyId,
      projectId: selectedProjectId,
      key: current.key + 1,
    }));
  const closeFormDrawer = () =>
    setFormDrawer((current) => ({ ...current, open: false }));

  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      country_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      state_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      district_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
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

  const loadCities = async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;

      const data = await cityApi.readAll({ params });
      if (requestId !== requestIdRef.current) return;
      setAllCities(data as CityRecord[]);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      const errorData = (error as { response?: { data?: unknown } })?.response
        ?.data;
      Swal.fire({
        icon: "error",
        title: t("common.error"),
        text: String(errorData ?? error),
      });
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) return;
    if (!companyUniqueId && !isSuperAdmin) return;

    void loadCities();

    return () => {
      // Drop the in-flight response (same as the old `mounted` flag).
      requestIdRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length]);

  // Company/project scoping is now applied server-side (tenant users are
  // scoped automatically by the backend; superadmin scoping is passed via
  // company_id/project_id params above) — no client-side narrowing needed.
  const cities = useMemo(() => {
    if (isSuperAdmin && companies.length === 0) return [];
    if (!companyUniqueId && !isSuperAdmin) return [];

    return allCities;
  }, [allCities, companyUniqueId, companies.length, isSuperAdmin]);

  const getFilteredExportRows = (): CityRecord[] => {
    const search = globalFilterValue.trim().toLowerCase();
    return (cities as CityWithRelations[]).filter((city) => {
      if (statusValue !== "all") {
        const wantActive = statusValue === "active";
        if (Boolean(city.is_active) !== wantActive) return false;
      }
      if (!search) return true;
      return [city.name, city.country_name, city.state_name, city.district_name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));
    });
  };

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  const updateStatus = async (city: CityRecord, checked: boolean) => {
    const cityId = String(city.unique_id);
    setPendingStatusId(cityId);
    setIsUpdating(true);

    try {
      await cityApi.update(city.unique_id, { is_active: checked });
      setAllCities((current) =>
        current.map((item) =>
          item.unique_id === city.unique_id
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

  const statusTemplate = (city: CityRecord) => (
    <Switch
      checked={city.is_active}
      disabled={
        !canEdit || (isUpdating && pendingStatusId === String(city.unique_id))
      }
      onCheckedChange={(checked) => void updateStatus(city, checked)}
    />
  );

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await cityApi.delete(id, withDeleteReason(reason));
      setAllCities((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (city: CityRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => {
          const companyId = city.company_id ?? city.company_unique_id;
          const recordProjectId = city.project_id ?? city.project_unique_id;
          openFormDrawer(
            String(city.unique_id),
            companyId != null ? String(companyId) : null,
            recordProjectId != null ? String(recordProjectId) : null,
          );
        }}
        onDelete={() => void handleDelete(String(city.unique_id))}
      />
    </div>
  );

  const indexTemplate = (_: CityRecord, { rowIndex }: { rowIndex: number }) =>
    rowIndex + 1;

  // ===========================
  //   Toolbar: optional columns + Export slot in the page header
  // ===========================
  const columnState = useColumnVisibility(
    "cities",
    useMemo(
      () => [
        { key: "name", label: t("admin.nav.city"), locked: true },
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
  const detailFields: DetailField<CityWithRelations>[] = [
    { key: "country", label: t("admin.nav.country"), group: t("common.location"), value: (row) => cap(row.country_name ?? undefined), hidden: !showCol("country_name") || locationInRow },
    { key: "state", label: t("admin.nav.state"), group: t("common.location"), value: (row) => cap(row.state_name ?? undefined), hidden: !showCol("state_name") || locationInRow },
    { key: "district", label: t("admin.nav.district"), group: t("common.location"), value: (row) => cap(row.district_name ?? undefined), hidden: !showCol("district_name") || locationInRow },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
  ];

  const allCityRows = cities as CityWithRelations[];
  const activeCount = allCityRows.filter((row) => row.is_active).length;
  const districtCount = new Set(
    allCityRows.map((row) => row.district_name).filter(Boolean),
  ).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.city")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.city") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.city") })}
                onClick={() => openFormDrawer(null, companyUniqueId, projectId)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Building2}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.city")}`}
          value={allCityRows.length}
          loading={isLoading && allCityRows.length === 0}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeCount}
          loading={isLoading && allCityRows.length === 0}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={allCityRows.length - activeCount}
          loading={isLoading && allCityRows.length === 0}
          trendTone={allCityRows.length - activeCount > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={MapIcon}
          tone="blue"
          label={t("admin.nav.district")}
          value={districtCount}
          loading={isLoading && allCityRows.length === 0}
        />
      </StatGrid>

      <ExpandableDataTable<CityWithRelations>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.city"),
            })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        loadExportRows={async () => getFilteredExportRows()}
        value={allCityRows}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading && cities.length === 0}
        filters={filters}
        onFilter={onFilter}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.city"),
        })}
        globalFilterFields={[
          "name",
          "country_name",
          "state_name",
          "district_name",
          "company_name",
          "project_name",
        ]}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadCities()}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />
        {showCol("name") && (
          <Column
            field="name"
            header={t("admin.nav.city")}
            body={(r: CityWithRelations) => <span className="font-semibold">{cap(r.name)}</span>}
            sortable
          />
        )}
        {locationInRow && locationColumn<CityWithRelations>({
          header: t("common.location"),
          levels: [
            showCol("country_name") && {
              label: t("admin.nav.country"),
              value: (row) => cap(row.country_name ?? undefined),
            },
            showCol("state_name") && {
              label: t("admin.nav.state"),
              value: (row) => cap(row.state_name ?? undefined),
            },
            showCol("district_name") && {
              label: t("admin.nav.district"),
              value: (row) => cap(row.district_name ?? undefined),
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
          <CityForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={formDrawer.companyId}
            initialProjectId={formDrawer.projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadCities();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
