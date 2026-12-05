import { useEffect, useState } from "react";
import { CheckCircle2, ClipboardList, Loader2, MapPinned, UserRound } from "lucide-react";
import Swal from "@/lib/notify";
import ComponentCard from "@/components/common/ComponentCard";
import { FormDrawer, useDrawerForm, type DrawerFormProps } from "@/components/common/kit";
import AutoDetectLocationButton from "@/components/form/AutoDetectLocationButton";
import { Input } from "@/components/ui/input";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { adminApi } from "@/helpers/admin/registry";
import {
  complaintCategoryApi,
  complaintPriorityApi,
  complaintSourceApi,
  complaintStatusApi,
  complaintSubcategoryApi,
  complaintTicketApi,
  geoApi,
} from "@/features/complaintTicketing/api";
import type { GeoOption, LocalBodyOption } from "@/features/complaintTicketing/types";
import { asArray, errorText } from "../utils";
import { ticketSchema } from "@/schemas/core_modules/complaintManagement/ticket.schema";
import { toSwalMessage } from "@/lib/zodErrors";
import { capitalize } from "@/utils/capitalize";
import { scopeFieldState } from "@/pages/admin/modules/masters/shared/dataScopeOptions";
import { FormSelect } from "@/components/common/FormSelect";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { CompanyProjectFields } from "@/components/common/CompanyProjectFields";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { FormSection, ValidatedField } from "@/components/common/kit";

const STEP_DESCRIPTIONS = [
  "Organisation and who is raising the complaint.",
  "What the complaint is about.",
  "Where the issue is.",
  "Check the details before creating the ticket.",
] as const;

const STEPS = [
  { label: "Citizen", icon: UserRound },
  { label: "Complaint", icon: ClipboardList },
  { label: "Location", icon: MapPinned },
  { label: "Review", icon: CheckCircle2 },
] as const;
const REVIEW_STEP = STEPS.length - 1;

const reviewRow = (label: string, value?: string | null) => (
  <div className="flex justify-between gap-4 border-b border-gray-100 py-1.5 text-sm last:border-0 dark:border-gray-800">
    <span className="text-gray-500">{label}</span>
    <span className="text-right font-medium text-gray-800 dark:text-gray-200">{value?.trim() ? value : "—"}</span>
  </div>
);

const reviewCard = (title: string, icon: React.ReactNode, body: React.ReactNode) => (
  <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-800">
    <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
      {icon}
      {title}
    </div>
    {body}
  </div>
);

export default function TicketWizardForm(props: DrawerFormProps = {}) {
  const { encComplaintTicket, encComplaint } = getEncryptedRoute();
  const { listPath } = createCrudRoutePaths(encComplaintTicket, encComplaint);
  // Page (routed) or right-hand sheet (from the list): same wizard either way.
  const drawerForm = useDrawerForm(props, listPath);
  // A ticket is company/project-scoped, so the tenancy is part of step 1 —
  // `CompanyScopedViewSet` stamps it from the payload on create.
  const {
    companyUniqueId,
    projectId,
    projects,
    companies,
    isSuperAdmin,
    loggedInCompanyUniqueId,
    setProjectId,
    onCompanyChange,
  } = useCompanyProjectSelection({ isEdit: false });

  const [showOperationalContext, setShowOperationalContext] = useState(false);
  const [customers, setCustomers] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [wasteTypes, setWasteTypes] = useState<any[]>([]);
  const [subcategories, setSubcategories] = useState<any[]>([]);
  const [priorities, setPriorities] = useState<any[]>([]);
  const [sources, setSources] = useState<any[]>([]);
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState<string | null>(null);
  // Bumped on every failed step validation so the offending field re-shakes.
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const [saving, setSaving] = useState(false);
  const [states, setStates] = useState<GeoOption[]>([]);
  const [districts, setDistricts] = useState<GeoOption[]>([]);
  const [panchayats, setPanchayats] = useState<LocalBodyOption[]>([]);
  const [zones, setZones] = useState<LocalBodyOption[]>([]);
  const [wards, setWards] = useState<LocalBodyOption[]>([]);
  const [form, setForm] = useState({
    customer: "",
    wa_phone: "",
    profile_name: "",
    source: "",
    category: "",
    waste_types: [] as string[],
    subcategory: "",
    priority: "",
    status: "",
    title: "",
    description: "",
    incident_type: "other",
    trip_reference: "",
    driver_reference: "",
    operator_reference: "",
    vehicle_reference: "",
    other_reference: "",
    location_text: "",
    latitude: "",
    longitude: "",
    state: "",
    district: "",
    panchayat: "",
    zone: "",
    ward: "",
  });

  useEffect(() => {
    Promise.all([
      adminApi.customerCreations.readAll().catch(() => []),
      complaintCategoryApi.readAll().catch(() => []),
      complaintSubcategoryApi.readAll().catch(() => []),
      complaintPriorityApi.readAll().catch(() => []),
      complaintStatusApi.readAll().catch(() => []),
      complaintSourceApi.readAll().catch(() => []),
    ]).then(([customerRows, categoryRows, subcategoryRows, priorityRows, statusRows, sourceRows]) => {
      setCustomers(asArray(customerRows));
      setCategories(asArray(categoryRows));
      setSubcategories(asArray(subcategoryRows));
      setPriorities(asArray(priorityRows));
      setSources(asArray(sourceRows));
      setForm((prev) => ({
        ...prev,
        priority: asArray<any>(priorityRows)[0]?.unique_id ?? "",
        status: asArray<any>(statusRows).find((item) => item.status_code === "SUBMITTED")?.unique_id ?? asArray<any>(statusRows)[0]?.unique_id ?? "",
        source: asArray<any>(sourceRows).find((item) => item.source_code === "ADMIN")?.unique_id ?? asArray<any>(sourceRows)[0]?.unique_id ?? "",
      }));
    });
    geoApi.states().then(setStates).catch(() => setStates([]));
    geoApi.districts().then(setDistricts).catch(() => setDistricts([]));
  }, []);

  // Waste types are per company/project — loading them unscoped listed the
  // same name once per project. Scope to the ticket's tenancy (as the
  // collection point / trip plan forms do) and collapse names that still
  // repeat, since they render identically once capitalized.
  useEffect(() => {
    if (!companyUniqueId || !projectId) {
      setWasteTypes([]);
      setForm((prev) => (prev.waste_types.length ? { ...prev, waste_types: [] } : prev));
      return;
    }
    let cancelled = false;
    adminApi.wasteTypes
      .readAll({ params: { company_id: companyUniqueId, project_id: projectId } })
      .catch(() => [])
      .then((rows) => {
        if (cancelled) return;
        const seen = new Set<string>();
        const unique = asArray<{ unique_id: string; waste_type_name?: string }>(rows).filter((item) => {
          const key = String(item.waste_type_name ?? "").trim().toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setWasteTypes(unique);
        const ids = new Set(unique.map((item) => item.unique_id));
        setForm((prev) => ({ ...prev, waste_types: prev.waste_types.filter((id) => ids.has(id)) }));
      });
    return () => {
      cancelled = true;
    };
  }, [companyUniqueId, projectId]);

  // Data Scope — when the logged-in staff's own scope pins a level to
  // exactly one value, that field shows pre-filled and non-editable instead
  // of an editable dropdown. Several scoped values (or none) leave the
  // field editable as before.
  const stateScope = scopeFieldState("state");
  const districtScope = scopeFieldState("district");
  const panchayatScope = scopeFieldState("panchayat");
  const wardScope = scopeFieldState("ward");

  useEffect(() => {
    const patch: Partial<typeof form> = {};
    if (stateScope.mode === "locked" && !form.state) patch.state = stateScope.options[0].value;
    if (districtScope.mode === "locked" && !form.district) patch.district = districtScope.options[0].value;
    if (panchayatScope.mode === "locked" && !form.panchayat) patch.panchayat = panchayatScope.options[0].value;
    if (wardScope.mode === "locked" && !form.ward) patch.ward = wardScope.options[0].value;
    if (Object.keys(patch).length) setForm((prev) => ({ ...prev, ...patch }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    stateScope.mode,
    districtScope.mode,
    panchayatScope.mode,
    wardScope.mode,
    form.state,
    form.district,
    form.panchayat,
    form.ward,
  ]);

  useEffect(() => {
    if (!form.district) {
      setPanchayats([]);
      setZones([]);
      setWards([]);
      return;
    }
    let cancelled = false;
    Promise.all([
      geoApi.panchayats(form.district).catch(() => []),
      geoApi.zones(form.district).catch(() => []),
    ]).then(([panchayatRows, zoneRows]) => {
      if (!cancelled) {
        setPanchayats(panchayatRows);
        setZones(zoneRows);
      }
    }).catch(() => {
      if (!cancelled) {
        setPanchayats([]);
        setZones([]);
      }
    });
    return () => { cancelled = true; };
  }, [form.district]);

  useEffect(() => {
    if (!form.zone && !form.panchayat) {
      setWards([]);
      return;
    }
    let cancelled = false;
    geoApi.wards(form.zone || undefined, form.panchayat || undefined).then((rows) => { if (!cancelled) setWards(rows); }).catch(() => { if (!cancelled) setWards([]); });
    return () => { cancelled = true; };
  }, [form.zone, form.panchayat]);

  const setValue = (key: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const toggleWasteType = (id: string) =>
    setForm((prev) => ({
      ...prev,
      waste_types: prev.waste_types.includes(id)
        ? prev.waste_types.filter((item) => item !== id)
        : [...prev.waste_types, id],
    }));
  const filteredSubcategories = form.category ? subcategories.filter((item) => String(item.category_id) === form.category) : subcategories;
  const filteredDistricts = form.state ? districts.filter((item) => item.state_id === form.state) : districts;
  const filteredPanchayats = form.district ? panchayats.filter((item) => !item.district_id || item.district_id === form.district) : panchayats;
  const filteredZones = form.panchayat ? zones.filter((item) => !item.panchayat_id || item.panchayat_id === form.panchayat) : zones;
  const filteredWards = wards;

  const onStateChange = (value: string) => {
    setForm((prev) => ({ ...prev, state: value, district: "", panchayat: "", zone: "", ward: "" }));
    setPanchayats([]);
    setZones([]);
    setWards([]);
  };

  const onDistrictChange = async (value: string) => {
    setForm((prev) => ({ ...prev, district: value, panchayat: "", zone: "", ward: "" }));
    setPanchayats([]);
    setZones([]);
    setWards([]);
    if (value) {
      const [panchayatRows, zoneRows] = await Promise.all([
        geoApi.panchayats(value).catch(() => []),
        geoApi.zones(value).catch(() => []),
      ]);
      setPanchayats(panchayatRows);
      setZones(zoneRows);
    }
  };

  const onPanchayatChange = async (value: string) => {
    setForm((prev) => ({ ...prev, panchayat: value, zone: "", ward: "" }));
    setWards([]);
    if (form.district) {
      const zoneRows = await geoApi.zones(form.district, value || undefined).catch(() => []);
      setZones(zoneRows);
    }
  };

  const onZoneChange = async (value: string) => {
    setForm((prev) => ({ ...prev, zone: value, ward: "" }));
    const wardRows = await geoApi.wards(value || undefined, form.panchayat || undefined).catch(() => []);
    setWards(wardRows);
  };

  const onWardChange = (value: string) => setForm((prev) => ({ ...prev, ward: value }));

  const entityId = (value: unknown): string => {
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      return String(record.unique_id ?? record.id ?? "");
    }
    return value == null ? "" : String(value);
  };

  const onCustomer = (id: string) => {
    const customer = customers.find((item) => String(item.unique_id ?? item.id) === id);
    // Prefill the ticket's location from the customer's own flat geo fields.
    const customerState = entityId(customer?.state_id ?? customer?.state);
    const customerDistrict = entityId(customer?.district_id ?? customer?.district);
    const customerPanchayat = entityId(customer?.panchayat_id ?? customer?.panchayat);
    const customerZone = entityId(customer?.zone_id ?? customer?.zone);
    const customerWard = entityId(customer?.ward_id ?? customer?.ward);
    setForm((prev) => ({
      ...prev,
      customer: id,
      wa_phone: customer?.contact_no ?? customer?.phone ?? customer?.mobile ?? prev.wa_phone,
      profile_name: customer?.customer_name ?? prev.profile_name,
      location_text: [customer?.building_no, customer?.street, customer?.area, customer?.pincode].filter(Boolean).join(", "),
      state: customerState || prev.state,
      district: customerDistrict || prev.district,
      panchayat: customerPanchayat || prev.panchayat,
      zone: customerZone || prev.zone,
      ward: customerWard || prev.ward,
    }));
    setPanchayats([]);
    setZones([]);
    setWards([]);
    if (customerDistrict) {
      geoApi.panchayats(customerDistrict).then(setPanchayats).catch(() => setPanchayats([]));
      geoApi.zones(customerDistrict, customerPanchayat || undefined).then(setZones).catch(() => setZones([]));
      geoApi.wards(customerZone || undefined, customerPanchayat || undefined).then(setWards).catch(() => setWards([]));
    }
  };

  const findLabel = (list: any[], id: string, field: string): string | undefined =>
    list.find((item) => item.unique_id === id)?.[field];

  const validateStep = (index: number): string | null => {
    if (index === 0) {
      // Without a tenancy the ticket is created unscoped and then disappears
      // from every company-filtered list, so block the step rather than let
      // it save into nowhere.
      if (!companyUniqueId) return "Select a company to continue.";
      if (!projectId) return "Select a project to continue.";
      if (!(form.profile_name.trim() || form.customer || form.wa_phone.trim())) {
        return "Select a customer or enter a phone number / profile name to continue.";
      }
      return null;
    }
    if (index === 1) {
      if (!form.category) return "Select a category to continue.";
      if (!form.title.trim()) return "Enter a title to continue.";
      return null;
    }
    return null;
  };

  const goNext = () => {
    const error = validateStep(step);
    if (error) {
      setStepError(error);
      setSubmitAttempts((count) => count + 1);
      return;
    }
    setStepError(null);
    setStep((prev) => Math.min(prev + 1, STEPS.length - 1));
  };

  const goBack = () => {
    setStepError(null);
    setStep((prev) => Math.max(prev - 1, 0));
  };

  const goToStep = (index: number) => {
    if (index <= step) {
      setStepError(null);
      setStep(index);
      return;
    }
    const error = validateStep(step);
    if (error) {
      setStepError(error);
      setSubmitAttempts((count) => count + 1);
      return;
    }
    setStepError(null);
    setStep(step + 1);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    // Guard against the browser's implicit Enter-key submission firing this
    // handler while the citizen is still on an earlier wizard step.
    if (step !== REVIEW_STEP) {
      goNext();
      return;
    }
    const validation = ticketSchema.safeParse(form);
    if (!validation.success) {
      Swal.fire("Missing fields", toSwalMessage(validation.error), "warning");
      return;
    }
    const confirmCreate = await Swal.fire({
      title: "Create this ticket?",
      text: "Please confirm you want to create this complaint ticket with the details entered.",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Yes, create ticket",
      cancelButtonText: "Cancel",
    });
    if (!confirmCreate.isConfirmed) return;
    setSaving(true);
    try {
      await complaintTicketApi.create({
        company_id: companyUniqueId,
        project_id: projectId,
        wa_phone: form.wa_phone,
        profile_name: form.profile_name,
        source: form.source || null,
        category: form.category,
        waste_types: form.waste_types,
        subcategory: form.subcategory || null,
        priority: form.priority,
        status: form.status,
        title: form.title,
        description: form.description,
        incident_type: form.incident_type,
        trip_reference: form.trip_reference,
        driver_reference: form.driver_reference,
        operator_reference: form.operator_reference,
        vehicle_reference: form.vehicle_reference,
        other_reference: form.other_reference,
        location_text: form.location_text,
        customer: form.customer || null,
        latitude: form.latitude || null,
        longitude: form.longitude || null,
        state: form.state || null,
        district: form.district || null,
        panchayat: form.panchayat || null,
        zone: form.zone || null,
        ward: form.ward || null,
      });
      Swal.fire("Saved", "Ticket created successfully.", "success");
      drawerForm.finish();
    } catch (err) {
      Swal.fire("Error", errorText(err, "Unable to create ticket"), "error");
    } finally {
      setSaving(false);
    }
  };

  const customerLabel = capitalize(customers.find((item) => String(item.unique_id ?? item.id) === form.customer)?.customer_name);

  const renderReview = () => (
    <div className="space-y-6">
      {reviewCard(
        "Citizen",
        <UserRound className="h-4 w-4 text-gray-500" />,
        <>
          {reviewRow("Customer", customerLabel ?? (form.customer ? undefined : "Walk-in / unknown"))}
          {reviewRow("Phone", form.wa_phone)}
          {reviewRow("Profile name", form.profile_name)}
          {reviewRow("Source", capitalize(findLabel(sources, form.source, "source_name")))}
        </>,
      )}

      {reviewCard(
        "Complaint",
        <ClipboardList className="h-4 w-4 text-gray-500" />,
        <>
          {reviewRow("Category", capitalize(findLabel(categories, form.category, "category_name")))}
          {reviewRow(
            "Waste type",
            wasteTypes
              .filter((item) => form.waste_types.includes(item.unique_id))
              .map((item) => capitalize(item.waste_type_name))
              .join(", "),
          )}
          {reviewRow("Subcategory", capitalize(findLabel(subcategories, form.subcategory, "subcategory_name")))}
          {reviewRow("Priority", `${capitalize(findLabel(priorities, form.priority, "priority_name"))} (from category)`)}
          {reviewRow("Title", form.title)}
          {reviewRow("Description", form.description)}
          {reviewRow("Incident type", capitalize(form.incident_type))}
          {reviewRow("Trip", form.trip_reference)}
          {reviewRow("Driver", form.driver_reference)}
          {reviewRow("Operator", form.operator_reference)}
          {reviewRow("Vehicle", form.vehicle_reference)}
          {reviewRow("Other context", form.other_reference)}
        </>,
      )}

      {reviewCard(
        "Location",
        <MapPinned className="h-4 w-4 text-gray-500" />,
        <>
          {reviewRow("State", capitalize(findLabel(states, form.state, "name")))}
          {reviewRow("District", capitalize(findLabel(districts, form.district, "name")))}
          {reviewRow("Panchayat", capitalize(findLabel(panchayats, form.panchayat, "name")))}
          {reviewRow("Zone", capitalize(findLabel(zones, form.zone, "name")))}
          {reviewRow("Ward", capitalize(findLabel(wards, form.ward, "name")))}
          {reviewRow("Location", form.location_text)}
          {reviewRow("Latitude", form.latitude)}
          {reviewRow("Longitude", form.longitude)}
        </>,
      )}
    </div>
  );

  // Inline errors derived from the current step's blocking check, so each
  // clears as soon as the field is filled.
  const showStepErrors = Boolean(stepError);
  const citizenError =
    showStepErrors && step === 0 && !(form.profile_name.trim() || form.customer || form.wa_phone.trim())
      ? "Select a customer or enter a phone number / profile name to continue."
      : undefined;
  const categoryError = showStepErrors && step === 1 && !form.category ? "Select a category to continue." : undefined;
  const titleError = showStepErrors && step === 1 && !form.title.trim() ? "Enter a title to continue." : undefined;

  const sectionProps = {
    index: step + 1,
    title: STEPS[step].label,
    description: STEP_DESCRIPTIONS[step],
    hasError: showStepErrors,
  };

  const formBody = (
      <form
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key === "Enter" && step !== REVIEW_STEP && !(event.target instanceof HTMLTextAreaElement)) {
            event.preventDefault();
          }
        }}
        noValidate
        className="space-y-4 sm:space-y-5"
      >

        <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3 dark:border-gray-800">
          {STEPS.map(({ label }, index) => {
            const isActive = step === index;
            const isCompleted = index < step;
            const isLocked = index > step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => goToStep(index)}
                className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? "!bg-green-600 !text-white shadow-sm"
                    : isCompleted
                      ? "!bg-green-50 !text-green-700 hover:opacity-90 dark:!bg-green-500/15 dark:!text-green-300"
                      : "bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-gray-900 dark:text-gray-400"
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-semibold ${
                    isActive
                      ? "bg-white/20 text-white"
                      : isCompleted
                        ? "!bg-green-600 !text-white"
                        : "bg-gray-300 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
                  }`}
                >
                  {isCompleted ? "✓" : index + 1}
                </span>
                {label}
                {isLocked && <span className="text-[10px] opacity-60">🔒</span>}
              </button>
            );
          })}
        </div>

        {step === 0 && (
          <FormSection {...sectionProps} columns={3}>
            <CompanyProjectFields
              companyUniqueId={companyUniqueId}
              projectId={projectId}
              companies={companies}
              projects={projects}
              isSuperAdmin={isSuperAdmin}
              loggedInCompanyUniqueId={loggedInCompanyUniqueId}
              onCompanyChange={onCompanyChange}
              setProjectId={setProjectId}
            />
            <ValidatedField label="Customer" error={citizenError} shakeSignal={submitAttempts}>
              <FormSelect
                value={form.customer}
                onChange={(v) => onCustomer(v)}
                options={customers.map((item) => ({ value: String(item.unique_id ?? item.id), label: capitalize(item.customer_name) }))}
                placeholder={"Walk-in / unknown"}
              />
            </ValidatedField>
            <ValidatedField label="Phone">
              <Input value={form.wa_phone} onChange={(e) => setValue("wa_phone", e.target.value)} />
            </ValidatedField>
            <ValidatedField label="Profile Name">
              <Input value={form.profile_name} onChange={(e) => setValue("profile_name", e.target.value)} />
            </ValidatedField>
            <ValidatedField label="Source">
              <FormSelect
                value={form.source}
                onChange={(v) => setValue("source", v)}
                options={sources.map((item) => ({ value: String(item.unique_id), label: capitalize(item.source_name) }))}
                placeholder={"None"}
              />
            </ValidatedField>
          </FormSection>
        )}

        {step === 1 && (
          <FormSection {...sectionProps} columns={3}>
            <ValidatedField label="Category" required error={categoryError} shakeSignal={submitAttempts}>
              <FormSelect
                value={form.category}
                onChange={(v) => setForm((prev) => ({ ...prev, category: v, subcategory: "" }))}
                options={categories.map((item) => ({ value: String(item.unique_id), label: capitalize(item.category_name) }))}
                required
                placeholder={"Select category"}
              />
            </ValidatedField>
            <ValidatedField label="Subcategory">
              <FormSelect
                value={form.subcategory}
                onChange={(v) => setValue("subcategory", v)}
                options={filteredSubcategories.map((item) => ({ value: String(item.unique_id), label: capitalize(item.subcategory_name) }))}
                placeholder={"None"}
              />
            </ValidatedField>
            <ValidatedField label="Waste Type" full>
              <div className="flex flex-wrap gap-2">
                {wasteTypes.length === 0 && <p className="text-sm text-gray-500">No waste types configured.</p>}
                {wasteTypes.map((item) => {
                  const id = item.unique_id;
                  const isSelected = form.waste_types.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleWasteType(id)}
                      className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                        isSelected
                          ? "!border-green-600 !bg-green-600 !text-white"
                          : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50 dark:border-white/15 dark:bg-transparent dark:text-gray-300"
                      }`}
                    >
                      {capitalize(item.waste_type_name)}
                    </button>
                  );
                })}
              </div>
            </ValidatedField>
            <ValidatedField
              label="Title"
              required
              full
              error={titleError}
              valid={!titleError && form.title.trim().length > 0}
              shakeSignal={submitAttempts}
            >
              <Input value={form.title} onChange={(e) => setValue("title", e.target.value)} required />
            </ValidatedField>
            <ValidatedField label="Description" full>
              <Textarea rows={4} value={form.description} onChange={(e) => setValue("description", e.target.value)} />
            </ValidatedField>
            {/* Operational context is optional and rarely filled for a
                citizen complaint — it only applies when the complaint is
                about a specific trip/vehicle/driver. Collapsed so the common
                path is Category -> Title -> Description and nothing else. */}
            <div className="sm:col-span-full">
              <button
                type="button"
                onClick={() => setShowOperationalContext((open) => !open)}
                aria-expanded={showOperationalContext}
                className="text-sm font-medium text-green-700 hover:text-green-900 dark:text-green-300"
              >
                {showOperationalContext ? "− Hide" : "+ Add"} operational context (optional)
              </button>
            </div>
            {showOperationalContext && (
              <>
                <ValidatedField label="Complaint / Incident Type">
                  <FormSelect
                    value={form.incident_type}
                    onChange={(v) => setValue("incident_type", v)}
                    options={[{ value: "trip", label: "Trip Related" }, { value: "driver", label: "Driver Related" }, { value: "operator", label: "Operator Related" }, { value: "vehicle", label: "Vehicle Related" }, { value: "other", label: "Other" }]}
                    placeholder={null}
                  />
                </ValidatedField>
                <ValidatedField label="Trip Reference"><Input placeholder="Trip ID / trip plan code" value={form.trip_reference} onChange={(e) => setValue("trip_reference", e.target.value)} /></ValidatedField>
                <ValidatedField label="Vehicle Reference"><Input placeholder="Vehicle number / ID" value={form.vehicle_reference} onChange={(e) => setValue("vehicle_reference", e.target.value)} /></ValidatedField>
                <ValidatedField label="Driver Reference"><Input placeholder="Driver name / staff ID" value={form.driver_reference} onChange={(e) => setValue("driver_reference", e.target.value)} /></ValidatedField>
                <ValidatedField label="Operator Reference"><Input placeholder="Operator name / staff ID" value={form.operator_reference} onChange={(e) => setValue("operator_reference", e.target.value)} /></ValidatedField>
                <ValidatedField label="Other Context"><Input placeholder="Any additional operational reference" value={form.other_reference} onChange={(e) => setValue("other_reference", e.target.value)} /></ValidatedField>
              </>
            )}
          </FormSection>
        )}

        {step === 2 && (
          <FormSection {...sectionProps} columns={3}>
            <ValidatedField label="State">
              <FormSelect
                value={form.state}
                onChange={(v) => onStateChange(v)}
                options={states.map((item) => ({ value: String(item.unique_id), label: capitalize(item.name) }))}
                placeholder={"Select state"}
              />
            </ValidatedField>
            <ValidatedField label="District">
              <FormSelect
                value={form.district}
                onChange={(v) => onDistrictChange(v)}
                options={filteredDistricts.map((item) => ({ value: String(item.unique_id), label: capitalize(item.name) }))}
                disabled={!form.state}
                placeholder={form.state ? "Select district" : "Select a state first"}
              />
            </ValidatedField>
            <ValidatedField label="Panchayat">
              <FormSelect
                value={form.panchayat}
                onChange={(v) => onPanchayatChange(v)}
                options={filteredPanchayats.map((item) => ({ value: String(item.unique_id), label: capitalize(item.name) }))}
                disabled={!form.district}
                placeholder={form.district ? "Select panchayat" : "Select a district first"}
              />
            </ValidatedField>
            <ValidatedField label="Zone">
              <FormSelect
                value={form.zone}
                onChange={(v) => onZoneChange(v)}
                options={filteredZones.map((item) => ({ value: String(item.unique_id), label: capitalize(item.name) }))}
                disabled={!form.district}
                placeholder={form.district ? "Select zone" : "Select a district first"}
              />
            </ValidatedField>
            <ValidatedField label="Ward">
              <FormSelect
                value={form.ward}
                onChange={(v) => onWardChange(v)}
                options={filteredWards.map((item) => ({ value: String(item.unique_id), label: capitalize(item.name) }))}
                disabled={!form.zone && !form.panchayat}
                placeholder={form.zone || form.panchayat ? "Select ward" : "Select zone or panchayat first"}
              />
            </ValidatedField>
            <ValidatedField label="Location" full>
              <Input value={form.location_text} onChange={(e) => setValue("location_text", e.target.value)} />
            </ValidatedField>
            <ValidatedField label="Latitude">
              <Input value={form.latitude} onChange={(e) => setValue("latitude", e.target.value)} />
            </ValidatedField>
            <ValidatedField label="Longitude">
              <Input value={form.longitude} onChange={(e) => setValue("longitude", e.target.value)} />
            </ValidatedField>
            <div className="flex items-end pb-[18px]">
              <AutoDetectLocationButton
                onDetected={({ latitude, longitude }) => {
                  setValue("latitude", String(latitude));
                  setValue("longitude", String(longitude));
                }}
              />
            </div>
          </FormSection>
        )}

        {step === REVIEW_STEP && (
          <FormSection {...sectionProps} columns={1}>
            {renderReview()}
          </FormSection>
        )}

        {/* Sticky on phones so the step buttons are always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-gray-900/95 sm:dark:bg-transparent">
          {stepError && (
            <p role="alert" className="max-w-full whitespace-normal break-words text-left text-sm font-medium text-red-600 dark:text-red-400">
              {stepError}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
            <Button type="button" variant="outline" className="rounded-lg" onClick={() => drawerForm.cancel()}>
              Cancel
            </Button>
            {step > 0 && (
              <Button type="button" variant="outline" className="rounded-lg" onClick={goBack}>
                ← Back
              </Button>
            )}
            {step < REVIEW_STEP ? (
              <Button type="button" className="rounded-lg" onClick={goNext}>
                Next →
              </Button>
            ) : (
              <Button type="submit" disabled={saving} className="gap-1.5 rounded-lg">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "Saving..." : "Confirm & Save"}
              </Button>
            )}
          </div>
        </div>
      </form>
  );

  if (drawerForm.isDrawer) {
    return (
      <FormDrawer
        open={drawerForm.open}
        onOpenChange={(next) => {
          if (!next) drawerForm.cancel();
        }}
        title="Add Complaint Ticket"
        description="Step through the details; required fields are marked *."
        width="xl"
      >
        {formBody}
      </FormDrawer>
    );
  }

  return <ComponentCard title="Add Complaint Ticket">{formBody}</ComponentCard>;
}
