import { useEffect, useMemo, useState } from "react";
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
import type { SpareStockSummaryRow } from "../spareStock/types";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

const TRANSACTION_TYPE_OPTIONS = [
  { value: "ISSUE", label: "Issue" },
  { value: "RETURN", label: "Return" },
];

export type SpareIssueCreationFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the Spare Issue list. */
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

export default function SpareIssueCreationForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: SpareIssueCreationFormProps = {}) {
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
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

  const requiredMessage = t("common.field_required", "This field is required.");
  const clearError = (key: string) => setFieldErrors((prev) => ({ ...prev, [key]: "" }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyUniqueId || !projectId || !vehicleId || !itemId || !transactionDate || !quantity) {
      setFieldErrors({
        company: companyUniqueId ? "" : requiredMessage,
        project: projectId ? "" : requiredMessage,
        vehicle: vehicleId ? "" : requiredMessage,
        item: itemId ? "" : requiredMessage,
        transaction_date: transactionDate ? "" : requiredMessage,
        quantity: quantity ? "" : requiredMessage,
      });
      setSubmitAttempts((count) => count + 1);
      Swal.fire("Required fields", "Please complete all required fields.", "warning");
      return;
    }
    if (exceedsStock) {
      setSubmitAttempts((count) => count + 1);
      Swal.fire("Not enough stock", `Only ${Math.max(availableStock ?? 0, 0)} ${itemStock?.unit ?? ""} available for this item.`, "warning");
      return;
    }
    setFieldErrors({});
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
      if (onSaved) onSaved();
      else navigate(listPath);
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

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(listPath);
  };

  const quantityError = fieldErrors.quantity
    || (exceedsStock ? t("admin.spare_issue.exceeds_stock", "Quantity is more than the available stock.") : "");

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.spare_issue.section_organisation", "Organisation")}
        description={t("admin.spare_issue.section_organisation_desc", "Company and project for this transaction.")}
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
        title={t("admin.spare_issue.section_transaction", "Transaction")}
        description={t("admin.spare_issue.section_transaction_desc", "Vehicle, item, date, type and quantity issued or returned.")}
        columns={2}
        hasError={Boolean(fieldErrors.vehicle || fieldErrors.item || fieldErrors.transaction_date || quantityError)}
      >
        <ValidatedField label="Vehicle" required error={fieldErrors.vehicle || undefined} shakeSignal={submitAttempts}>
          <Select value={vehicleId} onChange={(value) => { setVehicleId(value); clearError("vehicle"); }} options={vehicleOptions} placeholder="Select vehicle" disabled={!companyUniqueId || !projectId} />
        </ValidatedField>
        <ValidatedField label="Item" required error={fieldErrors.item || undefined} shakeSignal={submitAttempts}>
          <Select value={itemId} onChange={(value) => { setItemId(value); clearError("item"); }} options={itemOptions} placeholder="Select item" disabled={!companyUniqueId || !projectId} />
        </ValidatedField>
        <ValidatedField label="Transaction Date" required error={fieldErrors.transaction_date || undefined} shakeSignal={submitAttempts}>
          <Input type="date" max={new Date().toLocaleDateString("en-CA")} value={transactionDate} onChange={(e) => { setTransactionDate(e.target.value); clearError("transaction_date"); }} placeholder="Enter transaction date" />
        </ValidatedField>
        <ValidatedField label="Transaction Type" required>
          <Select value={transactionTypeId} onChange={setTransactionTypeId} options={transactionTypeOptions} placeholder="Select transaction type" />
        </ValidatedField>
        <ValidatedField
          label="Quantity"
          required
          error={quantityError || undefined}
          shakeSignal={submitAttempts}
          hint={availableStock !== null ? (
            <span>
              Available stock: <span className="font-semibold">{availableStock} {itemStock?.unit}</span>
            </span>
          ) : undefined}
        >
          <Input type="number" min="1" step="1" value={quantity} onChange={(e) => { const value = e.target.value; if (value === "" || Number(value) >= 0) { setQuantity(value); clearError("quantity"); } }} placeholder="Enter quantity" />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={3}
        title={t("admin.spare_issue.section_notes", "Notes & status")}
        description={t("admin.spare_issue.section_notes_desc", "Optional remarks and record status.")}
        columns={2}
      >
        <ValidatedField label="Remarks">
          <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Enter remarks" />
        </ValidatedField>
        <ValidatedField label="Status">
          <Select value={isActive ? "true" : "false"} onChange={(value) => setIsActive(value === "true")} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} />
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

  const title = isEdit ? "Edit Spare Issue / Return" : "Add Spare Issue / Return";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.spare_issue.drawer_desc", "Issue spares to a vehicle or record a return to stock.")}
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
