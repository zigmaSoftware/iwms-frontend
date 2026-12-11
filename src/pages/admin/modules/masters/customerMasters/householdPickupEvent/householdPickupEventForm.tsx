import type { HouseholdPickupEventRecord } from "./types";
import type { HouseholdPickupFormState, SelectOption } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";

import {
  createCrudHelpers,
  customerCreationApi,
  propertiesApi,
  staffCreationApi,
  subPropertiesApi,
  vehicleCreationApi,
  zoneApi,
} from "@/helpers/admin";
import { getEncryptedRoute } from "@/utils/routeCache";
import { normalizeList } from "@/utils/forms";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { useZonePanchayatVisibility } from "@/hooks/useZonePanchayatVisibility";
import { householdPickupEventSchema } from "@/schemas/masters/customerMasters/householdPickupEvent.schema";
import { requireWhenVisible } from "@/schemas/shared/visibility";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { Button } from "@/components/ui/button";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";


const householdPickupEventApi = createCrudHelpers<HouseholdPickupEventRecord>(
  "customer-masters/household-pickup-events"
);

const sourceOptions: SelectOption[] = [
  { value: "HOUSEHOLD_WASTE", label: "Household Waste" },
  { value: "HOUSEHOLD_BIN", label: "Household Bin" },
  { value: "OTHERS", label: "Others" },
];

const HOUSEHOLD_PICKUP_FIELDS: Record<string, string[]> = {
  customer_id: ["customer_id", "customer"],
  zone_id: ["zone_id", "zone"],
  property_id: ["property_id", "property"],
  sub_property_id: ["sub_property_id", "sub_property"],
  pickup_time: ["pickup_time"],
  weight_kg: ["weight_kg"],
  collector_staff_id: ["collector_staff_id", "collector"],
  vehicle_id: ["vehicle_id", "vehicle"],
  source: ["source"],
};

const toOptions = (items: any[], valueKey: string, labelKey: string): SelectOption[] =>
  items
    .map((item) => ({
      value: String(item?.[valueKey] ?? ""),
      label: String(item?.[labelKey] ?? item?.[valueKey] ?? ""),
    }))
    .filter((option) => option.value);

const toDateTimeLocal = (value?: string | null) =>
  value ? String(value).slice(0, 16) : "";

export type HouseholdPickupEventFormProps = {
  /** "page" (default) = the routed new/edit screens; "drawer" = the
   *  slide-over opened from the Household Pickup Event list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (kept mounted for the close animation). */
  open?: boolean;
  /** Drawer only: the event to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: the list row, used to prefill while the record loads
   *  (what the routed page gets from `location.state.record`). */
  initialRecord?: HouseholdPickupEventRecord | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function HouseholdPickupEventForm({
  variant = "page",
  open = true,
  recordId,
  initialRecord,
  onCancel,
  onSaved,
}: HouseholdPickupEventFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const { showField, filterPayload } =
    useFieldVisibility("customer-master", "household-pickup-event", HOUSEHOLD_PICKUP_FIELDS);
  const { showZone } = useZonePanchayatVisibility();
  const navigate = useNavigate();
  const params = useParams<{ id?: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const location = useLocation();
  const isEdit = Boolean(id);

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const [customers, setCustomers] = useState<SelectOption[]>([]);
  const [zones, setZones] = useState<SelectOption[]>([]);
  const [properties, setProperties] = useState<SelectOption[]>([]);
  const [subProperties, setSubProperties] = useState<SelectOption[]>([]);
  const [collectors, setCollectors] = useState<SelectOption[]>([]);
  const [vehicles, setVehicles] = useState<SelectOption[]>([]);

  const [formData, setFormData] = useState<HouseholdPickupFormState>({
    customer_id: "",
    zone_id: "",
    property_id: "",
    sub_property_id: "",
    pickup_time: "",
    weight_kg: "",
    collector_staff_id: "",
    vehicle_id: "",
    source: "",
  });

  const { encCustomerMaster, encHouseholdPickupEvent } = getEncryptedRoute();
  const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encCustomerMaster, encHouseholdPickupEvent);
  const stateRecord = isDrawer
    ? (initialRecord ?? undefined)
    : (location.state as { record?: HouseholdPickupEventRecord } | null)?.record;

  const toFormState = (record?: Partial<HouseholdPickupEventRecord>): HouseholdPickupFormState | null => {
    if (!record) return null;
    return {
      customer_id: record.customer_id ?? "",
      zone_id: record.zone_id ?? "",
      property_id: record.property_id ?? "",
      sub_property_id: record.sub_property_id ?? "",
      pickup_time: toDateTimeLocal(record.pickup_time),
      weight_kg: record.weight_kg !== undefined && record.weight_kg !== null ? String(record.weight_kg) : "",
      collector_staff_id: record.collector_staff_id ?? "",
      vehicle_id: record.vehicle_id ?? "",
      source: record.source ?? "",
    };
  };

  useEffect(() => {
    setFetching(true);
    // Promise.allSettled — not all() — because a staff without Zone access
    // (e.g. a panchayat-only project) 403s that one call at the module-
    // permission middleware; that must not blank out the other dropdowns.
    // The zone fetch is skipped entirely up front when the login-scoped
    // data shows the staff has no access to it.
    Promise.allSettled([
      customerCreationApi.readAll(),
      showZone ? zoneApi.readAll() : Promise.resolve([]),
      propertiesApi.readAll(),
      subPropertiesApi.readAll(),
      staffCreationApi.readAll(),
      vehicleCreationApi.readAll(),
    ])
      .then(([customerR, zoneR, propertyR, subPropertyR, userR, vehicleR]) => {
        const settled = (result: PromiseSettledResult<unknown>): unknown =>
          result.status === "fulfilled" ? result.value : [];

        const staffUsers = normalizeList(settled(userR)).filter(
          (u: any) => String(u?.user_type_name ?? "").toLowerCase() === "staff"
        );

        setCustomers(toOptions(normalizeList(settled(customerR)), "unique_id", "customer_name"));
        setZones(toOptions(normalizeList(settled(zoneR)), "unique_id", "name"));
        setProperties(toOptions(normalizeList(settled(propertyR)), "unique_id", "property_name"));
        setSubProperties(toOptions(normalizeList(settled(subPropertyR)), "unique_id", "sub_property_name"));
        setCollectors(toOptions(staffUsers, "unique_id", "staff_name"));
        setVehicles(toOptions(normalizeList(settled(vehicleR)), "unique_id", "vehicle_no"));
      })
      .finally(() => setFetching(false));
  }, [t, showZone]);

  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;

    householdPickupEventApi.read(id)
      .then((res: any) => {
        if (cancelled) return;
        const nextState = toFormState(res);
        if (nextState) {
          setFormData(nextState);
        }
      })
      .catch(() => {
        if (cancelled) return;
        Swal.fire(t("common.error"), t("common.load_failed"), "error");
      });

    return () => { cancelled = true; };
  }, [id, isEdit, t]);

  useEffect(() => {
    if (!isEdit || !stateRecord) return;
    const nextState = toFormState(stateRecord);
    if (nextState) {
      setFormData(nextState);
    }
  }, [isEdit, stateRecord]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    // Required-field checks only apply on create; edit is a partial update
    // (see the original getMissingRequiredFields call this replaces).
    const baseSchema = requireWhenVisible(householdPickupEventSchema, showField);
    const schema = isEdit ? baseSchema.partial() : baseSchema;
    const validation = parseWithSchema(schema, formData);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      if (!isEdit) {
        Swal.fire(t("common.warning"), t("common.missing_fields"), "warning");
      }
      return;
    }
    setFieldErrors({});

    setLoading(true);
    try {
      if (!isEdit) {
        const rawPayload = {
          customer_id: formData.customer_id,
          zone_id: formData.zone_id,
          property_id: formData.property_id,
          sub_property_id: formData.sub_property_id,
          pickup_time: formData.pickup_time,
          weight_kg: formData.weight_kg === "" ? null : Number(formData.weight_kg),
          collector_staff_id: formData.collector_staff_id,
          vehicle_id: formData.vehicle_id,
          source: formData.source,
        };
        const payload = filterPayload(rawPayload) as typeof rawPayload;

        await householdPickupEventApi.create(payload);
      } else if (id) {
        const rawPayload = {
          customer_id: formData.customer_id || undefined,
          zone_id: formData.zone_id || undefined,
          property_id: formData.property_id || undefined,
          sub_property_id: formData.sub_property_id || undefined,
          pickup_time: formData.pickup_time || undefined,
          weight_kg: formData.weight_kg === "" ? undefined : Number(formData.weight_kg),
          collector_staff_id: formData.collector_staff_id || undefined,
          vehicle_id: formData.vehicle_id || undefined,
          source: formData.source || undefined,
        };

        const updatePayload = Object.fromEntries(
          Object.entries(filterPayload(rawPayload)).filter(([, value]) => value !== undefined)
        );

        if (Object.keys(updatePayload).length === 0) {
          Swal.fire(t("common.warning"), t("common.missing_fields"), "warning");
          return;
        }

        await householdPickupEventApi.update(id, updatePayload);
      }

      Swal.fire(
        t("common.success"),
        isEdit ? t("common.updated_success") : t("common.added_success"),
        "success"
      );
      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH);
    } catch (error: any) {
      const message = error?.response?.data?.detail || t("common.save_failed_desc");
      Swal.fire(t("common.save_failed"), message, "error");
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
        title={t("admin.household_pickup_event.section_household", "Household")}
        description={t("admin.household_pickup_event.section_household_desc", "Customer, zone and property")}
        columns={2}
        hasError={Boolean(fieldErrors.customer_id || fieldErrors.zone_id || fieldErrors.property_id || fieldErrors.sub_property_id)}
      >
        {showField("customer_id") && (
          <ValidatedField label={t("admin.household_pickup_event.customer")} required={!isEdit} error={fieldErrors.customer_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={formData.customer_id}
              onChange={(value) => {
                setFormData((prev) => ({ ...prev, customer_id: value }));
                setFieldErrors((prev) => ({ ...prev, customer_id: "" }));
              }}
              options={customers}
              placeholder={t("common.select_option")}
              disabled={fetching}
              required
            />
          </ValidatedField>
        )}

        {showField("zone_id") && (
          <ValidatedField label={t("admin.household_pickup_event.zone")} required={!isEdit} error={fieldErrors.zone_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={formData.zone_id}
              onChange={(value) => {
                setFormData((prev) => ({ ...prev, zone_id: value }));
                setFieldErrors((prev) => ({ ...prev, zone_id: "" }));
              }}
              options={zones}
              placeholder={t("common.select_option")}
              disabled={fetching}
              required
            />
          </ValidatedField>
        )}

        {showField("property_id") && (
          <ValidatedField label={t("admin.household_pickup_event.property")} required={!isEdit} error={fieldErrors.property_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={formData.property_id}
              onChange={(value) => {
                setFormData((prev) => ({ ...prev, property_id: value }));
                setFieldErrors((prev) => ({ ...prev, property_id: "" }));
              }}
              options={properties}
              placeholder={t("common.select_option")}
              disabled={fetching}
              required
            />
          </ValidatedField>
        )}

        {showField("sub_property_id") && (
          <ValidatedField label={t("admin.household_pickup_event.sub_property")} required={!isEdit} error={fieldErrors.sub_property_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={formData.sub_property_id}
              onChange={(value) => {
                setFormData((prev) => ({ ...prev, sub_property_id: value }));
                setFieldErrors((prev) => ({ ...prev, sub_property_id: "" }));
              }}
              options={subProperties}
              placeholder={t("common.select_option")}
              disabled={fetching}
              required
            />
          </ValidatedField>
        )}
      </FormSection>
      <FormSection
        index={2}
        title={t("admin.household_pickup_event.section_collection", "Collection crew")}
        description={t("admin.household_pickup_event.section_collection_desc", "Collector and vehicle")}
        columns={2}
        hasError={Boolean(fieldErrors.collector_staff_id || fieldErrors.vehicle_id)}
      >
        {showField("collector_staff_id") && (
          <ValidatedField label={t("admin.household_pickup_event.collector")} required={!isEdit} error={fieldErrors.collector_staff_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={formData.collector_staff_id}
              onChange={(value) => {
                setFormData((prev) => ({ ...prev, collector_staff_id: value }));
                setFieldErrors((prev) => ({ ...prev, collector_staff_id: "" }));
              }}
              options={collectors}
              placeholder={t("common.select_option")}
              disabled={fetching}
              required
            />
          </ValidatedField>
        )}

        {showField("vehicle_id") && (
          <ValidatedField label={t("admin.household_pickup_event.vehicle")} required={!isEdit} error={fieldErrors.vehicle_id || undefined} shakeSignal={submitAttempts}>
            <Select
              value={formData.vehicle_id}
              onChange={(value) => {
                setFormData((prev) => ({ ...prev, vehicle_id: value }));
                setFieldErrors((prev) => ({ ...prev, vehicle_id: "" }));
              }}
              options={vehicles}
              placeholder={t("common.select_option")}
              disabled={fetching}
              required
            />
          </ValidatedField>
        )}
      </FormSection>
      <FormSection
        index={3}
        title={t("admin.household_pickup_event.section_pickup", "Pickup")}
        description={t("admin.household_pickup_event.section_pickup_desc", "When, how much and the waste source")}
        columns={2}
        hasError={Boolean(fieldErrors.pickup_time || fieldErrors.weight_kg || fieldErrors.source)}
      >
        {showField("pickup_time") && (
          <ValidatedField label={t("admin.household_pickup_event.pickup_time")} required={!isEdit} error={fieldErrors.pickup_time || undefined} shakeSignal={submitAttempts}>
            <Input
              type="datetime-local"
              value={formData.pickup_time}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, pickup_time: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, pickup_time: "" }));
              }}
            />
          </ValidatedField>
        )}

        {showField("weight_kg") && (
          <ValidatedField label={t("admin.household_pickup_event.weight_kg")} error={fieldErrors.weight_kg || undefined} shakeSignal={submitAttempts}>
            <Input
              type="number"
              min={0}
              value={formData.weight_kg}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, weight_kg: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, weight_kg: "" }));
              }}
            />
          </ValidatedField>
        )}

        {showField("source") && (
          <ValidatedField label={t("admin.household_pickup_event.source")} required={!isEdit} error={fieldErrors.source || undefined} shakeSignal={submitAttempts}>
            <Select
              value={formData.source}
              onChange={(value) => {
                setFormData((prev) => ({ ...prev, source: value }));
                setFieldErrors((prev) => ({ ...prev, source: "" }));
              }}
              options={sourceOptions}
              placeholder={t("common.select_option")}
              disabled={fetching}
              required
            />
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
      <Button type="submit" disabled={loading || fetching} className="rounded-lg">
        {loading ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {loading ? t("common.saving") : isEdit ? t("common.update") : t("common.save")}
      </Button>
    </>
  );

  const title = isEdit
    ? t("admin.household_pickup_event.title_edit")
    : t("admin.household_pickup_event.title_add");

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.household_pickup_event.subtitle")}
        width="lg"
        onSubmit={handleSubmit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <div className="p-3">
      <ComponentCard title={title} desc={t("admin.household_pickup_event.subtitle")}>
        <form onSubmit={handleSubmit} noValidate>
          {sections}
          {/* Sticky on phones so Save is always reachable */}
          <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
            {actions}
          </div>
        </form>
      </ComponentCard>
    </div>
  );
}
