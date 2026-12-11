import type { SpareIssue } from "./types";
import { Can } from "@/contexts/ScreenPermissionContext";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { apiErrorMessage } from "@/utils/apiErrorMessage";
import { Column } from "primereact/column";
import { useTranslation } from "react-i18next";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useStatusFilter, combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { FilterBar } from "@/components/common/FilterBar";
import { adminApi } from "@/helpers/admin/registry";
import { Switch } from "@/components/ui/switch";
import { ActionMenu } from "@/components/ui/ActionMenu";
import {
  AddButton,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  type DetailField,
} from "@/components/common/kit";
import { ArrowDownLeft, ArrowUpRight, CircleSlash, Repeat } from "lucide-react";

// Add/Edit open in a slide-over; loaded on first open only.
const SpareIssueCreationForm = lazy(() => import("./SpareIssueCreationForm"));

const recordsOf = (value: unknown): SpareIssue[] =>
  Array.isArray(value) ? value as SpareIssue[] : (value as { results?: SpareIssue[] })?.results ?? [];

const SPARE_ISSUE_COLUMN_FIELDS: Record<string, string[]> = {
  item_name: ["item_name", "item_id_input", "item_id", "item"],
  transaction_date: ["transaction_date"],
  transaction_type_id: ["transaction_type_id", "transactionType"],
  vehicle_id_input: ["vehicle_id_input", "vehicle_id", "vehicle"],
  item_id_input: ["item_id_input", "item_id", "item"],
  quantity: ["quantity"],
  is_active: ["is_active", "status", "active_status"],
};

export default function SpareIssueCreationListPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const { showColumn: showCol } = useFieldVisibility(
    "transport-master",
    "spare-issues",
    SPARE_ISSUE_COLUMN_FIELDS
  );

  const statusFilter = useStatusFilter(() => setFirst(0));
  const statusValue = statusFilter.value;

  const [rows, setRows] = useState<SpareIssue[]>([]);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  // Server total for the paginator ("1–10 of N") — the list is server-paged.
  const [totalRecords, setTotalRecords] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  // Add/Edit drawer (`key` bumps per open so the form starts fresh).
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  });
  const openFormDrawer = (id: string | null) =>
    setFormDrawer((current) => ({ open: true, id, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);
  // Search box (server-side `?search=`), debounced so typing does not refetch per key.
  const [searchText, setSearchText] = useState("");
  const search = useDebouncedValue(searchText.trim(), 350);
  // Only the newest request may update the table (older, slower ones are dropped).
  const latestRequest = useRef(0);

  const loadRows = async (page: number, limit: number) => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (statusValue) params.is_active = String(statusValue);
    if (search) params.search = search;

    try {
      const response = await adminApi.spareIssues.readAllwithPaginated(page, limit, { params });
      if (requestId !== latestRequest.current) return;
      const list = recordsOf(response);
      setRows(list);
      setTotalRecords(
        typeof (response as { count?: unknown })?.count === "number"
          ? (response as { count: number }).count
          : list.length,
      );
    } catch { Swal.fire("Error", "Unable to load spare issues.", "error"); }
    finally { if (requestId === latestRequest.current) setIsLoading(false); }
  };

  useEffect(() => {
    if (isSuperAdmin && companies.length === 0) {
      setRows([]);
      return;
    }
    if (!companyUniqueId && !isSuperAdmin) {
      setRows([]);
      return;
    }
    void loadRows(first / rowsPerPage + 1, rowsPerPage);
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length, first, rowsPerPage, statusValue, search]);

  const remove = async (row: SpareIssue) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;
    try {
      await adminApi.spareIssues.delete(row.unique_id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== row.unique_id));
      Swal.fire("Deleted", "Spare issue/return record deleted.", "success");
    } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Unable to delete spare issue/return record."), "error"); }
  };

  const statusTemplate = (row: SpareIssue) => {
    const updateStatus = async (value: boolean) => {
      try {
        await adminApi.spareIssues.update(row.unique_id, {
          company_id_input: row.company_id,
          project_id_input: row.project_id,
          vehicle_id_input: row.vehicle_id,
          transaction_date: row.transaction_date,
          transaction_type: row.transaction_type,
          item_id_input: row.item_id,
          quantity: row.quantity,
          remarks: row.remarks,
          is_active: value,
        } as Record<string, unknown>);
        setRows((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id ? { ...item, is_active: value } : item
          )
        );
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      } catch { Swal.fire("Error", "Failed to update status.", "error"); }
    };

    return (
      <Switch
        checked={row.is_active}
        onCheckedChange={updateStatus}
      />
    );
  };

  const actionTemplate = (row: SpareIssue) => (
    <div className="flex justify-center"><ActionMenu onEdit={() => openFormDrawer(row.unique_id)} onDelete={() => void remove(row)} /></div>
  );

  const indexTemplate = (_: SpareIssue, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  const typeBadge = (row: SpareIssue) =>
    row.transaction_type === "RETURN" ? (
      <StatusBadge tone="info">{t("admin.spare_issue.type_return", "Return")}</StatusBadge>
    ) : (
      <StatusBadge tone="warning">{t("admin.spare_issue.type_issue", "Issue")}</StatusBadge>
    );

  const sumQty = (type: SpareIssue["transaction_type"]) =>
    rows
      .filter((row) => row.is_active && row.transaction_type === type)
      .reduce((total, row) => total + (Number(row.quantity) || 0), 0);
  const issuedQty = sumQty("ISSUE");
  const returnedQty = sumQty("RETURN");
  const inactiveOnPage = rows.filter((row) => !row.is_active).length;

  const detailFields: DetailField<SpareIssue>[] = [
    { key: "vehicle", label: t("admin.spare_issue.vehicle", "Vehicle"), group: t("common.ui_kit.details"), value: (row) => row.vehicle_no, hidden: !showCol("vehicle_id_input") },
    { key: "remarks", label: t("admin.spare_issue.remarks", "Remarks"), group: t("common.ui_kit.details"), value: (row) => row.remarks, full: true },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Spare Issues / Returns"
        subtitle="Manage spare issue and return transactions."
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add"><AddButton label={t("admin.spare_issue.add")} onClick={() => openFormDrawer(null)} /></Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Repeat}
          tone="primary"
          label={t("admin.spare_issue.stat_transactions", "Transactions")}
          value={rows.length}
          loading={isLoading && rows.length === 0}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={1}
          icon={ArrowUpRight}
          tone="amber"
          label={t("admin.spare_issue.stat_issued_qty", "Issued qty")}
          value={issuedQty}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={ArrowDownLeft}
          tone="blue"
          label={t("admin.spare_issue.stat_returned_qty", "Returned qty")}
          value={returnedQty}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={3}
          icon={CircleSlash}
          tone="neutral"
          label={t("common.ui_kit.inactive")}
          value={inactiveOnPage}
          loading={isLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
      </StatGrid>

      <ExpandableDataTable<SpareIssue>
        value={rows}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        totalRecords={totalRecords}
        onPage={(event) => {
          setFirst(event.first);
          setRowsPerPage(event.rows);
        }}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        emptyMessage="No spare issues found."
        header={
          <FilterBar
            searchValue={searchText}
            onSearchChange={(value) => {
              setSearchText(value);
              setFirst(0);
            }}
            searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.spare_issues") })}
          />
        }
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={() => loadRows(first / rowsPerPage + 1, rowsPerPage)}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />

        {showCol("item_name") && (
          <Column
            header="Item"
            body={(row: SpareIssue) => (
              <div className="min-w-0 text-right md:text-left">
                <div className="truncate font-semibold">{row.item_name ?? ""}</div>
                {row.item_code ? <div className="truncate text-[11.5px] text-gray-500">{row.item_code}</div> : null}
              </div>
            )}
          />
        )}

        {showCol("transaction_date") && (
          <Column
            header="Transaction Date"
            style={{ width: "15%" }}
            body={(row: SpareIssue) => row.transaction_date}
          />
        )}

        {showCol("transaction_type_id") && (
          <Column
            header="Type"
            style={{ width: "10%" }}
            body={typeBadge}
          />
        )}

        {showCol("quantity") && (
          <Column
            header="Quantity"
            style={{ width: "10%" }}
            body={(row: SpareIssue) => String(row.quantity)}
          />
        )}

        {showCol("is_active") && (
          <Column
            header="Status"
            style={{ width: "7.5rem" }}
            body={statusTemplate}
          />
        )}
        <Column header="Actions" body={actionTemplate} style={{ width: "6.5rem", textAlign: "center" }} />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <SpareIssueCreationForm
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
