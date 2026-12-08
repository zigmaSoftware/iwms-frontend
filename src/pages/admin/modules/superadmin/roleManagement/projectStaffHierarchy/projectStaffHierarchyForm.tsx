import type { ProjectOption, StaffUserTypeOption } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getEncryptedRoute } from "@/utils/routeCache";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { projectApi, projectStaffHierarchyApi, staffUserTypeApi } from "@/helpers/admin";
import ComponentCard from "@/components/common/ComponentCard";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const { encAdmins, encProjectStaffHierarchy } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(
  encAdmins,
  encProjectStaffHierarchy,
);

const toList = <T,>(value: unknown): T[] => {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.results)) return record.results as T[];
    if (Array.isArray(record.data)) return record.data as T[];
  }
  return [];
};

const normalizeIdValue = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return normalizeIdValue(record.unique_id ?? record.id ?? record.value);
  }
  return String(value).trim();
};

export type ProjectStaffHierarchyFormProps = {
  /** "page" (default) = routed /new and /:id/edit; "drawer" = slide-over from the list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stays mounted so it can animate out). */
  open?: boolean;
  /** Drawer only: record to edit; omit to add. */
  recordId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function ProjectStaffHierarchyForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: ProjectStaffHierarchyFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [staffUserTypes, setStaffUserTypes] = useState<StaffUserTypeOption[]>([]);

  const [projectId, setProjectId] = useState("");
  const [staffUserTypeId, setStaffUserTypeId] = useState("");
  const [reportsToId, setReportsToId] = useState("");
  const [level, setLevel] = useState("1");
  const [escalationEnabled, setEscalationEnabled] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const [pageReady, setPageReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ project_id?: string; staffusertype_id?: string }>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      projectApi.readAll(),
      staffUserTypeApi.readAll(),
      isEdit && id ? projectStaffHierarchyApi.read(id) : Promise.resolve(null),
    ])
      .then(([projectsRes, staffUserTypesRes, record]: any) => {
        if (cancelled) return;

        setProjects(toList<ProjectOption>(projectsRes));
        setStaffUserTypes(toList<StaffUserTypeOption>(staffUserTypesRes));

        if (record) {
          setProjectId(normalizeIdValue(record.project_id));
          setStaffUserTypeId(normalizeIdValue(record.staffusertype_id));
          setReportsToId(normalizeIdValue(record.reports_to_staffusertype_id));
          setLevel(String(record.level ?? "1"));
          setEscalationEnabled(record.escalation_enabled !== false);
          setIsActive(Boolean(record.is_active));
        }
      })
      .catch(() => {
        if (!cancelled) {
          Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
        }
      })
      .finally(() => {
        if (!cancelled) setPageReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [id, isEdit]); // eslint-disable-line react-hooks/exhaustive-deps

  const reportsToOptions = staffUserTypes.filter(
    (type) => type.unique_id !== staffUserTypeId,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!projectId || !staffUserTypeId) {
      const required = t("admin.project_staff_hierarchy.field_required", "This field is required");
      setFieldErrors({
        project_id: projectId ? undefined : required,
        staffusertype_id: staffUserTypeId ? undefined : required,
      });
      setSubmitAttempts((count) => count + 1);
      Swal.fire(t("common.error"), t("common.all_fields_required"), "error");
      return;
    }
    setFieldErrors({});

    const payload = {
      project_id: projectId,
      staffusertype_id: staffUserTypeId,
      reports_to_staffusertype_id: reportsToId || null,
      level: Number(level) || 1,
      escalation_enabled: escalationEnabled,
      is_active: isActive,
    };

    setIsSubmitting(true);
    try {
      if (isEdit) {
        await projectStaffHierarchyApi.update(id as string, payload);
      } else {
        await projectStaffHierarchyApi.create(payload);
      }

      Swal.fire(
        t("common.success"),
        isEdit ? t("common.updated_success") : t("common.added_success"),
        "success",
      );
      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (error: any) {
      const data = error?.response?.data;
      const message =
        data?.non_field_errors?.[0] ??
        data?.staffusertype_id?.[0] ??
        data?.reports_to_staffusertype_id?.[0] ??
        data?.project_id?.[0] ??
        (typeof data === "string" ? data : t("common.invalid_data"));
      Swal.fire(t("common.error"), message, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // The routed page renders nothing until ready (as before); the drawer opens
  // straight away and shows a loading line instead.
  if (!pageReady && !isDrawer) return null;

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH);
  };

  const sections = !pageReady ? (
    <div className="p-2 text-sm text-gray-500">{t("common.loading")}</div>
  ) : (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.project_staff_hierarchy.section_chain", "Reporting chain")}
        description={t("admin.project_staff_hierarchy.section_chain_desc", "Project, role, who it reports to and its level")}
        columns={2}
        hasError={Boolean(fieldErrors.project_id || fieldErrors.staffusertype_id)}
      >
        <ValidatedField
          label={t("admin.nav.project")}
          required
          error={fieldErrors.project_id}
          shakeSignal={submitAttempts}
        >
          <Select
            value={projectId}
            onValueChange={(val) => {
              setProjectId(val);
              setFieldErrors((prev) => ({ ...prev, project_id: undefined }));
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue
                placeholder={t("common.select_item_placeholder", {
                  item: t("admin.nav.project"),
                })}
              />
            </SelectTrigger>
            <SelectContent>
              {projects.map((project) => (
                <SelectItem key={project.unique_id} value={project.unique_id}>
                  {project.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ValidatedField>

        {/* STAFF USER TYPE (FROM) */}
        <ValidatedField
          label={t("admin.nav.staff_user_type")}
          required
          error={fieldErrors.staffusertype_id}
          shakeSignal={submitAttempts}
        >
          <Select
            value={staffUserTypeId}
            onValueChange={(val) => {
              setStaffUserTypeId(val);
              if (val === reportsToId) setReportsToId("");
              setFieldErrors((prev) => ({ ...prev, staffusertype_id: undefined }));
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue
                placeholder={t("common.select_item_placeholder", {
                  item: t("admin.nav.staff_user_type"),
                })}
              />
            </SelectTrigger>
            <SelectContent>
              {staffUserTypes.map((type) => (
                <SelectItem key={type.unique_id} value={type.unique_id}>
                  {type.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ValidatedField>

        <ValidatedField label={t("admin.project_staff_hierarchy.reports_to")}>
          <Select
            value={reportsToId || "__none__"}
            onValueChange={(val) => setReportsToId(val === "__none__" ? "" : val)}
          >
            <SelectTrigger className="w-full">
              <SelectValue
                placeholder={t("common.select_item_placeholder", {
                  item: t("admin.project_staff_hierarchy.reports_to"),
                })}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                {t("admin.project_staff_hierarchy.top_of_chain")}
              </SelectItem>
              {reportsToOptions.map((type) => (
                <SelectItem key={type.unique_id} value={type.unique_id}>
                  {type.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ValidatedField>

        <ValidatedField label={t("admin.project_staff_hierarchy.level")} required>
          <Input
            type="number"
            min={1}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.project_staff_hierarchy.section_settings", "Escalation & status")}
        description={t("admin.project_staff_hierarchy.section_settings_desc", "Whether this level takes part in complaint escalation")}
        columns={2}
      >
        {/* COMPLAINT ESCALATION — off for field roles (Driver, Operator):
            complaints start at the next enabled level and escalate past
            this one. Only enabled levels show on the SLA rule screen. */}
        <ValidatedField label={t("admin.project_staff_hierarchy.escalation")}>
          <Select
            value={escalationEnabled ? "true" : "false"}
            onValueChange={(v) => setEscalationEnabled(v === "true")}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{t("admin.project_staff_hierarchy.escalation_yes")}</SelectItem>
              <SelectItem value="false">{t("admin.project_staff_hierarchy.escalation_no")}</SelectItem>
            </SelectContent>
          </Select>
        </ValidatedField>

        <ValidatedField label={t("common.status")} required>
          <Select value={isActive ? "true" : "false"} onValueChange={(v) => setIsActive(v === "true")}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{t("common.active")}</SelectItem>
              <SelectItem value="false">{t("common.inactive")}</SelectItem>
            </SelectContent>
          </Select>
        </ValidatedField>
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={isSubmitting || !pageReady} className="rounded-lg">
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
    ? t("common.edit_item", { item: t("admin.nav.project_staff_hierarchy") })
    : t("common.add_item", { item: t("admin.nav.project_staff_hierarchy") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.project_staff_hierarchy.drawer_desc", "Required fields are marked *.")}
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
