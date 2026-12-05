import type {
  ComplaintAuditDetail as DetailRecord,
  ComplaintAuditFilterOptions,
  ComplaintAuditRecord,
} from "./types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import {
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  type DetailField,
  type StatusBadgeTone,
} from "@/components/common/kit";
import { AlertTriangle, MessageSquareWarning, RotateCcw, Timer } from "lucide-react";
import { Button } from "primereact/button";
import { Column } from "primereact/column";
import type { DataTablePageEvent } from "primereact/datatable";

import { complaintAuditApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { FormSelect } from "@/components/common/FormSelect";
import { FilterSection } from "@/components/common/ListToolbar";
import { useDateRangeFilter } from "@/components/filters/useDateRangeFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters, useOptionFilter } from "@/components/filters/useOptionFilter";
import ComplaintAuditDetail from "./ComplaintAuditDetail";
import { formatDateTime, formatDuration } from "./format";

const toRecordList = (value: unknown): ComplaintAuditRecord[] => {
  if (Array.isArray(value)) return value as ComplaintAuditRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: ComplaintAuditRecord[] }).results;
  }
  return [];
};

const nameOf = (options: { label: string; value: string }[], value: string) =>
  options.find((option) => option.value === value)?.label ?? value;

const STATUS_TONES: Record<string, StatusBadgeTone> = {
  SUBMITTED: "neutral",
  ASSIGNED: "info",
  IN_PROGRESS: "warning",
  ESCALATED: "danger",
  RESOLVED: "success",
  REOPENED: "secondary",
  CLOSED: "success",
  REJECTED: "neutral",
  CANCELLED: "neutral",
};

const HISTORY_OPTIONS = [
  { label: "Reopened", value: "reopened" },
  { label: "Escalated", value: "escalated" },
];

const DELETED_OPTIONS = [
  { label: "Exclude deleted", value: "exclude" },
  { label: "Deleted only", value: "only" },
];

const truncate = (value?: string | null, length = 60) =>
  !value ? "" : value.length > length ? `${value.slice(0, length)}…` : value;

export default function ComplaintAuditList() {
  const { t } = useTranslation();

  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterOptions, setFilterOptions] = useState<ComplaintAuditFilterOptions | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<DetailRecord | null>(null);
  const [records, setRecords] = useState<ComplaintAuditRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const requestIdRef = useRef(0);

  const loading = isLoading && records.length === 0;

  const toOptions = (items?: { unique_id: string; name: string }[]) =>
    (items ?? []).map((item) => ({ label: item.name, value: item.unique_id }));
  const companyOptions = useMemo(() => toOptions(filterOptions?.companies), [filterOptions]);
  const projectOptions = useMemo(() => toOptions(filterOptions?.projects), [filterOptions]);
  const statusOptions = useMemo(() => toOptions(filterOptions?.statuses), [filterOptions]);
  const categoryOptions = useMemo(() => toOptions(filterOptions?.categories), [filterOptions]);

  const resetPage = () => setFirst(0);

  // Company → Project, Status and Category, edited in the Filters panel as a
  // draft and sent once applied.
  const scope = useDraftFilter({
    empty: { company: "", project: "", status: "", category: "" },
    chips: {
      company: { label: "Company", format: (v) => nameOf(companyOptions, v), clears: ["project"] },
      project: { label: "Project", format: (v) => nameOf(projectOptions, v) },
      status: { label: "Status", format: (v) => nameOf(statusOptions, v) },
      category: { label: "Category", format: (v) => nameOf(categoryOptions, v) },
    },
    onAppliedChange: resetPage,
  });
  const {
    company: companyFilter,
    project: projectFilter,
    status: statusFilter,
    category: categoryFilter,
  } = scope.applied;
  const draft = scope.draft;

  const history = useOptionFilter({
    param: "history",
    label: "History",
    options: HISTORY_OPTIONS,
    allLabel: t("common.all"),
    onAppliedChange: resetPage,
  });
  const historyFilter = history.value;

  const deleted = useOptionFilter({
    param: "deleted",
    label: "Deleted",
    options: DELETED_OPTIONS,
    allLabel: "Include deleted",
    onAppliedChange: resetPage,
  });
  const deletedFilter = deleted.value;

  const raised = useDateRangeFilter({
    section: "Raised on",
    fromLabel: "Raised from",
    toLabel: "Raised to",
    fromParam: "date_from",
    toParam: "date_to",
    onAppliedChange: resetPage,
  });
  const dateFrom = raised.from;
  const dateTo = raised.to;

  const queryParams = useMemo(
    () => ({
      ...(searchTerm ? { search: searchTerm } : {}),
      ...(companyFilter ? { company_id: companyFilter } : {}),
      ...(projectFilter ? { project_id: projectFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(categoryFilter ? { category: categoryFilter } : {}),
      ...(historyFilter ? { [historyFilter]: "1" } : {}),
      ...(deletedFilter ? { deleted: deletedFilter } : {}),
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
    }),
    [searchTerm, companyFilter, projectFilter, statusFilter, categoryFilter, historyFilter, deletedFilter, dateFrom, dateTo],
  );

  const loadRows = useCallback(
    async (page: number, limit: number, params: Record<string, string>) => {
      const requestId = ++requestIdRef.current;
      setIsLoading(true);
      try {
        const response = await complaintAuditApi.readAllwithPaginated(page, limit, { params });
        if (requestId !== requestIdRef.current) return;
        const rows = toRecordList(response);
        setRecords(rows);
        setTotalRecords(typeof response?.count === "number" ? response.count : rows.length);
      } catch {
        if (requestId !== requestIdRef.current) return;
        Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
      } finally {
        if (requestId === requestIdRef.current) setIsLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    void loadRows(first / rowsPerPage + 1, rowsPerPage, queryParams);
  }, [first, rowsPerPage, queryParams, loadRows]);

  useEffect(() => {
    let mounted = true;
    const loadFilterOptions = async () => {
      try {
        const data = (await complaintAuditApi.read("filter-options", {
          params: draft.company ? { company_id: draft.company } : {},
        })) as unknown as ComplaintAuditFilterOptions;
        if (mounted && data) setFilterOptions(data);
      } catch {
        // Non-fatal: the list still works without dropdown options.
      }
    };
    void loadFilterOptions();
    return () => {
      mounted = false;
    };
  }, [draft.company]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  const loadAllExportRows = async () => {
    const data = await complaintAuditApi.readAllForExport({ params: queryParams });
    return toRecordList(data).map((row) => ({
      "Ticket No": row.ticket_no,
      Title: row.title ?? "",
      Project: row.project_name ?? "",
      Category: [row.category_name, row.subcategory_name].filter(Boolean).join(" / "),
      Status: row.status_name ?? "",
      Deleted: row.is_deleted ? "Yes" : "No",
      "Delete Reason": row.delete_reason ?? "",
      "Raised On": formatDateTime(row.created),
      "Raised By": row.created_by_name ?? "",
      "Assigned To": row.assigned_staff_name ?? "",
      "First Resolved After": formatDuration(row.first_resolution_seconds),
      "Total Time Taken": formatDuration(row.total_resolution_seconds),
      "Open For": formatDuration(row.open_seconds),
      "Resolution Remarks": row.resolution_remarks ?? "",
      Reopens: row.reopen_count,
      "Last Reopen Reason": row.last_reopen_reason ?? "",
      Escalations: row.escalation_count,
      "Max Escalation Level": row.max_escalation_level ?? "",
      "Feedback Rating": row.feedback_rating ?? "",
    })) as unknown as Record<string, unknown>[];
  };

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const openDetail = useCallback(
    async (row: ComplaintAuditRecord) => {
      try {
        const detail = (await complaintAuditApi.read(row.unique_id)) as unknown as DetailRecord;
        setSelectedDetail(detail);
      } catch {
        Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
      }
    },
    [t],
  );

  const resolvedOnPage = records.filter((r) => r.total_resolution_seconds != null);
  const averageResolution = resolvedOnPage.length
    ? Math.round(resolvedOnPage.reduce((s, r) => s + (r.total_resolution_seconds ?? 0), 0) / resolvedOnPage.length)
    : null;

  const scopeField = (
    <>
      <FilterSection label="Company & project">
        <div className="grid grid-cols-2 gap-2">
          <FormSelect
            label="Company"
            value={draft.company}
            onChange={(value) => scope.setDraft((d) => ({ ...d, company: value, project: "" }))}
            options={companyOptions}
            placeholder={t("common.all")}
          />
          <FormSelect
            label="Project"
            value={draft.project}
            onChange={(value) => scope.setField("project", value)}
            options={projectOptions}
            placeholder={t("common.all")}
          />
        </div>
      </FilterSection>
      <FilterSection label="Complaint">
        <div className="grid grid-cols-2 gap-2">
          <FormSelect
            label="Status"
            value={draft.status}
            onChange={(value) => scope.setField("status", value)}
            options={statusOptions}
            placeholder={t("common.all")}
          />
          <FormSelect
            label="Category"
            value={draft.category}
            onChange={(value) => scope.setField("category", value)}
            options={categoryOptions}
            placeholder={t("common.all")}
          />
        </div>
      </FilterSection>
    </>
  );

  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);
  const reload = () => loadRows(first / rowsPerPage + 1, rowsPerPage, queryParams);

  const gComplaint = t("admin.complaint_audit.group_complaint", "Complaint");
  const gHistory = t("admin.complaint_audit.group_history", "Reopens & escalations");
  const gResolution = t("admin.complaint_audit.group_resolution", "Resolution");

  const detailFields: DetailField<ComplaintAuditRecord>[] = [
    { key: "category", label: "Category", group: gComplaint, value: (r) => [r.category_name, r.subcategory_name].filter(Boolean).join(" / ") },
    { key: "priority", label: t("admin.complaint_audit.priority", "Priority"), group: gComplaint, value: (r) => r.priority_name },
    { key: "source", label: t("admin.complaint_audit.source", "Source"), group: gComplaint, value: (r) => r.source_name },
    { key: "company", label: "Company", group: gComplaint, value: (r) => r.company_name },
    { key: "project", label: "Project", group: gComplaint, value: (r) => r.project_name },
    { key: "reporter", label: t("admin.complaint_audit.reporter", "Reporter"), group: gComplaint, value: (r) => r.reporter_name },
    { key: "assigned", label: t("admin.complaint_audit.assigned_to", "Assigned to"), group: gComplaint, value: (r) => r.assigned_staff_name },
    { key: "delete_reason", label: t("common.delete_reason_label"), group: gComplaint, value: (r) => (r.is_deleted ? r.delete_reason : ""), tone: "danger", full: true },
    { key: "reopens", label: "Reopens", group: gHistory, value: (r) => String(r.reopen_count ?? 0) },
    { key: "last_reopen", label: t("admin.complaint_audit.last_reopen_reason", "Last reopen reason"), group: gHistory, value: (r) => r.last_reopen_reason },
    {
      key: "escalations",
      label: "Escalations",
      group: gHistory,
      value: (r) =>
        r.escalation_count
          ? `${r.escalation_count} · up to L${r.max_escalation_level ?? "-"}${r.auto_escalation_count ? ` · ${r.auto_escalation_count} auto` : ""}`
          : "0",
    },
    { key: "first_resolved", label: t("admin.complaint_audit.first_resolved_after", "First resolved after"), group: gResolution, value: (r) => (r.first_resolution_seconds == null ? "" : formatDuration(r.first_resolution_seconds)) },
    { key: "completed_at", label: t("admin.complaint_audit.completed_at", "Completed at"), group: gResolution, value: (r) => (r.completed_at ? formatDateTime(r.completed_at) : "") },
    { key: "closed_at", label: t("admin.complaint_audit.closed_at", "Closed at"), group: gResolution, value: (r) => (r.closed_at ? formatDateTime(r.closed_at) : "") },
    { key: "feedback", label: t("admin.complaint_audit.feedback_rating", "Feedback rating"), group: gResolution, value: (r) => (r.feedback_rating == null ? "" : String(r.feedback_rating)) },
    { key: "remarks", label: "Resolution remarks", group: gResolution, value: (r) => r.resolution_remarks, full: true },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Complaint Audit"
        subtitle="When each complaint was raised, how it was resolved, why it was reopened, every escalation, and how long it took. Open a row for its full timeline."
        actions={<ExportSlot slotRef={setExportSlot} />}
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={MessageSquareWarning}
          tone="primary"
          label="Complaints"
          value={totalRecords}
          loading={loading}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={RotateCcw}
          tone="secondary"
          label="Reopened"
          value={records.filter((r) => r.reopen_count > 0).length}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={AlertTriangle}
          tone="red"
          label="Escalated"
          value={records.filter((r) => r.escalation_count > 0).length}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={Timer}
          tone="amber"
          label="Avg. time to resolve"
          value={formatDuration(averageResolution)}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<ComplaintAuditRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={setGlobalFilterValue}
            searchPlaceholder="Search ticket no, title, reporter, phone…"
          />
        }
        filterPanel={combineFilters({ ...scope, field: scopeField }, history, deleted, raised)}
        loadExportRows={loadAllExportRows}
        value={records}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        rowsPerPageOptions={[5, 10, 25, 50]}
        totalRecords={totalRecords}
        onPage={onPage}
        loading={loading}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage="No complaints found"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={reload}
      >
        <Column header={t("common.s_no")} body={(_, { rowIndex }) => rowIndex + 1} style={{ width: "4.5rem" }} />
        <Column
          header="Ticket"
          body={(r: ComplaintAuditRecord) => (
            <div className="min-w-0 leading-tight">
              <div className="font-semibold">{r.ticket_no}</div>
              <div className="truncate text-xs text-gray-500" title={r.title ?? ""}>{truncate(r.title, 50) || "-"}</div>
              <div className="truncate text-xs text-gray-400">
                {[r.project_name, r.category_name].filter(Boolean).join(" · ")}
              </div>
            </div>
          )}
        />
        <Column
          header="Status"
          style={{ width: "9.5rem" }}
          body={(r: ComplaintAuditRecord) => (
            <div className="flex flex-col items-start gap-1">
              <StatusBadge tone={STATUS_TONES[r.status_code ?? ""] ?? "neutral"}>
                {r.status_name || r.status_code || "-"}
              </StatusBadge>
              {r.is_deleted && (
                <span title={r.delete_reason ?? ""}>
                  <StatusBadge tone="danger">Deleted</StatusBadge>
                </span>
              )}
              {(r.reopen_count > 0 || r.escalation_count > 0) && (
                <span className="text-[11px] text-gray-500">
                  {r.reopen_count > 0 && <span className="text-purple-700 dark:text-purple-300">↻ {r.reopen_count}</span>}
                  {r.reopen_count > 0 && r.escalation_count > 0 && " · "}
                  {r.escalation_count > 0 && <span className="text-red-700 dark:text-red-400">▲ {r.escalation_count}</span>}
                </span>
              )}
            </div>
          )}
        />
        <Column
          header="Raised"
          style={{ width: "11rem" }}
          body={(r: ComplaintAuditRecord) => (
            <div className="leading-tight">
              <div className="text-xs">{formatDateTime(r.created)}</div>
              <div className="truncate text-xs text-gray-500">{r.created_by_name || r.reporter_name || "-"}</div>
            </div>
          )}
        />
        <Column
          header="Time taken"
          style={{ width: "8.5rem" }}
          body={(r: ComplaintAuditRecord) =>
            r.completed_at ? (
              <div className="leading-tight">
                <div className="font-medium">{formatDuration(r.total_resolution_seconds)}</div>
                {r.reopen_count > 0 && r.first_resolution_seconds != null && (
                  <div className="text-xs text-gray-500">first fix {formatDuration(r.first_resolution_seconds)}</div>
                )}
              </div>
            ) : (
              <span className="text-xs font-medium text-amber-700">
                {r.is_deleted ? "-" : `Open ${formatDuration(r.open_seconds)}`}
              </span>
            )
          }
        />
        <Column
          header={t("common.actions")}
          style={{ width: "6.5rem", textAlign: "center" }}
          body={(row: ComplaintAuditRecord) => (
            <div className="flex justify-center">
              <Button
                icon="pi pi-eye"
                className="p-button-sm p-button-text p-button-info"
                tooltip="Timeline"
                tooltipOptions={{ position: "top" }}
                aria-label="Timeline"
                onClick={() => void openDetail(row)}
              />
            </div>
          )}
        />
      </ExpandableDataTable>

      <ComplaintAuditDetail record={selectedDetail} onClose={() => setSelectedDetail(null)} />
    </div>
  );
}
