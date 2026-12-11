import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Check, Eye } from "lucide-react";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { adminApi } from "@/helpers/admin/registry";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormSelect } from "@/components/common/FormSelect";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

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

export type VehicleServiceFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the Vehicle Service list. */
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

export default function VehicleServiceForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: VehicleServiceFormProps = {}) {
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
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const requiredMessage = t("common.field_required", "This field is required.");
  const clearError = (key: string) => setFieldErrors((prev) => ({ ...prev, [key]: "" }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !vehicleId || !serviceDate) {
      setFieldErrors({
        company: companyUniqueId ? "" : requiredMessage,
        project: projectId ? "" : requiredMessage,
        vehicle: vehicleId ? "" : requiredMessage,
        service_date: serviceDate ? "" : requiredMessage,
      });
      setSubmitAttempts((count) => count + 1);
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    setFieldErrors({});
    setSaving(true);
    const payload = new FormData();
    Object.entries({ company_id_input: companyUniqueId, project_id_input: projectId, vehicle_id_input: vehicleId, item_id_input: itemId, item_type: itemType, service_date: serviceDate, service_cost: serviceCost || "0", remarks, is_active: String(isActive) }).forEach(([key, value]) => payload.append(key, value));
    // Append document if a new file is selected
    // Read from this form's own input (a document-wide query could pick up
    // another file input on the page once the form opens in a drawer).
    const fileInput = fileInputRef.current;
    if (fileInput?.files?.[0]) {
      payload.append("document", fileInput.files[0]);
    }
    try {
      if (id) await adminApi.vehicleServices.uploadUpdate(id, payload);
      else await adminApi.vehicleServices.upload(payload);
      Swal.fire("Saved", "Tyre & battery record saved successfully.", "success");
      if (onSaved) onSaved();
      else navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save vehicle service record.";
      Swal.fire("Save failed", String(message), "error");
    } finally { setSaving(false); }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(listPath);
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.tyre_battery.section_organisation", "Organisation")}
        description={t("admin.tyre_battery.section_organisation_desc", "Company and project for this service record.")}
        columns={2}
        hasError={Boolean(fieldErrors.company || fieldErrors.project)}
      >
        <ValidatedField label="Company" required error={fieldErrors.company || undefined} shakeSignal={submitAttempts}>
          <FormSelect value={companyUniqueId} onChange={(value) => { onCompanyChange(value); clearError("company"); }} options={companies} placeholder="Select company" disabled={!isSuperAdmin} />
        </ValidatedField>
        <ValidatedField label="Project" required error={fieldErrors.project || undefined} shakeSignal={submitAttempts}>
          <FormSelect value={projectId} onChange={(value) => { setProjectId(value); clearError("project"); }} options={projects} placeholder="Select project" disabled={!companyUniqueId} />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.tyre_battery.section_service", "Service")}
        description={t("admin.tyre_battery.section_service_desc", "Vehicle, service type, item, date and cost.")}
        columns={2}
        hasError={Boolean(fieldErrors.vehicle || fieldErrors.service_date)}
      >
        <ValidatedField label="Vehicle" required error={fieldErrors.vehicle || undefined} shakeSignal={submitAttempts}>
          <Select value={vehicleId} onChange={(value) => { setVehicleId(value); clearError("vehicle"); }} options={vehicleOptions.length > 0 ? [...vehicleOptions] as any : [{ value: "", label: "No vehicles found" }]} placeholder="Select vehicle" />
        </ValidatedField>
        <ValidatedField label="Service Type" required>
          <Select value={itemType} onChange={(value) => { setItemType(value); setItemId(""); }} options={ITEM_TYPE_OPTIONS} placeholder="Select service type" />
        </ValidatedField>
        {needsItem && (
          <>
            <ValidatedField label="Item">
              <Select value={itemId} onChange={setItemId} options={serviceItems.map((item: any) => ({ value: item.unique_id, label: item.item_name }))} placeholder={`Select ${itemType.toLowerCase()} item`} />
            </ValidatedField>
            <ValidatedField label="Item Code">
              <Input value={serviceItems.find((item) => item.unique_id === itemId)?.item_code ?? ""} readOnly />
            </ValidatedField>
          </>
        )}
        <ValidatedField label="Service Date" required error={fieldErrors.service_date || undefined} shakeSignal={submitAttempts}>
          <Input type="date" max={new Date().toLocaleDateString("en-CA")} value={serviceDate} onChange={(e) => { setServiceDate(e.target.value); clearError("service_date"); }} placeholder="Enter service date" />
        </ValidatedField>
        <ValidatedField label="Cost">
          <Input type="number" min="0" value={serviceCost} onChange={(e) => setServiceCost(e.target.value)} placeholder="Enter cost" />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={3}
        title={t("admin.tyre_battery.section_document", "Document & notes")}
        description={t("admin.tyre_battery.section_document_desc", "Bill or job card, remarks and record status.")}
        columns={2}
      >
        <ValidatedField label="Document" full>

          <Input
            ref={fileInputRef}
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
                </ValidatedField>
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

  const title = isEdit ? "Edit Vehicle Service" : "Add Vehicle Service";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.tyre_battery.drawer_desc", "Repairs, tyres, batteries and general services for a vehicle.")}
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
