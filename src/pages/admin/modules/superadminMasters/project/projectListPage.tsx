import type { Project } from "./types";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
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
import { Building2, CheckCircle2, CircleSlash, FolderKanban } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { projectApi } from "@/helpers/admin";
import { Switch } from "@/components/ui/switch";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { getLatestServerListMetadata } from "@/helpers/admin/serverListMode";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

const normalizeIsActive = (value: unknown): boolean => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  }
  return true;
};

const { encSuperAdminMaster: encSuperAdminMasters, encProjectCreation } =
  getEncryptedRoute();

const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encSuperAdminMasters, encProjectCreation);

// Add/Edit open in a slide-over; loaded on first open only.
const ProjectForm = lazy(() => import("./projectForm"));

export default function ProjectListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { canEdit } = useScreenAccess();

  const companyUniqueId = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get("company_unique_id");
  }, [location.search]);

  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      company_name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
      company_unique_id: { value: null, matchMode: FilterMatchMode.CONTAINS },
      description: { value: null, matchMode: FilterMatchMode.CONTAINS },
    },
  });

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
  // Rows of the page the table is showing. On a server-paginated route the
  // table fetches pages itself; transformServerRows reports each one here so
  // the "on this page" stats follow it.
  const [pageRows, setPageRows] = useState<Project[] | null>(null);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    try {
      const data = await projectApi.readAll({
        params: companyUniqueId
          ? { company_unique_id: companyUniqueId }
          : undefined,
      });
      const normalized = Array.isArray(data)
        ? data.map((project) => ({
            ...project,
            is_active: normalizeIsActive(project?.is_active),
          }))
        : [];
      setProjects(normalized);
      setPageRows(null);
    } catch {
      Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
    } finally {
      setLoading(false);
    }
  }, [companyUniqueId, t]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const getFilteredExportRows = (): Project[] => {
    const search = globalFilterValue.trim().toLowerCase();
    return projects.filter((project) => {
      if (statusValue !== "all") {
        const wantActive = statusValue === "active";
        if (Boolean(project.is_active) !== wantActive) return false;
      }
      if (!search) return true;
      return [project.name, project.company_name, project.description]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));
    });
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await projectApi.delete(id, withDeleteReason(reason));
      setProjects((current) => current.filter((item) => item.unique_id !== id));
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

  const actionBodyTemplate = (row: Project) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const statusBodyTemplate = (row: Project) => {
    const updateStatus = async (checked: boolean) => {
      setUpdatingStatusId(row.unique_id);
      try {
        await projectApi.update(row.unique_id, { is_active: checked });
        setProjects((prev) =>
          prev.map((project) =>
            project.unique_id === row.unique_id
              ? { ...project, is_active: checked }
              : project,
          ),
        );
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } catch (error: unknown) {
        const axiosError = error as { response?: { data?: unknown } };
        const errorData = axiosError.response?.data;
        const errorMessage =
          typeof errorData === "string"
            ? errorData
            : t("common.update_status_failed");
        Swal.fire(t("common.error"), errorMessage, "error");
      } finally {
        setUpdatingStatusId(null);
        fetchProjects();
      }
    };

    return (
      <Switch
        checked={row.is_active}
        onCheckedChange={updateStatus}
        disabled={!canEdit || updatingStatusId === row.unique_id}
      />
    );
  };

  const indexTemplate = (_: unknown, options: { rowIndex: number }) =>
    options.rowIndex + 1;

  const descriptionTemplate = (row: Project) =>
    row.description || t("common.not_available");

  // Optional columns (remembered per viewer); unticked ones move to the
  // row's expand panel.
  const columnState = useColumnVisibility(
    "projects",
    useMemo(
      () => [
        { key: "name", label: t("common.item_name", { item: t("admin.nav.project") }), locked: true },
        { key: "company_name", label: t("admin.project.company_name") },
        { key: "description", label: t("common.description"), defaultVisible: false },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );

  const detailFields: DetailField<Project>[] = [
    {
      key: "company_name",
      label: t("admin.project.company_name"),
      value: (row) => row.company_name,
      hidden: columnState.isVisible("company_name"),
    },
    {
      key: "description",
      label: t("common.description"),
      value: (row) => row.description,
      full: true,
      hidden: columnState.isVisible("description"),
    },
  ];

  const statRows = pageRows ?? projects;
  const activeOnPage = statRows.filter((row) => row.is_active).length;
  const companiesOnPage = new Set(
    statRows.map((row) => row.company_unique_id || row.company_name).filter(Boolean),
  ).size;
  const totalProjects =
    getLatestServerListMetadata(projectApi)?.count ?? projects.length;
  const statsLoading = loading && projects.length === 0;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.project")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.project") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.project") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={FolderKanban}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.project")}`}
          value={totalProjects}
          loading={statsLoading}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeOnPage}
          loading={statsLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={statRows.length - activeOnPage}
          loading={statsLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={statRows.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Building2}
          tone="blue"
          label={t("admin.nav.company")}
          value={companiesOnPage}
          loading={statsLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<Project>
        filterPanel={combineFilters(statusFilter)}
        loadExportRows={async () => getFilteredExportRows()}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.project"),
            })}
            trailing={
              companyUniqueId ? (
                <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                  <span>
                    {t("admin.project.filtered_company", {
                      id: companyUniqueId,
                    })}
                  </span>
                  <button
                    type="button"
                    className="font-medium text-blue-600 hover:text-blue-800 dark:text-blue-400"
                    onClick={() => navigate(ENC_LIST_PATH)}
                  >
                    {t("common.view_all")}
                  </button>
                </div>
              ) : null
            }
          />
        }
        value={projects}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={loading}
        filters={filters}
        onFilter={onFilter}
        globalFilterFields={[
          "name",
          "company_name",
          "company_unique_id",
          "description",
        ]}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("common.no_items_found", { item: t("admin.nav.project") })}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        transformServerRows={(rows) => {
          setPageRows(rows as Project[]);
          return rows;
        }}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        <Column
          field="name"
          header={t("common.item_name", { item: t("admin.nav.project") })}
          body={(row: Project) => <span className="font-semibold">{row.name}</span>}
          sortable
        />

        {columnState.isVisible("company_name") && (
          <Column
            field="company_name"
            header={t("admin.project.company_name")}
            sortable
          />
        )}

        {columnState.isVisible("description") && (
          <Column
            field="description"
            header={t("common.description")}
            body={descriptionTemplate}
          />
        )}

        <Column
          header={t("common.status")}
          body={statusBodyTemplate}
          style={{ width: "7.5rem" }}
        />

        <Column
          header={t("common.actions")}
          body={actionBodyTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <ProjectForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void fetchProjects();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
