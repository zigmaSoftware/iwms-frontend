import type { ContinentPayload } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslation } from "react-i18next";

import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { adminApi } from "@/helpers/admin/registry";
import { getEncryptedRoute } from "@/utils/routeCache";
import type { ContinentEditorProps } from "./types";
import { continentSchema } from "@/schemas/superadmin/commonMasters/continent.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";

const { encMasters, encContinents } = getEncryptedRoute();

const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encMasters, encContinents);

const CONTINENT_FIELDS: Record<string, string[]> = {
  name: ["name"],
  is_active: ["is_active"],
};


const extractErrorMessage = (error: unknown, fallback: string) => {
  const data = (error as { response?: { data?: unknown } }).response?.data;

  if (typeof data === "string") {
    return data;
  }

  if (Array.isArray(data)) {
    return data.join(", ");
  }

  if (data && typeof data === "object") {
    return Object.entries(data as Record<string, unknown>)
      .map(([key, value]) =>
        `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`
      )
      .join("\n");
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
};

type ContinentEditorShellProps = ContinentEditorProps & {
  variant: "page" | "drawer";
  open: boolean;
  title: string;
};

function ContinentEditor({
  initialPayload,
  isEdit,
  isSubmitting,
  onCancel,
  onSubmit,
  variant,
  open,
  title,
}: ContinentEditorShellProps) {
  const { t } = useTranslation();
  const { showField, filterPayload } =
    useFieldVisibility("masters", "continents", CONTINENT_FIELDS);
  const [name, setName] = useState(initialPayload.name);
  const [isActive, setIsActive] = useState(initialPayload.is_active);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const fieldValues = {
      name: trimmedName,
      is_active: isActive,
    };

    const schema = requireWhenVisible(continentSchema, showField);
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
      name: trimmedName,
      is_active: isActive,
    };

    await onSubmit(filterPayload(rawPayload) as ContinentPayload);
  };

  const sections = (
    <FormSection
      index={1}
      title={t("admin.continent_form.section_details", "Continent details")}
      description={t("admin.continent_form.section_details_desc", "Name and status")}
      columns={2}
      hasError={Boolean(fieldErrors.name)}
    >
      {showField("name") && (
        <ValidatedField
          label={t("common.item_name", { item: t("admin.nav.continent") })}
          htmlFor="continentName"
          required
          error={fieldErrors.name || undefined}
          valid={!fieldErrors.name && name.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            id="continentName"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, name: "" }));
            }}
            placeholder={t("common.enter_item_name", {
              item: t("admin.nav.continent"),
            })}
            className="input-validate w-full"
            disabled={isSubmitting}
            required
          />
        </ValidatedField>
      )}

      {showField("is_active") && (
        <ValidatedField label={t("common.status")} htmlFor="isActive" required>
          <Select
            value={isActive ? "true" : "false"}
            onValueChange={(value) => setIsActive(value === "true")}
            disabled={isSubmitting}
          >
            <SelectTrigger className="input-validate w-full" id="isActive">
              <SelectValue placeholder={t("common.select_status")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{t("common.active")}</SelectItem>
              <SelectItem value="false">{t("common.inactive")}</SelectItem>
            </SelectContent>
          </Select>
        </ValidatedField>
      )}
    </FormSection>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={onCancel} className="rounded-lg">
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

  if (variant === "drawer") {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) onCancel();
        }}
        title={title}
        description={t("admin.continent_form.drawer_desc", "Required fields are marked *.")}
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

export type ContinentFormProps = {
  /** "page" (default) = routed /new and /:id/edit; "drawer" = slide-over from the list. */
  variant?: "page" | "drawer";
  open?: boolean;
  recordId?: string | null;
  onCancel?: () => void;
  onSaved?: () => void;
};

function ContinentForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: ContinentFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const { applyCompanyProjectFromRecord } = useCompanyProjectSelection({
    isEdit,
  });

  const [recordData, setRecordData] = useState<any>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const title = isEdit
    ? t("common.edit_item", { item: t("admin.nav.continent") })
    : t("common.add_item", { item: t("admin.nav.continent") });

  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    adminApi.continents.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setRecordData(res);
        setLoadingRecord(false);
        applyCompanyProjectFromRecord(res as unknown as Record<string, unknown>);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire({ icon: "error", title: t("common.error"), text: extractErrorMessage(err, t("common.load_failed")) });
      });
    return () => { cancelled = true; };
  }, [id, isEdit]);

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH);
  };

  const submitContinent = async (payload: ContinentPayload) => {
    setIsSubmitting(true);
    try {
      if (isEdit) {
        await adminApi.continents.update(id as string, payload);
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        await adminApi.continents.create(payload);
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
      Swal.fire({
        icon: "error",
        title: t("common.save_failed"),
        text: extractErrorMessage(error, t("common.save_failed_desc")),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isEdit && loadingRecord && !recordData) {
    if (isDrawer) {
      return (
        <FormDrawer open={open} onOpenChange={(next) => { if (!next) closeForm(); }} title={title} width="md">
          <div className="p-2 text-sm text-gray-500">{t("common.loading")}</div>
        </FormDrawer>
      );
    }
    return (
      <ComponentCard title={title}>
        <div className="p-6 text-sm text-gray-500">{t("common.loading")}</div>
      </ComponentCard>
    );
  }

  const initialPayload: ContinentPayload = recordData
    ? {
        name: String(recordData.name ?? ""),
        is_active: Boolean(recordData.is_active),
      }
    : {
        name: "",
        is_active: true,
      };

  const formKey = isEdit
    ? String(recordData?.unique_id ?? id)
    : "new-continent";

  return (
    <ContinentEditor
      key={formKey}
      initialPayload={initialPayload}
      isEdit={isEdit}
      isSubmitting={isSubmitting}
      onCancel={closeForm}
      onSubmit={submitContinent}
      variant={variant}
      open={open}
      title={title}
    />
  );
}

export default ContinentForm;
