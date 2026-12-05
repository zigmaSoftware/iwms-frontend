import type { ApiError } from "./types";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { Check, ImageIcon, Upload, X } from "lucide-react";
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


import { companyApi } from "@/helpers/admin";
import { API_ROOT } from "@/api";
import { companySchema } from "@/schemas/superadminMasters/company.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";


const { encSuperAdminMaster: encSuperAdminMasters, encCompanyCreation } = getEncryptedRoute();

const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encSuperAdminMasters, encCompanyCreation);
const MAX_LOGO_SIZE = 2 * 1024 * 1024;

const resolveMediaUrl = (value?: string | null) => {
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  
  try {
    const origin = new URL(API_ROOT).origin;
    return `${origin}${value.startsWith("/") ? value : `/${value}`}`;
  } catch {
    return value;
  }
};

export type CompanyFormProps = {
  /** "page" (default) = routed /new and /:id/edit; "drawer" = slide-over from the list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stays mounted so it can animate out). */
  open?: boolean;
  /** Drawer only: record to edit; omit to add. */
  recordId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

function CompanyListForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: CompanyFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [isActive, setIsActive] = useState(true); // default active on create
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();
  const params = useParams();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

  // Fetch existing data if editing
  useEffect(() => {
    if (isEdit) {
      companyApi.read(id as string)
        .then((record) => {
          setName(record.name);
          setIsActive(record.is_active);
          setLogoPreview(resolveMediaUrl(record.company_logo));
        })
        .catch((err) => {
          console.error("Error fetching company:", err);
          Swal.fire({
            icon: "error",
            title: t("common.error"),
            text: err.response?.data?.detail || t("common.load_failed"),
          });
        });
    }
  }, [id, isEdit, t]);

  useEffect(() => {
    if (!logoFile) return;
    const previewUrl = URL.createObjectURL(logoFile);
    setLogoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [logoFile]);

  // Handle save
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // 🔹 Basic validation BEFORE enabling loading or API call
    const fieldValues = { name, is_active: isActive };
    const validation = parseWithSchema(companySchema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire({
        icon: "warning",
        title: t("common.warning"),
        text: t("common.missing_fields"),
        confirmButtonColor: "#3085d6",
      });
      return; // Stop here if validation fails
    }
    setFieldErrors({});
    setLoading(true);

    try {
      const payload = { name, is_active: isActive };

      if (isEdit) {
        if (logoFile) {
          const formData = new FormData();
          formData.append("name", name);
          formData.append("is_active", String(isActive));
          formData.append("company_logo", logoFile);
          await companyApi.uploadUpdate(id as string, formData);
        } else {
          await companyApi.update(id as string, payload);
        }
        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        if (logoFile) {
          const formData = new FormData();
          formData.append("name", name);
          formData.append("is_active", String(isActive));
          formData.append("company_logo", logoFile);
          await companyApi.upload(formData);
        } else {
          await companyApi.create(payload);
        }
        Swal.fire({
          icon: "success",
          title: t("common.added_success"),
          timer: 1500,
          showConfirmButton: false,
        });
      }

      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (error: unknown) {
      console.error("Failed to save:", error);

      const data = (error as ApiError).response?.data;
      let message = t("common.save_failed_desc");

      if (typeof data === "object" && data !== null) {
        message = Object.entries(data)
          .map(([key, val]) => {
            const value = Array.isArray(val) ? val.join(", ") : String(val);
            return `${key}: ${value}`;
          })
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
      setLoading(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH);
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.company_form.section_details", "Company details")}
        description={t("admin.company_form.section_details_desc", "Name and status")}
        columns={2}
        hasError={Boolean(fieldErrors.name)}
      >
        <ValidatedField
          label={t("common.item_name", { item: t("admin.nav.company") })}
          htmlFor="companyName"
          required
          error={fieldErrors.name || undefined}
          valid={!fieldErrors.name && name.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            id="companyName"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, name: "" }));
            }}
            placeholder={t("common.enter_item_name", {
              item: t("admin.nav.company"),
            })}
            className="input-validate w-full"
            required
          />
        </ValidatedField>

        <ValidatedField label={t("common.status")} htmlFor="isActive" required>
          <Select
            value={isActive ? "true" : "false"}
            onValueChange={(val) => setIsActive(val === "true")}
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
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.company.logo", { defaultValue: "Company Logo" })}
        description={t("admin.company_form.section_logo_desc", "Shown in the app header for this company")}
        columns={1}
      >
        <ValidatedField full>
        <div className="flex flex-col gap-4 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 sm:flex-row sm:items-center dark:border-white/15 dark:bg-white/[0.03]">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white">
            {logoPreview ? (
              <img
                src={logoPreview}
                alt="Company logo preview"
                className="h-full w-full object-contain"
              />
            ) : (
              <ImageIcon className="h-8 w-8 text-gray-400" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="companyLogo"
                className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
              >
                <Upload className="h-4 w-4" />
                {logoFile ? "Change Logo" : "Upload Logo"}
              </label>

              {logoFile ? (
                <button
                  type="button"
                  onClick={() => {
                    setLogoFile(null);
                    setLogoPreview("");
                    if (logoInputRef.current) logoInputRef.current.value = "";
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                >
                  <X className="h-4 w-4" />
                  Remove
                </button>
              ) : null}
            </div>

            <p className="mt-2 truncate text-sm text-gray-600">
              {logoFile?.name || "PNG, JPG, JPEG or WEBP up to 2 MB"}
            </p>
          </div>

          <input
            ref={logoInputRef}
            id="companyLogo"
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              if (!file) {
                setLogoFile(null);
                return;
              }

              if (!file.type.startsWith("image/")) {
                Swal.fire({
                  icon: "warning",
                  title: t("common.warning"),
                  text: "Please choose a valid image file.",
                });
                event.target.value = "";
                setLogoFile(null);
                return;
              }

              if (file.size > MAX_LOGO_SIZE) {
                Swal.fire({
                  icon: "warning",
                  title: t("common.warning"),
                  text: "Company logo must be 2 MB or smaller.",
                });
                event.target.value = "";
                setLogoFile(null);
                return;
              }

              setLogoFile(file);
            }}
          />
        </div>
        </ValidatedField>
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={loading} className="rounded-lg">
        {loading ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {loading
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
    ? t("common.edit_item", { item: t("admin.nav.company") })
    : t("common.add_item", { item: t("admin.nav.company") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.company_form.drawer_desc", "Required fields are marked *.")}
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

export default CompanyListForm;
