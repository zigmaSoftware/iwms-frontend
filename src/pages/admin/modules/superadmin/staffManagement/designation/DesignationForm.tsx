import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import Select from "@/components/form/Select";
import { departmentApi, designationApi } from "@/helpers/admin";
import { getEncryptedRoute } from "@/utils/routeCache";
import { designationSchema } from "@/schemas/superadmin/staffManagement/designation.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { Button } from "@/components/ui/button";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const { encStaffMasters, encDesignations } = getEncryptedRoute();
const { listPath: LIST_PATH } = createCrudRoutePaths(
  encStaffMasters,
  encDesignations,
);

export type DesignationFormProps = {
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

export default function DesignationForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: DesignationFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const [departmentOptions, setDepartmentOptions] = useState<{ value: string; label: string }[]>([]);
  const [form, setForm] = useState({
    designation_name: "",
    department_id: "",
    description: "",
    status: "active",
  });

  /* pendingDepartmentId holds the ID from the edit record while the
     department list is still loading; applied once options are ready */
  const [pendingDepartmentId, setPendingDepartmentId] = useState("");

  useEffect(() => {
    let cancelled = false;
    departmentApi.readAll({ params: { status: "active" } }).then((res: any) => {
      if (cancelled) return;
      const list = Array.isArray(res) ? res : res?.data?.results ?? res?.data ?? [];
      setDepartmentOptions(
        list
          .filter((d: any) => d?.is_active !== false && d?.is_deleted !== true)
          .map((d: any) => ({
            value: String(d.unique_id ?? d.id ?? ""),
            label: d.department_code
              ? `${d.department_name} (${d.department_code})`
              : d.department_name,
          })),
      );
    });
    return () => { cancelled = true; };
  }, []);

  /* Once departments load, apply the pending ID from the edit record */
  useEffect(() => {
    if (!pendingDepartmentId || departmentOptions.length === 0) return;
    if (departmentOptions.some((d) => d.value === pendingDepartmentId)) {
      setForm((prev) => ({ ...prev, department_id: pendingDepartmentId }));
      setPendingDepartmentId("");
    }
  }, [pendingDepartmentId, departmentOptions]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    designationApi.read(id).then((record: any) => {
      if (cancelled) return;
      const deptId = record.department_id ? String(record.department_id) : "";
      setForm({
        designation_name: record.designation_name ?? "",
        department_id: deptId,
        description: record.description ?? "",
        status: record.is_active === false ? "inactive" : "active",
      });
      /* Keep a pending copy in case departmentOptions hasn't loaded yet */
      if (deptId) setPendingDepartmentId(deptId);
    });
    return () => { cancelled = true; };
  }, [id]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const validation = parseWithSchema(designationSchema, form);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(
        t("common.error"),
        validation.errors.designation_name ?? validation.errors.department_id ?? t("common.all_fields_required"),
        "error",
      );
      return;
    }
    setFieldErrors({});

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        designation_name: form.designation_name,
        department_id: form.department_id,
        description: form.description,
        status: form.status,
      };
      if (isEdit && id) {
        await designationApi.update(id, payload);
      } else {
        await designationApi.create(payload);
      }
      Swal.fire(t("common.success"), "Designation saved successfully", "success");
      if (onSaved) onSaved();
      else navigate(LIST_PATH);
    } catch (error: any) {
      Swal.fire(
        t("common.error"),
        error?.response?.data ? JSON.stringify(error.response.data) : "Save failed",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(LIST_PATH);
  };

  const sections = (
    <FormSection
      index={1}
      title={t("admin.designation_form.section_details", "Designation details")}
      description={t("admin.designation_form.section_details_desc", "Name, department, status and description")}
      columns={2}
      hasError={Boolean(fieldErrors.designation_name || fieldErrors.department_id)}
    >
      <ValidatedField
        label="Designation Name"
        htmlFor="designation_name"
        required
        error={fieldErrors.designation_name || undefined}
        valid={!fieldErrors.designation_name && form.designation_name.trim().length > 0}
        shakeSignal={submitAttempts}
      >
        <Input
          id="designation_name"
          value={form.designation_name}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, designation_name: e.target.value }));
            setFieldErrors((prev) => ({ ...prev, designation_name: "" }));
          }}
          required
        />
      </ValidatedField>
      <ValidatedField
        label="Department"
        htmlFor="department_id"
        required
        error={fieldErrors.department_id || undefined}
        shakeSignal={submitAttempts}
      >
        <Select
          id="department_id"
          value={form.department_id}
          onChange={(value) => {
            setForm((prev) => ({ ...prev, department_id: value }));
            setFieldErrors((prev) => ({ ...prev, department_id: "" }));
          }}
          options={departmentOptions}
          placeholder="Select Department"
        />
      </ValidatedField>
      <ValidatedField label="Status" htmlFor="status">
        <Select
          id="status"
          value={form.status}
          onChange={(value) => setForm((prev) => ({ ...prev, status: value }))}
          options={[
            { value: "active", label: t("common.active") },
            { value: "inactive", label: t("common.inactive") },
          ]}
        />
      </ValidatedField>
      <ValidatedField label="Description" htmlFor="description" full>
        <textarea
          id="description"
          value={form.description}
          onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
          rows={3}
          className="w-full rounded-md border border-input bg-transparent p-2 text-sm outline-none transition-shadow focus:border-green-500 focus:ring-4 focus:ring-green-100 dark:focus:ring-green-500/20"
        />
      </ValidatedField>
    </FormSection>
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
        {saving
          ? isEdit
            ? t("common.updating")
            : t("common.saving")
          : isEdit
            ? t("common.update")
            : t("common.save")}
      </Button>
    </>
  );

  const title = isEdit ? "Edit Designation" : "Add Designation";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.designation_form.drawer_desc", "Required fields are marked *.")}
        width="md"
        onSubmit={(e) => void save(e)}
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
