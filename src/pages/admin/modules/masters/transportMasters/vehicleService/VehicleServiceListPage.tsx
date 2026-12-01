import type { VehicleService } from "./types";
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { apiErrorMessage } from "@/utils/apiErrorMessage";
import { DataTable } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";
import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";
import { useTranslation } from "react-i18next";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useStatusFilter, combineFilters } from "@/components/filters/useOptionFilter";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { adminApi } from "@/helpers/admin/registry";
import { Switch } from "@/components/ui/switch";
import { ActionMenu } from "@/components/ui/ActionMenu";

const recordsOf = (value: unknown): VehicleService[] =>
  Array.isArray(value) ? value as VehicleService[] : (value as { results?: VehicleService[] })?.results ?? [];

const TYRE_BATTERY_COLUMN_FIELDS: Record<string, string[]> = {
  service_date: ["service_date"],
  item_type_id: ["item_type_id", "itemType"],
  vehicle_id_input: ["vehicle_id_input", "vehicle_id", "vehicle"],
  item_name: ["item_name", "item_id", "item"],
  item_code: ["item_code"],
  vehicle_no: ["vehicle_no", "vehicle_id", "vehicle"],
  service_cost: ["service_cost"],
  is_active: ["is_active", "status", "active_status"],
  document: ["document"],
};

export default function VehicleServiceListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const restoredState = location.state as { companyUniqueId?: string; projectId?: string } | null;

  const { encTransportMaster, encVehicleService } = getEncryptedRoute();
  const { newPath, editPath } = createCrudRoutePaths(encTransportMaster, encVehicleService);

  const companyProject = useCompanyProjectFilter(() => {}, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId, selection } = companyProject;
  const { companies, isSuperAdmin } = selection;

  const { showColumn: showCol, filterPayload } = useFieldVisibility(
    "transport-master",
    "vehicle-services",
    TYRE_BATTERY_COLUMN_FIELDS
  );

  const statusFilter = useStatusFilter(() => setFirst(0));
  const statusValue = statusFilter.value;

  const [openDocument, setOpenDocument] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<string | null>(null);

  const [rows, setRows] = useState<VehicleService[]>([]);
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
      const response = await adminApi.vehicleServices.readAllwithPaginated(page, limit, { params });
      const list = recordsOf(response);
      setRows(list);
    } catch { Swal.fire("Error", "Unable to load tyre/battery records.", "error"); }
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

  const remove = async (row: VehicleService) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;
    try {
      await adminApi.vehicleServices.delete(row.unique_id, withDeleteReason(reason));
      setRows((current) => current.filter((item) => item.unique_id !== row.unique_id));
      Swal.fire("Deleted", "Vehicle service record deleted.", "success");
    } catch (error) { Swal.fire("Error", apiErrorMessage(error, "Unable to delete vehicle service record."), "error"); }
  };

  const openDocumentPopup = (documentUrl: string | null, rowId: string) => {
    if (!documentUrl) return;
    setSelectedDocument(documentUrl);
    setOpenDocument(true);
  };

  const statusTemplate = (row: VehicleService) => {
    const updateStatus = async (value: boolean) => {
      setRefetchTrigger((prev) => prev + 1);
      try {
        await adminApi.vehicleServices.update(row.unique_id, {
          company_id_input: row.company_id,
          project_id_input: row.project_id,
          vehicle_id_input: row.vehicle_id,
          item_type_id: row.item_type,
          item_id_input: row.item_id ?? "",
          service_date: row.service_date,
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

  const actionTemplate = (row: VehicleService) => (
    <div className="flex justify-center"><ActionMenu onEdit={() => navigate(editPath(row.unique_id))} onDelete={() => void remove(row)} /></div>
  );

  const indexTemplate = (_: any, { rowIndex }: { rowIndex: number }) => rowIndex + 1;

  return (
    <div className="p-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-gray-800 mb-1">Vehicle Service</h1>
          <p className="text-sm text-gray-500">Manage vehicle repairs, tyres, batteries, and general services.</p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            label={t("admin.tyre_battery.add")}
            icon="pi pi-plus"
            className="p-button-success"
            onClick={() => navigate(newPath, { state: { companyUniqueId, projectId } })}
          />
        </div>
      </div>

      <Dialog
        visible={openDocument}
        onHide={() => setOpenDocument(false)}
        header="Select Document"
        modal
        dismissableMask
        style={{ width: "min(92vw, 800px)" }}
      >
        <div className="p-6">
          {selectedDocument ? (
            <div className="mb-4">
              <p className="text-gray-600 mb-2">Document URL:</p>
              <a
                href={selectedDocument}
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-blue-600 hover:text-blue-800 text-sm"
              >
                {selectedDocument.substring(0, 50)}{selectedDocument.length > 50 ? "..." : ""}
              </a>
              <Button
                label="Open"
                onClick={() => window.open(selectedDocument, "_blank", "noopener,noreferrer")}
                className="mt-2"
              />
            </div>
          ) : null}
          <p className="text-gray-500 text-sm mb-4">No document selected</p>
          <div className="space-y-2">
            {rows.map((row: VehicleService) => (
              <div key={row.unique_id} className="p-3 border rounded cursor-pointer hover:bg-gray-100 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{row.unique_id.substring(0, 8)}...</span>
                  <small className="text-xs text-gray-500">{row.document ? "Has document" : "No document"}</small>
                </div>
                {row.document && (
                  <p className="text-xs text-gray-500 truncate" title={row.document}>
                    {row.document.substring(0, 60)}{row.document.length > 60 ? "..." : ""}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </Dialog>

      <DataTable
        value={rows}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={isLoading}
        emptyMessage="No tyre/battery records found."
        filterPanel={combineFilters(companyProject, statusFilter)}
        stripedRows
        showGridlines
        className="p-datatable-sm"
      >
        <Column header="#" body={indexTemplate} style={{ width: "5%" }} />

        {showCol("item_name") && (
          <Column
            header="Item"
            style={{ width: "20%" }}
            body={(row: VehicleService) => row.item_name ?? ""}
          />
        )}

        {showCol("item_type") && (
          <Column
            header="Service Type"
            style={{ width: "10%" }}
            body={(row: VehicleService) => row.item_type}
          />
        )}

        {showCol("item_code") && (
          <Column
            header="Item Code"
            style={{ width: "25%" }}
            body={(row: VehicleService) => row.item_code ?? ""}
          />
        )}

        {showCol("service_date") && (
          <Column
            header="Service Date"
            style={{ width: "15%" }}
            body={(row: VehicleService) => row.service_date}
          />
        )}

        {showCol("vehicle_no") && (
          <Column
            header="Vehicle"
            style={{ width: "20%" }}
            body={(row: VehicleService) => row.vehicle_no}
          />
        )}

        {showCol("service_cost") && (
          <Column
            header="Service Cost"
            style={{ width: "12%" }}
            bodyClassName="text-right"
            body={(row: VehicleService) =>
              row.service_cost == null || row.service_cost === ""
                ? "-"
                : ` ${Number(row.service_cost).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            }
          />
        )}

        {showCol("is_active") && (
          <Column
            header="Status"
            style={{ width: "10%" }}
            body={statusTemplate}
          />
        )}
        {showCol("document") && (
          <Column
            header="Document"
            style={{ width: "15%" }}
            body={(row: VehicleService) => (
              <div className="flex items-center justify-center">
                {row.document ? (
                  <button
                    type="button"
                    onClick={() => openDocumentPopup(row.document ?? null, row.unique_id)}
                    className="text-gray-500 hover:text-blue-600 underline cursor-pointer text-sm"
                    aria-label="View document"
                  >
                    <span className="pi pi-file-pdf" />
                  </button>
                ) : (
                  <span className="text-gray-400 opacity-50">-</span>
                )}
              </div>
            )}
          />
        )}
        <Column
          header="Actions"
          style={{ width: "110px" }}
          body={actionTemplate}
        />
      </DataTable>
    </div>
  );
}
