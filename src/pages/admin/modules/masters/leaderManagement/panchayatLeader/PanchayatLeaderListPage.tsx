import type { PanchayatLeader } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";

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
import { CheckCircle2, CircleSlash, MapPinned, Users } from "lucide-react";
import { Column } from "primereact/column";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { panchayatLeaderApi } from "@/helpers/admin";
import { Switch } from "@/components/ui/switch";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { StackCell } from "@/components/common/TableCells";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";


const cap = (str?: string | null) =>
  str ? str.charAt(0).toUpperCase() + str.slice(1) : "";

// Add/Edit open in a slide-over; loaded on first open only.
const PanchayatLeaderForm = lazy(() => import("./PanchayatLeaderForm"));

export default function PanchayatLeaderListPage() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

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

  const [rows, setRows] = useState<PanchayatLeader[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);

  const companyProject = useCompanyProjectFilter(() => setFirst(0), {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const [searchTerm, setSearchTerm] = useState("");
  const requestIdRef = useRef(0);
  const {
    globalFilterValue, onGlobalFilterChange,
    statusValue, statusFilter,
  } = useFilterBarFilters();

  const toRecordList = (value: unknown): PanchayatLeader[] => {
    if (Array.isArray(value)) return value as PanchayatLeader[];
    if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
      return (value as { results: PanchayatLeader[] }).results;
    }
    return [];
  };

  const SORTABLE_FIELDS = new Set(["username", "leader_name", "panchayat_name"]);

  const ordering = sortField && SORTABLE_FIELDS.has(sortField)
    ? `${sortOrder === -1 ? "-" : ""}${sortField}`
    : undefined;

  /* ── fetch, scoped server-side by company+project, search, sort, and pagination ── */
  const loadRows = async (page: number, limit: number) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setRows([]);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (ordering) params.ordering = ordering;

      const response = await panchayatLeaderApi.readAllwithPaginated(page, limit, { params });
      if (requestId !== requestIdRef.current) return;
      const list = toRecordList(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? (response as { count?: number }).count as number
          : list.length,
      );
    } catch {
      if (requestId !== requestIdRef.current) return;
      Swal.fire({ icon: "error", title: t("common.error"), text: t("common.load_failed") });
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) {
      requestIdRef.current += 1;
      setRows([]);
      setTotalRecords(0);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      requestIdRef.current += 1;
      setRows([]);
      setTotalRecords(0);
      return;
    }

    void loadRows(first / rowsPerPage + 1, rowsPerPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length, first, rowsPerPage, searchTerm, ordering]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  const data = rows;

  const exportRows = data.filter((row) => {
    if (statusValue !== "all" && row.is_active !== (statusValue === "active")) return false;
    const search = globalFilterValue.trim().toLowerCase();
    return !search || Object.values(row).some((value) =>
      String(value ?? "").toLowerCase().includes(search));
  });

  const statusTemplate = (row: PanchayatLeader) => {
    const toggle = async (checked: boolean) => {
      setPendingStatusId(row.unique_id);
      setIsUpdating(true);
      try {
        await panchayatLeaderApi.update(row.unique_id, { is_active: checked });
        setRows((prev) =>
          prev.map((r) => r.unique_id === row.unique_id ? { ...r, is_active: checked } : r)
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
        onCheckedChange={(v) => void toggle(v)}
      />
    );
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await panchayatLeaderApi.delete(id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== id));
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

  const actionTemplate = (row: PanchayatLeader) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (_: PanchayatLeader, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  // Optional columns (Columns menu); hidden ones move into the expand panel.
  const columnState = useColumnVisibility(
    "panchayat-leaders",
    useMemo(
      () => [
        { key: "leader_name", label: "Leader Name", locked: true },
        { key: "location", label: t("common.location") },
        { key: "company", label: "Company" },
        { key: "is_active", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const detailFields: DetailField<PanchayatLeader>[] = [
    { key: "username", label: "Username", group: t("common.ui_kit.details"), value: (r) => cap(r.username) },
    { key: "email", label: "Email", group: t("common.ui_kit.details"), value: (r) => r.email },
    {
      key: "panchayat",
      label: t("common.panchayat"),
      group: t("common.location"),
      value: (r) => cap(r.panchayat_name),
      hidden: columnState.isVisible("location"),
    },
    {
      key: "company",
      label: "Company",
      group: t("common.ui_kit.details"),
      value: (r) => r.company_name,
      hidden: columnState.isVisible("company"),
    },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (r) => r.project_name },
  ];

  const activeOnPage = data.filter((r) => r.is_active).length;
  const panchayatsOnPage = new Set(data.map((r) => r.panchayat_name).filter(Boolean)).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.panchayat_leader")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.panchayat_leader") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.panchayat_leader") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Users}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.panchayat_leader")}`}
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
          value={data.length - activeOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={data.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={MapPinned}
          tone="blue"
          label={t("common.panchayat")}
          value={panchayatsOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<PanchayatLeader>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.panchayat_leader") })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        value={data}
        exportRows={exportRows}
        exportSheetName="PanchayatLeaders"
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
        loading={isLoading && data.length === 0}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", { item: t("admin.nav.panchayat_leader") })}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />

        <Column
          field="leader_name"
          header="Leader Name"
          sortable
          body={(r: PanchayatLeader) => (
            <StackCell
              primary={cap(r.leader_name)}
              lines={[
                { icon: "pi-user", title: "Username", value: cap(r.username) },
              ]}
            />
          )}
        />

        {columnState.isVisible("location") && locationColumn<PanchayatLeader>({
          header: t("common.location"),
          levels: [
            { label: t("common.panchayat"), value: (r) => cap(r.panchayat_name) },
          ],
        })}

        {columnState.isVisible("company") && (
          <Column
            field="company_name"
            header="Company"
            body={(r: PanchayatLeader) => r.company_name || "-"}
          />
        )}

        <Column
          header={t("common.status")}
          body={statusTemplate}
          style={{ width: "7.5rem" }}
        />

        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <PanchayatLeaderForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadRows(first / rowsPerPage + 1, rowsPerPage);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
