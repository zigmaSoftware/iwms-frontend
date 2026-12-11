import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { adminApi } from "@/helpers/admin/registry";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormSelect } from "@/components/common/FormSelect";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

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

export type VehicleRepairFormProps = {
  /** "page" (default) = a routed /new and /:id/edit screen;
   *  "drawer" = a slide-over opened from a list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open. */
  open?: boolean;
  /** Drawer only: the record to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function VehicleRepairForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: VehicleRepairFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const location = useLocation();
  const isEdit = Boolean(id);
  const pageState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const state = isDrawer
    ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
    : pageState;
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
  const [submitAttempts, setSubmitAttempts] = useState(0);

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

  const requiredMessage = t("common.field_required", "This field is required.");
  const clearError = (key: string) => setFieldErrors((prev) => ({ ...prev, [key]: "" }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !vehicleId || !repairDate || !repairTypeId || !problemDescription) {
      setFieldErrors({
        company: companyUniqueId ? "" : requiredMessage,
        project: projectId ? "" : requiredMessage,
        vehicle: vehicleId ? "" : requiredMessage,
        repair_date: repairDate ? "" : requiredMessage,
        repair_type_id: repairTypeId ? "" : requiredMessage,
        problem_description: problemDescription ? "" : requiredMessage,
      });
      setSubmitAttempts((count) => count + 1);
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    setFieldErrors({});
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
      if (onSaved) onSaved();
      else navigate(listPath);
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

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(listPath);
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.vehicle_repair.section_organisation", "Organisation")}
        description={t("admin.vehicle_repair.section_organisation_desc", "Company, project and the vehicle repaired.")}
        columns={2}
        hasError={Boolean(fieldErrors.company || fieldErrors.project || fieldErrors.vehicle)}
      >
        <ValidatedField label="Company" required error={fieldErrors.company || undefined} shakeSignal={submitAttempts}>
          <FormSelect value={companyUniqueId} onChange={(value) => { onCompanyChange(value); clearError("company"); }} options={companies} placeholder="Select company" disabled={!isSuperAdmin} />
        </ValidatedField>
        <ValidatedField label="Project" required error={fieldErrors.project || undefined} shakeSignal={submitAttempts}>
          <FormSelect value={projectId} onChange={(value) => { setProjectId(value); clearError("project"); }} options={projects} placeholder="Select project" disabled={!companyUniqueId} />
        </ValidatedField>
        <ValidatedField label="Vehicle" required error={fieldErrors.vehicle || undefined} shakeSignal={submitAttempts}>
          <Select value={vehicleId} onChange={(value) => { setVehicleId(value); clearError("vehicle"); }} options={vehicleOptions.length > 0 ? vehicleOptions : [{ value: "", label: "No vehicles found" }]} placeholder="Select vehicle" />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.vehicle_repair.section_repair", "Repair")}
        description={t("admin.vehicle_repair.section_repair_desc", "Date, type, problem, workshop and cost.")}
        columns={2}
        hasError={Boolean(fieldErrors.repair_date || fieldErrors.repair_type_id || fieldErrors.problem_description)}
      >
        <ValidatedField label="Repair Date" required error={fieldErrors.repair_date || undefined} shakeSignal={submitAttempts}>
          <Input type="date" value={repairDate} onChange={(e) => { setRepairDate(e.target.value); clearError("repair_date"); }} />
        </ValidatedField>
        <ValidatedField label="Repair Type" required error={fieldErrors.repair_type_id || undefined} shakeSignal={submitAttempts}>
          <Select value={repairTypeId} onChange={(value) => { setRepairTypeId(value); clearError("repair_type_id"); }} options={repairTypeOptions.length > 0 ? repairTypeOptions : [{ value: "", label: "No repair types found" }]} placeholder="Select repair type" />
        </ValidatedField>
        <ValidatedField label="Problem Description" required full error={fieldErrors.problem_description || undefined} shakeSignal={submitAttempts}>
          <Input value={problemDescription} onChange={(e) => { setProblemDescription(e.target.value); clearError("problem_description"); }} placeholder="Enter problem description" />
        </ValidatedField>
        <ValidatedField label="Workshop/Mechanic">
          <Input value={workshopMechanic} onChange={(e) => setWorkshopMechanic(e.target.value)} placeholder="Enter workshop/mechanic" />
        </ValidatedField>
        <ValidatedField label="Total Cost" required>
          <Input type="number" value={totalCost} onChange={(e) => setTotalCost(Number(e.target.value))} placeholder="Enter total cost" />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={3}
        title={t("admin.vehicle_repair.section_notes", "Notes & status")}
        description={t("admin.vehicle_repair.section_notes_desc", "Optional remarks and record status.")}
        columns={2}
      >
        <ValidatedField label="Remarks">
          <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Enter remarks" />
        </ValidatedField>
        <ValidatedField label="Status">
          <Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} />
        </ValidatedField>
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={saving} className="rounded-lg">
        {saving ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {saving ? "Saving..." : "Save"}
      </Button>
    </>
  );

  const title = isEdit ? "Edit Vehicle Repair" : "Add Vehicle Repair";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.vehicle_repair.drawer_desc", "Repair jobs carried out on a vehicle.")}
        width="lg"
        onSubmit={submit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <ComponentCard title={title}>
      <form onSubmit={submit} noValidate>
        {sections}
        {/* Sticky on phones so Save is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          {actions}
        </div>
      </form>
    </ComponentCard>
  );
}
