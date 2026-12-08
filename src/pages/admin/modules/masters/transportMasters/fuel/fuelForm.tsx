import type { FuelPayload } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { Input } from "@/components/ui/input";
import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { getEncryptedRoute } from "@/utils/routeCache";
import { useTranslation } from "react-i18next";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { adminApi } from "@/helpers/admin/registry";
import { fuelSchema } from "@/schemas/masters/transportMasters/fuel.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";


const { encTransportMaster, encFuel } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encTransportMaster, encFuel);

const FUEL_FIELDS: Record<string, string[]> = {
  fuel_type: ["fuel_type", "fuel"],
  description: ["description"],
  is_active: ["is_active", "active_status", "status"],
};

export type FuelFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the Fuel list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open. */
  open?: boolean;
  /** Drawer only: the record to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

function FuelForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: FuelFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const { showField, filterPayload } = useFieldVisibility(
    "transport-master",
    "fuel",
    FUEL_FIELDS
  );

  // ── Record fetch ──────────────────────────────────────────────────────────
  const [recordData, setRecordData] = useState<any>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.fuels.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setRecordData(res);
        setLoadingRecord(false);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire({
          icon: "error",
          title: t("admin.fuel.load_failed_title"),
          text: err?.response?.data?.detail || t("common.request_failed"),
        });
      });
    return () => { cancelled = true; };
  }, [id, isEdit]);

  // ── Submitting state ──────────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── Local form state ──────────────────────────────────────────────────────
  const [fuelType, setFuelType] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  // ── Populate form in edit mode ────────────────────────────────────────────
  useEffect(() => {
    if (!isEdit || !recordData) return;
    setFuelType(recordData.fuel_type ?? "");
    setDescription(recordData.description ?? "");
    setIsActive(recordData.is_active ?? true);
  }, [isEdit, recordData]);

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const fieldValues = {
      fuel_type: fuelType,
      description,
      is_active: isActive,
    };
    const schema = requireWhenVisible(fuelSchema, showField);
    const validation = parseWithSchema(schema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire({
        icon: "warning",
        title: t("common.warning"),
        text: t("common.missing_fields"),
        confirmButtonColor: "#3085d6",
      });
      return;
    }
    setFieldErrors({});

    const rawPayload = {
      fuel_type: fuelType,
      description,
      is_active: isActive,
    };
    const payload = filterPayload(rawPayload) as unknown as FuelPayload;

    setIsSubmitting(true);
    try {
      if (isEdit && id) {
        await adminApi.fuels.update(id, payload);
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        await adminApi.fuels.create(payload);
        Swal.fire({
          icon: "success",
          title: t("common.added_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      }
      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (error: any) {
      const data = error?.response?.data;
      let message = "Something went wrong while saving.";

      if (typeof data === "object" && data !== null) {
        message = Object.entries(data)
          .map(([key, val]) => `${key}: ${(val as string[]).join(", ")}`)
          .join("\n");
      } else if (typeof data === "string") {
        message = data;
      }

      Swal.fire({
        icon: "error",
        title: t("common.save_failed"),
        text: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH);
  };

  const sections = (
    <FormSection
      index={1}
      title={t("admin.fuel.section_details", "Fuel details")}
      description={t("admin.fuel.section_details_desc", "Fuel type name, description and status.")}
      columns={2}
      hasError={Boolean(fieldErrors.fuel_type || fieldErrors.description)}
    >
      {/* Fuel Type */}
      {showField("fuel_type") && (
        <ValidatedField
          htmlFor="fuelType"
          label={t("admin.fuel.fuel_type")}
          required
          error={fieldErrors.fuel_type || undefined}
          valid={!fieldErrors.fuel_type && fuelType.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            id="fuelType"
            type="text"
            value={fuelType}
            onChange={(e) => {
              setFuelType(e.target.value);
              setFieldErrors((prev) => ({ ...prev, fuel_type: "" }));
            }}
            placeholder={t("admin.fuel.fuel_type_placeholder")}
            className="input-validate w-full"
            required
          />
        </ValidatedField>
      )}

      {/* Active Status */}
      {showField("is_active") && (
        <ValidatedField htmlFor="isActive" label={t("admin.fuel.active_status")} required>
          <Select
            id="isActive"
            value={isActive ? "true" : "false"}
            onChange={(val) => setIsActive(val === "true")}
            options={[
              { value: "true", label: t("common.active") },
              { value: "false", label: t("common.inactive") },
            ]}
            className="input-validate w-full"
            required
          />
        </ValidatedField>
      )}

      {/* Description */}
      {showField("description") && (
        <ValidatedField
          htmlFor="fuelDescription"
          label={t("common.description")}
          required
          full
          error={fieldErrors.description || undefined}
          valid={!fieldErrors.description && description.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            id="fuelDescription"
            type="text"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setFieldErrors((prev) => ({ ...prev, description: "" }));
            }}
            placeholder={t("admin.fuel.description_placeholder")}
            className="input-validate w-full"
            required
          />
        </ValidatedField>
      )}
    </FormSection>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={isSubmitting || loadingRecord} className="rounded-lg">
        {isSubmitting ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {isSubmitting
          ? isEdit
            ? t("common.updating")
            : t("common.saving")
          : isEdit
            ? t("common.update")
            : t("common.save")}
      </Button>
    </>
  );

  const title = isEdit ? t("admin.fuel.title_edit") : t("admin.fuel.title_add");

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.fuel.drawer_desc", "Fuel types used by vehicles.")}
        width="md"
        onSubmit={handleSubmit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <ComponentCard title={title}>
      <form onSubmit={handleSubmit} noValidate>
        {sections}
        {/* Sticky on phones so Save is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          {actions}
        </div>
      </form>
    </ComponentCard>
  );
}

export default FuelForm;
