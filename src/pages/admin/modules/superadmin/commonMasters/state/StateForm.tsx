import type { CountryMeta } from "./types";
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
import { continentApi, countryApi, stateApi } from "@/helpers/admin";
import { stateSchema } from "@/schemas/superadmin/commonMasters/state.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const { encMasters, encStates } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encMasters, encStates);

const STATE_FIELDS: Record<string, string[]> = {
  continent_id: ["continent_id"],
  country_id: ["country_id"],
  name: ["name"],
  label: ["label"],
  is_active: ["is_active"],
};


const normalizeNull = (v: any): string | null => {
  if (v === undefined || v === null) return null;
  if (typeof v === "object") return normalizeNull(v.unique_id ?? v.id ?? v.value);
  const s = String(v).trim();
  return s || null;
};

/** Try ID match first; fall back to label/name match */
const resolveId = (items: SelectOption[], id: string | null, name?: string | null): string | null => {
  if (id && items.some((x) => x.value === id)) return id;
  if (!name) return id;
  const n = name.trim().toLowerCase();
  return items.find((x) => x.label.trim().toLowerCase() === n)?.value ?? id;
};

export type StateFormProps = {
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

export default function StateForm({
  variant = "page",
  open = true,
  recordId,
  onCancel,
  onSaved,
}: StateFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const { showField, filterPayload } =
    useFieldVisibility("masters", "states", STATE_FIELDS);
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const { applyCompanyProjectFromRecord } = useCompanyProjectSelection({ isEdit });

  /* ── form fields ── */
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [continentId, setContinentId] = useState("");
  const [countryId, setCountryId] = useState("");

  /* ── dropdown data: continents scoped to the logged-in staff's assigned
     states, same convention as company/project ── */
  const { options: continents, singleValue: singleContinentId } = useScopedContinents(continentApi);
  const [allCountries, setAllCountries] = useState<CountryMeta[]>([]);
  const [filteredCountries, setFilteredCountries] = useState<SelectOption[]>([]);

  /* ── pending for edit prefill ── */
  const [pendingContinentId, setPendingContinentId] = useState("");
  const [pendingContinentName, setPendingContinentName] = useState("");
  const [pendingCountryId, setPendingCountryId] = useState("");
  const [pendingCountryName, setPendingCountryName] = useState("");

  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  /* ── load countries ── */
  useEffect(() => {
    let cancelled = false;
    countryApi.readAll()
      .then((res: any) => {
        if (cancelled) return;
        const data: any[] = Array.isArray(res) ? res : (res?.results ?? []);
        setAllCountries(
          data.map((c) => ({
            id: String(c.unique_id),
            name: String(c.name ?? ""),
            continentId: normalizeNull(c.continent_unique_id ?? c.continent_id ?? c.continent),
            isActive: Boolean(c.is_active),
          }))
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  /* ── cascade: countries filtered by continent ── */
  useEffect(() => {
    if (!continentId) { setFilteredCountries([]); return; }

    const filt = allCountries
      .filter((c) => c.isActive && c.continentId === continentId)
      .map((c) => ({ value: c.id, label: c.name }));

    /* Ensure pending country is always visible even if cascade filter returns nothing */
    if (pendingCountryId && !filt.some((x) => x.value === pendingCountryId)) {
      const found = allCountries.find((c) => c.id === pendingCountryId);
      if (found) filt.push({ value: found.id, label: found.name });
    }

    setFilteredCountries(filt);
  }, [continentId, allCountries, pendingCountryId]);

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

  /* ── apply pending country once filtered list has it ── */
  useEffect(() => {
    if (!pendingCountryId || filteredCountries.length === 0) return;

    /* try direct match first */
    if (filteredCountries.some((x) => x.value === pendingCountryId)) {
      setCountryId(pendingCountryId);
      setPendingCountryId("");
      setPendingCountryName("");
      return;
    }

    /* name fallback */
    if (pendingCountryName) {
      const byName = filteredCountries.find(
        (x) => x.label.trim().toLowerCase() === pendingCountryName.trim().toLowerCase()
      );
      if (byName) {
        setCountryId(byName.value);
        setPendingCountryId("");
        setPendingCountryName("");
      }
    }
  }, [pendingCountryId, pendingCountryName, filteredCountries]);

  /* ── create mode: prefill the only assigned continent, then (once the
     cascade resolves) the only assigned country — same convention as a
     single project auto-selecting itself ── */
  useEffect(() => {
    if (isEdit || !singleContinentId) return;
    setContinentId((prev) => prev || singleContinentId);
  }, [isEdit, singleContinentId]);

  useEffect(() => {
    if (isEdit || countryId || filteredCountries.length !== 1) return;
    setCountryId(filteredCountries[0].value);
  }, [isEdit, countryId, filteredCountries]);

  /* ── edit mode: fetch record ── */
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    stateApi.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        setName(res.name ?? "");
        setLabel(res.label ?? "");
        setIsActive(Boolean(res.is_active));
        applyCompanyProjectFromRecord(res as Record<string, unknown>);

        const rawContId = normalizeNull(res.continent_unique_id ?? res.continent_id ?? res.continent);
        const contName = res.continent_name ?? null;
        const rawCountId = normalizeNull(res.country_unique_id ?? res.country_id ?? res.country);
        const countName = res.country_name ?? null;

        /* Continent */
        if (rawContId) {
          const resolved = resolveId(continents, rawContId, contName);
          if (resolved && continents.length > 0) {
            setContinentId(resolved);
          } else {
            setPendingContinentId(rawContId);
            setPendingContinentName(contName ?? "");
          }
        }

        /* Country — set pending; will resolve once continent cascade is ready */
        if (rawCountId) {
          setPendingCountryId(rawCountId);
          setPendingCountryName(countName ?? "");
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
      continent_id: continentId,
      country_id: countryId,
      name: name.trim(),
      label: label.trim(),
      is_active: isActive,
    };

    const schema = requireWhenVisible(stateSchema, showField);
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
      const rawPayload = { name: name.trim(), label: label.trim(), country_id: countryId, continent_id: continentId, is_active: isActive };
      const payload = filterPayload(rawPayload) as typeof rawPayload;

      if (isEdit && id) {
        await stateApi.update(id, payload);
        Swal.fire({ icon: "success", title: t("common.updated_success") });
      } else {
        await stateApi.create(payload);
        Swal.fire({ icon: "success", title: t("common.added_success") });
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
      title={t("admin.state_form.section_details", "State details")}
      description={t("admin.state_form.section_details_desc", "Continent, country, name, label and status")}
      columns={2}
      hasError={Boolean(
        fieldErrors.continent_id || fieldErrors.country_id || fieldErrors.name || fieldErrors.label,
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
              setCountryId("");
              setFilteredCountries([]);
              setPendingCountryId("");
              setFieldErrors((prev) => ({ ...prev, continent_id: "" }));
            }}
          >
            <SelectTrigger id="continent" className="w-full">
              <SelectValue placeholder={t("common.select_item_placeholder", { item: t("admin.nav.continent") })} />
            </SelectTrigger>
            <SelectContent>
              {continents.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </ValidatedField>
      )}

      {showField("country_id") && (
        <ValidatedField
          label={t("admin.nav.country")}
          htmlFor="country"
          required
          error={fieldErrors.country_id || undefined}
          shakeSignal={submitAttempts}
        >
          <Select
            value={countryId}
            onValueChange={(val) => {
              setCountryId(val);
              setFieldErrors((prev) => ({ ...prev, country_id: "" }));
            }}
            disabled={!continentId || filteredCountries.length === 0}
          >
            <SelectTrigger id="country" className="w-full">
              <SelectValue placeholder={t("common.select_item_placeholder", { item: t("admin.nav.country") })} />
            </SelectTrigger>
            <SelectContent>
              {filteredCountries.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </ValidatedField>
      )}

      {showField("name") && (
        <ValidatedField
          label={t("common.item_name", { item: t("admin.nav.state") })}
          htmlFor="stateName"
          required
          error={fieldErrors.name || undefined}
          valid={!fieldErrors.name && name.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            id="stateName"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, name: "" }));
            }}
            placeholder={t("common.enter_item_name", { item: t("admin.nav.state") })}
          />
        </ValidatedField>
      )}

      {showField("label") && (
        <ValidatedField
          label={t("common.label")}
          htmlFor="stateLabel"
          required
          error={fieldErrors.label || undefined}
          shakeSignal={submitAttempts}
        >
          <Input
            id="stateLabel"
            value={label}
            onChange={(e) => {
              setLabel(e.target.value);
              setFieldErrors((prev) => ({ ...prev, label: "" }));
            }}
            placeholder={t("common.enter_label")}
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
    ? t("common.edit_item", { item: t("admin.nav.state") })
    : t("common.add_item", { item: t("admin.nav.state") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.state_form.drawer_desc", "Required fields are marked *.")}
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
