import type { VehicleTypePayload } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { getEncryptedRoute } from "@/utils/routeCache";
import { adminApi } from "@/helpers/admin/registry";
import { vehicleTypeCreationSchema } from "@/schemas/masters/transportMasters/vehicleTypeCreation.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { Check } from "lucide-react";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";


const { encTransportMaster, encVehicleType } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encTransportMaster, encVehicleType);

const toStr = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value).trim();

export type VehicleTypeCreationFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the Vehicle Type list. */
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

export default function VehicleTypeCreationForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: VehicleTypeCreationFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

  const [vehicleTypeName, setVehicleTypeName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const extractErr = useCallback(
    (error: unknown): string => {
      const err = error as { response?: { data?: unknown }; message?: string };
      const data = err.response?.data;

      if (typeof data === "string") return data;
      if (data && typeof data === "object") {
        return Object.entries(data as Record<string, unknown>)
          .map(([key, value]) =>
            Array.isArray(value)
              ? `${key}: ${value.join(", ")}`
              : `${key}: ${String(value)}`
          )
          .join("\n");
      }
      if (err.message) return err.message;
      return t("common.unexpected_error");
    },
    [t]
  );

  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    adminApi.vehicleTypes.read(id)
      .then((res: any) => {
        if (cancelled) return;
        const data = res as Record<string, unknown>;
        setVehicleTypeName(toStr(data.vehicleType));
        setDescription(toStr(data.description));
        setIsActive(Boolean(data.is_active));
      })
      .catch((err: any) => {
        if (cancelled) return;
        Swal.fire(
          t("admin.vehicle_type.load_failed_title"),
          extractErr(err),
          "error"
        );
      });
    return () => { cancelled = true; };
  }, [id, isEdit]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const fieldValues = {
      vehicleType: vehicleTypeName.trim(),
      description: description.trim(),
      is_active: isActive,
    };
    const validation = parseWithSchema(vehicleTypeCreationSchema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(
        t("common.warning"),
        `${t("common.please_fill")}: ${t("admin.vehicle_type.label")}`,
        "warning"
      );
      return;
    }
    setFieldErrors({});

    const payload: VehicleTypePayload = {
      vehicleType: vehicleTypeName.trim(),
      description: description.trim() || null,
      is_active: isActive,
    };

    setIsSubmitting(true);
    try {
      if (isEdit && id) {
        await adminApi.vehicleTypes.update(id, payload);
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        await adminApi.vehicleTypes.create(payload);
        Swal.fire({
          icon: "success",
          title: t("common.added_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      }
      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (error) {
      Swal.fire(t("common.save_failed"), extractErr(error), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH);
  };

  const sections = (
    <FormSection
      index={1}
      title={t("admin.vehicle_type.section_details", "Vehicle type details")}
      description={t("admin.vehicle_type.section_details_desc", "Name, status and an optional description.")}
      columns={2}
      hasError={Boolean(fieldErrors.vehicleType)}
    >
      {/* Vehicle Type Name */}
      <ValidatedField
        label={t("admin.vehicle_type.label")}
        required
        error={fieldErrors.vehicleType || undefined}
        valid={!fieldErrors.vehicleType && vehicleTypeName.trim().length > 0}
        shakeSignal={submitAttempts}
      >
        <Input
          value={vehicleTypeName}
          onChange={(e) => {
            setVehicleTypeName(e.target.value);
            setFieldErrors((prev) => ({ ...prev, vehicleType: "" }));
          }}
          placeholder={t("admin.vehicle_type.placeholder")}
          required
        />
      </ValidatedField>

      {/* Status */}
      <ValidatedField label={t("common.status")} required>
        <Select
          value={isActive ? "true" : "false"}
          onValueChange={(value) => setIsActive(value === "true")}
        >
          <SelectTrigger className="input-validate w-full">
            <SelectValue placeholder={t("common.select_status")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="true">{t("common.active")}</SelectItem>
            <SelectItem value="false">{t("common.inactive")}</SelectItem>
          </SelectContent>
        </Select>
      </ValidatedField>

      {/* Description */}
      <ValidatedField label={t("common.description")} full>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("common.description_optional")}
          rows={3}
          className="w-full resize-none rounded-md border border-input bg-transparent p-2 text-sm outline-none transition-shadow focus:border-green-500 focus:ring-4 focus:ring-green-100 dark:focus:ring-green-500/20"
        />
      </ValidatedField>
    </FormSection>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={isSubmitting} className="rounded-lg">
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

  const title = isEdit
    ? t("admin.vehicle_type.title_edit")
    : t("admin.vehicle_type.title_add");

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.vehicle_type.drawer_desc", "Vehicle categories used when registering vehicles.")}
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
