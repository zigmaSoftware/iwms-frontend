import type { SpareStock } from "./types";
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
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormSelect } from "@/components/common/FormSelect";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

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

export type SpareStockFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the Spare Stock list. */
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

export default function SpareStockForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: SpareStockFormProps = {}) {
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
  const [submitAttempts, setSubmitAttempts] = useState(0);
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

  const requiredMessage = t("common.field_required", "This field is required.");
  const clearError = (key: string) => setFieldErrors((prev) => ({ ...prev, [key]: "" }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !categoryId || !itemId || !receivedDate || !receivedQuantity || !unitPrice) {
      setFieldErrors({
        company: companyUniqueId ? "" : requiredMessage,
        project: projectId ? "" : requiredMessage,
        category: categoryId ? "" : requiredMessage,
        item: itemId ? "" : requiredMessage,
        received_date: receivedDate ? "" : requiredMessage,
        received_quantity: receivedQuantity ? "" : requiredMessage,
        unit_price: unitPrice ? "" : requiredMessage,
      });
      setSubmitAttempts((count) => count + 1);
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    setFieldErrors({});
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
      if (onSaved) onSaved();
      else navigate(listPath);
    } catch (error: any) {
      const data = error?.response?.data;
      const message = typeof data === "object" ? Object.values(data).flat().join(" ") : "Unable to save spare stock received.";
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
        title={t("admin.spare_stock.section_organisation", "Organisation")}
        description={t("admin.spare_stock.section_organisation_desc", "Company and project receiving the stock.")}
        columns={2}
        hasError={Boolean(fieldErrors.company || fieldErrors.project)}
      >
        <ValidatedField label="Company" required error={fieldErrors.company || undefined} shakeSignal={submitAttempts}>
          <FormSelect value={companyUniqueId} onChange={(value) => { onCompanyChange(value); clearError("company"); }} options={companies} placeholder="Select company" disabled={!isSuperAdmin} />
        </ValidatedField>
        <ValidatedField label="Project" required error={fieldErrors.project || undefined} shakeSignal={submitAttempts}>
          <FormSelect value={projectId} onChange={(value) => { setProjectId(value); clearError("project"); }} options={projects} placeholder="Select project" disabled={!companyUniqueId} />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.spare_stock.section_item", "Item")}
        description={t("admin.spare_stock.section_item_desc", "Category and item received; code and unit fill in automatically.")}
        columns={2}
        hasError={Boolean(fieldErrors.category || fieldErrors.item)}
      >
        <ValidatedField label="Item Category" required error={fieldErrors.category || undefined} shakeSignal={submitAttempts}>
          <Select value={categoryId} onChange={(value) => { onCategoryChange(value); clearError("category"); }} options={categories.map((c: any) => ({ value: c.unique_id, label: c.category_name }))} placeholder="Select category" disabled={!companyUniqueId || !projectId} />
        </ValidatedField>
        <ValidatedField label="Item" required error={fieldErrors.item || undefined} shakeSignal={submitAttempts}>
          <Select value={itemId} onChange={(value) => { setItemId(value); clearError("item"); }} options={filteredItems.map((s: any) => ({ value: s.unique_id, label: s.item_name }))} placeholder={categoryId ? "Select item" : "Select category first"} disabled={!categoryId} />
        </ValidatedField>
        <ValidatedField label="Item Code">
          <Input value={selectedItem?.item_code ?? ""} placeholder="Auto-filled from item" readOnly />
        </ValidatedField>
        <ValidatedField label="Unit">
          <Input value={selectedItem?.unit ?? ""} placeholder="Auto-filled from item" readOnly />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={3}
        title={t("admin.spare_stock.section_receipt", "Receipt")}
        description={t("admin.spare_stock.section_receipt_desc", "Date, quantity, price and supplier of this purchase.")}
        columns={2}
        hasError={Boolean(fieldErrors.received_date || fieldErrors.received_quantity || fieldErrors.unit_price)}
      >
        <ValidatedField label="Received Date" required error={fieldErrors.received_date || undefined} shakeSignal={submitAttempts}>
          <Input type="date" max={new Date().toLocaleDateString("en-CA")} value={receivedDate} onChange={(e) => { setReceivedDate(e.target.value); clearError("received_date"); }} placeholder="Enter received date" />
        </ValidatedField>
        <ValidatedField label="Received Quantity" required error={fieldErrors.received_quantity || undefined} shakeSignal={submitAttempts}>
          <Input type="number" min="1" step="1" value={receivedQuantity} onChange={(e) => { const value = e.target.value; if (value === "" || Number(value) >= 0) { setReceivedQuantity(value); clearError("received_quantity"); } }} placeholder="Enter received quantity" />
        </ValidatedField>
        <ValidatedField label="Unit Price" required error={fieldErrors.unit_price || undefined} shakeSignal={submitAttempts}>
          <Input type="number" min="0" step="0.01" value={unitPrice} onChange={(e) => { const value = e.target.value; if (value === "" || Number(value) >= 0) { setUnitPrice(value); clearError("unit_price"); } }} placeholder="Enter unit price" />
        </ValidatedField>
        <ValidatedField label="Total Amount">
          <Input value={totalAmount} placeholder="Calculated automatically" readOnly />
        </ValidatedField>
        <ValidatedField label="Supplier">
          <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Enter supplier" />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={4}
        title={t("admin.spare_stock.section_document", "Document & notes")}
        description={t("admin.spare_stock.section_document_desc", "Purchase document, remarks and record status.")}
        columns={2}
      >
        <ValidatedField label="Purchase Document" full={Boolean(previewUrl)}>
          <Input
            type="file"
            accept="image/*,.pdf,.doc,.docx"
            onChange={(e) => setDocumentFile(e.target.files?.[0] ?? null)}
          />
        </ValidatedField>
        {previewUrl && (
          <div className="flex items-center gap-3 sm:col-span-full">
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
        <ValidatedField label="Remarks">
          <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Enter remarks" />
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

  const title = isEdit ? "Edit Spare Stock Received" : "Add Spare Stock Received";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.spare_stock.drawer_desc", "Record a spare-parts purchase; it adds to current stock.")}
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
