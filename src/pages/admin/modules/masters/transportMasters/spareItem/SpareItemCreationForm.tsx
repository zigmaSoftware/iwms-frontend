import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { adminApi } from "@/helpers/admin/registry";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { FormSelect } from "@/components/common/FormSelect";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

const STATUS_OPTIONS = [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }];

export type SpareItemCreationFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the Spare Item list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open. */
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

export default function SpareItemCreationForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: SpareItemCreationFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const location = useLocation();
  const isEdit = Boolean(id);
  const pageState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const state = isDrawer
    ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
    : pageState;
  const { encTransportMaster, encSpareItem } = getEncryptedRoute();
  const { listPath } = createCrudRoutePaths(encTransportMaster, encSpareItem);
  const {
    companyUniqueId, projectId, companies, projects, isSuperAdmin,
    onCompanyChange, setProjectId, applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({
    isEdit, initialCompanyId: state?.companyUniqueId, initialProjectId: state?.projectId,
  });

  const [itemName, setItemName] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [reorderLevel, setReorderLevel] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<any[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  useEffect(() => {
    if (!companyUniqueId || !projectId) {
      setCategories([]);
      setCategoryId("");
      return;
    }
    let cancelled = false;
    adminApi.spareCategories.readAll({ params: { company_id: companyUniqueId, project_id: projectId, is_active: "true" } })
      .then((res: any) => {
        if (cancelled) return;
        setCategories(Array.isArray(res) ? res : (res?.results ?? []));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId]);

  const selectedCategory = categories.find((category) => category.unique_id === categoryId);

  useEffect(() => {
    if (!id) return;
    adminApi.spareItems.read(id).then((record: any) => {
      setItemName(record.item_name ?? "");
      setItemCode(record.item_code ?? "");
      setReorderLevel(record.reorder_level == null ? "" : String(record.reorder_level));
      setCategoryId(record.category_id ?? "");
      setIsActive(record.is_active ?? true);
      applyCompanyProjectFromRecord(record);
    }).catch(() => Swal.fire("Error", "Unable to load spare item.", "error"));
  }, [id]);

  const requiredMessage = t("common.field_required", "This field is required.");
  const clearError = (key: string) => setFieldErrors((prev) => ({ ...prev, [key]: "" }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !itemName.trim() || !itemCode.trim() || !categoryId) {
      setFieldErrors({
        company: companyUniqueId ? "" : requiredMessage,
        project: projectId ? "" : requiredMessage,
        category: categoryId ? "" : requiredMessage,
        item_name: itemName.trim() ? "" : requiredMessage,
        item_code: itemCode.trim() ? "" : requiredMessage,
      });
      setSubmitAttempts((count) => count + 1);
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    setFieldErrors({});
    setSaving(true);
    const payload = {
      company_id_input: companyUniqueId,
      project_id_input: projectId,
      category_id_input: categoryId,
      item_name: itemName.trim(), item_code: itemCode.trim(), reorder_level: reorderLevel, is_active: isActive,
    };
    try {
      if (id) await adminApi.spareItems.update(id, payload);
      else await adminApi.spareItems.create(payload);
      Swal.fire("Saved", "Spare item saved successfully.", "success");
      if (onSaved) onSaved();
      else navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save spare item.";
      Swal.fire("Save failed", String(message), "error");
    } finally { setSaving(false); }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(listPath);
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.spare_item.section_organisation", "Organisation")}
        description={t("admin.spare_item.section_organisation_desc", "Company, project and the category this item belongs to.")}
        columns={2}
        hasError={Boolean(fieldErrors.company || fieldErrors.project || fieldErrors.category)}
      >
        <ValidatedField label="Company" required error={fieldErrors.company || undefined} shakeSignal={submitAttempts}>
          <FormSelect value={companyUniqueId} onChange={(value) => { onCompanyChange(value); clearError("company"); }} options={companies} placeholder="Select company" disabled={!isSuperAdmin} />
        </ValidatedField>
        <ValidatedField label="Project" required error={fieldErrors.project || undefined} shakeSignal={submitAttempts}>
          <FormSelect value={projectId} onChange={(value) => { setProjectId(value); clearError("project"); }} options={projects} placeholder="Select project" disabled={!companyUniqueId} />
        </ValidatedField>
        <ValidatedField label="Category" required error={fieldErrors.category || undefined} shakeSignal={submitAttempts}>
          <Select value={categoryId} onChange={(value) => { setCategoryId(value); clearError("category"); }} options={categories.map((c: any) => ({ value: c.unique_id, label: c.category_name }))} placeholder="Select category" disabled={!companyUniqueId || !projectId} />
        </ValidatedField>
        <ValidatedField label="Unit">
          <Input value={selectedCategory?.unit ?? ""} placeholder="Select category first" readOnly />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.spare_item.section_details", "Item details")}
        description={t("admin.spare_item.section_details_desc", "Name, code, reorder level and status.")}
        columns={2}
        hasError={Boolean(fieldErrors.item_name || fieldErrors.item_code)}
      >
        <ValidatedField
          label="Item Name"
          required
          error={fieldErrors.item_name || undefined}
          valid={!fieldErrors.item_name && itemName.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input value={itemName} onChange={(e) => { setItemName(e.target.value); clearError("item_name"); }} placeholder="Enter item name" />
        </ValidatedField>
        <ValidatedField
          label="Item Code"
          required
          error={fieldErrors.item_code || undefined}
          valid={!fieldErrors.item_code && itemCode.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input value={itemCode} onChange={(e) => { setItemCode(e.target.value); clearError("item_code"); }} placeholder="Enter item code" />
        </ValidatedField>
        <ValidatedField label="Reorder Level" required>
          <Input type="number" min="0" value={reorderLevel} onChange={(e) => { const value = e.target.value; if (value === "" || Number(value) >= 0) setReorderLevel(value); }} placeholder="Enter reorder level" />
        </ValidatedField>
        <ValidatedField label="Status">
          <Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={STATUS_OPTIONS} />
        </ValidatedField>
      </FormSection>
    </div>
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
        {saving ? "Saving..." : "Save"}
      </Button>
    </>
  );

  const title = isEdit ? "Edit Spare Item" : "Add Spare Item";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.spare_item.drawer_desc", "Spare-part items, codes and reorder levels.")}
        width="lg"
        onSubmit={submit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <ComponentCard title={title}>
      <form onSubmit={submit} noValidate>
        {sections}
        {/* Sticky on phones so Save is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          {actions}
        </div>
      </form>
    </ComponentCard>
  );
}
