import type { SpareCategory } from "./types";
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

const SPARE_CATEGORY_COLUMN_FIELDS: Record<string, string[]> = {
  category_name: ["category_name", "categoryName"],
  unit: ["unit"],
  is_active: ["is_active", "status", "active_status"],
};

const recordsOf = (value: unknown): SpareCategory[] =>
  Array.isArray(value) ? value as SpareCategory[] : (value as { results?: SpareCategory[] })?.results ?? [];

export default function SpareCategoryList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const { encTransportMaster, encSpareCategory } = getEncryptedRoute();
  const { newPath, editPath } = createCrudRoutePaths(encTransportMaster, encSpareCategory);

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const [rows, setRows] = useState<SpareCategory[]>([]);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [refetchTrigger, setRefetchTrigger] = useState(0);

  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "transport-master",
    "spare-category",
    SPARE_CATEGORY_COLUMN_FIELDS
  );

  const statusFilter = useStatusFilter(() => setFirst(0));
  const statusValue = statusFilter.value;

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
      const response = await adminApi.spareCategories.readAllwithPaginated(page, limit, { params });
      const list = recordsOf(response);
      setRows(list);
    } catch { Swal.fire("Error", "Unable to load spare categories.", "error"); }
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

  const remove = async (row: SpareCategory) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;
    try {
      await adminApi.spareCategories.delete(row.unique_id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== row.unique_id));
      Swal.fire("Deleted", "Spare category deleted.", "success");
    } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Unable to delete spare category."), "error"); }
  };

  const statusTemplate = (row: SpareCategory) => {
    const updateStatus = async (value: boolean) => {
      setRefetchTrigger((prev) => prev + 1);
      try {
        await adminApi.spareCategories.update(row.unique_id, {
          company_id_input: row.company_id,
          project_id_input: row.project_id,
          category_name: row.category_name,
          unit: row.unit,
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

  const actionTemplate = (row: SpareCategory) => (
    <div className="flex justify-center"><ActionMenu onEdit={() => navigate(editPath(row.unique_id))} onDelete={() => void remove(row)} /></div>
  );

  const indexTemplate = (_: any, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  return (
    <div className="p-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-gray-800 mb-1">Spare Categories</h1>
          <p className="text-sm text-gray-500">Manage spare-part categories and units.</p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            label={t("admin.spare_category.add")}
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
        emptyMessage="No spare categories found."
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
      >
        <Column header="#" body={indexTemplate} style={{ width: "5%" }} />

        {showCol("category_name") && (
          <Column
            header="Category Name"
            style={{ width: "30%" }}
            body={(row: SpareCategory) => row.category_name}
          />
        )}

        {showCol("unit") && (
          <Column
            header="Unit"
            style={{ width: "15%" }}
            body={(row: SpareCategory) => row.unit}
          />
        )}

        {showCol("is_active") && (
          <Column
            header="Status"
            style={{ width: "10%" }}
            body={statusTemplate}
          />
        )}

        <Column header="Actions" body={actionTemplate} style={{ width: "12%" }} />
      </DataTable>
    </div>
  );
}
