import type { VehicleCreationPayload } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useLocation} from "react-router-dom";
import Swal from "@/lib/notify";

import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import Select from "@/components/form/Select";
import { getEncryptedRoute } from "@/utils/routeCache";
import { filterActiveRecords } from "@/utils/customerUtils";
import { useTranslation } from "react-i18next";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { adminApi } from "@/helpers/admin/registry";
import { vehicleCreationSchema } from "@/schemas/masters/transportMasters/vehicleCreation.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormSelect } from "@/components/common/FormSelect";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";


const { encTransportMaster, encVehicleCreation } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encTransportMaster, encVehicleCreation);
const FILE_ICON = "/images/pdfimage/download.png";

const VEHICLE_CREATION_FIELDS: Record<string, string[]> = {
  vehicle_no: ["vehicle_no", "vehicleNo"],
  vehicle_type_id: ["vehicle_type_id", "vehicle_type"],
  fuel_type_id: ["fuel_type_id", "fuel_type"],
  supervisor_id: ["supervisor_id", "supervisor"],
  capacity: ["capacity"],
  mileage_per_liter: ["mileage_per_liter", "mileage"],
  service_record: ["service_record"],
  vehicle_insurance: ["vehicle_insurance"],
  insurance_expiry_date: ["insurance_expiry_date"],
  vehicle_condition: ["vehicle_condition"],
  fuel_tank_capacity: ["fuel_tank_capacity"],
  tare_weight_kg: ["tare_weight_kg"],
  is_active: ["is_active", "status", "active_status"],
  company_id_input: ["company_id_input", "company_id", "company"],
  project_id_input: ["project_id_input", "project_id", "project"],
  rc_upload: ["rc_upload"],
  vehicle_insurance_file: ["vehicle_insurance_file"],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const toStr = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value);

const isImageUrl = (url?: string | null) => {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".webp")
  );
};

const resolveId = (item: { unique_id?: string; id?: string | number }) =>
  String(item?.unique_id ?? item?.id ?? "");

type LookupRecord = {
  unique_id?: string;
  id?: string | number;
  is_active?: boolean;
  vehicleType?: string;
  fuel_type?: string;
  staffusertype_name?: string;
  designation?: string;
  employee_name?: string;
} & Record<string, unknown>;

const toLookupList = (value: unknown): LookupRecord[] => {
  if (Array.isArray(value)) return value as LookupRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown }).results)) {
    return (value as { results: LookupRecord[] }).results;
  }
  return [];
};

const messageFromError = (value: unknown, fallback: string) => {
  const error = value as { response?: { data?: unknown }; message?: unknown };
  return String(error.response?.data ?? error.message ?? fallback);
};

// ─── Component ────────────────────────────────────────────────────────────────

export type VehicleCreationFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the Vehicle list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (kept mounted so the close
   *  animation can play). */
  open?: boolean;
  /** Drawer only: the vehicle to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function VehicleCreationForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: VehicleCreationFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const { showField, filterPayload } = useFieldVisibility(
    "transport-master",
    "vehicle-creation",
    VEHICLE_CREATION_FIELDS
  );

  // ── Company / Project (same hook used across all forms) ───────────────────
  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const routeState = isDrawer
    ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
    : pageRouteState;
  const {
    companyUniqueId,
    projectId,
    projects,
    companies,
    isSuperAdmin,
    loggedInCompanyUniqueId,
    setProjectId,
    onCompanyChange,
    applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({ isEdit, initialCompanyId: routeState?.companyUniqueId, initialProjectId: routeState?.projectId });

  // ── Record fetch ──────────────────────────────────────────────────────────
  const [recordData, setRecordData] = useState<Record<string, unknown> | null>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.vehicleCreations.read(id)
      .then((res: unknown) => {
        if (cancelled) return;
        setRecordData(res as Record<string, unknown>);
        setLoadingRecord(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire({
          icon: "error",
          title: t("common.load_failed"),
          text: messageFromError(err, t("common.request_failed")),
        });
      });
    return () => { cancelled = true; };
  }, [id, isEdit, t]);

  // ── Dropdown data fetch ───────────────────────────────────────────────────
  const [vehicleTypeData, setVehicleTypeData] = useState<LookupRecord[]>([]);
  const [fuelTypeData, setFuelTypeData] = useState<LookupRecord[]>([]);
  const [supervisorData, setSupervisorData] = useState<LookupRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    adminApi.vehicleTypes.readAll()
      .then((res: unknown) => {
        if (cancelled) return;
        setVehicleTypeData(toLookupList(res));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    adminApi.fuels.readAll()
      .then((res: unknown) => {
        if (cancelled) return;
        setFuelTypeData(toLookupList(res));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!companyUniqueId) {
      setSupervisorData([]);
      return;
    }
    let cancelled = false;
    adminApi.staffCreation
      .readAll({ params: { company_id: companyUniqueId, project_id: projectId || undefined } })
      .then((res: unknown) => {
        if (cancelled) return;
        setSupervisorData(toLookupList(res));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId]);

  // Pending IDs — set when the record loads; applied once options are available
  const [pendingVehicleTypeId, setPendingVehicleTypeId] = useState<string | null>(null);
  const [pendingFuelTypeId, setPendingFuelTypeId] = useState<string | null>(null);
  const [pendingSupervisorId, setPendingSupervisorId] = useState<string | null>(null);

  // ── Submitting state ──────────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── Form state ────────────────────────────────────────────────────────────
  const [form, setForm] = useState({
    vehicleNo: "",
    vehicleTypeId: "",
    fuelTypeId: "",
    supervisorId: "",
    capacity: "",
    mileagePerLiter: "",
    serviceRecord: "",
    vehicleInsurance: "",
    insuranceExpiryDate: "",
    vehicleCondition: "NEW",
    fuelTankCapacity: "",
    tareWeightKg: "",
    isActive: "true",
  });

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const [rcFile, setRcFile] = useState<File | null>(null);
  const [insuranceFile, setInsuranceFile] = useState<File | null>(null);
  const [existingRcFile, setExistingRcFile] = useState<string | null>(null);
  const [existingInsuranceFile, setExistingInsuranceFile] = useState<string | null>(null);
  const [rcPreviewUrl, setRcPreviewUrl] = useState("");
  const [insurancePreviewUrl, setInsurancePreviewUrl] = useState("");
  const [isRcPreviewImage, setIsRcPreviewImage] = useState(false);
  const [isInsurancePreviewImage, setIsInsurancePreviewImage] = useState(false);
  const [removeRcFile, setRemoveRcFile] = useState(false);
  const [removeInsuranceFile, setRemoveInsuranceFile] = useState(false);

  const update = (key: string, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  // ── Populate form in edit mode ─────────────────────────────────────────────
  useEffect(() => {
    if (!isEdit || !recordData) return;

    const res = recordData;
    const vehicleTypeId = toStr(res.vehicle_type_id);
    const fuelTypeId = toStr(res.fuel_type_id);
    const supervisorId = toStr(res.supervisor_id);

    if (vehicleTypeId) setPendingVehicleTypeId(vehicleTypeId);
    if (fuelTypeId) setPendingFuelTypeId(fuelTypeId);
    if (supervisorId) setPendingSupervisorId(supervisorId);

    setForm({
      vehicleNo: toStr(res.vehicle_no),
      vehicleTypeId,
      fuelTypeId,
      supervisorId,
      capacity: toStr(res.capacity),
      mileagePerLiter: toStr(res.mileage_per_liter),
      serviceRecord: toStr(res.service_record),
      vehicleInsurance: toStr(res.vehicle_insurance),
      insuranceExpiryDate: toStr(res.insurance_expiry_date),
      vehicleCondition: toStr(res.vehicle_condition) || "NEW",
      fuelTankCapacity: toStr(res.fuel_tank_capacity),
      tareWeightKg: toStr(res.tare_weight_kg),
      isActive: String(res.is_active ?? true),
    });

    applyCompanyProjectFromRecord(res);

    const rcUrl = toStr(res.rc_upload) || null;
    const insUrl = toStr(res.vehicle_insurance_file) || null;

    setExistingRcFile(rcUrl);
    setExistingInsuranceFile(insUrl);

    if (rcUrl) {
      setRcPreviewUrl(rcUrl);
      setIsRcPreviewImage(isImageUrl(rcUrl));
    }
    if (insUrl) {
      setInsurancePreviewUrl(insUrl);
      setIsInsurancePreviewImage(isImageUrl(insUrl));
    }
    setRemoveRcFile(false);
    setRemoveInsuranceFile(false);
  }, [applyCompanyProjectFromRecord, isEdit, recordData]);

  // ── Cleanup blob URLs on unmount ───────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (rcPreviewUrl.startsWith("blob:")) URL.revokeObjectURL(rcPreviewUrl);
      if (insurancePreviewUrl.startsWith("blob:"))
        URL.revokeObjectURL(insurancePreviewUrl);
    };
  }, [rcPreviewUrl, insurancePreviewUrl]);

  // ── Error extractor ────────────────────────────────────────────────────────
  const extractErr = useCallback(
    (error: unknown): string => {
      const err = error as { response?: { data?: unknown }; message?: string };
      const data = err.response?.data;
      if (typeof data === "string") return data;
      if (data && typeof data === "object") {
        return Object.entries(data as Record<string, unknown>)
          .map(([key, value]) =>
            Array.isArray(value)
              ? `${key}: ${value.join(", ")}`
              : `${key}: ${String(value)}`
          )
          .join("\n");
      }
      if (err.message) return err.message;
      return t("common.request_failed");
    },
    [t]
  );

  // ── Dropdown options ───────────────────────────────────────────────────────
  const vehicleTypeOptions = useMemo(() => {
    return filterActiveRecords(vehicleTypeData, form.vehicleTypeId ? [form.vehicleTypeId] : []).map(
      (item) => ({ value: resolveId(item), label: item.vehicleType })
    );
  }, [vehicleTypeData, form.vehicleTypeId]);

  const fuelTypeOptions = useMemo(() => {
    return filterActiveRecords(fuelTypeData, form.fuelTypeId ? [form.fuelTypeId] : []).map(
      (item) => ({ value: resolveId(item), label: item.fuel_type })
    );
  }, [fuelTypeData, form.fuelTypeId]);

  const supervisorOptions = useMemo(() => {
    return supervisorData
      .filter((item) =>
        String(item?.staffusertype_name ?? item?.designation ?? "")
          .trim()
          .toLowerCase()
          .includes("supervisor")
      )
      .map((item) => ({ value: resolveId(item), label: item.employee_name }));
  }, [supervisorData]);

  const conditionOptions = [
    { value: "NEW", label: t("admin.vehicle_creation.condition_new") },
    { value: "SECOND_HAND", label: t("admin.vehicle_creation.condition_second_hand") },
  ];

  // Apply pending IDs once the corresponding options array is populated
  useEffect(() => {
    if (pendingVehicleTypeId && vehicleTypeOptions.length > 0 && vehicleTypeOptions.some((o) => o.value === pendingVehicleTypeId)) {
      setForm((prev) => ({ ...prev, vehicleTypeId: pendingVehicleTypeId }));
      setPendingVehicleTypeId(null);
    }
  }, [pendingVehicleTypeId, vehicleTypeOptions]);

  useEffect(() => {
    if (pendingFuelTypeId && fuelTypeOptions.length > 0 && fuelTypeOptions.some((o) => o.value === pendingFuelTypeId)) {
      setForm((prev) => ({ ...prev, fuelTypeId: pendingFuelTypeId }));
      setPendingFuelTypeId(null);
    }
  }, [pendingFuelTypeId, fuelTypeOptions]);

  useEffect(() => {
    if (pendingSupervisorId && supervisorOptions.length > 0 && supervisorOptions.some((o) => o.value === pendingSupervisorId)) {
      setForm((prev) => ({ ...prev, supervisorId: pendingSupervisorId }));
      setPendingSupervisorId(null);
    }
  }, [pendingSupervisorId, supervisorOptions]);

  // ── File helpers ───────────────────────────────────────────────────────────
  const handleFileChange = (
    file: File | null,
    setFile: (f: File | null) => void,
    setPreviewUrl: (url: string) => void,
    setIsPreviewImage: (v: boolean) => void,
    existingUrl: string | null,
    currentPreviewUrl: string
  ) => {
    if (file) {
      if (currentPreviewUrl.startsWith("blob:"))
        URL.revokeObjectURL(currentPreviewUrl);
      setFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setIsPreviewImage(file.type.startsWith("image/"));
      return;
    }
    setFile(null);
    if (existingUrl) {
      setPreviewUrl(existingUrl);
      setIsPreviewImage(isImageUrl(existingUrl));
    } else {
      setPreviewUrl("");
      setIsPreviewImage(false);
    }
  };

  const clearPreview = (options: {
    previewUrl: string;
    setPreviewUrl: (url: string) => void;
    setFile: (f: File | null) => void;
    setIsPreviewImage: (v: boolean) => void;
    setExistingFile?: (v: string | null) => void;
    setRemoveFlag?: (v: boolean) => void;
    inputId?: string;
  }) => {
    const {
      previewUrl,
      setPreviewUrl,
      setFile,
      setIsPreviewImage,
      setExistingFile,
      setRemoveFlag,
      inputId,
    } = options;
    if (previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    if (inputId) {
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      if (input) input.value = "";
    }
    setFile(null);
    setPreviewUrl("");
    setIsPreviewImage(false);
    setExistingFile?.(null);
    setRemoveFlag?.(true);
  };

  const extractFileName = (url: string) => {
    const cleaned = url.split("?")[0];
    return cleaned.substring(cleaned.lastIndexOf("/") + 1) || cleaned;
  };

  const renderFileActions = (
    previewUrl: string,
    file: File | null,
    onPreview: () => void,
    onRemove: () => void
  ) => {
    if (!previewUrl) return null;
    const label = file?.name ?? extractFileName(previewUrl);
    return (
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onPreview}
          className="inline-flex items-center gap-1 rounded-md border border-blue-100 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300"
        >
          {t("admin.vehicle_creation.preview_label")} ({label})
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex items-center gap-1 rounded-md border border-red-100 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-100 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-400"
        >
          {t("common.remove")}
        </button>
      </div>
    );
  };

  // ── Form sections (a section with every field permission-hidden is skipped,
  //    and the remaining ones are numbered 1, 2, 3 in order) ────────────────
  const showAssignment = ["company_id_input", "project_id_input", "supervisor_id"].some(showField);
  const showVehicle = [
    "vehicle_no", "vehicle_type_id", "fuel_type_id", "vehicle_condition", "capacity",
    "mileage_per_liter", "fuel_tank_capacity", "tare_weight_kg", "is_active",
  ].some(showField);
  const showCompliance = [
    "vehicle_insurance", "insurance_expiry_date", "service_record", "rc_upload", "vehicle_insurance_file",
  ].some(showField);
  const visibleSections = [showAssignment, showVehicle, showCompliance];
  /** 1-based number of the section at `position`, counting only visible ones. */
  const sectionNumber = (position: number) =>
    visibleSections.slice(0, position + 1).filter(Boolean).length;
  const [submitAttempts, setSubmitAttempts] = useState(0);

  // ── Submit ─────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const fieldValues = {
      vehicle_no: form.vehicleNo.trim(),
      vehicle_type_id: form.vehicleTypeId,
      fuel_type_id: form.fuelTypeId,
      supervisor_id: form.supervisorId,
      capacity: form.capacity,
      mileage_per_liter: form.mileagePerLiter,
      service_record: form.serviceRecord,
      vehicle_insurance: form.vehicleInsurance,
      insurance_expiry_date: form.insuranceExpiryDate,
      vehicle_condition: form.vehicleCondition,
      fuel_tank_capacity: form.fuelTankCapacity,
      tare_weight_kg: form.tareWeightKg,
      is_active: form.isActive,
    };
    const schema = requireWhenVisible(vehicleCreationSchema, showField);
    const validation = parseWithSchema(schema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(
        t("common.warning"),
        `${t("common.please_fill")}: ${t("admin.vehicle_creation.vehicle_no")}`,
        "warning"
      );
      return;
    }
    setFieldErrors({});

    const missingFields: string[] = [];
    if (showField("company_id_input") && !companyUniqueId) missingFields.push(t("admin.nav.company"));
    if (showField("project_id_input") && !projectId) missingFields.push(t("admin.nav.project"));

    if (missingFields.length > 0) {
      Swal.fire(
        t("common.warning"),
        `${t("common.please_fill")}: ${missingFields.join(", ")}`,
        "warning"
      );
      return;
    }

    const rawPayload = {
      vehicle_no: form.vehicleNo.trim(),
      vehicle_type_id: form.vehicleTypeId || null,
      fuel_type_id: form.fuelTypeId || null,
      supervisor_id: form.supervisorId || null,
      capacity: form.capacity || null,
      mileage_per_liter: form.mileagePerLiter || null,
      service_record: form.serviceRecord || null,
      vehicle_insurance: form.vehicleInsurance || null,
      insurance_expiry_date: form.insuranceExpiryDate || null,
      vehicle_condition: form.vehicleCondition,
      fuel_tank_capacity: form.fuelTankCapacity || null,
      tare_weight_kg: form.tareWeightKg || null,
      is_active: form.isActive === "true",
      company_id_input: companyUniqueId,
      project_id_input: projectId || null,
    };
    const basePayload = filterPayload(rawPayload, [
      "company_id_input",
      "project_id_input",
    ]) as unknown as VehicleCreationPayload;

    const hasFiles = Boolean(
      (showField("rc_upload") && rcFile) ||
        (showField("vehicle_insurance_file") && insuranceFile)
    );

    setIsSubmitting(true);
    try {
      if (hasFiles) {
        // Build FormData for file uploads
        const formBody = new FormData();
        Object.entries(basePayload).forEach(([key, value]) => {
          if (value === undefined || value === null || value === "") return;
          formBody.append(key, String(value));
        });
        if (showField("rc_upload") && rcFile) formBody.append("rc_upload", rcFile);
        if (showField("vehicle_insurance_file") && insuranceFile) {
          formBody.append("vehicle_insurance_file", insuranceFile);
        }

        if (isEdit && id) {
          await adminApi.vehicleCreations.uploadUpdate(id, formBody);
        } else {
          await adminApi.vehicleCreations.upload(formBody);
        }
      } else if (isEdit && id) {
        // JSON update — include file removal flags if needed
        const removalPayload = {
          ...basePayload,
          ...(showField("rc_upload") && removeRcFile ? { rc_upload: null } : {}),
          ...(showField("vehicle_insurance_file") && removeInsuranceFile
            ? { vehicle_insurance_file: null }
            : {}),
        };
        await adminApi.vehicleCreations.update(id, removalPayload);
      } else {
        await adminApi.vehicleCreations.create(basePayload);
      }

      Swal.fire({
        icon: "success",
        title: isEdit ? t("common.updated_success") : t("admin.vehicle_creation.save_success"),
        timer: 1500,
        showConfirmButton: false,
      });
      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (error) {
      Swal.fire(t("common.save_failed"), extractErr(error), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const renderUpload = (opts: {
    inputId: string;
    label: string;
    previewUrl: string;
    isPreviewImage: boolean;
    file: File | null;
    onChange: (file: File | null) => void;
    onRemove: () => void;
  }) => (
    <ValidatedField htmlFor={opts.inputId} label={opts.label}>
      <input
        id={opts.inputId}
        type="file"
        hidden
        onChange={(e) => opts.onChange(e.target.files?.[0] ?? null)}
      />
      <div
        role="button"
        tabIndex={0}
        className="cursor-pointer rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 p-4 transition-colors hover:border-green-400 hover:bg-green-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-white/10 dark:bg-white/[0.03]"
        onClick={() => document.getElementById(opts.inputId)?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            document.getElementById(opts.inputId)?.click();
          }
        }}
      >
        {opts.previewUrl ? (
          <img
            src={opts.isPreviewImage ? opts.previewUrl : FILE_ICON}
            alt={opts.label}
            className="w-full h-24 object-contain"
          />
        ) : (
          <img src={FILE_ICON} alt="" className="w-12 h-12 mx-auto opacity-60" />
        )}
      </div>
      {renderFileActions(
        opts.previewUrl,
        opts.file,
        () => window.open(opts.previewUrl, "_blank", "noopener,noreferrer"),
        opts.onRemove,
      )}
    </ValidatedField>
  );

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      {showAssignment && (
        <FormSection
          index={sectionNumber(0)}
          title={t("admin.vehicle_creation.section_assignment")}
          description={t("admin.vehicle_creation.section_assignment_desc")}
          columns={2}
        >
          {/* Company */}
          {showField("company_id_input") && (
            <ValidatedField htmlFor="company" label={t("admin.nav.company")} required>
              <FormSelect
                id="company"
                value={companyUniqueId}
                onChange={onCompanyChange}
                options={companies}
                required
                disabled={
                  Boolean(loggedInCompanyUniqueId) ||
                  (!isSuperAdmin && !loggedInCompanyUniqueId) ||
                  companies.length === 0
                }
                placeholder={
                  loggedInCompanyUniqueId
                    ? t("common.company_from_profile")
                    : t("common.select_item_placeholder", { item: t("admin.nav.company") })
                }
              />
            </ValidatedField>
          )}
          {/* Project */}
          {showField("project_id_input") && (
            <ValidatedField
              htmlFor="project"
              label={t("admin.nav.project")}
              required
              hint={
                companyUniqueId && projects.length === 0
                  ? t("common.no_projects_found", {
                      defaultValue: "No projects found for the selected company.",
                    })
                  : undefined
              }
            >
              <FormSelect
                id="project"
                value={projectId}
                onChange={setProjectId}
                options={projects}
                required
                disabled={!companyUniqueId || projects.length === 0}
                placeholder={
                  companyUniqueId
                    ? t("common.select_item_placeholder", { item: t("admin.nav.project") })
                    : t("common.select_company_first", { defaultValue: "Select a company first" })
                }
              />
            </ValidatedField>
          )}
          {/* Supervisor */}
          {showField("supervisor_id") && (
            <ValidatedField htmlFor="supervisor" label={t("admin.vehicle_creation.supervisor")}>
              <Select
                id="supervisor"
                value={form.supervisorId}
                onChange={(value) => update("supervisorId", value)}
                options={supervisorOptions}
                placeholder={t("common.select_item_placeholder", {
                  item: t("admin.vehicle_creation.supervisor"),
                })}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
        </FormSection>
      )}
      {showVehicle && (
        <FormSection
          index={sectionNumber(1)}
          title={t("admin.vehicle_creation.section_vehicle")}
          description={t("admin.vehicle_creation.section_vehicle_desc")}
          columns={isDrawer ? 2 : 3}
          hasError={Boolean(fieldErrors.vehicle_no)}
        >
          {/* Vehicle No */}
          {showField("vehicle_no") && (
            <ValidatedField
              htmlFor="vehicleNo"
              label={t("admin.vehicle_creation.vehicle_no")}
              required
              error={fieldErrors.vehicle_no || undefined}
              valid={!fieldErrors.vehicle_no && form.vehicleNo.trim().length > 0}
              shakeSignal={submitAttempts}
            >
              <Input
                id="vehicleNo"
                value={form.vehicleNo}
                onChange={(e) => {
                  update("vehicleNo", e.target.value);
                  setFieldErrors((prev) => ({ ...prev, vehicle_no: "" }));
                }}
                placeholder={t("admin.vehicle_creation.vehicle_no_placeholder")}
                className="input-validate w-full"
                required
              />
            </ValidatedField>
          )}
          {/* Vehicle Type */}
          {showField("vehicle_type_id") && (
            <ValidatedField htmlFor="vehicleType" label={t("admin.vehicle_creation.vehicle_type")}>
              <Select
                id="vehicleType"
                value={form.vehicleTypeId}
                onChange={(value) => update("vehicleTypeId", value)}
                options={vehicleTypeOptions}
                placeholder={t("common.select_item_placeholder", {
                  item: t("admin.vehicle_creation.vehicle_type"),
                })}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Fuel Type */}
          {showField("fuel_type_id") && (
            <ValidatedField htmlFor="fuelType" label={t("admin.vehicle_creation.fuel_type")}>
              <Select
                id="fuelType"
                value={form.fuelTypeId}
                onChange={(value) => update("fuelTypeId", value)}
                options={fuelTypeOptions}
                placeholder={t("common.select_item_placeholder", {
                  item: t("admin.vehicle_creation.fuel_type"),
                })}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Vehicle Condition */}
          {showField("vehicle_condition") && (
            <ValidatedField htmlFor="vehicleCondition" label={t("admin.vehicle_creation.vehicle_condition")}>
              <Select
                id="vehicleCondition"
                value={form.vehicleCondition}
                onChange={(value) => update("vehicleCondition", value)}
                options={conditionOptions}
                placeholder={t("common.select_item_placeholder", {
                  item: t("admin.vehicle_creation.vehicle_condition"),
                })}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Capacity */}
          {showField("capacity") && (
            <ValidatedField htmlFor="capacity" label={t("admin.vehicle_creation.capacity")}>
              <Input
                id="capacity"
                value={form.capacity}
                onChange={(e) => update("capacity", e.target.value)}
                placeholder={t("admin.vehicle_creation.capacity_placeholder")}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Mileage Per Liter */}
          {showField("mileage_per_liter") && (
            <ValidatedField htmlFor="mileagePerLiter" label={t("admin.vehicle_creation.mileage_per_liter")}>
              <Input
                id="mileagePerLiter"
                value={form.mileagePerLiter}
                onChange={(e) => update("mileagePerLiter", e.target.value)}
                placeholder={t("admin.vehicle_creation.mileage_placeholder")}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Fuel Tank Capacity */}
          {showField("fuel_tank_capacity") && (
            <ValidatedField htmlFor="fuelTankCapacity" label={t("admin.vehicle_creation.fuel_tank_capacity")}>
              <Input
                id="fuelTankCapacity"
                value={form.fuelTankCapacity}
                onChange={(e) => update("fuelTankCapacity", e.target.value)}
                placeholder={t("admin.vehicle_creation.fuel_tank_capacity_placeholder")}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Tare Weight — prefills the Weighbridge Weighment Entry form */}
          {showField("tare_weight_kg") && (
            <ValidatedField htmlFor="tareWeightKg" label={t("admin.vehicle_creation.tare_weight_kg")}>
              <Input
                id="tareWeightKg"
                type="number"
                min="0"
                step="0.01"
                value={form.tareWeightKg}
                onChange={(e) => update("tareWeightKg", e.target.value)}
                placeholder={t("admin.vehicle_creation.tare_weight_kg_placeholder")}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Status */}
          {showField("is_active") && (
            <ValidatedField htmlFor="isActive" label={t("common.status")}>
              <Select
                id="isActive"
                value={form.isActive}
                onChange={(value) => update("isActive", value)}
                options={[
                  { value: "true", label: t("common.active") },
                  { value: "false", label: t("common.inactive") },
                ]}
                placeholder={t("common.select_status")}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
        </FormSection>
      )}
      {showCompliance && (
        <FormSection
          index={sectionNumber(2)}
          title={t("admin.vehicle_creation.section_compliance")}
          description={t("admin.vehicle_creation.section_compliance_desc")}
          columns={2}
        >
          {/* Vehicle Insurance */}
          {showField("vehicle_insurance") && (
            <ValidatedField htmlFor="vehicleInsurance" label={t("admin.vehicle_creation.vehicle_insurance")}>
              <Input
                id="vehicleInsurance"
                value={form.vehicleInsurance}
                onChange={(e) => update("vehicleInsurance", e.target.value)}
                placeholder={t("admin.vehicle_creation.vehicle_insurance_placeholder")}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Insurance Expiry Date */}
          {showField("insurance_expiry_date") && (
            <ValidatedField htmlFor="insuranceExpiryDate" label={t("admin.vehicle_creation.insurance_expiry_date")}>
              <Input
                id="insuranceExpiryDate"
                type="date"
                value={form.insuranceExpiryDate}
                onChange={(e) => update("insuranceExpiryDate", e.target.value)}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* Service Record */}
          {showField("service_record") && (
            <ValidatedField htmlFor="serviceRecord" label={t("admin.vehicle_creation.service_record")} full>
              <Textarea
                id="serviceRecord"
                value={form.serviceRecord}
                onChange={(e) => update("serviceRecord", e.target.value)}
                placeholder={t("admin.vehicle_creation.service_record_placeholder")}
                className="input-validate w-full"
              />
            </ValidatedField>
          )}
          {/* RC Upload */}
          {showField("rc_upload") &&
            renderUpload({
              inputId: "rcUpload",
              label: t("admin.vehicle_creation.rc_upload"),
              previewUrl: rcPreviewUrl,
              isPreviewImage: isRcPreviewImage,
              file: rcFile,
              onChange: (file) => {
                setRemoveRcFile(false);
                handleFileChange(file, setRcFile, setRcPreviewUrl, setIsRcPreviewImage, existingRcFile, rcPreviewUrl);
              },
              onRemove: () =>
                clearPreview({
                  previewUrl: rcPreviewUrl,
                  setPreviewUrl: setRcPreviewUrl,
                  setFile: setRcFile,
                  setIsPreviewImage: setIsRcPreviewImage,
                  setExistingFile: setExistingRcFile,
                  setRemoveFlag: setRemoveRcFile,
                  inputId: "rcUpload",
                }),
            })}
          {/* Insurance File */}
          {showField("vehicle_insurance_file") &&
            renderUpload({
              inputId: "insuranceFile",
              label: t("admin.vehicle_creation.vehicle_insurance_file"),
              previewUrl: insurancePreviewUrl,
              isPreviewImage: isInsurancePreviewImage,
              file: insuranceFile,
              onChange: (file) => {
                setRemoveInsuranceFile(false);
                handleFileChange(
                  file,
                  setInsuranceFile,
                  setInsurancePreviewUrl,
                  setIsInsurancePreviewImage,
                  existingInsuranceFile,
                  insurancePreviewUrl,
                );
              },
              onRemove: () =>
                clearPreview({
                  previewUrl: insurancePreviewUrl,
                  setPreviewUrl: setInsurancePreviewUrl,
                  setFile: setInsuranceFile,
                  setIsPreviewImage: setIsInsurancePreviewImage,
                  setExistingFile: setExistingInsuranceFile,
                  setRemoveFlag: setRemoveInsuranceFile,
                  inputId: "insuranceFile",
                }),
            })}
        </FormSection>
      )}
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={isSubmitting || loadingRecord} className="rounded-lg">
        {isSubmitting ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {isSubmitting
          ? isEdit
            ? t("common.updating")
            : t("common.saving")
          : isEdit
            ? t("common.update")
            : t("common.save")}
      </Button>
    </>
  );

  const title = isEdit
    ? t("admin.vehicle_creation.title_edit")
    : t("admin.vehicle_creation.title_add");

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.vehicle_creation.drawer_desc", "Vehicle details, assignment and compliance documents.")}
        width="lg"
        onSubmit={handleSubmit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <ComponentCard title={title}>
      <form onSubmit={handleSubmit} noValidate>
        {sections}
        {/* Sticky on phones so Save is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          {actions}
        </div>
      </form>
    </ComponentCard>
  );
}
