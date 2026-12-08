import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FilterMatchMode } from "primereact/api";
import type { DataTableFilterMeta } from "primereact/datatable";

import {
  ColumnVisibilityMenu,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  useColumnVisibility,
  type DetailField,
} from "@/components/common/kit";
import { Clock, LogIn, ShieldAlert, UserCheck } from "lucide-react";
import { FilterBar } from "@/components/common/FilterBar";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters, useOptionFilter } from "@/components/filters/useOptionFilter";
import { filterRowsForExport } from "@/utils/adminListExport";

import type { LoginAuditRecord } from "./types";
import { SESSION_STATE_OPTIONS, sessionStateOf } from "./sessionState";
import { formatDateTime, shortUserAgent } from "./format";
import { useLoginAudits } from "./useLoginAudits";
import { renderLoginAuditColumns } from "./loginAuditColumns";
import LoginAuditDetail from "./LoginAuditDetail";

const LOGIN_AUDIT_SEARCH_FIELDS = [
  "unique_id",
  "username",
  "ip_address",
  "user_agent",
  "reason",
  "logout_type_display",
  "company_name",
  "project_name",
];

export default function LoginAuditList() {
  const { t } = useTranslation();

  const companyProject = useCompanyProjectFilter();
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { isSuperAdmin } = companyProject.selection;

  const [selectedAudit, setSelectedAudit] = useState<LoginAuditRecord | null>(null);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [filters, setFilters] = useState<DataTableFilterMeta>({
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
    session_state: { value: null, matchMode: FilterMatchMode.EQUALS },
  });

  // Logout type: sent to the API and mirrored into the table's own
  // session_state column filter, both from the APPLIED value.
  const sessionStateFilter = useOptionFilter({
    param: "session_state",
    label: "Logout type",
    options: SESSION_STATE_OPTIONS,
    allLabel: "All Logout Types",
    onAppliedChange: (value) =>
      setFilters((prev) => ({
        ...prev,
        session_state: { value: value || null, matchMode: FilterMatchMode.EQUALS },
      })),
  });
  const sessionState = sessionStateFilter.value;

  const { rows, isLoading, reload } = useLoginAudits({
    companyUniqueId,
    projectId,
    sessionState,
    isSuperAdmin,
  });

  const onGlobalFilterChange = (value: string) => {
    setGlobalFilterValue(value);
    setFilters((prev) => ({ ...prev, global: { value, matchMode: FilterMatchMode.CONTAINS } }));
  };

  const columnState = useColumnVisibility(
    "login-audits",
    useMemo(
      () => [
        { key: "user", label: "User", locked: true },
        { key: "device", label: "Device", defaultVisible: false },
        { key: "session_time", label: "Session Time", locked: true },
        { key: "company_project", label: "Company / Project", defaultVisible: false },
      ],
      [],
    ),
  );
  const { isVisible } = columnState;
  const columns = useMemo(
    () => renderLoginAuditColumns({ t, onView: setSelectedAudit, isVisible }),
    [t, isVisible],
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const detailGroup = t("common.ui_kit.details");
  const detailFields: DetailField<LoginAuditRecord>[] = [
    { key: "ip", label: "IP address", group: detailGroup, value: (row) => row.ip_address, hidden: isVisible("device") },
    { key: "device", label: "Device", group: detailGroup, value: (row) => (row.user_agent ? shortUserAgent(row.user_agent) : ""), hidden: isVisible("device") },
    { key: "company", label: t("common.company"), group: detailGroup, value: (row) => row.company_name, hidden: isVisible("company_project") },
    { key: "project", label: t("common.project"), group: detailGroup, value: (row) => row.project_name, hidden: isVisible("company_project") },
    { key: "last_activity", label: t("admin.login_audit.last_activity", "Last activity"), group: detailGroup, value: (row) => (row.last_activity_at ? formatDateTime(row.last_activity_at) : "") },
    { key: "logout_at", label: t("admin.login_audit.logout_at", "Logged out at"), group: detailGroup, value: (row) => (row.logout_at ? formatDateTime(row.logout_at) : "") },
    { key: "reason", label: t("admin.login_audit.reason", "Reason"), group: detailGroup, value: (row) => row.reason, tone: "danger", full: true },
    { key: "user_agent", label: t("admin.login_audit.user_agent", "User agent"), group: detailGroup, value: (row) => row.user_agent, full: true },
  ];

  // Stats over the loaded list (the API returns the whole filtered list).
  const stats = useMemo(() => {
    let active = 0;
    let failed = 0;
    let timedOut = 0;
    rows.forEach((row) => {
      const state = sessionStateOf(row);
      if (state === "active") active += 1;
      else if (state === "failed") failed += 1;
      else if (state === "idle_timeout" || state === "token_expired") timedOut += 1;
    });
    return { active, failed, timedOut };
  }, [rows]);

  const exportRows = useMemo(
    () => filterRowsForExport(rows, LOGIN_AUDIT_SEARCH_FIELDS, globalFilterValue),
    [rows, globalFilterValue],
  );

  const statsLoading = isLoading && rows.length === 0;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.login_audit")}
        subtitle={t("admin.login_audit.subtitle", "Login audit records")}
        actions={<ExportSlot slotRef={setExportSlot} />}
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={LogIn}
          tone="primary"
          label={t("admin.login_audit.stat_total", "Logins")}
          value={rows.length}
          loading={statsLoading}
        />
        <StatCard
          index={1}
          icon={UserCheck}
          tone="secondary"
          label={t("admin.login_audit.stat_active", "Active sessions")}
          value={stats.active}
          loading={statsLoading}
        />
        <StatCard
          index={2}
          icon={ShieldAlert}
          tone="red"
          label={t("admin.login_audit.stat_failed", "Failed logins")}
          value={stats.failed}
          loading={statsLoading}
          trendTone={stats.failed > 0 ? "red" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Clock}
          tone="amber"
          label={t("admin.login_audit.stat_timed_out", "Timed out / expired")}
          value={stats.timedOut}
          loading={statsLoading}
        />
      </StatGrid>

      <ExpandableDataTable<LoginAuditRecord>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("admin.login_audit.search", "Search login audits...")}
          />
        }
        value={rows}
        exportRows={exportRows}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading && rows.length === 0}
        filters={filters}
        onFilter={(e) => setFilters(e.filters as DataTableFilterMeta)}
        filterPanel={combineFilters(companyProject, sessionStateFilter)}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_records")}
        globalFilterFields={LOGIN_AUDIT_SEARCH_FIELDS}
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={reload}
      >
        {columns}
      </ExpandableDataTable>

      <LoginAuditDetail audit={selectedAudit} onClose={() => setSelectedAudit(null)} />
    </div>
  );
}
