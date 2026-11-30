import type { SpareStock } from "./types";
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

const UNIT_PRICE_DECIMAL = 2;

const SPARE_STOCK_FIELDS: Record<string, string[]> = {
  received_date: ["received_date"],
  item_id_input: ["item_id_input", "item_id", "item"],
  company_id_input: ["company_id_input", "company_id", "company"],
  project_id_input: ["project_id_input", "project_id", "project"],
  received_quantity: ["received_quantity"],
  unit_price: ["unit_price"],
  supplier: ["supplier"],
  remarks: ["remarks"],
  is_active: ["is_active", "status", "active_status"],
};

const STATUS_OPTIONS = [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }];

export default function SpareStockForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const isEdit = Boolean(id);
  const state = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const { encTransportMaster, encSpareStocks } = getEncryptedRoute();
  const { listPath } = createCrudRoutePaths(encTransportMaster, encSpareStocks);
  const {
    showField, filterPayload,
  } = useFieldVisibility(
    "transport-master",
    "spare-stock",
    SPARE_STOCK_FIELDS,
  );

  const {
    companyUniqueId, projectId, companies, projects, isSuperAdmin,
    onCompanyChange, setProjectId, applyCompanyProjectFromRecord,
    loggedInCompanyUniqueId,
  } = useCompanyProjectSelection({
    isEdit, initialCompanyId: state?.companyUniqueId, initialProjectId: state?.projectId,
  });

  const [receivedDate, setReceivedDate] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [itemId, setItemId] = useState("");
  const [receivedQuantity, setReceivedQuantity] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [supplier, setSupplier] = useState("");
  const [remarks, setRemarks] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [existingDocument, setExistingDocument] = useState<string | null>(null);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentPreviewUrl, setDocumentPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!documentFile) { setDocumentPreviewUrl(null); return; }
    const url = URL.createObjectURL(documentFile);
    setDocumentPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [documentFile]);

  // Saved PDFs are served with X-Frame-Options: DENY, so load them as a blob to embed them.
  const [existingPdfBlobUrl, setExistingPdfBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    setExistingPdfBlobUrl(null);
    if (!existingDocument || !/\.pdf($|\?)/i.test(existingDocument)) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    fetch(existingDocument)
      .then((res) => (res.ok ? res.blob() : Promise.reject()))
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setExistingPdfBlobUrl(objectUrl);
      })
      .catch(() => {});
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [existingDocument]);

  // Preview the newly chosen file if any, otherwise the saved one.
  const previewUrl = documentPreviewUrl ?? existingDocument;
  const embedUrl = documentPreviewUrl ?? existingPdfBlobUrl;
  const previewName = documentFile?.name ?? (existingDocument ? decodeURIComponent(existingDocument.split("/").pop()?.split("?")[0] ?? "") : "");
  const previewExt = previewName.split(".").pop()?.toLowerCase() ?? "";
  const isImagePreview = documentFile ? documentFile.type.startsWith("image/") : ["jpg", "jpeg", "png", "gif", "webp", "bmp", "svg"].includes(previewExt);
  const isPdfPreview = documentFile ? documentFile.type === "application/pdf" : previewExt === "pdf";

  const [spareItems, setSpareItems] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  useEffect(() => {
    if (!companyUniqueId || !projectId) {
      setSpareItems([]);
      setCategories([]);
      setCategoryId("");
      setItemId("");
      return;
    }
    let cancelled = false;
    const params = { company_id: companyUniqueId, project_id: projectId, is_active: "true" };
    const toList = (res: any) => (Array.isArray(res) ? res : (res?.results ?? []));
    adminApi.spareItems.readAll({ params })
      .then((res: any) => { if (!cancelled) setSpareItems(toList(res)); })
      .catch(() => {});
    adminApi.spareCategories.readAll({ params })
      .then((res: any) => { if (!cancelled) setCategories(toList(res)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId]);

  const selectedItem = spareItems.find((item) => item.unique_id === itemId);

  // In edit mode the stock record only stores the item, so derive its category once items load.
  useEffect(() => {
    if (!categoryId && selectedItem?.category_id) setCategoryId(selectedItem.category_id);
  }, [selectedItem, categoryId]);

  const filteredItems = categoryId
    ? spareItems.filter((item: any) => item.category_id === categoryId)
    : [];

  const onCategoryChange = (value: string) => {
    setCategoryId(value);
    if (selectedItem && selectedItem.category_id !== value) setItemId("");
  };
  const totalAmount = receivedQuantity !== "" && unitPrice !== ""
    ? (Number(receivedQuantity) * Number(unitPrice)).toFixed(2)
    : "";

  const [stockRecord, setStockRecord] = useState<SpareStock | null>(null);
  useEffect(() => {
    if (!id) return;
    adminApi.spareStocks.read(id).then((record: any) => {
      setReceivedDate(record.received_date ?? "");
      setItemId(record.item_id ?? "");
      setReceivedQuantity(record.received_quantity == null ? "" : String(record.received_quantity));
      setUnitPrice(record.unit_price == null ? "" : String(record.unit_price));
      setSupplier(record.supplier ?? "");
      setRemarks(record.remarks ?? "");
      setIsActive(record.is_active ?? true);
      setExistingDocument(record.document ? String(record.document) : null);
      applyCompanyProjectFromRecord(record);
    }).catch(() => Swal.fire("Error", "Unable to load spare stock record.", "error"));
  }, [id]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !categoryId || !itemId || !receivedDate || !receivedQuantity || !unitPrice) {
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    setSaving(true);
    const payload = new FormData();
    Object.entries({
      company_id_input: companyUniqueId,
      project_id_input: projectId,
      item_id_input: itemId,
      received_date: receivedDate,
      received_quantity: receivedQuantity,
      unit_price: unitPrice,
      supplier,
      remarks,
      is_active: String(isActive),
    }).forEach(([key, value]) => payload.append(key, value));
    if (documentFile) payload.append("document", documentFile);
    try {
      if (id) await adminApi.spareStocks.uploadUpdate(id, payload);
      else await adminApi.spareStocks.upload(payload);
      Swal.fire("Saved", "Spare stock received saved successfully.", "success");
      navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save spare stock received.";
      Swal.fire("Save failed", String(message), "error");
    } finally { setSaving(false); }
  };

  return <ComponentCard title={isEdit ? "Edit Spare Stock Received" : "Add Spare Stock Received"}>
    <form onSubmit={submit} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div><Label>Company <span className="text-red-500">*</span></Label><FormSelect value={companyUniqueId} onChange={onCompanyChange} options={companies} placeholder="Select company" disabled={!isSuperAdmin} /></div>
        <div><Label>Project <span className="text-red-500">*</span></Label><FormSelect value={projectId} onChange={setProjectId} options={projects} placeholder="Select project" disabled={!companyUniqueId} /></div>
        <div><Label>Item Category <span className="text-red-500">*</span></Label><Select value={categoryId} onChange={onCategoryChange} options={categories.map((c: any) => ({ value: c.unique_id, label: c.category_name }))} placeholder="Select category" disabled={!companyUniqueId || !projectId} /></div>
        <div><Label>Item <span className="text-red-500">*</span></Label><Select value={itemId} onChange={setItemId} options={filteredItems.map((s: any) => ({ value: s.unique_id, label: s.item_name }))} placeholder={categoryId ? "Select item" : "Select category first"} disabled={!categoryId} /></div>
        <div><Label>Item Code</Label><Input value={selectedItem?.item_code ?? ""} placeholder="Auto-filled from item" readOnly /></div>
        <div><Label>Unit</Label><Input value={selectedItem?.unit ?? ""} placeholder="Auto-filled from item" readOnly /></div>
        <div><Label>Received Date <span className="text-red-500">*</span></Label><Input type="date" max={new Date().toLocaleDateString("en-CA")} value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} placeholder="Enter received date" /></div>
        <div><Label>Received Quantity <span className="text-red-500">*</span></Label><Input type="number" min="1" step="1" value={receivedQuantity} onChange={(e) => { const value = e.target.value; if (value === "" || Number(value) >= 0) setReceivedQuantity(value); }} placeholder="Enter received quantity" /></div>
        <div><Label>Unit Price <span className="text-red-500">*</span></Label><Input type="number" min="0" step="0.01" value={unitPrice} onChange={(e) => { const value = e.target.value; if (value === "" || Number(value) >= 0) setUnitPrice(value); }} placeholder="Enter unit price" /></div>
        <div><Label>Total Amount</Label><Input value={totalAmount} placeholder="Calculated automatically" readOnly /></div>
        <div><Label>Supplier</Label><Input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Enter supplier" /></div>
        <div><Label>Remarks</Label><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Enter remarks" /></div>
        <div>
          <Label>Purchase Document</Label>
          <Input
            type="file"
            accept="image/*,.pdf,.doc,.docx"
            onChange={(e) => setDocumentFile(e.target.files?.[0] ?? null)}
          />
        </div>
        {previewUrl && (
          <div className="md:col-span-2 flex items-center gap-3">
            <a
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Click to open full size"
              className="relative block h-24 w-24 shrink-0 overflow-hidden rounded-md border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
            >
              {isImagePreview ? (
                <img src={previewUrl} alt="Purchase document" className="h-full w-full object-cover" />
              ) : isPdfPreview && embedUrl ? (
                <>
                  <iframe src={`${embedUrl}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`} title="Purchase document" className="pointer-events-none h-full w-full" tabIndex={-1} />
                  <span className="absolute inset-0" />
                </>
              ) : (
                <span className="flex h-full w-full items-center justify-center text-xs font-semibold uppercase text-gray-500">
                  {previewExt || "file"}
                </span>
              )}
            </a>
            <div className="min-w-0 text-sm">
              <p className="truncate font-medium text-gray-700 dark:text-gray-300">{previewName}</p>
              <p className="text-xs text-gray-500">{documentFile ? "New document (not saved yet)" : "Uploaded document"} · click to view</p>
            </div>
          </div>
        )}
        <div><Label>Status</Label><Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={STATUS_OPTIONS} /></div>
      </div>
      <div className="flex justify-end gap-3"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save"}</Button><Button type="button" variant="destructive" onClick={() => navigate(listPath)}>Cancel</Button></div>
    </form>
  </ComponentCard>;
}
