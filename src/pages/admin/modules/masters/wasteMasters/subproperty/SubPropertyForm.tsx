import { createCrudRoutePaths } from "@/utils/routePaths";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useLocation} from "react-router-dom";
import Swal from "@/lib/notify";

import ComponentCard from "@/components/common/ComponentCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslation } from "react-i18next";

import { getEncryptedRoute } from "@/utils/routeCache";

import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

import { adminApi } from "@/helpers/admin/registry";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import type { SubPropertyEditorProps, SubPropertyPayload, SubPropertyOptionRecord } from "./types";
import { subPropertySchema } from "@/schemas/masters/wasteMasters/subProperty.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const { encMasters, encSubProperties } = getEncryptedRoute();

const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encMasters, encSubProperties);

const SUB_PROPERTY_FIELDS: Record<string, string[]> = {
  property_id: ["property_id"],
  sub_property_name: ["sub_property_name"],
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

function SubPropertyEditor({
  initialPayload,
  properties,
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
}: SubPropertyEditorProps & {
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
    useFieldVisibility("masters", "sub-properties", SUB_PROPERTY_FIELDS);
  const [subPropertyName, setSubPropertyName] = useState(initialPayload.sub_property_name ?? "");
  const [propertyId, setPropertyId] = useState<string>(String(initialPayload.property_id ?? ""));
  const [pendingPropertyId, setPendingPropertyId] = useState<string>(
    initialPayload.property_id ? String(initialPayload.property_id) : ""
  );
  const [isActive, setIsActive] = useState(initialPayload.is_active);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  // Apply pending property id once the list has loaded and the option exists
  useEffect(() => {
    if (
      pendingPropertyId &&
      properties &&
      properties.length > 0 &&
      properties.some((p) => String(p.unique_id) === pendingPropertyId)
    ) {
      setPropertyId(pendingPropertyId);
      setPendingPropertyId("");
    }
  }, [pendingPropertyId, properties]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = subPropertyName.trim();

    const fieldValues: Record<string, unknown> = {
      sub_property_name: trimmedName,
      property_id: propertyId,
      is_active: isActive,
    };

    const schema = requireWhenVisible(subPropertySchema, showField);
    const validation = parseWithSchema(schema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire({
        icon: "warning",
        title: t("common.warning"),
        text: t("common.all_fields_required"),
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
      sub_property_name: trimmedName,
      property_id: propertyId,
      is_active: isActive,
      company_id: companyUniqueId,
      project_id: projectId,
    };

    await onSubmit(filterPayload(rawPayload, ["company_id", "project_id"]) as SubPropertyPayload);
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.sub_property_form.section_organisation", "Organisation")}
        description={t("admin.sub_property_form.section_organisation_desc", "Company and project this sub-property belongs to")}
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
        title={t("admin.sub_property_form.section_details", "Sub-property details")}
        description={t("admin.sub_property_form.section_details_desc", "Parent property, name and status")}
        columns={2}
        hasError={Boolean(fieldErrors.property_id || fieldErrors.sub_property_name)}
      >
        {showField("property_id") && (
          <ValidatedField
            label={t("admin.nav.property")}
            htmlFor="property"
            required
            error={fieldErrors.property_id || undefined}
            shakeSignal={submitAttempts}
          >
            <Select
              value={propertyId || ""}
              onValueChange={(val) => {
                setPropertyId(val);
                setFieldErrors((prev) => ({ ...prev, property_id: "" }));
              }}
              disabled={isSubmitting}
            >
              <SelectTrigger id="property" className="input-validate w-full">
                <SelectValue
                  placeholder={t("common.select_item_placeholder", {
                    item: t("admin.nav.property"),
                  })}
                />
              </SelectTrigger>

              <SelectContent>
                {properties
                  ?.filter((p) => p.is_active === true)
                  .map((p) => (
                    <SelectItem key={p.unique_id} value={String(p.unique_id)}>
                      {p.property_name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </ValidatedField>
        )}

        {showField("sub_property_name") && (
          <ValidatedField
            label={t("common.item_name", { item: t("admin.nav.sub_property") })}
            htmlFor="subPropertyName"
            required
            error={fieldErrors.sub_property_name || undefined}
            valid={!fieldErrors.sub_property_name && subPropertyName.trim().length > 0}
            shakeSignal={submitAttempts}
          >
            <Input
              id="subPropertyName"
              type="text"
              className="input-validate w-full"
              placeholder={t("common.enter_item_name", {
                item: t("admin.nav.sub_property"),
              })}
              value={subPropertyName}
              onChange={(e) => {
                setSubPropertyName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, sub_property_name: "" }));
              }}
              disabled={isSubmitting}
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

  return (
    <form onSubmit={handleSubmit} noValidate>
      {sections}
      {/* Sticky on phones so Save is always reachable */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
        <FormActions isEdit={isEdit} isSubmitting={isSubmitting} onCancel={onCancel} />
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

const SUB_PROPERTY_DRAWER_FORM_ID = "sub-property-drawer-form";

export type SubPropertyFormProps = {
  /** "page" (default) = the routed new/edit screens; "drawer" = the
   *  slide-over opened from the Sub Property list. */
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

export default function SubPropertyForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: SubPropertyFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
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

  const [subPropertyData, setSubPropertyData] = useState<any>(null);
  const [properties, setProperties] = useState<SubPropertyOptionRecord[]>([]);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const title = isEdit
    ? t("common.edit_item", { item: t("admin.nav.sub_property") })
    : t("common.add_item", { item: t("admin.nav.sub_property") });

  useEffect(() => {
    if (!companyUniqueId || !projectId) {
      setProperties([]);
      return;
    }
    let cancelled = false;
    adminApi.properties.readAll({ params: { company_id: companyUniqueId, project_id: projectId } })
      .then((res: any) => {
        if (cancelled) return;
        setProperties(Array.isArray(res) ? res : (res?.results ?? []));
      })
      .catch((error) => {
        if (cancelled) return;
        Swal.fire(
          t("common.error"),
          extractErrorMessage(error, t("common.fetch_failed")),
          "error"
        );
      });
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId, t]);

  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.subProperties.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setSubPropertyData(res);
        applyCompanyProjectFromRecord(res as unknown as Record<string, unknown>);
      })
      .catch((error) => {
        if (cancelled) return;
        Swal.fire(
          t("common.error"),
          extractErrorMessage(error, t("common.load_failed")),
          "error"
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingRecord(false);
      });
    return () => { cancelled = true; };
  }, [id, isEdit, applyCompanyProjectFromRecord, t]);

  const submitSubProperty = async (payload: SubPropertyPayload) => {
    setIsSubmitting(true);
    try {
      if (isEdit) {
        await adminApi.subProperties.update(id as string, payload);
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1400,
          showConfirmButton: false,
        });
      } else {
        await adminApi.subProperties.create(payload);
        Swal.fire({
          icon: "success",
          title: t("common.added_success"),
          timer: 1400,
          showConfirmButton: false,
        });
      }

      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (error: unknown) {
      const message = extractErrorMessage(error, t("common.save_failed_desc"));
      Swal.fire({
        icon: "error",
        title: t("common.save_failed"),
        text: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const recordLoading = isEdit && loadingRecord && !subPropertyData;

  if (recordLoading && !isDrawer) {
    return (
      <ComponentCard title={title}>
        <div className="p-6 text-sm text-gray-500">{t("common.loading")}</div>
      </ComponentCard>
    );
  }

  const initialPayload: SubPropertyPayload = subPropertyData
    ? {
        sub_property_name: String(subPropertyData.sub_property_name ?? ""),
        property_id: subPropertyData.property_id ?? subPropertyData.property ?? "",
        is_active: Boolean(subPropertyData.is_active),
      }
    : {
        sub_property_name: "",
        property_id: "",
        is_active: true,
      };

  const formKey = isEdit
    ? String(subPropertyData?.unique_id ?? id)
    : `new-sub-property-${companyUniqueId}-${projectId}`;

  const editor = (
      <SubPropertyEditor
        key={formKey}
        initialPayload={initialPayload}
        properties={properties}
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
        onSubmit={submitSubProperty}
        formId={isDrawer ? SUB_PROPERTY_DRAWER_FORM_ID : undefined}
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
            formId={SUB_PROPERTY_DRAWER_FORM_ID}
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
