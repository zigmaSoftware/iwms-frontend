import type { PendingStopsSnapshot, VehicleBreakdownRecord } from "./types";
import { BREAKDOWN_REASON_LABELS, breakdownReasonLabel, stopStatusLabel } from "./types";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import i18n from "i18next";
import { useTranslation } from "react-i18next";
import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";
import { vehicleBreakdownApi, dailyTripAssignmentApi } from "@/helpers/admin";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { normalizeList } from "@/utils/forms";
import { AutoDetectLocationButton } from "@/components/common/AutoDetectLocationButton";
import { vehicleBreakdownSchema } from "@/schemas/core_modules/dailyOperations/vehicleBreakdown.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { PageLoader } from "@/components/ui/PageLoader";

type SelectOption = { value: string; label: string };

type AssignmentBinStop = {
  unique_id?: string;
  sequence?: number;
  status?: string;
  collection_point_id?: string | null;
  collection_point?: { cp_name?: string | null } | null;
  bin_id?: string | null;
  is_collected?: boolean;
};

type AssignmentHouseholdStop = {
  unique_id?: string;
  sequence?: number;
  status?: string;
  customer_id?: string | null;
  customer?: { customer_name?: string | null; building_no?: string | null } | null;
  is_collected?: boolean;
};

const extractError = (error: any): string => {
  const data = error?.response?.data;
  if (!data) return i18n.t("common.unexpected_error");
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data === "object") {
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return i18n.t("common.unexpected_error");
};



interface FormState {
  trip_assignment_id: string;
  breakdown_vehicle_id: string;
  breakdown_reason: string;
  breakdown_time: string;
  breakdown_lat: string;
  breakdown_lng: string;
  breakdown_location: string;
  collected_weight_before_breakdown_kg: string;
  breakdown_remarks: string;
}

const EMPTY_FORM: FormState = {
  trip_assignment_id: "",
  breakdown_vehicle_id: "",
  breakdown_reason: "",
  breakdown_time: "",
  breakdown_lat: "",
  breakdown_lng: "",
  breakdown_location: "",
  collected_weight_before_breakdown_kg: "",
  breakdown_remarks: "",
};

/* Box for auto-filled read-only values (label comes from ValidatedField) */
function ReadOnlyBox({ value }: { value: string }) {
  return (
    <div className="min-h-[38px] rounded-lg border border-border bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:bg-white/[0.03] dark:text-gray-200">
      {value || <span className="italic text-gray-400">—</span>}
    </div>
  );
}

const isPendingBinStop = (stop: AssignmentBinStop) =>
  !stop.is_collected && !["Collected", "Missed"].includes(String(stop.status ?? ""));

const isPendingHouseholdStop = (stop: AssignmentHouseholdStop) =>
  !stop.is_collected && !["Collected", "Not Available"].includes(String(stop.status ?? ""));

const pendingStopsFromAssignment = (assignment: any): PendingStopsSnapshot => ({
  collection_points: (Array.isArray(assignment?.collection_points) ? assignment.collection_points : [])
    .filter(isPendingBinStop)
    .map((stop: AssignmentBinStop) => ({
      unique_id: String(stop.unique_id ?? ""),
      sequence: Number(stop.sequence ?? 0),
      status: String(stop.status ?? "Pending"),
      collection_point_id: stop.collection_point_id ?? null,
      name: stop.collection_point?.cp_name ?? null,
      bin_id: stop.bin_id ?? null,
    }))
    .filter((stop: PendingStopsSnapshot["collection_points"][number]) => stop.unique_id),
  households: (Array.isArray(assignment?.household_collection_points) ? assignment.household_collection_points : [])
    .filter(isPendingHouseholdStop)
    .map((stop: AssignmentHouseholdStop) => ({
      unique_id: String(stop.unique_id ?? ""),
      sequence: Number(stop.sequence ?? 0),
      status: String(stop.status ?? "Pending"),
      customer_id: stop.customer_id ?? null,
      name: stop.customer?.customer_name ?? stop.customer?.building_no ?? null,
    }))
    .filter((stop: PendingStopsSnapshot["households"][number]) => stop.unique_id),
});

export type VehicleBreakdownFormProps = {
  /** "page" (default) = the routed /new and /:id/edit screens;
   *  "drawer" = the slide-over opened from the breakdown list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stays mounted for the close animation). */
  open?: boolean;
  /** Drawer only: the breakdown to edit; omit to report a new one. */
  recordId?: string | null;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function VehicleBreakdownForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: VehicleBreakdownFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id?: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  // Memoised so the selection hook sees a stable object across renders.
  const routeState = useMemo(
    () =>
      isDrawer
        ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
        : pageRouteState,
    [isDrawer, initialCompanyId, initialProjectId, pageRouteState],
  );
  const isEdit = Boolean(id);

  const REASON_OPTIONS: SelectOption[] = Object.keys(BREAKDOWN_REASON_LABELS).map(
    (v) => ({ value: v, label: breakdownReasonLabel(t, v) }),
  );

  const {
    companyUniqueId,
    projectId,
    projects,
    companies,
    isSuperAdmin,
    setProjectId,
    onCompanyChange,
    applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({
    isEdit,
    initialCompanyId: routeState?.companyUniqueId,
    initialProjectId: routeState?.projectId,
  });

  const { encScheduleOperations, encVehicleBreakdown } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encScheduleOperations, encVehicleBreakdown);

  /* ── record (edit mode) ── */
  const [record, setRecord] = useState<VehicleBreakdownRecord | null>(null);
  const [loadingRecord, setLoadingRecord] = useState(isEdit);

  /* ── form ── */
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const [photos, setPhotos] = useState<File[]>([]);

  /* ── dropdown data ── */
  const [assignmentOptions, setAssignmentOptions] = useState<SelectOption[]>([]);
  const [fetchingDropdowns, setFetchingDropdowns] = useState(false);

  /* ── auto-filled info from selected trip assignment ── */
  const [selectedTripDate, setSelectedTripDate] = useState("");
  const [autoVehicleNo, setAutoVehicleNo] = useState("");
  const [autoDriver, setAutoDriver] = useState("");
  const [autoOperator, setAutoOperator] = useState("");
  const [selectedPendingStops, setSelectedPendingStops] = useState<PendingStopsSnapshot | null>(null);

  /* ── pending IDs for edit pre-fill ── */
  const [pendingAssignmentId, setPendingAssignmentId] = useState("");

  /* ────────────────────────────────────────────────────────────
     Load record in edit mode
  ──────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!isEdit || !id) return;
    setLoadingRecord(true);
    (vehicleBreakdownApi.read(id) as Promise<any>)
      .then((data: any) => {
        setRecord(data);
        applyCompanyProjectFromRecord(data);
      })
      .catch(() => Swal.fire(t("common.error"), t("common.fetch_failed"), "error"))
      .finally(() => setLoadingRecord(false));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── pre-fill form from record ── */
  useEffect(() => {
    if (!isEdit || !record) return;
    setForm({
      trip_assignment_id: String(record.trip_assignment_id ?? ""),
      breakdown_vehicle_id: String(record.breakdown_vehicle_id ?? ""),
      breakdown_reason: String(record.breakdown_reason ?? ""),
      breakdown_time: String(record.breakdown_time ?? ""),
      breakdown_lat: String(record.breakdown_lat ?? ""),
      breakdown_lng: String(record.breakdown_lng ?? ""),
      breakdown_location: String(record.breakdown_location ?? ""),
      collected_weight_before_breakdown_kg: String(record.collected_weight_before_breakdown_kg ?? ""),
      breakdown_remarks: String(record.breakdown_remarks ?? ""),
    });
    if (record.trip_assignment_id) setPendingAssignmentId(String(record.trip_assignment_id));

    /* restore auto-filled display strings */
    if (record.trip_assignment_detail?.trip_date) setSelectedTripDate(record.trip_assignment_detail.trip_date);
    if (record.breakdown_vehicle_detail?.vehicle_no) setAutoVehicleNo(record.breakdown_vehicle_detail.vehicle_no);
    if (record.original_driver_detail?.name) setAutoDriver(record.original_driver_detail.name);
    if (record.original_operator_detail?.name) setAutoOperator(record.original_operator_detail.name);
    setSelectedPendingStops(record.pending_stops ?? null);
  }, [isEdit, record]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ────────────────────────────────────────────────────────────
     Load dropdowns when company+project are ready
  ──────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!companyUniqueId || !projectId) return;
    setFetchingDropdowns(true);
    // Only today's trips can have a breakdown reported against them.
    const params = { company_id: companyUniqueId, project_id: projectId, today: true };
    (dailyTripAssignmentApi.readAll({ params }) as Promise<any[]>)
      .then((res) => {
        const assignments = normalizeList(res);
        const opts: SelectOption[] = assignments.map((a: any) => ({
          value: String(a.unique_id ?? ""),
          label: `${a.unique_id ?? ""}${a.trip_plan?.display_code ? " — " + a.trip_plan.display_code : ""}${a.trip_date ? " (" + a.trip_date + ")" : ""}`,
        })).filter((o: any) => o.value);

        // Edit mode: the record's own assignment may no longer be "today" —
        // keep it selectable (the field is disabled in edit mode anyway) so
        // the saved value still displays.
        if (isEdit && record?.trip_assignment_id && !opts.find((o) => o.value === String(record.trip_assignment_id))) {
          opts.unshift({
            value: String(record.trip_assignment_id),
            label: `${record.trip_assignment_id}${record.trip_assignment_detail?.trip_plan_display_code ? " — " + record.trip_assignment_detail.trip_plan_display_code : ""}${record.trip_assignment_detail?.trip_date ? " (" + record.trip_assignment_detail.trip_date + ")" : ""}`,
          });
        }

        setAssignmentOptions(opts);
      })
      .catch(() => {})
      .finally(() => setFetchingDropdowns(false));
  }, [companyUniqueId, projectId, isEdit, record]);

  /* ── flush pending IDs once dropdowns load ── */
  useEffect(() => {
    if (!pendingAssignmentId || !assignmentOptions.length) return;
    const match = assignmentOptions.find((o) => o.value === pendingAssignmentId);
    if (match) {
      setForm((prev) => ({ ...prev, trip_assignment_id: pendingAssignmentId }));
      setPendingAssignmentId("");
    }
  }, [pendingAssignmentId, assignmentOptions]);

  /* ────────────────────────────────────────────────────────────
     When a trip assignment is selected, fetch its details to
     auto-fill the broken vehicle, original driver, operator.
     The replacement vehicle and crew are picked by the supervisor
     at Verify & Approve, not here.
  ──────────────────────────────────────────────────────────── */
  useEffect(() => {
    const assignId = form.trip_assignment_id;
    if (!assignId) {
      setSelectedTripDate("");
      setAutoVehicleNo("");
      setAutoDriver("");
      setAutoOperator("");
      setSelectedPendingStops(null);
      if (!isEdit) {
        setForm((prev) => ({ ...prev, breakdown_vehicle_id: "" }));
      }
      return;
    }

    (dailyTripAssignmentApi.read(assignId) as Promise<any>)
      .then((data: any) => {
        const tripDate: string = data.trip_date ?? "";
        setSelectedTripDate(tripDate);

        /* broken vehicle — serializer returns data.vehicle */
        const vehicleNo: string =
          data.vehicle?.vehicle_no ??
          data.trip_plan?.vehicle_no ??
          "";
        const vehicleId: string =
          data.vehicle?.unique_id ??
          "";
        setAutoVehicleNo(vehicleNo);

        /* original driver / operator — use effective_staff which accounts for alt template */
        const driverName: string =
          data.effective_staff?.driver ??
          data.staff_template?.driver ??
          "";
        const operatorName: string =
          data.effective_staff?.operator ??
          data.staff_template?.operator ??
          "";
        setAutoDriver(driverName);
        setAutoOperator(operatorName);
        setSelectedPendingStops(pendingStopsFromAssignment(data));

        if (!isEdit) {
          setForm((prev) => ({ ...prev, breakdown_vehicle_id: vehicleId }));
        }

      })
      .catch(() => {/* silent — assignment detail not critical */});
  }, [form.trip_assignment_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ────────────────────────────────────────────────────────────
     Helpers
  ──────────────────────────────────────────────────────────── */
  const setField = (key: keyof FormState, val: string) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setFieldErrors((prev) => ({ ...prev, [key]: "" }));
  };

  /* ────────────────────────────────────────────────────────────
     Submit
  ──────────────────────────────────────────────────────────── */
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const validation = parseWithSchema(vehicleBreakdownSchema, {
      trip_assignment_id: form.trip_assignment_id,
      breakdown_vehicle_id: form.breakdown_vehicle_id,
      breakdown_reason: form.breakdown_reason,
      breakdown_lat: form.breakdown_lat,
      breakdown_lng: form.breakdown_lng,
    });
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(
        t("common.error"),
        Object.values(validation.errors)[0] ?? t("common.missing_fields"),
        "error",
      );
      return;
    }
    setFieldErrors({});

    if (!companyUniqueId) {
      Swal.fire(t("common.error"), t("common.select_item_placeholder", { item: t("common.company") }), "error"); return;
    }
    if (!projectId) {
      Swal.fire(t("common.error"), t("common.select_item_placeholder", { item: t("common.project") }), "error"); return;
    }

    setSaving(true);
    try {
      const payload = {
        company_id_input: companyUniqueId,
        project_id_input: projectId,
        trip_assignment_id: form.trip_assignment_id,
        breakdown_vehicle_id: form.breakdown_vehicle_id,
        breakdown_reason: form.breakdown_reason,
        breakdown_time: form.breakdown_time || null,
        breakdown_lat: form.breakdown_lat,
        breakdown_lng: form.breakdown_lng,
        breakdown_location: form.breakdown_location || null,
        collected_weight_before_breakdown_kg: form.collected_weight_before_breakdown_kg || null,
        breakdown_remarks: form.breakdown_remarks || null,
      };

      if (isEdit && id) {
        await vehicleBreakdownApi.update(id, payload);
      } else if (photos.length > 0) {
        const formData = new FormData();
        Object.entries(payload).forEach(([key, value]) => {
          if (value === null || value === undefined) return;
          formData.append(key, String(value));
        });
        photos.forEach((file) => formData.append("photos", file));
        await vehicleBreakdownApi.upload(formData);
      } else {
        await vehicleBreakdownApi.create(payload);
      }

      await Swal.fire({
        title: t("common.success"),
        text: isEdit ? t("admin.vehicle_breakdown.form.updated") : t("admin.vehicle_breakdown.form.reported"),
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
      if (onSaved) onSaved();
      else navigate(LIST_PATH);
    } catch (err: any) {
      Swal.fire(t("common.error"), extractError(err), "error");
    } finally {
      setSaving(false);
    }
  };

  /* ════════════════════════════════════════════════════════════
     RENDER
  ════════════════════════════════════════════════════════════ */
  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(LIST_PATH);
  };

  const title = isEdit
    ? t("admin.vehicle_breakdown.form.title_edit")
    : t("admin.vehicle_breakdown.form.title_add");
  const subtitle = isEdit
    ? t("admin.vehicle_breakdown.form.subtitle_edit")
    : t("admin.vehicle_breakdown.form.subtitle_add");

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      {/* ── 1. Company / Project ── */}
      <FormSection
        index={1}
        title={t("admin.vehicle_breakdown.form.scope")}
        description={t("admin.vehicle_breakdown.form.scope_desc", "Company and project the breakdown is reported under.")}
        columns={2}
      >
        {isSuperAdmin && (
          <ValidatedField label={t("common.company")} required>
            <Select
              options={companies}
              value={companyUniqueId || ""}
              onChange={(val) => onCompanyChange(val)}
              placeholder={t("common.select_item_placeholder", { item: t("common.company") })}
              disabled={isEdit}
            />
          </ValidatedField>
        )}
        <ValidatedField label={t("common.project")} required>
          <Select
            options={projects}
            value={projectId || ""}
            onChange={(val) => setProjectId(val)}
            placeholder={t("common.select_item_placeholder", { item: t("common.project") })}
            disabled={isEdit || (!companyUniqueId && !isSuperAdmin) || projects.length === 0}
          />
        </ValidatedField>
      </FormSection>

      {/* ── 2. Trip & crew ── */}
      <FormSection
        index={2}
        title={t("admin.vehicle_breakdown.form.section_trip", "Trip & crew")}
        description={t("admin.vehicle_breakdown.form.section_trip_desc", "Pick today's trip; its vehicle and crew fill in automatically.")}
        columns={2}
        hasError={Boolean(fieldErrors.trip_assignment_id || fieldErrors.breakdown_vehicle_id)}
      >
        <ValidatedField
          label={t("admin.vehicle_breakdown.form.trip_assignment")}
          required
          full
          error={fieldErrors.trip_assignment_id || undefined}
          shakeSignal={submitAttempts}
          hint={
            selectedTripDate ? (
              <>
                {t("admin.vehicle_breakdown.form.trip_date_label")} <strong>{selectedTripDate}</strong>
              </>
            ) : undefined
          }
        >
          <Select
            options={assignmentOptions}
            value={form.trip_assignment_id}
            onChange={(val) => setField("trip_assignment_id", val)}
            placeholder={fetchingDropdowns ? t("admin.vehicle_breakdown.form.loading_trips") : t("admin.vehicle_breakdown.form.select_trip_assignment")}
            disabled={fetchingDropdowns || isEdit || !companyUniqueId || !projectId}
          />
        </ValidatedField>

        {/* Auto-filled: Broken Vehicle */}
        <ValidatedField
          label={t("admin.vehicle_breakdown.form.broken_vehicle_auto")}
          error={fieldErrors.breakdown_vehicle_id || undefined}
          shakeSignal={submitAttempts}
        >
          <ReadOnlyBox
            value={autoVehicleNo || (form.breakdown_vehicle_id ? t("admin.vehicle_breakdown.form.id_value", { id: form.breakdown_vehicle_id }) : "")}
          />
        </ValidatedField>

        {/* Auto-filled: Original Driver */}
        <ValidatedField label={t("admin.vehicle_breakdown.form.original_driver_auto")}>
          <ReadOnlyBox value={autoDriver} />
        </ValidatedField>

        {/* Auto-filled: Original Operator */}
        <ValidatedField label={t("admin.vehicle_breakdown.form.original_operator_auto")}>
          <ReadOnlyBox value={autoOperator} />
        </ValidatedField>

        {selectedPendingStops && (
          <div className="rounded-lg border border-border bg-gray-50 p-4 sm:col-span-full dark:bg-white/[0.03]">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">{t("admin.vehicle_breakdown.form.remaining_work")}</p>
              <p className="text-xs text-gray-500">
                {t("admin.vehicle_breakdown.pending_counts", {
                  points: selectedPendingStops.collection_points.length,
                  households: selectedPendingStops.households.length,
                })}
              </p>
            </div>

            {selectedPendingStops.collection_points.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  {t("admin.vehicle_breakdown.form.pending_points_hint")}
                </p>
                <div className="mt-2 max-h-36 overflow-y-auto rounded-md border border-border bg-card">
                  {selectedPendingStops.collection_points.map((cp) => (
                    <div key={cp.unique_id} className="flex items-center justify-between gap-3 border-b border-border px-3 py-2 text-xs last:border-b-0">
                      <span className="font-medium text-gray-700 dark:text-gray-200">{cp.name ?? cp.collection_point_id ?? cp.unique_id}</span>
                      <span className="shrink-0 text-gray-400">{stopStatusLabel(t, cp.status)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedPendingStops.households.length > 0 && (
              <div className="mt-3 rounded-md border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300">
                {t("admin.vehicle_breakdown.form.households_carry_over", { count: selectedPendingStops.households.length })}
              </div>
            )}

            {selectedPendingStops.collection_points.length === 0 && selectedPendingStops.households.length === 0 && (
              <p className="mt-3 text-xs text-amber-600">{t("admin.vehicle_breakdown.form.no_pending_stops")}</p>
            )}
          </div>
        )}
      </FormSection>

      {/* ── 3. Breakdown details ── */}
      <FormSection
        index={3}
        title={t("admin.vehicle_breakdown.form.breakdown_details")}
        description={t("admin.vehicle_breakdown.form.section_details_desc", "What happened, when, and where the vehicle stopped.")}
        columns={2}
        hasError={Boolean(fieldErrors.breakdown_reason || fieldErrors.breakdown_lat || fieldErrors.breakdown_lng)}
      >
        <ValidatedField
          label={t("admin.vehicle_breakdown.form.breakdown_reason")}
          required
          error={fieldErrors.breakdown_reason || undefined}
          shakeSignal={submitAttempts}
        >
          <Select
            options={REASON_OPTIONS}
            value={form.breakdown_reason}
            onChange={(val) => setField("breakdown_reason", val)}
            placeholder={t("admin.vehicle_breakdown.form.select_reason")}
          />
        </ValidatedField>

        <ValidatedField label={t("admin.vehicle_breakdown.form.breakdown_time")}>
          <Input
            type="time"
            value={form.breakdown_time}
            onChange={(e) => setField("breakdown_time", e.target.value)}
          />
        </ValidatedField>

        <ValidatedField
          label={t("admin.vehicle_breakdown.form.breakdown_latitude")}
          required
          error={fieldErrors.breakdown_lat || undefined}
          shakeSignal={submitAttempts}
        >
          <div className="flex items-center gap-2">
            <Input
              type="number"
              step="any"
              value={form.breakdown_lat}
              onChange={(e) => setField("breakdown_lat", e.target.value)}
              placeholder={t("admin.vehicle_breakdown.form.example", { value: "28.6139" })}
            />
            <AutoDetectLocationButton
              onDetected={({ latitude, longitude }) => {
                setField("breakdown_lat", String(latitude));
                setField("breakdown_lng", String(longitude));
              }}
              label={t("admin.vehicle_breakdown.form.detect")}
              className="shrink-0 whitespace-nowrap"
              title={t("admin.vehicle_breakdown.form.detect_title")}
            />
          </div>
        </ValidatedField>

        <ValidatedField
          label={t("admin.vehicle_breakdown.form.breakdown_longitude")}
          required
          error={fieldErrors.breakdown_lng || undefined}
          shakeSignal={submitAttempts}
        >
          <Input
            type="number"
            step="any"
            value={form.breakdown_lng}
            onChange={(e) => setField("breakdown_lng", e.target.value)}
            placeholder={t("admin.vehicle_breakdown.form.example", { value: "77.2090" })}
          />
        </ValidatedField>

        <ValidatedField
          label={t("admin.vehicle_breakdown.form.weight_before")}
          hint={t("admin.vehicle_breakdown.form.weight_before_hint")}
        >
          <Input
            type="number"
            step="any"
            min="0"
            value={form.collected_weight_before_breakdown_kg}
            onChange={(e) => setField("collected_weight_before_breakdown_kg", e.target.value)}
            placeholder={t("admin.vehicle_breakdown.form.example", { value: "120.5" })}
          />
        </ValidatedField>

        <ValidatedField label={t("admin.vehicle_breakdown.form.breakdown_location")} full>
          <Input
            type="text"
            value={form.breakdown_location}
            onChange={(e) => setField("breakdown_location", e.target.value)}
            placeholder={t("admin.vehicle_breakdown.form.location_placeholder")}
          />
        </ValidatedField>

        <ValidatedField label={t("admin.vehicle_breakdown.form.breakdown_remarks")} full>
          <textarea
            rows={2}
            value={form.breakdown_remarks}
            onChange={(e) => setField("breakdown_remarks", e.target.value)}
            placeholder={t("admin.vehicle_breakdown.form.remarks_placeholder")}
            className="w-full resize-none rounded-lg border border-border bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </ValidatedField>

        {/* Photo Evidence — create only, matches the backend's perform_create-only handling */}
        {!isEdit && (
          <ValidatedField
            label={t("admin.vehicle_breakdown.form.photos")}
            full
            hint={photos.length > 0 ? t("admin.vehicle_breakdown.form.photos_selected", { count: photos.length }) : undefined}
          >
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => setPhotos(Array.from(e.target.files ?? []))}
              className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-green-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-green-700 hover:file:bg-green-100 dark:text-gray-300"
            />
          </ValidatedField>
        )}
      </FormSection>

      <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-xs text-blue-800 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300">
        <strong>{t("admin.vehicle_breakdown.form.note_label")}</strong> {t("admin.vehicle_breakdown.form.note_text")}
      </div>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={saving || loadingRecord} className="rounded-lg">
        {saving ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {saving
          ? t("common.saving")
          : isEdit
            ? t("admin.vehicle_breakdown.form.update_record")
            : t("admin.vehicle_breakdown.report_breakdown")}
      </Button>
    </>
  );

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={subtitle}
        width="lg"
        onSubmit={handleSubmit}
        footer={actions}
      >
        {loadingRecord ? <PageLoader /> : sections}
      </FormDrawer>
    );
  }

  if (loadingRecord) {
    return <PageLoader />;
  }

  return (
    <div className="p-3 sm:p-4">
      <ComponentCard title={title} desc={subtitle}>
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
