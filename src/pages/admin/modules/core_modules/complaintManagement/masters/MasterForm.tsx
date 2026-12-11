/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import {
  complaintCategoryApi,
  complaintPriorityApi,
  complaintSourceApi,
  complaintSubcategoryApi,
} from "@/features/complaintTicketing/api";
import { departmentApi, projectStaffHierarchyApi } from "@/helpers/admin";
import { asArray, errorText, idOf } from "../utils";
import { buildComplaintMasterSchema } from "@/schemas/core_modules/complaintManagement/complaintMaster.schema";
import { toSwalMessage } from "@/lib/zodErrors";
import { capitalize } from "@/utils/capitalize";
import { MASTER_CONFIG, type MasterKind } from "./masterConfig";
import { FormSelect } from "@/components/common/FormSelect";
import { CompanyProjectFields } from "@/components/common/CompanyProjectFields";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import type { ComplaintSlaEscalationLevel } from "@/features/complaintTicketing/types";
import type { ProjectStaffHierarchyRow } from "@/pages/admin/modules/superadmin/roleManagement/projectStaffHierarchy/types";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

type Props = {
  kind: MasterKind;
  /**
   * Module segment the Cancel/after-save redirect returns to. Defaults to
   * `complaint-ticket`; the SUPER ADMIN Complaint Types screen passes
   * `complaint-masters` so saving returns to that screen's tab rather than
   * the Desk's view-only list.
   */
  moduleSegment?: string;
  /** "page" (default) = the routed Add/Edit screens; "drawer" = the
   *  slide-over opened from a list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stays mounted so the close
   *  animation can play). */
  open?: boolean;
  /** Drawer only: the record to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: preselected category for a new subcategory (replaces the
   *  page route's `?category=` param). */
  initialCategoryId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

const emptyForm = {
  code: "",
  name: "",
  description: "",
  category_id: "",
  module_id: "",
  priority_id: "",
  subcategory_id: "",
  source_id: "",
  default_priority_id: "",
  default_department_id: "",
  requires_location: true,
  requires_media: false,
  requires_address_change_detail: false,
  is_sensitive: false,
  is_final: false,
  allow_reopen: false,
  working_hours_only: false,
  is_active: true,
};

export default function MasterForm({
  kind,
  moduleSegment,
  variant = "page",
  open = true,
  recordId,
  initialCategoryId,
  onCancel,
  onSaved,
}: Props) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  // Which kinds carry company/project (migrations 0002 and 0003). Priority,
  // status, source, language and module stay global — they are code-keyed
  // vocabularies the routing and SLA resolvers look up by code.
  const isScoped =
    kind === "category" || kind === "subcategory" || kind === "slaRule";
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
  } = useCompanyProjectSelection({ isEdit: Boolean(id) });
  const routes = getEncryptedRoute();
  const config = MASTER_CONFIG[kind];
  const routeBase = moduleSegment ?? routes.encComplaintTicket;
  const { listPath } = createCrudRoutePaths(routeBase, routes[config.routeKey]);
  const [searchParams] = useSearchParams();
  // A subcategory created via the merged Categories & Subcategories screen's
  // "Add Subcategory" button (which links here with `?category=<id>`) should
  // return there with that category still selected, not to the standalone
  // Subcategories list.
  const prefillCategoryId =
    kind === "subcategory"
      ? isDrawer
        ? (initialCategoryId ?? null)
        : searchParams.get("category")
      : null;
  const returnPath = prefillCategoryId
    ? `${createCrudRoutePaths(routeBase, routes.encComplaintCategories).listPath}?selected=${prefillCategoryId}`
    : listPath;
  // The merged Categories & Subcategories screen links "Add Subcategory" here
  // with `?category=<id>` so the driver doesn't have to re-pick the category
  // they were already looking at. Only applies to a fresh subcategory (an
  // edit load below overwrites `category` with the record's own value).
  const [form, setForm] = useState(() =>
    kind === "subcategory" && prefillCategoryId
      ? { ...emptyForm, category_id: prefillCategoryId }
      : emptyForm,
  );
  const [categories, setCategories] = useState<any[]>([]);
  const [modules, setModules] = useState<any[]>([]);
  const [priorities, setPriorities] = useState<any[]>([]);
  const [subcategories, setSubcategories] = useState<any[]>([]);
  const [sources, setSources] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  // Per-hierarchy-level resolve windows for the SLA rule. One row per
  // escalation-enabled level of the selected project's ProjectStaffHierarchy
  // — level/role are read-only, and which levels take part (e.g. Driver/
  // Operator switched off) is set on the hierarchy itself, not here.
  // resolve_within_minutes is kept as a string so an in-progress "" doesn't
  // get coerced to 0 while typing.
  const [escalationLevels, setEscalationLevels] = useState<
    { level: number; staffusertype_name: string; resolve_within_minutes: string }[]
  >([]);
  const [hierarchyRows, setHierarchyRows] = useState<ProjectStaffHierarchyRow[]>([]);
  // resolve-minutes values loaded from an existing record, keyed by level —
  // merged onto the hierarchy-derived rows once the hierarchy loads.
  const [savedEscalationLevels, setSavedEscalationLevels] = useState<Record<number, string>>({});

  const api = useMemo(() => config.api(), [config]);

  // Categories/subcategories are company+project scoped, but a superadmin's
  // list calls return every tenant's rows — offer only the selected
  // company/project's, or an SLA rule can point at a subcategory no ticket
  // in its project can ever carry (and so never match).
  const inSelectedScope = useCallback(
    (item: any) =>
      (!companyUniqueId || idOf(item.company_id) === companyUniqueId) &&
      (!projectId || idOf(item.project_id) === projectId),
    [companyUniqueId, projectId],
  );
  const scopedCategories = useMemo(
    () => categories.filter(inSelectedScope),
    [categories, inSelectedScope],
  );
  const scopedSubcategories = useMemo(
    () => subcategories.filter(inSelectedScope),
    [subcategories, inSelectedScope],
  );

  useEffect(() => {
    MASTER_CONFIG.module.api().readAll().then((res) => setModules(asArray(res))).catch(() => {});
    complaintCategoryApi.readAll().then((res) => setCategories(asArray(res))).catch(() => {});
    complaintPriorityApi.readAll().then((res) => setPriorities(asArray(res))).catch(() => {});
    complaintSubcategoryApi.readAll().then((res) => setSubcategories(asArray(res))).catch(() => {});
    complaintSourceApi.readAll().then((res) => setSources(asArray(res))).catch(() => {});
    // Default Department picker only matters for the Category form, but it's
    // cheap enough to preload alongside everything else above.
    departmentApi.readAll().then((res) => setDepartments(asArray(res))).catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    api.read(id).then((record: any) => {
      // Show the tenancy the row actually has, not the logged-in default —
      // otherwise editing a row would silently move it to another project.
      if (isScoped) applyCompanyProjectFromRecord(record);
      setForm({
        code: record.module_code ?? record.category_code ?? record.subcategory_code ?? record.priority_code ?? record.status_code ?? record.source_code ?? "",
        name: record.module_name ?? record.category_name ?? record.subcategory_name ?? record.priority_name ?? record.status_name ?? record.source_name ?? "",
        description: record.description ?? "",
        category_id: idOf(record.category_id),
        module_id: idOf(record.module_id),
        priority_id: idOf(record.priority_id),
        subcategory_id: idOf(record.subcategory_id),
        source_id: idOf(record.source_id),
        default_priority_id: idOf(record.default_priority_id),
        default_department_id: idOf(record.default_department_id),
        requires_location: record.requires_location ?? true,
        requires_media: Boolean(record.requires_media),
        requires_address_change_detail: Boolean(record.requires_address_change_detail),
        is_sensitive: Boolean(record.is_sensitive),
        is_final: Boolean(record.is_final),
        allow_reopen: Boolean(record.allow_reopen),
        working_hours_only: Boolean(record.working_hours_only),
        is_active: record.is_active !== false,
      });
      if (kind === "slaRule") {
        const saved = (record.escalation_levels ?? []) as ComplaintSlaEscalationLevel[];
        setSavedEscalationLevels(
          Object.fromEntries(saved.map((row) => [row.level, String(row.resolve_within_minutes ?? "")])),
        );
      }
    }).catch((err) => Swal.fire("Error", errorText(err, "Unable to load record"), "error"));
  }, [api, id, isScoped, applyCompanyProjectFromRecord, kind]);

  // The SLA rule's escalation-level rows are driven entirely by the selected
  // project's staff hierarchy — one row per escalation-enabled level,
  // role/level read-only. Re-derive the rows whenever the project or the loaded
  // hierarchy changes, carrying over any resolve-minutes value already typed
  // or previously saved for that level.
  useEffect(() => {
    if (kind !== "slaRule" || !projectId) {
      setHierarchyRows([]);
      return;
    }
    let cancelled = false;
    projectStaffHierarchyApi
      .readAll({ params: { project: projectId } })
      .then((res: any) => {
        if (cancelled) return;
        setHierarchyRows(asArray<ProjectStaffHierarchyRow>(res));
      })
      .catch(() => {
        if (!cancelled) setHierarchyRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, projectId]);

  useEffect(() => {
    if (kind !== "slaRule") return;
    setEscalationLevels((prev) => {
      const prevByLevel = Object.fromEntries(prev.map((row) => [row.level, row]));
      return hierarchyRows
        .filter((row) => row.escalation_enabled !== false && row.is_active !== false)
        .sort((a, b) => a.level - b.level)
        .map((row) => ({
          level: row.level,
          staffusertype_name: row.staffusertype_name || "-",
          resolve_within_minutes:
            prevByLevel[row.level]?.resolve_within_minutes ?? savedEscalationLevels[row.level] ?? "",
        }));
    });
    // Only re-derive when the hierarchy itself changes (project switch or
    // initial load) — not on every keystroke, which already updates
    // `escalationLevels` directly via `setEscalationLevelMinutes`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, hierarchyRows, savedEscalationLevels]);

  const setEscalationLevelMinutes = (index: number, value: string) =>
    setEscalationLevels((prev) =>
      prev.map((row, i) => (i === index ? { ...row, resolve_within_minutes: value } : row)),
    );

  const setValue = (key: keyof typeof emptyForm, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = buildComplaintMasterSchema(kind).safeParse(form);
    if (!result.success) {
      const errors: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join(".") || "form";
        if (!errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire("Invalid fields", toSwalMessage(result.error), "warning");
      return;
    }
    setFieldErrors({});

    const common = { is_active: form.is_active };
    const payload: Record<string, unknown> =
      kind === "module"
        ? {
            ...common,
            module_code: form.code.trim().toUpperCase(),
            module_name: form.name.trim(),
            description: form.description,
          }
        : kind === "category"
        ? {
            ...common,
            category_code: form.code.trim().toUpperCase(),
            category_name: form.name.trim(),
            module_id: form.module_id || null,
            description: form.description,
            default_priority_id: form.default_priority_id || null,
            default_department_id: form.default_department_id || null,
            requires_location: form.requires_location,
            requires_media: form.requires_media,
            requires_address_change_detail: form.requires_address_change_detail,
            is_sensitive: form.is_sensitive,
          }
        : kind === "subcategory"
          ? {
              ...common,
              category_id: form.category_id,
              subcategory_code: form.code.trim().toUpperCase(),
              subcategory_name: form.name.trim(),
              default_priority_id: form.default_priority_id || null,
            }
          : kind === "priority"
            ? { ...common, priority_code: form.code.trim().toUpperCase(), priority_name: form.name.trim(), description: form.description }
            : kind === "status"
              ? { ...common, status_code: form.code.trim().toUpperCase(), status_name: form.name.trim(), is_final: form.is_final, allow_reopen: form.allow_reopen }
              : kind === "source"
                ? { ...common, source_code: form.code.trim().toUpperCase(), source_name: form.name.trim() }
                : {
                    ...common,
                    category_id: form.category_id,
                    subcategory_id: form.subcategory_id || null,
                    priority_id: form.priority_id,
                    source_id: form.source_id || null,
                    working_hours_only: form.working_hours_only,
                    escalation_levels: escalationLevels
                      .filter((row) => row.resolve_within_minutes !== "")
                      .map((row) => ({
                        level: row.level,
                        resolve_within_minutes: Number(row.resolve_within_minutes),
                      })),
                  };

    if (isScoped) {
      // A scoped master saved without a tenancy is created unscoped and then
      // disappears from every company-filtered list, so refuse rather than
      // write a row nobody can find.
      if (!companyUniqueId) {
        setSubmitAttempts((count) => count + 1);
        Swal.fire("Company required", "Select a company before saving.", "warning");
        return;
      }
      if (!projectId) {
        setSubmitAttempts((count) => count + 1);
        Swal.fire("Project required", "Select a project before saving.", "warning");
        return;
      }
      payload.company_id = companyUniqueId;
      payload.project_id = projectId;
    }

    setSaving(true);
    try {
      if (id) await api.update(id, payload);
      else await api.create(payload);
      Swal.fire("Saved", `${config.title} saved successfully.`, "success");
      if (onSaved) onSaved();
      else navigate(returnPath);
    } catch (err) {
      Swal.fire("Error", errorText(err, "Save failed"), "error");
    } finally {
      setSaving(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(returnPath);
  };

  const err = (key: string) => fieldErrors[key] || undefined;
  const organisationMissing = submitAttempts > 0 && (!companyUniqueId || !projectId);
  const detailsHasError = ["code", "name", "category_id", "priority_id"].some((key) => Boolean(fieldErrors[key]));
  let sectionIndex = 0;
  const nextIndex = () => {
    sectionIndex += 1;
    return sectionIndex;
  };

  const categoryOptions = scopedCategories.map((item) => ({ value: String(item.unique_id), label: capitalize(item.category_name) }));
  const priorityOptions = priorities.map((item) => ({ value: String(item.unique_id), label: capitalize(item.priority_name) }));

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      {isScoped && (
        <FormSection
          index={nextIndex()}
          title={t("admin.complaint.form.section_organisation", "Organisation")}
          description={t("admin.complaint.form.section_organisation_desc", "Company and project this record belongs to.")}
          columns={2}
          hasError={organisationMissing}
        >
          <CompanyProjectFields
            companyUniqueId={companyUniqueId}
            projectId={projectId}
            companies={companies}
            projects={projects}
            isSuperAdmin={isSuperAdmin}
            loggedInCompanyUniqueId={loggedInCompanyUniqueId}
            onCompanyChange={onCompanyChange}
            setProjectId={setProjectId}
          />
        </FormSection>
      )}

      <FormSection
        index={nextIndex()}
        title={t("admin.complaint.form.section_details", "Details")}
        description={
          kind === "slaRule"
            ? t("admin.complaint.form.section_sla_details_desc", "Which complaints this rule applies to.")
            : t("admin.complaint.form.section_details_desc", "Code, name and defaults.")
        }
        columns={2}
        hasError={detailsHasError}
      >
        {kind === "slaRule" && (
          <>
            <ValidatedField label="Category" required error={err("category_id")} shakeSignal={submitAttempts}>
              <FormSelect
                value={form.category_id}
                onChange={(v) => setValue("category_id", v)}
                options={categoryOptions}
                required
                placeholder={"Select category"}
              />
            </ValidatedField>
            <ValidatedField label="Priority" required error={err("priority_id")} shakeSignal={submitAttempts}>
              <FormSelect
                value={form.priority_id}
                onChange={(v) => setValue("priority_id", v)}
                options={priorityOptions}
                required
                placeholder={"Select priority"}
              />
            </ValidatedField>
          </>
        )}
        {kind === "subcategory" && (
          <ValidatedField label="Category" required error={err("category_id")} shakeSignal={submitAttempts}>
            <FormSelect
              value={form.category_id}
              onChange={(v) => setValue("category_id", v)}
              options={categoryOptions}
              required
              placeholder={"Select category"}
            />
          </ValidatedField>
        )}
        {kind !== "slaRule" && (
          <ValidatedField
            label="Code"
            required
            error={err("code")}
            valid={!fieldErrors.code && form.code.trim().length > 0}
            shakeSignal={submitAttempts}
          >
            <Input value={form.code} onChange={(e) => setValue("code", e.target.value)} required />
          </ValidatedField>
        )}
        {kind !== "slaRule" && (
          <ValidatedField
            label="Name"
            required
            error={err("name")}
            valid={!fieldErrors.name && form.name.trim().length > 0}
            shakeSignal={submitAttempts}
          >
            <Input value={form.name} onChange={(e) => setValue("name", e.target.value)} required />
          </ValidatedField>
        )}
        {kind === "category" && (
          <ValidatedField label="Module">
            <FormSelect
              value={form.module_id}
              onChange={(v) => setValue("module_id", v)}
              options={modules.map((item) => ({ value: String(item.unique_id), label: capitalize(item.module_name) }))}
              placeholder={"None"}
            />
          </ValidatedField>
        )}
        {["category", "subcategory"].includes(kind) && (
          <ValidatedField label="Default Priority">
            <FormSelect
              value={form.default_priority_id}
              onChange={(v) => setValue("default_priority_id", v)}
              options={priorityOptions}
              placeholder={"None"}
            />
          </ValidatedField>
        )}
        {kind === "category" && (
          <ValidatedField label="Default Department">
            <FormSelect
              value={form.default_department_id}
              onChange={(v) => setValue("default_department_id", v)}
              options={departments.map((item) => ({ value: String(item.unique_id), label: capitalize(item.department_name) }))}
              placeholder={"None"}
            />
          </ValidatedField>
        )}
        {kind === "slaRule" && (
          <>
            <ValidatedField label="Subcategory">
              <FormSelect
                value={form.subcategory_id}
                onChange={(v) => setValue("subcategory_id", v)}
                options={scopedSubcategories
                  .filter((item) => !form.category_id || idOf(item.category_id) === form.category_id)
                  .map((item) => ({ value: String(item.unique_id), label: capitalize(item.subcategory_name) }))}
                placeholder="Any"
              />
            </ValidatedField>
            <ValidatedField label="Source">
              <FormSelect
                value={form.source_id}
                onChange={(v) => setValue("source_id", v)}
                options={sources.map((item) => ({ value: String(item.unique_id), label: capitalize(item.source_name) }))}
                placeholder={"Any"}
              />
            </ValidatedField>
          </>
        )}
        {["module", "category", "priority"].includes(kind) && (
          <ValidatedField label="Description" full>
            <Textarea rows={3} value={form.description} onChange={(e) => setValue("description", e.target.value)} />
          </ValidatedField>
        )}
      </FormSection>

      {kind === "slaRule" && (
        <FormSection
          index={nextIndex()}
          title="Escalation Levels"
          description={t(
            "admin.complaint.form.section_escalation_desc",
            "Resolve-within time for each level of the project's staff hierarchy.",
          )}
          columns={1}
          aside={
            escalationLevels.length > 0 ? (
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300">
                {escalationLevels.length}
              </span>
            ) : undefined
          }
        >
          <div>
            <p className="text-xs text-muted-foreground">
              One row per escalation level of the selected project&apos;s staff hierarchy — levels
              with Complaint Escalation switched off in Project Staff Hierarchy (e.g. Driver,
              Operator) are skipped and not shown. A ticket starts at the lowest level and, if not
              resolved within that level&apos;s time, hops to the next one above it.
            </p>
            {!projectId && (
              <p className="mt-2 text-sm text-muted-foreground">
                Select a project above to load its escalation levels.
              </p>
            )}
            {projectId && escalationLevels.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                This project has no escalation levels yet — set up its Project Staff Hierarchy
                (with Complaint Escalation on) first.
              </p>
            )}
            {escalationLevels.length > 0 && (
              <div className="mt-3 space-y-2">
                {escalationLevels.map((row, index) => (
                  <div
                    key={row.level}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 sm:flex-nowrap"
                  >
                    <span className="grid h-7 w-9 shrink-0 place-items-center rounded-md bg-green-50 text-xs font-bold text-green-700 dark:bg-green-500/15 dark:text-green-300">
                      L{row.level}
                    </span>
                    <div className="min-w-0 flex-1 truncate text-sm sm:w-48 sm:flex-none">{row.staffusertype_name}</div>
                    <div className="w-full sm:w-auto sm:flex-1">
                      <Input
                        type="number"
                        min={1}
                        placeholder="Resolve within minutes"
                        value={row.resolve_within_minutes}
                        onChange={(e) => setEscalationLevelMinutes(index, e.target.value)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </FormSection>
      )}

      <FormSection
        index={nextIndex()}
        title={t("admin.complaint.form.section_settings", "Settings")}
        description={t("admin.complaint.form.section_settings_desc", "Status and behaviour flags.")}
        columns={2}
      >
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={form.is_active} onCheckedChange={(checked) => setValue("is_active", checked === true)} /> Active
        </label>
        {kind === "category" && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.requires_location} onCheckedChange={(checked) => setValue("requires_location", checked === true)} /> Requires location
          </label>
        )}
        {kind === "category" && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.requires_media} onCheckedChange={(checked) => setValue("requires_media", checked === true)} /> Requires media
          </label>
        )}
        {kind === "status" && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.is_final} onCheckedChange={(checked) => setValue("is_final", checked === true)} /> Final status
          </label>
        )}
        {kind === "status" && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.allow_reopen} onCheckedChange={(checked) => setValue("allow_reopen", checked === true)} /> Allow reopen
          </label>
        )}
        {kind === "slaRule" && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.working_hours_only} onCheckedChange={(checked) => setValue("working_hours_only", checked === true)} /> Working hours only
          </label>
        )}
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        Cancel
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

  const title = `${id ? "Edit" : "Add"} ${config.title}`;

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.complaint.form.drawer_desc", "Complaint ticketing setup")}
        width={kind === "slaRule" || kind === "category" ? "lg" : "md"}
        onSubmit={save}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <ComponentCard title={title}>
      <form onSubmit={save} noValidate>
        {sections}
        {/* Sticky on phones so Save is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          {actions}
        </div>
      </form>
    </ComponentCard>
  );
}
