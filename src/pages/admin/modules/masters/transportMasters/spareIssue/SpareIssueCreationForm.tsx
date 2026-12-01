import type { SpareIssue } from "./types";
import { useEffect, useMemo, useState } from "react";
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
import type { SpareStockSummaryRow } from "../spareStock/types";

const TRANSACTION_TYPE_OPTIONS = [
  { value: "ISSUE", label: "Issue" },
  { value: "RETURN", label: "Return" },
];

export default function SpareIssueCreationForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const isEdit = Boolean(id);
  const state = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const { encTransportMaster, encSpareIssues } = getEncryptedRoute();
  const { listPath } = createCrudRoutePaths(encTransportMaster, encSpareIssues);
  const {
    companyUniqueId, projectId, companies, projects, isSuperAdmin,
    onCompanyChange, setProjectId, applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({
    isEdit, initialCompanyId: state?.companyUniqueId, initialProjectId: state?.projectId,
  });

  const [transactionDate, setTransactionDate] = useState("");
  const [transactionTypeId, setTransactionTypeId] = useState("ISSUE");
  const [vehicleId, setVehicleId] = useState("");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [remarks, setRemarks] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [vehicleData, setVehicleData] = useState<any[]>([]);
  // The saved record as loaded, so an edit can count its own quantity as available.
  const [savedRecord, setSavedRecord] = useState<{ item_id: string; quantity: number; transaction_type: string; is_active: boolean } | null>(null);
  const [itemStock, setItemStock] = useState<SpareStockSummaryRow | null>(null);
  useEffect(() => {
    if (!id) return;
    adminApi.spareIssues.read(id).then((record: any) => {
      setTransactionDate(record.transaction_date ?? "");
      setTransactionTypeId(record.transaction_type ?? "ISSUE");
      setVehicleId(record.vehicle_id ?? "");
      setItemId(record.item_id ?? "");
      setQuantity(record.quantity == null ? "" : String(record.quantity));
      setRemarks(record.remarks ?? "");
      setIsActive(record.is_active ?? true);
      setSavedRecord({
        item_id: record.item_id ?? "",
        quantity: Number(record.quantity ?? 0),
        transaction_type: record.transaction_type ?? "ISSUE",
        is_active: record.is_active ?? true,
      });
      applyCompanyProjectFromRecord(record);
    }).catch(() => Swal.fire("Error", "Unable to load spare issue record.", "error"));
  }, [id]);

  const [itemData, setItemData] = useState<any[]>([]);
  useEffect(() => {
    if (!companyUniqueId || !projectId) { setItemData([]); setVehicleData([]); setItemId(""); setVehicleId(""); return; }
    let cancelled = false;
    adminApi.spareItems.readAll({ params: { company_id: companyUniqueId, project_id: projectId, is_active: "true" } })
      .then((res: any) => {
        if (cancelled) return;
        setItemData(Array.isArray(res) ? res : (res?.results ?? []));
      })
      .catch(() => {});
    adminApi.vehicleCreations.readAll({ params: { company_id: companyUniqueId, project_id: projectId, is_active: "true" } })
      .then((res: any) => { if (!cancelled) setVehicleData(Array.isArray(res) ? res : (res?.results ?? [])); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId]);
  useEffect(() => {
    setItemStock(null);
    if (!companyUniqueId || !projectId || !itemId) return;
    let cancelled = false;
    adminApi.spareStocks
      .action<SpareStockSummaryRow[]>("summary", undefined, { params: { company_id: companyUniqueId, project_id: projectId, item_id: itemId } })
      .then((data) => { if (!cancelled) setItemStock(Array.isArray(data) ? data[0] ?? null : null); })
      .catch(() => {}); // the server still enforces the limit if the figure can't be shown
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId, itemId]);

  // Stock available to this record: when editing, its own saved effect is added back.
  const availableStock = useMemo(() => {
    if (!itemStock) return null;
    let available = itemStock.current_stock;
    if (savedRecord && savedRecord.is_active && savedRecord.item_id === itemId) {
      available += savedRecord.transaction_type === "RETURN" ? -savedRecord.quantity : savedRecord.quantity;
    }
    return available;
  }, [itemStock, savedRecord, itemId]);

  const exceedsStock = transactionTypeId === "ISSUE" && isActive && availableStock !== null
    && quantity !== "" && Number(quantity) > availableStock;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !vehicleId || !itemId || !transactionDate || !quantity) {
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    if (exceedsStock) {
      Swal.fire("Not enough stock", `Only ${Math.max(availableStock ?? 0, 0)} ${itemStock?.unit ?? ""} available for this item.`, "warning");
      return;
    }
    setSaving(true);
    const payload = {
      company_id_input: companyUniqueId,
      project_id_input: projectId,
      vehicle_id_input: vehicleId,
      transaction_date: transactionDate,
      transaction_type: transactionTypeId,
      item_id_input: itemId,
      quantity: quantity,
      remarks: remarks || null,
      is_active: isActive,
    };
    try {
      if (id) await adminApi.spareIssues.update(id, payload);
      else await adminApi.spareIssues.create(payload);
      Swal.fire("Saved", "Spare issue/return saved successfully.", "success");
      navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save spare issue/return.";
      Swal.fire("Save failed", String(message), "error");
    } finally { setSaving(false); }
  };

  const vehicleOptions = useMemo(
    () => vehicleData.map((v: any) => ({ value: v.unique_id, label: v.vehicle_no })),
    [vehicleData],
  );

  const itemOptions = useMemo(
    () => itemData.map((i: any) => ({ value: i.unique_id, label: i.item_code + " - " + i.item_name })),
    [itemData],
  );

  const transactionTypeOptions = useMemo(
    () => TRANSACTION_TYPE_OPTIONS,
    [],
  );

  return <ComponentCard title={isEdit ? "Edit Spare Issue / Return" : "Add Spare Issue / Return"}>
    <form onSubmit={submit} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div><Label>Company <span className="text-red-500">*</span></Label><FormSelect value={companyUniqueId} onChange={onCompanyChange} options={companies} placeholder="Select company" disabled={!isSuperAdmin} /></div>
        <div><Label>Project <span className="text-red-500">*</span></Label><FormSelect value={projectId} onChange={setProjectId} options={projects} placeholder="Select project" disabled={!companyUniqueId} /></div>
        <div><Label>Vehicle <span className="text-red-500">*</span></Label><Select value={vehicleId} onChange={setVehicleId} options={vehicleOptions} placeholder="Select vehicle" disabled={!companyUniqueId || !projectId} /></div>
        <div><Label>Item <span className="text-red-500">*</span></Label><Select value={itemId} onChange={setItemId} options={itemOptions} placeholder="Select item" disabled={!companyUniqueId || !projectId} /></div>
        <div><Label>Transaction Date <span className="text-red-500">*</span></Label><Input type="date" max={new Date().toLocaleDateString("en-CA")} value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} placeholder="Enter transaction date" /></div>
        <div><Label>Transaction Type <span className="text-red-500">*</span></Label><Select value={transactionTypeId} onChange={setTransactionTypeId} options={transactionTypeOptions} placeholder="Select transaction type" /></div>
        <div>
          <Label>Quantity <span className="text-red-500">*</span></Label>
          <Input type="number" min="1" step="1" value={quantity} onChange={(e) => { const value = e.target.value; if (value === "" || Number(value) >= 0) setQuantity(value); }} placeholder="Enter quantity" />
          {availableStock !== null && (
            <p className={`mt-1 text-xs ${exceedsStock ? "text-red-600" : "text-gray-500"}`}>
              Available stock: <span className="font-semibold">{availableStock} {itemStock?.unit}</span>
              {exceedsStock && " — quantity is more than the available stock."}
            </p>
          )}
        </div>
        <div><Label>Remarks</Label><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Enter remarks" /></div>
        <div><Label>Status</Label><Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} /></div>
      </div>
      <div className="flex justify-end gap-3"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save"}</Button><Button type="button" variant="destructive" onClick={() => navigate(listPath)}>Cancel</Button></div>
    </form>
  </ComponentCard>;
}
