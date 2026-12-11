import type { TripDelayReportRecord, TripDelayStatus } from "./types";
import { DELAY_STATUS_LABELS } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useFocusRecord } from "@/hooks/useFocusRecord";
import { FocusRecordBanner } from "@/components/common/FocusRecordBanner";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import { Column } from "primereact/column";
import { Button } from "primereact/button";
import { InputTextarea } from "primereact/inputtextarea";
import { Dialog } from "primereact/dialog";
import type { DataTablePageEvent, DataTableSortEvent, SortOrder } from "primereact/datatable";
import { CheckCircle2, Clock, Flag, TriangleAlert } from "lucide-react";

import { api } from "@/api";
import { tripDelayReportApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { StackCell } from "@/components/common/TableCells";
import { FilterSection } from "@/components/common/ListToolbar";
import { FormSelect } from "@/components/common/FormSelect";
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
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";
import { EvidenceImagePreview } from "@/components/common/EvidenceImagePreview";

// "Report Delay" opens in a slide-over; loaded on first open only.
const TripDelayReportForm = lazy(() => import("./tripDelayReportForm"));

/**
 * Delays reported by drivers from the app — a puncture, a minor repair, a
 * blocked road — or logged here via "Report Delay" (tripDelayReportForm).
 * Beyond that, two state nudges (Acknowledge, Resolve): a delay does not
 * change the trip, so unlike Vehicle Breakdown there is nothing to reassign.
 */

const STATUS_TONES: Record<TripDelayStatus, StatusBadgeTone> = {
  REPORTED: "warning",
  ACKNOWLEDGED: "info",
  RESOLVED: "success",
};

// An open (Reported) delay is live — its dot pulses.
const DelayStatusBadge = ({ value }: { value: TripDelayStatus }) => (
  <StatusBadge tone={STATUS_TONES[value] ?? "neutral"} pulse={value === "REPORTED"}>
    {DELAY_STATUS_LABELS[value] ?? value}
  </StatusBadge>
);

const extractError = (error: any): string => {
  const data = error?.response?.data;
  if (!data) return "An unexpected error occurred.";
  if (typeof data === "string") return data;
  if (typeof data?.message === "string") return data.message;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data === "object") {
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return "An unexpected error occurred.";
};

// "2026-12-01T09:30:00Z" → local "1 Dec 2026, 9:30 am"; null stays empty.
const formatDateTime = (value: string | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

const toRecordList = (value: unknown): TripDelayReportRecord[] => {
  if (Array.isArray(value)) return value as TripDelayReportRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: TripDelayReportRecord[] }).results;
  }
  return [];
};

const STATUS_CHOICES = ["REPORTED", "ACKNOWLEDGED", "RESOLVED"] as const;

// Must match TripDelayReportViewSet.ordering_fields — anything else is a no-op.
const SORTABLE_FIELDS = new Set(["created_at", "status", "delay_reason"]);

/* ── Acknowledge / Resolve dialog ────────────────────────────────── */
function RemarksDialog({
  row,
  mode,
  isLoading,
  onClose,
  onConfirm,
}: {
  row: TripDelayReportRecord;
  mode: "acknowledge" | "resolve";
  isLoading: boolean;
  onClose: () => void;
  onConfirm: (remarks: string) => void;
}) {
  const [remarks, setRemarks] = useState("");
  const isAck = mode === "acknowledge";

  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <div>
          <p className="text-lg font-bold text-gray-800">
            {isAck ? "Acknowledge Delay" : "Mark Delay Resolved"}
          </p>
          <p className="text-xs text-gray-400 font-normal mt-0.5">{row.unique_id}</p>
        </div>
      }
      footer={
        <div className="flex justify-end gap-2 pt-2">
          <Button label="Cancel" className="p-button-text p-button-secondary" onClick={onClose} disabled={isLoading} />
          <Button
            label={isAck ? "Acknowledge" : "Resolve"}
            icon={isAck ? "pi pi-check" : "pi pi-flag"}
            className={isAck ? "p-button-info" : "p-button-success"}
            loading={isLoading}
            onClick={() => onConfirm(remarks)}
          />
        </div>
      }
      style={{ width: "460px" }}
      modal
      draggable={false}
      resizable={false}
    >
      <div className="flex flex-col gap-4 pt-2">
        <div className="rounded bg-gray-50 p-3 text-sm">
          <p className="text-gray-500 text-xs uppercase tracking-wide">Driver reported</p>
          <p className="font-semibold text-gray-800 mt-0.5">{row.delay_reason_display}</p>
          <p className="text-gray-600 mt-1">{row.delay_remarks}</p>
          {row.estimated_delay_minutes != null && (
            <p className="text-xs text-gray-500 mt-1">
              Estimated delay: {row.estimated_delay_minutes} min
            </p>
          )}
        </div>
        <div>
          <p className="text-sm font-medium text-gray-700 mb-1.5">Remarks (optional)</p>
          <InputTextarea
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            rows={3}
            className="w-full text-sm"
            placeholder="Anything to note for the record…"
            autoResize
          />
        </div>
      </div>
    </Dialog>
  );
}

/* ── Main Component ──────────────────────────────────────────────── */
export default function TripDelayReportList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();

  const [rawRows, setRawRows] = useState<TripDelayReportRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<string | undefined>("created_at");
  const [sortOrder, setSortOrder] = useState<SortOrder>(-1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const requestIdRef = useRef(0);
  // "Report Delay" drawer. `key` bumps on every open so the form starts
  // fresh, and the form stays mounted after closing so its slide-out plays.
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; key: number }>({ open: false, key: 0 });
  const openFormDrawer = () => setFormDrawer((current) => ({ open: true, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));

  const resetPage = () => setFirst(0);
  const location = useLocation();
  // Opened from a notification: show just that delay report.
  const { focusId, clearFocus } = useFocusRecord();
  const restoredState = location.state as {
    companyUniqueId?: string;
    projectId?: string;
  } | null;
  const companyProject = useCompanyProjectFilter(resetPage, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;

  // Open delays first — that is what a supervisor is here to act on, so
  // "Reported" is the default (Reset returns to it; removing the chip = All).
  const statusPart = useDraftFilter({
    empty: { status: "REPORTED" },
    chips: {
      status: {
        label: "Status",
        format: (value) => DELAY_STATUS_LABELS[value as TripDelayStatus] ?? value,
      },
    },
    onAppliedChange: resetPage,
  });
  const statusFilter = statusPart.applied.status as TripDelayStatus | "";

  const [target, setTarget] = useState<TripDelayReportRecord | null>(null);
  const [mode, setMode] = useState<"acknowledge" | "resolve">("acknowledge");
  const [isSaving, setIsSaving] = useState(false);

  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  const loadRows = async (page: number, limit: number) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;
      if (focusId) {
        params.unique_id = focusId;
      } else {
        if (searchTerm.trim()) params.search = searchTerm.trim();
        if (statusFilter) params.status = statusFilter;
      }
      if (ordering) params.ordering = ordering;

      const response = await tripDelayReportApi.readAllwithPaginated(page, limit, { params });
      if (requestId !== requestIdRef.current) return;
      const list = toRecordList(response);
      setRawRows(list);
      setTotalRecords(
        typeof (response as { count?: number })?.count === "number"
          ? ((response as { count?: number }).count as number)
          : list.length,
      );
    } catch {
      if (requestId !== requestIdRef.current) return;
      Swal.fire(t("common.error"), t("common.load_failed"), "error");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) {
      requestIdRef.current += 1;
      setRawRows([]);
      setTotalRecords(0);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      requestIdRef.current += 1;
      setRawRows([]);
      setTotalRecords(0);
      return;
    }
    void loadRows(first / rowsPerPage + 1, rowsPerPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyUniqueId, projectId, companies.length, isSuperAdmin, first, rowsPerPage, searchTerm, ordering, statusFilter, focusId, t]);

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

  const handleConfirm = async (remarks: string) => {
    if (!target) return;
    setIsSaving(true);
    try {
      const { data } = await api.patch(
        `/schedule-operations/trip-delay-reports/${target.unique_id}/${mode}/`,
        remarks ? { supervisor_remarks: remarks } : {},
      );
      // Patch the row in place rather than dropping it: unlike a Re-Trip
      // approval this record stays relevant (an acknowledged delay is still
      // open), and the active status filter decides whether it stays visible.
      setRawRows((prev) =>
        prev
          .map((r) => (r.unique_id === target.unique_id ? { ...r, ...(data ?? {}) } : r))
          .filter((r) => (statusFilter ? r.status === statusFilter : true)),
      );
      setTarget(null);
      Swal.fire({
        icon: "success",
        title: mode === "acknowledge" ? "Acknowledged" : "Resolved",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (err: any) {
      Swal.fire(t("common.error"), extractError(err), "error");
    } finally {
      setIsSaving(false);
    }
  };

  const actionTemplate = (row: TripDelayReportRecord) => {
    const actions: ActionMenuItem[] = [];
    if (canEdit && row.status === "REPORTED") {
      actions.push({
        key: "acknowledge",
        label: t("admin.trip_delay_report.acknowledge", "Acknowledge"),
        icon: <CheckCircle2 />,
        onClick: () => {
          setMode("acknowledge");
          setTarget(row);
        },
      });
    }
    if (canEdit && row.status !== "RESOLVED") {
      actions.push({
        key: "resolve",
        label: t("admin.trip_delay_report.mark_resolved", "Mark resolved"),
        icon: <Flag />,
        onClick: () => {
          setMode("resolve");
          setTarget(row);
        },
      });
    }
    return (
      <div className="flex justify-center">
        {actions.length > 0 ? <ActionMenu actions={actions} /> : <span className="text-gray-300">—</span>}
      </div>
    );
  };

  const header = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={setGlobalFilterValue}
      searchPlaceholder={t("admin.trip_delay_report.search", "Search delays…")}
    />
  );

  // Status is a one-line dropdown; "All" (the placeholder row) maps to "".
  const statusField = (
    <FilterSection label={t("common.status")}>
      <FormSelect
        value={statusPart.draft.status}
        onChange={(value) => statusPart.setField("status", value)}
        options={STATUS_CHOICES.map((s) => ({ value: s, label: DELAY_STATUS_LABELS[s] }))}
        placeholder={t("common.all", "All")}
        searchable={false}
      />
    </FilterSection>
  );

  /* ── Toolbar: optional columns + Export slot in the page header ── */
  const columnState = useColumnVisibility(
    "trip_delay_reports",
    useMemo(
      () => [
        { key: "delay", label: t("admin.trip_delay_report.delay", "Delay"), locked: true },
        { key: "reason", label: t("admin.trip_delay_report.reason", "Reason") },
        { key: "reported_by", label: t("admin.trip_delay_report.reported_by", "Reported by") },
        { key: "evidence", label: t("admin.trip_delay_report.evidence", "Evidence"), defaultVisible: false },
        { key: "status", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  /* ── Detail panel (fields not in the main row) ── */
  const delayGroup = t("admin.trip_delay_report.group_delay", "Delay");
  const reviewGroup = t("admin.trip_delay_report.group_review", "Review");
  const detailFields: DetailField<TripDelayReportRecord>[] = [
    {
      key: "reason",
      label: t("admin.trip_delay_report.reason", "Reason"),
      group: delayGroup,
      value: (r) => r.delay_reason_display,
      hidden: columnState.isVisible("reason"),
    },
    {
      key: "est_delay",
      label: t("admin.trip_delay_report.est_delay", "Est. delay"),
      group: delayGroup,
      value: (r) => (r.estimated_delay_minutes != null ? `${r.estimated_delay_minutes} min` : null),
      hidden: columnState.isVisible("reason"),
    },
    {
      key: "reported_by",
      label: t("admin.trip_delay_report.reported_by", "Reported by"),
      group: delayGroup,
      value: (r) => r.reported_by_name,
      hidden: columnState.isVisible("reported_by"),
    },
    { key: "delay_time", label: t("admin.trip_delay_report.delay_time", "Delay time"), group: delayGroup, value: (r) => r.delay_time?.slice(0, 5) },
    { key: "location", label: t("admin.trip_delay_report.location", "Location"), group: delayGroup, value: (r) => r.delay_location },
    {
      key: "coordinates",
      label: t("admin.trip_delay_report.coordinates", "Coordinates"),
      group: delayGroup,
      value: (r) => (r.delay_lat && r.delay_lng ? `${r.delay_lat}, ${r.delay_lng}` : null),
    },
    {
      key: "remarks",
      label: t("admin.trip_delay_report.remarks", "Remarks"),
      group: delayGroup,
      full: true,
      value: (r) => r.delay_remarks,
    },
    {
      key: "evidence",
      label: t("admin.trip_delay_report.evidence", "Evidence"),
      group: delayGroup,
      value: (r) =>
        r.evidence_image_url ? (
          <EvidenceImagePreview url={r.evidence_image_url} label={`Delay evidence ${r.unique_id}`} />
        ) : null,
      hidden: columnState.isVisible("evidence"),
    },
    { key: "acknowledged_by", label: t("admin.trip_delay_report.acknowledged_by", "Acknowledged by"), group: reviewGroup, value: (r) => r.acknowledged_by },
    { key: "acknowledged_at", label: t("admin.trip_delay_report.acknowledged_at", "Acknowledged at"), group: reviewGroup, value: (r) => formatDateTime(r.acknowledged_at) },
    { key: "resolved_at", label: t("admin.trip_delay_report.resolved_at", "Resolved at"), group: reviewGroup, value: (r) => formatDateTime(r.resolved_at) },
    { key: "created_at", label: t("admin.trip_delay_report.reported_at", "Reported at"), group: reviewGroup, value: (r) => formatDateTime(r.created_at) },
    {
      key: "supervisor_remarks",
      label: t("admin.trip_delay_report.supervisor_remarks", "Supervisor remarks"),
      group: reviewGroup,
      full: true,
      value: (r) => r.supervisor_remarks,
    },
  ];

  const countOnPage = (status: TripDelayStatus) => rawRows.filter((r) => r.status === status).length;
  const reportedOnPage = countOnPage("REPORTED");

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.trip_delay_report.title", "Trip Delays")}
        subtitle={t(
          "admin.trip_delay_report.subtitle",
          "Hold-ups reported by drivers that did not take the vehicle off the road",
        )}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton label={t("admin.trip_delay_report.report_delay", "Report Delay")} onClick={openFormDrawer} />
            </Can>
          </>
        }
      />

      <FocusRecordBanner recordId={focusId} onClear={clearFocus} />

      <StatGrid>
        <StatCard
          index={0}
          icon={Clock}
          tone="primary"
          label={t("admin.trip_delay_report.stat_total", "Delays")}
          value={totalRecords}
          loading={loading && totalRecords === 0}
          trend={statusFilter ? DELAY_STATUS_LABELS[statusFilter] : t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={TriangleAlert}
          tone="amber"
          label={DELAY_STATUS_LABELS.REPORTED}
          value={reportedOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={reportedOnPage > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={2}
          icon={CheckCircle2}
          tone="blue"
          label={DELAY_STATUS_LABELS.ACKNOWLEDGED}
          value={countOnPage("ACKNOWLEDGED")}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={Flag}
          tone="secondary"
          label={DELAY_STATUS_LABELS.RESOLVED}
          value={countOnPage("RESOLVED")}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<TripDelayReportRecord>
        value={rawRows}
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
        loading={loading}
        header={header}
        filterPanel={combineFilters(companyProject, {
          ...statusPart,
          // the default is applied before any commit captures a chip label
          chips: statusPart.chips.map((chip) => ({
            ...chip,
            value: DELAY_STATUS_LABELS[statusFilter as TripDelayStatus] ?? chip.value,
          })),
          field: statusField,
        })}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("admin.trip_delay_report.empty", "No delays reported.")}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column
          header={t("common.s_no")}
          body={(_: TripDelayReportRecord, { rowIndex }: { rowIndex: number }) => rowIndex + 1}
          style={{ width: "4.5rem" }}
        />
        <Column
          field="unique_id"
          header={t("admin.trip_delay_report.delay", "Delay")}
          body={(r: TripDelayReportRecord) => (
            <StackCell
              primary={<span className="font-semibold">{r.unique_id}</span>}
              lines={[
                { label: t("admin.trip_delay_report.trip", "Trip"), value: r.trip_assignment_id },
                { icon: "pi-calendar", value: r.trip_date },
                { icon: "pi-truck", value: r.vehicle_no },
              ]}
            />
          )}
        />
        {columnState.isVisible("reason") && (
          <Column
            field="delay_reason"
            header={t("admin.trip_delay_report.reason", "Reason")}
            sortable
            body={(r: TripDelayReportRecord) => (
              <StackCell
                primary={r.delay_reason_display}
                lines={[
                  {
                    label: t("admin.trip_delay_report.est_delay", "Est. delay"),
                    value: r.estimated_delay_minutes != null ? `${r.estimated_delay_minutes} min` : null,
                  },
                ]}
              />
            )}
          />
        )}
        {columnState.isVisible("reported_by") && (
          <Column
            field="reported_by_name"
            header={t("admin.trip_delay_report.reported_by", "Reported by")}
            body={(r: TripDelayReportRecord) => (
              <StackCell
                primary={r.reported_by_name}
                lines={[{ icon: "pi-clock", value: r.delay_time?.slice(0, 5) }]}
              />
            )}
          />
        )}
        {columnState.isVisible("evidence") && (
          <Column
            header={t("admin.trip_delay_report.evidence", "Evidence")}
            style={{ width: "7rem" }}
            body={(r: TripDelayReportRecord) => (
              <EvidenceImagePreview url={r.evidence_image_url} label={`Delay evidence ${r.unique_id}`} />
            )}
          />
        )}
        <Column
          field="status"
          header={t("common.status")}
          sortable
          style={{ width: "9rem" }}
          body={(r: TripDelayReportRecord) => <DelayStatusBadge value={r.status} />}
        />
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {target && (
        <RemarksDialog
          row={target}
          mode={mode}
          isLoading={isSaving}
          onClose={() => setTarget(null)}
          onConfirm={handleConfirm}
        />
      )}

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <TripDelayReportForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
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
