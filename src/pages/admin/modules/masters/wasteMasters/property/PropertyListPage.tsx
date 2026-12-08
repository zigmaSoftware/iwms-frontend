import { lazy, Suspense, useEffect, useMemo, useState, useRef } from "react";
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
import { Building2, CheckCircle2, CircleSlash, Home } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { adminApi } from "@/helpers/admin/registry";
import type { PropertyRecord } from "./types";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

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

  return fallback;
};

const PROPERTY_COLUMN_FIELDS: Record<string, string[]> = {
  property_name: ["property_name"],
  is_active: ["is_active"],
};

// Add/Edit open in a slide-over; loaded on first open only.
const PropertyForm = lazy(() => import("./PropertyForm"));

export default function PropertyList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const requestIdRef = useRef(0);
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
  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      property_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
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

  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "masters",
    "properties",
    PROPERTY_COLUMN_FIELDS,
  );

  const loadProperties = async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;

      const response = await adminApi.properties.readAll({ params });
      if (requestId !== requestIdRef.current) return;
      const list = Array.isArray(response)
        ? response
        : ((response as { results?: PropertyRecord[] })?.results ?? []);
      setProperties(list as PropertyRecord[]);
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

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) return;
    if (!companyUniqueId && !isSuperAdmin) return;

    void loadProperties();
  }, [companyUniqueId, projectId, isSuperAdmin, companies.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Company/project scoping is now applied server-side (tenant users are
  // scoped automatically by the backend; superadmin scoping is passed via
  // company_id/project_id params above) — no client-side narrowing needed.
  const filteredProperties: PropertyRecord[] =
    (isSuperAdmin && companies.length === 0) ||
    (!companyUniqueId && !isSuperAdmin)
      ? []
      : properties;

  const exportRows = filteredProperties.filter((row) => {
    if (statusValue !== "all" && row.is_active !== (statusValue === "active"))
      return false;
    const search = globalFilterValue.trim().toLowerCase();
    return (
      !search ||
      [row.property_name, row.company_name, row.project_name].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(search),
      )
    );
  });

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  const statusTemplate = (row: PropertyRecord) => {
    const updateStatus = async (value: boolean) => {
      try {
        setUpdatingStatusId(String(row.unique_id));
        await adminApi.properties.update(
          row.unique_id,
          filterPayload({ is_active: value }),
        );
        setProperties((current) =>
          current.map((property) =>
            property.unique_id === row.unique_id
              ? { ...property, is_active: value }
              : property,
          ),
        );
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } catch (err) {
        Swal.fire({
          icon: "error",
          title: t("common.error"),
          text: extractErrorMessage(err, t("common.update_status_failed")),
        });
      } finally {
        setUpdatingStatusId(null);
      }
    };

    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || updatingStatusId === String(row.unique_id)}
        onCheckedChange={updateStatus}
      />
    );
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await adminApi.properties.delete(id, withDeleteReason(reason));
      setProperties((current) =>
        current.filter((property) => property.unique_id !== id),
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
        text: extractErrorMessage(error, t("common.request_failed")),
      });
    }
  };

  const actionTemplate = (row: PropertyRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(String(row.unique_id))}
        onDelete={() => void handleDelete(String(row.unique_id))}
      />
    </div>
  );

  const indexTemplate = (
    _: PropertyRecord,
    { rowIndex }: { rowIndex: number },
  ) => rowIndex + 1;

  // Optional columns (Columns menu); hidden ones move into the expand panel.
  const columnState = useColumnVisibility(
    "properties",
    useMemo(
      () => [
        { key: "property_name", label: t("admin.nav.property"), locked: true },
        { key: "company_name", label: t("admin.nav.company"), defaultVisible: false },
        { key: "project_name", label: t("admin.nav.project") },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const detailFields: DetailField<PropertyRecord>[] = [
    {
      key: "company",
      label: t("admin.nav.company"),
      group: t("common.ui_kit.details"),
      value: (row) => row.company_name ?? "",
      hidden: columnState.isVisible("company_name"),
    },
    {
      key: "project",
      label: t("admin.nav.project"),
      group: t("common.ui_kit.details"),
      value: (row) => row.project_name ?? "",
      hidden: columnState.isVisible("project_name"),
    },
  ];

  const activeCount = filteredProperties.filter((row) => row.is_active).length;
  const projectCount = new Set(
    filteredProperties.map((row) => row.project_name).filter(Boolean),
  ).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.property")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.property") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.property") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Home}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.property")}`}
          value={filteredProperties.length}
          loading={isLoading && filteredProperties.length === 0}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeCount}
          loading={isLoading}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={filteredProperties.length - activeCount}
          loading={isLoading}
          trendTone={filteredProperties.length - activeCount > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Building2}
          tone="blue"
          label={t("admin.nav.project")}
          value={projectCount}
          loading={isLoading}
        />
      </StatGrid>

      <ExpandableDataTable<PropertyRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.property"),
            })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        value={filteredProperties}
        exportRows={exportRows}
        exportSheetName="Properties"
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        filters={filters}
        onFilter={onFilter}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.property"),
        })}
        globalFilterFields={["property_name", "company_name", "project_name"]}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadProperties()}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        {showCol("property_name") && (
          <Column
            field="property_name"
            header={t("common.item_name", { item: t("admin.nav.property") })}
            sortable
            body={(row: PropertyRecord) => (
              <span className="font-semibold">{cap(row.property_name)}</span>
            )}
          />
        )}

        {columnState.isVisible("company_name") && (
          <Column
            field="company_name"
            header={t("admin.nav.company")}
            sortable
            body={(row: PropertyRecord) => row.company_name ?? ""}
          />
        )}

        {columnState.isVisible("project_name") && (
          <Column
            field="project_name"
            header={t("admin.nav.project")}
            sortable
            body={(row: PropertyRecord) => row.project_name ?? ""}
          />
        )}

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
          <PropertyForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadProperties();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
