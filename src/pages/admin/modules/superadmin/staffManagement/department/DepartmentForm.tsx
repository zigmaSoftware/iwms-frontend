import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import Select from "@/components/form/Select";
import { departmentApi } from "@/helpers/admin";
import { getEncryptedRoute } from "@/utils/routeCache";
import { departmentSchema } from "@/schemas/superadmin/staffManagement/department.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { Button } from "@/components/ui/button";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const { encStaffMasters, encDepartments } = getEncryptedRoute();
const { listPath: LIST_PATH } = createCrudRoutePaths(
  encStaffMasters,
  encDepartments,
);

export type DepartmentFormProps = {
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

export default function DepartmentForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: DepartmentFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const [form, setForm] = useState({
    department_name: "",
    department_code: "",
    description: "",
    status: "active",
  });

  useEffect(() => {
    if (!id) return;
    departmentApi.read(id).then((record: any) => {
      setForm({
        department_name: record.department_name ?? "",
        department_code: record.department_code ?? "",
        description: record.description ?? "",
        status: record.is_active === false ? "inactive" : "active",
      });
    });
  }, [id]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const validation = parseWithSchema(departmentSchema, form);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(t("common.error"), "Department name and code are required", "error");
      return;
    }
    setFieldErrors({});

    setSaving(true);
    try {
      const payload = {
        ...form,
        department_code: form.department_code.trim().toUpperCase(),
      };
      if (isEdit && id) {
        await departmentApi.update(id, payload);
      } else {
        await departmentApi.create(payload);
      }
      Swal.fire(t("common.success"), "Department saved successfully", "success");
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
      title={t("admin.department_form.section_details", "Department details")}
      description={t("admin.department_form.section_details_desc", "Name, code, status and description")}
      columns={2}
      hasError={Boolean(fieldErrors.department_name || fieldErrors.department_code)}
    >
      <ValidatedField
        label="Department Name"
        htmlFor="department_name"
        required
        error={fieldErrors.department_name || undefined}
        valid={!fieldErrors.department_name && form.department_name.trim().length > 0}
        shakeSignal={submitAttempts}
      >
        <Input
          id="department_name"
          value={form.department_name}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, department_name: e.target.value }));
            setFieldErrors((prev) => ({ ...prev, department_name: "" }));
          }}
          required
        />
      </ValidatedField>
      <ValidatedField
        label="Department Code"
        htmlFor="department_code"
        required
        error={fieldErrors.department_code || undefined}
        valid={!fieldErrors.department_code && form.department_code.trim().length > 0}
        shakeSignal={submitAttempts}
      >
        <Input
          id="department_code"
          value={form.department_code}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, department_code: e.target.value }));
            setFieldErrors((prev) => ({ ...prev, department_code: "" }));
          }}
          required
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

  const title = isEdit ? "Edit Department" : "Add Department";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.department_form.drawer_desc", "Required fields are marked *.")}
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
