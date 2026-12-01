import type { VehicleRepair } from "./types";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import Label from "@/components/form/Label";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { adminApi } from "@/helpers/admin/registry";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FieldError } from "@/components/form/FieldError";
import { FormSelect } from "@/components/common/FormSelect";

const VEHICLE_REPAIR_FIELDS: Record<string, string[]> = {
  repair_date: ["repair_date"],
  repair_type_id: ["repair_type_id", "repair_type"],
  problem_description: ["problem_description", "problemDescription"],
  workshop_mechanic: ["workshop_mechanic", "workshopMechanic"],
  total_cost: ["total_cost"],
  company_id_input: ["company_id_input", "company_id", "company"],
  project_id_input: ["project_id_input", "project_id", "project"],
  vehicle_id_input: ["vehicle_id_input", "vehicle_id", "vehicle"],
  is_active: ["is_active", "status", "active_status"],
  remarks: ["remarks"],
};

export default function VehicleRepairForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const isEdit = Boolean(id);
  const state = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const { encTransportMaster, encVehicleRepair } = getEncryptedRoute();
  const { listPath } = createCrudRoutePaths(encTransportMaster, encVehicleRepair);
  const {
    showField, filterPayload,
  } = useFieldVisibility(
    "transport-master",
    "vehicle-repair",
    VEHICLE_REPAIR_FIELDS,
  );

  const {
    companyUniqueId, projectId, companies, projects, isSuperAdmin,
    onCompanyChange, setProjectId, applyCompanyProjectFromRecord,
    loggedInCompanyUniqueId,
  } = useCompanyProjectSelection({
    isEdit, initialCompanyId: state?.companyUniqueId, initialProjectId: state?.projectId,
  });

  const [vehicleId, setVehicleId] = useState("");
  const [repairDate, setRepairDate] = useState("");
  const [repairTypeId, setRepairTypeId] = useState("");
  const [problemDescription, setProblemDescription] = useState("");
  const [workshopMechanic, setWorkshopMechanic] = useState("");
  const [totalCost, setTotalCost] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const [vehicleData, setVehicleData] = useState<any[]>([]);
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
    if (!id) return;
    adminApi.vehicleRepairs.read(id).then((record: any) => {
      setVehicleId(record.vehicle_id ?? "");
      setRepairDate(record.repair_date ?? "");
      setRepairTypeId(record.repair_type_id ?? "");
      setProblemDescription(record.problem_description ?? "");
      setWorkshopMechanic(record.workshop_mechanic ?? "");
      setTotalCost(record.total_cost ?? 0);
      setIsActive(record.is_active ?? true);
      setRemarks(record.remarks ?? "");
      applyCompanyProjectFromRecord(record);
    }).catch(() => Swal.fire("Error", "Unable to load vehicle repair.", "error"));
  }, [id]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !vehicleId || !repairDate || !repairTypeId || !problemDescription) {
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    setSaving(true);
    const payload = {
      company_id_input: companyUniqueId,
      project_id_input: projectId,
      vehicle_id_input: vehicleId,
      repair_date: repairDate,
      repair_type_id: repairTypeId,
      problem_description: problemDescription,
      workshop_mechanic: workshopMechanic,
      total_cost: totalCost,
      is_active: isActive,
      remarks,
    };
    try {
      if (id) await adminApi.vehicleRepairs.update(id, payload);
      else await adminApi.vehicleRepairs.create(payload);
      Swal.fire("Saved", "Vehicle repair saved successfully.", "success");
      navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save vehicle repair.";
      Swal.fire("Save failed", String(message), "error");
    } finally { setSaving(false); }
  };

  const vehicleOptions = useMemo(
    () => vehicleData.map((v: any) => ({ value: v.unique_id, label: v.vehicle_no })),
    [vehicleData],
  );

  const repairTypeOptions = [
    { value: "GENERAL", label: "General" },
    { value: "ENGINE", label: "Engine" },
    { value: "ELECTRICAL", label: "Electrical" },
    { value: "BODY", label: "Body / Denting" },
    { value: "TYRE", label: "Tyre" },
    { value: "PREVENTIVE", label: "Preventive Maintenance" },
  ];

  return <ComponentCard title={isEdit ? "Edit Vehicle Repair" : "Add Vehicle Repair"}>
    <form onSubmit={submit} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div><Label>Company <span className="text-red-500">*</span></Label><FormSelect value={companyUniqueId} onChange={onCompanyChange} options={companies} placeholder="Select company" disabled={!isSuperAdmin} /></div>
        <div><Label>Project <span className="text-red-500">*</span></Label><FormSelect value={projectId} onChange={setProjectId} options={projects} placeholder="Select project" disabled={!companyUniqueId} /></div>
        <div><Label>Vehicle <span className="text-red-500">*</span></Label><Select value={vehicleId} onChange={setVehicleId} options={vehicleOptions.length > 0 ? vehicleOptions : [{ value: "", label: "No vehicles found" }]} placeholder="Select vehicle" /></div>
        <div><Label>Repair Type <span className="text-red-500">*</span></Label><Select value={repairTypeId} onChange={setRepairTypeId} options={repairTypeOptions.length > 0 ? repairTypeOptions : [{ value: "", label: "No repair types found" }]} placeholder="Select repair type" /></div>
        <div><Label>Problem Description <span className="text-red-500">*</span></Label><Input value={problemDescription} onChange={(e) => setProblemDescription(e.target.value)} placeholder="Enter problem description" /><FieldError message={fieldErrors.problem_description} /></div>
        <div><Label>Workshop/Mechanic</Label><Input value={workshopMechanic} onChange={(e) => setWorkshopMechanic(e.target.value)} placeholder="Enter workshop/mechanic" /></div>
        <div><Label>Total Cost <span className="text-red-500">*</span></Label><Input type="number" value={totalCost} onChange={(e) => setTotalCost(Number(e.target.value))} placeholder="Enter total cost" /></div>
        <div><Label>Status</Label><Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} /></div>
        <div><Label>Remarks</Label><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Enter remarks" /></div>
      </div>
      <div className="flex justify-end gap-3"><button type="button" className="rounded bg-red-400 px-4 py-2 text-white" onClick={() => navigate(listPath)}>Cancel</button><button disabled={saving} className="rounded bg-green-custom px-4 py-2 text-white disabled:opacity-50">{saving ? "Saving..." : "Save"}</button></div>
    </form>
  </ComponentCard>;
}