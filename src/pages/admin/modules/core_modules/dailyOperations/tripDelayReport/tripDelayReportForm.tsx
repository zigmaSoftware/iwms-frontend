import { DELAY_REASON_LABELS } from "./types";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Button } from "@/components/ui/button";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Input } from "@/components/ui/input";
import { tripDelayReportApi, dailyTripAssignmentApi } from "@/helpers/admin";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { normalizeList } from "@/utils/forms";
import { AutoDetectLocationButton } from "@/components/common/AutoDetectLocationButton";
import { tripDelayReportSchema } from "@/schemas/core_modules/dailyOperations/tripDelayReport.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";

/**
 * Admin/supervisor counterpart of the driver app's "Report delay" action —
 * log a hold-up (puncture, traffic, queue at the plant…) against one of
 * today's open trips. Create only: a delay is an append-only log entry, and
 * the list page handles Acknowledge / Resolve. Reporter, delay time and
 * company/project are stamped server-side (TripDelayReportSerializer).
 */

type SelectOption = { value: string; label: string };

const extractError = (error: any): string => {
  const data = error?.response?.data;
  if (!data) return "An unexpected error occurred.";
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data === "object") {
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return "An unexpected error occurred.";
};

const REASON_OPTIONS: SelectOption[] = Object.entries(DELAY_REASON_LABELS).map(
  ([v, l]) => ({ value: v, label: l }),
);

// A delay only makes sense on a trip that is still running (or about to).
const CLOSED_TRIP_STATUSES = new Set(["Completed", "Cancelled"]);

interface FormState {
  trip_assignment_id: string;
  delay_reason: string;
  estimated_delay_minutes: string;
  delay_lat: string;
  delay_lng: string;
  delay_location: string;
  delay_remarks: string;
}

const EMPTY_FORM: FormState = {
  trip_assignment_id: "",
  delay_reason: "",
  estimated_delay_minutes: "",
  delay_lat: "",
  delay_lng: "",
  delay_location: "",
  delay_remarks: "",
};

/* Info row for auto-filled read-only fields */
function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <ValidatedField label={label}>
      <div className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-700 min-h-[38px] dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-300">
        {value || <span className="text-gray-400 italic">—</span>}
      </div>
    </ValidatedField>
  );
}

export type TripDelayReportFormProps = {
  /** "page" (default) = the routed /new screen; "drawer" = the slide-over
   *  opened from the Trip Delays list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stay mounted so the close
   *  animation can play). */
  open?: boolean;
  /** Accepted for parity with other drawers; a delay is create-only, so
   *  there is never a record to edit. */
  recordId?: string | null;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create. */
  onSaved?: () => void;
};

export default function TripDelayReportForm({
  variant = "page",
  open = true,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: TripDelayReportFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const routeState = useMemo(
    () =>
      isDrawer
        ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
        : pageRouteState,
    [isDrawer, initialCompanyId, initialProjectId, pageRouteState],
  );

  const {
    companyUniqueId,
    projectId,
    projects,
    companies,
    isSuperAdmin,
    setProjectId,
    onCompanyChange,
  } = useCompanyProjectSelection({
    isEdit: false,
    initialCompanyId: routeState?.companyUniqueId,
    initialProjectId: routeState?.projectId,
  });

  const { encScheduleOperations, encTripDelayReport } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encScheduleOperations, encTripDelayReport);

  /* ── form ── */
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const [evidenceImage, setEvidenceImage] = useState<File | null>(null);

  /* ── dropdown data ── */
  const [assignmentOptions, setAssignmentOptions] = useState<SelectOption[]>([]);
  const [fetchingDropdowns, setFetchingDropdowns] = useState(false);

  /* ── auto-filled info from selected trip assignment ── */
  const [selectedTripDate, setSelectedTripDate] = useState("");
  const [selectedTripStatus, setSelectedTripStatus] = useState("");
  const [autoVehicleNo, setAutoVehicleNo] = useState("");
  const [autoDriver, setAutoDriver] = useState("");
  const [autoOperator, setAutoOperator] = useState("");

  /* ────────────────────────────────────────────────────────────
     Load today's open trips when company+project are ready
  ──────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!companyUniqueId || !projectId) {
      setAssignmentOptions([]);
      return;
    }
    setFetchingDropdowns(true);
    const params = { company_id: companyUniqueId, project_id: projectId, today: true };
    (dailyTripAssignmentApi.readAll({ params }) as Promise<any[]>)
      .then((res) => {
        const assignments = normalizeList(res);
        const opts: SelectOption[] = assignments
          .filter((a: any) => !CLOSED_TRIP_STATUSES.has(String(a.status ?? "")))
          .map((a: any) => ({
            value: String(a.unique_id ?? ""),
            label: `${a.unique_id ?? ""}${a.trip_plan?.display_code ? " — " + a.trip_plan.display_code : ""}${a.status ? " [" + a.status + "]" : ""}`,
          }))
          .filter((o: SelectOption) => o.value);
        setAssignmentOptions(opts);
      })
      .catch(() => setAssignmentOptions([]))
      .finally(() => setFetchingDropdowns(false));
  }, [companyUniqueId, projectId]);

  /* ── auto-fill vehicle / crew for the selected trip ── */
  useEffect(() => {
    const assignId = form.trip_assignment_id;
    if (!assignId) {
      setSelectedTripDate("");
      setSelectedTripStatus("");
      setAutoVehicleNo("");
      setAutoDriver("");
      setAutoOperator("");
      return;
    }

    (dailyTripAssignmentApi.read(assignId) as Promise<any>)
      .then((data: any) => {
        setSelectedTripDate(data.trip_date ?? "");
        setSelectedTripStatus(data.status ?? "");
        setAutoVehicleNo(data.vehicle?.vehicle_no ?? data.trip_plan?.vehicle_no ?? "");
        setAutoDriver(data.effective_staff?.driver ?? data.staff_template?.driver ?? "");
        setAutoOperator(data.effective_staff?.operator ?? data.staff_template?.operator ?? "");
      })
      .catch(() => {/* silent — assignment detail is display-only */});
  }, [form.trip_assignment_id]);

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

    const validation = parseWithSchema(tripDelayReportSchema, {
      trip_assignment_id: form.trip_assignment_id,
      delay_reason: form.delay_reason,
      delay_remarks: form.delay_remarks,
      estimated_delay_minutes: form.estimated_delay_minutes,
      delay_lat: form.delay_lat,
      delay_lng: form.delay_lng,
    });
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(
        t("common.error"),
        Object.values(validation.errors)[0] ?? "Please complete all required fields.",
        "error",
      );
      return;
    }
    setFieldErrors({});

    if (!companyUniqueId) {
      Swal.fire(t("common.error"), "Please select a company.", "error"); return;
    }
    if (!projectId) {
      Swal.fire(t("common.error"), "Please select a project.", "error"); return;
    }
    if (!form.delay_lat || !form.delay_lng) {
      Swal.fire(
        t("common.error"),
        "Detect the capture location before submitting the delay.",
        "error",
      );
      return;
    }
    if (!evidenceImage) {
      Swal.fire(t("common.error"), "Capture or choose a delay evidence image.", "error");
      return;
    }

    setSaving(true);
    try {
      const payload = new FormData();
      payload.append("company_id_input", companyUniqueId);
      payload.append("project_id_input", projectId);
      payload.append("trip_assignment_id", form.trip_assignment_id);
      payload.append("delay_reason", form.delay_reason);
      payload.append("delay_remarks", form.delay_remarks.trim());
      payload.append("delay_lat", form.delay_lat);
      payload.append("delay_lng", form.delay_lng);
      payload.append("evidence_image", evidenceImage);
      if (form.estimated_delay_minutes) {
        payload.append("estimated_delay_minutes", form.estimated_delay_minutes);
      }
      if (form.delay_location) payload.append("delay_location", form.delay_location);
      await tripDelayReportApi.upload(payload);

      await Swal.fire({
        title: t("common.success"),
        text: "Delay reported. The trip supervisor has been notified.",
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
      if (onSaved) onSaved();
      else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (err: any) {
      Swal.fire(t("common.error"), extractError(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(LIST_PATH);
  };

  const errorOf = (key: string) => fieldErrors[key] || undefined;

  /* ════════════════════════════════════════════════════════════
     RENDER
  ════════════════════════════════════════════════════════════ */
  const sections = (
    <div className="space-y-3 sm:space-y-4">
      {/* ── 1. Company / Project ── */}
      <FormSection
        index={1}
        title={t("admin.trip_delay_report.section_scope", "Scope")}
        description={t("admin.trip_delay_report.section_scope_desc", "Company and project the trip belongs to.")}
        columns={2}
      >
        {isSuperAdmin && (
          <ValidatedField label={t("common.company")} required>
            <Select
              options={companies}
              value={companyUniqueId || ""}
              onChange={(val) => onCompanyChange(val)}
              placeholder="Select company"
            />
          </ValidatedField>
        )}
        <ValidatedField label={t("common.project")} required>
          <Select
            options={projects}
            value={projectId || ""}
            onChange={(val) => setProjectId(val)}
            placeholder="Select project"
            disabled={(!companyUniqueId && !isSuperAdmin) || projects.length === 0}
          />
        </ValidatedField>
      </FormSection>

      {/* ── 2. Trip ── */}
      <FormSection
        index={2}
        title={t("admin.trip_delay_report.section_trip", "Trip")}
        description={t("admin.trip_delay_report.section_trip_desc", "Pick one of today's open trips; vehicle and crew fill in.")}
        columns={2}
        hasError={Boolean(fieldErrors.trip_assignment_id)}
      >
        <ValidatedField
          label={t("admin.trip_delay_report.trip_assignment", "Trip Assignment")}
          required
          full
          error={errorOf("trip_assignment_id")}
          shakeSignal={submitAttempts}
          hint={
            selectedTripDate ? (
              <>
                Trip date: <strong>{selectedTripDate}</strong>
                {selectedTripStatus && <> · Status: <strong>{selectedTripStatus}</strong></>}
              </>
            ) : undefined
          }
        >
          <Select
            options={assignmentOptions}
            value={form.trip_assignment_id}
            onChange={(val) => setField("trip_assignment_id", val)}
            placeholder={
              fetchingDropdowns
                ? "Loading trips…"
                : assignmentOptions.length === 0 && companyUniqueId && projectId
                  ? "No open trips today"
                  : "Select trip assignment"
            }
            disabled={fetchingDropdowns || !companyUniqueId || !projectId}
          />
        </ValidatedField>

        {/* Auto-filled trip context */}
        <InfoRow label="Vehicle (auto-filled)" value={autoVehicleNo} />
        <InfoRow label="Driver (auto-filled)" value={autoDriver} />
        <InfoRow label="Operator (auto-filled)" value={autoOperator} />
      </FormSection>

      {/* ── 3. Delay ── */}
      <FormSection
        index={3}
        title={t("admin.trip_delay_report.section_delay", "Delay Details")}
        description={t("admin.trip_delay_report.section_delay_desc", "What held the trip up, where, and the photo evidence.")}
        columns={2}
        hasError={Boolean(
          fieldErrors.delay_reason ||
            fieldErrors.estimated_delay_minutes ||
            fieldErrors.delay_lat ||
            fieldErrors.delay_lng ||
            fieldErrors.delay_remarks,
        )}
      >
        <ValidatedField
          label={t("admin.trip_delay_report.delay_reason", "Delay Reason")}
          required
          error={errorOf("delay_reason")}
          shakeSignal={submitAttempts}
        >
          <Select
            options={REASON_OPTIONS}
            value={form.delay_reason}
            onChange={(val) => setField("delay_reason", val)}
            placeholder="Select reason"
          />
        </ValidatedField>

        <ValidatedField
          label={t("admin.trip_delay_report.estimated_delay", "Estimated Delay (minutes) — optional")}
          error={errorOf("estimated_delay_minutes")}
          shakeSignal={submitAttempts}
        >
          <Input
            type="number"
            min="1"
            step="1"
            value={form.estimated_delay_minutes}
            onChange={(e) => setField("estimated_delay_minutes", e.target.value)}
            placeholder="e.g. 30"
          />
        </ValidatedField>

        <ValidatedField
          label={t("admin.trip_delay_report.latitude", "Latitude")}
          required
          error={errorOf("delay_lat")}
          shakeSignal={submitAttempts}
        >
          <div className="flex items-center gap-2">
            <Input
              type="number"
              step="any"
              value={form.delay_lat}
              onChange={(e) => setField("delay_lat", e.target.value)}
              placeholder="e.g. 28.6139"
            />
            <AutoDetectLocationButton
              onDetected={({ latitude, longitude }) => {
                setField("delay_lat", String(latitude));
                setField("delay_lng", String(longitude));
              }}
              label="Detect"
              className="shrink-0 whitespace-nowrap"
              title="Auto-detect current GPS coordinates"
            />
          </div>
        </ValidatedField>

        <ValidatedField
          label={t("admin.trip_delay_report.longitude", "Longitude")}
          required
          error={errorOf("delay_lng")}
          shakeSignal={submitAttempts}
        >
          <Input
            type="number"
            step="any"
            value={form.delay_lng}
            onChange={(e) => setField("delay_lng", e.target.value)}
            placeholder="e.g. 77.2090"
          />
        </ValidatedField>

        <ValidatedField label={t("admin.trip_delay_report.location_optional", "Location (optional)")} full>
          <Input
            type="text"
            value={form.delay_location}
            onChange={(e) => setField("delay_location", e.target.value)}
            placeholder="e.g. Near Main Road Junction, Ward 5"
          />
        </ValidatedField>

        <ValidatedField
          label={t("admin.trip_delay_report.remarks", "Remarks")}
          required
          full
          error={errorOf("delay_remarks")}
          shakeSignal={submitAttempts}
        >
          <textarea
            rows={3}
            value={form.delay_remarks}
            onChange={(e) => setField("delay_remarks", e.target.value)}
            placeholder="Describe what caused the delay…"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none dark:border-white/10 dark:bg-transparent"
          />
        </ValidatedField>

        <ValidatedField
          label={t("admin.trip_delay_report.evidence_image", "Evidence image")}
          required
          full
          hint={evidenceImage ? evidenceImage.name : undefined}
        >
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(event) => setEvidenceImage(event.target.files?.[0] ?? null)}
            className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 file:mr-3 file:rounded-md file:border-0 file:bg-green-50 file:px-3 file:py-1.5 file:font-semibold file:text-green-700 dark:border-white/10 dark:bg-transparent dark:text-gray-300"
          />
        </ValidatedField>
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={saving} className="rounded-lg">
        {saving ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {saving ? t("common.saving") : t("admin.trip_delay_report.report_delay", "Report Delay")}
      </Button>
    </>
  );

  const title = t("admin.trip_delay_report.form_title", "Report Trip Delay");
  const description = t(
    "admin.trip_delay_report.form_desc",
    "Log a hold-up on a running trip. The vehicle stays on the trip — use Vehicle Breakdown if it needs replacing.",
  );

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={description}
        width="lg"
        onSubmit={handleSubmit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <div className="p-3 sm:p-4">
      <ComponentCard title={title} desc={description}>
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
