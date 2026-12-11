import type { FormDataType, Option } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { createContext, useCallback, useContext, useEffect, useState, useMemo } from "react";
import Swal from "@/lib/notify";
import { api } from "@/api";
import { adminEndpoints } from "@/helpers/admin/endpoints";

import {
  cityApi,
  countryApi,
  customerCreationApi,
  districtApi,
  panchayatApi,
  propertiesApi,
  stateApi,
  subPropertiesApi,
  wardApi,
  wasteTypeApi,
  zoneApi,
} from "@/helpers/admin";

import { useZonePanchayatVisibility } from "@/hooks/useZonePanchayatVisibility";
import ComponentCard from "@/components/common/ComponentCard";
import { FormDrawer, useDrawerForm, type DrawerFormProps } from "@/components/common/kit";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

import { getEncryptedRoute } from "@/utils/routeCache";
import { useTranslation } from "react-i18next";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { AutoDetectLocationButton } from "@/components/common/AutoDetectLocationButton";
import type { DetectedCoordinates } from "@/utils/geolocation";
import { customerCreationSchema } from "@/schemas/masters/customerMasters/customerCreation.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import {
  parseWithSchema,
  type FieldErrors,
} from "@/schemas/shared/parseFormErrors";
import { FormSelect } from "@/components/common/FormSelect";
import {
  FormSection as KitFormSection,
  ValidatedField,
} from "@/components/common/kit";
import { Check } from "lucide-react";

/* ===============================
   TYPES
================================ */

const normalizeEntityId = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return String(record.unique_id ?? record.id ?? record.value ?? "").trim();
  }
  return String(value).trim();
};

const BULK_WASTE_SQM_THRESHOLD = 20000;
const BULK_WASTE_WATER_LPD_THRESHOLD = 40000;
const BULK_WASTE_COLLECTION_KG_THRESHOLD = 100;
const RESIDENTIAL_WASTE_KEYWORDS = ["dry", "wet", "mixed", "sanitary"];
const RESIDENTIAL_PROPERTY_KEYWORDS = ["residential", "residental"];
const RESIDENTIAL_SUB_PROPERTY_KEYWORDS = [
  "residential",
  "residental",
  "individual",
  "house",
  "apartment",
  "villa",
  "townhouse",
];
const isResidentialName = (value: string) =>
  RESIDENTIAL_PROPERTY_KEYWORDS.some((keyword) => value.includes(keyword)) ||
  RESIDENTIAL_SUB_PROPERTY_KEYWORDS.some((keyword) => value.includes(keyword));

// Fields hidden when the "Without QR" option is selected.
// Country / state / district / city / zone / ward / panchayat and
// property_id / sub_property_id stay visible.
const WITHOUT_QR_HIDDEN_FIELDS = [
  // personal info
  "customer_name",
  "contact_no",
  "username",
  "app_module",
  "email",
  "password",
  // address info
  "building_no",
  "street",
  "area",
  "pincode",
  "latitude",
  "longitude",
  // property info (extra fields)
  "sqm",
  "water_consumption_lpd",
  "waste_collection_kg_per_day",
  "waste_type_ids",
  "is_bulkwaste_generator",
  // identification
  "id_proof_type",
  "id_no",
  "member_count",
  "family_members",
];

const CUSTOMER_CREATION_FIELDS: Record<string, string[]> = {
  customer_name: ["customer_name", "name"],
  contact_no: ["contact_no", "mobile"],
  app_module: ["app_module"],
  username: ["username"],
  email: ["email"],
  password: ["password"],
  building_no: ["building_no"],
  street: ["street"],
  area: ["area"],
  pincode: ["pincode"],
  latitude: ["latitude"],
  longitude: ["longitude"],
  sqm: ["sqm"],
  water_consumption_lpd: ["water_consumption_lpd"],
  waste_collection_kg_per_day: ["waste_collection_kg_per_day"],
  property_id: ["property_id", "property"],
  sub_property_id: ["sub_property_id", "sub_property"],
  waste_type_ids: ["waste_type_ids", "waste_types", "waste_type"],
  id_proof_type: ["id_proof_type"],
  id_no: ["id_no"],
  member_count: ["member_count"],
  family_members: ["family_members"],
  country_id: ["country_id", "country"],
  state_id: ["state_id", "state"],
  district_id: ["district_id", "district"],
  city_id: ["city_id", "city"],
  zone_id: ["zone_id", "zone"],
  ward_id: ["ward_id", "ward"],
  panchayat_id: ["panchayat_id", "panchayat"],
  is_active: ["is_active"],
  is_bulkwaste_generator: ["is_bulkwaste_generator"],
};

/* ===============================
   REUSABLE COMPONENTS (OUTSIDE)
================================ */
/**
 * Failed-submit counter shared with every field below, so an unchanged error
 * shakes again on the next failed Save (ValidatedField `shakeSignal`)
 * without threading a prop through ~40 call sites.
 */
const ShakeSignalContext = createContext(0);
/**
 * Thin adapter over the shared FormSelect so this form's dropdowns match the
 * rest of the admin UI (same 40px trigger, placeholder handling and
 * required/error styling) without touching all 19 call sites below.
 */
const ShadcnSelect = ({
  label,
  value,
  onChange,
  options,
  placeholder,
  isRequired = true,
  disabled = false,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  placeholder: string;
  isRequired?: boolean;
  disabled?: boolean;
  error?: string;
}) => {
  const shakeSignal = useContext(ShakeSignalContext);
  return (
    <ValidatedField
      label={label}
      required={isRequired}
      error={error || undefined}
      shakeSignal={shakeSignal}
    >
      <FormSelect
        value={value}
        onChange={onChange}
        options={options.map((o) => ({
          value: String(o.value),
          label: String(o.label),
        }))}
        placeholder={placeholder}
        required={isRequired}
        disabled={disabled}
      />
    </ValidatedField>
  );
};

/** Numbered, collapsible section (kit FormSection) with a 3-column grid. */
const FormSection = ({
  index,
  title,
  description,
  hasError,
  children,
}: {
  index?: number;
  title: string;
  description?: string;
  hasError?: boolean;
  children: React.ReactNode;
}) => (
  <KitFormSection
    index={index}
    title={title}
    description={description}
    hasError={hasError}
    columns={3}
  >
    {children}
  </KitFormSection>
);

const FormInput = ({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  maxLength,
  inputMode,
  step,
  min,
  max,
  isRequired = true,
  error,
}: {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder: string;
  type?: string;
  maxLength?: number;
  inputMode?: "text" | "numeric" | "decimal";
  step?: string;
  min?: number;
  max?: number;
  isRequired?: boolean;
  error?: string;
}) => {
  const shakeSignal = useContext(ShakeSignalContext);
  return (
    <ValidatedField
      label={label}
      required={isRequired}
      error={error || undefined}
      shakeSignal={shakeSignal}
    >
      <Input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        maxLength={maxLength}
        inputMode={inputMode}
        step={step}
        min={min}
        max={max}
        className="w-full"
        autoComplete="off"
      />
    </ValidatedField>
  );
};

const PasswordInput = ({
  label,
  value,
  onChange,
  placeholder,
  isRequired = true,
}: {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder: string;
  isRequired?: boolean;
}) => {
  const [show, setShow] = useState(false);
  return (
    <ValidatedField label={label} required={isRequired}>
      <div className="relative">
        <Input
          type={show ? "text" : "password"}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className="w-full pr-10"
          autoComplete="new-password"
        />
        <button
          type="button"
          onClick={() => setShow((prev) => !prev)}
          className="absolute inset-y-0 right-3 flex items-center text-gray-400 hover:text-gray-600"
          tabIndex={-1}
        >
          {show ? (
            // Eye-off icon
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 4.411m0 0L21 21"
              />
            </svg>
          ) : (
            // Eye icon
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
              />
            </svg>
          )}
        </button>
      </div>
    </ValidatedField>
  );
};

/* ===============================
   STEP 1: PROPERTY SELECTION COMPONENT
================================ */
const PropertySelectionStep = ({
  companies,
  projects,
  companyUniqueId,
  projectId,
  properties,
  subProperties,
  selectedProperty,
  selectedSubProperty,
  onCompanyChange,
  onProjectChange,
  onPropertyChange,
  onSubPropertyChange,
  onNext,
  showField,
  t,
  isSuperAdmin,
  loggedInCompanyUniqueId,
  onCancel,
  bare = false,
}: {
  companies: Option[];
  projects: Option[];
  companyUniqueId: string;
  projectId: string;
  properties: any[];
  subProperties: any[];
  selectedProperty: string;
  selectedSubProperty: string;
  onCompanyChange: (v: string) => void;
  onProjectChange: (v: string) => void;
  onPropertyChange: (v: string) => void;
  onSubPropertyChange: (v: string) => void;
  onNext: () => void;
  showField: (fieldKey: string) => boolean;
  t: any;
  isSuperAdmin: boolean;
  loggedInCompanyUniqueId?: string | null;
  /** Cancel action; defaults to browser back (the routed page). */
  onCancel?: () => void;
  /** Render without the ComponentCard (inside the sheet). */
  bare?: boolean;
}) => {
  const filteredSubProps = subProperties.filter(
    (sp: any) =>
      !selectedProperty ||
      normalizeEntityId(sp.property_id ?? sp.property) === selectedProperty,
  );

  const isStepComplete =
    Boolean(companyUniqueId) &&
    Boolean(projectId) &&
    (!showField("property_id") || selectedProperty) &&
    (!showField("sub_property_id") || selectedSubProperty);

  const stepBody = (
      <div className="space-y-3 sm:space-y-4">
        <KitFormSection
          index={1}
          title={
            t("admin.customer_creation.select_property_subproperty") ||
            "Select Property & Sub-Property"
          }
          description={
            t("admin.customer_creation.step_1_info") ||
            "Step 1 of 2: Please select a Property and Sub-Property to proceed"
          }
          columns={2}
        >
          <ShadcnSelect
            label={t("admin.nav.company") || "Company"}
            value={companyUniqueId}
            onChange={onCompanyChange}
            options={companies}
            placeholder={t("admin.nav.company_placeholder") || "Select company"}
            isRequired={true}
            disabled={
              Boolean(loggedInCompanyUniqueId) ||
              (!isSuperAdmin && !loggedInCompanyUniqueId)
            }
          />
          <ShadcnSelect
            label={t("admin.nav.project") || "Project"}
            value={projectId}
            onChange={onProjectChange}
            options={projects}
            placeholder={t("admin.nav.project_placeholder") || "Select project"}
            isRequired={true}
            disabled={!companyUniqueId || projects.length === 0}
          />
          {showField("property_id") && (
            <ShadcnSelect
              label={t("admin.customer_creation.property") || "Property"}
              value={selectedProperty}
              onChange={onPropertyChange}
              options={properties.map((p: any) => ({
                value: String(p?.unique_id ?? p?.id ?? ""),
                label: p.property_name,
              }))}
              placeholder={
                t("admin.customer_creation.property_placeholder") ||
                "Select property"
              }
            />
          )}

          {showField("sub_property_id") && (
            <ShadcnSelect
              label={
                t("admin.customer_creation.sub_property") || "Sub Property"
              }
              value={selectedSubProperty}
              onChange={onSubPropertyChange}
              options={filteredSubProps.map((sp: any) => ({
                value: String(sp?.unique_id ?? sp?.id ?? ""),
                label: sp.sub_property_name,
              }))}
              placeholder={
                t("admin.customer_creation.sub_property_placeholder") ||
                "Select sub property"
              }
            />
          )}
        </KitFormSection>

        {/* Sticky on phones so Next is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={() => (onCancel ? onCancel() : window.history.back())}
            className="rounded-lg"
          >
            {t("common.cancel") || "Cancel"}
          </Button>
          <Button
            type="button"
            disabled={!isStepComplete}
            onClick={onNext}
            className="rounded-lg"
          >
            {t("common.next") || "Next"}
          </Button>
        </div>
      </div>
  );

  if (bare) return stepBody;
  return (
    <ComponentCard
      title={
        t("admin.customer_creation.select_property_subproperty") ||
        "Select Property & Sub-Property"
      }
    >
      {stepBody}
    </ComponentCard>
  );
};

/* ===============================
   PASSWORD SECURITY HELPERS
================================ */
const PASSWORD_EXPIRY_DAYS = 90;
const PASSWORD_WARN_DAYS = 60;

function getPasswordAgeDays(passwordCrtDate: string | null): number | null {
  if (!passwordCrtDate) return null;
  const diff = Date.now() - new Date(passwordCrtDate).getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

function PasswordPriorityBadge({ ageDays }: { ageDays: number | null }) {
  if (ageDays === null) return null;
  if (ageDays >= PASSWORD_EXPIRY_DAYS) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
        Password Expired — Change Required
      </span>
    );
  }
  if (ageDays >= PASSWORD_WARN_DAYS) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-yellow-100 px-2.5 py-0.5 text-xs font-semibold text-yellow-700">
        Password Expiring Soon ({PASSWORD_EXPIRY_DAYS - ageDays} days left)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-700">
      Password OK ({PASSWORD_EXPIRY_DAYS - ageDays} days remaining)
    </span>
  );
}

function CustomerChangePasswordModal({
  customerId,
  onClose,
  onSuccess,
}: {
  customerId: string;
  onClose: () => void;
  onSuccess: (newDate: string) => void;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post("/auth/admin-change-password/", {
        target_type: "customer",
        target_id: customerId,
        new_password: newPassword,
        confirm_new_password: confirmPassword,
      });
      Swal.fire({
        icon: "success",
        title: "Password Changed",
        text: "Password updated successfully.",
      });
      onSuccess(new Date().toISOString());
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message || "Failed to change password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl dark:bg-gray-900">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white">
            Change Password
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600"
          >
            ✕
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              New Password
            </label>
            <div className="relative">
              <Input
                type={showNew ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 6 chars, upper + lower + number"
                className="w-full pr-10"
              />
              <button
                type="button"
                onClick={() => setShowNew((p) => !p)}
                className="absolute inset-y-0 right-2 text-gray-400 hover:text-gray-600"
                tabIndex={-1}
              >
                {showNew ? "🙈" : "👁"}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Confirm New Password
            </label>
            <div className="relative">
              <Input
                type={showConfirm ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                className="w-full pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((p) => !p)}
                className="absolute inset-y-0 right-2 text-gray-400 hover:text-gray-600"
                tabIndex={-1}
              >
                {showConfirm ? "🙈" : "👁"}
              </button>
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <p className="text-xs text-gray-500">
            Password must be at least 6 characters with uppercase, lowercase,
            and a number.
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {loading ? "Changing..." : "Change Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ===============================
   MAIN COMPONENT
================================ */
export default function CustomerCreationForm(props: DrawerFormProps = {}) {
  const { t } = useTranslation();
  const { showField: originalShowField, filterPayload } = useFieldVisibility(
    "customer-master",
    "customer-creation",
    CUSTOMER_CREATION_FIELDS,
  );

  const { encCustomerMaster, encCustomerCreation } = getEncryptedRoute();
  const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(
    encCustomerMaster,
    encCustomerCreation,
  );
  // Page (routed) or right-hand sheet (from the list): same two-step form.
  const drawerForm = useDrawerForm(props, ENC_LIST_PATH);
  const { id, isEdit, routeState } = drawerForm;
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
  } = useCompanyProjectSelection({
    isEdit,
    initialCompanyId: routeState?.companyUniqueId,
    initialProjectId: routeState?.projectId,
  });

  const [step, setStep] = useState(isEdit ? 1 : 0); // 0 = property selection, 1 = form
  // Bumped on every failed Save so unchanged field errors shake again.
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const tOrFallback = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };

  const [formData, setFormData] = useState<FormDataType>({
    customer_name: "",
    contact_no: "",
    app_module: "citizen",
    username: "",
    email: "",
    password: "",
    building_no: "",
    street: "",
    area: "",
    pincode: "",
    latitude: "",
    longitude: "",
    sqm: "",
    water_consumption_lpd: "",
    waste_collection_kg_per_day: "",
    property_id: "",
    sub_property_id: "",
    waste_type_ids: [],
    id_proof_type: "",
    id_no: "",
    member_count: "",
    family_members: [],
    country_id: "",
    state_id: "",
    district_id: "",
    city_id: "",
    zone_id: "",
    ward_id: "",
    panchayat_id: "",
    company_id: "",
    project_id: "",
    is_active: true,
    is_bulkwaste_generator: false,
    is_without_qr: false,
    count: 1,
  });

  // Depends on formData.is_without_qr (state, not a ref) so the form
  // re-renders and fields hide/show as soon as the QR option changes.
  const showField = useCallback(
    (fieldKey: string): boolean => {
      if (
        formData.is_without_qr &&
        WITHOUT_QR_HIDDEN_FIELDS.includes(fieldKey)
      ) {
        return false;
      }
      return originalShowField(fieldKey);
    },
    [originalShowField, formData.is_without_qr],
  );

  const { showZone, showPanchayat } = useZonePanchayatVisibility({
    companyId: companyUniqueId,
    projectId,
  });

  // Sourced from the App Module master so a rename in Screen Management shows
  // up here without a frontend release.
  const [appModuleOptions, setAppModuleOptions] = useState<
    { value: string; label: string }[]
  >([{ value: "citizen", label: "Customer" }]);

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/${adminEndpoints.appModules}/`)
      .then((res) => {
        if (cancelled) return;
        const raw = res?.data?.results ?? res?.data ?? [];
        const rows = Array.isArray(raw) ? raw : [];
        const options = rows
          .filter(
            (row: { is_active?: boolean; surface_key?: string }) =>
              row.is_active !== false && row.surface_key === "citizen",
          )
          .map((row: { surface_key: string; label: string }) => ({
            value: row.surface_key,
            label: row.label,
          }));
        if (options.length) setAppModuleOptions(options);
      })
      .catch(() => {
        /* keep the default so the field still works offline */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dropdownsLoaded, setDropdownsLoaded] = useState(false);
  const [pendingEditData, setPendingEditData] = useState<any>(null);
  const [passwordCrtDate, setPasswordCrtDate] = useState<string | null>(null);
  const [customerCreatedAt, setCustomerCreatedAt] = useState<string | null>(
    null,
  );
  const [showChangePassword, setShowChangePassword] = useState(false);
  // Holds the raw project candidates from the record so we can re-apply after the
  // hook finishes loading the project list (the hook may auto-select options[0] otherwise)
  const [pendingProjectCandidates, setPendingProjectCandidates] = useState<{
    projectUniqueId: string;
    projectId: string;
    projectName: string;
  } | null>(null);

  const resolveId = (o: any) => String(o?.unique_id ?? o?.id ?? "");
  const normalize = (arr: any[]) =>
    arr.filter((i) => i?.is_active !== false && i?.is_deleted !== true);

  const update = (key: keyof FormDataType, value: any) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) =>
      prev[key as string] ? { ...prev, [key as string]: "" } : prev,
    );
  };

  const handleLocationDetected = ({
    latitude,
    longitude,
  }: DetectedCoordinates) => {
    setFormData((prev) => ({
      ...prev,
      latitude: String(latitude),
      longitude: String(longitude),
    }));
  };

  const clearScopedCustomerFields = () => {
    setFormData((prev) => ({
      ...prev,
      property_id: "",
      sub_property_id: "",
      country_id: "",
      state_id: "",
      district_id: "",
      city_id: "",
      zone_id: "",
      ward_id: "",
      panchayat_id: "",
      waste_type_ids: [],
    }));
  };

  const handleCompanyScopeChange = (value: string) => {
    onCompanyChange(value);
    clearScopedCustomerFields();
  };

  const handleProjectScopeChange = (value: string) => {
    setProjectId(value);
    clearScopedCustomerFields();
  };

  const updateFamilyMember = (
    index: number,
    key: "member_name" | "id_proof_type" | "id_no",
    value: string,
  ) => {
    setFormData((prev) => ({
      ...prev,
      family_members: prev.family_members.map((member, memberIndex) =>
        memberIndex === index ? { ...member, [key]: value } : member,
      ),
    }));
  };

  const removeFamilyMember = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      family_members: prev.family_members.filter(
        (_, memberIndex) => memberIndex !== index,
      ),
    }));
  };

  const addFamilyMember = () => {
    setFormData((prev) => {
      const maxCount = Number.parseInt(prev.member_count || "0", 10);
      if (!isNaN(maxCount) && prev.family_members.length >= maxCount)
        return prev;
      return {
        ...prev,
        family_members: [
          ...prev.family_members,
          { member_name: "", id_proof_type: "", id_no: "" },
        ],
      };
    });
  };

  const syncFamilyMemberCount = (countValue: string) => {
    const nextCount = Math.max(0, Number.parseInt(countValue || "0", 10) || 0);
    setFormData((prev) => {
      const nextMembers = [...prev.family_members];
      while (nextMembers.length < nextCount) {
        nextMembers.push({ member_name: "", id_proof_type: "", id_no: "" });
      }
      return {
        ...prev,
        member_count: countValue,
        family_members: nextMembers.slice(0, nextCount),
      };
    });
  };

  /* resolve a raw API id (integer PK or unique_id) to the option value used in dropdowns */
  const resolveOptionValue = (
    items: any[],
    rawId: any,
    nameField: string,
    nameValue?: string,
  ): string => {
    const strId = String(rawId ?? "").trim();
    if (!strId && !nameValue) return "";
    if (strId) {
      const byUniqueId = items.find(
        (item) => String(item.unique_id ?? "") === strId,
      );
      if (byUniqueId)
        return String(byUniqueId.unique_id ?? byUniqueId.id ?? "");
      const byId = items.find((item) => String(item.id ?? "") === strId);
      if (byId) return String(byId.unique_id ?? byId.id ?? "");
    }
    if (nameValue) {
      const lower = nameValue.toLowerCase();
      const byName = items.find(
        (item) => String(item[nameField] ?? "").toLowerCase() === lower,
      );
      if (byName) return String(byName.unique_id ?? byName.id ?? "");
    }
    return strId;
  };

  /* ===============================
     DROPDOWNS
  ================================ */
  const [rawWards, setRawWards] = useState<any[]>([]);
  const [rawZones, setRawZones] = useState<any[]>([]);
  const [rawCities, setRawCities] = useState<any[]>([]);
  const [rawDistricts, setRawDistricts] = useState<any[]>([]);
  const [rawStates, setRawStates] = useState<any[]>([]);
  const [rawCountries, setRawCountries] = useState<any[]>([]);
  const [rawProperties, setRawProperties] = useState<any[]>([]);
  const [rawSubProperties, setRawSubProperties] = useState<any[]>([]);
  const [rawPanchayats, setRawPanchayats] = useState<any[]>([]);
  const [rawWasteTypes, setRawWasteTypes] = useState<any[]>([]);

  useEffect(() => {
    let cancelled = false;
    setDropdownsLoaded(false);

    if (!companyUniqueId || !projectId) {
      setRawWards([]);
      setRawZones([]);
      setRawCities([]);
      setRawDistricts([]);
      setRawStates([]);
      setRawCountries([]);
      setRawProperties([]);
      setRawSubProperties([]);
      setRawPanchayats([]);
      setRawWasteTypes([]);
      setDropdownsLoaded(true);
      return () => {
        cancelled = true;
      };
    }

    const scopeParams = { company_id: companyUniqueId, project_id: projectId };

    // Promise.allSettled — not all() — because a staff without Zone (or
    // Panchayat) access 403s that one call at the module-permission
    // middleware; that must not blank out every other dropdown. Zone/
    // Panchayat are additionally skipped entirely up front when the
    // login-scoped data shows the staff has no access to that resource.
    Promise.allSettled([
      wardApi.readAll({ params: scopeParams }),
      showZone ? zoneApi.readAll({ params: scopeParams }) : Promise.resolve([]),
      cityApi.readAll({ params: scopeParams }),
      districtApi.readAll({ params: scopeParams }),
      stateApi.readAll({ params: scopeParams }),
      countryApi.readAll({ params: scopeParams }),
      propertiesApi.readAll({ params: scopeParams }),
      subPropertiesApi.readAll({ params: scopeParams }),
      showPanchayat
        ? panchayatApi.readAll({ params: scopeParams })
        : Promise.resolve([]),
      wasteTypeApi.readAll({ params: scopeParams }),
    ]).then(
      ([
        wardsR,
        zonesR,
        citiesR,
        districtsR,
        statesR,
        countriesR,
        propertiesR,
        subPropertiesR,
        panchayatsR,
        wasteTypesR,
      ]) => {
        if (cancelled) return;

        const settled = (result: PromiseSettledResult<any>): any[] => {
          if (result.status !== "fulfilled") return [];
          const value = result.value;
          return Array.isArray(value) ? value : (value?.results ?? []);
        };

        setRawWards(settled(wardsR));
        setRawZones(settled(zonesR));
        setRawCities(settled(citiesR));
        setRawDistricts(settled(districtsR));
        setRawStates(settled(statesR));
        setRawCountries(settled(countriesR));
        setRawProperties(settled(propertiesR));
        setRawSubProperties(settled(subPropertiesR));
        setRawPanchayats(settled(panchayatsR));
        setRawWasteTypes(settled(wasteTypesR));
        setDropdownsLoaded(true);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [companyUniqueId, projectId, showZone, showPanchayat]);

  const dropdowns = useMemo(
    () => ({
      wards: normalize(rawWards),
      zones: normalize(rawZones),
      cities: normalize(rawCities),
      districts: normalize(rawDistricts),
      states: normalize(rawStates),
      countries: normalize(rawCountries),
      properties: normalize(rawProperties),
      subProperties: normalize(rawSubProperties),
      panchayats: normalize(rawPanchayats),
      wasteTypes: normalize(rawWasteTypes),
    }),
    [
      rawWards,
      rawZones,
      rawCities,
      rawDistricts,
      rawStates,
      rawCountries,
      rawProperties,
      rawSubProperties,
      rawPanchayats,
      rawWasteTypes,
    ],
  );

  /* ===============================
     LOAD EXISTING DATA (EDIT MODE)
     Store raw API data as pending — applied after dropdowns finish loading
  ================================ */
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    customerCreationApi
      .read(id)
      .then((data: any) => {
        if (cancelled) return;
        applyCompanyProjectFromRecord(
          data as unknown as Record<string, unknown>,
        );
        setPendingEditData(data);
        // Store all project identifiers so we can re-apply the correct one after
        // the hook finishes loading the project list for this company
        setPendingProjectCandidates({
          projectUniqueId: String(
            data.project_unique_id ?? data.project?.unique_id ?? "",
          ),
          projectId: String(data.project_id ?? ""),
          projectName: String(data.project_name ?? data.project?.name ?? ""),
        });
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.error("Failed to load customer:", err);
        Swal.fire(
          t("common.error") || "Error",
          t("admin.customer_creation.save_failed") || "Failed to load customer",
          "error",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [id, isEdit, applyCompanyProjectFromRecord, t]);

  /* ===============================
     FLUSH PENDING EDIT DATA
     Applied only after dropdown options are ready so Radix Select can match values
  ================================ */
  useEffect(() => {
    if (!pendingEditData || !dropdownsLoaded) return;
    const data = pendingEditData;

    const countryId = resolveOptionValue(
      rawCountries,
      data.country_id,
      "name",
      data.country_name,
    );
    const stateId = resolveOptionValue(
      rawStates,
      data.state_id,
      "name",
      data.state_name,
    );
    const districtId = resolveOptionValue(
      rawDistricts,
      data.district_id,
      "name",
      data.district_name,
    );
    const cityId = resolveOptionValue(
      rawCities,
      data.city_id,
      "name",
      data.city_name ?? data.city,
    );
    const zoneId = resolveOptionValue(
      rawZones,
      data.zone_id,
      "zone_name",
      data.zone_name,
    );
    const wardId = resolveOptionValue(
      rawWards,
      data.ward_id,
      "ward_name",
      data.ward_name,
    );
    const panchayatId = resolveOptionValue(
      rawPanchayats,
      data.panchayat_id,
      "panchayat_name",
      data.panchayat_name,
    );
    const propertyId = resolveOptionValue(
      rawProperties,
      data.property_id,
      "property_name",
      data.property_name,
    );
    const subPropertyId = resolveOptionValue(
      rawSubProperties,
      data.sub_property_id,
      "sub_property_name",
      data.sub_property_name,
    );

    setPasswordCrtDate(data.password_crt_date ?? null);
    setCustomerCreatedAt(data.created_at ?? null);

    setFormData((prev) => ({
      ...prev,
      customer_name: String(data.customer_name ?? ""),
      contact_no: String(data.contact_no ?? ""),
      app_module: String(data.app_module ?? "citizen"),
      username: String(data.username ?? ""),
      email: String(data.email ?? ""),
      password: String(data.password ?? ""),
      building_no: String(data.building_no ?? ""),
      street: String(data.street ?? ""),
      area: String(data.area ?? ""),
      pincode: String(data.pincode ?? ""),
      latitude: String(data.latitude ?? ""),
      longitude: String(data.longitude ?? ""),
      sqm: String(data.sqm ?? ""),
      is_without_qr: Boolean(data.is_without_qr),
      water_consumption_lpd: String(data.water_consumption_lpd ?? ""),
      waste_collection_kg_per_day: String(
        data.waste_collection_kg_per_day ?? "",
      ),
      property_id: propertyId,
      sub_property_id: subPropertyId,
      waste_type_ids: Array.isArray(data.waste_type_ids)
        ? data.waste_type_ids
            .map((item: unknown) => normalizeEntityId(item))
            .filter(Boolean)
        : Array.isArray(data.waste_types)
          ? data.waste_types
              .map((item: unknown) => normalizeEntityId(item))
              .filter(Boolean)
          : [],
      id_proof_type: String(data.id_proof_type ?? ""),
      id_no: String(data.id_no ?? ""),
      member_count: String(data.member_count ?? ""),
      family_members: Array.isArray(data.family_members)
        ? data.family_members
        : [],
      country_id: countryId,
      state_id: stateId,
      district_id: districtId,
      city_id: cityId,
      zone_id: zoneId,
      ward_id: wardId,
      panchayat_id: panchayatId,
      company_id: String(data.company_id ?? ""),
      project_id: String(data.project_id ?? ""),
      is_active: Boolean(data.is_active),
      is_bulkwaste_generator: Boolean(data.is_bulkwaste_generator),
    }));
    setPendingEditData(null);
  }, [
    pendingEditData,
    dropdownsLoaded,
    rawCountries,
    rawStates,
    rawDistricts,
    rawCities,
    rawZones,
    rawWards,
    rawPanchayats,
    rawProperties,
    rawSubProperties,
  ]);

  /* ===============================
     RE-APPLY PROJECT AFTER HOOK LOADS PROJECT LIST
     The hook auto-selects options[0] when the stored projectId doesn't match any
     option (format mismatch: integer PK vs unique_id). Re-apply the correct one
     using unique_id → id → name fallback once the project list is available.
  ================================ */
  useEffect(() => {
    if (!pendingProjectCandidates || projects.length === 0) return;
    const {
      projectUniqueId,
      projectId: rawProjectId,
      projectName,
    } = pendingProjectCandidates;

    // Try unique_id match first (most reliable)
    let match = projects.find(
      (p) => projectUniqueId && p.value === projectUniqueId,
    );
    // Then try integer PK match
    if (!match)
      match = projects.find((p) => rawProjectId && p.value === rawProjectId);
    // Finally fall back to name match
    if (!match && projectName)
      match = projects.find(
        (p) => p.label.toLowerCase() === projectName.toLowerCase(),
      );

    if (match) setProjectId(match.value);
    setPendingProjectCandidates(null);
  }, [projects, pendingProjectCandidates, setProjectId]);

  /* ===============================
     FILTERS
  ================================ */
  const filteredStates = useMemo(
    () =>
      dropdowns.states.filter(
        (s: any) =>
          !formData.country_id ||
          normalizeEntityId(s.country_id ?? s.country) === formData.country_id,
      ),
    [dropdowns.states, formData.country_id],
  );

  const filteredDistricts = useMemo(
    () =>
      dropdowns.districts.filter(
        (d: any) =>
          !formData.state_id ||
          normalizeEntityId(d.state_id ?? d.state) === formData.state_id,
      ),
    [dropdowns.districts, formData.state_id],
  );

  const filteredCities = useMemo(
    () =>
      dropdowns.cities.filter(
        (c: any) =>
          !formData.district_id ||
          normalizeEntityId(c.district_id ?? c.district) ===
            formData.district_id,
      ),
    [dropdowns.cities, formData.district_id],
  );

  const filteredZones = useMemo(
    () =>
      dropdowns.zones.filter(
        (z: any) =>
          !formData.city_id ||
          normalizeEntityId(z.city_id ?? z.city) === formData.city_id,
      ),
    [dropdowns.zones, formData.city_id],
  );

  const filteredWards = useMemo(
    () =>
      dropdowns.wards.filter((w: any) => {
        if (formData.zone_id)
          return normalizeEntityId(w.zone_id ?? w.zone) === formData.zone_id;
        if (formData.panchayat_id)
          return (
            normalizeEntityId(w.panchayat_id ?? w.panchayat) ===
            formData.panchayat_id
          );
        return true;
      }),
    [dropdowns.wards, formData.zone_id, formData.panchayat_id],
  );

  const filteredPanchayats = useMemo(
    () =>
      dropdowns.panchayats.filter(
        (p: any) =>
          (!formData.district_id ||
            normalizeEntityId(p.district_id ?? p.district) ===
              formData.district_id) &&
          (!formData.city_id ||
            normalizeEntityId(p.city_id ?? p.city) === formData.city_id),
      ),
    [dropdowns.panchayats, formData.district_id, formData.city_id],
  );

  /* ===============================
     SUB_PROPERTY TYPE DETECTION
  ================================ */
  const selectedSubProperty = useMemo(
    () =>
      dropdowns.subProperties.find(
        (sp: any) => resolveId(sp) === formData.sub_property_id,
      ),
    [formData.sub_property_id, dropdowns.subProperties],
  );

  const selectedPropertyRecord = useMemo(
    () =>
      dropdowns.properties.find(
        (property: any) => resolveId(property) === formData.property_id,
      ),
    [formData.property_id, dropdowns.properties],
  );

  const subName = selectedSubProperty?.sub_property_name?.toLowerCase() || "";
  const isIndustry = subName.includes("industry");
  const propertyName = [
    selectedPropertyRecord?.property_name,
    selectedPropertyRecord?.name,
    selectedSubProperty?.property_name,
    selectedSubProperty?.property?.property_name,
    selectedSubProperty?.property_id?.property_name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const isResidentialProperty =
    !isIndustry && isResidentialName(`${propertyName} ${subName}`);
  const isResidentialIndividualHouse =
    isResidentialProperty &&
    (subName.includes("individual") || subName.includes("house"));

  // "Without QR" is only offered for Residential -> Individual House. Once
  // the sub property is known and it is anything else, force "With QR".
  // (Waits for the sub property to resolve so an edit doesn't reset the
  // saved value while dropdowns are still loading.)
  useEffect(() => {
    if (selectedSubProperty && !isResidentialIndividualHouse && formData.is_without_qr) {
      setFormData((prev) => ({ ...prev, is_without_qr: false, count: 1 }));
    }
  }, [selectedSubProperty, isResidentialIndividualHouse, formData.is_without_qr]);
  const visibleWasteTypes = useMemo(
    () =>
      dropdowns.wasteTypes.filter((wasteType: any) => {
        if (!isResidentialProperty) return true;
        const wasteTypeName = String(
          wasteType.waste_type_name ?? wasteType.name ?? "",
        ).toLowerCase();
        if (wasteTypeName.includes("organic")) return false;
        return RESIDENTIAL_WASTE_KEYWORDS.some((keyword) =>
          wasteTypeName.includes(keyword),
        );
      }),
    [dropdowns.wasteTypes, isResidentialProperty],
  );
  const isBulkWasteThresholdMatched = useMemo(() => {
    const sqm = Number(formData.sqm || 0);
    const waterConsumption = Number(formData.water_consumption_lpd || 0);
    const wasteCollection = Number(formData.waste_collection_kg_per_day || 0);
    return (
      sqm > BULK_WASTE_SQM_THRESHOLD ||
      waterConsumption > BULK_WASTE_WATER_LPD_THRESHOLD ||
      wasteCollection > BULK_WASTE_COLLECTION_KG_THRESHOLD
    );
  }, [
    formData.sqm,
    formData.water_consumption_lpd,
    formData.waste_collection_kg_per_day,
  ]);
  const isPanchayatSelected = Boolean(formData.panchayat_id);
  const isZoneSelected = Boolean(formData.zone_id);

  useEffect(() => {
    if (!isResidentialProperty) return;
    const allowedWasteTypeIds = new Set(
      visibleWasteTypes.map((wasteType: any) => resolveId(wasteType)),
    );
    setFormData((prev) => {
      const filteredWasteTypeIds = prev.waste_type_ids.filter((wasteTypeId) =>
        allowedWasteTypeIds.has(wasteTypeId),
      );
      if (filteredWasteTypeIds.length === prev.waste_type_ids.length)
        return prev;
      return { ...prev, waste_type_ids: filteredWasteTypeIds };
    });
  }, [isResidentialProperty, visibleWasteTypes]);

  // A threshold match always identifies the customer as a bulk waste
  // generator. Below the threshold, staff can still set the flag manually.
  useEffect(() => {
    if (!isBulkWasteThresholdMatched) return;
    setFormData((previous) =>
      previous.is_bulkwaste_generator
        ? previous
        : { ...previous, is_bulkwaste_generator: true },
    );
  }, [isBulkWasteThresholdMatched]);

  /* ===============================
     VALIDATION
  ================================ */
  const validateForm = (): boolean => {
    // Per-field required/format checks (customer_name, contact_no, email,
    // username, pincode, latitude, longitude, sqm, id_proof_type, id_no,
    // country/state/district/city, property/sub-property, and the
    // water/waste non-negative checks) now run through the shared Zod
    // schema, relaxed for fields hidden by column permissions or by the
    // "Without QR" option (both go through showField).
    const schema = requireWhenVisible(customerCreationSchema, showField);
    const validation = parseWithSchema(schema, formData);
    if (!validation.success) {
      // Without QR hides these fields, so their errors must not block saving.
      // With QR keeps every error (building_no and sqm stay required).
      const errors = Object.fromEntries(
        Object.entries(validation.errors).filter(
          ([key]) =>
            !formData.is_without_qr || !WITHOUT_QR_HIDDEN_FIELDS.includes(key),
        ),
      );

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        setSubmitAttempts((count) => count + 1);
        Swal.fire(
          t("common.warning") || "Warning",
          Object.values(errors)[0] ?? "Please fill in all required fields",
          "warning",
        );
        return false;
      }
    }
    setFieldErrors({});

    if (!companyUniqueId || !projectId) {
      Swal.fire(
        t("common.warning") || "Warning",
        "Company and project are required",
        "warning",
      );
      return false;
    }

    // Password is optional; only validated for strength if the user chooses to set one.
    if (
      showField("password") &&
      formData.password &&
      formData.password.length < 8
    ) {
      Swal.fire(
        "Weak Password",
        "Password must be at least 8 characters",
        "warning",
      );
      return false;
    }

    return true;
  };

  /* ===============================
     SUBMIT
  ================================ */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    // Without QR: `count` is the number of customers the backend creates
    // (Customer-1, Customer-2, ...), so member_count is not used.
    const memberCount =
      !formData.is_without_qr &&
      isResidentialIndividualHouse &&
      formData.member_count
        ? Number.parseInt(formData.member_count, 10)
        : null;

    const rawPayload = {
      ...formData,
      company_id: companyUniqueId,
      project_id: projectId,
      latitude: showField("latitude")
        ? String(parseFloat(formData.latitude))
        : formData.latitude,
      longitude: showField("longitude")
        ? String(parseFloat(formData.longitude))
        : formData.longitude,
      sqm: showField("sqm")
        ? String(parseFloat(formData.sqm))
        : formData.sqm,
      water_consumption_lpd: formData.water_consumption_lpd
        ? String(parseFloat(formData.water_consumption_lpd))
        : null,
      waste_collection_kg_per_day: formData.waste_collection_kg_per_day
        ? String(parseFloat(formData.waste_collection_kg_per_day))
        : null,
      member_count: memberCount,
      family_members:
        !formData.is_without_qr && isResidentialIndividualHouse
          ? formData.family_members
          : [],
      waste_type_ids: formData.waste_type_ids,
      ...(isEdit && !formData.password ? { password: undefined } : {}), // Only include password for new records
    };
    const payload = filterPayload(rawPayload, [
      "company_id",
      "project_id",
      "is_without_qr",
    ]);

    setIsSubmitting(true);
    try {
      if (isEdit) {
        await customerCreationApi.update(id as string, payload as any);
      } else {
        await customerCreationApi.create(payload as any);
      }

      Swal.fire(
        t("common.success") || "Success",
        t("admin.customer_creation.save_success") || "Saved successfully",
        "success",
      );
      drawerForm.finish({ companyUniqueId, projectId });
    } catch (err) {
      console.error("Submit error:", err);
      Swal.fire(
        t("common.error") || "Error",
        t("admin.customer_creation.save_failed") || "Failed to save",
        "error",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ===============================
     RENDER
  ================================ */

  // Show property selection step first (unless in edit mode)
  if (step === 0) {
    const propertyStep = (
      <PropertySelectionStep
        companies={companies}
        projects={projects}
        companyUniqueId={companyUniqueId}
        projectId={projectId}
        properties={dropdowns.properties}
        subProperties={dropdowns.subProperties}
        selectedProperty={formData.property_id}
        selectedSubProperty={formData.sub_property_id}
        onCompanyChange={handleCompanyScopeChange}
        onProjectChange={handleProjectScopeChange}
        onPropertyChange={(v: string) => {
          update("property_id", v);
          update("sub_property_id", "");
        }}
        onSubPropertyChange={(v: string) => update("sub_property_id", v)}
        onNext={() => setStep(1)}
        showField={showField}
        t={t}
        isSuperAdmin={isSuperAdmin}
        loggedInCompanyUniqueId={loggedInCompanyUniqueId}
        onCancel={drawerForm.isDrawer ? () => drawerForm.cancel() : undefined}
        bare={drawerForm.isDrawer}
      />
    );
    if (drawerForm.isDrawer) {
      return (
        <FormDrawer
          open={drawerForm.open}
          onOpenChange={(next) => {
            if (!next) drawerForm.cancel();
          }}
          title={t("admin.customer_creation.title_add") || "Add Customer"}
          description={
            t("admin.customer_creation.select_property_subproperty") ||
            "Select Property & Sub-Property"
          }
          width="xl"
        >
          {propertyStep}
        </FormDrawer>
      );
    }
    return propertyStep;
  }

  // Sections are numbered in render order; some are conditional.
  let sectionNo = 0;
  const nextSectionNo = () => {
    sectionNo += 1;
    return sectionNo;
  };
  const sectionHasError = (keys: string[]) =>
    keys.some((key) => Boolean(fieldErrors[key]));

  // Show form step (step 1)
  const title = isEdit
    ? t("admin.customer_creation.title_edit") || "Edit Customer"
    : t("admin.customer_creation.title_add") || "Add Customer";

  const changePassword =
    showChangePassword && id ? (
      <CustomerChangePasswordModal
        customerId={id}
        onClose={() => setShowChangePassword(false)}
        onSuccess={(newDate) => setPasswordCrtDate(newDate)}
      />
    ) : null;

  const formBody = (
    <>
        {/* Step indicator for new records */}
        {!isEdit && (
          <p className="mb-3 text-[13px] text-gray-500 dark:text-gray-400">
            {t("admin.customer_creation.step_2_info") ||
              "Step 2 of 2: Fill in the customer details"}
          </p>
        )}

        <ShakeSignalContext.Provider value={submitAttempts}>
        <form onSubmit={handleSubmit} noValidate className="space-y-3 sm:space-y-4">
          {isResidentialIndividualHouse && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ShadcnSelect
              label={tOrFallback("admin.customer_creation.qr_option", "QR Option")}
              value={formData.is_without_qr ? "without" : "with"}
              onChange={(v: string) =>
                setFormData((prev) => ({
                  ...prev,
                  is_without_qr: v === "without",
                }))
              }
              options={[
                {
                  value: "with",
                  label: tOrFallback("admin.customer_creation.with_qr", "With QR"),
                },
                {
                  value: "without",
                  label: tOrFallback(
                    "admin.customer_creation.without_qr",
                    "Without QR",
                  ),
                },
              ]}
              placeholder={tOrFallback(
                "admin.customer_creation.select_qr_option",
                "Select QR option",
              )}
              isRequired={false}
            />

            {formData.is_without_qr && (
              <FormInput
                label={tOrFallback("admin.customer_creation.count", "Count")}
                type="number"
                value={String(formData.count)}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    count: Number(e.target.value) || 1,
                  }))
                }
                placeholder="1"
                inputMode="numeric"
                min={1}
                max={999}
              />
            )}
          </div>
          )}
          <FormSection
            index={nextSectionNo()}
            title={
              t("admin.customer_creation.company_project_info") ||
              "Company & Project Information"
            }
          >
            {!isEdit ? (
              <div className="col-span-full bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-gray-600">
                      {t("admin.customer_creation.selected_company") ||
                        "Selected Company"}
                      :{" "}
                      <span className="font-semibold text-gray-800">
                        {companies.find((c) => c.value === companyUniqueId)
                          ?.label || "-"}
                      </span>
                    </p>
                    <p className="text-sm text-gray-600">
                      {t("admin.customer_creation.selected_project") ||
                        "Selected Project"}
                      :{" "}
                      <span className="font-semibold text-gray-800">
                        {projects.find((p) => p.value === projectId)?.label ||
                          "-"}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(0)}
                    className="bg-blue-500 hover:bg-blue-600 text-white px-3 py-1 rounded text-sm font-medium transition"
                  >
                    {t("common.change") || "Change"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <ShadcnSelect
                  label={t("admin.nav.company") || "Company"}
                  value={companyUniqueId}
                  onChange={handleCompanyScopeChange}
                  options={companies}
                  placeholder={
                    t("admin.nav.company_placeholder") || "Select company"
                  }
                  isRequired={true}
                  disabled={
                    Boolean(loggedInCompanyUniqueId) ||
                    (!isSuperAdmin && !loggedInCompanyUniqueId)
                  }
                />
                <ShadcnSelect
                  label={t("admin.nav.project") || "Project"}
                  value={projectId}
                  onChange={handleProjectScopeChange}
                  options={projects}
                  placeholder={
                    t("admin.nav.project_placeholder") || "Select project"
                  }
                  isRequired={true}
                  disabled={!companyUniqueId || projects.length === 0}
                />
              </>
            )}
          </FormSection>

          {/* Personal Information — hidden entirely for Without QR */}
          {!formData.is_without_qr && (
            <FormSection
              index={nextSectionNo()}
              title={
                t("admin.customer_creation.personal_info") ||
                "Personal Information"
              }
              hasError={sectionHasError(["customer_name", "contact_no", "username", "email", "password"])}
            >
              {showField("customer_name") && (
                <FormInput
                  label={
                    t("admin.customer_creation.customer_name") ||
                    "Customer Name"
                  }
                  value={formData.customer_name}
                  onChange={(e) => update("customer_name", e.target.value)}
                  placeholder="Enter full name"
                  error={fieldErrors.customer_name}
                  isRequired={false}
                />
              )}
              {showField("contact_no") && (
                <FormInput
                  label={
                    t("admin.customer_creation.contact_no") || "Contact Number"
                  }
                  value={formData.contact_no}
                  onChange={(e) => {
                    const numericValue = e.target.value.replace(/[^0-9]/g, "");
                    update("contact_no", numericValue);
                  }}
                  placeholder="10 digit mobile number"
                  maxLength={10}
                  inputMode="numeric"
                  error={fieldErrors.contact_no}
                  isRequired={false}
                />
              )}
              {showField("username") && (
                <FormInput
                  label={t("login.username") || "Username"}
                  value={formData.username}
                  onChange={(e) => update("username", e.target.value)}
                  placeholder="Enter username"
                  error={fieldErrors.username}
                  isRequired={false}
                />
              )}
              {showField("app_module") && (
                <ValidatedField
                  label="Mobile App"
                  hint="Which app opens after sign-in. Whether they may sign in, and which screens they see, is set in Customer Access Configuration."
                >
                  <Select
                    value={formData.app_module || "citizen"}
                    onValueChange={(value) => update("app_module", value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select the app this customer opens" />
                    </SelectTrigger>
                    <SelectContent>
                      {appModuleOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </ValidatedField>
              )}
              {showField("email") && (
                <FormInput
                  label={t("admin.customer_creation.email") || "Email Address"}
                  value={formData.email}
                  onChange={(e) => update("email", e.target.value)}
                  placeholder="Enter email address"
                  type="email"
                  error={fieldErrors.email}
                  isRequired={false}
                />
              )}

              {(showField("password") || isEdit) && (
                <PasswordInput
                  label={t("login.password") || "Password"}
                  value={formData.password}
                  onChange={(e) => update("password", e.target.value)}
                  placeholder={
                    isEdit
                      ? "Leave blank to keep current password"
                      : "Enter password (min 8 chars)"
                  }
                  isRequired={false}
                />
              )}

              {/* ── Password Security Info (edit mode only) ── */}
              {isEdit && (
                <div className="col-span-full">
                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/40">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                        Password Security
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowChangePassword(true)}
                        className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Change Password
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <span className="text-gray-500">Account Created:</span>{" "}
                        <span className="font-medium text-gray-800 dark:text-gray-100">
                          {customerCreatedAt
                            ? new Date(customerCreatedAt).toLocaleString()
                            : "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500">
                          Last Password Changed:
                        </span>{" "}
                        <span className="font-medium text-gray-800 dark:text-gray-100">
                          {passwordCrtDate
                            ? new Date(passwordCrtDate).toLocaleString()
                            : "Never changed"}
                        </span>
                      </div>
                    </div>
                    <div className="mt-2">
                      {passwordCrtDate ? (
                        <PasswordPriorityBadge
                          ageDays={getPasswordAgeDays(passwordCrtDate)}
                        />
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-700">
                          Password has never been changed — consider updating
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </FormSection>
          )}

          <FormSection
            index={nextSectionNo()}
            title={
              t("admin.customer_creation.address_info") ||
              "Address & Location Information"
            }
            hasError={sectionHasError([
              "building_no", "street", "area", "pincode", "latitude", "longitude",
              "country_id", "state_id", "district_id", "city_id", "zone_id", "ward_id", "panchayat_id",
            ])}
          >
            {showField("building_no") && (
              <FormInput
                label={t("common.building_no") || "Building / Shop No"}
                value={formData.building_no}
                onChange={(e) => update("building_no", e.target.value)}
                placeholder="e.g., 13A or Shop 12"
              />
            )}
            {showField("street") && (
              <FormInput
                label={t("common.street") || "Street"}
                value={formData.street}
                onChange={(e) => update("street", e.target.value)}
                placeholder="e.g., Main Street"
                isRequired={false}
              />
            )}
            {showField("area") && (
              <FormInput
                label={t("common.area") || "Area"}
                value={formData.area}
                onChange={(e) => update("area", e.target.value)}
                placeholder="e.g., Market or Village Center"
                isRequired={false}
              />
            )}

            {showField("pincode") && (
              <FormInput
                label={t("common.pincode") || "Pincode"}
                value={formData.pincode}
                onChange={(e) => {
                  const numericValue = e.target.value.replace(/[^0-9]/g, "");
                  update("pincode", numericValue);
                }}
                placeholder="6 digit pincode"
                maxLength={6}
                inputMode="numeric"
                error={fieldErrors.pincode}
                isRequired={false}
              />
            )}
            {showField("latitude") && (
              <FormInput
                label={t("common.latitude") || "Latitude"}
                value={formData.latitude}
                onChange={(e) => update("latitude", e.target.value)}
                placeholder="e.g., 13.0827"
                type="number"
                step="0.0001"
                error={fieldErrors.latitude}
                isRequired={false}
              />
            )}
            {showField("longitude") && (
              <FormInput
                label={t("common.longitude") || "Longitude"}
                value={formData.longitude}
                onChange={(e) => update("longitude", e.target.value)}
                placeholder="e.g., 80.2707"
                type="number"
                step="0.0001"
                error={fieldErrors.longitude}
                isRequired={false}
              />
            )}
            {(showField("latitude") || showField("longitude")) && (
              <div className="flex items-end">
                <AutoDetectLocationButton
                  onDetected={handleLocationDetected}
                  label={
                    t("common.detect_current_location") ||
                    "Detect current location"
                  }
                />
              </div>
            )}
            {showField("country_id") && (
              <ShadcnSelect
                label={t("common.country") || "Country"}
                value={formData.country_id}
                onChange={(v: string) => {
                  update("country_id", v);
                  update("state_id", "");
                  update("district_id", "");
                  update("city_id", "");
                  update("zone_id", "");
                  update("ward_id", "");
                  update("panchayat_id", "");
                }}
                options={dropdowns.countries.map((c: any) => ({
                  value: resolveId(c),
                  label: c.name,
                }))}
                placeholder={
                  t("common.select_item_placeholder", {
                    item: t("common.country"),
                  }) || "Select country"
                }
                error={fieldErrors.country_id}
                isRequired={false}
              />
            )}
            {showField("state_id") && (
              <ShadcnSelect
                label={t("common.state") || "State"}
                value={formData.state_id}
                onChange={(v: string) => {
                  update("state_id", v);
                  update("district_id", "");
                  update("city_id", "");
                  update("zone_id", "");
                  update("ward_id", "");
                  update("panchayat_id", "");
                }}
                options={filteredStates.map((s: any) => ({
                  value: resolveId(s),
                  label: s.name,
                }))}
                placeholder={
                  t("common.select_item_placeholder", {
                    item: t("common.state"),
                  }) || "Select state"
                }
                error={fieldErrors.state_id}
                isRequired={false}
              />
            )}
            {showField("district_id") && (
              <ShadcnSelect
                label={t("common.district") || "District"}
                value={formData.district_id}
                onChange={(v: string) => {
                  update("district_id", v);
                  update("city_id", "");
                  update("zone_id", "");
                  update("ward_id", "");
                  update("panchayat_id", "");
                }}
                options={filteredDistricts.map((d: any) => ({
                  value: resolveId(d),
                  label: d.name,
                }))}
                placeholder={
                  t("common.select_item_placeholder", {
                    item: t("common.district"),
                  }) || "Select district"
                }
                error={fieldErrors.district_id}
                isRequired={false}
              />
            )}
            {showField("city_id") && (
              <ShadcnSelect
                label={t("common.city") || "City"}
                value={formData.city_id}
                onChange={(v: string) => {
                  update("city_id", v);
                  update("zone_id", "");
                  update("ward_id", "");
                  update("panchayat_id", "");
                }}
                options={filteredCities.map((c: any) => ({
                  value: resolveId(c),
                  label: c.name,
                }))}
                placeholder={
                  t("common.select_item_placeholder", {
                    item: t("common.city"),
                  }) || "Select city"
                }
                error={fieldErrors.city_id}
                isRequired={false}
              />
            )}
            {showField("zone_id") && showZone && !isPanchayatSelected && (
              <ShadcnSelect
                label={t("common.zone") || "Zone"}
                value={formData.zone_id || "__none__"}
                onChange={(v: string) => {
                  const next = v === "__none__" ? "" : v;
                  update("zone_id", next);
                  update("ward_id", "");
                  update("panchayat_id", "");
                }}
                options={[
                  {
                    value: "__none__",
                    label: t("common.not_available") || "N/A",
                  },
                  ...filteredZones.map((z: any) => ({
                    value: resolveId(z),
                    label: z.zone_name || z.name,
                  })),
                ]}
                placeholder={
                  t("common.select_item_placeholder", {
                    item: t("common.zone"),
                  }) || "Select zone"
                }
                isRequired={false}
              />
            )}
            {showField("panchayat_id") && showPanchayat && !isZoneSelected && (
              <ShadcnSelect
                label={
                  t("admin.nav.panchayat") || "PLB (Participating Local Bodies)"
                }
                value={formData.panchayat_id || "__none__"}
                onChange={(v: string) => {
                  const next = v === "__none__" ? "" : v;
                  update("panchayat_id", next);
                  if (next) {
                    update("zone_id", "");
                    update("ward_id", "");
                  }
                }}
                options={[
                  {
                    value: "__none__",
                    label: t("common.not_available") || "N/A",
                  },
                  ...filteredPanchayats.map((p: any) => ({
                    value: resolveId(p),
                    label: p.panchayat_name || p.name,
                  })),
                ]}
                placeholder={
                  t("common.select_item_placeholder", {
                    item: t("admin.nav.panchayat"),
                  }) || "Select panchayat"
                }
                isRequired={false}
              />
            )}
            {showField("ward_id") &&
              (isPanchayatSelected || Boolean(formData.zone_id)) && (
                <ShadcnSelect
                  label={t("common.ward") || "Ward"}
                  value={formData.ward_id || "__none__"}
                  onChange={(v: string) => {
                    const next = v === "__none__" ? "" : v;
                    update("ward_id", next);
                  }}
                  options={[
                    {
                      value: "__none__",
                      label: t("common.not_available") || "N/A",
                    },
                    ...filteredWards.map((w: any) => ({
                      value: resolveId(w),
                      label: w.ward_name || w.name,
                    })),
                  ]}
                  placeholder={
                    t("common.select_item_placeholder", {
                      item: t("common.ward"),
                    }) || "Select ward"
                  }
                  isRequired={false}
                />
              )}
          </FormSection>

          <FormSection
            index={nextSectionNo()}
            title={
              t("admin.customer_creation.property_info") ||
              "Property Information"
            }
            hasError={sectionHasError([
              "property_id", "sub_property_id", "sqm", "water_consumption_lpd",
              "waste_collection_kg_per_day", "waste_type_ids",
            ])}
          >
            {/* Display selected property and sub-property (read-only in form step) */}
            {!isEdit &&
              (showField("property_id") || showField("sub_property_id")) && (
                <div className="col-span-full bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      {showField("property_id") && (
                        <p className="text-sm text-gray-600">
                          {t("admin.customer_creation.selected_property") ||
                            "Selected Property"}
                          :{" "}
                          <span className="font-semibold text-gray-800">
                            {dropdowns.properties.find(
                              (p: any) => resolveId(p) === formData.property_id,
                            )?.property_name || "-"}
                          </span>
                        </p>
                      )}
                      {showField("sub_property_id") && (
                        <p className="text-sm text-gray-600">
                          {t("admin.customer_creation.selected_sub_property") ||
                            "Selected Sub-Property"}
                          :{" "}
                          <span className="font-semibold text-gray-800">
                            {dropdowns.subProperties.find(
                              (sp: any) =>
                                resolveId(sp) === formData.sub_property_id,
                            )?.sub_property_name || "-"}
                          </span>
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(0)}
                      className="bg-blue-500 hover:bg-blue-600 text-white px-3 py-1 rounded text-sm font-medium transition"
                    >
                      {t("common.change") || "Change"}
                    </button>
                  </div>
                </div>
              )}

            {isEdit && showField("property_id") && (
              <ShadcnSelect
                label={t("admin.customer_creation.property") || "Property"}
                value={formData.property_id}
                onChange={(v) => {
                  update("property_id", v);
                  update("sub_property_id", "");
                }}
                options={dropdowns.properties.map((p: any) => ({
                  value: resolveId(p),
                  label: p.property_name,
                }))}
                placeholder={
                  t("common.select_item_placeholder", {
                    item: t("admin.customer_creation.property"),
                  }) || "Select property"
                }
                error={fieldErrors.property_id}
                isRequired={false}
              />
            )}
            {isEdit && showField("sub_property_id") && (
              <ShadcnSelect
                label={
                  t("admin.customer_creation.sub_property") || "Sub Property"
                }
                value={formData.sub_property_id}
                onChange={(v) => update("sub_property_id", v)}
                options={dropdowns.subProperties
                  .filter(
                    (sp: any) =>
                      !formData.property_id ||
                      normalizeEntityId(sp.property_id ?? sp.property) ===
                        formData.property_id ||
                      resolveId(sp) === formData.sub_property_id,
                  )
                  .map((sp: any) => ({
                    value: resolveId(sp),
                    label: sp.sub_property_name,
                  }))}
                placeholder={
                  t("common.select_item_placeholder", {
                    item: t("admin.customer_creation.sub_property"),
                  }) || "Select sub property"
                }
                error={fieldErrors.sub_property_id}
                isRequired={false}
              />
            )}

            {showField("sqm") && (
              <FormInput
                label={
                  t("admin.customer_creation.sqm") || "Area (Sq.m)"
                }
                value={formData.sqm}
                onChange={(e) => update("sqm", e.target.value)}
                placeholder="e.g., 1200.50"
                type="number"
                step="0.01"
                error={fieldErrors.sqm}
              />
            )}
            {showField("water_consumption_lpd") && (
              <FormInput
                label="Water Consumption (L/day)"
                value={formData.water_consumption_lpd}
                onChange={(e) =>
                  update("water_consumption_lpd", e.target.value)
                }
                placeholder="e.g., 40000"
                type="number"
                step="0.01"
                isRequired={false}
                error={fieldErrors.water_consumption_lpd}
              />
            )}
            {showField("waste_collection_kg_per_day") && (
              <FormInput
                label="Waste Collection (kg/day)"
                value={formData.waste_collection_kg_per_day}
                onChange={(e) =>
                  update("waste_collection_kg_per_day", e.target.value)
                }
                placeholder="e.g., 100"
                type="number"
                step="0.01"
                error={fieldErrors.waste_collection_kg_per_day}
                isRequired={false}
              />
            )}
            {showField("waste_type_ids") && (
              <ValidatedField
                label="Waste Types"
                full
                error={fieldErrors.waste_type_ids || undefined}
                shakeSignal={submitAttempts}
                hint={
                  isResidentialProperty && visibleWasteTypes.length > 0
                    ? "Residential property allows only Dry, Wet, Mixed, and Sanitary Waste."
                    : undefined
                }
              >
                <div className="grid grid-cols-1 gap-2 rounded-md border border-gray-200 p-3 sm:grid-cols-2 lg:grid-cols-4">
                  {visibleWasteTypes.length > 0 ? (
                    visibleWasteTypes.map((wasteType: any) => {
                      const value = resolveId(wasteType);
                      return (
                        <label
                          key={value}
                          className="flex items-center gap-2 text-sm text-gray-700"
                        >
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-blue-600"
                            checked={formData.waste_type_ids.includes(value)}
                            onChange={(event) => {
                              update(
                                "waste_type_ids",
                                event.target.checked
                                  ? Array.from(
                                      new Set([
                                        ...formData.waste_type_ids,
                                        value,
                                      ]),
                                    )
                                  : formData.waste_type_ids.filter(
                                      (item) => item !== value,
                                    ),
                              );
                            }}
                          />
                          {wasteType.waste_type_name ?? wasteType.name ?? value}
                        </label>
                      );
                    })
                  ) : (
                    <span className="text-sm text-gray-500">
                      {isResidentialProperty
                        ? "Residential property allows only Dry, Wet, Mixed, and Sanitary Waste."
                        : "No waste types available"}
                    </span>
                  )}
                </div>
              </ValidatedField>
            )}
            {showField("is_bulkwaste_generator") && (
              <ShadcnSelect
                label={tOrFallback(
                  "admin.customer_creation.bulk_waste_generator",
                  "Bulk Waste Generator",
                )}
                value={formData.is_bulkwaste_generator ? "true" : "false"}
                onChange={(v: string) =>
                  update("is_bulkwaste_generator", v === "true")
                }
                options={[
                  { value: "true", label: tOrFallback("common.yes", "Yes") },
                  { value: "false", label: tOrFallback("common.no", "No") },
                ]}
                placeholder={tOrFallback(
                  "admin.customer_creation.bulk_waste_generator_placeholder",
                  "Select option",
                )}
                isRequired={false}
              />
            )}
            {!formData.is_without_qr && (
              <div className="col-span-full rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                Bulk waste generator is auto-enabled when Area &gt; 20000 sq.m, water
                consumption &gt; 40000 L/day, or waste collection &gt; 100
                kg/day.
              </div>
            )}
          </FormSection>

          {/* Identification — hidden entirely for Without QR */}
          {!formData.is_without_qr && (
            <FormSection
              index={nextSectionNo()}
              title={
                t("admin.customer_creation.identification") || "Identification"
              }
              hasError={sectionHasError(["id_proof_type", "id_no", "member_count", "family_members"])}
            >
              {showField("id_proof_type") && (
                <ShadcnSelect
                  label={
                    t("admin.customer_creation.id_proof_type") ||
                    "ID Proof Type"
                  }
                  value={formData.id_proof_type}
                  onChange={(v: string) => update("id_proof_type", v)}
                  options={[
                    {
                      value: "AADHAAR",
                      label:
                        t("admin.customer_creation.id_proof_aadhaar") ||
                        "Aadhaar",
                    },
                    {
                      value: "VOTER_ID",
                      label:
                        t("admin.customer_creation.id_proof_voter") ||
                        "Voter ID",
                    },
                    {
                      value: "PAN_CARD",
                      label:
                        t("admin.customer_creation.id_proof_pan") || "PAN Card",
                    },
                    {
                      value: "DL",
                      label:
                        t("admin.customer_creation.id_proof_dl") ||
                        "Driving License",
                    },
                    {
                      value: "PASSPORT",
                      label:
                        t("admin.customer_creation.id_proof_passport") ||
                        "Passport",
                    },
                  ]}
                  placeholder={
                    t("admin.customer_creation.id_proof_placeholder") ||
                    "Select ID proof type"
                  }
                  error={fieldErrors.id_proof_type}
                  isRequired={false}
                />
              )}
              {showField("id_no") && (
                <div className="sm:col-span-2">
                  <FormInput
                    label={t("admin.customer_creation.id_no") || "ID Number"}
                    value={formData.id_no}
                    onChange={(e) => update("id_no", e.target.value)}
                    placeholder="Enter identification number"
                    error={fieldErrors.id_no}
                    isRequired={false}
                  />
                </div>
              )}
              {isResidentialIndividualHouse && showField("member_count") && (
                <FormInput
                  label="Family Member Count"
                  value={formData.member_count}
                  onChange={(e) =>
                    syncFamilyMemberCount(
                      e.target.value.replace(/[^0-9]/g, ""),
                    )
                  }
                  placeholder="e.g., 4"
                  inputMode="numeric"
                  isRequired={false}
                />
              )}
              {isResidentialIndividualHouse &&
                showField("family_members") &&
                (() => {
                  const maxCount = Number.parseInt(
                    formData.member_count || "",
                    10,
                  );
                  const hasMaxCount = !isNaN(maxCount) && maxCount >= 0;
                  const atLimit =
                    hasMaxCount && formData.family_members.length >= maxCount;
                  return (
                    <div className="col-span-full space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                          Family Members ID Proof
                        </span>
                        <button
                          type="button"
                          onClick={addFamilyMember}
                          disabled={atLimit}
                          title={
                            atLimit
                              ? "Reached the Family Member Count limit"
                              : undefined
                          }
                          className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-400"
                        >
                          + Add Member
                        </button>
                      </div>
                      {hasMaxCount && (
                        <p className="text-xs text-gray-500">
                          {formData.family_members.length}/{maxCount} member(s)
                          added — set Family Member Count above to add more
                          rows.
                        </p>
                      )}
                      {formData.family_members.length === 0 && (
                        <p className="text-sm text-gray-500">
                          No family members added.
                        </p>
                      )}
                      {formData.family_members.map((member, index) => (
                        <div
                          key={index}
                          className="grid grid-cols-1 gap-3 rounded-md border border-gray-200 p-3 md:grid-cols-[1fr_1fr_1fr_auto]"
                        >
                          <Input
                            value={member.member_name}
                            onChange={(e) =>
                              updateFamilyMember(
                                index,
                                "member_name",
                                e.target.value,
                              )
                            }
                            placeholder={`Member ${index + 1} name`}
                          />
                          <Select
                            value={member.id_proof_type || undefined}
                            onValueChange={(value) =>
                              updateFamilyMember(index, "id_proof_type", value)
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="ID proof type" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="AADHAAR">Aadhaar</SelectItem>
                              <SelectItem value="VOTER_ID">Voter ID</SelectItem>
                              <SelectItem value="PAN_CARD">PAN Card</SelectItem>
                              <SelectItem value="DL">
                                Driving License
                              </SelectItem>
                              <SelectItem value="PASSPORT">Passport</SelectItem>
                            </SelectContent>
                          </Select>
                          <Input
                            value={member.id_no}
                            onChange={(e) =>
                              updateFamilyMember(index, "id_no", e.target.value)
                            }
                            placeholder="ID number"
                          />
                          <button
                            type="button"
                            onClick={() => removeFamilyMember(index)}
                            className="rounded-md bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })()}
            </FormSection>
          )}

          {showField("is_active") && (
            <FormSection index={nextSectionNo()} title={t("common.status") || "Status"}>
              <ShadcnSelect
                label={t("common.status") || "Status"}
                value={formData.is_active ? "true" : "false"}
                onChange={(v: string) => update("is_active", v === "true")}
                options={[
                  { value: "true", label: t("common.active") || "Active" },
                  { value: "false", label: t("common.inactive") || "Inactive" },
                ]}
                placeholder={t("common.select_status") || "Select status"}
              />
            </FormSection>
          )}

          {/* ACTION BUTTONS — sticky on phones so Save is always reachable */}
          <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
            {!isEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(0)}
                className="rounded-lg sm:mr-auto"
              >
                {t("common.back") || "Back"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => drawerForm.cancel({ companyUniqueId, projectId })}
              className="rounded-lg"
            >
              {t("common.cancel") || "Cancel"}
            </Button>
            <Button type="submit" disabled={isSubmitting} className="rounded-lg">
              {isSubmitting ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
              ) : (
                <Check className="h-4 w-4" aria-hidden />
              )}
              {isSubmitting
                ? t("common.saving") || "Saving..."
                : isEdit
                  ? t("common.update") || "Update"
                  : t("common.save") || "Save"}
            </Button>
          </div>
        </form>
        </ShakeSignalContext.Provider>
    </>
  );

  if (drawerForm.isDrawer) {
    return (
      <>
        {changePassword}
        <FormDrawer
          open={drawerForm.open}
          onOpenChange={(next) => {
            if (!next) drawerForm.cancel({ companyUniqueId, projectId });
          }}
          title={title}
          width="full"
        >
          {formBody}
        </FormDrawer>
      </>
    );
  }

  return (
    <>
      {changePassword}
      <ComponentCard title={title}>{formBody}</ComponentCard>
    </>
  );
}
