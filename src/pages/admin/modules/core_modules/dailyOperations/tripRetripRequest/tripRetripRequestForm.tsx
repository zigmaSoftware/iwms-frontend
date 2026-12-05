import type { RetripPendingSnapshot } from "./types";
import { RETRIP_OTHER_REASON_MIN_LENGTH, RETRIP_REASON_OPTIONS } from "./types";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Button } from "@/components/ui/button";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { retripRequestApi, dailyTripAssignmentApi } from "@/helpers/admin";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { normalizeList } from "@/utils/forms";
import { tripRetripRequestSchema } from "@/schemas/core_modules/dailyOperations/tripRetripRequest.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";

/**
 * Admin/supervisor counterpart of the driver app's "End Trip" with stops
 * left — raise a Pending Re-Trip request on the crew's behalf (no network on
 * the phone, driver called the control room…). The request then goes through
 * the same approve/reject review on the list page as a driver-raised one.
 * Requester, pending-stop snapshot, deadline and company/project are stamped
 * server-side (TripRetripRequestViewSet.create → retrip_service.request_retrip).
 */

type SelectOption = { value: string; label: string };

// The slice of DailyTripAssignmentSerializer this form reads.
type TripSummary = {
  unique_id?: string;
  status?: string;
  trip_date?: string;
  trip_plan?: { display_code?: string; vehicle_no?: string } | null;
  vehicle?: { vehicle_no?: string } | null;
  effective_staff?: { driver?: string; operator?: string } | null;
  staff_template?: { driver?: string; operator?: string } | null;
};

const extractError = (error: unknown): string => {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  if (!data) return "An unexpected error occurred.";
  if (typeof data === "string") return data;
  if (typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.detail === "string") return record.detail;
    const first = Object.values(record)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return "An unexpected error occurred.";
};

// Only an open trip can be cut short — the backend rejects the rest too.
const CLOSED_TRIP_STATUSES = new Set(["Completed", "Cancelled"]);

interface FormState {
  assignment_id: string;
  reason_code: string;
  reason: string;
}

const EMPTY_FORM: FormState = { assignment_id: "", reason_code: "", reason: "" };

/* Read-only box for auto-filled trip context */
function InfoValue({ value }: { value: string }) {
  return (
    <div className="min-h-[38px] rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-300">
      {value || <span className="italic text-gray-400">—</span>}
    </div>
  );
}

export type TripRetripRequestFormProps = {
  /** "page" (default) = the routed /new screen; "drawer" = the slide-over
   *  opened from the Re-Trip list. Requests are create-only (no edit). */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stays mounted so the close
   *  animation can play). */
  open?: boolean;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create. */
  onSaved?: () => void;
};

export default function TripRetripRequestForm({
  variant = "page",
  open = true,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: TripRetripRequestFormProps = {}) {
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

  const { encScheduleOperations, encTripRetripRequest } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encScheduleOperations, encTripRetripRequest);

  /* ── form ── */
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  /* ── dropdown data ── */
  const [assignmentOptions, setAssignmentOptions] = useState<SelectOption[]>([]);
  const [fetchingDropdowns, setFetchingDropdowns] = useState(false);

  /* ── auto-filled info from selected trip assignment ── */
  const [selectedTripDate, setSelectedTripDate] = useState("");
  const [selectedTripStatus, setSelectedTripStatus] = useState("");
  const [autoVehicleNo, setAutoVehicleNo] = useState("");
  const [autoDriver, setAutoDriver] = useState("");
  const [autoOperator, setAutoOperator] = useState("");

  /* ── stops that the request would carry over ── */
  const [pending, setPending] = useState<RetripPendingSnapshot | null>(null);
  const [loadingPending, setLoadingPending] = useState(false);
  const pendingRequestRef = useRef(0);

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
    (dailyTripAssignmentApi.readAll({ params }) as Promise<TripSummary[]>)
      .then((res) => {
        const assignments = normalizeList(res) as TripSummary[];
        const opts: SelectOption[] = assignments
          .filter((a) => !CLOSED_TRIP_STATUSES.has(String(a.status ?? "")))
          .map((a) => ({
            value: String(a.unique_id ?? ""),
            label: `${a.unique_id ?? ""}${a.trip_plan?.display_code ? " — " + a.trip_plan.display_code : ""}${a.status ? " [" + a.status + "]" : ""}`,
          }))
          .filter((o: SelectOption) => o.value);
        setAssignmentOptions(opts);
      })
      .catch(() => setAssignmentOptions([]))
      .finally(() => setFetchingDropdowns(false));
  }, [companyUniqueId, projectId]);

  /* ── auto-fill vehicle / crew + pending stops for the selected trip ── */
  useEffect(() => {
    const assignId = form.assignment_id;
    const requestId = ++pendingRequestRef.current;
    setPending(null);
    if (!assignId) {
      setLoadingPending(false);
      setSelectedTripDate("");
      setSelectedTripStatus("");
      setAutoVehicleNo("");
      setAutoDriver("");
      setAutoOperator("");
      return;
    }

    (dailyTripAssignmentApi.read(assignId) as Promise<TripSummary>)
      .then((data) => {
        if (requestId !== pendingRequestRef.current) return;
        setSelectedTripDate(data.trip_date ?? "");
        setSelectedTripStatus(data.status ?? "");
        setAutoVehicleNo(data.vehicle?.vehicle_no ?? data.trip_plan?.vehicle_no ?? "");
        setAutoDriver(data.effective_staff?.driver ?? data.staff_template?.driver ?? "");
        setAutoOperator(data.effective_staff?.operator ?? data.staff_template?.operator ?? "");
      })
      .catch(() => {/* silent — assignment detail is display-only */});

    setLoadingPending(true);
    (retripRequestApi.action("pending-stops", undefined, {
      params: { assignment_id: assignId },
    }) as Promise<RetripPendingSnapshot>)
      .then((data) => {
        if (requestId === pendingRequestRef.current) setPending(data);
      })
      .catch((err) => {
        if (requestId !== pendingRequestRef.current) return;
        Swal.fire(t("common.error"), extractError(err), "error");
      })
      .finally(() => {
        if (requestId === pendingRequestRef.current) setLoadingPending(false);
      });
  }, [form.assignment_id, t]);

  const pendingBins = pending?.collection_points ?? [];
  const pendingHouseholds = pending?.households ?? [];
  const pendingTotal = pendingBins.length + pendingHouseholds.length;
  const noPendingStops = Boolean(pending) && pendingTotal === 0;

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

    const validation = parseWithSchema(tripRetripRequestSchema, form);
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
    if (noPendingStops) {
      Swal.fire(
        t("common.error"),
        "This trip has no pending stops left — it can be ended normally.",
        "error",
      );
      return;
    }

    setSaving(true);
    try {
      await retripRequestApi.create({
        assignment_id: form.assignment_id,
        reason_code: form.reason_code,
        reason: form.reason.trim(),
      });

      await Swal.fire({
        title: t("common.success"),
        text: "Re-Trip request raised. The trip supervisor has been notified.",
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
      if (onSaved) onSaved();
      else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (err: unknown) {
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

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      {/* ── 1. Company / Project ── */}
      <FormSection
        index={1}
        title={t("admin.trip_retrip_request.section_scope", "Scope")}
        description={t(
          "admin.trip_retrip_request.section_scope_desc",
          "Company and project of the running trip.",
        )}
        columns={2}
      >
        {isSuperAdmin && (
          <ValidatedField label={t("common.company", "Company")} required>
            <Select
              options={companies}
              value={companyUniqueId || ""}
              onChange={(val) => onCompanyChange(val)}
              placeholder="Select company"
            />
          </ValidatedField>
        )}
        <ValidatedField label={t("common.project", "Project")} required>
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
        title={t("admin.trip_retrip_request.section_trip", "Trip")}
        description={t(
          "admin.trip_retrip_request.section_trip_desc",
          "Pick today's open trip; vehicle, crew and pending stops fill in automatically.",
        )}
        columns={2}
        hasError={Boolean(fieldErrors.assignment_id)}
      >
        <ValidatedField
          label={t("admin.trip_retrip_request.trip_assignment", "Trip Assignment")}
          required
          full
          error={fieldErrors.assignment_id || undefined}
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
            value={form.assignment_id}
            onChange={(val) => setField("assignment_id", val)}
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
        <ValidatedField label={t("admin.trip_retrip_request.vehicle_auto", "Vehicle (auto-filled)")}>
          <InfoValue value={autoVehicleNo} />
        </ValidatedField>
        <ValidatedField label={t("admin.trip_retrip_request.driver_auto", "Driver (auto-filled)")}>
          <InfoValue value={autoDriver} />
        </ValidatedField>
        <ValidatedField label={t("admin.trip_retrip_request.operator_auto", "Operator (auto-filled)")}>
          <InfoValue value={autoOperator} />
        </ValidatedField>

        {/* Pending stops preview */}
        {form.assignment_id && (
          <ValidatedField
            label={`${t("admin.trip_retrip_request.pending_stops", "Pending stops")} (${loadingPending ? "…" : pendingTotal})`}
            full
            hint={t(
              "admin.trip_retrip_request.pending_stops_hint",
              "The supervisor picks which of these carry over when approving.",
            )}
          >
            <div className="max-h-56 divide-y overflow-y-auto rounded-lg border border-gray-200 dark:divide-white/10 dark:border-white/10">
              {loadingPending && (
                <div className="p-3 text-xs text-gray-400">Loading pending stops…</div>
              )}
              {!loadingPending && noPendingStops && (
                <div className="p-3 text-xs text-gray-500">
                  Every stop on this trip is done — no Re-Trip is needed.
                </div>
              )}
              {pendingBins.map((stop) => (
                <div key={stop.unique_id} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <span className="flex-1 text-gray-800 dark:text-gray-200">{stop.name ?? stop.unique_id}</span>
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500 dark:bg-white/10 dark:text-gray-300">
                    Bin
                  </span>
                  <span className="text-xs text-gray-400">{stop.status}</span>
                </div>
              ))}
              {pendingHouseholds.map((stop) => (
                <div key={stop.unique_id} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <span className="flex-1 text-gray-800 dark:text-gray-200">{stop.name ?? stop.unique_id}</span>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                    Household
                  </span>
                  <span className="text-xs text-gray-400">{stop.status}</span>
                </div>
              ))}
            </div>
          </ValidatedField>
        )}
      </FormSection>

      {/* ── 3. Reason ── */}
      <FormSection
        index={3}
        title={t("admin.trip_retrip_request.section_reason", "Reason")}
        description={t(
          "admin.trip_retrip_request.section_reason_desc",
          "Why the remaining stops can't be finished on this trip.",
        )}
        columns={2}
        hasError={Boolean(fieldErrors.reason_code || fieldErrors.reason)}
      >
        <ValidatedField
          label={t("admin.trip_retrip_request.reason", "Reason")}
          required
          error={fieldErrors.reason_code || undefined}
          shakeSignal={submitAttempts}
        >
          <Select
            options={RETRIP_REASON_OPTIONS}
            value={form.reason_code}
            onChange={(val) => setField("reason_code", val)}
            placeholder="Select reason"
          />
        </ValidatedField>
        <ValidatedField
          label={
            form.reason_code === "OTHER"
              ? t("admin.trip_retrip_request.describe_reason", "Describe the reason")
              : t("admin.trip_retrip_request.details_optional", "Details (optional)")
          }
          required={form.reason_code === "OTHER"}
          full
          error={fieldErrors.reason || undefined}
          shakeSignal={submitAttempts}
        >
          <textarea
            rows={3}
            value={form.reason}
            onChange={(e) => setField("reason", e.target.value)}
            placeholder={
              form.reason_code === "OTHER"
                ? `Why can't the remaining stops be finished on this trip? (at least ${RETRIP_OTHER_REASON_MIN_LENGTH} characters)`
                : "Anything the supervisor should know"
            }
            className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring dark:border-white/10 dark:bg-transparent"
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
      <Button type="submit" disabled={saving || loadingPending || noPendingStops} className="rounded-lg">
        {saving ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {saving ? t("common.saving") : t("admin.trip_retrip_request.raise_request", "Raise Request")}
      </Button>
    </>
  );

  const title = t("admin.trip_retrip_request.raise", "Raise Re-Trip Request");
  const description = t(
    "admin.trip_retrip_request.form_desc",
    "Ask to end a running trip with stops still remaining. The trip stays In Progress until a supervisor approves or rejects it.",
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
