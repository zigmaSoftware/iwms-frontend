import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, MessageSquareText, Star, XCircle } from "lucide-react";
import Swal from "@/lib/notify";
import { Column } from "primereact/column";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";
import { FilterBar } from "@/components/common/FilterBar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { complaintFeedbackApi } from "@/features/complaintTicketing/api";
import type { ComplaintFeedback } from "@/features/complaintTicketing/types";
import { asArray, errorText, formatDateTime, yesNo } from "../utils";
import { StackCell } from "@/components/common/TableCells";
import {
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  type DetailField,
} from "@/components/common/kit";

const SORTABLE_FIELDS = new Set(["rating", "submitted_at"]);

export default function FeedbackList() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ComplaintFeedback[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);

  // Feedback has no company column of its own — it hangs off a ticket, which
  // does — so `ComplaintFeedbackViewSet` filters through `ticket__company_id`.
  // The pickers are the same ones every company-scoped list uses.
  const companyProject = useCompanyProjectFilter(() => setFirst(0));
  const companyUniqueId = companyProject.companyId;
  const selectedProjectId = companyProject.projectId;
  const scopeParams = companyProject.applied;

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  const loadRows = async (
    page: number,
    limit: number,
    search: string,
    orderingParam?: string,
  ) => {
    setIsLoading(true);
    try {
      const response = await complaintFeedbackApi.readAllwithPaginated(
        page,
        limit,
        {
          params: {
            ...scopeParams,
            ...(search ? { search } : {}),
            ...(orderingParam ? { ordering: orderingParam } : {}),
          },
        },
      );
      setRows(asArray<ComplaintFeedback>(response));
      setTotalRecords(
        typeof response?.count === "number"
          ? response.count
          : asArray<ComplaintFeedback>(response).length,
      );
    } catch (err) {
      Swal.fire("Error", errorText(err, "Unable to load feedback"), "error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, rowsPerPage, searchTerm, ordering, companyUniqueId, selectedProjectId]);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  // "All data" is exported on the server with the active scope + search,
  // since the table is lazily paginated and only holds one page.
  const serverExport = (filename: string, sheetName: string) =>
    complaintFeedbackApi.exportToExcel(
      {
        params: { ...scopeParams, ...(searchTerm ? { search: searchTerm } : {}) },
      },
      filename,
      sheetName,
    );

  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const detailGroup = t("common.ui_kit.details");
  const detailFields: DetailField<ComplaintFeedback>[] = [
    { key: "feedback_text", label: "Feedback", group: detailGroup, full: true, value: (row) => row.feedback_text },
    { key: "submitted_at", label: "Submitted", group: detailGroup, value: (row) => formatDateTime(row.submitted_at) },
  ];

  const rated = rows.filter((row) => typeof row.rating === "number");
  const averageRating = rated.length
    ? rated.reduce((sum, row) => sum + Number(row.rating), 0) / rated.length
    : 0;
  const solvedOnPage = rows.filter((row) => row.is_issue_solved).length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.complaint.feedback.title", "Complaint Feedback")}
        subtitle={t("admin.complaint.feedback.subtitle", "Citizen feedback captured after resolution")}
        actions={<ExportSlot slotRef={setExportSlot} />}
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={MessageSquareText}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.feedback")}`}
          value={totalRecords}
          loading={isLoading && totalRecords === 0}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={Star}
          tone="amber"
          label={t("admin.complaint.feedback.avg_rating", "Average rating")}
          value={averageRating}
          decimals={1}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={CheckCircle2}
          tone="secondary"
          label={t("admin.complaint.feedback.solved", "Issue solved")}
          value={solvedOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={XCircle}
          tone="red"
          label={t("admin.complaint.feedback.not_solved", "Not solved")}
          value={rows.length - solvedOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={rows.length - solvedOnPage > 0 ? "red" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<ComplaintFeedback>
        onServerExport={serverExport}
        value={rows}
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
        loading={isLoading}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={(value) => setGlobalFilterValue(value)}
            searchPlaceholder={t("admin.complaint.feedback.search", "Search Feedback...")}
          />
        }
        filterPanel={combineFilters(companyProject)}
        stripedRows
        showGridlines
        emptyMessage={t("admin.complaint.feedback.empty", "No feedback found")}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage, searchTerm, ordering)}
      >
        <Column
          header={t("common.s_no")}
          body={(_, options) => options.rowIndex + 1}
          style={{ width: "4.5rem" }}
        />
        <Column
          field="submitted_at"
          header="Ticket"
          sortable={SORTABLE_FIELDS.has("submitted_at")}
          body={(row: ComplaintFeedback) => (
            <StackCell
              primary={<span className="font-semibold">{row.ticket_no || row.ticket || "-"}</span>}
              lines={[{ icon: "pi-calendar", value: formatDateTime(row.submitted_at) }]}
            />
          )}
        />
        <Column
          field="customer_name"
          header="Customer"
          body={(row) => row.customer_name || row.customer || "-"}
        />
        <Column
          field="rating"
          header="Rating"
          sortable
          style={{ width: "7rem" }}
          body={(row: ComplaintFeedback) =>
            typeof row.rating === "number" ? (
              <span className="whitespace-nowrap font-semibold text-amber-600 dark:text-amber-400">★ {row.rating}</span>
            ) : (
              "-"
            )
          }
        />
        <Column
          header="Issue Solved"
          style={{ width: "8.5rem" }}
          body={(row: ComplaintFeedback) => (
            <StatusBadge tone={row.is_issue_solved ? "success" : "warning"}>{yesNo(row.is_issue_solved)}</StatusBadge>
          )}
        />
        <Column
          field="feedback_text"
          header="Feedback"
          body={(row: ComplaintFeedback) => (
            <span className="line-clamp-2" title={row.feedback_text ?? undefined}>
              {row.feedback_text || "-"}
            </span>
          )}
        />
      </ExpandableDataTable>
    </div>
  );
}
