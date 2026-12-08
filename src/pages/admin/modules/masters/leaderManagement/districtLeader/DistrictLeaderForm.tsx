import type { DistrictLeaderOption } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import Swal from "@/lib/notify";

import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import Select from "@/components/form/Select";
import PasswordInput from "@/components/form/input/PasswordInput";
import { getEncryptedRoute } from "@/utils/routeCache";
import { districtLeaderApi, districtApi } from "@/helpers/admin";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { buildDistrictLeaderSchema } from "@/schemas/masters/leaderManagement/districtLeader.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { Button } from "@/components/ui/button";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";

const initialForm = {
  username: "",
  password: "",
  leader_name: "",
  district_id: "",
  email: "",
  is_active: "1",
};

const activeOptions = [
  { value: "1", label: "Active" },
  { value: "0", label: "Inactive" },
];

export type DistrictLeaderFormProps = {
  /** "page" (default) = the routed new/edit screens; "drawer" = the
   *  slide-over opened from the District Leader list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (kept mounted for the close animation). */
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

export default function DistrictLeaderForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: DistrictLeaderFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const params = useParams<{ id?: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  // Memoised so the selection hook sees stable initial values.
  const routeState = useMemo(
    () =>
      isDrawer
        ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
        : pageRouteState,
    [isDrawer, initialCompanyId, initialProjectId, pageRouteState],
  );

  const { encMasters, encDistrictLeaders } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encMasters, encDistrictLeaders);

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

  const [formData, setFormData] = useState(initialForm);
  const [districtOptions, setDistrictOptions] = useState<DistrictLeaderOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [pendingDistrictId, setPendingDistrictId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;

    districtApi
      .readAll(Object.keys(params).length ? { params } : undefined)
      .then((res: any) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setDistrictOptions(
          list
            .filter((item: any) => item?.is_active !== false && item?.is_deleted !== true)
            .map((item: any) => ({ value: String(item.unique_id ?? ""), label: item.name ?? item.unique_id }))
        );
      })
      .catch(() => setDistrictOptions([]));
  }, [companyUniqueId, projectId]);

  useEffect(() => {
    if (!pendingDistrictId || districtOptions.length === 0) return;
    const match = districtOptions.find((o) => o.value === pendingDistrictId);
    if (match) {
      setFormData((prev) => ({ ...prev, district_id: pendingDistrictId }));
      setPendingDistrictId(null);
    }
  }, [pendingDistrictId, districtOptions]);

  useEffect(() => {
    if (!isEdit || !id) return;
    setFetching(true);
    districtLeaderApi.read(id)
      .then((record: any) => {
        setFormData({
          username: record.username ?? "",
          password: "",
          leader_name: record.leader_name ?? "",
          district_id: "",
          email: record.email ?? "",
          is_active: (record.is_active ?? record.active_status) ? "1" : "0",
        });

        if (record.district_id) {
          setPendingDistrictId(String(record.district_id));
        }

        applyCompanyProjectFromRecord(record as unknown as Record<string, unknown>);
      })
      .catch(() => Swal.fire("Error", "Failed to load district leader details.", "error"))
      .finally(() => setFetching(false));
  }, [id, isEdit, applyCompanyProjectFromRecord]);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { id: fieldId, value } = e.target;
    setFormData((prev) => ({ ...prev, [fieldId]: value }));
    setFieldErrors((prev) => (prev[fieldId] ? { ...prev, [fieldId]: "" } : prev));
  };

  const handleSelectChange = (field: keyof typeof initialForm, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: "" } : prev));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!companyUniqueId) {
      Swal.fire(
        "Error",
        !loggedInCompanyUniqueId && !isSuperAdmin
          ? "Company is not mapped to this login. Only super admin can choose a company."
          : "Company is required.",
        "error"
      );
      return;
    }

    if (!projectId) {
      Swal.fire("Error", "Project is required.", "error");
      return;
    }

    const schema = buildDistrictLeaderSchema(isEdit);
    const validation = parseWithSchema(schema, formData);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      const firstError = Object.values(validation.errors)[0];
      Swal.fire("Validation", firstError ?? "Please fill in all required fields.", "warning");
      return;
    }
    setFieldErrors({});

    setSubmitting(true);

    const payload: Record<string, unknown> = {
      username: formData.username.trim(),
      leader_name: formData.leader_name.trim() || null,
      district_id: formData.district_id,
      email: formData.email.trim() || null,
      is_active: formData.is_active === "1",
      company_id: companyUniqueId,
      project_id: projectId,
    };

    if (formData.password.trim()) {
      payload.password = formData.password.trim();
    }

    try {
      if (isEdit && id) {
        await districtLeaderApi.update(id, payload);
        Swal.fire("Success", "District leader updated successfully.", "success");
      } else {
        await districtLeaderApi.create(payload);
        Swal.fire("Success", "District leader created successfully.", "success");
      }
      if (onSaved) onSaved();
      else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (error: any) {
      const errData = error?.response?.data;
      const message =
        typeof errData === "string"
          ? errData
          : errData?.errors
            ? Object.entries(errData.errors as Record<string, string[]>)
                .map(([k, v]) => `${k}: ${(v as string[]).join(", ")}`)
                .join("\n")
            : errData?.detail ?? "Failed to save. Please try again.";

      Swal.fire("Save Failed", message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const companyOptions = companies.map((c) => ({ value: c.value, label: c.label }));
  const projectOptions = projects.map((p) => ({ value: p.value, label: p.label }));

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.district_leader_form.section_organisation", "Organisation")}
        description={t("admin.district_leader_form.section_organisation_desc", "Company, project and the district this leader covers")}
        columns={2}
        hasError={Boolean(fieldErrors.district_id)}
      >
        <ValidatedField label="Company" htmlFor="company_id" required>
          <Select
            id="company_id"
            value={companyUniqueId}
            onChange={(value) => {
              onCompanyChange(value);
              setFormData((prev) => ({ ...prev, district_id: "" }));
            }}
            options={companyOptions}
            placeholder={
              loggedInCompanyUniqueId
                ? "Company from logged-in profile"
                : isSuperAdmin
                  ? "Select Company"
                  : "Only super admin can select company"
            }
            disabled={
              Boolean(loggedInCompanyUniqueId) ||
              (!isSuperAdmin && !loggedInCompanyUniqueId) ||
              companies.length === 0 ||
              fetching
            }
          />
          {!loggedInCompanyUniqueId && !isSuperAdmin && (
            <p className="mt-1 text-xs text-red-500">
              Company is not mapped to this login.
            </p>
          )}
        </ValidatedField>

        <ValidatedField label="Project" htmlFor="project_id" required>
          <Select
            id="project_id"
            value={projectId}
            onChange={(value) => {
              setProjectId(value);
              setFormData((prev) => ({ ...prev, district_id: "" }));
            }}
            options={projectOptions}
            placeholder="Select Project"
            disabled={(!companyUniqueId && !isSuperAdmin) || projects.length === 0 || fetching}
          />
        </ValidatedField>

        <ValidatedField
          label="District"
          htmlFor="district_id"
          required
          error={fieldErrors.district_id || undefined}
          shakeSignal={submitAttempts}
        >
          <Select
            id="district_id"
            value={formData.district_id}
            onChange={(value) => handleSelectChange("district_id", value)}
            options={districtOptions}
            placeholder="Select District"
            disabled={!companyUniqueId || !projectId || districtOptions.length === 0 || fetching}
          />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.district_leader_form.section_login", "Leader & login")}
        description={t("admin.district_leader_form.section_login_desc", "Name, contact, login credentials and status")}
        columns={2}
        hasError={Boolean(fieldErrors.username || fieldErrors.email || fieldErrors.password)}
      >
        <ValidatedField
          label="Username"
          htmlFor="username"
          required
          error={fieldErrors.username || undefined}
          shakeSignal={submitAttempts}
        >
          <Input id="username" value={formData.username} onChange={handleInputChange} placeholder="Enter username" />
        </ValidatedField>

        <ValidatedField label="Leader Name" htmlFor="leader_name">
          <Input id="leader_name" value={formData.leader_name} onChange={handleInputChange} placeholder="Enter district leader name" />
        </ValidatedField>

        <ValidatedField
          label="Email"
          htmlFor="email"
          error={fieldErrors.email || undefined}
          shakeSignal={submitAttempts}
        >
          <Input id="email" value={formData.email} onChange={handleInputChange} placeholder="Enter email" />
        </ValidatedField>

        <ValidatedField
          label={isEdit ? "Password (leave blank to keep current)" : "Password"}
          htmlFor="password"
          required={!isEdit}
          error={fieldErrors.password || undefined}
          shakeSignal={submitAttempts}
        >
          <PasswordInput id="password" value={formData.password} onChange={handleInputChange} placeholder="Enter password" />
        </ValidatedField>

        <ValidatedField label="Status" htmlFor="is_active">
          <Select
            id="is_active"
            value={formData.is_active}
            onChange={(value) => handleSelectChange("is_active", value)}
            options={activeOptions}
            placeholder="Select status"
            disabled={fetching}
          />
        </ValidatedField>
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        Cancel
      </Button>
      <Button type="submit" disabled={submitting} className="rounded-lg">
        {submitting ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {isEdit ? "Update" : "Create"}
      </Button>
    </>
  );

  const title = isEdit ? "Edit District Leader" : "Add District Leader";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description="Create and maintain district leader login credentials."
        width="lg"
        onSubmit={handleSubmit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <div className="p-3">
      <ComponentCard
        title={title}
        desc="Create and maintain district leader login credentials."
      >
        <form onSubmit={handleSubmit} noValidate>
          {sections}
          {/* Sticky on phones so Save is always reachable */}
          <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
            {actions}
          </div>
        </form>
      </ComponentCard>
    </div>
  );
}
