import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";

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
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";

import { adminApi } from "@/helpers/admin/registry";
import { mainScreenTypeSchema } from "@/schemas/superadmin/screenManagement/mainScreenType.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

/* ------------------------------
    ROUTES
------------------------------ */
const { encAdmins, encMainScreenType } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encAdmins, encMainScreenType);

const firstErrorMessage = (value: unknown): string | undefined => {
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  if (typeof value === "string") return value;
  return undefined;
};

export type MainScreenTypeFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (kept mounted so it can animate out). */
  open?: boolean;
  /** Drawer only: the record to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

/* ==========================================================
    COMPONENT
========================================================== */
export default function MainScreenTypeForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: MainScreenTypeFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

  const [typeName, setTypeName] = useState("");
  const [isActive, setIsActive] = useState(true);

  const [recordData, setRecordData] = useState<any>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  /* ==========================================================
      EDIT MODE — LOAD RECORD
  ========================================================== */
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.mainScreenTypes.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setRecordData(res);
        setLoadingRecord(false);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire({ icon: "error", title: t("common.error"), text: String(err?.response?.data ?? err?.message ?? "Load failed") });
      });
    return () => { cancelled = true; };
  }, [id, isEdit]);

  useEffect(() => {
    if (!recordData) return;
    const data = recordData;
    setTypeName(data.type_name ?? "");
    setIsActive(Boolean(data.is_active));
  }, [recordData]);

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH);
  };

  /* ==========================================================
      SUBMIT HANDLER
  ========================================================== */
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const validation = parseWithSchema(mainScreenTypeSchema, {
      type_name: typeName.trim(),
      is_active: isActive,
    });
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(t("common.warning"), t("common.missing_fields"), "warning");
      return;
    }
    setFieldErrors({});

    setIsSubmitting(true);
    try {
      const payload = {
        type_name: typeName.trim(),
        is_active: isActive,
      };

      if (isEdit && id) {
        await adminApi.mainScreenTypes.update(id, payload);
        Swal.fire(t("common.success"), t("common.updated_success"), "success");
      } else {
        await adminApi.mainScreenTypes.create(payload);
        Swal.fire(t("common.success"), t("common.added_success"), "success");
      }

      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (err: unknown) {
      const errorData =
        (err as { response?: { data?: Record<string, unknown> } })?.response
          ?.data ?? {};

      const message =
        firstErrorMessage(errorData.type_name) ||
        firstErrorMessage(errorData.detail) ||
        t("common.save_failed_desc");

      Swal.fire(t("common.save_failed"), message, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ==========================================================
      JSX
  ========================================================== */
  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.main_screen_type_form.section_details", "Type details")}
        description={t(
          "admin.main_screen_type_form.section_details_desc",
          "The top-level menu group and whether it is in use.",
        )}
        columns={2}
        hasError={Boolean(fieldErrors.type_name)}
      >
        <ValidatedField
          label={t("common.item_name", { item: t("admin.nav.main_screen_type") })}
          required
          error={fieldErrors.type_name || undefined}
          valid={!fieldErrors.type_name && typeName.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            value={typeName}
            onChange={(e) => {
              setTypeName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, type_name: "" }));
            }}
            placeholder={t("common.enter_item_name", {
              item: t("admin.nav.main_screen_type"),
            })}
            className="input-validate w-full"
            disabled={loadingRecord}
            required
          />
        </ValidatedField>

        <ValidatedField label={t("common.status")} required>
          <Select
            value={isActive ? "true" : "false"}
            onValueChange={(v) => setIsActive(v === "true")}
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
      </FormSection>
    </div>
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
    ? t("common.edit_item", { item: t("admin.nav.main_screen_type") })
    : t("common.add_item", { item: t("admin.nav.main_screen_type") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t(
          "admin.main_screen_type_form.drawer_desc",
          "Main screen types group main screens in the navigation menu.",
        )}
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
