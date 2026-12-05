import type { EligibleTrip } from "./types";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import { Check, LocateFixed } from "lucide-react";
import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Button } from "@/components/ui/button";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { extraCollectionRequestApi } from "@/helpers/admin";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { normalizeList } from "@/utils/forms";

/**
 * Raise an extra-collection request from the web: the crew finished every
 * stop on its running trip and has space left. Used by a supervisor on a
 * crew's behalf, or by a driver working from the web. A driver only sees
 * their own trips (the backend decides from today's crew assignments).
 * Same rules as the driver app: ExtraCollectionRequestViewSet.create →
 * extra_collection_service.request_extra_collection.
 */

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

interface FormState {
  assignment_id: string;
  spare_capacity_kg: string;
  note: string;
}

const EMPTY_FORM: FormState = { assignment_id: "", spare_capacity_kg: "", note: "" };

function InfoValue({ value }: { value: string | null | undefined }) {
  return (
    <div className="min-h-[38px] rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-300">
      {value || <span className="italic text-gray-400">—</span>}
    </div>
  );
}

export type ExtraCollectionRequestFormProps = {
  /** "page" (default) = the routed /new screen; "drawer" = slide-over from the list. */
  variant?: "page" | "drawer";
  open?: boolean;
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  onCancel?: () => void;
  onSaved?: () => void;
};

export default function ExtraCollectionRequestForm({
  variant = "page",
  open = true,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: ExtraCollectionRequestFormProps = {}) {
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

  const { companyUniqueId, projectId, projects, companies, isSuperAdmin, setProjectId, onCompanyChange } =
    useCompanyProjectSelection({
      isEdit: false,
      initialCompanyId: routeState?.companyUniqueId,
      initialProjectId: routeState?.projectId,
    });

  const { encScheduleOperations, encExtraCollectionRequest } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encScheduleOperations, encExtraCollectionRequest);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const [saving, setSaving] = useState(false);
  const [trips, setTrips] = useState<EligibleTrip[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [position, setPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!companyUniqueId || !projectId) {
      setTrips([]);
      return;
    }
    setLoadingTrips(true);
    (extraCollectionRequestApi.action("eligible-trips", undefined, {
      params: { company_id: companyUniqueId, project_id: projectId },
    }) as Promise<EligibleTrip[]>)
      .then((res) => setTrips(normalizeList(res) as EligibleTrip[]))
      .catch(() => setTrips([]))
      .finally(() => setLoadingTrips(false));
  }, [companyUniqueId, projectId]);

  const tripOptions = trips.map((trip) => ({
    value: trip.unique_id,
    label: [
      trip.vehicle_no ?? trip.unique_id,
      trip.driver_name,
      trip.trip_plan_code,
      trip.eligible ? null : `— ${trip.reason}`,
    ]
      .filter(Boolean)
      .join(" · "),
    disabled: !trip.eligible,
  }));
  const selected = trips.find((trip) => trip.unique_id === form.assignment_id) ?? null;
  const eligibleCount = trips.filter((trip) => trip.eligible).length;

  const setField = (key: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      Swal.fire(t("common.error"), "This browser cannot share its location.", "error");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPosition({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        setLocating(false);
        Swal.fire(t("common.error"), "Could not read the location. Allow location access and try again.", "error");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(LIST_PATH);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: typeof errors = {};
    if (!form.assignment_id) nextErrors.assignment_id = "Select the trip that has space left.";
    const capacity = form.spare_capacity_kg.trim();
    if (capacity && (!/^\d+(\.\d+)?$/.test(capacity) || Number(capacity) <= 0)) {
      nextErrors.spare_capacity_kg = "Enter the spare capacity in kg (more than 0), or leave it empty.";
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(t("common.error"), Object.values(nextErrors)[0] ?? "", "error");
      return;
    }

    setSaving(true);
    try {
      await extraCollectionRequestApi.create({
        assignment_id: form.assignment_id,
        ...(capacity ? { spare_capacity_kg: Number(capacity) } : {}),
        ...(form.note.trim() ? { note: form.note.trim() } : {}),
        ...(position ? { latitude: position.latitude.toFixed(6), longitude: position.longitude.toFixed(6) } : {}),
      });
      await Swal.fire({
        title: t("common.success"),
        text: "Request sent. The supervisor will assign nearby stops or send the crew for weighment.",
        icon: "success",
        timer: 2000,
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

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection index={1} title="Scope" description="Company and project of the running trip." columns={2}>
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

      <FormSection
        index={2}
        title="Trip"
        description="Today's running trip whose stops are all done. Trips that can't ask yet are shown greyed out with the reason."
        columns={2}
        hasError={Boolean(errors.assignment_id)}
      >
        <ValidatedField
          label="Trip with space left"
          required
          full
          error={errors.assignment_id}
          shakeSignal={submitAttempts}
          hint={
            !loadingTrips && trips.length > 0
              ? `${eligibleCount} of ${trips.length} open trip(s) can ask for extra collection now.`
              : undefined
          }
        >
          <Select
            options={tripOptions}
            value={form.assignment_id}
            onChange={(val) => setField("assignment_id", val)}
            placeholder={
              loadingTrips
                ? "Loading trips…"
                : trips.length === 0 && companyUniqueId && projectId
                  ? "No open trips today"
                  : "Select trip"
            }
            disabled={loadingTrips || !companyUniqueId || !projectId}
          />
        </ValidatedField>
        <ValidatedField label="Vehicle (auto-filled)">
          <InfoValue value={selected?.vehicle_no} />
        </ValidatedField>
        <ValidatedField label="Trip plan (auto-filled)">
          <InfoValue value={selected?.trip_plan_code} />
        </ValidatedField>
        <ValidatedField label="Driver (auto-filled)">
          <InfoValue value={selected?.driver_name} />
        </ValidatedField>
        <ValidatedField label="Operator (auto-filled)">
          <InfoValue value={selected?.operator_name} />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={3}
        title="Details"
        description="Optional — helps the supervisor pick the right stops."
        columns={2}
        hasError={Boolean(errors.spare_capacity_kg)}
      >
        <ValidatedField
          label="Spare capacity (kg)"
          error={errors.spare_capacity_kg}
          shakeSignal={submitAttempts}
        >
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={form.spare_capacity_kg}
            onChange={(e) => setField("spare_capacity_kg", e.target.value)}
            placeholder="e.g. 500"
            className="h-[38px] w-full rounded-lg border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring dark:border-white/10 dark:bg-transparent"
          />
        </ValidatedField>
        <ValidatedField
          label="Vehicle location"
          hint={
            position
              ? `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)} — nearby stops are measured from here.`
              : "Without it, nearby stops are measured from the crew's last collected stop."
          }
        >
          <Button type="button" variant="outline" onClick={useMyLocation} disabled={locating} className="w-full rounded-lg">
            <LocateFixed className="h-4 w-4" aria-hidden />
            {locating ? "Reading location…" : position ? "Update my location" : "Use my current location"}
          </Button>
        </ValidatedField>
        <ValidatedField label="Note (optional)" full>
          <textarea
            rows={3}
            value={form.note}
            onChange={(e) => setField("note", e.target.value)}
            placeholder="Anything the supervisor should know"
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
      <Button type="submit" disabled={saving || !selected?.eligible} className="rounded-lg">
        {saving ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {saving ? t("common.saving") : "Send Request"}
      </Button>
    </>
  );

  const title = "Raise Extra Collection Request";
  const description =
    "The crew has finished every stop and the vehicle still has space. The supervisor will assign nearby stops from other trips, or send the crew for weighment.";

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
          <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
            {actions}
          </div>
        </form>
      </ComponentCard>
    </div>
  );
}
