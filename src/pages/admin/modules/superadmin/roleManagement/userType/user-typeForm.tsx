import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useLocation} from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getEncryptedRoute } from "@/utils/routeCache";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { adminApi } from "@/helpers/admin/registry";
import { userTypeSchema } from "@/schemas/superadmin/roleManagement/userType.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import ComponentCard from "@/components/common/ComponentCard";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";
import { FormSelect } from "@/components/common/FormSelect";

const { encAdmins, encUserType } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encAdmins, encUserType);

export type UserTypeFormProps = {
  /** "page" (default) = routed /new and /:id/edit; "drawer" = slide-over from the list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stays mounted so it can animate out). */
  open?: boolean;
  /** Drawer only: record to edit; omit to add. */
  recordId?: string | null;
  /** Drawer only: company/project the list is scoped to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function UserTypeForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: UserTypeFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const navigate = useNavigate();
  const params = useParams();
  const userTypeId = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(userTypeId);

  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const routeState = useMemo(
    () =>
      isDrawer
        ? {
            companyUniqueId: initialCompanyId ?? undefined,
            projectId: initialProjectId ?? undefined,
          }
        : pageRouteState,
    [isDrawer, initialCompanyId, initialProjectId, pageRouteState],
  );
  const {
    companyUniqueId,
    projectId,
    loggedInCompanyUniqueId,
    isSuperAdmin,
    applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({ isEdit, initialCompanyId: routeState?.companyUniqueId, initialProjectId: routeState?.projectId });

  const [recordData, setRecordData] = useState<any>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  /* -----------------------------------------------------------
     LOAD RECORD FOR EDIT
  ----------------------------------------------------------- */
  useEffect(() => {
    if (!isEdit || !userTypeId) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.userTypes.read(userTypeId)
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
  }, [userTypeId, isEdit]);

  useEffect(() => {
    if (!recordData) return;
    const data = recordData;
    setName(String((data as any).name ?? ""));
    setIsActive(Boolean((data as any).is_active));
    applyCompanyProjectFromRecord(data as unknown as Record<string, unknown>);
  }, [recordData, applyCompanyProjectFromRecord]);

  /* -----------------------------------------------------------
     SUBMIT HANDLER
  ----------------------------------------------------------- */
  const handleSubmit = async (e: any) => {
    e.preventDefault();

    const fieldValues = { name, is_active: isActive };
    const validation = parseWithSchema(userTypeSchema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      return;
    }
    setFieldErrors({});

    if (!companyUniqueId) {
      Swal.fire(
        "Error",
        !loggedInCompanyUniqueId && !isSuperAdmin
          ? "Company is not mapped to this login. Only super admin can choose a company."
          : "Company is required",
        "error"
      );
      return;
    }

    const payload = {
      name,
      is_active: isActive,
      company_id: companyUniqueId,
    };

    setIsSubmitting(true);
    try {
      if (isEdit && userTypeId) {
        await adminApi.userTypes.update(userTypeId, payload);
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        await adminApi.userTypes.create(payload);
        Swal.fire({
          icon: "success",
          title: t("common.added_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      }

      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (error: any) {
      const message =
        error?.response?.data?.name?.[0] ||
        error?.response?.data?.detail ||
        t("common.save_failed_desc");

      Swal.fire({
        icon: "error",
        title: t("common.save_failed"),
        text: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const sections = (
    <FormSection
      index={1}
      title={t("admin.user_type_form.section_details", "User type details")}
      description={t("admin.user_type_form.section_details_desc", "Name and status")}
      columns={2}
      hasError={Boolean(fieldErrors.name)}
    >
      <ValidatedField
        label={t("common.item_name", { item: t("admin.nav.user_type") })}
        htmlFor="userTypeName"
        required
        error={fieldErrors.name || undefined}
        valid={!fieldErrors.name && name.trim().length > 0}
        shakeSignal={submitAttempts}
      >
        <Input
          id="userTypeName"
          type="text"
          placeholder={t("common.enter_item_name", {
            item: t("admin.nav.user_type"),
          })}
          value={name}
          required
          onChange={(e) => {
            setName(e.target.value);
            setFieldErrors((prev) => ({ ...prev, name: "" }));
          }}
        />
      </ValidatedField>

      <ValidatedField label={t("common.status")} required>
        <FormSelect
          value={isActive ? "true" : "false"}
          onChange={(v) => setIsActive(v === "true")}
          placeholder={null}
          required
          options={[
            { label: t("common.active"), value: "true" },
            { label: t("common.inactive"), value: "false" },
          ]}
        />
      </ValidatedField>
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

  const title = isEdit
    ? t("common.edit_item", { item: t("admin.nav.user_type") })
    : t("common.add_item", { item: t("admin.nav.user_type") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.user_type_form.drawer_desc", "Required fields are marked *.")}
        width="md"
        onSubmit={(e) => void handleSubmit(e)}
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
