import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
import { Building2, CheckCircle2, CircleSlash, Recycle } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { wasteTypeApi } from "@/helpers/admin";
import type { WasteTypeListRecord } from "./types";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

const WASTE_TYPE_COLUMN_FIELDS: Record<string, string[]> = {
  waste_type_name: ["waste_type_name", "name"],
  company_name: ["company_id", "company_name"],
  project_name: ["project_id", "project_name"],
  is_active: ["is_active"],
};

// Add/Edit open in a slide-over; loaded on first open only.
const WasteTypeForm = lazy(() => import("./WasteTypeForm"));

export default function WasteTypeListPage() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const [allWasteTypes, setAllWasteTypes] = useState<WasteTypeListRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const requestIdRef = useRef(0);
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
  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      waste_type_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      company_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      project_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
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
    "waste-types",
    WASTE_TYPE_COLUMN_FIELDS,
  );

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) return;
    if (!companyUniqueId && !isSuperAdmin) return;

    let mounted = true;

    const loadWasteTypes = async () => {
      const requestId = ++requestIdRef.current;
      setIsLoading(true);
      try {
        const data = await wasteTypeApi.readAll({
          params: {
            company_id: companyUniqueId,
            project_id: projectId || undefined,
          },
        });
        if (!mounted || requestId !== requestIdRef.current) return;
        setAllWasteTypes(data as WasteTypeListRecord[]);
      } finally {
        if (mounted && requestId === requestIdRef.current) setIsLoading(false);
      }
    };

    void loadWasteTypes();

    return () => {
      mounted = false;
    };
  }, [companyUniqueId, projectId, isSuperAdmin, companies.length, reloadKey]);

  // Company/project scoping is now applied server-side (tenant users are
  // scoped automatically by the backend; superadmin scoping is passed via
  // company_id/project_id params above) — no client-side narrowing needed.
  const rows: WasteTypeListRecord[] =
    (isSuperAdmin && companies.length === 0) ||
    (!companyUniqueId && !isSuperAdmin)
      ? []
      : Array.isArray(allWasteTypes)
        ? allWasteTypes
        : [];

  const exportRows = rows.filter((row) => {
    if (
      statusValue !== "all" &&
      Boolean(row.is_active) !== (statusValue === "active")
    )
      return false;
    const search = globalFilterValue.trim().toLowerCase();
    return (
      !search ||
      Object.values(row).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(search),
      )
    );
  });

  const indexTemplate = (
    _: WasteTypeListRecord,
    { rowIndex }: { rowIndex: number },
  ) => rowIndex + 1;

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await wasteTypeApi.delete(id, withDeleteReason(reason));
      setAllWasteTypes((current) =>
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

  const actionTemplate = (row: WasteTypeListRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const statusTemplate = (row: WasteTypeListRecord) => {
    const updateStatus = async (value: boolean) => {
      try {
        setPendingStatusId(String(row.unique_id));
        setIsUpdating(true);
        await wasteTypeApi.update(
          row.unique_id,
          filterPayload({ is_active: value }) as { is_active: boolean },
        );
        setAllWasteTypes((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id
              ? { ...item, is_active: value }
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
        console.error("Failed to update waste type status", error);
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

  const cap = (str?: string) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";

  // Optional columns (Columns menu); hidden ones move into the expand panel.
  const columnState = useColumnVisibility(
    "waste-types",
    useMemo(
      () => [
        { key: "waste_type_name", label: t("common.waste_type"), locked: true },
        { key: "company_name", label: t("admin.nav.company") },
        { key: "project_name", label: t("admin.nav.project") },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const detailFields: DetailField<WasteTypeListRecord>[] = [
    {
      key: "company",
      label: t("admin.nav.company"),
      group: t("common.ui_kit.details"),
      value: (row) => cap(row.company_name),
      hidden: !showCol("company_name") || columnState.isVisible("company_name"),
    },
    {
      key: "project",
      label: t("admin.nav.project"),
      group: t("common.ui_kit.details"),
      value: (row) => cap(row.project_name),
      hidden: !showCol("project_name") || columnState.isVisible("project_name"),
    },
  ];

  const activeCount = rows.filter((row) => row.is_active).length;
  const projectCount = new Set(rows.map((row) => row.project_name).filter(Boolean)).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("common.waste_type")}
        subtitle={t("common.manage_item_records", { item: t("common.waste_type") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("common.waste_type") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Recycle}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("common.waste_type")}`}
          value={rows.length}
          loading={isLoading && rows.length === 0}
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
          value={rows.length - activeCount}
          loading={isLoading}
          trendTone={rows.length - activeCount > 0 ? "amber" : "neutral"}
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

      <ExpandableDataTable<WasteTypeListRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("common.waste_type"),
            })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        value={rows}
        exportRows={exportRows}
        exportSheetName="WasteTypes"
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        filters={filters}
        onFilter={onFilter}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        globalFilterFields={[
          "unique_id",
          "waste_type_name",
          "company_id",
          "company_name",
          "project_id",
          "project_name",
        ]}
        emptyMessage={t("common.no_items_found", {
          item: t("common.waste_type"),
        })}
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
        {showCol("waste_type_name") && (
          <Column
            field="waste_type_name"
            header={t("common.item_name", { item: t("common.waste_type") })}
            sortable
            body={(row: WasteTypeListRecord) => (
              <span className="font-semibold">{cap(row.waste_type_name)}</span>
            )}
          />
        )}
        {showCol("company_name") && columnState.isVisible("company_name") && (
          <Column
            field="company_name"
            header={t("admin.nav.company")}
            sortable
            body={(row: WasteTypeListRecord) => cap(row.company_name)}
          />
        )}
        {showCol("project_name") && columnState.isVisible("project_name") && (
          <Column
            field="project_name"
            header={t("admin.nav.project")}
            sortable
            body={(row: WasteTypeListRecord) => cap(row.project_name)}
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
          <WasteTypeForm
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
