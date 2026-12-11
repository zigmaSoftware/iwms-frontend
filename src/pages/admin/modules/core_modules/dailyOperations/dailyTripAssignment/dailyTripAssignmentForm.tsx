import type { DailyTripAssignmentRecord } from "./types";
import type { DailyTripCollectionPointInline, DailyTripHouseholdCollectionInline } from "./types";
import type { FormState, SelectOption } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import { MultiSelect } from "primereact/multiselect";

import ComponentCard from "@/components/common/ComponentCard";
import { FormDrawer, useDrawerForm, type DrawerFormProps } from "@/components/common/kit";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";

import { adminApi } from "@/helpers/admin/registry";
import { dailyTripAssignmentApi, dailyTripHouseholdCollectionApi, binApi, customerCreationApi } from "@/helpers/admin";
import { getEncryptedRoute } from "@/utils/routeCache";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useZonePanchayatVisibility } from "@/hooks/useZonePanchayatVisibility";
import { normalizeList } from "@/utils/forms";
import { dailyTripAssignmentSchema } from "@/schemas/core_modules/dailyOperations/dailyTripAssignment.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormSection, ValidatedField } from "@/components/common/kit";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { FormSelect } from "@/components/common/FormSelect";


// ─── Static options ───────────────────────────────────────────────────────────

// Values are sent to the API as-is; labels are translated at render time.
const STATUS_VALUES = ["Scheduled", "In Progress", "Completed", "Cancelled"];
const POINT_STATUS_VALUES = ["Pending", "In Progress", "Collected", "Skipped", "Missed"];
const STOP_STATUS_VALUES = ["Pending", "Collected", "Not Available", "Collect Later"];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const buildOptions = (items: any[], labelKey: string | string[]): SelectOption[] =>
  items
    .map((item) => {
      const keys = Array.isArray(labelKey) ? labelKey : [labelKey];
      const label = keys.map((key) => item?.[key]).find((v) => v !== undefined && v !== null && v !== "");
      const value = String(item?.unique_id ?? item?.id ?? "");
      return { value, label: String(label ?? item?.display_code ?? item?.name ?? value) };
    })
    .filter((o) => o.value);

// Household waste types that should be auto-selected and filtered for household collection
const HOUSEHOLD_WASTE_TYPE_NAMES = ["dry", "wet", "mixed", "sanitary"];

const filterWasteTypesForCollectionType = (allWasteTypes: SelectOption[], isHouseholdCollection: boolean): SelectOption[] => {
  if (!isHouseholdCollection) return allWasteTypes;
  return allWasteTypes.filter((wt) =>
    HOUSEHOLD_WASTE_TYPE_NAMES.some((name) => wt.label.toLowerCase().includes(name))
  );
};

const getAutoSelectedHouseholdWasteTypeIds = (allWasteTypes: SelectOption[]): string[] =>
  allWasteTypes
    .filter((wt) => HOUSEHOLD_WASTE_TYPE_NAMES.some((name) => wt.label.toLowerCase().includes(name)))
    .map((wt) => wt.value);

const toEntityId = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return toEntityId(record.unique_id ?? record.id ?? record.value);
  }
  return String(value).trim();
};

const uniqueIds = (values: unknown[]): string[] =>
  Array.from(new Set(values.map(toEntityId).filter(Boolean)));

const filterByCompanyProject = (items: any[], companyId: string, projectId: string) => {
  const hasContext = items.some((item) => item?.company_id || item?.company_unique_id);
  if (!hasContext) return items;
  return items.filter((item) => {
    const c = toEntityId(item?.company_id ?? item?.company_unique_id);
    const p = toEntityId(item?.project_id ?? item?.project_unique_id);
    return (!companyId || c === companyId) && (!projectId || p === projectId);
  });
};

const ensureOption = (options: SelectOption[], value: string, label?: string): SelectOption[] => {
  if (!value) return options;
  if (options.some((o) => String(o.value) === value)) return options;
  return [...options, { value, label: label ?? value }];
};

const getZoneIdFromRecord = (record: any): string =>
  toEntityId(
    record?.zone?.unique_id ??
      record?.zone_id ??
      record?.ward?.zone_id ??
      record?.ward?.zone?.unique_id ??
      record?.trip_plan?.zone?.unique_id ??
      record?.trip_plan?.zone_id ??
      record?.trip_plan?.ward?.zone_id
  );

const getZoneLabelFromRecord = (record: any): string | undefined =>
  String(
    record?.zone?.zone_name ??
      record?.zone?.name ??
      record?.ward?.zone_name ??
      record?.ward?.zone?.zone_name ??
      record?.trip_plan?.zone?.zone_name ??
      record?.trip_plan?.zone?.name ??
      record?.trip_plan?.ward?.zone_name ??
      ""
  ).trim() || undefined;

const getWardIdFromRecord = (record: any): string => {
  // Support both legacy single ward and new wards array from trip plan
  const ward = record?.ward ?? record?.trip_plan?.ward;
  if (ward) return toEntityId(ward?.unique_id ?? ward);
  const wards: any[] = record?.wards ?? record?.trip_plan?.wards ?? [];
  if (wards.length) return toEntityId(wards[0]?.unique_id ?? wards[0]);
  return toEntityId(record?.ward_id ?? record?.trip_plan?.ward_id ?? "");
};

const getWardIdsFromRecord = (record: any): string[] => {
  const wards: any[] = record?.wards ?? record?.trip_plan?.wards ?? [];
  if (wards.length) return wards.map((w: any) => toEntityId(w?.unique_id ?? w)).filter(Boolean);
  const single = getWardIdFromRecord(record);
  return single ? [single] : [];
};

const getWardLabelFromRecord = (record: any): string | undefined =>
  String(
    record?.ward?.ward_name ??
      record?.ward?.name ??
      (record?.wards?.[0]?.ward_name) ??
      record?.trip_plan?.ward?.ward_name ??
      record?.trip_plan?.ward?.name ??
      (record?.trip_plan?.wards?.[0]?.ward_name) ??
      ""
  ).trim() || undefined;

const extractError = (error: any): string | null => {
  const data = error?.response?.data;
  if (!data) return null;
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data?.error === "string") return data.error;
  if (typeof data === "object") {
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return null;
};

const binWasteTypeName = (bin: any): string =>
  String(bin?.wastetype_name ?? bin?.waste_type_name ?? bin?.wastetype_id?.waste_type_name ?? "") || "—";

// Bulk generators have no common waste type — each customer has its own.
const customerWasteTypeList = (customer: any): string[] =>
  (Array.isArray(customer?.waste_types) ? customer.waste_types : [])
    .map((w: any) => String(w?.waste_type_name ?? "").trim())
    .filter(Boolean);

const hasValue = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

// Weight recorded for one waste type at a stop: the matching wet/dry/mixed/
// sanitary figure, or the stop's total when it has only this one waste type.
const weightForWasteType = (name: string, stop: any, singleType: boolean): string | null => {
  const key = name.toLowerCase();
  const field = key.includes("wet") ? "wet_waste"
    : key.includes("dry") ? "dry_waste"
    : key.includes("mixed") ? "mixed_waste"
    : key.includes("sanitary") ? "sanitary_waste"
    : null;
  const value = field && hasValue(stop?.[field]) && Number(stop[field]) > 0
    ? stop[field]
    : singleType && hasValue(stop?.collected_weight_kg)
      ? stop.collected_weight_kg
      : null;
  return value === null ? null : `${Number(value).toFixed(2)} kg`;
};

// "Waste type: weight" lines for a stop (weight shown as — until collected).
const WasteTypeWeights = ({ names, stop }: { names: string[]; stop?: any }) => {
  if (names.length === 0) return <>—</>;
  return (
    <div className="space-y-0.5">
      {names.map((name) => (
        <div key={name} className="whitespace-nowrap">
          {name}: <span className="font-semibold">{(stop && weightForWasteType(name, stop, names.length === 1)) ?? "—"}</span>
        </div>
      ))}
    </div>
  );
};

const pointLabel = (point: DailyTripCollectionPointInline): string =>
  String(
    point.collection_point?.cp_name ??
      point.collection_point?.name ??
      point.collection_point_id ??
      ""
  ).trim() || "—";

const binLabel = (point: DailyTripCollectionPointInline): string =>
  String(point.bin?.bin_name ?? point.bin?.name ?? point.bin_id ?? "").trim() || "—";

// ─── Component ────────────────────────────────────────────────────────────────

export default function DailyTripAssignmentForm(props: DrawerFormProps = {}) {
  const { t } = useTranslation();
  const statusLabel = (value: string) =>
    t(`admin.daily_trip_assignment.status_labels.${value}`, { defaultValue: value });
  const STATUS_OPTIONS: SelectOption[] = STATUS_VALUES.map((value) => ({ value, label: statusLabel(value) }));
  const POINT_STATUS_OPTIONS: SelectOption[] = POINT_STATUS_VALUES.map((value) => ({ value, label: statusLabel(value) }));
  const STOP_STATUS_OPTIONS: SelectOption[] = STOP_STATUS_VALUES.map((value) => ({ value, label: statusLabel(value) }));
  const { encScheduleOperations, encDailyTripAssignment } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encScheduleOperations, encDailyTripAssignment);
  // Page (routed) or right-hand sheet (from the list): same form either way.
  const drawerForm = useDrawerForm(props, LIST_PATH);
  const { id, isEdit, routeState } = drawerForm;

  const {
    companyUniqueId, projectId, projects, companies,
    isSuperAdmin, loggedInCompanyUniqueId,
    setProjectId, onCompanyChange, applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({
    isEdit,
    initialCompanyId: routeState?.companyUniqueId,
    initialProjectId: routeState?.projectId,
  });

  const { showZone, showPanchayat } = useZonePanchayatVisibility({
    companyId: companyUniqueId,
    projectId,
  });

  // ── Form & record state ───────────────────────────────────────────────────
  const [formData, setFormData] = useState<FormState>({
    trip_plan_id: "",
    staff_template_id: "",
    alt_staff_template_id: "",
    zone_id: "",
    panchayat_id: "",
    ward_ids: [],
    waste_type_ids: [],
    household_waste_type_ids: [],
    trip_date: "",
    scheduled_time: "",
    status: "Scheduled",
    remarks: "",
  });
  // Display-only — set by the backend's mark_started()/mark_ended(), never
  // submitted back, so these live outside FormState.
  const [actualStartTime, setActualStartTime] = useState("");
  const [actualEndTime, setActualEndTime] = useState("");

  // collection-type flags derived from the selected trip plan
  const [hasBinStops, setHasBinStops] = useState(true);
  const [hasHouseholdStops, setHasHouseholdStops] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [recordData, setRecordData] = useState<DailyTripAssignmentRecord | null>(null);
  const [collectionPoints, setCollectionPoints] = useState<DailyTripCollectionPointInline[]>([]);
  // Wards the trip had when it was loaded — see visibleCollectionPoints.
  const [loadedWardIds, setLoadedWardIds] = useState<string[]>([]);
  const [householdCollectionPoints, setHouseholdCollectionPoints] = useState<DailyTripHouseholdCollectionInline[]>([]);
  // Track which bins have been assigned per collection point to prevent duplicates
  const [assignedBinsPerCollectionPoint, setAssignedBinsPerCollectionPoint] = useState<Record<string, string[]>>({});
  // Holds raw record until lookups are ready — avoids Radix Select blank-value bug
  const [pendingRecord, setPendingRecord] = useState<DailyTripAssignmentRecord | null>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempts, setSubmitAttempts] = useState(0);

  // ── Dropdown state ────────────────────────────────────────────────────────
  const [fetching, setFetching] = useState(false);
  const [tripPlanRecords, setTripPlanRecords] = useState<any[]>([]);
  const [wardRecords, setWardRecords] = useState<any[]>([]);
  const [tripPlan, setTripPlan] = useState<SelectOption[]>([]);
  const [staffTemplates, setStaffTemplates] = useState<SelectOption[]>([]);
  const [zones, setZones] = useState<SelectOption[]>([]);
  const [panchayats, setPanchayats] = useState<SelectOption[]>([]);
  const [wasteTypes, setWasteTypes] = useState<SelectOption[]>([]);
  const [bins, setBins] = useState<any[]>([]);
  const [binsByCollectionPoint, setBinsByCollectionPoint] = useState<Record<string, SelectOption[]>>({});
  const [previewCustomers, setPreviewCustomers] = useState<any[]>([]);
  const [altStaffCache, setAltStaffCache] = useState<any[]>([]);
  // Trip plan unique_ids that already have a (non-cancelled) Daily Trip
  // Assignment for the selected trip_date — shown as "(Assigned)" / disabled
  // in the Trip Plan dropdown so the same plan can't be assigned twice a day.
  const [assignedTripPlanIds, setAssignedTripPlanIds] = useState<string[]>([]);

  // ── Step 1: Load record — store in pendingRecord, do NOT hydrate form yet ─
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    (dailyTripAssignmentApi.read(id) as Promise<DailyTripAssignmentRecord>)
      .then((res) => {
        if (cancelled) return;
        setRecordData(res);
        setPendingRecord(res);                                     // defer form fill
        applyCompanyProjectFromRecord(res as unknown as Record<string, unknown>);
        setLoadingRecord(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire({ icon: "error", title: t("common.error"), text: extractError(err) ?? t("admin.daily_trip_assignment.load_record_failed") });
      });
    return () => { cancelled = true; };
  }, [id, isEdit, applyCompanyProjectFromRecord, t]);

  // ── Load dropdowns when company + project are set ─────────────────────────
  useEffect(() => {
    if (!companyUniqueId || !projectId) {
      setTripPlan([]);
      setStaffTemplates([]);
      setZones([]);
      setPanchayats([]);
      setTripPlanRecords([]);
      setWardRecords([]);
      setAltStaffCache([]);
      return;
    }
    let cancelled = false;
    setFetching(true);
    const params = { company_id: companyUniqueId, project_id: projectId };
    // Promise.allSettled — not all() — because a staff without Zone (or
    // Panchayat) access 403s that one call at the module-permission
    // middleware; that must not blank out every other dropdown. Zone/
    // Panchayat are additionally skipped entirely up front when the
    // login-scoped data shows the staff has no access to that resource.
    Promise.allSettled([
      adminApi.tripPlans.readAll({ params }),
      adminApi.staffTemplateCreation.readAll({ params }),
      showZone ? adminApi.zones.readAll({ params }) : Promise.resolve([]),
      showPanchayat ? adminApi.panchayats.readAll({ params }) : Promise.resolve([]),
      adminApi.wards.readAll({ params }),
      adminApi.wasteTypes.readAll({ params }),
      adminApi.alternativeStaffTemplate.readAll({ params }),
    ])
      .then(([tripR, staffR, zoneR, panchR, wardR, wtR, altR]) => {
        if (cancelled) return;

        const settled = (result: PromiseSettledResult<unknown>): unknown =>
          result.status === "fulfilled" ? result.value : [];

        const tripRes = settled(tripR);
        const staffRes = settled(staffR);
        const zoneRes = settled(zoneR);
        const panchRes = settled(panchR);
        const wardRes = settled(wardR);
        const wtRes = settled(wtR);
        const altRes = settled(altR);

        const tripRows = filterByCompanyProject(normalizeList(tripRes), companyUniqueId, projectId);
        const wardRows = filterByCompanyProject(normalizeList(wardRes), companyUniqueId, projectId);
        setTripPlanRecords(tripRows);
        setWardRecords(wardRows);
        setTripPlan(buildOptions(tripRows, "display_code"));
        setStaffTemplates(buildOptions(filterByCompanyProject(normalizeList(staffRes), companyUniqueId, projectId), "display_code"));
        setZones(buildOptions(filterByCompanyProject(normalizeList(zoneRes), companyUniqueId, projectId), ["zone_name", "name"]));
        setPanchayats(buildOptions(filterByCompanyProject(normalizeList(panchRes), companyUniqueId, projectId), "panchayat_name"));
        setWasteTypes(buildOptions(normalizeList(wtRes), ["waste_type_name", "name"]));
        setAltStaffCache(normalizeList(altRes));
      })
      .finally(() => { if (!cancelled) setFetching(false); });
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId, t, showZone, showPanchayat]);

  // ── Fetch trip plans already assigned (non-cancelled) on the selected date,
  // so the Trip Plan dropdown can mark them "(Assigned)" / disabled and block
  // assigning the same plan twice on the same day. ──────────────────────────
  useEffect(() => {
    if (!companyUniqueId || !projectId || !formData.trip_date) {
      setAssignedTripPlanIds([]);
      return;
    }
    let cancelled = false;
    const params = {
      company_id: companyUniqueId,
      project_id: projectId,
      date: formData.trip_date,
    };
    (dailyTripAssignmentApi.readAll({ params }) as Promise<any[]>)
      .then((res) => {
        if (cancelled) return;
        const assigned = normalizeList(res)
          .filter((a: any) => String(a?.status ?? "") !== "Cancelled" && String(a?.unique_id ?? "") !== String(id ?? ""))
          .map((a: any) => String(a?.trip_plan?.unique_id ?? a?.trip_plan_id ?? ""))
          .filter(Boolean);
        setAssignedTripPlanIds(Array.from(new Set(assigned)));
      })
      .catch(() => { if (!cancelled) setAssignedTripPlanIds([]); });
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId, formData.trip_date, id]);

  // ── Fetch bins for selected wards/zone/panchayat ────────────────────────────
  useEffect(() => {
    if (!companyUniqueId || !projectId) {
      setBins([]);
      setBinsByCollectionPoint({});
      return;
    }
    let cancelled = false;
    const params: Record<string, string> = {
      company_id: companyUniqueId,
      project_id: projectId,
    };
    if (formData.zone_id) params.zone_id = formData.zone_id;
    if (formData.panchayat_id) params.panchayat_id = formData.panchayat_id;
    if (formData.ward_ids.length > 0) params.ward_id = formData.ward_ids[0]; // Use first ward for filtering

    binApi.readAll({ params })
      .then((res) => {
        if (cancelled) return;
        const binRows = normalizeList(res);
        setBins(binRows);
        // Group bins by collection point
        const grouped: Record<string, SelectOption[]> = {};
        binRows.forEach((bin) => {
          const cpId = String(bin?.collection_point?.unique_id ?? bin?.collection_point_id ?? "");
          if (cpId) {
            const option: SelectOption = {
              value: String(bin?.unique_id ?? bin?.id ?? ""),
              label: String(bin?.bin_name ?? bin?.name ?? bin?.unique_id ?? ""),
            };
            if (!grouped[cpId]) grouped[cpId] = [];
            grouped[cpId].push(option);
          }
        });
        setBinsByCollectionPoint(grouped);
      })
      .catch(() => { if (!cancelled) { setBins([]); setBinsByCollectionPoint({}); } });
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId, formData.zone_id, formData.panchayat_id, formData.ward_ids]);

  // ── Fetch customers for household collection points preview ───────────────────
  useEffect(() => {
    if (!formData.trip_plan_id || isEdit || !companyUniqueId || !projectId) {
      setPreviewCustomers([]);
      return;
    }
    // Only fetch if the selected trip plan has household/bulk collection stops without customers
    const plan = tripPlanRecords.find((p) => toEntityId(p?.unique_id ?? p?.id) === formData.trip_plan_id);
    if (!plan) {
      setPreviewCustomers([]);
      return;
    }
    const sourceStops: any[] = Array.isArray(plan.plan_collection_points) ? plan.plan_collection_points : [];
    const effectiveSourceStops = sourceStops.length > 0
      ? sourceStops
      : ["household_collection", "bulk_waste_collection"].includes(String(plan?.collection_type))
        ? [{ collection_type: plan.collection_type }]
        : [];
    const needsExpansion = effectiveSourceStops.some(
      (stop) => ["household_collection", "bulk_waste_collection"].includes(String(stop.collection_type)) && !stop.customer_id,
    );
    if (!needsExpansion) {
      setPreviewCustomers([]);
      return;
    }
    let cancelled = false;
    const baseParams: Record<string, string> = {
      company_id: companyUniqueId,
      project_id: projectId,
    };
    if (formData.zone_id) baseParams.zone_id = formData.zone_id;
    if (formData.panchayat_id) baseParams.panchayat_id = formData.panchayat_id;
    const requests = formData.ward_ids.length > 0
      ? formData.ward_ids.map((wardId) => customerCreationApi.readAll({ params: { ...baseParams, ward_id: wardId } }))
      : [customerCreationApi.readAll({ params: baseParams })];
    Promise.all(requests)
      .then((responses) => {
        if (cancelled) return;
        const unique = new Map<string, any>();
        responses.flatMap((response) => normalizeList(response)).forEach((customer) => {
          const customerId = String(customer?.unique_id ?? customer?.id ?? "");
          if (customerId) unique.set(customerId, customer);
        });
        setPreviewCustomers(Array.from(unique.values()));
      })
      .catch(() => { if (!cancelled) setPreviewCustomers([]); });
    return () => { cancelled = true; };
  }, [formData.trip_plan_id, isEdit, companyUniqueId, projectId, formData.zone_id, formData.panchayat_id, formData.ward_ids, tripPlanRecords]);

  // ── Step 2: Hydrate form once dropdowns are ready ─────────────────────────
  // This fires after the lookup effect resolves and populates at least one list.
  // Using tripPlan.length > 0 as the "lookups ready" signal (same principle as
  // tripPlanForm.tsx) so the Select components always receive their value WITH
  // the matching option present — preventing the Radix blank-value bug.
  useEffect(() => {
    if (!pendingRecord) return;
    const lookupsReady = tripPlan.length > 0 || staffTemplates.length > 0 ||
      zones.length > 0 || panchayats.length > 0 || wardRecords.length > 0 ||
      wasteTypes.length > 0;
    if (!lookupsReady) return;

    const rec = pendingRecord;
    const tripPlanId = rec.trip_plan?.unique_id ?? String(rec.trip_plan_id ?? "");
    const plan = tripPlanRecords.find((item) => toEntityId(item?.unique_id ?? item?.id) === tripPlanId);
    const selectedStaffTemplateId = uniqueIds([
      rec.staff_template?.unique_id,
      rec.staff_template_id,
      rec.effective_staff?.source === "base" ? rec.effective_staff?.unique_id : undefined,
      rec.trip_plan?.staff_template?.unique_id,
      rec.trip_plan?.staff_template_id,
      plan?.staff_template?.unique_id,
      plan?.staff_template_id,
    ])[0] ?? "";
    const selectedWasteTypeIds = uniqueIds([
      ...(Array.isArray(rec.waste_type_ids) ? rec.waste_type_ids : []),
      ...(Array.isArray(rec.waste_types) ? rec.waste_types.map((item) => item?.unique_id) : []),
      // A5: new M2M read-only detail (waste_types_ids is write-only).
      ...(Array.isArray(rec.waste_types_detail) ? rec.waste_types_detail.map((item) => item?.unique_id) : []),
      ...(Array.isArray(rec.household_waste_types) ? rec.household_waste_types.map((item) => item?.unique_id) : []),
      ...(Array.isArray(plan?.waste_type_ids) ? plan.waste_type_ids : []),
      ...(Array.isArray(plan?.waste_types) ? plan.waste_types.map((item: any) => item?.unique_id) : []),
      plan?.waste_type?.unique_id,
      plan?.waste_type_id,
    ]);

    // Restore collection type flags from the saved record
    const ct = rec.collection_types;
    const recHasBin = ct ? ct.has_bin : (rec.trip_plan?.has_bin ?? true);
    const recHasHousehold = ct
      ? (ct.has_household || Boolean(ct.has_bulk))
      : (rec.trip_plan?.has_household || Boolean(rec.trip_plan?.has_bulk) || false);
    setHasBinStops(recHasBin || (!recHasBin && !recHasHousehold));
    setHasHouseholdStops(recHasHousehold);

    const recordWardIds = getWardIdsFromRecord(rec).length ? getWardIdsFromRecord(rec) : getWardIdsFromRecord(plan);
    setLoadedWardIds(recordWardIds);
    setFormData({
      trip_plan_id: tripPlanId,
      staff_template_id: selectedStaffTemplateId,
      alt_staff_template_id: String(
        rec.alt_staff_template?.unique_id ??
          (rec.effective_staff?.source === "alternative" ? rec.effective_staff?.unique_id : "") ??
          ""
      ),
      zone_id: getZoneIdFromRecord(rec) || getZoneIdFromRecord(plan),
      panchayat_id: rec.panchayat?.unique_id ?? String(rec.panchayat_id ?? ""),
      ward_ids: recordWardIds,
      waste_type_ids: selectedWasteTypeIds,
      household_waste_type_ids: selectedWasteTypeIds,
      trip_date: rec.trip_date ?? "",
      scheduled_time: rec.scheduled_time ?? "",
      status: rec.status ?? "Scheduled",
      remarks: String(rec.remarks ?? ""),
    });
    setActualStartTime(rec.actual_start_time ? String(rec.actual_start_time).slice(0, 5) : "");
    setActualEndTime(rec.actual_end_time ? String(rec.actual_end_time).slice(0, 5) : "");
    setCollectionPoints(
      Array.isArray(rec.collection_points)
        ? rec.collection_points.map((point) => ({
            ...point,
            collected_weight_kg: point.collected_weight_kg ?? "",
            collected_at: point.collected_at ? String(point.collected_at).slice(0, 16) : "",
          }))
        : [],
    );
    // Initialize assigned bins tracking from existing collection points
    const initialAssignedBins: Record<string, string[]> = {};
    if (Array.isArray(rec.collection_points)) {
      rec.collection_points.forEach((point) => {
        const cpId = String(point.collection_point?.unique_id ?? point.collection_point_id ?? "");
        const binId = String(point.bin_id ?? point.bin?.unique_id ?? "");
        if (cpId && binId) {
          if (!initialAssignedBins[cpId]) initialAssignedBins[cpId] = [];
          if (!initialAssignedBins[cpId].includes(binId)) {
            initialAssignedBins[cpId].push(binId);
          }
        }
      });
    }
    setAssignedBinsPerCollectionPoint(initialAssignedBins);
    setHouseholdCollectionPoints(
      Array.isArray(rec.household_collection_points)
        ? rec.household_collection_points.map((stop) => ({
            ...stop,
            collected_weight_kg: stop.collected_weight_kg ?? "",
            collected_at: stop.collected_at ? String(stop.collected_at).slice(0, 16) : "",
          }))
        : [],
    );
    setPendingRecord(null);   // clear so this effect doesn't re-fire
  }, [pendingRecord, tripPlan, tripPlanRecords, staffTemplates, zones, panchayats, wardRecords, wasteTypes]);

  const handleTripPlanChange = (value: string) => {
    setFieldErrors((prev) => ({ ...prev, trip_plan_id: "" }));
    const plan = tripPlanRecords.find((item) => toEntityId(item?.unique_id ?? item?.id) === value);

    // Derive collection types from the plan's collection points
    const stops: any[] = plan?.plan_collection_points ?? [];
    const hasBin = stops.some((s: any) => s?.collection_type === "bin_collection") ||
      (!stops.length && plan?.collection_type === "bin_collection");
    const hasHousehold = stops.some((s: any) =>
      ["household_collection", "bulk_waste_collection"].includes(String(s?.collection_type))
    ) || ["household_collection", "bulk_waste_collection"].includes(String(plan?.collection_type));
    setHasBinStops(hasBin || (!hasBin && !hasHousehold)); // default to bin if unknown
    setHasHouseholdStops(hasHousehold);

    setFormData((prev) => {
      const next = { ...prev, trip_plan_id: value };
      if (!plan) return next;

      const planStaff = toEntityId(plan?.staff_template?.unique_id ?? plan?.staff_template_id);
      const planWasteIds = uniqueIds([
        ...(Array.isArray(plan?.waste_type_ids) ? plan.waste_type_ids : []),
        ...(Array.isArray(plan?.waste_types) ? plan.waste_types.map((item: any) => item?.unique_id) : []),
        plan?.waste_type?.unique_id,
        plan?.waste_type_id,
      ]);
      const planPanchayat = toEntityId(plan?.panchayat?.unique_id ?? plan?.panchayat_id);
      const planZone = getZoneIdFromRecord(plan);
      const planWardIds = getWardIdsFromRecord(plan);

      if (planStaff) next.staff_template_id = planStaff;
      if (planWasteIds.length) {
        next.waste_type_ids = planWasteIds;
        next.household_waste_type_ids = planWasteIds;
      }
      next.zone_id = planZone || "";
      next.panchayat_id = planPanchayat || "";
      next.ward_ids = planWardIds;
      if (plan?.scheduled_time) next.scheduled_time = String(plan.scheduled_time).slice(0, 5);
      return next;
    });
  };

  const handleZoneChange = (value: string) => {
    setFormData((prev) => ({ ...prev, zone_id: value, ward_ids: [] }));
  };

  useEffect(() => {
    if (!formData.trip_plan_id || formData.staff_template_id) return;
    const plan = tripPlanRecords.find((item) => toEntityId(item?.unique_id ?? item?.id) === formData.trip_plan_id);
    const staffTemplateId = uniqueIds([
      recordData?.staff_template?.unique_id,
      recordData?.staff_template_id,
      recordData?.effective_staff?.source === "base" ? recordData?.effective_staff?.unique_id : undefined,
      recordData?.trip_plan?.staff_template?.unique_id,
      recordData?.trip_plan?.staff_template_id,
      plan?.staff_template?.unique_id,
      plan?.staff_template_id,
    ])[0];
    if (!staffTemplateId) return;
    setFormData((prev) => (
      prev.staff_template_id
        ? prev
        : { ...prev, staff_template_id: staffTemplateId }
    ));
  }, [
    formData.trip_plan_id,
    formData.staff_template_id,
    recordData,
    tripPlanRecords,
  ]);

  // ── Effective alt-staff resolution ───────────────────────────────────────
  const resolvedAltStaff = useMemo(() => {
    if (!formData.staff_template_id || !formData.trip_date) return null;
    return altStaffCache.find((alt) => {
      const templateId = String(alt?.staff_template?.unique_id ?? alt?.staff_template ?? alt?.staff_template_id ?? "");
      return templateId === formData.staff_template_id &&
        alt.from_date <= formData.trip_date &&
        formData.trip_date <= alt.to_date;
    }) ?? null;
  }, [formData.staff_template_id, formData.trip_date, altStaffCache]);

  // ── Alt staff options filtered by selected staff template ────────────────
  const altStaffOptions = useMemo<SelectOption[]>(() => {
    if (!formData.staff_template_id) return [];
    return altStaffCache
      .filter((alt) => {
        const templateId = String(alt?.staff_template?.unique_id ?? alt?.staff_template ?? alt?.staff_template_id ?? "");
        return templateId === formData.staff_template_id;
      })
      .map((alt) => ({
        value: String(alt?.unique_id ?? ""),
        label: String(alt?.display_code ?? alt?.unique_id ?? ""),
      }))
      .filter((o) => o.value);
  }, [formData.staff_template_id, altStaffCache]);

  // ── Ensure saved values appear in option lists ────────────────────────────
  const resolvedTripPlan = useMemo(() =>
    ensureOption(
      tripPlan.map((plan) =>
        assignedTripPlanIds.includes(plan.value) && plan.value !== formData.trip_plan_id
          ? { ...plan, label: t("admin.daily_trip_assignment.plan_assigned_suffix", { label: plan.label }), disabled: true }
          : plan
      ),
      formData.trip_plan_id,
      recordData?.trip_plan?.display_code
    ),
    [tripPlan, formData.trip_plan_id, recordData, assignedTripPlanIds, t]
  );
  const resolvedStaffTemplates = useMemo(() =>
    ensureOption(
      staffTemplates,
      formData.staff_template_id,
      recordData?.staff_template?.display_code ??
        (recordData?.effective_staff?.source === "base" ? recordData?.effective_staff?.display_code : undefined) ??
        recordData?.trip_plan?.staff_template?.display_code,
    ),
    [staffTemplates, formData.staff_template_id, recordData]
  );
  const resolvedAltStaffOptions = useMemo(() =>
    ensureOption(
      altStaffOptions,
      formData.alt_staff_template_id,
      recordData?.alt_staff_template?.display_code ?? recordData?.effective_staff?.display_code,
    ),
    [altStaffOptions, formData.alt_staff_template_id, recordData]
  );
  const resolvedPanchayats = useMemo(() => {
    const selectedPlan = tripPlanRecords.find((item) => toEntityId(item?.unique_id ?? item?.id) === formData.trip_plan_id);
    const label =
      recordData?.panchayat?.panchayat_name ??
      recordData?.panchayat?.name ??
      selectedPlan?.panchayat?.panchayat_name ??
      selectedPlan?.panchayat?.name ??
      undefined;
    return ensureOption(panchayats, formData.panchayat_id, label as string | undefined);
  }, [panchayats, formData.panchayat_id, formData.trip_plan_id, recordData, tripPlanRecords]);
  const resolvedZones = useMemo(() =>
    ensureOption(
      zones,
      formData.zone_id,
      getZoneLabelFromRecord(recordData) ||
        getZoneLabelFromRecord(tripPlanRecords.find((item) => toEntityId(item?.unique_id ?? item?.id) === formData.trip_plan_id))
    ),
    [zones, formData.zone_id, formData.trip_plan_id, recordData, tripPlanRecords]
  );
  const resolvedWards = useMemo(() => {
    const selectedPlan = tripPlanRecords.find((item) => toEntityId(item?.unique_id ?? item?.id) === formData.trip_plan_id);
    // When a panchayat-based trip plan is selected, only show that plan's own wards
    const planWards: any[] = selectedPlan?.wards ?? [];
    if (formData.panchayat_id && planWards.length > 0) {
      return planWards.map((w: any) => ({
        value: String(w?.unique_id ?? ""),
        label: String(w?.ward_name ?? w?.name ?? w?.unique_id ?? ""),
      })).filter((o: any) => o.value);
    }
    const filtered = wardRecords.filter((ward) => {
      if (formData.zone_id) return toEntityId(ward?.zone_id ?? ward?.zone) === formData.zone_id;
      return true;
    });
    return buildOptions(filtered.length ? filtered : wardRecords, ["ward_name", "name"]);
  }, [formData.zone_id, formData.panchayat_id, formData.trip_plan_id, tripPlanRecords, wardRecords]);
  const resolvedWasteTypes = useMemo(() => {
    // Filter waste types based on collection type
    const filteredWasteTypes = filterWasteTypesForCollectionType(wasteTypes, hasHouseholdStops);
    
    // For household collection, auto-select the 4 standard waste types
    if (hasHouseholdStops && formData.waste_type_ids.length === 0) {
      const autoSelectedIds = getAutoSelectedHouseholdWasteTypeIds(filteredWasteTypes);
      if (autoSelectedIds.length > 0) {
        setFormData((prev) => ({
          ...prev,
          waste_type_ids: autoSelectedIds,
          household_waste_type_ids: autoSelectedIds,
        }));
      }
    }
    
    return formData.waste_type_ids.reduce(
      (options, value) => ensureOption(
        options,
        value,
        recordData?.waste_types?.find((item) => item.unique_id === value)?.waste_type_name ??
          recordData?.waste_types_detail?.find((item) => item.unique_id === value)?.waste_type_name ??
          value,
      ),
      filteredWasteTypes,
    );
  }, [wasteTypes, formData.waste_type_ids, recordData, hasHouseholdStops]);

  // In edit mode, hide the stops of a ward the user has just removed from the
  // selection. Stops whose ward was never one of the trip's wards stay visible:
  // they were added from another trip (extra collection) and are real work on
  // this trip. The full list is always sent on save — display-only filtering.
  const visibleCollectionPoints = useMemo(() => {
    if (!isEdit || formData.ward_ids.length === 0) return collectionPoints;
    return collectionPoints.filter((pt) => {
      const ptWard = toEntityId((pt as any).ward_id);
      if (!ptWard || formData.ward_ids.includes(ptWard)) return true;
      return !loadedWardIds.includes(ptWard);
    });
  }, [collectionPoints, formData.ward_ids, isEdit, loadedWardIds]);

  // ---- Preview (new trip) helpers -------------------------------------
  // Customers one household/bulk plan stop will expand to — mirrors the
  // backend (_customers_for_household_stop + TripPlan.apply_qr_scope).
  const customersForPreviewStop = (plan: any, stop: any): any[] => {
    if (stop?.customer_id) {
      return [stop.customer ?? { unique_id: stop.customer_id }];
    }
    const isBulk = stop?.collection_type === "bulk_waste_collection";
    const includeWithQr = plan?.include_with_qr !== false;
    const includeWithoutQr = plan?.include_without_qr !== false;
    return previewCustomers
      .filter((customer) => Boolean(customer.is_bulkwaste_generator) === isBulk)
      .filter((customer) => customer.is_active !== false)
      .filter((customer) => {
        if (isBulk) return true;
        return customer.is_without_qr ? includeWithoutQr : includeWithQr;
      });
  };

  // Daily stop numbers run continuously in route order across all collection
  // types (each household/bulk stop takes one number per customer), matching
  // what the backend creates on save. Maps plan stop id -> first number.
  const previewSequenceStart = (() => {
    const map = new Map<string, number>();
    const plan = tripPlanRecords.find(p => (p.unique_id ?? p.id) === formData.trip_plan_id);
    const planStops: any[] = [...(plan?.plan_collection_points ?? [])]
      .filter((stop: any) => stop?.is_active !== false)
      .sort((a: any, b: any) => (Number(a?.sequence) || 0) - (Number(b?.sequence) || 0));
    let next = 1;
    // Bins at the same collection point are one stop and share its number.
    const pointSequence = new Map<string, number>();
    for (const stop of planStops) {
      const key = String(stop?.unique_id ?? "");
      if (stop?.collection_type === "bin_collection") {
        if (!stop.collection_point_id || !stop.bin_id) continue;
        const pointKey = String(stop.collection_point_id);
        if (!pointSequence.has(pointKey)) {
          pointSequence.set(pointKey, next);
          next += 1;
        }
        map.set(key, pointSequence.get(pointKey)!);
      } else if (["household_collection", "bulk_waste_collection"].includes(String(stop?.collection_type))) {
        map.set(key, next);
        next += customersForPreviewStop(plan, stop).length;
      }
    }
    return map;
  })();

  // Each collection point is one stop, however many of its bins are listed.
  const countCollectionPointStops = (points: any[]): number =>
    new Set(
      points.map((p: any) => String(p?.collection_point_id ?? p?.collection_point?.unique_id ?? p?.bin_id ?? ""))
    ).size;

  // Keep assigned bins tracking in sync with collectionPoints state
  useEffect(() => {
    const newAssignedBins: Record<string, string[]> = {};
    collectionPoints.forEach((point) => {
      const cpId = String(point.collection_point?.unique_id ?? point.collection_point_id ?? "");
      const binId = String(point.bin_id ?? point.bin?.unique_id ?? "");
      if (cpId && binId) {
        if (!newAssignedBins[cpId]) newAssignedBins[cpId] = [];
        if (!newAssignedBins[cpId].includes(binId)) {
          newAssignedBins[cpId].push(binId);
        }
      }
    });
    setAssignedBinsPerCollectionPoint(newAssignedBins);
  }, [collectionPoints]);

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validation = parseWithSchema(dailyTripAssignmentSchema, {
      trip_plan_id: formData.trip_plan_id,
      staff_template_id: formData.staff_template_id,
      ward_ids: formData.ward_ids,
      trip_date: formData.trip_date,
      scheduled_time: formData.scheduled_time,
    });
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(t("common.warning"), t("common.missing_fields"), "warning");
      return;
    }
    setFieldErrors({});

    const wasteMissing = (hasBinStops || hasHouseholdStops) && formData.waste_type_ids.length === 0;
    if (!companyUniqueId || !projectId || wasteMissing) {
      Swal.fire(t("common.warning"), t("common.missing_fields"), "warning");
      return;
    }

    const payload: Record<string, unknown> = {
      company_id_input: companyUniqueId,
      project_id_input: projectId,
      trip_plan_id: formData.trip_plan_id,
      staff_template_id: formData.staff_template_id,
      panchayat_id: formData.panchayat_id || undefined,
      ward_ids: formData.ward_ids,
      waste_type_ids: formData.waste_type_ids,
      // A5: new M2M mirroring TripPlan.waste_types — kept in sync with the
      // same selection driving the legacy waste_type_ids/household_waste_type_ids
      // fields above. Server-side validate() would otherwise default this
      // from the trip plan when omitted, but sending it explicitly ensures a
      // user's in-form waste-type edit is reflected on save even when it
      // narrows the plan's original set (matches A5's "explicit selection
      // right after create is not reset" contract).
      waste_types_ids: formData.waste_type_ids,
      household_waste_type_ids: hasHouseholdStops ? formData.waste_type_ids : [],
      trip_date: formData.trip_date,
      scheduled_time: formData.scheduled_time,
      status: formData.status,
      remarks: formData.remarks || undefined,
    };
    if (isEdit) {
      payload.collection_points_input = collectionPoints.map((point) => ({
        unique_id: point.unique_id,
        collection_point_id: point.collection_point_id,
        bin_id: point.bin_id,
        sequence: Number(point.sequence || 1),
        is_collected: Boolean(point.is_collected),
        collected_at: point.collected_at || null,
        collected_weight_kg: point.collected_weight_kg || null,
        collected_by: point.collected_by || null,
        status: point.status || "Pending",
      }));
    }

    setIsSubmitting(true);
    try {
      if (isEdit && id) {
        await dailyTripAssignmentApi.update(id, payload);
        if (householdCollectionPoints.length > 0) {
          await Promise.all(
            householdCollectionPoints
              .filter((stop) => stop.unique_id)
              .map((stop) =>
                (dailyTripHouseholdCollectionApi.update(stop.unique_id!, {
                  sequence: stop.sequence,
                  status: stop.status,
                  is_collected: stop.is_collected,
                  collected_weight_kg: stop.collected_weight_kg || null,
                }) as Promise<unknown>).catch(() => null)
              )
          );
        }
        Swal.fire(t("common.success"), t("common.updated_success"), "success");
      } else {
        await dailyTripAssignmentApi.create(payload);
        Swal.fire(t("common.success"), t("common.added_success"), "success");
      }
      drawerForm.finish({ companyUniqueId, projectId });
    } catch (err: any) {
      Swal.fire(t("common.save_failed"), extractError(err) ?? t("common.save_failed_desc"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const set = (field: keyof FormState) => (value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
      ...(field === "staff_template_id" ? { alt_staff_template_id: "" } : {}),
    }));
    setFieldErrors((prev) => ({ ...prev, [field]: "" }));
  };

  // ── Render ────────────────────────────────────────────────────────────────
  const scheduleHasError = Boolean(
    fieldErrors.trip_date || fieldErrors.scheduled_time || fieldErrors.trip_plan_id || fieldErrors.staff_template_id,
  );
  const coverageHasError = Boolean(fieldErrors.ward_ids);
  const goBack = () => drawerForm.cancel({ companyUniqueId, projectId });

  const title = isEdit
    ? t("admin.daily_trip_assignment.form_title_edit")
    : t("admin.daily_trip_assignment.form_title_new");

  const formBody = (
        <form onSubmit={handleSubmit} noValidate className="space-y-3 sm:space-y-4">
          <FormSection
            index={1}
            title={t("admin.daily_trip_assignment.section_organisation", "Organisation")}
            description={t("admin.daily_trip_assignment.section_organisation_desc", "Company and project this trip belongs to.")}
            columns={2}
          >
            {/* Company */}
            <ValidatedField label={t("admin.nav.company")}>
              <FormSelect
                value={companyUniqueId}
                onChange={(v) => onCompanyChange(v)}
                options={companies}
                disabled={Boolean(loggedInCompanyUniqueId) || (!isSuperAdmin && !loggedInCompanyUniqueId) || companies.length === 0}
                placeholder={loggedInCompanyUniqueId
                    ? t("common.company_from_profile")
                    : t("common.select_item_placeholder", { item: t("admin.nav.company") })}
              />
            </ValidatedField>

            {/* Project */}
            <ValidatedField label={t("admin.nav.project")}>
              <FormSelect
                value={projectId}
                onChange={(v) => setProjectId(v)}
                options={projects}
                disabled={!companyUniqueId || projects.length === 0}
                placeholder={companyUniqueId
                    ? t("common.select_item_placeholder", { item: t("admin.nav.project") })
                    : t("common.select_company_first")}
              />
            </ValidatedField>
          </FormSection>

          <FormSection
            index={2}
            title={t("admin.daily_trip_assignment.section_schedule", "Schedule & crew")}
            description={t("admin.daily_trip_assignment.section_schedule_desc", "When the trip runs, which plan it follows and who works it.")}
            columns={2}
            hasError={scheduleHasError}
          >
            {/* Trip Date */}
            <ValidatedField
              label={t("admin.daily_trip_assignment.trip_date")}
              required
              error={fieldErrors.trip_date || undefined}
              shakeSignal={submitAttempts}
            >
              <Input
                type="date"
                value={formData.trip_date}
                onChange={(e) => set("trip_date")(e.target.value)}
                disabled={!projectId}
                required
              />
            </ValidatedField>

            {/* Start Time */}
            <ValidatedField
              label={t("admin.daily_trip_assignment.start_time")}
              required
              error={fieldErrors.scheduled_time || undefined}
              shakeSignal={submitAttempts}
            >
              <Input
                type="time"
                value={formData.scheduled_time}
                onChange={(e) => set("scheduled_time")(e.target.value)}
                disabled={!projectId}
                required
              />
            </ValidatedField>

            {/* Trip Plan */}
            <ValidatedField
              label={t("admin.daily_trip_assignment.trip_plan")}
              required
              error={fieldErrors.trip_plan_id || undefined}
              shakeSignal={submitAttempts}
            >
              <Select
                value={formData.trip_plan_id}
                onChange={handleTripPlanChange}
                options={resolvedTripPlan}
                placeholder={t("admin.daily_trip_assignment.select_trip_plan")}
                disabled={fetching || !projectId}
              />
            </ValidatedField>

            {/* Staff Template */}
            <ValidatedField
              label={t("admin.daily_trip_assignment.staff_template")}
              required
              error={fieldErrors.staff_template_id || undefined}
              shakeSignal={submitAttempts}
            >
              <Select
                value={formData.staff_template_id}
                onChange={set("staff_template_id")}
                options={resolvedStaffTemplates}
                placeholder={t("admin.daily_trip_assignment.select_staff_template")}
                disabled={fetching || !projectId}
              />
            </ValidatedField>

            {/* Alternative Staff Template — only shown when alternatives exist for the selected staff template */}
            {altStaffOptions.length > 0 && (
              <ValidatedField
                full
                label={t("admin.daily_trip_assignment.alt_staff_template")}
                hint={t("admin.daily_trip_assignment.alt_staff_template_hint")}
              >
                <Select
                  value={formData.alt_staff_template_id}
                  onChange={set("alt_staff_template_id")}
                  options={resolvedAltStaffOptions}
                  placeholder={t("admin.daily_trip_assignment.select_alt_staff_template")}
                  disabled={fetching || !projectId}
                />
              </ValidatedField>
            )}

            {/* Effective Staff Banner */}
            {formData.staff_template_id && formData.trip_date && (
              <div className="sm:col-span-full">
                <div className={`rounded-lg border px-4 py-2.5 text-sm font-medium ${
                  resolvedAltStaff
                    ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
                    : "border-success-300 bg-success-50 text-success-800 dark:border-success-500/40 dark:bg-success-500/10 dark:text-success-300"
                }`}>
                  {resolvedAltStaff
                    ? t("admin.daily_trip_assignment.alt_staff_active", { code: resolvedAltStaff.display_code ?? resolvedAltStaff.unique_id })
                    : t("admin.daily_trip_assignment.base_staff_template", { label: resolvedStaffTemplates.find((s) => s.value === formData.staff_template_id)?.label ?? "" })}
                </div>
              </div>
            )}
          </FormSection>

          <FormSection
            index={3}
            title={t("admin.daily_trip_assignment.section_coverage", "Coverage & waste types")}
            description={t("admin.daily_trip_assignment.section_coverage_desc", "Area served by this trip and the waste streams it collects.")}
            columns={2}
            hasError={coverageHasError}
          >
            {/* Zone — shown when trip plan has a zone (auto-filled, read-only) */}
            {formData.zone_id && (
              <ValidatedField label={t("common.zone")}>
                <Select
                  value={formData.zone_id}
                  onChange={handleZoneChange}
                  options={resolvedZones}
                  placeholder={t("common.select_item_placeholder", { item: t("common.zone") })}
                />
              </ValidatedField>
            )}

            {/* Panchayat — shown when trip plan has a panchayat (auto-filled) */}
            {formData.panchayat_id && (
              <ValidatedField label={t("admin.nav.panchayat")}>
                <Select
                  value={formData.panchayat_id}
                  onChange={(value) =>
                    setFormData((prev) => ({ ...prev, panchayat_id: value, ward_ids: [] }))
                  }
                  options={resolvedPanchayats}
                  placeholder={t("admin.daily_trip_assignment.select_plb")}
                  disabled={fetching || !projectId}
                />
              </ValidatedField>
            )}

            {/* Wards — shown when zone or panchayat is set */}
            {(formData.zone_id || formData.panchayat_id) && (
              <ValidatedField
                label={t("admin.daily_trip_assignment.wards")}
                required
                hint={t("admin.daily_trip_assignment.select_one_or_more")}
                error={fieldErrors.ward_ids || undefined}
                shakeSignal={submitAttempts}
              >
                <MultiSelect
                  value={formData.ward_ids}
                  onChange={(e) => {
                    const values = Array.isArray(e.value) ? e.value.map(String) : [];
                    setFormData((prev) => ({ ...prev, ward_ids: values }));
                    setFieldErrors((prev) => ({ ...prev, ward_ids: "" }));
                  }}
                  options={resolvedWards}
                  optionLabel="label"
                  optionValue="value"
                  placeholder={t("admin.daily_trip_assignment.select_wards")}
                  display="chip"
                  className="w-full"
                  disabled={fetching || !projectId}
                />
              </ValidatedField>
            )}

            {/* Fallback — no trip plan selected yet: let user manually pick Zone or Panchayat */}
            {!formData.trip_plan_id && !formData.zone_id && !formData.panchayat_id && (
              <ValidatedField
                label={t("admin.daily_trip_assignment.zone_plb")}
                required
                error={fieldErrors.ward_ids || undefined}
                shakeSignal={submitAttempts}
              >
                <p className="text-xs text-gray-400">{t("admin.daily_trip_assignment.select_plan_autofill")}</p>
              </ValidatedField>
            )}

            {/* Waste Types */}
            {(hasBinStops || hasHouseholdStops) && (
              <ValidatedField
                label={t("admin.daily_trip_assignment.waste_types")}
                required
                hint={t("admin.daily_trip_assignment.select_one_or_more")}
              >
                <MultiSelect
                  value={formData.waste_type_ids}
                  onChange={(e) => {
                    const values = Array.isArray(e.value) ? e.value.map(String) : [];
                    setFormData((prev) => ({
                      ...prev,
                      waste_type_ids: values,
                      household_waste_type_ids: values,
                    }));
                  }}
                  options={resolvedWasteTypes}
                  optionLabel="label"
                  optionValue="value"
                  maxSelectedLabels={3}
                  placeholder={t("admin.daily_trip_assignment.select_waste_types")}
                  disabled={fetching}
                  className="!flex !h-10 !w-full !items-center !rounded-md !border !border-gray-300 !bg-white !px-3 !py-2 !text-sm !shadow-none focus:!ring-2 focus:!ring-blue-500 disabled:!opacity-50"
                  pt={{
                    labelContainer: { className: "!flex !flex-1 !items-center !overflow-hidden" },
                    label: { className: "!m-0 !block !truncate !p-0 !text-sm !leading-5 !text-gray-900" },
                    trigger: { className: "!ml-2 !flex !h-4 !w-4 !shrink-0 !items-center !justify-center !text-gray-500" },
                    dropdownIcon: { className: "!h-4 !w-4 !opacity-50" },
                  }}
                />
              </ValidatedField>
            )}
          </FormSection>

          <FormSection
            index={4}
            title={t("admin.daily_trip_assignment.section_status", "Status & remarks")}
            description={t("admin.daily_trip_assignment.section_status_desc", "Progress of the trip and any notes for the crew.")}
            columns={2}
          >
            {/* Status — edit only */}
            {isEdit && (
              <ValidatedField label={t("common.status")}>
                <Select
                  value={formData.status}
                  onChange={set("status")}
                  options={STATUS_OPTIONS}
                  placeholder={t("common.select_status")}
                />
              </ValidatedField>
            )}

            {isEdit && (
              <ValidatedField label={t("admin.daily_trip_assignment.actual_start_time")}>
                <Input value={actualStartTime || "—"} disabled className="bg-gray-50" />
              </ValidatedField>
            )}

            {isEdit && (
              <ValidatedField label={t("admin.daily_trip_assignment.actual_end_time")}>
                <Input value={actualEndTime || "—"} disabled className="bg-gray-50" />
              </ValidatedField>
            )}

            {/* Remarks */}
            <ValidatedField full label={t("admin.daily_trip_assignment.remarks")}>
              <textarea
                value={formData.remarks}
                onChange={(e) => set("remarks")(e.target.value)}
                rows={3}
                placeholder={t("admin.daily_trip_assignment.remarks_placeholder")}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </ValidatedField>
          </FormSection>

          {isEdit && (collectionPoints.length > 0 || householdCollectionPoints.length > 0) && (() => {
            const binWeight = collectionPoints.reduce(
              (sum, point) => sum + (Number(point.collected_weight_kg) || 0), 0,
            );
            const householdWeight = householdCollectionPoints.reduce(
              (sum, stop) => sum + (Number(stop.collected_weight_kg) || 0), 0,
            );
            return (
              <div className="rounded-lg border border-gray-200 bg-white p-4 flex flex-wrap items-center gap-6">
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-wide">{t("admin.daily_trip_assignment.total_weight")}</p>
                  <p className="text-xl font-bold text-gray-900">{t("admin.daily_trip_assignment.kg_value", { value: (binWeight + householdWeight).toFixed(2) })}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-wide">{t("admin.daily_trip_assignment.bin_weight")}</p>
                  <p className="text-sm font-semibold text-gray-700">{t("admin.daily_trip_assignment.kg_value", { value: binWeight.toFixed(2) })}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-wide">{t("admin.daily_trip_assignment.household_weight")}</p>
                  <p className="text-sm font-semibold text-gray-700">{t("admin.daily_trip_assignment.kg_value", { value: householdWeight.toFixed(2) })}</p>
                </div>
              </div>
            );
          })()}

          <FormSection
            index={5}
            title={t("admin.daily_trip_assignment.collection_points_title")}
            description={isEdit
              ? t("admin.daily_trip_assignment.collection_points_desc_edit")
              : t("admin.daily_trip_assignment.collection_points_desc_new")}
            columns={1}
            bodyClassName="gap-0 p-0 sm:p-0"
            aside={(visibleCollectionPoints.length > 0 || (!isEdit && formData.trip_plan_id)) ? (
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-200">
                {collectionPoints.length > 0
                  ? t("admin.daily_trip_assignment.stops_count", { count: countCollectionPointStops(visibleCollectionPoints) })
                  : t("admin.daily_trip_assignment.stops_count_preview", { count: countCollectionPointStops((tripPlanRecords.find(p => (p.unique_id ?? p.id) === formData.trip_plan_id)?.plan_collection_points ?? []).filter((s: any) => s.collection_type === "bin_collection" && s.bin_id && s.is_active !== false)) })}
              </span>
            ) : undefined}
          >

            {visibleCollectionPoints.length === 0 ? (
              (() => {
                const plan = tripPlanRecords.find(p => (p.unique_id ?? p.id) === formData.trip_plan_id);
                const previewStops: any[] = (plan?.plan_collection_points ?? [])
                  .filter((s: any) => s.collection_type === "bin_collection" && s.bin_id && s.is_active !== false)
                  .map((s: any) => ({ ...s, sequence: previewSequenceStart.get(String(s.unique_id ?? "")) ?? s.sequence }))
                  .sort((a: any, b: any) => (Number(a.sequence) || 0) - (Number(b.sequence) || 0));
                if (!isEdit && previewStops.length > 0) {
                  return (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200 text-sm">
                        <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
                          <tr>
                            <th className="px-4 py-3">{t("admin.daily_trip_assignment.seq")}</th>
                            <th className="px-4 py-3">{t("admin.daily_trip_assignment.collection_point")}</th>
                            <th className="px-4 py-3">{t("admin.daily_trip_assignment.bin")}</th>
                            <th className="px-4 py-3">{t("common.waste_type")}</th>
                            <th className="px-4 py-3">{t("common.status")}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 bg-white">
                          {previewStops.map((stop: any, i: number) => (
                            <tr key={stop.unique_id ?? i} className="text-gray-500 italic">
                              <td className="px-4 py-3">{stop.sequence ?? i + 1}</td>
                              <td className="px-4 py-3">{stop.collection_point?.cp_name ?? stop.collection_point_id ?? "—"}</td>
                              <td className="px-4 py-3">{stop.bin?.bin_name ?? stop.bin_id ?? "—"}</td>
                              <td className="px-4 py-3">
                                {binWasteTypeName(stop.bin) === "—"
                                  ? "—"
                                  : <WasteTypeWeights names={[binWasteTypeName(stop.bin)]} />}
                              </td>
                              <td className="px-4 py-3">
                                <span className="inline-flex items-center rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800">{statusLabel("Pending")}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="px-4 py-2 text-xs text-gray-400 italic">{t("admin.daily_trip_assignment.points_created_on_save")}</p>
                    </div>
                  );
                }
                return (
                  <div className="px-4 py-6 text-sm text-gray-500">
                    {isEdit
                      ? t("admin.daily_trip_assignment.no_points_attached")
                      : formData.trip_plan_id
                        ? t("admin.daily_trip_assignment.no_bin_stops_in_plan")
                        : t("admin.daily_trip_assignment.select_plan_preview_points")}
                  </div>
                );
              })()
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
                    <tr>
                      <th className="px-4 py-3">{t("admin.daily_trip_assignment.seq")}</th>
                      <th className="px-4 py-3">{t("admin.daily_trip_assignment.collection_point")}</th>
                      <th className="px-4 py-3">{t("admin.daily_trip_assignment.bin")}</th>
                      <th className="px-4 py-3">{t("common.waste_type")}</th>
                      <th className="px-4 py-3">{t("admin.daily_trip_assignment.weight_kg")}</th>
                      <th className="px-4 py-3">{t("common.collected")}</th>
                      <th className="px-4 py-3">{t("common.status")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {visibleCollectionPoints.map((point, index) => {
                      const ptKey = point.unique_id ?? point.collection_point_id;
                      const currentBinId = String(point.bin_id ?? "");

                      const updatePoint = (patch: Partial<DailyTripCollectionPointInline>) =>
                        setCollectionPoints((prev) => prev.map((item) =>
                          (item.unique_id ?? item.collection_point_id) === ptKey ? { ...item, ...patch } : item
                        ));
                      return (
                      <tr key={ptKey ?? index}>
                        <td className="px-4 py-3">
                          <Input
                            type="number"
                            min={1}
                            value={String(point.sequence ?? index + 1)}
                            onChange={(e) => updatePoint({ sequence: Number(e.target.value || 1) })}
                            className="h-9 w-20"
                          />
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-800">{pointLabel(point)}</td>
                        <td className="px-4 py-3 text-gray-600">{binLabel(point)}</td>
                        <td className="px-4 py-3 text-gray-600">
                          {(() => {
                            const name = (point as any).waste_type_name ??
                              binWasteTypeName(
                                bins.find((bin) => String(bin?.unique_id ?? bin?.id ?? "") === currentBinId)
                              );
                            // A bin holds one waste type, so its weight is the bin's collected weight.
                            return name && name !== "—"
                              ? <WasteTypeWeights names={[name]} stop={point} />
                              : "—";
                          })()}
                        </td>
                        <td className="px-4 py-3">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            value={String(point.collected_weight_kg ?? "")}
                            onChange={(e) => updatePoint({ collected_weight_kg: e.target.value })}
                            className="h-9 w-28"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={Boolean(point.is_collected)}
                            onChange={(e) => updatePoint({ is_collected: e.target.checked, status: e.target.checked ? "Collected" : "Pending" })}
                            className="h-4 w-4 rounded border-gray-300"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <FormSelect
                            value={point.status ?? "Pending"}
                            onChange={(v) => updatePoint({ status: v, is_collected: v === "Collected" })}
                            options={POINT_STATUS_OPTIONS}
                            placeholder={null}
                          />
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </FormSection>

          {/* Daily Trip Household Collection Points */}
          {/* Customer stops are split into Household and Bulk Waste sections
              (same design); each section only lists its own collection type. */}
          {hasHouseholdStops && (["household_collection", "bulk_waste_collection"] as const).map((kind) => {
            const isBulkSection = kind === "bulk_waste_collection";
            const ofKind = (stop: any) => String(stop?.collection_type ?? "household_collection") === kind;
            const sectionPlan = tripPlanRecords.find(p => (p.unique_id ?? p.id) === formData.trip_plan_id);
            const sectionSourceStops: any[] = Array.isArray(sectionPlan?.plan_collection_points) ? sectionPlan.plan_collection_points : [];
            const planHasKind = sectionSourceStops.length > 0
              ? sectionSourceStops.some(ofKind)
              : String(sectionPlan?.collection_type) === kind;
            const kindStops = householdCollectionPoints.filter(ofKind);
            // Hide a section the trip doesn't use (keep Household for the
            // empty message when the trip has no customer stops at all).
            const showSection = isEdit
              ? kindStops.length > 0 || (!isBulkSection && householdCollectionPoints.length === 0)
              : planHasKind || (!isBulkSection && !sectionSourceStops.some((s: any) => ["household_collection", "bulk_waste_collection"].includes(String(s?.collection_type))));
            if (!showSection) return null;
            return (
            <div key={kind} className="rounded-lg border border-purple-200">
              <div className="flex items-center justify-between border-b border-purple-200 bg-purple-50 px-4 py-3">
                <div>
                  <h2 className="text-base font-semibold text-purple-800">
                    {isBulkSection
                      ? t("admin.daily_trip_assignment.bulk_points_title")
                      : t("admin.daily_trip_assignment.household_points_title")}
                  </h2>
                  <p className="text-xs text-purple-600">
                    {isEdit
                      ? t("admin.daily_trip_assignment.customer_points_desc_edit")
                      : t("admin.daily_trip_assignment.customer_points_desc_new")}
                  </p>
                </div>
                {isEdit ? (
                  kindStops.length > 0 && (
                    <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-700">
                      {t("admin.daily_trip_assignment.stops_count", { count: kindStops.length })}
                    </span>
                  )
                ) : (() => {
                  const plan = tripPlanRecords.find(p => (p.unique_id ?? p.id) === formData.trip_plan_id);
                  const count = (plan?.plan_collection_points ?? [])
                    .filter((s: any) => ofKind(s) && s.is_active !== false)
                    .reduce((sum: number, s: any) => sum + customersForPreviewStop(plan, s).length, 0);
                  return count > 0 ? (
                    <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-700">
                      {t("admin.daily_trip_assignment.stops_count_preview", { count })}
                    </span>
                  ) : null;
                })()}
              </div>

              {!isEdit && (() => {
                const plan = tripPlanRecords.find(p => (p.unique_id ?? p.id) === formData.trip_plan_id);
                const sourceStops: any[] = Array.isArray(plan?.plan_collection_points) ? plan.plan_collection_points : [];
                const effectiveSourceStops = (sourceStops.length > 0
                  ? sourceStops
                  : ["household_collection", "bulk_waste_collection"].includes(String(plan?.collection_type))
                    ? [{ collection_type: plan?.collection_type }]
                    : []
                ).filter(ofKind);
                const previewStopsWithCustomers = sourceStops
                  .filter((s: any) => s.customer_id && ofKind(s) && s.is_active !== false)
                  .map((s: any) => ({ ...s, sequence: previewSequenceStart.get(String(s.unique_id ?? "")) ?? s.sequence }));
                const needsExpansion = effectiveSourceStops.some((stop: any) =>
                  ["household_collection", "bulk_waste_collection"].includes(String(stop.collection_type)) && !stop.customer_id,
                );
                const previewHouseholdStops: any[] = needsExpansion && previewCustomers.length > 0
                  ? effectiveSourceStops
                      .filter((stop: any) =>
                        ["household_collection", "bulk_waste_collection"].includes(String(stop.collection_type)) &&
                        !stop.customer_id && stop.is_active !== false)
                      .flatMap((stop: any) => {
                        const startSequence = previewSequenceStart.get(String(stop.unique_id ?? "")) ?? stop.sequence ?? 1;
                        return customersForPreviewStop(plan, stop)
                          .map((customer, index) => ({
                            ...stop,
                            unique_id: String(stop.unique_id ?? "preview") + "-" + String(customer.unique_id ?? customer.id ?? ""),
                            customer_id: String(customer.unique_id ?? customer.id ?? ""),
                            customer: {
                              unique_id: String(customer.unique_id ?? customer.id ?? ""),
                              customer_name: customer.customer_name,
                              building_no: customer.building_no,
                              street: customer.street,
                              ward_id: customer.ward_id,
                              ward_name: customer.ward_name,
                              waste_types: customer.waste_types,
                            },
                            sequence: startSequence + index,
                          }));
                      })
                  : [];
                const allPreviewStops = [...previewStopsWithCustomers, ...previewHouseholdStops]
                  .sort((a: any, b: any) => (Number(a.sequence) || 0) - (Number(b.sequence) || 0));
                if (allPreviewStops.length === 0) {
                  return (
                    <div className="px-4 py-6 text-sm text-gray-500">
                      {formData.trip_plan_id ? t("admin.daily_trip_assignment.no_customer_stops_in_plan") : t("admin.daily_trip_assignment.select_plan_preview_stops")}
                    </div>
                  );
                }
                return (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200 text-sm">
                      <thead className="bg-purple-50 text-left text-xs font-semibold uppercase text-purple-600">
                        <tr>
                          <th className="px-4 py-3">{t("admin.daily_trip_assignment.seq")}</th>
                          <th className="px-4 py-3">{t("common.customer")}</th>
                          <th className="px-4 py-3">{t("common.address")}</th>
                          <th className="px-4 py-3">{t("admin.daily_trip_assignment.weight_kg")}</th>
                          {isBulkSection ? (
                            <th className="px-4 py-3">{t("common.waste_type")}</th>
                          ) : (
                            <>
                              <th className="px-4 py-3">{t("admin.daily_trip_assignment.wet_kg")}</th>
                              <th className="px-4 py-3">{t("admin.daily_trip_assignment.dry_kg")}</th>
                              <th className="px-4 py-3">{t("admin.daily_trip_assignment.mixed_kg")}</th>
                              <th className="px-4 py-3">{t("admin.daily_trip_assignment.sanitary_kg")}</th>
                            </>
                          )}
                          <th className="px-4 py-3">{t("common.status")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 bg-white">
                        {allPreviewStops.map((stop: any, i: number) => (
                          <tr key={stop.unique_id ?? i} className="italic text-gray-500">
                            <td className="px-4 py-3">{stop.sequence ?? i + 1}</td>
                            <td className="px-4 py-3">{stop.customer?.customer_name ?? stop.customer_id ?? "—"}</td>
                            <td className="px-4 py-3 text-xs">{[stop.customer?.building_no, stop.customer?.street].filter(Boolean).join(", ") || "—"}</td>
                            {/* Weights are recorded during collection — empty in the preview. */}
                            <td className="px-4 py-3">—</td>
                            {isBulkSection ? (
                              <td className="px-4 py-3"><WasteTypeWeights names={customerWasteTypeList(stop.customer)} /></td>
                            ) : (
                              <>
                                <td className="px-4 py-3">—</td>
                                <td className="px-4 py-3">—</td>
                                <td className="px-4 py-3">—</td>
                                <td className="px-4 py-3">—</td>
                              </>
                            )}
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800">{statusLabel("Pending")}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="px-4 py-2 text-xs italic text-gray-400">{t("admin.daily_trip_assignment.stops_created_on_save")}</p>
                  </div>
                );
              })()}

              {isEdit && (
                kindStops.length === 0 ? (
                  <div className="px-4 py-6 text-sm text-gray-500">{t("admin.daily_trip_assignment.no_customer_stops_attached")}</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200 text-sm">
                      <thead className="bg-purple-50 text-left text-xs font-semibold uppercase text-purple-600">
                        <tr>
                          <th className="px-4 py-3">{t("admin.daily_trip_assignment.seq")}</th>
                          <th className="px-4 py-3">{t("common.customer")}</th>
                          <th className="px-4 py-3">{t("common.address")}</th>
                          <th className="px-4 py-3">{t("admin.daily_trip_assignment.weight_kg")}</th>
                          {isBulkSection ? (
                            <th className="px-4 py-3">{t("common.waste_type")}</th>
                          ) : (
                            <>
                              <th className="px-4 py-3">{t("admin.daily_trip_assignment.wet_kg")}</th>
                              <th className="px-4 py-3">{t("admin.daily_trip_assignment.dry_kg")}</th>
                              <th className="px-4 py-3">{t("admin.daily_trip_assignment.mixed_kg")}</th>
                              <th className="px-4 py-3">{t("admin.daily_trip_assignment.sanitary_kg")}</th>
                            </>
                          )}
                          <th className="px-4 py-3">{t("common.collected")}</th>
                          <th className="px-4 py-3">{t("common.status")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 bg-white">
                        {kindStops.map((stop, index) => {
                          const stopKey = stop.unique_id ?? stop.customer_id;
                          const updateStop = (patch: Partial<DailyTripHouseholdCollectionInline>) =>
                            setHouseholdCollectionPoints((prev) => prev.map((item) =>
                              (item.unique_id ?? item.customer_id) === stopKey ? { ...item, ...patch } : item
                            ));
                          return (
                            <tr key={stopKey ?? index}>
                              <td className="px-4 py-3">
                                <Input type="number" min={1} value={String(stop.sequence ?? index + 1)} onChange={(e) => updateStop({ sequence: Number(e.target.value || 1) })} className="h-9 w-20" />
                              </td>
                              <td className="px-4 py-3 font-medium text-gray-800">{stop.customer?.customer_name ?? stop.customer_id ?? "—"}</td>
                              <td className="px-4 py-3 text-xs text-gray-600">{[stop.customer?.building_no, stop.customer?.street].filter(Boolean).join(", ") || "—"}</td>
                              <td className="px-4 py-3">
                                <Input type="number" min={0} step="0.01" value={String(stop.collected_weight_kg ?? "")} onChange={(e) => updateStop({ collected_weight_kg: e.target.value })} className="h-9 w-28" />
                              </td>
                              {isBulkSection ? (
                                <td className="px-4 py-3 text-gray-600"><WasteTypeWeights names={customerWasteTypeList(stop.customer)} stop={stop} /></td>
                              ) : (
                                <>
                                  <td className="px-4 py-3 text-gray-600">{stop.wet_waste ?? "—"}</td>
                                  <td className="px-4 py-3 text-gray-600">{stop.dry_waste ?? "—"}</td>
                                  <td className="px-4 py-3 text-gray-600">{stop.mixed_waste ?? "—"}</td>
                                  <td className="px-4 py-3 text-gray-600">{stop.sanitary_waste ?? "—"}</td>
                                </>
                              )}
                              <td className="px-4 py-3">
                                <input type="checkbox" checked={Boolean(stop.is_collected)} onChange={(e) => updateStop({ is_collected: e.target.checked, status: e.target.checked ? "Collected" : "Pending" })} className="h-4 w-4 rounded border-gray-300" />
                              </td>
                              <td className="px-4 py-3">
                                <FormSelect
                                  value={stop.status ?? "Pending"}
                                  onChange={(v) => updateStop({ status: v, is_collected: v === "Collected" })}
                                  options={STOP_STATUS_OPTIONS}
                                  placeholder={null}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              )}
            </div>
            );
          })}

          {/* Actions — sticky on phones so Save is always reachable */}
          <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
            <Button type="button" variant="outline" onClick={goBack} className="rounded-lg">
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={isSubmitting || loadingRecord || fetching} className="rounded-lg">
              {isSubmitting ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
              ) : (
                <Check className="h-4 w-4" aria-hidden />
              )}
              {isSubmitting ? t("common.saving") : isEdit ? t("common.update") : t("common.save")}
            </Button>
          </div>
        </form>
  );

  if (drawerForm.isDrawer) {
    return (
      <FormDrawer
        open={drawerForm.open}
        onOpenChange={(next) => {
          if (!next) goBack();
        }}
        title={title}
        description={t("admin.daily_trip_assignment.form_desc")}
        width="full"
      >
        {formBody}
      </FormDrawer>
    );
  }

  return (
    <div className="p-3">
      <ComponentCard title={title} desc={t("admin.daily_trip_assignment.form_desc")}>
        {formBody}
      </ComponentCard>
    </div>
  );
}
