import { createCrudRoutePaths } from "@/utils/routePaths";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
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
import type { CountryMeta, StateMeta, ZoneRouteState, ZoneWithRelations, ZoneCityMeta, ZoneDistrictMeta } from "./types";

import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { continentApi, countryApi, stateApi, districtApi, cityApi, zoneApi } from "@/helpers/admin";
import { zoneSchema } from "@/schemas/masters/zone.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const ZONE_FORM_FIELDS: Record<string, string[]> = {
  continent_id: ["continent_id"],
  country_id:   ["country_id"],
  state_id:     ["state_id"],
  district_id:  ["district_id"],
  city_id:      ["city_id"],
  zone_name:    ["zone_name"],
  is_active:    ["is_active"],
  description:  ["description"],
};

/* ------------------------------
  UTILITIES
------------------------------ */
const normalizeNullable = (v: any): string | null => {
  if (v === undefined || v === null) return null;
  if (typeof v === "object") return normalizeNullable(v.unique_id ?? v.id ?? v.value);
  return String(v);
};

const normalizeLabel = (value: string | null | undefined) =>
  (value ?? "").trim().toLowerCase();

const resolveMetaId = <T extends { id: string; name: string }>(
  items: T[],
  id: string | null,
  name: string | null | undefined
) => {
  if (id && items.some((item) => item.id === id)) {
    return id;
  }

  const normalizedName = normalizeLabel(name);
  if (!normalizedName) {
    return id;
  }

  return (
    items.find((item) => normalizeLabel(item.name) === normalizedName)?.id ?? id
  );
};

const ensureSelectedOption = (
  options: SelectOption[],
  selectedId: string,
  selectedLabel?: string | null
) => {
  if (!selectedId || options.some((option) => option.value === selectedId)) {
    return options;
  }

  return [
    ...options,
    {
      value: selectedId,
      label: selectedLabel?.trim() || selectedId,
    },
  ];
};


/* ------------------------------
  ROUTES
------------------------------ */
const { encMasters, encZones } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encMasters, encZones);


/* ==========================================================
      COMPONENT
========================================================== */
export type ZoneFormProps = {
  /** "page" (default) = the routed /zone/new and /zone/:id/edit screens;
   *  "drawer" = the slide-over opened from the Zone list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (keep the component mounted so
   *  the close animation can play). */
  open?: boolean;
  /** Drawer only: the zone to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function ZoneForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: ZoneFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const { showField, filterPayload } = useFieldVisibility(
    "masters",
    "zones",
    ZONE_FORM_FIELDS,
  );
  /* FORM FIELDS */
  const [zoneName, setZoneName] = useState("");
  const [continentId, setContinentId] = useState("");
  const [countryId, setCountryId] = useState("");
  const [stateId, setStateId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [cityId, setCityId] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [description, setDescription] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  /* PENDING CHAINS (Edit Support) */
  const [pendingContinent, setPendingContinent] = useState("");
  const [pendingCountry, setPendingCountry] = useState("");
  const [pendingState, setPendingState] = useState("");
  const [pendingDistrict, setPendingDistrict] = useState("");
  const [pendingCity, setPendingCity] = useState("");

  /* MASTER DATA */
  const [continents, setContinents] = useState<SelectOption[]>([]);
  const [allCountries, setAllCountries] = useState<CountryMeta[]>([]);
  const [filteredCountries, setFilteredCountries] = useState<SelectOption[]>([]);

  const [allStates, setAllStates] = useState<StateMeta[]>([]);
  const [filteredStates, setFilteredStates] = useState<SelectOption[]>([]);

  const [allDistricts, setAllDistricts] = useState<ZoneDistrictMeta[]>([]);
  const [filteredDistricts, setFilteredDistricts] = useState<SelectOption[]>([]);

  const [allCities, setAllCities] = useState<ZoneCityMeta[]>([]);
  const [filteredCities, setFilteredCities] = useState<SelectOption[]>([]);

  /* EDIT DATA */
  const [zoneData, setZoneData] = useState<ZoneWithRelations | null>(null);

  /* SUBMITTING */
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const pageRouteState = location.state as ZoneRouteState | null;
  // Memoised: a fresh object each render would re-run the company/project
  // sync effect below on every render.
  const routeState: ZoneRouteState | null = useMemo(
    () =>
      isDrawer
        ? { companyUniqueId: initialCompanyId ?? null, projectId: initialProjectId ?? null }
        : pageRouteState,
    [isDrawer, initialCompanyId, initialProjectId, pageRouteState],
  );
  const {
    companyUniqueId,
    projectId,
    projects,
    companies,
    isSuperAdmin,
    loggedInCompanyUniqueId,
    setProjectId,
    onCompanyChange,
    applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({ isEdit });

  const extractErr = (e: any): string => {
    if (e?.response?.data) return String(e.response.data);
    if (e?.message) return e.message;
    return t("common.unexpected_error");
  };

  /* ==========================================================
      LOAD MASTER DATA (all 5 dropdowns in one Promise.all)
  ========================================================== */
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      continentApi.readAll(),
      countryApi.readAll(),
      stateApi.readAll(),
      districtApi.readAll(),
      cityApi.readAll(),
    ])
      .then(([continentRes, countryRes, stateRes, districtRes, cityRes]) => {
        if (cancelled) return;

        const contData = (continentRes as any[]) ?? [];
        setContinents(
          contData
            .filter((x: any) => x.is_active)
            .map((x: any) => ({ value: String(x.unique_id), label: x.name }))
        );

        const ctrData = (countryRes as any[]) ?? [];
        setAllCountries(
          ctrData.map((c: any) => ({
            id: String(c.unique_id),
            name: c.name,
            continentId: normalizeNullable(c.continent_unique_id ?? c.continent_id ?? c.continent),
            continentName: typeof c.continent_name === "string" ? c.continent_name : null,
            isActive: Boolean(c.is_active),
          }))
        );

        const steData = (stateRes as any[]) ?? [];
        setAllStates(
          steData.map((s: any) => ({
            id: String(s.unique_id),
            name: s.name,
            countryId: normalizeNullable(s.country_unique_id ?? s.country_id ?? s.country),
            isActive: Boolean(s.is_active),
          }))
        );

        const disData = (districtRes as any[]) ?? [];
        setAllDistricts(
          disData.map((d: any) => ({
            id: String(d.unique_id),
            name: d.name,
            stateId: normalizeNullable(d.state_unique_id ?? d.state_id ?? d.state),
            countryId: normalizeNullable(d.country_unique_id ?? d.country_id ?? d.country),
            continentId: normalizeNullable(d.continent_unique_id ?? d.continent_id ?? d.continent),
            isActive: Boolean(d.is_active),
          }))
        );

        const cityData = (cityRes as any[]) ?? [];
        setAllCities(
          cityData.map((c: any) => ({
            id: String(c.unique_id),
            name: c.name ?? c.city_name,
            continentId: normalizeNullable(c.continent_unique_id ?? c.continent_id ?? c.continent),
            countryId: normalizeNullable(c.country_unique_id ?? c.country_id ?? c.country),
            stateId: normalizeNullable(c.state_unique_id ?? c.state_id ?? c.state),
            districtId: normalizeNullable(c.district_unique_id ?? c.district_id ?? c.district),
            continentName: c.continent_name ?? null,
            countryName: c.country_name ?? null,
            stateName: c.state_name ?? null,
            districtName: c.district_name ?? null,
            isActive: Boolean(c.is_active),
          }))
        );
      })
      .catch((err) => {
        if (cancelled) return;
        Swal.fire(t("common.error"), extractErr(err), "error");
      });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ==========================================================
      LOAD ZONE DATA (edit mode)
  ========================================================== */
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    zoneApi.read(id)
      .then((data: any) => {
        if (cancelled) return;
        setZoneData(data as ZoneWithRelations);
      })
      .catch((err) => {
        if (cancelled) return;
        Swal.fire(t("common.error"), extractErr(err), "error");
      });
    return () => { cancelled = true; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (isEdit) return;

    const searchParams = new URLSearchParams(isDrawer ? "" : location.search);
    const routeCompanyId = normalizeNullable(
      routeState?.companyUniqueId ?? searchParams.get("company_unique_id")
    );
    const routeProjectId = normalizeNullable(
      routeState?.projectId ?? searchParams.get("project_id")
    );

    if (routeCompanyId && routeCompanyId !== companyUniqueId) {
      onCompanyChange(routeCompanyId);
      return;
    }

    const routeProjectReady =
      routeProjectId &&
      (!routeCompanyId || routeCompanyId === companyUniqueId) &&
      projects.some((project) => project.value === routeProjectId);

    if (routeProjectReady && routeProjectId !== projectId) {
      setProjectId(routeProjectId);
    }
  }, [
    companyUniqueId,
    isDrawer,
    isEdit,
    location.search,
    onCompanyChange,
    projectId,
    projects,
    routeState,
    setProjectId,
  ]);

  /* ==========================================================
        FILTER CHAINS
  ========================================================== */

  // Country: filtered by continent when one is selected, otherwise all active countries.
  // Matches by continent id, falling back to the continent name — rows whose
  // continent_id still holds the name (pre-backfill data) must also match.
  useEffect(() => {
    const selectedContinentName = normalizeLabel(
      continents.find((c) => c.value === continentId)?.label
    );
    const filt = allCountries
      .filter((c) => c.isActive && (!continentId
        || c.continentId === continentId
        || (!!selectedContinentName && normalizeLabel(c.continentName) === selectedContinentName)))
      .map((c) => ({ value: c.id, label: c.name }));

    const ensureId = pendingCountry || countryId;
    if (ensureId && !filt.some((o) => o.value === ensureId)) {
      const found = allCountries.find((c) => c.id === ensureId);
      if (found) {
        filt.push({ value: found.id, label: found.name });
      } else if (zoneData?.country_name) {
        filt.push({ value: ensureId, label: zoneData.country_name });
      }
    }
    setFilteredCountries(filt);
  }, [allCountries, continents, continentId, countryId, pendingCountry, zoneData]);

  // State: filtered by the selected country when one is chosen, otherwise all
  // active states (picking a state first still auto-resolves country +
  // continent via onStateChange below).
  useEffect(() => {
    const effectiveCountryId = countryId || pendingCountry;
    const filt = allStates
      .filter((s) => s.isActive && (!effectiveCountryId || s.countryId === effectiveCountryId))
      .map((s) => ({ value: s.id, label: s.name }));

    const ensureId = pendingState || stateId;
    if (ensureId && !filt.some((o) => o.value === ensureId)) {
      const found = allStates.find((s) => s.id === ensureId);
      if (found) {
        filt.push({ value: found.id, label: found.name });
      } else if (zoneData?.state_name) {
        filt.push({ value: ensureId, label: zoneData.state_name });
      }
    }
    setFilteredStates(filt);
  }, [allStates, stateId, pendingState, zoneData, countryId, pendingCountry]);

  useEffect(() => {
    const effectiveStateId = stateId || pendingState;
    if (!effectiveStateId) {
      setFilteredDistricts([]);
      return;
    }

    const filt = allDistricts
      .filter((d) => d.isActive && d.stateId === effectiveStateId)
      .map((d) => ({ value: d.id, label: d.name }));

    // Always keep the currently-selected district visible
    const ensureId = pendingDistrict || districtId;
    if (ensureId && !filt.some((o) => o.value === ensureId)) {
      const found = allDistricts.find((d) => d.id === ensureId);
      if (found) {
        filt.push({ value: found.id, label: found.name });
      } else if (zoneData?.district_name) {
        filt.push({ value: ensureId, label: zoneData.district_name });
      }
    }
    setFilteredDistricts(filt);
  }, [stateId, pendingState, allDistricts, districtId, pendingDistrict, zoneData]);


  useEffect(() => {
    // Always keep the currently-selected city visible even when districtId is empty/mismatched
    const ensureId = pendingCity || cityId;
    const effectiveDistrictId = districtId || pendingDistrict;

    if (!effectiveDistrictId && !ensureId) {
      setFilteredCities([]);
      return;
    }

    const filt = effectiveDistrictId
      ? allCities
          .filter((c) => c.isActive && c.districtId === effectiveDistrictId)
          .map((c) => ({ value: c.id, label: c.name }))
      : [];

    const resolvedCityId = ensureId
      ? resolveMetaId(allCities, ensureId, zoneData?.city_name)
      : null;

    if (resolvedCityId && !filt.some((o) => o.value === resolvedCityId)) {
      const found = allCities.find((c) => c.id === resolvedCityId);
      if (found) {
        filt.push({ value: found.id, label: found.name });
      } else if (zoneData?.city_name) {
        filt.push({ value: resolvedCityId, label: zoneData.city_name });
      }
    }

    setFilteredCities(filt);
  }, [districtId, pendingDistrict, allCities, cityId, pendingCity, zoneData]);

  /* ==========================================================
        EDIT MODE
  ========================================================== */
  useEffect(() => {
    if (!zoneData) return;
    const data = zoneData;

    setZoneName(data.zone_name ?? "");
    setIsActive(Boolean(data.is_active));
    setDescription(data.description ?? data.remarks ?? data.notes ?? "");

    let cont = resolveMetaId(
      continents.map((continent) => ({
        id: continent.value,
        name: continent.label,
      })),
      normalizeNullable(data.continent_unique_id ?? data.continent_id ?? data.continent),
      data.continent_name
    );
    let ctr = resolveMetaId(
      allCountries,
      normalizeNullable(data.country_unique_id ?? data.country_id ?? data.country),
      data.country_name
    );
    let ste = resolveMetaId(
      allStates,
      normalizeNullable(data.state_unique_id ?? data.state_id ?? data.state),
      data.state_name
    );
    let dis = resolveMetaId(
      allDistricts,
      normalizeNullable(data.district_unique_id ?? data.district_id ?? data.district),
      data.district_name
    );
    const cty = resolveMetaId(
      allCities,
      normalizeNullable(data.city_unique_id ?? data.city_id ?? data.city),
      data.city_name
    );

    const selectedCity = cty ? allCities.find((city) => city.id === cty) : undefined;

    if (!dis && selectedCity?.districtId) {
      dis = selectedCity.districtId;
    }

    const selectedDistrict = dis
      ? allDistricts.find((district) => district.id === dis)
      : undefined;

    if (!ste) {
      ste = selectedCity?.stateId || selectedDistrict?.stateId || null;
    }

    const selectedState = ste
      ? allStates.find((state) => state.id === ste)
      : undefined;

    if (!ctr) {
      ctr = selectedCity?.countryId || selectedDistrict?.countryId || selectedState?.countryId || null;
    }

    const selectedCountry = ctr
      ? allCountries.find((country) => country.id === ctr)
      : undefined;

    if (!cont) {
      cont = selectedCity?.continentId || selectedDistrict?.continentId || selectedCountry?.continentId || null;
    }

    if (!ste && dis) {
      ste = allDistricts.find((district) => district.id === dis)?.stateId ?? null;
    }

    if (!ctr && ste) {
      ctr = allStates.find((state) => state.id === ste)?.countryId ?? null;
    }

    if (!cont && ctr) {
      cont = allCountries.find((country) => country.id === ctr)?.continentId ?? null;
    }

    if (cont) {
      setContinentId(cont);
      setPendingContinent(cont);
    }
    if (ctr) {
      setCountryId(ctr);
      setPendingCountry(ctr);
    }
    if (ste) {
      setStateId(ste);
      setPendingState(ste);
    }
    if (dis) {
      setDistrictId(dis);
      setPendingDistrict(dis);
    }
    if (cty) {
      setCityId(cty);
      setPendingCity(cty);
    }
    applyCompanyProjectFromRecord(data as unknown as Record<string, unknown>);
  }, [
    zoneData,
    applyCompanyProjectFromRecord,
    continents,
    allCountries,
    allStates,
    allDistricts,
    allCities,
  ]);

  useEffect(() => {
    if (!zoneData || projects.length === 0) return;
    const data = zoneData as any;
    const rawProjectId = normalizeNullable(
      data.project_id ?? data.project_unique_id ?? data.project
    );
    const projectName =
      typeof data.project_name === "string" ? data.project_name.trim().toLowerCase() : "";
    const resolvedProjectId =
      rawProjectId && projects.some((project) => project.value === rawProjectId)
        ? rawProjectId
        : projects.find((project) => project.label.trim().toLowerCase() === projectName)
            ?.value;

    if (resolvedProjectId && resolvedProjectId !== projectId) {
      setProjectId(resolvedProjectId);
    }
  }, [zoneData, projects, projectId, setProjectId]);

  /* ==========================================================
        AUTO-INFER CHAINS
  ========================================================== */
  useEffect(() => {
    if (
      !pendingContinent &&
      !pendingCountry &&
      !pendingState &&
      !pendingDistrict &&
      !pendingCity
    ) {
      return;
    }

    if (pendingContinent && continents.some((c) => c.value === pendingContinent)) {
      setContinentId(pendingContinent);
    }

    if (
      pendingCountry &&
      filteredCountries.length > 0 &&
      filteredCountries.some((o) => o.value === pendingCountry)
    ) {
      setCountryId(pendingCountry);
      setPendingCountry("");
      setPendingContinent("");
    }

    if (
      pendingState &&
      filteredStates.length > 0 &&
      filteredStates.some((o) => o.value === pendingState)
    ) {
      setStateId(pendingState);
      setPendingState("");
    }

    if (
      pendingDistrict &&
      filteredDistricts.length > 0 &&
      filteredDistricts.some((o) => o.value === pendingDistrict)
    ) {
      setDistrictId(pendingDistrict);
      setPendingDistrict("");
    }

    if (
      pendingCity &&
      filteredCities.length > 0 &&
      filteredCities.some((o) => o.value === pendingCity)
    ) {
      setCityId(pendingCity);
      setPendingCity("");
    }
  }, [
    pendingContinent,
    pendingCountry,
    pendingState,
    pendingDistrict,
    pendingCity,
    continents,
    filteredCountries,
    filteredStates,
    filteredDistricts,
    filteredCities,
  ]);


  const countryOptions = ensureSelectedOption(
    filteredCountries,
    countryId,
    zoneData?.country_name
  );
  const recordCountryId =
    normalizeNullable(zoneData?.country_unique_id ?? zoneData?.country_id ?? zoneData?.country) ?? "";
  const recordStateId =
    normalizeNullable(zoneData?.state_unique_id ?? zoneData?.state_id ?? zoneData?.state) ?? "";
  const recordDistrictId =
    normalizeNullable(zoneData?.district_unique_id ?? zoneData?.district_id ?? zoneData?.district) ?? "";
  const recordCityId =
    normalizeNullable(zoneData?.city_unique_id ?? zoneData?.city_id ?? zoneData?.city) ?? "";
  const effectiveStateId =
    stateId || (countryId === recordCountryId ? recordStateId : "");
  const effectiveDistrictId =
    districtId || (effectiveStateId === recordStateId ? recordDistrictId : "");
  const effectiveCityId =
    cityId || (effectiveDistrictId === recordDistrictId ? recordCityId : "");
  const stateOptions = ensureSelectedOption(
    filteredStates,
    effectiveStateId,
    zoneData?.state_name
  );
  const districtOptions = ensureSelectedOption(
    filteredDistricts,
    effectiveDistrictId,
    zoneData?.district_name
  );
  const cityOptions = ensureSelectedOption(
    filteredCities,
    effectiveCityId,
    zoneData?.city_name
  );

  /* ==========================================================
        FORM SUBMIT
  ========================================================== */
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const fieldValues = {
      continent_id: continentId,
      country_id: countryId,
      state_id: effectiveStateId,
      district_id: effectiveDistrictId,
      city_id: effectiveCityId,
      zone_name: zoneName.trim(),
      description,
      is_active: isActive,
    };
    const schema = requireWhenVisible(zoneSchema, showField);
    const validation = parseWithSchema(schema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(t("common.warning"), t("common.all_fields_required"), "warning");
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

    if (!projectId) {
      Swal.fire("Error", "Project is required", "error");
      return;
    }

    try {
      setIsSubmitting(true);
      const rawPayload = {
        zone_name: zoneName.trim(),
        continent_id: continentId,
        country_id: countryId,
        state_id: effectiveStateId,
        district_id: effectiveDistrictId || null,
        city_id: effectiveCityId,
        description,
        is_active: isActive,
        company_id: companyUniqueId,
        project_id: projectId,
      };
      const payload = filterPayload(rawPayload, ["company_id", "project_id"]) as typeof rawPayload;

      if (isEdit && id) {
        await zoneApi.update(id, payload);
        Swal.fire(t("common.success"), t("common.updated_success"), "success");
      } else {
        await zoneApi.create(payload);
        Swal.fire(t("common.success"), t("common.added_success"), "success");
      }

      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (err) {
      Swal.fire(t("common.save_failed"), extractErr(err), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ==========================================================
        JSX
  ========================================================== */
  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.zone_form.section_organisation", "Organisation")}
        description={t("admin.zone_form.section_organisation_desc", "Company and project this zone belongs to")}
        columns={2}
      >
          <ValidatedField label={"Company"} required>
            <Select
              value={companyUniqueId}
              onValueChange={onCompanyChange}
              disabled={
                Boolean(loggedInCompanyUniqueId) ||
                (!isSuperAdmin && !loggedInCompanyUniqueId) ||
                companies.length === 0
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue
                  placeholder={
                    loggedInCompanyUniqueId
                      ? "Company from logged-in profile"
                      : isSuperAdmin
                        ? "Select Company"
                        : "Only super admin can select company"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem key={company.value} value={company.value}>
                    {company.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!loggedInCompanyUniqueId && !isSuperAdmin && (
              <p className="mt-1 text-xs text-red-500">
                Company is not mapped to this login. Only super admin can view
                all companies.
              </p>
            )}
            {isSuperAdmin && !loggedInCompanyUniqueId && companies.length === 0 && (
              <p className="mt-1 text-xs text-red-500">No companies found.</p>
            )}
          </ValidatedField>

          <ValidatedField label={"Project"} required>
            <Select
              value={projectId}
              onValueChange={setProjectId}
              disabled={!companyUniqueId || projects.length === 0}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select Project" />
              </SelectTrigger>
              <SelectContent>
                {projects.map((project) => (
                  <SelectItem key={project.value} value={project.value}>
                    {project.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {companyUniqueId && projects.length === 0 && (
              <p className="mt-1 text-xs text-red-500">
                No projects found for this company.
              </p>
            )}
          </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("common.location")}
        description={t("admin.zone_form.section_location_desc", "Continent down to the city this zone is in")}
        columns={2}
        hasError={Boolean(
          fieldErrors.continent_id ||
            fieldErrors.country_id ||
            fieldErrors.state_id ||
            fieldErrors.district_id ||
            fieldErrors.city_id,
        )}
      >
          {/* Continent */}
          {showField("continent_id") && (
          <ValidatedField label={t("admin.nav.continent")} required error={fieldErrors.continent_id || undefined} shakeSignal={submitAttempts}>
            <Select value={continentId} onValueChange={(val) => { setContinentId(val); setCountryId(""); setStateId(""); setDistrictId(""); setCityId(""); setPendingCountry(""); setPendingState(""); setPendingDistrict(""); setPendingCity(""); setFieldErrors((prev) => ({ ...prev, continent_id: "" })); }}>
              <SelectTrigger className="input-validate w-full">
                <SelectValue placeholder={t("common.select_item_placeholder", { item: t("admin.nav.continent") })} />
              </SelectTrigger>
              <SelectContent>
                {continents.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </ValidatedField>
          )}

          {/* Country */}
          {showField("country_id") && (
          <ValidatedField label={t("admin.nav.country")} required error={fieldErrors.country_id || undefined} shakeSignal={submitAttempts}>
            <Select value={countryId} onValueChange={(val) => { setCountryId(val); setStateId(""); setDistrictId(""); setCityId(""); setPendingState(""); setPendingDistrict(""); setPendingCity(""); setFieldErrors((prev) => ({ ...prev, country_id: "" })); }}>
              <SelectTrigger className="input-validate w-full">
                <SelectValue placeholder={t("common.select_item_placeholder", { item: t("admin.nav.country") })} />
              </SelectTrigger>
              <SelectContent>
                {countryOptions.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </ValidatedField>
          )}

          {/* State */}
          {showField("state_id") && (
          <ValidatedField label={t("admin.nav.state")} required error={fieldErrors.state_id || undefined} shakeSignal={submitAttempts}>
            <Select value={effectiveStateId} onValueChange={(val) => {
              setStateId(val);
              setDistrictId(""); setCityId(""); setPendingDistrict(""); setPendingCity("");
              // Auto-resolve country and continent from selected state
              const selectedState = allStates.find((s) => s.id === val);
              if (selectedState) {
                setCountryId(selectedState.countryId ?? "");
                const selectedCountry = allCountries.find((c) => c.id === selectedState.countryId);
                setContinentId(selectedCountry?.continentId ?? "");
              }
              setFieldErrors((prev) => ({ ...prev, state_id: "" }));
            }}>
              <SelectTrigger className="input-validate w-full">
                <SelectValue placeholder={t("common.select_item_placeholder", { item: t("admin.nav.state") })} />
              </SelectTrigger>
              <SelectContent>
                {stateOptions.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </ValidatedField>
          )}

          {/* District */}
          {showField("district_id") && (
          <ValidatedField label={t("admin.nav.district")} error={fieldErrors.district_id || undefined} shakeSignal={submitAttempts}>
            <Select value={effectiveDistrictId} onValueChange={(val) => { setDistrictId(val); setCityId(""); setPendingCity(""); }}>
              <SelectTrigger className="input-validate w-full">
                <SelectValue placeholder={t("common.select_item_placeholder", { item: t("admin.nav.district") })} />
              </SelectTrigger>
              <SelectContent>
                {districtOptions.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </ValidatedField>
          )}

          {/* City */}
          {showField("city_id") && (
          <ValidatedField label={t("admin.nav.city")} required error={fieldErrors.city_id || undefined} shakeSignal={submitAttempts}>
            <Select value={effectiveCityId} onValueChange={(val) => { setCityId(val); setFieldErrors((prev) => ({ ...prev, city_id: "" })); }}>
              <SelectTrigger className="input-validate w-full">
                <SelectValue placeholder={t("common.select_item_placeholder", { item: t("admin.nav.city") })} />
              </SelectTrigger>
              <SelectContent>
                {cityOptions.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </ValidatedField>
          )}
      </FormSection>

      <FormSection
        index={3}
        title={t("admin.zone_form.section_details", "Zone details")}
        description={t("admin.zone_form.section_details_desc", "Name, status and notes")}
        columns={2}
        hasError={Boolean(fieldErrors.zone_name || fieldErrors.description)}
      >
          {/* Zone Name */}
          {showField("zone_name") && (
          <ValidatedField
            label={t("common.item_name", { item: t("admin.nav.zone") })}
            required
            error={fieldErrors.zone_name || undefined}
            valid={!fieldErrors.zone_name && zoneName.trim().length > 0}
            shakeSignal={submitAttempts}
          >
            <Input value={zoneName} onChange={(e) => { setZoneName(e.target.value); setFieldErrors((prev) => ({ ...prev, zone_name: "" })); }} placeholder={t("common.enter_item_name", { item: t("admin.nav.zone") })} required />
          </ValidatedField>
          )}

          {/* Active Status */}
          {showField("is_active") && (
          <ValidatedField label={t("common.status")} required>
            <Select value={isActive ? "true" : "false"} onValueChange={(v) => setIsActive(v === "true")}>
              <SelectTrigger className="input-validate w-full">
                <SelectValue placeholder={t("common.select_status")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="true">{t("common.active")}</SelectItem>
                <SelectItem value="false">{t("common.inactive")}</SelectItem>
              </SelectContent>
            </Select>
          </ValidatedField>
          )}

          {/* Description */}
          {showField("description") && (
          <ValidatedField label={t("common.description")} full error={fieldErrors.description || undefined} shakeSignal={submitAttempts}>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("common.description_optional")} className="w-full rounded-md border border-input bg-transparent p-2 text-sm outline-none transition-shadow focus:border-green-500 focus:ring-4 focus:ring-green-100 dark:focus:ring-green-500/20" rows={3} />
          </ValidatedField>
          )}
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
    ? t("common.edit_item", { item: t("admin.nav.zone") })
    : t("common.add_item", { item: t("admin.nav.zone") });

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.zone_form.drawer_desc", "Fill in the steps below; required fields are marked *.")}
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
