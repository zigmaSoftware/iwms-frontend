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
import { userScreenActionSchema } from "@/schemas/superadmin/screenManagement/userScreenAction.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

/* ------------------------------
    ROUTES
------------------------------ */
const { encAdmins, encUserScreenAction } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encAdmins, encUserScreenAction);

const firstErrorMessage = (value: unknown): string | undefined => {
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  if (typeof value === "string") return value;
  return undefined;
};

export type UserScreenActionFormProps = {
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
export default function UserScreenActionForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: UserScreenActionFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const [actionName, setActionName] = useState("");
  const [variableName, setVariableName] = useState("");
  const [isActive, setIsActive] = useState(true);

  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

  const [recordData, setRecordData] = useState<any>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  /* ==========================================================
      FETCH EDIT DATA
  ========================================================== */
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.userScreenActions.read(id)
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
    setActionName(data.action_name || "");
    setVariableName(data.variable_name || "");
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

    const validation = parseWithSchema(userScreenActionSchema, {
      action_name: actionName.trim(),
      variable_name: variableName.trim(),
      is_active: isActive,
    });
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(t("common.warning"), t("common.missing_fields"), "warning");
      return;
    }
    setFieldErrors({});

    const payload = {
      action_name: actionName.trim(),
      variable_name: variableName.trim(),
      is_active: isActive,
    };

    setIsSubmitting(true);
    try {
      if (isEdit && id) {
        await adminApi.userScreenActions.update(id, payload);
        Swal.fire(t("common.success"), t("common.updated_success"), "success");
      } else {
        await adminApi.userScreenActions.create(payload);
        Swal.fire(t("common.success"), t("common.added_success"), "success");
      }

      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (err: unknown) {
      const errorData =
        (err as { response?: { data?: Record<string, unknown> } })?.response
          ?.data ?? {};

      const message =
        firstErrorMessage(errorData.action_name) ||
        firstErrorMessage(errorData.variable_name) ||
        firstErrorMessage(errorData.detail) ||
        t("common.unexpected_error");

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
        title={t("admin.user_screen_action.section_details", "Action details")}
        description={t(
          "admin.user_screen_action.section_details_desc",
          "The action's display name and the variable the app checks for it.",
        )}
        columns={2}
        hasError={Boolean(fieldErrors.action_name || fieldErrors.variable_name)}
      >
        <ValidatedField
          label={t("common.action_name")}
          required
          error={fieldErrors.action_name || undefined}
          valid={!fieldErrors.action_name && actionName.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            value={actionName}
            onChange={(e) => {
              setActionName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, action_name: "" }));
            }}
            placeholder={t("admin.user_screen_action.action_placeholder")}
            required
            disabled={loadingRecord}
            className="input-validate w-full"
          />
        </ValidatedField>

        <ValidatedField
          label={t("common.variable_name")}
          required
          error={fieldErrors.variable_name || undefined}
          valid={!fieldErrors.variable_name && variableName.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            value={variableName}
            onChange={(e) => {
              setVariableName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, variable_name: "" }));
            }}
            placeholder={t("admin.user_screen_action.variable_placeholder")}
            required
            disabled={loadingRecord}
            className="input-validate w-full"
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
    ? t("common.edit_item", { item: t("admin.nav.user_screen_action") })
    : t("common.add_item", { item: t("admin.nav.user_screen_action") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t(
          "admin.user_screen_action.drawer_desc",
          "Actions (add, edit, view …) are granted per screen in screen permissions.",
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
