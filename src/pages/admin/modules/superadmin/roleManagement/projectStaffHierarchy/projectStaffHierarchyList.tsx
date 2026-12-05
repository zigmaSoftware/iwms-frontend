import type { ProjectStaffHierarchyRow } from "./types";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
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
  StatusBadge,
  useColumnVisibility,
  type DetailField,
} from "@/components/common/kit";
import { BellRing, CheckCircle2, FolderKanban, Network } from "lucide-react";
import { Column } from "primereact/column";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { projectStaffHierarchyApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { filterRowsForExport } from "@/utils/adminListExport";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const ProjectStaffHierarchyForm = lazy(() => import("./projectStaffHierarchyForm"));

const SEARCH_FIELDS = [
  "project_name",
  "staffusertype_name",
  "reports_to_staffusertype_name",
];

const toRecordList = (value: unknown): ProjectStaffHierarchyRow[] => {
  if (Array.isArray(value)) return value as ProjectStaffHierarchyRow[];
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.results)) return record.results as ProjectStaffHierarchyRow[];
    if (Array.isArray(record.data)) return record.data as ProjectStaffHierarchyRow[];
  }
  return [];
};

const extractErrorMessage = (error: unknown, fallback: string) => {
  const data = (error as { response?: { data?: unknown } }).response?.data;

  if (typeof data === "string") return data;
  if (Array.isArray(data)) return data.join(", ");
  if (data && typeof data === "object") {
    return Object.entries(data as Record<string, unknown>)
      .map(([key, value]) =>
        `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`
      )
      .join("\n");
  }

  return fallback;
};

export default function ProjectStaffHierarchyList() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ProjectStaffHierarchyRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);

  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters();

  const { canEdit } = useScreenAccess();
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

  const loadRecords = async () => {
    setIsLoading(true);
    try {
      const res = await projectStaffHierarchyApi.readAll();
      setRows(toRecordList(res));
    } catch {
      Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const updateStatus = async (row: ProjectStaffHierarchyRow, checked: boolean) => {
    setPendingStatusId(row.unique_id);
    setIsUpdating(true);
    try {
      await projectStaffHierarchyApi.update(row.unique_id, { is_active: checked });
      await loadRecords();
      Swal.fire({
        icon: "success",
        title: t("common.updated_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error: any) {
      console.error("Update Status Error:", error?.response?.data || error);
      Swal.fire(
        t("common.error"),
        extractErrorMessage(error, t("common.update_status_failed")),
        "error"
      );
    } finally {
      setIsUpdating(false);
      setPendingStatusId(null);
    }
  };

  const statusTemplate = (row: ProjectStaffHierarchyRow) => (
    <Switch
      checked={row.is_active}
      disabled={!canEdit || (isUpdating && pendingStatusId === row.unique_id)}
      onCheckedChange={(checked) => void updateStatus(row, checked)}
    />
  );

  const reportsToTemplate = (row: ProjectStaffHierarchyRow) =>
    row.reports_to_staffusertype_name || t("common.not_available");

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await projectStaffHierarchyApi.delete(id, withDeleteReason(reason));
      await loadRecords();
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

  const actionTemplate = (row: ProjectStaffHierarchyRow) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (_: ProjectStaffHierarchyRow, { rowIndex }: any) => rowIndex + 1;

  const header = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={onGlobalFilterChange}
      searchPlaceholder={t("common.search_placeholder")}
    />
  );

  const exportRows = useMemo(
    () => filterRowsForExport(rows, SEARCH_FIELDS, globalFilterValue, statusValue),
    [rows, globalFilterValue, statusValue],
  );

  const escalationBadge = (row: ProjectStaffHierarchyRow) => (
    <StatusBadge tone={row.escalation_enabled === false ? "neutral" : "info"}>
      {t(
        row.escalation_enabled === false
          ? "admin.project_staff_hierarchy.escalation_no"
          : "admin.project_staff_hierarchy.escalation_yes",
      )}
    </StatusBadge>
  );

  // Optional columns (remembered per viewer); unticked ones move to the
  // row's expand panel.
  const columnState = useColumnVisibility(
    "project-staff-hierarchy",
    useMemo(
      () => [
        { key: "project_name", label: t("admin.nav.project"), locked: true },
        { key: "staffusertype_name", label: t("admin.nav.staff_user_type"), locked: true },
        { key: "reports_to", label: t("admin.project_staff_hierarchy.reports_to") },
        { key: "level", label: t("admin.project_staff_hierarchy.level") },
        { key: "escalation", label: t("admin.project_staff_hierarchy.escalation"), defaultVisible: false },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );

  const detailFields: DetailField<ProjectStaffHierarchyRow>[] = [
    {
      key: "reports_to",
      label: t("admin.project_staff_hierarchy.reports_to"),
      value: reportsToTemplate,
      hidden: columnState.isVisible("reports_to"),
    },
    {
      key: "level",
      label: t("admin.project_staff_hierarchy.level"),
      value: (row) => row.level,
      hidden: columnState.isVisible("level"),
    },
    {
      key: "escalation",
      label: t("admin.project_staff_hierarchy.escalation"),
      value: escalationBadge,
      hidden: columnState.isVisible("escalation"),
    },
  ];
  const hasDetails = detailFields.some((field) => !field.hidden);

  const activeCount = rows.filter((row) => row.is_active).length;
  const projectCount = new Set(rows.map((row) => row.project_id).filter(Boolean)).size;
  const escalationCount = rows.filter((row) => row.escalation_enabled !== false).length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.project_staff_hierarchy")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.project_staff_hierarchy") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.project_staff_hierarchy") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Network}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.project_staff_hierarchy")}`}
          value={rows.length}
          loading={isLoading && rows.length === 0}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeCount}
          loading={isLoading && rows.length === 0}
          trend={
            rows.length - activeCount > 0
              ? `${rows.length - activeCount} ${t("common.ui_kit.inactive")}`
              : undefined
          }
          trendTone="amber"
        />
        <StatCard
          index={2}
          icon={FolderKanban}
          tone="blue"
          label={t("admin.nav.project")}
          value={projectCount}
          loading={isLoading && rows.length === 0}
        />
        <StatCard
          index={3}
          icon={BellRing}
          tone="amber"
          label={t("admin.project_staff_hierarchy.escalation")}
          value={escalationCount}
          loading={isLoading && rows.length === 0}
        />
      </StatGrid>

      <ExpandableDataTable<ProjectStaffHierarchyRow>
        filterPanel={combineFilters(statusFilter)}
        value={rows}
        dataKey="unique_id"
        exportRows={exportRows}
        paginator
        rows={10}
        loading={isLoading && rows.length === 0}
        filters={filters}
        onFilter={onFilter}
        rowsPerPageOptions={[5, 10, 25, 50]}
        globalFilterFields={SEARCH_FIELDS}
        header={header}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.project_staff_hierarchy"),
        })}
        className="p-datatable-sm"
        detailFields={detailFields}
        canExpand={() => hasDetails}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadRecords()}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />
        <Column
          field="project_name"
          header={t("admin.nav.project")}
          sortable
          body={(row: ProjectStaffHierarchyRow) => (
            <span className="font-semibold">{row.project_name}</span>
          )}
        />
        <Column
          field="staffusertype_name"
          header={t("admin.nav.staff_user_type")}
          sortable
        />
        {columnState.isVisible("reports_to") && (
          <Column
            header={t("admin.project_staff_hierarchy.reports_to")}
            body={reportsToTemplate}
            sortable
            field="reports_to_staffusertype_name"
          />
        )}
        {columnState.isVisible("level") && (
          <Column
            field="level"
            header={t("admin.project_staff_hierarchy.level")}
            sortable
            style={{ width: "5.5rem" }}
          />
        )}
        {columnState.isVisible("escalation") && (
          <Column
            header={t("admin.project_staff_hierarchy.escalation")}
            body={escalationBadge}
            style={{ width: "8rem" }}
          />
        )}
        <Column header={t("common.status")} body={statusTemplate} style={{ width: "7.5rem" }} />
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <ProjectStaffHierarchyForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadRecords();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
