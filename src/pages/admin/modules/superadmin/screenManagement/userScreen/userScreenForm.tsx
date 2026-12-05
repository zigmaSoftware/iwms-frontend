import type { MainScreenOption } from "./types";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useMemo, useState, type FormEvent } from "react";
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
import { userScreenSchema } from "@/schemas/superadmin/screenManagement/userScreen.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";

/* -----------------------------------------
   ROUTES
----------------------------------------- */
const { encAdmins, encUserScreen } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encAdmins, encUserScreen);


const toText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  return String(value).trim();
};

const firstErrorMessage = (value: unknown): string | undefined => {
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  if (typeof value === "string") return value;
  return undefined;
};

/* =========================================
    FORM COMPONENT
========================================= */
export type UserScreenFormProps = {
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

export default function UserScreenForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: UserScreenFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();

  const [mainscreenId, setMainscreenId] = useState("");
  const [userScreenName, setUserScreenName] = useState("");
  const [folderName, setFolderName] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);

  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

  const [recordData, setRecordData] = useState<any>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [mainScreensList, setMainScreensList] = useState<any[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  /* =========================================
      FETCH MAIN SCREENS (dropdown)
  ========================================= */
  useEffect(() => {
    let cancelled = false;
    adminApi.mainScreens.readAll()
      .then((res: any) => {
        if (cancelled) return;
        setMainScreensList(Array.isArray(res) ? res : (res?.results ?? []));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  /* =========================================
      EDIT MODE — LOAD EXISTING RECORD
  ========================================= */
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.userScreens.read(id)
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

  // Prefill plain fields as soon as the record arrives.
  useEffect(() => {
    if (!recordData) return;
    const data = recordData;
    setUserScreenName(data.userscreen_name ?? "");
    setFolderName(data.folder_name ?? "");
    setOrderNo(String(data.order_no ?? ""));
    setDescription(data.description ?? "");
    setIsActive(Boolean(data.is_active));
  }, [recordData]);

  // Prefill the Select only once both the record AND the options list are ready
  // to avoid the race where the list arrives after the record (value renders blank).
  useEffect(() => {
    if (!recordData || mainScreensList.length === 0) return;
    setMainscreenId(String(recordData.mainscreen_id ?? ""));
  }, [recordData, mainScreensList]);

  const mainScreens = useMemo<MainScreenOption[]>(
    () =>
      mainScreensList
        .filter((x) => Boolean(x.is_active))
        .map((x) => ({
          value: toText(x.unique_id),
          label: toText(x.mainscreen_name),
        })),
    [mainScreensList]
  );

  /* =========================================
      SUBMIT HANDLER
  ========================================= */
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const validation = parseWithSchema(userScreenSchema, {
      mainscreen_id: mainscreenId,
      userscreen_name: userScreenName.trim(),
      folder_name: folderName.trim(),
      order_no: orderNo,
      description: description.trim(),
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
        mainscreen_id: mainscreenId,
        userscreen_name: userScreenName.trim(),
        folder_name: folderName.trim(),
        description: description.trim(),
        is_active: isActive,
      };

      if (isEdit && id) {
        await adminApi.userScreens.update(id, { ...payload, order_no: Number(orderNo) || 0 });
        Swal.fire(t("common.success"), t("common.updated_success"), "success");
      } else {
        await adminApi.userScreens.create(payload);
        Swal.fire(t("common.success"), t("common.added_success"), "success");
      }

      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (err: unknown) {
      const errorData =
        (err as { response?: { data?: Record<string, unknown> } })?.response
          ?.data ?? {};

      Swal.fire(
        t("common.save_failed"),
        firstErrorMessage(errorData.detail) ||
          firstErrorMessage(errorData.userscreen_name) ||
          t("common.save_failed_desc"),
        "error"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH);
  };

  /* =========================================
      JSX
  ========================================= */
  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.user_screen_form.section_placement", "Placement")}
        description={t(
          "admin.user_screen_form.section_placement_desc",
          "The main screen this screen appears under in the menu.",
        )}
        columns={2}
        hasError={Boolean(fieldErrors.mainscreen_id)}
      >
        <ValidatedField
          label={t("admin.nav.main_screen")}
          required
          error={fieldErrors.mainscreen_id || undefined}
          valid={!fieldErrors.mainscreen_id && Boolean(mainscreenId)}
          shakeSignal={submitAttempts}
        >
          <Select
            value={mainscreenId}
            onValueChange={(val) => {
              setMainscreenId(val);
              setFieldErrors((prev) => ({ ...prev, mainscreen_id: "" }));
            }}
          >
            <SelectTrigger className="input-validate w-full">
              <SelectValue
                placeholder={t("common.select_item_placeholder", {
                  item: t("admin.nav.main_screen"),
                })}
              />
            </SelectTrigger>
            <SelectContent>
              {mainScreens.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ValidatedField>

        {/* Order No (edit only — backend auto-assigns on create) */}
        {isEdit ? (
          <ValidatedField label={t("common.order_no")} error={fieldErrors.order_no || undefined} shakeSignal={submitAttempts}>
            <Input
              type="number"
              value={orderNo}
              onChange={(e) => setOrderNo(e.target.value)}
              placeholder={t("common.order_no_placeholder")}
              className="input-validate w-full"
              disabled={loadingRecord}
            />
          </ValidatedField>
        ) : null}
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.user_screen_form.section_details", "Screen details")}
        description={t(
          "admin.user_screen_form.section_details_desc",
          "Its name, the folder the page lives in, and whether it is in use.",
        )}
        columns={2}
        hasError={Boolean(fieldErrors.userscreen_name || fieldErrors.folder_name)}
      >
        <ValidatedField
          label={t("common.item_name", { item: t("admin.nav.user_screen") })}
          required
          error={fieldErrors.userscreen_name || undefined}
          valid={!fieldErrors.userscreen_name && userScreenName.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            value={userScreenName}
            onChange={(e) => {
              setUserScreenName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, userscreen_name: "" }));
            }}
            placeholder={t("common.enter_item_name", {
              item: t("admin.nav.user_screen"),
            })}
            required
            className="input-validate w-full"
          />
        </ValidatedField>

        <ValidatedField
          label={t("common.folder_path")}
          required
          error={fieldErrors.folder_name || undefined}
          valid={!fieldErrors.folder_name && folderName.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            value={folderName}
            onChange={(e) => {
              setFolderName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, folder_name: "" }));
            }}
            placeholder={t("common.folder_path_placeholder")}
            required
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

        <ValidatedField label={t("common.description")} full error={fieldErrors.description || undefined} shakeSignal={submitAttempts}>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("common.description_optional")}
            className="input-validate w-full"
          />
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
    ? t("common.edit_item", { item: t("admin.nav.user_screen") })
    : t("common.add_item", { item: t("admin.nav.user_screen") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t(
          "admin.user_screen_form.drawer_desc",
          "User screens are the pages listed under a main screen.",
        )}
        width="lg"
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
