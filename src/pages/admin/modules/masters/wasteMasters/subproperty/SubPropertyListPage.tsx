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
import { CheckCircle2, CircleSlash, Home, Layers } from "lucide-react";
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
import type { SubPropertyRecord } from "./types";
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

const SUB_PROPERTY_COLUMN_FIELDS: Record<string, string[]> = {
  property_name: ["property_id"],
  sub_property_name: ["sub_property_name"],
  is_active: ["is_active"],
};

// Add/Edit open in a slide-over; loaded on first open only.
const SubPropertyForm = lazy(() => import("./SubPropertyForm"));

export default function SubPropertyList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const [subProperties, setSubProperties] = useState<SubPropertyRecord[]>([]);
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
      sub_property_name: {
        value: null,
        matchMode: FilterMatchMode.STARTS_WITH,
      },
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
    "sub-properties",
    SUB_PROPERTY_COLUMN_FIELDS,
  );

  const loadSubProperties = async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;

      const response = await adminApi.subProperties.readAll({ params });
      if (requestId !== requestIdRef.current) return;
      setSubProperties(
        (Array.isArray(response)
          ? response
          : ((response as { results?: SubPropertyRecord[] })?.results ??
            [])) as SubPropertyRecord[],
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

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) return;
    if (!companyUniqueId && !isSuperAdmin) return;

    void loadSubProperties();
  }, [companyUniqueId, projectId, isSuperAdmin, companies.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Company/project scoping is now applied server-side (tenant users are
  // scoped automatically by the backend; superadmin scoping is passed via
  // company_id/project_id params above) — no client-side narrowing needed.
  const filteredSubProperties: SubPropertyRecord[] =
    (isSuperAdmin && companies.length === 0) ||
    (!companyUniqueId && !isSuperAdmin)
      ? []
      : subProperties;

  const exportRows = filteredSubProperties.filter((row) => {
    if (statusValue !== "all" && row.is_active !== (statusValue === "active"))
      return false;
    const search = globalFilterValue.trim().toLowerCase();
    return (
      !search ||
      [row.sub_property_name, row.property_name].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(search),
      )
    );
  });

  const cap = (s?: string | null) =>
    s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "";

  const statusTemplate = (row: SubPropertyRecord) => {
    const updateStatus = async (value: boolean) => {
      try {
        setUpdatingStatusId(String(row.unique_id));
        await adminApi.subProperties.update(
          row.unique_id,
          filterPayload({ is_active: value }),
        );
        setSubProperties((current) =>
          current.map((subProperty) =>
            subProperty.unique_id === row.unique_id
              ? { ...subProperty, is_active: value }
              : subProperty,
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
      await adminApi.subProperties.delete(id, withDeleteReason(reason));
      setSubProperties((current) =>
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

  const actionTemplate = (row: SubPropertyRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(String(row.unique_id))}
        onDelete={() => void handleDelete(String(row.unique_id))}
      />
    </div>
  );

  const indexTemplate = (
    _: SubPropertyRecord,
    { rowIndex }: { rowIndex: number },
  ) => rowIndex + 1;

  // Optional columns (Columns menu); hidden ones move into the expand panel.
  const columnState = useColumnVisibility(
    "sub-properties",
    useMemo(
      () => [
        { key: "sub_property_name", label: t("admin.nav.sub_property"), locked: true },
        { key: "property_name", label: t("admin.nav.property") },
        { key: "project_name", label: t("admin.nav.project"), defaultVisible: false },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const textOf = (value: unknown) =>
    value === null || value === undefined ? "" : String(value);

  const detailFields: DetailField<SubPropertyRecord>[] = [
    {
      key: "property",
      label: t("admin.nav.property"),
      group: t("common.ui_kit.details"),
      value: (row) => cap(row.property_name),
      hidden: !showCol("property_name") || columnState.isVisible("property_name"),
    },
    {
      key: "company",
      label: t("admin.nav.company"),
      group: t("common.ui_kit.details"),
      value: (row) => textOf(row.company_name),
    },
    {
      key: "project",
      label: t("admin.nav.project"),
      group: t("common.ui_kit.details"),
      value: (row) => textOf(row.project_name),
      hidden: columnState.isVisible("project_name"),
    },
  ];

  const activeCount = filteredSubProperties.filter((row) => row.is_active).length;
  const propertyCount = new Set(
    filteredSubProperties.map((row) => row.property_name).filter(Boolean),
  ).size;

  /* ================= UI ================= */
  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.sub_property")}
        subtitle={t("common.manage_item_records", {
          item: t("admin.nav.sub_property"),
        })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.sub_property") })}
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
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.sub_property")}`}
          value={filteredSubProperties.length}
          loading={isLoading && filteredSubProperties.length === 0}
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
          value={filteredSubProperties.length - activeCount}
          loading={isLoading}
          trendTone={filteredSubProperties.length - activeCount > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Home}
          tone="blue"
          label={t("admin.nav.property")}
          value={propertyCount}
          loading={isLoading}
        />
      </StatGrid>

      <ExpandableDataTable<SubPropertyRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.sub_property"),
            })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        value={filteredSubProperties}
        exportRows={exportRows}
        exportSheetName="SubProperties"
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
          item: t("admin.nav.sub_property"),
        })}
        globalFilterFields={[
          "sub_property_name",
          "property_name",
          "company_name",
          "project_name",
        ]}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadSubProperties()}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        {showCol("sub_property_name") && (
          <Column
            field="sub_property_name"
            header={t("admin.nav.sub_property")}
            sortable
            body={(row: SubPropertyRecord) => (
              <span className="font-semibold">{cap(row.sub_property_name)}</span>
            )}
          />
        )}

        {showCol("property_name") && columnState.isVisible("property_name") && (
          <Column
            field="property_name"
            header={t("admin.nav.property")}
            sortable
            body={(row: SubPropertyRecord) => cap(row.property_name)}
          />
        )}

        {columnState.isVisible("project_name") && (
          <Column
            field="project_name"
            header={t("admin.nav.project")}
            sortable
            body={(row: SubPropertyRecord) => textOf(row.project_name)}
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
          <SubPropertyForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadSubProperties();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
