import type { ProjectCreateResponse, ProjectRecord } from "./types";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import { Check, ImageIcon, Upload, X } from "lucide-react";
import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { projectApi } from "@/helpers/admin";
import { API_ROOT } from "@/api";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { projectSchema } from "@/schemas/superadminMasters/project.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";


const normalizeIsActive = (value: unknown): boolean => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  }
  return true;
};

const MAX_LOGO_SIZE = 2 * 1024 * 1024;

/** Media paths come back relative; resolve them against the API origin. */
const resolveMediaUrl = (value?: string | null) => {
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  
  try {
    const origin = new URL(API_ROOT).origin;
    return `${origin}${value.startsWith("/") ? value : `/${value}`}`;
  } catch {
    return value;
  }
};

const { encSuperAdminMaster: encSuperAdminMasters, encProjectCreation } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encSuperAdminMasters, encProjectCreation);

const parseApiError = (error: unknown, fallback: string) => {
  const axiosError = error as { response?: { data?: unknown } };
  const data = axiosError.response?.data;
  if (typeof data === "string") return data;
  if (!data || typeof data !== "object") return fallback;

  return Object.entries(data as Record<string, unknown>)
    .map(([key, value]) => {
      if (Array.isArray(value)) return `${key}: ${value.join(", ")}`;
      return `${key}: ${String(value)}`;
    })
    .join("\n");
};

export type ProjectFormProps = {
  /** "page" (default) = routed /new and /:id/edit; "drawer" = slide-over from the list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stays mounted so it can animate out). */
  open?: boolean;
  /** Drawer only: record to edit; omit to add. */
  recordId?: string | null;
  /** Drawer only: company the list is filtered to (the routed page reads ?company_unique_id). */
  initialCompanyId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function ProjectForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  onCancel,
  onSaved,
}: ProjectFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const routeParams = useParams();
  const id = isDrawer ? (recordId ?? undefined) : routeParams.id;
  const isEdit = Boolean(id);

  const companyUniqueIdFromQuery = useMemo(() => {
    if (isDrawer) return initialCompanyId ?? null;
    const params = new URLSearchParams(location.search);
    return params.get("company_unique_id");
  }, [isDrawer, initialCompanyId, location.search]);

  const listPath = useMemo(() => {
    if (!companyUniqueIdFromQuery) return ENC_LIST_PATH;
    return `${ENC_LIST_PATH}?company_unique_id=${encodeURIComponent(companyUniqueIdFromQuery)}`;
  }, [companyUniqueIdFromQuery]);

  const {
    companyUniqueId,
    companies,
    onCompanyChange,
    applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({
    isEdit,
    initialCompanyId: companyUniqueIdFromQuery ?? undefined,
    // A superadmin choosing among many companies shouldn't get a silent
    // default — only auto-select below when there's exactly one option.
    defaultToAll: true,
  });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [gpsApiUrl, setGpsApiUrl] = useState("");
  const [gpsVehicleHistoryApi, setGpsVehicleHistoryApi] = useState("");
  const [gpsVehicleTrackingApi, setGpsVehicleTrackingApi] = useState("");
  const [gpsTripSummaryApi, setGpsTripSummaryApi] = useState("");
  const [gpsUserId, setGpsUserId] = useState("BLUEPLANET");
  const [gpsGroupName, setGpsGroupName] = useState("BLUEPLANET:VAM");
  const [gpsProviderName, setGpsProviderName] = useState("BLUEPLANET");
  const [gpsFcode, setGpsFcode] = useState("VAM");
  const [gpsTripUserId, setGpsTripUserId] = useState("NMCP2DISPOSAL");
  // RENAMED: now "Date-wise Weighment API URL"
  const [weighmentApiUrl, setWeighmentApiUrl] = useState("");
  // NEW: "Day-wise Weighment API URL"
  const [dayWiseWeighmentApiUrl, setDayWiseWeighmentApiUrl] = useState("");
  const [attendanceApiUrl, setAttendanceApiUrl] = useState("");
  const [attendanceApiKey, setAttendanceApiKey] = useState("");
  const [attendanceApiConfigured, setAttendanceApiConfigured] = useState(false);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminEmployeeName, setAdminEmployeeName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState("");
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  // Swap the preview to the newly chosen file, releasing the previous blob.
  useEffect(() => {
    if (!logoFile) return;
    const previewUrl = URL.createObjectURL(logoFile);
    setLogoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [logoFile]);

  // Convenience default preserved from the pre-shared-hook behavior: if there's
  // only one company to choose from, select it automatically (create mode only).
  useEffect(() => {
    if (isEdit || companyUniqueId || companies.length !== 1) return;
    onCompanyChange(companies[0].value);
  }, [isEdit, companyUniqueId, companies, onCompanyChange]);

  useEffect(() => {
    if (!isEdit) return;

    let cancelled = false;

    projectApi.read(id as string)
      .then((response: ProjectRecord | { project?: ProjectRecord }) => {
        if (cancelled) return;
        let record: ProjectRecord | undefined;
        if (response && typeof response === "object" && "project" in response) {
          record = response.project;
        } else {
          record = response as ProjectRecord;
        }
        if (!record) {
          throw new Error("Project not found in response");
        }
        setName(record.name ?? "");
        setDescription(record.description ?? "");
        setLogoPreview(resolveMediaUrl(record.project_logo));
        setGpsApiUrl(record.gps_api_url ?? "");
        setGpsVehicleHistoryApi(record.gps_vehicle_history_api ?? "");
        setGpsVehicleTrackingApi(record.gps_vehicle_tracking_api ?? "");
        setGpsTripSummaryApi(record.gps_trip_summary_api ?? "");
        setGpsUserId(record.gps_user_id ?? "BLUEPLANET");
        setGpsGroupName(record.gps_group_name ?? "BLUEPLANET:VAM");
        setGpsProviderName(record.gps_provider_name ?? "BLUEPLANET");
        setGpsFcode(record.gps_fcode ?? "VAM");
        setGpsTripUserId(record.gps_trip_user_id ?? "NMCP2DISPOSAL");
        // Date-wise weighment API URL
        setWeighmentApiUrl(record.weighment_api_url ?? "");
        // Day-wise weighment API URL (new field)
        setDayWiseWeighmentApiUrl(record.day_wise_weighment_api_url ?? "");
        setAttendanceApiUrl(record.attendance_api_url ?? "");
        setAttendanceApiConfigured(Boolean(record.attendance_api_configured));
        applyCompanyProjectFromRecord(record as unknown as Record<string, unknown>);
        setIsActive(normalizeIsActive(record.is_active));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        Swal.fire({
          icon: "error",
          title: t("common.error"),
          text: parseApiError(error, t("common.load_failed")),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [id, isEdit, t, applyCompanyProjectFromRecord]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const fieldValues = {
      name: name.trim(),
      description: description.trim(),
      is_active: isActive,
      gps_api_url: gpsApiUrl.trim(),
      gps_user_id: gpsUserId.trim(),
      gps_group_name: gpsGroupName.trim(),
      gps_provider_name: gpsProviderName.trim(),
      gps_fcode: gpsFcode.trim(),
      gps_trip_user_id: gpsTripUserId.trim(),
      weighment_api_url: weighmentApiUrl.trim(),
      day_wise_weighment_api_url: dayWiseWeighmentApiUrl.trim(),
      attendance_api_url: attendanceApiUrl.trim(),
      attendance_api_key: attendanceApiKey.trim(),
      admin_username: adminUsername.trim(),
      admin_password: adminPassword.trim(),
      admin_employee_name: adminEmployeeName.trim(),
      admin_email: adminEmail.trim(),
    };

    const validation = parseWithSchema(projectSchema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire({
        icon: "warning",
        title: t("common.warning"),
        text: t("common.missing_fields"),
      });
      return;
    }
    setFieldErrors({});

    const hasAnyAdmin =
      !!adminUsername.trim() ||
      !!adminPassword.trim() ||
      !!adminEmployeeName.trim() ||
      !!adminEmail.trim();
    const hasAllRequiredAdmin =
      !!adminUsername.trim() && !!adminPassword.trim() && !!adminEmployeeName.trim();

    if (!isEdit && hasAnyAdmin && !hasAllRequiredAdmin) {
      Swal.fire({
        icon: "warning",
        title: t("common.warning"),
        text: t("admin.project.admin_required_together"),
      });
      return;
    }

    setLoading(true);
    try {
      if (isEdit) {
        const updateFields: Record<string, string | boolean | null> = {
          name: name.trim(),
          description: description.trim() || null,
          gps_api_url: gpsApiUrl.trim() || null,
          gps_vehicle_history_api: gpsVehicleHistoryApi.trim() || null,
          gps_vehicle_tracking_api: gpsVehicleTrackingApi.trim() || null,
          gps_trip_summary_api: gpsTripSummaryApi.trim() || null,
          gps_user_id: gpsUserId.trim() || "BLUEPLANET",
          gps_group_name: gpsGroupName.trim() || "BLUEPLANET:VAM",
          gps_provider_name: gpsProviderName.trim() || "BLUEPLANET",
          gps_fcode: gpsFcode.trim() || "VAM",
          gps_trip_user_id: gpsTripUserId.trim() || "NMCP2DISPOSAL",
          weighment_api_url: weighmentApiUrl.trim() || null,
          day_wise_weighment_api_url: dayWiseWeighmentApiUrl.trim() || null,
          attendance_api_url: attendanceApiUrl.trim() || null,
          ...(attendanceApiKey.trim() ? { attendance_api_key: attendanceApiKey.trim() } : {}),
          is_active: isActive,
        };

        if (logoFile) {
          // A file forces multipart; every scalar rides along as a form field.
          const formData = new FormData();
          for (const [key, value] of Object.entries(updateFields)) {
            if (value !== null) formData.append(key, String(value));
          }
          formData.append("project_logo", logoFile);
          await projectApi.uploadUpdate(id as string, formData);
        } else {
          await projectApi.update(id as string, updateFields);
        }
      } else {
        const payload: Record<string, string | null | boolean> = {
          name: name.trim(),
          description: description.trim() || null,
          gps_api_url: gpsApiUrl.trim() || null,
          gps_vehicle_history_api: gpsVehicleHistoryApi.trim() || null,
          gps_vehicle_tracking_api: gpsVehicleTrackingApi.trim() || null,
          gps_trip_summary_api: gpsTripSummaryApi.trim() || null,
          gps_user_id: gpsUserId.trim() || "BLUEPLANET",
          gps_group_name: gpsGroupName.trim() || "BLUEPLANET:VAM",
          gps_provider_name: gpsProviderName.trim() || "BLUEPLANET",
          gps_fcode: gpsFcode.trim() || "VAM",
          gps_trip_user_id: gpsTripUserId.trim() || "NMCP2DISPOSAL",
          weighment_api_url: weighmentApiUrl.trim() || null,
          day_wise_weighment_api_url: dayWiseWeighmentApiUrl.trim() || null,
          attendance_api_url: attendanceApiUrl.trim() || null,
          attendance_api_key: attendanceApiKey.trim() || null,
          is_active: isActive,
        };
        if (companyUniqueId.trim()) {
          payload.company_unique_id = companyUniqueId.trim();
        }

        if (hasAllRequiredAdmin) {
          payload.admin_username = adminUsername.trim();
          payload.admin_password = adminPassword.trim();
          payload.admin_employee_name = adminEmployeeName.trim();
          if (adminEmail.trim()) {
            payload.admin_email = adminEmail.trim();
          }
        }

        let response: ProjectCreateResponse;
        if (logoFile) {
          const formData = new FormData();
          for (const [key, value] of Object.entries(payload)) {
            if (value !== null) formData.append(key, String(value));
          }
          formData.append("project_logo", logoFile);
          response = (await projectApi.upload(formData)) as ProjectCreateResponse;
        } else {
          response = (await projectApi.create(payload)) as ProjectCreateResponse;
        }
        if (response?.company_admin?.username) {
          Swal.fire({
            icon: "success",
            title: t("common.added_success"),
            text: t("admin.project.company_admin_created", {
              username: response.company_admin.username,
              unique_id: response.company_admin.unique_id,
            }),
          });
          if (onSaved) onSaved();
          else navigate(listPath);
          return;
        }
      }

      Swal.fire({
        icon: "success",
        title: isEdit ? t("common.updated_success") : t("common.added_success"),
        timer: 1500,
        showConfirmButton: false,
      });
      if (onSaved) onSaved();
      else navigate(listPath);
    } catch (error: unknown) {
      Swal.fire({
        icon: "error",
        title: t("common.save_failed"),
        text: parseApiError(error, t("common.save_failed_desc")),
      });
    } finally {
      setLoading(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(listPath);
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.project_form.section_details", "Project details")}
        description={t("admin.project_form.section_details_desc", "Company, name, status and description")}
        columns={2}
        hasError={Boolean(fieldErrors.name)}
      >
          <ValidatedField label={t("admin.nav.company")} htmlFor="projectCompany">
            <Select
              value={companyUniqueId}
              onValueChange={onCompanyChange}
              disabled={isEdit}
            >
              <SelectTrigger className="input-validate w-full" id="projectCompany">
                <SelectValue
                  placeholder={t("common.select_item_placeholder", {
                    item: t("admin.nav.company"),
                  })}
                />
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem key={company.value} value={company.value}>
                    {company.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ValidatedField>

        <ValidatedField
          label={t("common.item_name", { item: t("admin.nav.project") })}
          htmlFor="projectName"
          required
          error={fieldErrors.name || undefined}
          valid={!fieldErrors.name && name.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            id="projectName"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, name: "" }));
            }}
            placeholder={t("common.enter_item_name", { item: t("admin.nav.project") })}
            required
          />
        </ValidatedField>

        <ValidatedField label={t("common.status")} htmlFor="isActive" required>
          <Select
            value={isActive ? "true" : "false"}
            onValueChange={(val) => setIsActive(val === "true")}
          >
            <SelectTrigger className="input-validate w-full" id="isActive">
              <SelectValue placeholder={t("common.select_status")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{t("common.active")}</SelectItem>
              <SelectItem value="false">{t("common.inactive")}</SelectItem>
            </SelectContent>
          </Select>
        </ValidatedField>

        <ValidatedField label={t("common.description_optional")} htmlFor="projectDescription" full>
          <Textarea
            id="projectDescription"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("common.description")}
            rows={4}
          />
        </ValidatedField>
      </FormSection>

      {/* Project / local-body logo — printed on customer QR stickers */}
      <FormSection
        index={2}
        title={t("admin.project.logo", { defaultValue: "Project Logo" })}
        description={t("admin.project_form.section_logo_desc", "Printed on customer QR stickers")}
        columns={1}
      >
        <ValidatedField full>
        <div className="flex flex-col gap-4 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 sm:flex-row sm:items-center dark:border-white/15 dark:bg-white/[0.03]">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white">
            {logoPreview ? (
              <img
                src={logoPreview}
                alt="Project logo preview"
                className="h-full w-full object-contain"
              />
            ) : (
              <ImageIcon className="h-8 w-8 text-gray-400" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="projectLogo"
                className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
              >
                <Upload className="h-4 w-4" />
                {logoFile ? "Change Logo" : "Upload Logo"}
              </label>

              {logoFile ? (
                <button
                  type="button"
                  onClick={() => {
                    setLogoFile(null);
                    setLogoPreview("");
                    if (logoInputRef.current) logoInputRef.current.value = "";
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                >
                  <X className="h-4 w-4" />
                  Remove
                </button>
              ) : null}
            </div>

            <p className="mt-2 truncate text-sm text-gray-600">
              {logoFile?.name || "Shown on customer QR stickers. PNG, JPG, JPEG or WEBP up to 2 MB"}
            </p>
          </div>

          <input
            ref={logoInputRef}
            id="projectLogo"
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              if (!file) {
                setLogoFile(null);
                return;
              }

              if (!file.type.startsWith("image/")) {
                Swal.fire({
                  icon: "warning",
                  title: t("common.warning"),
                  text: "Please choose a valid image file.",
                });
                event.target.value = "";
                setLogoFile(null);
                return;
              }

              if (file.size > MAX_LOGO_SIZE) {
                Swal.fire({
                  icon: "warning",
                  title: t("common.warning"),
                  text: "Project logo must be 2 MB or smaller.",
                });
                event.target.value = "";
                setLogoFile(null);
                return;
              }

              setLogoFile(file);
            }}
          />
        </div>
        </ValidatedField>
      </FormSection>

      <FormSection
        index={3}
        title={t("admin.project_form.section_gps", "GPS integration")}
        description={t("admin.project_form.section_gps_desc", "Vehicle tracking API endpoints and Vamosys authentication parameters")}
        columns={2}
      >
          <ValidatedField label={t("admin.project.gps_api_url")} htmlFor="gpsApiUrl">
            <Input
              id="gpsApiUrl"
              type="url"
              value={gpsApiUrl}
              onChange={(e) => setGpsApiUrl(e.target.value)}
              placeholder="https://api.example.com/getVehicleHistory"
            />
          </ValidatedField>

          <ValidatedField label="GPS Vehicle History API" htmlFor="gpsVehicleHistoryApi">
            <Input
              id="gpsVehicleHistoryApi"
              type="url"
              value={gpsVehicleHistoryApi}
              onChange={(e) => setGpsVehicleHistoryApi(e.target.value)}
              placeholder="https://api.vamosys.com/mobile/getGrpDataForTrustedClients"
            />
          </ValidatedField>

          <ValidatedField label="GPS Vehicle Tracking API" htmlFor="gpsVehicleTrackingApi">
            <Input
              id="gpsVehicleTrackingApi"
              type="url"
              value={gpsVehicleTrackingApi}
              onChange={(e) => setGpsVehicleTrackingApi(e.target.value)}
              placeholder="https://api.vamosys.com/mobile/getGrpDataForTrustedClients"
            />
          </ValidatedField>

          <ValidatedField label="GPS Trip Summary API" htmlFor="gpsTripSummaryApi">
            <Input
              id="gpsTripSummaryApi"
              type="url"
              value={gpsTripSummaryApi}
              onChange={(e) => setGpsTripSummaryApi(e.target.value)}
              placeholder="https://gpsvtsprobend.vamosys.com/v2/getTripSummary"
            />
          </ValidatedField>

        <p className="text-xs font-semibold text-gray-600 sm:col-span-full dark:text-gray-300">
          GPS API Parameters (Vamosys Authentication)
        </p>

          <ValidatedField label="GPS User ID" htmlFor="gpsUserId">
            <Input
              id="gpsUserId"
              type="text"
              value={gpsUserId}
              onChange={(e) => setGpsUserId(e.target.value)}
              placeholder="BLUEPLANET"
            />
          </ValidatedField>

          <ValidatedField label="GPS Group Name" htmlFor="gpsGroupName">
            <Input
              id="gpsGroupName"
              type="text"
              value={gpsGroupName}
              onChange={(e) => setGpsGroupName(e.target.value)}
              placeholder="BLUEPLANET:VAM"
            />
          </ValidatedField>

          <ValidatedField label="GPS Provider Name" htmlFor="gpsProviderName">
            <Input
              id="gpsProviderName"
              type="text"
              value={gpsProviderName}
              onChange={(e) => setGpsProviderName(e.target.value)}
              placeholder="BLUEPLANET"
            />
          </ValidatedField>

          <ValidatedField label="GPS FCode" htmlFor="gpsFcode">
            <Input
              id="gpsFcode"
              type="text"
              value={gpsFcode}
              onChange={(e) => setGpsFcode(e.target.value)}
              placeholder="VAM"
            />
          </ValidatedField>

          <ValidatedField label="GPS Trip Summary User ID" htmlFor="gpsTripUserId">
            <Input
              id="gpsTripUserId"
              type="text"
              value={gpsTripUserId}
              onChange={(e) => setGpsTripUserId(e.target.value)}
              placeholder="NMCP2DISPOSAL"
            />
          </ValidatedField>
      </FormSection>

      <FormSection
        index={4}
        title={t("admin.project_form.section_integrations", "Weighment & attendance")}
        description={t("admin.project_form.section_integrations_desc", "Weighbridge and attendance sync endpoints")}
        columns={2}
      >
          <ValidatedField label="Date-wise Weighment API URL" htmlFor="weighmentApiUrl">
            <Input
              id="weighmentApiUrl"
              type="url"
              value={weighmentApiUrl}
              onChange={(e) => setWeighmentApiUrl(e.target.value)}
              placeholder="https://example.com/waste_collected_data_api.php"
            />
          </ValidatedField>

          <ValidatedField label="Day-wise Weighment API URL" htmlFor="dayWiseWeighmentApiUrl">
            <Input
              id="dayWiseWeighmentApiUrl"
              type="url"
              value={dayWiseWeighmentApiUrl}
              onChange={(e) => setDayWiseWeighmentApiUrl(e.target.value)}
              placeholder="https://example.com/day_wise_waste_collected_data_api.php"
            />
          </ValidatedField>

          <ValidatedField label={t("admin.project.attendance_api_url")} htmlFor="attendanceApiUrl">
            <Input
              id="attendanceApiUrl"
              type="url"
              value={attendanceApiUrl}
              onChange={(e) => setAttendanceApiUrl(e.target.value)}
              placeholder="http://zigfly.in/attendance-api/api/sync/recognized"
            />
          </ValidatedField>

          <ValidatedField label={t("admin.project.attendance_api_key")} htmlFor="attendanceApiKey">
            <Input
              id="attendanceApiKey"
              type="password"
              value={attendanceApiKey}
              onChange={(e) => setAttendanceApiKey(e.target.value)}
              placeholder={
                isEdit && attendanceApiConfigured
                  ? "Configured - enter to replace"
                  : "ZIGFLY_SYNC_2025"
              }
              autoComplete="new-password"
            />
            {isEdit && attendanceApiConfigured ? (
              <p className="mt-1 text-xs text-gray-500">
                Leave blank to keep the existing API key.
              </p>
            ) : null}
          </ValidatedField>
      </FormSection>

      {!isEdit ? (
        <FormSection
          index={5}
          title={t("admin.project_form.section_admin", "Company admin login")}
          description={t("admin.project.admin_help_text")}
          columns={2}
          hasError={Boolean(fieldErrors.admin_email)}
        >
            <ValidatedField label={t("admin.project.admin_employee_name")} htmlFor="adminEmployeeName">
              <Input
                id="adminEmployeeName"
                type="text"
                value={adminEmployeeName}
                onChange={(e) => setAdminEmployeeName(e.target.value)}
                placeholder={t("admin.project.admin_employee_name")}
              />
            </ValidatedField>

            <ValidatedField label={t("admin.project.admin_username")} htmlFor="adminUsername">
              <Input
                id="adminUsername"
                type="text"
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
                placeholder={t("admin.project.admin_username")}
              />
            </ValidatedField>

            <ValidatedField label={t("admin.project.admin_password")} htmlFor="adminPassword">
              <Input
                id="adminPassword"
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder={t("admin.project.admin_password")}
              />
            </ValidatedField>

            <ValidatedField
              label={t("admin.project.admin_email")}
              htmlFor="adminEmail"
              error={fieldErrors.admin_email || undefined}
              shakeSignal={submitAttempts}
            >
              <Input
                id="adminEmail"
                type="email"
                value={adminEmail}
                onChange={(e) => {
                  setAdminEmail(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, admin_email: "" }));
                }}
                placeholder={t("admin.project.admin_email")}
              />
            </ValidatedField>
        </FormSection>
      ) : null}
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={loading} className="rounded-lg">
        {loading ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {loading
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
    ? t("common.edit_item", { item: t("admin.nav.project") })
    : t("common.add_item", { item: t("admin.nav.project") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.project_form.drawer_desc", "Required fields are marked *.")}
        width="lg"
        onSubmit={(e) => void handleSubmit(e)}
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
