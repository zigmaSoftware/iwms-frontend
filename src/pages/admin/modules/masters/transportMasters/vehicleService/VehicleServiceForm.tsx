import type { VehicleService } from "./types";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import Label from "@/components/form/Label";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Eye } from "lucide-react";
import { Dialog } from "primereact/dialog";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { adminApi } from "@/helpers/admin/registry";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FieldError } from "@/components/form/FieldError";
import { FormSelect } from "@/components/common/FormSelect";

const ITEM_TYPE_OPTIONS = [
  { value: "TYRE", label: "Tyre" },
  { value: "BATTERY", label: "Battery" },
  { value: "REPAIR", label: "Repair" },
  { value: "GENERAL", label: "General Service" },
];

const TYRE_BATTERY_FIELDS: Record<string, string[]> = {
  service_date: ["service_date"],
  item_type_id: ["item_type_id", "itemType"],
  vehicle_id_input: ["vehicle_id_input", "vehicle_id", "vehicle"],
  item_id_input: ["item_id_input", "item_id", "item"],
  company_id_input: ["company_id_input", "company_id", "company"],
  project_id_input: ["project_id_input", "project_id", "project"],
  remarks: ["remarks"],
  is_active: ["is_active", "status", "active_status"],
};

export default function VehicleServiceForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const isEdit = Boolean(id);
  const state = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const { encTransportMaster, encVehicleService } = getEncryptedRoute();
  const { listPath } = createCrudRoutePaths(encTransportMaster, encVehicleService);
  const {
    showField, filterPayload,
  } = useFieldVisibility(
    "transport-master",
    "vehicle-services",
    TYRE_BATTERY_FIELDS,
  );

  const {
    companyUniqueId, projectId, companies, projects, isSuperAdmin,
    onCompanyChange, setProjectId, applyCompanyProjectFromRecord,
    loggedInCompanyUniqueId,
  } = useCompanyProjectSelection({
    isEdit, initialCompanyId: state?.companyUniqueId, initialProjectId: state?.projectId,
  });

  const [itemType, setItemType] = useState("TYRE");
  const [vehicleId, setVehicleId] = useState("");
  const [itemId, setItemId] = useState("");
  const [serviceCost, setServiceCost] = useState("");
  const [serviceDate, setServiceDate] = useState("");
  const [remarks, setRemarks] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [existingDocument, setExistingDocument] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<{ url?: string; type?: string; name?: string } | null>(null);
  const [open, setOpen] = useState(false);

  const [vehicleData, setVehicleData] = useState<any[]>([]);
  const [itemData, setItemData] = useState<any[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!companyUniqueId) {
      setVehicleData([]);
      return;
    }
    adminApi.vehicleCreations.readAll({ params: { company_id: companyUniqueId, project_id: projectId || undefined } })
      .then((res: any) => {
        if (cancelled) return;
        setVehicleData(Array.isArray(res) ? res : (res?.results ?? []));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId]);

  useEffect(() => {
    if (!companyUniqueId || !projectId) { setItemData([]); return; }
    adminApi.spareItems.readAll({ params: { company_id: companyUniqueId, project_id: projectId, is_active: "true" } })
      .then((res: any) => setItemData(Array.isArray(res) ? res : (res?.results ?? []))).catch(() => {});
  }, [companyUniqueId, projectId]);

  const vehicleOptions = useMemo(
    () => vehicleData.map((v: any) => ({ value: v.unique_id, label: v.vehicle_no })),
    [vehicleData],
  );
  const needsItem = itemType === "TYRE" || itemType === "BATTERY";
  const serviceItems = itemData.filter(
    (item: any) => String(item.category_name ?? "").trim().toUpperCase() === itemType,
  );

  useEffect(() => {
    if (!id) return;
    adminApi.vehicleServices.read(id).then((record: any) => {
      setItemType(record.item_type ?? "TYRE");
      setVehicleId(record.vehicle_id ?? "");
      setItemId(record.item_id ?? "");
      setServiceCost(record.service_cost == null ? "" : String(record.service_cost));
      setServiceDate(record.service_date ?? "");
      setRemarks(record.remarks ?? "");
      setIsActive(record.is_active ?? true);
      setExistingDocument(record.document ? String(record.document) : null);
      const doc = record.document ? String(record.document) : null;
      // Set existing document for display in edit mode
      // The document path from backend will be shown below
      applyCompanyProjectFromRecord(record);
    }).catch(() => Swal.fire("Error", "Unable to load vehicle service record.", "error"));
  }, [id]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !vehicleId || !serviceDate) {
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    setSaving(true);
    const payload = new FormData();
    Object.entries({ company_id_input: companyUniqueId, project_id_input: projectId, vehicle_id_input: vehicleId, item_id_input: itemId, item_type: itemType, service_date: serviceDate, service_cost: serviceCost || "0", remarks, is_active: String(isActive) }).forEach(([key, value]) => payload.append(key, value));
    // Append document if a new file is selected
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    if (fileInput?.files?.[0]) {
      payload.append("document", fileInput.files[0]);
    }
    try {
      if (id) await adminApi.vehicleServices.uploadUpdate(id, payload);
      else await adminApi.vehicleServices.upload(payload);
      Swal.fire("Saved", "Tyre & battery record saved successfully.", "success");
      navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save vehicle service record.";
      Swal.fire("Save failed", String(message), "error");
    } finally { setSaving(false); }
  };

  return <ComponentCard title={isEdit ? "Edit Vehicle Service" : "Add Vehicle Service"}>
    <form onSubmit={submit} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div><Label>Company <span className="text-red-500">*</span></Label><FormSelect value={companyUniqueId} onChange={onCompanyChange} options={companies} placeholder="Select company" disabled={!isSuperAdmin} /></div>
        <div><Label>Project <span className="text-red-500">*</span></Label><FormSelect value={projectId} onChange={setProjectId} options={projects} placeholder="Select project" disabled={!companyUniqueId} /></div>
        <div><Label>Vehicle <span className="text-red-500">*</span></Label><Select value={vehicleId} onChange={setVehicleId} options={vehicleOptions.length > 0 ? [...vehicleOptions] as any : [{ value: "", label: "No vehicles found" }]} placeholder="Select vehicle" /></div>
        <div><Label>Service Type <span className="text-red-500">*</span></Label><Select value={itemType} onChange={(value) => { setItemType(value); setItemId(""); }} options={ITEM_TYPE_OPTIONS} placeholder="Select service type" /></div>
        {needsItem && <><div><Label>Item</Label><Select value={itemId} onChange={setItemId} options={serviceItems.map((item: any) => ({ value: item.unique_id, label: item.item_name }))} placeholder={`Select ${itemType.toLowerCase()} item`} /></div><div><Label>Item Code</Label><Input value={serviceItems.find((item) => item.unique_id === itemId)?.item_code ?? ""} readOnly /></div></>}
        <div><Label>Service Date <span className="text-red-500">*</span></Label><Input type="date" max={new Date().toLocaleDateString("en-CA")} value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} placeholder="Enter service date" /></div>
        <div><Label>Cost</Label><Input type="number" min="0" value={serviceCost} onChange={(e) => setServiceCost(e.target.value)} placeholder="Enter cost" /></div>
        <div><Label>Document</Label>
          <Input
            type="file"
            accept="image/*,.pdf,.doc,.docx"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                const reader = new FileReader();
                reader.onload = (e: any) => {
                  setSelectedFile({
                    url: e.target.result,
                    type: file.type,
                    name: file.name
                  });
                };
                reader.readAsDataURL(file);
              } else {
                setSelectedFile(null);
              }
            }}
            className="mt-2 block w-full"
          />
          {selectedFile ? (
            <div className="mt-2">
              <div className="flex items-center space-x-2">
                {selectedFile.type && selectedFile.type.startsWith("image/") ? (
                  <img
                    src={selectedFile.url}
                    alt="Document"
                    className="w-16 h-16 object-cover rounded cursor-pointer"
                  />
                ) : (
                  <div className="w-16 h-16 rounded bg-gray-100 flex items-center justify-center">
                    <Eye className="h-8 w-8 text-gray-400" />
                  </div>
                )}
                <a
                  href={selectedFile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="whitespace-nowrap text-sm text-gray-600 hover:text-blue-600"
                >
                  {selectedFile.name}
                </a>
              </div>
            </div>
          ) : existingDocument ? (
            <div className="mt-2">
              {existingDocument.includes(".pdf") || existingDocument.includes(".docx") ? (
                <div className="flex items-center space-x-2">
                  <div className="w-16 h-16 rounded bg-gray-100 flex items-center justify-center">
                    <Eye className="h-8 w-8 text-gray-400" />
                  </div>
                  <a
                    href={existingDocument}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="whitespace-nowrap text-sm text-gray-600 hover:text-blue-600"
                  >
                    {existingDocument.split("/").pop()}
                  </a>
                </div>
              ) : (
                <div className="flex items-center space-x-2">
                  <img
                    src={existingDocument}
                    alt="Document"
                    className="w-16 h-16 object-cover rounded cursor-pointer"
                  />
                  <a
                    href={existingDocument}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="whitespace-nowrap text-sm text-gray-600 hover:text-blue-600"
                  >
                    {existingDocument.split("/").pop()}
                  </a>
                </div>
              )}
            </div>
          ) : null}
        </div>
        <div><Label>Remarks</Label><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Enter remarks" /></div>
        <div><Label>Status</Label><Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} /></div>
      </div>
      <div className="flex justify-end gap-3"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save"}</Button><Button type="button" variant="destructive" onClick={() => navigate(listPath)}>Cancel</Button></div>
    </form>
  </ComponentCard>;
}