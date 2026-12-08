import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useFormDrawerState } from "@/hooks/useFormDrawerState";

// Add opens in the right-hand sheet; loaded on first open only.
const TicketForm = lazy(() => import("./TicketForm"));
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Swal from "@/lib/notify";
import { Column } from "primereact/column";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";
import { AlarmClock, Eye, Inbox, TicketCheck, UserX } from "lucide-react";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { getEncryptedRoute } from "@/utils/routeCache";
import {
  complaintFeedbackApi,
  complaintTicketApi,
} from "@/features/complaintTicketing/api";
import type {
  ComplaintFeedback,
  ComplaintTicket,
} from "@/features/complaintTicketing/types";
import { asArray, errorText, formatDateTime } from "../utils";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { StackCell } from "@/components/common/TableCells";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useScreenAccess } from "@/contexts/screenPermission";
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
  type StatusBadgeTone,
} from "@/components/common/kit";

const STATUS_TONES: Record<string, StatusBadgeTone> = {
  RESOLVED: "success",
  CLOSED: "success",
  ESCALATED: "danger",
  IN_PROGRESS: "warning",
  REOPENED: "warning",
  REJECTED: "neutral",
  CANCELLED: "neutral",
};

const isOverdue = (row: ComplaintTicket) =>
  typeof row.sla_time_remaining_seconds === "number" &&
  row.sla_time_remaining_seconds < 0;

const toRecordList = (value: unknown): ComplaintTicket[] => {
  if (Array.isArray(value)) return value as ComplaintTicket[];
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { results?: unknown }).results)
  ) {
    return (value as { results: ComplaintTicket[] }).results;
  }
  return [];
};

// Backend `ordering_fields` also includes updated/next_escalation_due_at, but
// only these two are rendered as columns whose field name matches a real
// orderable backend column - keep sorting limited to what the server can honor.
const SORTABLE_FIELDS = new Set(["ticket_no", "created"]);

export default function TicketList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Add opens the ticket wizard in the right-hand sheet.
  const { drawer, openDrawer, closeDrawer } = useFormDrawerState();
  const { canAdd } = useScreenAccess();
  const { encComplaintTicket, encComplaint } = getEncryptedRoute();
  const { editPath } = createCrudRoutePaths(
    encComplaintTicket,
    encComplaint,
  );
  // Table view: one server-paginated page of raw ticket rows.
  const [tableRows, setTableRows] = useState<ComplaintTicket[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [tableLoading, setTableLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);

  // Feedback used to be its own top-level screen; it's read-only and
  // ticket-scoped (also viewable per-ticket via the Detail screen's Feedback
  // tab), so it lives here now as a column + quick-filter instead.
  const [feedbackByTicket, setFeedbackByTicket] = useState<
    Map<string, ComplaintFeedback>
  >(new Map());


  useEffect(() => {
    complaintFeedbackApi
      .readAll({ params: { all: 1 } })
      .then((response) => {
        const rows = asArray<ComplaintFeedback>(response);
        setFeedbackByTicket(
          new Map(rows.map((row) => [String(row.ticket), row])),
        );
      })
      .catch(() => setFeedbackByTicket(new Map()));
  }, []);

  // Tickets are company/project-scoped (`CompanyScopedViewSet`), so the list
  // gets the same Company/Project pickers every scoped list uses — see
  // `staffTemplateList.tsx`.
  // Company / Project live in the table's Filters panel.
  const companyProject = useCompanyProjectFilter(() => setFirst(0));
  const companyUniqueId = companyProject.companyId;
  const selectedProjectId = companyProject.projectId;

  const buildTicketParams = () => ({
    ...(companyUniqueId ? { company_id: companyUniqueId } : {}),
    ...(selectedProjectId ? { project_id: selectedProjectId } : {}),
  });

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  const loadTableRows = async (
    page: number,
    limit: number,
    search: string,
    orderingParam?: string,
  ) => {
    setTableLoading(true);
    try {
      const response = await complaintTicketApi.readAllwithPaginated(
        page,
        limit,
        {
          params: {
            ...buildTicketParams(),
            ...(search ? { search } : {}),
            ...(orderingParam ? { ordering: orderingParam } : {}),
          },
        },
      );
      setTableRows(toRecordList(response));
      setTotalRecords(
        typeof response?.count === "number"
          ? response.count
          : toRecordList(response).length,
      );
    } catch (err) {
      Swal.fire("Error", errorText(err, "Unable to load tickets"), "error");
    } finally {
      setTableLoading(false);
    }
  };

  // Reset to the first page whenever any filter other than pagination
  // itself changes, so the user isn't left stranded on an out-of-range page.
  useEffect(() => {
    setFirst(0);
  }, [
    searchTerm,
    ordering,
    companyUniqueId,
    selectedProjectId,
  ]);

  useEffect(() => {
    void loadTableRows(
      first / rowsPerPage + 1,
      rowsPerPage,
      searchTerm,
      ordering,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    first,
    rowsPerPage,
    searchTerm,
    ordering,
    companyUniqueId,
    selectedProjectId,
  ]);

  useEffect(() => {
    const timeout = setTimeout(() => setSearchTerm(query), 400);
    return () => clearTimeout(timeout);
  }, [query]);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  const feedbackTemplate = (row: ComplaintTicket) => {
    const feedback = feedbackByTicket.get(String(row.unique_id));
    if (!feedback) return <span className="text-xs text-slate-400">-</span>;
    return (
      <span
        className="whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-700"
        title={feedback.feedback_text ?? undefined}
      >
        {typeof feedback.rating === "number"
          ? `★ ${feedback.rating}`
          : "Feedback"}
      </span>
    );
  };

  const statusTemplate = (row: ComplaintTicket) => (
    <StatusBadge tone={STATUS_TONES[String(row.status_code ?? "")] ?? "info"}>
      {row.status_name || row.status_code || "-"}
    </StatusBadge>
  );

  const slaTemplate = (row: ComplaintTicket) => {
    if (isOverdue(row)) {
      return (
        <StatusBadge tone="danger" pulse>
          Overdue
        </StatusBadge>
      );
    }
    return <StatusBadge tone="success">On Track</StatusBadge>;
  };

  const contextTemplate = (row: ComplaintTicket) => {
    const context = row.operational_context;
    if (!context) return <span className="text-xs text-slate-400">Other</span>;
    const references = [
      context.trip_reference && `Trip: ${context.trip_reference}`,
      context.vehicle_reference && `Vehicle: ${context.vehicle_reference}`,
      context.driver_reference && `Driver: ${context.driver_reference}`,
      context.operator_reference && `Operator: ${context.operator_reference}`,
      context.other_reference,
    ].filter(Boolean);
    return (
      <div className="min-w-0">
        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold capitalize text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
          {context.incident_type || "other"}
        </span>
        {references.length > 0 && (
          <p
            className="mt-1 truncate text-xs text-slate-500"
            title={references.join(" · ")}
          >
            {references.join(" · ")}
          </p>
        )}
      </div>
    );
  };

  // "All data" is exported on the server with the active filters, since the
  // table is lazily paginated and only holds one page.
  const serverExport = (filename: string, sheetName: string) =>
    complaintTicketApi.exportToExcel(
      { params: buildTicketParams() },
      filename,
      sheetName,
    );

  const columnState = useColumnVisibility(
    "complaint_tickets",
    useMemo(
      () => [
        { key: "ticket", label: t("admin.complaint.ticket.col_ticket", "Ticket"), locked: true },
        { key: "location", label: t("common.location"), defaultVisible: false },
        { key: "assignment", label: t("admin.complaint.ticket.col_assignment", "Assignment"), defaultVisible: false },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const locationGroup = t("common.location");
  const assignmentGroup = t("admin.complaint.ticket.col_assignment", "Assignment");
  const detailsGroup = t("common.ui_kit.details");
  const locationHidden = columnState.isVisible("location");
  const assignmentHidden = columnState.isVisible("assignment");
  const detailFields: DetailField<ComplaintTicket>[] = [
    { key: "title", label: t("admin.complaint.ticket.title_label", "Title"), group: detailsGroup, full: true, value: (row) => row.title },
    { key: "priority", label: t("admin.complaint.ticket.priority", "Priority"), group: detailsGroup, value: (row) => row.priority_name || row.priority_code },
    { key: "waste_type", label: t("admin.complaint.ticket.waste_type", "Waste Type"), group: detailsGroup, value: (row) => row.waste_type_names?.join(", ") || row.waste_type_name },
    { key: "context", label: t("admin.complaint.ticket.operational_context", "Operational context"), group: detailsGroup, value: (row) => contextTemplate(row) },
    {
      key: "feedback",
      label: t("admin.nav.feedback"),
      group: detailsGroup,
      value: (row) => {
        const feedback = feedbackByTicket.get(String(row.unique_id));
        if (!feedback) return null;
        return [typeof feedback.rating === "number" ? `★ ${feedback.rating}` : null, feedback.feedback_text]
          .filter(Boolean)
          .join(" · ") || "Feedback";
      },
    },
    { key: "district", label: "District", group: locationGroup, value: (row) => row.district_name, hidden: locationHidden },
    { key: "panchayat", label: "Panchayat", group: locationGroup, value: (row) => row.panchayat_name, hidden: locationHidden },
    { key: "zone", label: "Zone", group: locationGroup, value: (row) => row.zone_name, hidden: locationHidden },
    { key: "ward", label: "Ward", group: locationGroup, value: (row) => row.ward_name, hidden: locationHidden },
    { key: "location_text", label: t("admin.complaint.ticket.address", "Address"), group: locationGroup, full: true, value: (row) => row.location_text },
    { key: "assigned_staff", label: t("admin.complaint.ticket.assigned_staff", "Assigned Staff"), group: assignmentGroup, value: (row) => row.assigned_staff_name, hidden: assignmentHidden },
    {
      key: "next_escalation",
      label: t("admin.complaint.ticket.next_escalation", "Next Escalation"),
      group: assignmentGroup,
      value: (row) => (row.next_escalation_due_at ? formatDateTime(row.next_escalation_due_at) : null),
      hidden: assignmentHidden,
    },
    { key: "escalated_to", label: t("admin.complaint.ticket.escalated_to", "Escalated To"), group: assignmentGroup, value: (row) => (row.is_escalated ? row.escalated_to_staff_name : null) },
    { key: "escalation_level", label: t("admin.complaint.ticket.escalation_level", "Escalation Level"), group: assignmentGroup, value: (row) => row.escalation_level_name || (row.escalation_level ?? null) },
  ];

  const overdueOnPage = tableRows.filter(isOverdue).length;
  const escalatedOnPage = tableRows.filter((row) => row.is_escalated).length;
  const unassignedOnPage = tableRows.filter((row) => !row.assigned_staff_name).length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.complaint_tickets")}
        subtitle={t("admin.complaint.ticket.subtitle", "Track submitted complaints and operational actions")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            {canAdd && (
              <AddButton
                label={t("admin.complaint.ticket.add", "Add Ticket")}
                onClick={() => openDrawer(null)}
              />
            )}
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Inbox}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.complaint.ticket.tickets", "Tickets")}`}
          value={totalRecords}
          loading={tableLoading && totalRecords === 0}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={AlarmClock}
          tone="red"
          label={t("admin.complaint.ticket.overdue", "Overdue")}
          value={overdueOnPage}
          loading={tableLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={overdueOnPage > 0 ? "red" : "neutral"}
        />
        <StatCard
          index={2}
          icon={TicketCheck}
          tone="amber"
          label={t("admin.complaint.ticket.escalated", "Escalated")}
          value={escalatedOnPage}
          loading={tableLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={UserX}
          tone="blue"
          label={t("admin.complaint.ticket.unassigned", "Unassigned")}
          value={unassignedOnPage}
          loading={tableLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<ComplaintTicket>
        header={
          <FilterBar
            searchValue={query}
            onSearchChange={(value) => setQuery(value)}
            searchPlaceholder={t("admin.complaint.ticket.search", "Search tickets")}
          />
        }
        filterPanel={combineFilters(companyProject)}
        onServerExport={serverExport}
        value={tableRows}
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
        loading={tableLoading}
        stripedRows
        showGridlines
        emptyMessage={t("admin.complaint.ticket.empty", "No tickets found")}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadTableRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering)}
      >
        <Column
          header={t("common.s_no")}
          body={(_, options) => options.rowIndex + 1}
          style={{ width: "4.5rem" }}
        />
        <Column
          field="ticket_no"
          header="Ticket"
          sortable
          body={(row: ComplaintTicket) => (
            <StackCell
              primary={<span className="font-semibold">{row.ticket_no}</span>}
              lines={[
                { icon: "pi-calendar", value: formatDateTime(row.created) },
                row.source_code && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      row.source_code === "SYSTEM"
                        ? "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300"
                        : "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300"
                    }`}
                    title={row.source_code === "SYSTEM" ? "Raised automatically by the system" : undefined}
                  >
                    {row.source_code === "SYSTEM" ? "Automatic" : row.source_code.replace(/_/g, " ")}
                  </span>
                ),
              ]}
            />
          )}
        />
        <Column
          header="Customer"
          body={(row: ComplaintTicket) => (
            <StackCell
              primary={row.customer_name || row.profile_name}
              lines={[{ icon: "pi-phone", value: row.wa_phone }]}
            />
          )}
        />
        <Column
          header="Complaint"
          body={(row: ComplaintTicket) => (
            <StackCell
              primary={row.category_name}
              lines={[{ label: "Subcategory", value: row.subcategory_name }]}
            />
          )}
        />
        {columnState.isVisible("location") && locationColumn<ComplaintTicket>({
          header: t("common.location"),
          levels: [
            { label: "District", value: (row) => row.district_name },
            { label: "Panchayat", value: (row) => row.panchayat_name },
            { label: "Zone", value: (row) => row.zone_name },
            { label: "Ward", value: (row) => row.ward_name },
          ],
        })}
        <Column
          header={t("common.status")}
          body={(row: ComplaintTicket) => (
            <div className="flex flex-wrap items-center gap-1">
              {statusTemplate(row)}
              {slaTemplate(row)}
              {feedbackByTicket.has(String(row.unique_id)) && feedbackTemplate(row)}
              {row.priority_code && (
                <span className="text-xs text-gray-600 dark:text-gray-400">
                  <span className="text-gray-500">Priority:</span> {row.priority_code}
                </span>
              )}
            </div>
          )}
        />
        {columnState.isVisible("assignment") && (
          <Column
            header={t("admin.complaint.ticket.col_assignment", "Assignment")}
            body={(row: ComplaintTicket) => (
              <StackCell
                primary={row.assigned_staff_name}
                lines={[
                  {
                    label: "Next Escalation",
                    value: row.next_escalation_due_at
                      ? formatDateTime(row.next_escalation_due_at)
                      : null,
                  },
                ]}
              />
            )}
          />
        )}
        <Column
          header={t("common.actions")}
          body={(row) => (
            <div className="flex justify-center">
              <button
                type="button"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-green-700 transition-colors hover:bg-green-50 dark:text-green-300 dark:hover:bg-green-500/15"
                onClick={() => navigate(editPath(row.unique_id))}
                title="Open ticket"
                aria-label="Open ticket"
              >
                <Eye className="h-4.5 w-4.5" />
              </button>
            </div>
          )}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {drawer.key > 0 && (
        <Suspense fallback={null}>
          <TicketForm
            key={drawer.key}
            variant="drawer"
            open={drawer.open}
            onCancel={closeDrawer}
            onSaved={() => {
              closeDrawer();
              void loadTableRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
