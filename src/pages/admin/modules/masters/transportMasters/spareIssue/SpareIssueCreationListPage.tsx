import type { SpareIssue } from "./types";
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { apiErrorMessage } from "@/utils/apiErrorMessage";
import { DataTable } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";
import { Button } from "primereact/button";
import { useTranslation } from "react-i18next";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useStatusFilter, combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { adminApi } from "@/helpers/admin/registry";
import { Switch } from "@/components/ui/switch";
import { ActionMenu } from "@/components/ui/ActionMenu";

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
  const navigate = useNavigate();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const { encTransportMaster, encSpareIssues } = getEncryptedRoute();
  const { newPath, editPath } = createCrudRoutePaths(encTransportMaster, encSpareIssues);

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "transport-master",
    "spare-issues",
    SPARE_ISSUE_COLUMN_FIELDS
  );

  const statusFilter = useStatusFilter(() => setFirst(0));
  const statusValue = statusFilter.value;

  const [rows, setRows] = useState<SpareIssue[]>([]);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [refetchTrigger, setRefetchTrigger] = useState(0);

  useEffect(() => {
    setRefetchTrigger((prev) => prev + 1);
  }, [companyUniqueId, projectId, statusValue]);

  const loadRows = async (page: number, limit: number) => {
    setIsLoading(true);
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (statusValue) params.is_active = String(statusValue);

    try {
      const response = await adminApi.spareIssues.readAllwithPaginated(page, limit, { params });
      const list = recordsOf(response);
      setRows(list);
    } catch { Swal.fire("Error", "Unable to load spare issues.", "error"); }
    finally { setIsLoading(false); }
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
    void loadRows(first + 1, rowsPerPage);
  }, [t, companyUniqueId, projectId, isSuperAdmin, companies.length, first, rowsPerPage, statusValue]);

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
      setRefetchTrigger((prev) => prev + 1);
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
        } as any);
        setRows((current) =>
          current.map((item) =>
            item.unique_id === row.unique_id ? { ...item, is_active: value } : item
          )
        );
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
    <div className="flex justify-center"><ActionMenu onEdit={() => navigate(editPath(row.unique_id))} onDelete={() => void remove(row)} /></div>
  );

  const indexTemplate = (_: any, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  return (
    <div className="p-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-gray-800 mb-1">Spare Issues / Returns</h1>
          <p className="text-sm text-gray-500">Manage spare issue and return transactions.</p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            label={t("admin.spare_issue.add")}
            icon="pi pi-plus"
            className="p-button-success"
            onClick={() => navigate(newPath, { state: { companyUniqueId, projectId } })}
          />
        </div>
      </div>

      <DataTable
        value={rows}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        emptyMessage="No spare issues found."
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
      >
        <Column header="#" body={indexTemplate} style={{ width: "5%" }} />

        {showCol("item_name") && (
          <Column
            header="Item"
            style={{ width: "25%" }}
          body={(row: SpareIssue) => `${row.item_code ?? ""} - ${row.item_name ?? ""}`}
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
            body={(row: SpareIssue) => row.transaction_type}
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
            style={{ width: "10%" }}
            body={statusTemplate}
          />
        )}
        <Column header="Actions" body={actionTemplate} style={{ width: "15%" }} />
      </DataTable>
    </div>
  );
}
