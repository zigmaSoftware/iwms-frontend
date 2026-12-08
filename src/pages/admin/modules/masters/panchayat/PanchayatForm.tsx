import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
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

import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { panchayatApi, stateApi, districtApi, cityApi } from "@/helpers/admin";
import type { SelectOption } from "@/types";
import { AutoDetectLocationButton } from "@/components/common/AutoDetectLocationButton";
import { panchayatSchema } from "@/schemas/masters/panchayat.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";

const PANCHAYAT_FIELDS: Record<string, string[]> = {
  state_id: ["state_id", "state"],
  district_id: ["district_id", "district"],
  city_id: ["city_id", "city"],

  panchayat_name: ["panchayat_name", "name"],
  agreed_weight_kg: ["agreed_weight_kg"],
  weight_unit: ["weight_unit"],
  effective_from: ["effective_from"],
  latitude: ["latitude"],
  longitude: ["longitude"],
  geofencing_type: ["geofencing_type"],
  is_active: ["is_active"],
};

const normalizeNullable = (v: any): string | null => {
  if (v === undefined || v === null) return null;
  if (typeof v === "object") {
    return normalizeNullable(v.unique_id ?? v.id ?? v.value);
  }

  const raw = String(v).trim();
  if (!raw) return null;

  const inParentheses = raw.match(/\(([A-Za-z0-9_-]+)\)\s*$/);
  return inParentheses?.[1] ?? raw;
};

const normalizeLabel = (v: string | null | undefined) =>
  (v ?? "").trim().toLowerCase();

const toRecordList = (value: unknown): Record<string, unknown>[] => {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is Record<string, unknown> =>
        !!item && typeof item === "object" && !Array.isArray(item)
    );
  }

  if (value && typeof value === "object") {
    const maybeResults = (value as { results?: unknown }).results;
    if (Array.isArray(maybeResults)) {
      return maybeResults.filter(
        (item): item is Record<string, unknown> =>
          !!item && typeof item === "object" && !Array.isArray(item)
      );
    }
  }

  return [];
};

/** Try to match by id first; fall back to name match */
const resolveId = (
  items: SelectOption[],
  id: string | null,
  name?: string | null
): string | null => {
  if (id && items.some((x) => x.value === id)) return id;
  if (!name) return id;
  return (
    items.find((x) => normalizeLabel(x.label) === normalizeLabel(name))
      ?.value ?? id
  );
};

export type PanchayatFormProps = {
  /** "page" (default) = the routed /panchayat/new and /panchayat/:id/edit
   *  screens; "drawer" = the slide-over opened from the PLB list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (keep the component mounted so
   *  the close animation can play). */
  open?: boolean;
  /** Drawer only: the PLB to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function PanchayatForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: PanchayatFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const { showField, filterPayload } = useFieldVisibility(
    "masters",
    "panchayats",
    PANCHAYAT_FIELDS,
  );
  const navigate = useNavigate();
  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const routeState = isDrawer
    ? {
        companyUniqueId: initialCompanyId ?? undefined,
        projectId: initialProjectId ?? undefined,
      }
    : pageRouteState;
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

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
  } = useCompanyProjectSelection({
    isEdit,
    initialCompanyId: routeState?.companyUniqueId,
    initialProjectId: routeState?.projectId,
  });

  /* ── form fields ── */
  const [panchayatName, setPanchayatName] = useState("");
  const [stateId, setStateId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [cityId, setCityId] = useState("");
  const [agreedWeightKg, setAgreedWeightKg] = useState("0");
  const [weightUnit, setWeightUnit] = useState("kg");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [geofencingType, setGeofencingType] = useState("polygon");
  const [isActive, setIsActive] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  /* ── pending IDs for edit-mode cascade (applied once list loads) ── */
  const [pendingState, setPendingState] = useState("");
  const [pendingDistrict, setPendingDistrict] = useState("");
  const [pendingCity, setPendingCity] = useState("");

  /* ── filtered lists ── */
  const [allStates, setAllStates] = useState<SelectOption[]>([]);
  const [allDistricts, setAllDistricts] = useState<SelectOption[]>([]);
  const [allCities, setAllCities] = useState<SelectOption[]>([]);
  const [filteredDistricts, setFilteredDistricts] = useState<SelectOption[]>([]);
  const [filteredCities, setFilteredCities] = useState<SelectOption[]>([]);

  const { encMasters, encPanchayats: encPanchayat } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encMasters, encPanchayat);

  /* ── load master data ── */
  useEffect(() => {
    let cancelled = false;
    stateApi.readAll()
      .then((res: any) => {
        if (cancelled) return;
        const list = toRecordList(res);
        setAllStates(
          list
            .map((x: any) => ({
              value: normalizeNullable(x.unique_id) ?? "",
              label: String(x.name ?? ""),
            }))
            .filter((x) => x.value && x.label)
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const config = companyUniqueId && projectId
      ? { params: { company_id: companyUniqueId, project_id: projectId } }
      : undefined;

    districtApi.readAll(config)
      .then((res: any) => {
        if (cancelled) return;
        const list = toRecordList(res);
        setAllDistricts(
          list
            .map((x: any) => ({
              value: normalizeNullable(x.unique_id) ?? "",
              label: String(x.name ?? ""),
              stateId: normalizeNullable(x.state_unique_id ?? x.state_id ?? x.state),
            } as SelectOption & { stateId: string | null }))
            .filter((x) => x.value && x.label)
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId]);

  useEffect(() => {
    let cancelled = false;
    const config = companyUniqueId && projectId
      ? { params: { company_id: companyUniqueId, project_id: projectId } }
      : undefined;

    cityApi.readAll(config)
      .then((res: any) => {
        if (cancelled) return;
        const list = toRecordList(res);
        setAllCities(
          list
            .map((x: any) => ({
              value: normalizeNullable(x.unique_id) ?? "",
              label: String(x.name ?? x.city_name ?? ""),
              districtId: normalizeNullable(x.district_unique_id ?? x.district_id ?? x.district),
            } as SelectOption & { districtId: string | null }))
            .filter((x) => x.value && x.label)
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId]);


  /* ── cascade: districts filtered by state ── */
  useEffect(() => {
    if (!stateId) { setFilteredDistricts([]); return; }
    const filt = (allDistricts as any[]).filter((d) => d.stateId === stateId).map(
      (d) => ({ value: d.value, label: d.label })
    );
    if (pendingDistrict && !filt.some((d) => d.value === pendingDistrict)) {
      const found = allDistricts.find((d) => d.value === pendingDistrict);
      if (found) filt.push(found);
    }
    setFilteredDistricts(filt);
  }, [stateId, allDistricts, pendingDistrict]);

  /* ── cascade: cities filtered by district ── */
  useEffect(() => {
    if (!districtId) { setFilteredCities([]); return; }
    const filt = (allCities as any[]).filter((c) => c.districtId === districtId).map(
      (c) => ({ value: c.value, label: c.label })
    );
    if (pendingCity && !filt.some((c) => c.value === pendingCity)) {
      const found = allCities.find((c) => c.value === pendingCity);
      if (found) filt.push(found);
    }
    setFilteredCities(filt);
  }, [districtId, allCities, pendingCity]);


  /* ── apply pending state once list loads ── */
  useEffect(() => {
    if (pendingState && allStates.length > 0 && allStates.some((s) => s.value === pendingState)) {
      setStateId(pendingState);
      setPendingState("");
    }
  }, [pendingState, allStates]);

  /* ── apply pending district once filtered list loads ── */
  useEffect(() => {
    if (pendingDistrict && filteredDistricts.length > 0 && filteredDistricts.some((d) => d.value === pendingDistrict)) {
      setDistrictId(pendingDistrict);
      setPendingDistrict("");
    }
  }, [pendingDistrict, filteredDistricts]);

  /* ── apply pending city once filtered list loads ── */
  useEffect(() => {
    if (pendingCity && filteredCities.length > 0 && filteredCities.some((c) => c.value === pendingCity)) {
      setCityId(pendingCity);
      setPendingCity("");
    }
  }, [pendingCity, filteredCities]);


  /* ── edit mode: prefill ── */
  const [recordData, setRecordData] = useState<any>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    panchayatApi.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setRecordData(res);
        setLoadingRecord(false);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire({ icon: "error", title: "Error", text: String(err?.response?.data ?? err?.message ?? "Failed to load record") });
      });
    return () => { cancelled = true; };
  }, [id, isEdit]);

  useEffect(() => {
    if (!isEdit || !recordData) return;

    const data = recordData as any;

    setPanchayatName(data.panchayat_name ?? "");
    setAgreedWeightKg(String(data.agreed_weight_kg ?? "0"));
    setWeightUnit(data.weight_unit ?? "kg");
    setEffectiveFrom(data.effective_from ?? "");
    setLatitude(data.latitude ?? "");
    setLongitude(data.longitude ?? "");
    setGeofencingType(data.geofencing_type ?? "polygon");
    setIsActive(Boolean(data.is_active));

    /* company + project via hook (handles locked/superadmin correctly) */
    applyCompanyProjectFromRecord(data as unknown as Record<string, unknown>);

    /* state_id / district_id / city_id from API are integer PKs;
       resolve by name against unique_id-based option lists */
    const rawStateId = normalizeNullable(data.state_unique_id ?? data.state_id ?? data.state);
    const stateName = data.state_name ?? null;
    const resolvedState = resolveId(allStates, rawStateId, stateName);

    const rawDistrictId = normalizeNullable(data.district_unique_id ?? data.district_id ?? data.district);
    const districtName = data.district_name ?? null;
    const resolvedDistrict = resolveId(allDistricts, rawDistrictId, districtName);

    const rawCityId = normalizeNullable(data.city_unique_id ?? data.city_id ?? data.city);
    const cityName = data.city_name ?? null;
    const resolvedCity = resolveId(allCities, rawCityId, cityName);

    if (resolvedState) { setStateId(resolvedState); setPendingState(resolvedState); }
    if (resolvedDistrict) { setDistrictId(resolvedDistrict); setPendingDistrict(resolvedDistrict); }
    if (resolvedCity) { setCityId(resolvedCity); setPendingCity(resolvedCity); }
  }, [isEdit, recordData, applyCompanyProjectFromRecord, allStates, allDistricts, allCities]);

  /* ── submit ── */
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const fieldValues = {
      state_id: stateId,
      district_id: districtId,
      city_id: cityId,
      panchayat_name: panchayatName,
      agreed_weight_kg: agreedWeightKg,
      weight_unit: weightUnit,
      effective_from: effectiveFrom,
      latitude,
      longitude,
      geofencing_type: geofencingType,
      is_active: isActive,
    };
    const schema = requireWhenVisible(panchayatSchema, showField);
    const validation = parseWithSchema(schema, fieldValues);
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

    if (!projectId) {
      Swal.fire("Error", "Project is required", "error");
      return;
    }

    const rawPayload = {
      panchayat_name: panchayatName,
      company_id: companyUniqueId,
      project_id: projectId,
      state_id: stateId,
      district_id: districtId,
      city_id: cityId,

      agreed_weight_kg: agreedWeightKg || "0",
      weight_unit: weightUnit || "kg",
      effective_from: effectiveFrom || null,
      latitude,
      longitude,
      geofencing_type: geofencingType,
      is_active: isActive,
    };
    const basePayload = filterPayload(rawPayload, ["company_id", "project_id"]) as typeof rawPayload;

    setIsSubmitting(true);
    try {
      if (isEdit && id) {
        await panchayatApi.update(id, basePayload);
        Swal.fire("Success", "Updated successfully", "success");
      } else {
        await panchayatApi.create(basePayload);
        Swal.fire("Success", "Created successfully", "success");
      }
      if (onSaved) onSaved();
      else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch {
      Swal.fire("Error", "Something went wrong", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.panchayat_form.section_organisation", "Organisation")}
        description={t("admin.panchayat_form.section_organisation_desc", "Company and project this PLB belongs to")}
        columns={2}
      >
        {/* Company */}
        <ValidatedField label={"Company"} required>
          <Select
            value={companyUniqueId}
            onValueChange={(value) => {
              onCompanyChange(value);
              setStateId("");
              setDistrictId("");
              setCityId("");
              setFilteredDistricts([]);
              setFilteredCities([]);
            }}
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
              Company is not mapped to this login. Only super admin can view all companies.
            </p>
          )}
          {isSuperAdmin && !loggedInCompanyUniqueId && companies.length === 0 && (
            <p className="mt-1 text-xs text-red-500">No companies found.</p>
          )}
        </ValidatedField>

        {/* Project */}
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
            <p className="mt-1 text-xs text-red-500">No projects found for this company.</p>
          )}
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("common.location")}
        description={t("admin.panchayat_form.section_location_desc", "State, district and city this PLB is in")}
        columns={2}
        hasError={Boolean(fieldErrors.state_id || fieldErrors.district_id || fieldErrors.city_id)}
      >
        {/* State */}
        {showField("state_id") && (
          <ValidatedField label="State" required error={fieldErrors.state_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={stateId}
              onValueChange={(value) => {
                setStateId(value);
                setDistrictId("");
                setCityId("");
                setFilteredDistricts([]);
                setFilteredCities([]);
                setPendingDistrict("");
                setPendingCity("");
                setFieldErrors((prev) => ({ ...prev, state_id: "" }));
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select State" />
              </SelectTrigger>
              <SelectContent>
                {allStates.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ValidatedField>
        )}

        {/* District */}
        {showField("district_id") && (
          <ValidatedField label="District" required error={fieldErrors.district_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={districtId}
              onValueChange={(value) => {
                setDistrictId(value);
                setCityId("");
                setFilteredCities([]);
                setPendingCity("");
                setFieldErrors((prev) => ({ ...prev, district_id: "" }));
              }}
              disabled={!stateId}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select District" />
              </SelectTrigger>
              <SelectContent>
                {filteredDistricts.map((d) => (
                  <SelectItem key={d.value} value={d.value}>
                    {d.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ValidatedField>
        )}

        {/* City */}
        {showField("city_id") && (
          <ValidatedField label="City" required error={fieldErrors.city_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={cityId}
              onValueChange={(value) => {
                setCityId(value);
                setFieldErrors((prev) => ({ ...prev, city_id: "" }));
              }}
              disabled={!districtId}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select City" />
              </SelectTrigger>
              <SelectContent>
                {filteredCities.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ValidatedField>
        )}
      </FormSection>

      <FormSection
        index={3}
        title={t("admin.panchayat_form.section_details", "PLB details")}
        description={t("admin.panchayat_form.section_details_desc", "Name, agreed weight and status")}
        columns={2}
        hasError={Boolean(
          fieldErrors.panchayat_name ||
            fieldErrors.agreed_weight_kg ||
            fieldErrors.weight_unit ||
            fieldErrors.effective_from,
        )}
      >
        {/* Panchayat Name */}
        {showField("panchayat_name") && (
          <ValidatedField
            label="PLB Name"
            required
            error={fieldErrors.panchayat_name || undefined}
            valid={!fieldErrors.panchayat_name && panchayatName.trim().length > 0}
            shakeSignal={submitAttempts}
          >
            <Input
              value={panchayatName}
              onChange={(e) => {
                setPanchayatName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, panchayat_name: "" }));
              }}
              required
            />
          </ValidatedField>
        )}

        {/* Agreed Weight */}
        {showField("agreed_weight_kg") && (
          <ValidatedField label="Agreed Weight" required error={fieldErrors.agreed_weight_kg || undefined} shakeSignal={submitAttempts}>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={agreedWeightKg}
              onChange={(e) => {
                setAgreedWeightKg(e.target.value);
                setFieldErrors((prev) => ({ ...prev, agreed_weight_kg: "" }));
              }}
              required
            />
          </ValidatedField>
        )}

        {/* Weight Unit */}
        {showField("weight_unit") && (
          <ValidatedField label="Weight Unit" required error={fieldErrors.weight_unit || undefined} shakeSignal={submitAttempts}>
            <Select value={weightUnit} onValueChange={setWeightUnit}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="kg">Kg</SelectItem>
                <SelectItem value="tonne">Tonne</SelectItem>
              </SelectContent>
            </Select>
          </ValidatedField>
        )}

        {/* Effective From */}
        {showField("effective_from") && (
          <ValidatedField label="Effective From" error={fieldErrors.effective_from || undefined} shakeSignal={submitAttempts}>
            <Input
              type="date"
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
            />
          </ValidatedField>
        )}

        {/* Status */}
        {showField("is_active") && (
          <ValidatedField label="Status">
            <Select
              value={isActive ? "true" : "false"}
              onValueChange={(v) => setIsActive(v === "true")}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="true">Active</SelectItem>
                <SelectItem value="false">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </ValidatedField>
        )}
      </FormSection>

      <FormSection
        index={4}
        title={t("admin.panchayat_form.section_geo", "Geolocation")}
        description={t("admin.panchayat_form.section_geo_desc", "Centre point and geofence shape")}
        columns={2}
        hasError={Boolean(fieldErrors.latitude || fieldErrors.longitude || fieldErrors.geofencing_type)}
      >
        {/* Latitude */}
        {showField("latitude") && (
          <ValidatedField label="Latitude" required error={fieldErrors.latitude || undefined} shakeSignal={submitAttempts}>
            <Input
              value={latitude}
              onChange={(e) => {
                setLatitude(e.target.value);
                setFieldErrors((prev) => ({ ...prev, latitude: "" }));
              }}
              required
            />
          </ValidatedField>
        )}

        {/* Longitude */}
        {showField("longitude") && (
          <ValidatedField label="Longitude" required error={fieldErrors.longitude || undefined} shakeSignal={submitAttempts}>
            <div className="flex items-center gap-2">
              <Input
                value={longitude}
                onChange={(e) => {
                  setLongitude(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, longitude: "" }));
                }}
                className="min-w-0 flex-1"
                required
              />
              <AutoDetectLocationButton
                onDetected={({ latitude: lat, longitude: lng }) => {
                  setLatitude(String(lat));
                  setLongitude(String(lng));
                  setFieldErrors((prev) => ({ ...prev, latitude: "", longitude: "" }));
                }}
              />
            </div>
          </ValidatedField>
        )}

        {/* GeoFencing Type */}
        {showField("geofencing_type") && (
          <ValidatedField label="GeoFencing Type" required error={fieldErrors.geofencing_type || undefined} shakeSignal={submitAttempts}>
            <Select value={geofencingType} onValueChange={setGeofencingType}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="polygon">Polygon</SelectItem>
                <SelectItem value="circle">Circle</SelectItem>
              </SelectContent>
            </Select>
          </ValidatedField>
        )}
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        Cancel
      </Button>
      <Button type="submit" disabled={isSubmitting || loadingRecord} className="rounded-lg">
        {isSubmitting ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {isEdit ? "Update" : "Save"}
      </Button>
    </>
  );

  const title = isEdit ? "Edit PLB" : "Add PLB";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.panchayat_form.drawer_desc", "Fill in the steps below; required fields are marked *.")}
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
