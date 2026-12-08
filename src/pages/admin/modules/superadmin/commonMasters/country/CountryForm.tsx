import { createCrudRoutePaths } from "@/utils/routePaths";
/* eslint-disable @typescript-eslint/no-explicit-any */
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
import { getEncryptedRoute } from "@/utils/routeCache";
import { useTranslation } from "react-i18next";
import type { SelectOption } from "@/types";

import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useScopedContinents } from "@/hooks/useScopedLocationOptions";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { continentApi, countryApi } from "@/helpers/admin";
import { countrySchema } from "@/schemas/superadmin/commonMasters/country.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const { encMasters, encCountries } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encMasters, encCountries);

const COUNTRY_FIELDS: Record<string, string[]> = {
  continent_id: ["continent_id"],
  name: ["name"],
  mob_code: ["mob_code"],
  currency: ["currency"],
  is_active: ["is_active"],
};

const normalizeNull = (v: any): string | null => {
  if (v === undefined || v === null) return null;
  if (typeof v === "object") return normalizeNull(v.unique_id ?? v.id ?? v.value);
  const s = String(v).trim();
  return s || null;
};

/** Try ID match first; fall back to label/name match */
const resolveId = (
  items: SelectOption[],
  id: string | null,
  name?: string | null
): string | null => {
  if (id && items.some((x) => x.value === id)) return id;
  if (!name) return id;
  const normalName = name.trim().toLowerCase();
  return items.find((x) => x.label.trim().toLowerCase() === normalName)?.value ?? id;
};

export type CountryFormProps = {
  /** "page" (default) = routed /new and /:id/edit; "drawer" = slide-over from the list. */
  variant?: "page" | "drawer";
  open?: boolean;
  recordId?: string | null;
  onCancel?: () => void;
  onSaved?: () => void;
};

export default function CountryForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: CountryFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const { showField, filterPayload } =
    useFieldVisibility("masters", "countries", COUNTRY_FIELDS);
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const { applyCompanyProjectFromRecord } = useCompanyProjectSelection({ isEdit });

  /* ── form fields ── */
  const [name, setName] = useState("");
  const [mobCode, setMobCode] = useState("");
  const [currency, setCurrency] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [continentId, setContinentId] = useState("");

  /* ── dropdown data: scoped to the logged-in staff's assigned states'
     continents, same convention as company/project ── */
  const { options: continents, singleValue: singleContinentId } = useScopedContinents(continentApi);

  /* ── pending for edit prefill ── */
  const [pendingContinentId, setPendingContinentId] = useState("");
  const [pendingContinentName, setPendingContinentName] = useState("");

  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  /* ── apply pending continent once options load ── */
  useEffect(() => {
    if (!pendingContinentId || continents.length === 0) return;
    const resolved = resolveId(continents, pendingContinentId, pendingContinentName);
    if (resolved) {
      setContinentId(resolved);
      setPendingContinentId("");
      setPendingContinentName("");
    }
  }, [pendingContinentId, pendingContinentName, continents]);

  /* ── create mode: prefill the only assigned continent, same as a single
     project auto-selecting itself ── */
  useEffect(() => {
    if (isEdit || !singleContinentId) return;
    setContinentId((prev) => prev || singleContinentId);
  }, [isEdit, singleContinentId]);

  /* ── edit mode: fetch record ── */
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    countryApi.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        setName(res.name ?? "");
        setIsActive(Boolean(res.is_active));
        setMobCode(res.mob_code ?? "");
        setCurrency(res.currency ?? "");
        applyCompanyProjectFromRecord(res as Record<string, unknown>);

        const rawContId = normalizeNull(
          res.continent_id ?? res.continent_unique_id ?? res.continent
        );
        const contName = res.continent_name ?? null;

        if (rawContId) {
          /* Try immediate resolve if continents already loaded */
          const resolved = resolveId(continents, rawContId, contName);
          if (resolved && continents.length > 0) {
            setContinentId(resolved);
          } else {
            setPendingContinentId(rawContId);
            setPendingContinentName(contName ?? "");
          }
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire({ icon: "error", title: t("common.error"), text: String(err?.response?.data ?? err?.message ?? t("common.load_failed")) });
      });
    return () => { cancelled = true; };
  }, [id, isEdit]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const fieldValues = {
      name: name.trim(),
      continent_id: continentId,
      mob_code: mobCode.trim(),
      currency: currency.trim(),
      is_active: isActive,
    };

    const schema = requireWhenVisible(countrySchema, showField);
    const validation = parseWithSchema(schema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire({ icon: "warning", title: t("common.warning"), text: t("common.missing_fields") });
      return;
    }
    setFieldErrors({});

    setIsSubmitting(true);
    try {
      const rawPayload = {
        name: name.trim(),
        continent_id: continentId,
        is_active: isActive,
        mob_code: mobCode.trim(),
        currency: currency.trim(),
      };
      const payload = filterPayload(rawPayload) as typeof rawPayload;

      if (isEdit && id) {
        await countryApi.update(id, payload);
        Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      } else {
        await countryApi.create(payload);
        Swal.fire({ icon: "success", title: t("common.added_success"), timer: 1500, showConfirmButton: false });
      }
      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (error: any) {
      const data = error?.response?.data;
      const msg = typeof data === "string" ? data :
        data && typeof data === "object" ? Object.entries(data as Record<string, unknown>).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`).join("\n") :
        error?.message ?? t("common.save_failed_desc");
      Swal.fire({ icon: "error", title: t("common.save_failed"), text: msg });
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
      title={t("admin.country_form.section_details", "Country details")}
      description={t("admin.country_form.section_details_desc", "Continent, name, dialling code, currency and status")}
      columns={2}
      hasError={Boolean(
        fieldErrors.continent_id || fieldErrors.name || fieldErrors.mob_code || fieldErrors.currency,
      )}
    >
      {showField("continent_id") && (
        <ValidatedField
          label={t("admin.nav.continent")}
          htmlFor="continent"
          required
          error={fieldErrors.continent_id || undefined}
          shakeSignal={submitAttempts}
        >
          <Select
            value={continentId}
            onValueChange={(val) => {
              setContinentId(val);
              setFieldErrors((prev) => ({ ...prev, continent_id: "" }));
            }}
          >
            <SelectTrigger id="continent" className="w-full">
              <SelectValue placeholder={t("common.select_item_placeholder", { item: t("admin.nav.continent") })} />
            </SelectTrigger>
            <SelectContent>
              {continents.map((c) => (
                <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ValidatedField>
      )}

      {showField("name") && (
        <ValidatedField
          label={t("common.item_name", { item: t("admin.nav.country") })}
          htmlFor="countryName"
          required
          error={fieldErrors.name || undefined}
          valid={!fieldErrors.name && name.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            id="countryName"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, name: "" }));
            }}
            placeholder={t("common.enter_item_name", { item: t("admin.nav.country") })}
            required
          />
        </ValidatedField>
      )}

      {showField("mob_code") && (
        <ValidatedField
          label={t("common.mobile_code")}
          htmlFor="mobile_code"
          required
          error={fieldErrors.mob_code || undefined}
          shakeSignal={submitAttempts}
        >
          <Input
            id="mobile_code"
            type="number"
            value={mobCode}
            onChange={(e) => {
              setMobCode(e.target.value);
              setFieldErrors((prev) => ({ ...prev, mob_code: "" }));
            }}
            placeholder={t("common.mobile_code_placeholder")}
          />
        </ValidatedField>
      )}

      {showField("currency") && (
        <ValidatedField
          label={t("common.currency")}
          htmlFor="currency"
          required
          error={fieldErrors.currency || undefined}
          shakeSignal={submitAttempts}
        >
          <Input
            id="currency"
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value);
              setFieldErrors((prev) => ({ ...prev, currency: "" }));
            }}
            placeholder={t("common.currency_placeholder")}
          />
        </ValidatedField>
      )}

      {showField("is_active") && (
        <ValidatedField label={t("common.status")} required>
          <Select value={isActive ? "true" : "false"} onValueChange={(v) => setIsActive(v === "true")}>
            <SelectTrigger className="w-full"><SelectValue placeholder={t("common.select_status")} /></SelectTrigger>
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
    ? t("common.edit_item", { item: t("admin.nav.country") })
    : t("common.add_item", { item: t("admin.nav.country") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.country_form.drawer_desc", "Required fields are marked *.")}
        width="lg"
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
