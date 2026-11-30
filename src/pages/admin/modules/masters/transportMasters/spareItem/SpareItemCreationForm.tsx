import type { SpareItem } from "./types";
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
import { FormSelect } from "@/components/common/FormSelect";

const STATUS_OPTIONS = [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }];

export default function SpareItemCreationForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const isEdit = Boolean(id);
  const state = location.state as { companyUniqueId?: string; projectId?: string } | null;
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

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !itemName.trim() || !itemCode.trim() || !categoryId) {
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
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
      navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save spare item.";
      Swal.fire("Save failed", String(message), "error");
    } finally { setSaving(false); }
  };

  return <ComponentCard title={isEdit ? "Edit Spare Item" : "Add Spare Item"}>
    <form onSubmit={submit} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div><Label>Company <span className="text-red-500">*</span></Label><FormSelect value={companyUniqueId} onChange={onCompanyChange} options={companies} placeholder="Select company" disabled={!isSuperAdmin} /></div>
        <div><Label>Project <span className="text-red-500">*</span></Label><FormSelect value={projectId} onChange={setProjectId} options={projects} placeholder="Select project" disabled={!companyUniqueId} /></div>
        <div><Label>Category <span className="text-red-500">*</span></Label><Select value={categoryId} onChange={setCategoryId} options={categories.map((c: any) => ({ value: c.unique_id, label: c.category_name }))} placeholder="Select category" disabled={!companyUniqueId || !projectId} /></div>
        <div><Label>Unit</Label><Input value={selectedCategory?.unit ?? ""} placeholder="Select category first" readOnly /></div>
        <div><Label>Item Name <span className="text-red-500">*</span></Label><Input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="Enter item name" /></div>
        <div><Label>Item Code <span className="text-red-500">*</span></Label><Input value={itemCode} onChange={(e) => setItemCode(e.target.value)} placeholder="Enter item code" /></div>
        <div><Label>Reorder Level <span className="text-red-500">*</span></Label><Input type="number" min="0" value={reorderLevel} onChange={(e) => { const value = e.target.value; if (value === "" || Number(value) >= 0) setReorderLevel(value); }} placeholder="Enter reorder level" /></div>
        <div><Label>Status</Label><Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={STATUS_OPTIONS} /></div>
      </div>
      <div className="flex justify-end gap-3"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save"}</Button><Button type="button" variant="destructive" onClick={() => navigate(listPath)}>Cancel</Button></div>
    </form>
  </ComponentCard>;
}
