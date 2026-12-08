import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useLocation} from "react-router-dom";
import Swal from "@/lib/notify";
import { Input } from "@/components/ui/input";
import ComponentCard from "@/components/common/ComponentCard";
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
import { adminApi } from "@/helpers/admin/registry";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import type { PropertyEditorProps, PropertyPayload } from "./types";
import { propertySchema } from "@/schemas/masters/wasteMasters/property.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const { encMasters, encProperties } = getEncryptedRoute();

const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encMasters, encProperties);

const PROPERTY_FIELDS: Record<string, string[]> = {
  property_name: ["property_name"],
  is_active: ["is_active"],
};

const extractErrorMessage = (error: unknown, fallback: string) => {
  const data = (error as { response?: { data?: unknown } }).response?.data;

  if (typeof data === "string") {
    return data;
  }

  if (Array.isArray(data)) {
    return data.join(", ");
  }

  if (data && typeof data === "object") {
    return Object.entries(data as Record<string, unknown>)
      .map(([key, value]) =>
        `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`
      )
      .join("\n");
  }

  return fallback;
};

function PropertyEditor({
  initialPayload,
  isEdit,
  isSubmitting,
  onCancel,
  onSubmit,
  companyUniqueId,
  projectId,
  companies,
  projects,
  isSuperAdmin,
  loggedInCompanyUniqueId,
  onCompanyChange,
  setProjectId,
  formId,
}: PropertyEditorProps & {
  /** Drawer mode: render only the <form> (the drawer around it lives in the
   *  parent, so re-keying this editor doesn't replay the slide-in) and let
   *  the drawer footer submit it via `form={formId}`. */
  formId?: string;
  companyUniqueId: string;
  projectId: string;
  companies: { value: string; label: string }[];
  projects: { value: string; label: string }[];
  isSuperAdmin: boolean;
  loggedInCompanyUniqueId: string;
  onCompanyChange: (val: string) => void;
  setProjectId: (val: string) => void;
}) {
  const { t } = useTranslation();
  const { showField, filterPayload } =
    useFieldVisibility("masters", "properties", PROPERTY_FIELDS);
  const [propertyName, setPropertyName] = useState(initialPayload.property_name ?? "");
  const [isActive, setIsActive] = useState(initialPayload.is_active);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = propertyName.trim();

    const fieldValues: Record<string, unknown> = {
      property_name: trimmedName,
      is_active: isActive,
    };

    const schema = requireWhenVisible(propertySchema, showField);
    const validation = parseWithSchema(schema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire({
        icon: "warning",
        title: t("common.warning"),
        text: t("common.missing_fields"),
        confirmButtonColor: "#3085d6",
      });
      return;
    }
    setFieldErrors({});

    if (!companyUniqueId) {
      Swal.fire(
        "Error",
        !loggedInCompanyUniqueId && !isSuperAdmin
          ? "Company is not mapped to this login. Only super admin can choose a company."
          : "Company is required",
        "error"
      );
      return;
    }

    if (!projectId) {
      Swal.fire("Error", "Project is required", "error");
      return;
    }

    const rawPayload = {
      property_name: trimmedName,
      is_active: isActive,
      company_id: companyUniqueId,
      project_id: projectId,
    };

    await onSubmit(filterPayload(rawPayload, ["company_id", "project_id"]) as PropertyPayload);
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.property_form.section_organisation", "Organisation")}
        description={t("admin.property_form.section_organisation_desc", "Company and project this property belongs to")}
        columns={2}
      >
        <ValidatedField label="Company" required>
          <Select
            value={companyUniqueId}
            onValueChange={onCompanyChange}
            disabled={
              Boolean(loggedInCompanyUniqueId) ||
              (!isSuperAdmin && !loggedInCompanyUniqueId) ||
              companies.length === 0
            }
          >
            <SelectTrigger>
              <SelectValue
                placeholder={
                  loggedInCompanyUniqueId
                    ? "Company from logged-in profile"
                    : isSuperAdmin
                      ? "Select Company"
                      : "Only super admin can select company"
                }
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
          {!loggedInCompanyUniqueId && !isSuperAdmin && (
            <p className="mt-1 text-xs text-red-500">
              Company is not mapped to this login. Only super admin can view all companies.
            </p>
          )}
          {isSuperAdmin && !loggedInCompanyUniqueId && companies.length === 0 && (
            <p className="mt-1 text-xs text-red-500">No companies found.</p>
          )}
        </ValidatedField>

        <ValidatedField label="Project" required>
          <Select
            value={projectId}
            onValueChange={setProjectId}
            disabled={!companyUniqueId || projects.length === 0}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select Project" />
            </SelectTrigger>
            <SelectContent>
              {projects.map((project) => (
                <SelectItem key={project.value} value={project.value}>
                  {project.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {companyUniqueId && projects.length === 0 && (
            <p className="mt-1 text-xs text-red-500">
              No projects found for this company.
            </p>
          )}
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.property_form.section_details", "Property details")}
        description={t("admin.property_form.section_details_desc", "Name and status")}
        columns={2}
        hasError={Boolean(fieldErrors.property_name)}
      >
        {showField("property_name") && (
          <ValidatedField
            label={t("common.item_name", { item: t("admin.nav.property") })}
            htmlFor="propertyName"
            required
            error={fieldErrors.property_name || undefined}
            valid={!fieldErrors.property_name && propertyName.trim().length > 0}
            shakeSignal={submitAttempts}
          >
            <Input
              id="propertyName"
              type="text"
              value={propertyName}
              onChange={(e) => {
                setPropertyName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, property_name: "" }));
              }}
              placeholder={t("common.enter_item_name", {
                item: t("admin.nav.property"),
              })}
              className="input-validate w-full"
              disabled={isSubmitting}
              required
            />
          </ValidatedField>
        )}

        {showField("is_active") && (
          <ValidatedField label={t("common.status")} htmlFor="isActive" required>
            <Select
              value={isActive ? "true" : "false"}
              onValueChange={(val) => setIsActive(val === "true")}
              disabled={isSubmitting}
            >
              <SelectTrigger id="isActive" className="input-validate w-full">
                <SelectValue placeholder={t("common.select_status")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="true">{t("common.active")}</SelectItem>
                <SelectItem value="false">{t("common.inactive")}</SelectItem>
              </SelectContent>
            </Select>
          </ValidatedField>
        )}
      </FormSection>
    </div>
  );

  if (formId) {
    return (
      <form id={formId} onSubmit={handleSubmit} noValidate>
        {sections}
      </form>
    );
  }

  const actions = (
    <FormActions isEdit={isEdit} isSubmitting={isSubmitting} onCancel={onCancel} />
  );

  return (
    <form onSubmit={handleSubmit} noValidate>
      {sections}
      {/* Sticky on phones so Save is always reachable */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
        {actions}
      </div>
    </form>
  );
}

/** Cancel (outline) + Save (primary, spinner while saving). `formId` makes
 *  Save submit a form rendered elsewhere (the drawer body). */
function FormActions({
  isEdit,
  isSubmitting,
  onCancel,
  formId,
}: {
  isEdit: boolean;
  isSubmitting: boolean;
  onCancel: () => void;
  formId?: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Button type="button" variant="outline" onClick={onCancel} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" form={formId} disabled={isSubmitting} className="rounded-lg">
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
}

const PROPERTY_DRAWER_FORM_ID = "property-drawer-form";

export type PropertyFormProps = {
  /** "page" (default) = the routed new/edit screens; "drawer" = the
   *  slide-over opened from the Property list. */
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

function PropertyForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: PropertyFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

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

  const [recordData, setRecordData] = useState<any>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.properties.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setRecordData(res);
        setLoadingRecord(false);
        applyCompanyProjectFromRecord(res as unknown as Record<string, unknown>);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire(
          t("common.error"),
          extractErrorMessage(err, t("common.load_failed")),
          "error"
        );
      });
    return () => { cancelled = true; };
  }, [id, isEdit, applyCompanyProjectFromRecord]);

  const title = isEdit
    ? t("common.edit_item", { item: t("admin.nav.property") })
    : t("common.add_item", { item: t("admin.nav.property") });

  const submitProperty = async (payload: PropertyPayload) => {
    setIsSubmitting(true);
    try {
      if (isEdit) {
        await adminApi.properties.update(id as string, payload);
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        await adminApi.properties.create(payload);
        Swal.fire({
          icon: "success",
          title: t("common.added_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      }

      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (error) {
      Swal.fire({
        icon: "error",
        title: t("common.save_failed"),
        text: extractErrorMessage(error, t("common.save_failed_desc")),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const recordLoading = isEdit && loadingRecord && !recordData;

  if (recordLoading && !isDrawer) {
    return (
      <ComponentCard title={title}>
        <div className="p-6 text-sm text-gray-500">{t("common.loading")}</div>
      </ComponentCard>
    );
  }

  const initialPayload: PropertyPayload = recordData
    ? {
        property_name: String(recordData.property_name ?? ""),
        is_active: Boolean(recordData.is_active),
      }
    : {
        property_name: "",
        is_active: true,
      };

  const formKey = isEdit
    ? String(recordData?.unique_id ?? id)
    : "new-property";

  const editor = (
      <PropertyEditor
        key={formKey}
        initialPayload={initialPayload}
        isEdit={isEdit}
        isSubmitting={isSubmitting}
        companyUniqueId={companyUniqueId}
        projectId={projectId}
        companies={companies}
        projects={projects}
        isSuperAdmin={isSuperAdmin}
        loggedInCompanyUniqueId={loggedInCompanyUniqueId}
        onCompanyChange={onCompanyChange}
        setProjectId={setProjectId}
        onCancel={closeForm}
        onSubmit={submitProperty}
        formId={isDrawer ? PROPERTY_DRAWER_FORM_ID : undefined}
      />
  );

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.ward_form.drawer_desc")}
        width="md"
        footer={
          <FormActions
            isEdit={isEdit}
            isSubmitting={isSubmitting || recordLoading}
            onCancel={closeForm}
            formId={PROPERTY_DRAWER_FORM_ID}
          />
        }
      >
        {recordLoading ? (
          <div className="p-6 text-sm text-gray-500">{t("common.loading")}</div>
        ) : (
          editor
        )}
      </FormDrawer>
    );
  }

  return <ComponentCard title={title}>{editor}</ComponentCard>;
}

export default PropertyForm;
