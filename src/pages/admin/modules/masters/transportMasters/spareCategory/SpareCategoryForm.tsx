import type { SpareCategory } from "./types";
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import Label from "@/components/form/Label";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { adminApi } from "@/helpers/admin/registry";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FieldError } from "@/components/form/FieldError";
import { FormSelect } from "@/components/common/FormSelect";

const SPARE_CATEGORY_FIELDS: Record<string, string[]> = {
  category_name: ["category_name", "categoryName"],
  unit: ["unit"],
  company_id_input: ["company_id_input", "company_id", "company"],
  project_id_input: ["project_id_input", "project_id", "project"],
  is_active: ["is_active", "status", "active_status"],
};

const UNIT_OPTIONS = ["Nos", "Litres", "Kg", "Metres"].map((value) => ({ value, label: value }));

export default function SpareCategoryForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const isEdit = Boolean(id);
  const state = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const { encTransportMaster, encSpareCategory } = getEncryptedRoute();
  const { listPath } = createCrudRoutePaths(encTransportMaster, encSpareCategory);
  const {
    showField, filterPayload,
  } = useFieldVisibility(
    "transport-master",
    "spare-category",
    SPARE_CATEGORY_FIELDS,
  );

  const {
    companyUniqueId, projectId, companies, projects, isSuperAdmin,
    onCompanyChange, setProjectId, applyCompanyProjectFromRecord,
    loggedInCompanyUniqueId,
  } = useCompanyProjectSelection({
    isEdit, initialCompanyId: state?.companyUniqueId, initialProjectId: state?.projectId,
  });

  const [categoryName, setCategoryName] = useState("");
  const [unit, setUnit] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useEffect(() => {
    if (!id) return;
    adminApi.spareCategories.read(id).then((record: any) => {
      setCategoryName(record.category_name ?? "");
      setUnit(record.unit ?? "");
      setIsActive(record.is_active ?? true);
      applyCompanyProjectFromRecord(record);
    }).catch(() => Swal.fire("Error", "Unable to load spare category.", "error"));
  }, [id]);

  useEffect(() => {
    if (categoryName && unit) {
      setFieldErrors((prev) => ({ ...prev, category_name: "", unit: "" }));
    }
  }, [categoryName, unit]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !categoryName.trim() || !unit) {
      Swal.fire("Required fields", "Please complete Company, Project, Category Name and Unit.", "warning");
      return;
    }
    setSaving(true);
    const payload = {
      company_id_input: companyUniqueId,
      project_id_input: projectId,
      category_name: categoryName.trim(), unit, is_active: isActive,
    };
    try {
      if (id) await adminApi.spareCategories.update(id, payload);
      else await adminApi.spareCategories.create(payload);
      Swal.fire("Saved", "Spare category saved successfully.", "success");
      navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save spare category.";
      Swal.fire("Save failed", String(message), "error");
    } finally { setSaving(false); }
  };

  return <ComponentCard title={isEdit ? "Edit Spare Category" : "Add Spare Category"}>
    <form onSubmit={submit} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div><Label>Company <span className="text-red-500">*</span></Label><FormSelect value={companyUniqueId} onChange={onCompanyChange} options={companies} placeholder="Select company" disabled={!isSuperAdmin} /></div>
        <div><Label>Project <span className="text-red-500">*</span></Label><FormSelect value={projectId} onChange={setProjectId} options={projects} placeholder="Select project" disabled={!companyUniqueId} /></div>
        <div><Label>Category Name <span className="text-red-500">*</span></Label><Input value={categoryName} onChange={(e) => setCategoryName(e.target.value)} placeholder="Enter category name" /><FieldError message={fieldErrors.category_name} /></div>
        <div><Label>Unit <span className="text-red-500">*</span></Label><Select value={unit} onChange={setUnit} options={UNIT_OPTIONS} placeholder="Select unit" /></div>
        <div><Label>Status</Label><Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} /></div>
      </div>
      <div className="flex justify-end gap-3"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save"}</Button><Button type="button" variant="destructive" onClick={() => navigate(listPath)}>Cancel</Button></div>
    </form>
  </ComponentCard>;
}
