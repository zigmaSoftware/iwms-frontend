import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import { EvidenceImagePreview } from "@/components/common/EvidenceImagePreview";
import { FormDrawer, FormSection, PageHeader, ValidatedField, useDrawerForm, type DrawerFormProps } from "@/components/common/kit";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Check } from "lucide-react";
import { api } from "@/api";
import { dailyTripAssignmentApi, tripWeighmentApi } from "@/helpers/admin";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { normalizeList } from "@/utils/forms";
import {
  WEIGHMENT_TYPE_LABELS,
  kg,
  splitEqually,
  type TripWeighingState,
  type TripWeighmentRecord,
  type WeighmentType,
} from "./types";

/**
 * Weighbridge weighment entry for a trip's secondary bins.
 *
 * The crew scans bins without knowing their weight, then weighs the vehicle
 * at a nearby weighbridge and/or at the plant. This form records that
 * reading; the server splits it equally over the bins it covers:
 *
 *   weight for these bins = net now − net at the trip's previous weighment
 *
 * (the vehicle is not unloaded at a nearby weighbridge, so readings within a
 * trip are cumulative). A plant weighment takes every bin still unweighed, so
 * a trip weighed only at the plant gets net ÷ number of collected bins.
 *
 * Edit (/:id/edit): the trip's latest weighment is fully editable — the form
 * starts from the trip as if it did not exist (trip-state
 * exclude_weighment_id) and saving re-splits it. An earlier weighment only
 * takes slip details (name, ticket, remarks, photo): later weighments
 * subtracted its weight.
 */

type SelectOption = { value: string; label: string };
type TripRow = {
  unique_id?: string;
  status?: string;
  trip_plan?: { display_code?: string } | null;
  vehicle?: { vehicle_no?: string } | null;
};

const extractError = (error: unknown): string => {
  const data = (error as { response?: { data?: unknown } })?.response?.data as
    | string
    | { detail?: unknown; [key: string]: unknown }
    | undefined;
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

const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const nowLocal = () => {
  const d = new Date();
  return `${todayIso()}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const toNum = (v: string) => (v.trim() === "" ? null : Number(v));

interface FormState {
  weighment_type: WeighmentType;
  weighbridge_name: string;
  ticket_no: string;
  weighed_at: string;
  gross_weight_kg: string;
  tare_weight_kg: string;
  net_weight_kg: string;
  is_cumulative: boolean;
  remarks: string;
}

const EMPTY_FORM = (): FormState => ({
  weighment_type: "INTERMEDIATE",
  weighbridge_name: "",
  ticket_no: "",
  weighed_at: nowLocal(),
  gross_weight_kg: "",
  tare_weight_kg: "",
  net_weight_kg: "",
  is_cumulative: true,
  remarks: "",
});

/** Date for <input type="datetime-local"> in local time. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const numText = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? "" : String(Number(v)));

/* ── weighbridge slip OCR (POST trip-weighments/read-slip/, Gemini) ── */
type SlipReading = {
  weighbridge_name: string | null;
  ticket_no: string | null;
  vehicle_no: string | null;
  weighed_at: string | null;
  gross_weight_kg: number | null;
  tare_weight_kg: number | null;
  net_weight_kg: number | null;
  confidence: number;
  notes: string;
};
type SlipReadResult = { data: SlipReading; warnings: string[]; model: string };
type OcrState =
  | { status: "idle" }
  | { status: "reading" }
  | { status: "done"; result: SlipReadResult; filled: number }
  | { status: "error"; message: string };

/** Phone photos are often 4–8 MB: send Gemini a ≤2000px JPEG (faster, fewer
 *  tokens). The original photo is still the one saved with the weighment. */
async function shrinkForOcr(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 3_000_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    return blob ? new File([blob], "slip.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** Slip date/time ("2026-11-28T10:42", or a date only) → datetime-local value.
 *  A date without a time keeps the time already in the form. */
const slipDateTime = (value: string | null, current: string): string | null => {
  const m = value?.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (!m) return null;
  return `${m[1]}T${m[2] ?? (current.slice(11, 16) || "00:00")}`;
};

const OCR_FILLED_CLASS = "border-teal-400 bg-teal-50 dark:bg-teal-950";

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <ValidatedField label={label}>
      <div className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-700 min-h-[38px] dark:bg-gray-900 dark:border-gray-700 dark:text-gray-200">
        {value || <span className="text-gray-400 italic">—</span>}
      </div>
    </ValidatedField>
  );
}

export default function TripWeighmentForm(props: DrawerFormProps = {}) {
  const { t } = useTranslation();
  const { encScheduleOperations, encTripWeighment } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encScheduleOperations, encTripWeighment);
  // Page (routed) or right-hand sheet (from the list): same form either way.
  const drawerForm = useDrawerForm(props, LIST_PATH);
  const { routeState, id, isEdit } = drawerForm;

  const { companyUniqueId, projectId, projects, companies, isSuperAdmin, setProjectId, onCompanyChange } =
    useCompanyProjectSelection({
      isEdit: false,
      initialCompanyId: routeState?.companyUniqueId,
      initialProjectId: routeState?.projectId,
    });

  const [tripDate, setTripDate] = useState(todayIso());
  const [tripId, setTripId] = useState("");
  const [tripOptions, setTripOptions] = useState<SelectOption[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(false);

  const [state, setState] = useState<TripWeighingState | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  // Inline markers for the checks in handleSubmit (the same messages also
  // show as a toast); submitAttempts re-shakes an unchanged error.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  /* ── edit: the weighment being edited ── */
  const [record, setRecord] = useState<TripWeighmentRecord | null>(null);
  // Not the trip's latest: only the slip details can change.
  const detailsOnly = isEdit && !!record && !record.is_latest;

  /* ── weighbridge slip photo, previewed small under the field ── */
  const [slipImage, setSlipImage] = useState<File | null>(null);
  const slipPreviewUrl = useMemo(() => (slipImage ? URL.createObjectURL(slipImage) : null), [slipImage]);
  useEffect(() => () => {
    if (slipPreviewUrl) URL.revokeObjectURL(slipPreviewUrl);
  }, [slipPreviewUrl]);

  /* ── slip OCR: fields it filled are highlighted until edited ── */
  const [ocr, setOcr] = useState<OcrState>({ status: "idle" });
  const [ocrFilled, setOcrFilled] = useState<Set<keyof FormState>>(new Set());
  const ocrRequest = useRef(0); // ignore a reply for a photo that was since replaced

  const scopeParams = useMemo(() => {
    const p: Record<string, string> = {};
    if (companyUniqueId) p.company_id = companyUniqueId;
    if (projectId) p.project_id = projectId;
    return p;
  }, [companyUniqueId, projectId]);

  /* ── edit: load the weighment and fill the form ── */
  useEffect(() => {
    if (!id) return;
    (tripWeighmentApi.read(id, { params: scopeParams }) as Promise<TripWeighmentRecord>)
      .then((r) => {
        setRecord(r);
        if (r.trip_date) setTripDate(r.trip_date);
        setTripId(r.trip_assignment_id);
        const fromTicket = r.gross_weight_kg != null && r.tare_weight_kg != null;
        setForm({
          weighment_type: r.weighment_type,
          weighbridge_name: r.weighbridge_name ?? "",
          ticket_no: r.ticket_no ?? "",
          weighed_at: toLocalInput(r.weighed_at),
          gross_weight_kg: numText(r.gross_weight_kg),
          tare_weight_kg: numText(r.tare_weight_kg),
          net_weight_kg: fromTicket ? "" : numText(r.net_weight_kg),
          is_cumulative: r.is_cumulative,
          remarks: r.remarks ?? "",
        });
      })
      .catch((err) => Swal.fire(t("common.error"), extractError(err), "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /* ── trips on the chosen date ── */
  useEffect(() => {
    if (!isEdit) setTripId("");
    if (!companyUniqueId || !projectId || !tripDate) {
      setTripOptions([]);
      return;
    }
    setLoadingTrips(true);
    (dailyTripAssignmentApi.readAll({ params: { ...scopeParams, trip_date: tripDate } }) as Promise<unknown>)
      .then((res) => {
        setTripOptions(
          normalizeList<TripRow>(res)
            .filter((a) => a.status !== "Cancelled")
            .map((a) => ({
              value: String(a.unique_id ?? ""),
              label: [
                a.unique_id,
                a.trip_plan?.display_code,
                a.vehicle?.vehicle_no,
                a.status ? `[${a.status}]` : "",
              ]
                .filter(Boolean)
                .join(" — "),
            }))
            .filter((o: SelectOption) => o.value),
        );
      })
      .catch(() => setTripOptions([]))
      .finally(() => setLoadingTrips(false));
  }, [companyUniqueId, projectId, tripDate, scopeParams, isEdit]);

  /* ── weighing state of the chosen trip ── */
  const loadState = (id: string) => {
    if (!id) {
      setState(null);
      setSelected(new Set());
      return;
    }
    setLoadingState(true);
    api
      .get<TripWeighingState>("/schedule-operations/trip-weighments/trip-state/", {
        // Editing: the trip as if this weighment did not exist.
        params: { ...scopeParams, trip_assignment_id: id, ...(record ? { exclude_weighment_id: record.unique_id } : {}) },
      })
      .then(({ data }) => {
        setState(data);
        if (record) {
          // Editing: keep the saved values; tick the bins it covered.
          setSelected(
            new Set(record.allocations.filter((a) => !a.kept_existing_weight).map((a) => a.trip_collection_point_id)),
          );
          return;
        }
        setSelected(new Set(data.pending_bins.map((b) => b.trip_collection_point_id)));
        // Autofill the tare from the trip's vehicle (still editable).
        setForm((prev) => ({
          ...prev,
          is_cumulative: true,
          tare_weight_kg: data.tare_weight_kg != null ? String(Number(data.tare_weight_kg)) : "",
        }));
      })
      .catch((err) => {
        setState(null);
        Swal.fire(t("common.error"), extractError(err), "error");
      })
      .finally(() => setLoadingState(false));
  };

  useEffect(() => {
    loadState(tripId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  const setField = <K extends keyof FormState>(key: K, val: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setOcrFilled((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };
  const ocrClass = (key: keyof FormState) => (ocrFilled.has(key) ? OCR_FILLED_CLASS : undefined);

  /** Read the chosen slip photo and fill the form from it. */
  const readSlip = async (file: File) => {
    const requestId = ++ocrRequest.current;
    setOcr({ status: "reading" });
    setOcrFilled(new Set());
    try {
      const payload = new FormData();
      payload.append("slip_image", await shrinkForOcr(file));
      if (tripId) payload.append("trip_assignment_id", tripId);
      const { data } = await api.post<SlipReadResult>("/schedule-operations/trip-weighments/read-slip/", payload, {
        // weighment_id: from the edit form, so "edit" permission is enough.
        params: record ? { ...scopeParams, weighment_id: record.unique_id } : scopeParams,
        timeout: 120_000, // tries fallback models when Gemini is busy
        // The api client defaults to JSON, which drops the file. Unset it so
        // axios sends multipart/form-data with its boundary (see crudHelpers).
        headers: { "Content-Type": undefined },
      });
      if (requestId !== ocrRequest.current) return;

      const s = data.data;
      const updates: Partial<FormState> = {};
      const text = (v: string | null) => (v && v.trim() ? v.trim() : null);
      const num = (v: number | null) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? String(Number(v)) : null);

      const name = text(s.weighbridge_name);
      const ticket = text(s.ticket_no);
      if (name) updates.weighbridge_name = name;
      if (ticket) updates.ticket_no = ticket;
      // Weights and time are locked on an earlier weighment (details only).
      if (!detailsOnly) {
        const when = slipDateTime(s.weighed_at, form.weighed_at);
        const g = num(s.gross_weight_kg);
        const tw = num(s.tare_weight_kg);
        const n = num(s.net_weight_kg);
        if (when) updates.weighed_at = when;
        if (g) updates.gross_weight_kg = g;
        // No tare on the slip: keep the vehicle's tare already in the form.
        if (tw) updates.tare_weight_kg = tw;
        if (n) updates.net_weight_kg = n;
        // Slip shows only the net weight: clear gross so the net is used as is.
        if (!g && n) updates.gross_weight_kg = "";
      }
      const filledKeys = (Object.keys(updates) as (keyof FormState)[]).filter((k) => updates[k] !== "");
      setForm((prev) => ({ ...prev, ...updates }));
      setOcrFilled(new Set(filledKeys));
      setOcr({ status: "done", result: data, filled: filledKeys.length });
    } catch (err) {
      if (requestId !== ocrRequest.current) return;
      const timedOut = (err as { code?: string })?.code === "ECONNABORTED";
      setOcr({
        status: "error",
        message: timedOut ? "Reading the slip took too long. Try again or enter the details manually." : extractError(err),
      });
    }
  };

  const onSlipChosen = (file: File | null) => {
    setSlipImage(file);
    if (file) void readSlip(file);
    else {
      ocrRequest.current++;
      setOcr({ status: "idle" });
      setOcrFilled(new Set());
    }
  };

  /* ── live calculation (the server repeats it authoritatively) ── */
  const isPlant = form.weighment_type === "PLANT";
  const gross = toNum(form.gross_weight_kg);
  const tare = toNum(form.tare_weight_kg);
  const netFromTicket = gross !== null && tare !== null;
  const net = netFromTicket ? gross! - tare! : toNum(form.net_weight_kg);
  const hasPrevious = (state?.weighment_count ?? 0) > 0;
  const previousNet = hasPrevious && form.is_cumulative ? Number(state?.previous_net_weight_kg ?? 0) : 0;
  // Bins that already have a weight and were in the vehicle when weighed
  // (collected at/before the weighing time; all of them at the plant):
  // subtracted from the reading, never re-split. Mirrors the server.
  const weighedAtMs = form.weighed_at ? new Date(form.weighed_at).getTime() : Date.now();
  const keptBins = (state?.bins_with_weight ?? []).filter(
    (b) => isPlant || !b.collected_at || new Date(b.collected_at).getTime() <= weighedAtMs,
  );
  const existingWeight = keptBins.reduce((sum, b) => sum + Number(b.current_weight_kg ?? 0), 0);
  const allocated =
    net !== null && Number.isFinite(net) ? Math.round((net - previousNet - existingWeight) * 100) / 100 : null;

  const pending = state?.pending_bins ?? [];
  const coveredBins = isPlant ? pending : pending.filter((b) => selected.has(b.trip_collection_point_id));
  const shares = allocated !== null && allocated > 0 ? splitEqually(allocated, coveredBins.length) : [];
  const shareFor = new Map(coveredBins.map((b, i) => [b.trip_collection_point_id, shares[i]]));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = pending.length > 0 && pending.every((b) => selected.has(b.trip_collection_point_id));

  /* ── submit ── */
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const fail = (msg: string) => Swal.fire(t("common.error"), msg, "error");
    const failOn = (key: string, msg: string) => {
      setFieldErrors({ [key]: msg });
      setSubmitAttempts((count) => count + 1);
      return fail(msg);
    };
    setFieldErrors({});

    if (detailsOnly && record) {
      setSaving(true);
      try {
        const payload = new FormData();
        payload.append("details_only", "true");
        payload.append("weighbridge_name", form.weighbridge_name.trim());
        payload.append("ticket_no", form.ticket_no.trim());
        payload.append("remarks", form.remarks.trim());
        if (slipImage) payload.append("slip_image", slipImage);
        await tripWeighmentApi.uploadUpdate(record.unique_id, payload, { params: scopeParams });
        await Swal.fire({ title: t("common.success"), text: "Weighment details updated.", icon: "success", timer: 1500, showConfirmButton: false });
        drawerForm.finish({ companyUniqueId, projectId });
      } catch (err) {
        fail(extractError(err));
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!isEdit && (!companyUniqueId || !projectId)) return failOn("project", "Please select a company and project.");
    if (!tripId || !state) return failOn("trip", "Select the trip that was weighed.");
    if (state.has_plant_weighment) return failOn("trip", "This trip is already weighed at the plant.");
    if (netFromTicket && gross! <= tare!) return failOn("gross_weight_kg", "Gross weight must be more than the tare weight.");
    if (net === null || !(net > 0)) return failOn("net_weight_kg", "Enter gross and tare weight, or the net weight.");
    if (allocated === null || allocated <= 0)
      return failOn(
        "net_weight_kg",
        `Net weight must be more than ${[
          previousNet ? `the previous weighment's ${kg(previousNet)}` : "",
          existingWeight ? `${kg(existingWeight)} of bins that already have a weight` : "",
        ]
          .filter(Boolean)
          .join(" + ")}.` +
          (previousNet ? " If the vehicle was unloaded since then, untick 'Vehicle still carries the previous load'." : ""),
      );
    if (coveredBins.length === 0) return failOn("bins", "Select at least one collected bin for this weighment.");

    setSaving(true);
    try {
      // Multipart, so the slip photo goes with the entry.
      const payload = new FormData();
      const put = (key: string, value: string | number | null | undefined) => {
        if (value !== null && value !== undefined && value !== "") payload.append(key, String(value));
      };
      if (!isEdit) put("trip_assignment_id", tripId);
      put("weighment_type", form.weighment_type);
      // Sent even when blank on an edit, so a cleared field is saved as cleared.
      payload.append("weighbridge_name", form.weighbridge_name.trim());
      payload.append("ticket_no", form.ticket_no.trim());
      put("weighed_at", form.weighed_at ? new Date(form.weighed_at).toISOString() : null);
      put("gross_weight_kg", gross);
      put("tare_weight_kg", tare);
      put("net_weight_kg", net);
      put("is_cumulative", form.is_cumulative ? "true" : "false");
      coveredBins.forEach((b) => payload.append("trip_collection_point_ids", b.trip_collection_point_id));
      payload.append("remarks", form.remarks.trim());
      if (slipImage) payload.append("slip_image", slipImage);
      if (isEdit && record) await tripWeighmentApi.uploadUpdate(record.unique_id, payload, { params: scopeParams });
      else await tripWeighmentApi.upload(payload, { params: scopeParams });
      await Swal.fire({
        title: t("common.success"),
        text: `${kg(allocated)} split over ${coveredBins.length} bin(s).`,
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
      drawerForm.finish({ companyUniqueId, projectId });
    } catch (err) {
      fail(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  const blocked = !!state?.has_plant_weighment;

  const autoTare = state?.tare_weight_kg != null ? String(Number(state.tare_weight_kg)) : "";
  const tareHint = !state?.tare_source
    ? "No tare saved for this vehicle. Add it in Vehicle Creation to autofill next time."
    : form.tare_weight_kg !== autoTare
      ? `Changed from ${kg(autoTare)} (${state.tare_source === "vehicle" ? "vehicle master" : "last weighment"}).`
      : state.tare_source === "vehicle"
        ? "Filled from the vehicle master."
        : "Filled from this vehicle's last weighment (not set in the vehicle master).";

  const err = (key: string) => fieldErrors[key] || undefined;
  const submitDisabled = saving || (detailsOnly ? !record : !state || blocked || pending.length === 0);
  const backToList = () => drawerForm.cancel();

  const title = isEdit
    ? `${t("admin.trip_weighment.edit_title", "Edit Weighment")} ${record?.unique_id ?? ""}`
    : t("admin.trip_weighment.entry_title", "Weighbridge Weighment Entry");
  const subtitle = isEdit
    ? t("admin.trip_weighment.edit_subtitle", "Saving re-splits the weight over the bins with the new values.")
    : t(
        "admin.trip_weighment.entry_subtitle",
        "Enter the weighbridge reading for a trip. The weight is split equally over the secondary bins it covers.",
      );

  const formBody = (
      <form onSubmit={handleSubmit} noValidate className="space-y-3 sm:space-y-4">
        {!drawerForm.isDrawer && (
          <PageHeader
          className="sm:mb-4"
          title={
            isEdit
              ? `${t("admin.trip_weighment.edit_title", "Edit Weighment")} ${record?.unique_id ?? ""}`
              : t("admin.trip_weighment.entry_title", "Weighbridge Weighment Entry")
          }
          subtitle={
            isEdit
              ? t("admin.trip_weighment.edit_subtitle", "Saving re-splits the weight over the bins with the new values.")
              : t(
                  "admin.trip_weighment.entry_subtitle",
                  "Enter the weighbridge reading for a trip. The weight is split equally over the secondary bins it covers.",
                )
          }
          actions={
            <Button type="button" variant="outline" onClick={backToList} className="rounded-lg">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              {t("admin.trip_weighment.back_to_list", "Back to List")}
            </Button>
          }
        />

        )}

        <FormSection
          index={1}
          title={t("admin.trip_weighment.section_trip", "Trip")}
          description={t("admin.trip_weighment.section_trip_desc", "The project, date and trip that was weighed.")}
          columns={2}
          hasError={Boolean(fieldErrors.project || fieldErrors.trip)}
        >
            {isSuperAdmin && (
              <ValidatedField label="Company" required>
                <Select options={companies} value={companyUniqueId || ""} onChange={(v) => onCompanyChange(v)} placeholder="Select company" disabled={isEdit} />
              </ValidatedField>
            )}
            <ValidatedField label="Project" required error={err("project")} shakeSignal={submitAttempts}>
              <Select
                options={projects}
                value={projectId || ""}
                onChange={(v) => setProjectId(v)}
                placeholder="Select project"
                disabled={isEdit || (!companyUniqueId && !isSuperAdmin) || projects.length === 0}
              />
            </ValidatedField>
            <ValidatedField label="Trip Date" required>
              <Input type="date" value={tripDate} max={todayIso()} onChange={(e) => setTripDate(e.target.value)} disabled={isEdit} />
            </ValidatedField>
            <ValidatedField label="Trip" required error={err("trip")} shakeSignal={submitAttempts}>
              <Select
                options={tripOptions}
                value={tripId}
                onChange={(v) => setTripId(v)}
                placeholder={
                  loadingTrips ? "Loading trips…" : tripOptions.length === 0 && projectId ? "No trips on this date" : "Select trip"
                }
                disabled={isEdit || loadingTrips || !companyUniqueId || !projectId}
              />
            </ValidatedField>
            {state && (
              <>
                <InfoRow label="Vehicle" value={state.vehicle_no ?? ""} />
                <InfoRow label="Trip Status" value={state.trip_status} />
                <InfoRow label="Waste Type" value={state.waste_types.join(", ")} />
                <InfoRow
                  label="Previous Weighment on this Trip"
                  value={
                    hasPrevious
                      ? `${kg(state.previous_net_weight_kg)} net at ${new Date(state.previous_weighed_at!).toLocaleString()}`
                      : "None — this is the first weighment"
                  }
                />
                <InfoRow
                  label="Secondary Bins"
                  value={`${state.weighed_bin_count} weighed · ${pending.length} waiting for weight`}
                />
              </>
            )}
          {detailsOnly && (
            <p className="sm:col-span-full rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
              This is not the trip's latest weighment — later weighments subtracted its weight, so only the weighbridge
              name, ticket no., remarks and slip photo can be changed here. To change the weight, edit or delete the later
              weighments first.
            </p>
          )}
          {blocked && (
            <p className="sm:col-span-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              This trip is already weighed at the plant. Delete that weighment from the list first if it needs correcting.
            </p>
          )}
        </FormSection>

        {state && !blocked && (
          <FormSection
            index={2}
            title={t("admin.trip_weighment.section_reading", "Weighbridge Reading")}
            description={t(
              "admin.trip_weighment.section_reading_desc",
              "Slip photo, where it was weighed, and the gross/tare or net weight.",
            )}
            columns={2}
            hasError={Boolean(fieldErrors.gross_weight_kg || fieldErrors.net_weight_kg)}
          >
              <ValidatedField label="Weighbridge Slip Photo" full>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto]">
                  <div>
                    <Input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      onChange={(e) => onSlipChosen(e.target.files?.[0] ?? null)}
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      Upload the slip first: the details below are read from it automatically (JPEG, PNG or WebP, up to
                      10 MB).
                      {record?.slip_image_url && !slipImage ? " Choosing a new photo replaces the saved one." : ""}
                    </p>

                    {ocr.status === "reading" && (
                      <div className="mt-2 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                        Reading the slip… the details will fill in automatically.
                      </div>
                    )}
                    {ocr.status === "done" && (
                      <div className="mt-2 space-y-1">
                        <div
                          className={`rounded-lg border px-3 py-2 text-sm ${
                            ocr.filled > 0
                              ? "border-teal-200 bg-teal-50 text-teal-900 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-100"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                        >
                          {ocr.filled > 0
                            ? `Filled ${ocr.filled} field(s) from the slip (highlighted). Check them against the slip before saving.`
                            : "Nothing could be read from this photo. Enter the details manually or try a clearer photo."}
                          <span className="ml-1 text-xs opacity-70">
                            Confidence {Math.round((ocr.result.data.confidence ?? 0) * 100)}%
                            {ocr.result.data.vehicle_no ? ` · Slip vehicle ${ocr.result.data.vehicle_no}` : ""}
                          </span>
                        </div>
                        {[...ocr.result.warnings, ...(ocr.result.data.notes ? [ocr.result.data.notes] : [])].map((w) => (
                          <div key={w} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                            ⚠ {w}
                          </div>
                        ))}
                      </div>
                    )}
                    {ocr.status === "error" && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                        <span>Could not read the slip: {ocr.message}</span>
                        {slipImage && (
                          <button
                            type="button"
                            onClick={() => void readSlip(slipImage)}
                            className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium hover:bg-red-100"
                          >
                            Try again
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div>
                    <EvidenceImagePreview url={slipPreviewUrl ?? record?.slip_image_url ?? null} label="Weighbridge slip" />
                  </div>
                </div>
              </ValidatedField>

              <ValidatedField label="Where was it weighed?" required full>
                <div role="radiogroup" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(Object.keys(WEIGHMENT_TYPE_LABELS) as WeighmentType[]).map((type) => (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={form.weighment_type === type}
                      onClick={() => setField("weighment_type", type)}
                      disabled={detailsOnly}
                      className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                        form.weighment_type === type
                          ? "border-green-600 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100"
                          : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                      }`}
                    >
                      <span className="font-semibold">{WEIGHMENT_TYPE_LABELS[type]}</span>
                      <span className="block text-xs text-gray-500 mt-0.5">
                        {type === "INTERMEDIATE"
                          ? "On the way, after some collection points. Pick the bins it covers."
                          : "At the plant. Covers every bin still waiting for weight; ends weighing for this trip."}
                      </span>
                    </button>
                  ))}
                </div>
              </ValidatedField>

              <ValidatedField label="Weighbridge Name">
                <Input
                  value={form.weighbridge_name}
                  onChange={(e) => setField("weighbridge_name", e.target.value)}
                  className={ocrClass("weighbridge_name")}
                  placeholder={isPlant ? "e.g. Plant weighbridge" : "e.g. Sri Murugan Weighbridge"}
                />
              </ValidatedField>
              <ValidatedField label="Ticket No.">
                <Input className={ocrClass("ticket_no")} value={form.ticket_no} onChange={(e) => setField("ticket_no", e.target.value)} placeholder="From the weighbridge slip" />
              </ValidatedField>
              <ValidatedField label="Weighed At" required>
                <Input className={ocrClass("weighed_at")} type="datetime-local" value={form.weighed_at} onChange={(e) => setField("weighed_at", e.target.value)} disabled={detailsOnly} />
              </ValidatedField>
              <ValidatedField label="Gross Weight (kg)" error={err("gross_weight_kg")} shakeSignal={submitAttempts}>
                <Input className={ocrClass("gross_weight_kg")} type="number" min="0" step="0.01" value={form.gross_weight_kg} onChange={(e) => setField("gross_weight_kg", e.target.value)} placeholder="Vehicle + waste" disabled={detailsOnly} />
              </ValidatedField>
              <ValidatedField label="Tare Weight (kg)" hint={!isEdit ? tareHint : undefined}>
                <Input className={ocrClass("tare_weight_kg")} type="number" min="0" step="0.01" value={form.tare_weight_kg} onChange={(e) => setField("tare_weight_kg", e.target.value)} placeholder="Empty vehicle" disabled={detailsOnly} />
              </ValidatedField>
              <ValidatedField
                label="Net Weight (kg)"
                required
                error={err("net_weight_kg")}
                shakeSignal={submitAttempts}
                hint={netFromTicket ? "Worked out as gross − tare." : "Enter it directly if the slip shows only the net weight."}
              >
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={netFromTicket ? String(Math.round((gross! - tare!) * 100) / 100) : form.net_weight_kg}
                  onChange={(e) => setField("net_weight_kg", e.target.value)}
                  disabled={detailsOnly || netFromTicket}
                  className={!netFromTicket ? ocrClass("net_weight_kg") : undefined}
                  placeholder="Or enter gross and tare"
                />
              </ValidatedField>
              {hasPrevious && (
                <ValidatedField>
                <div className="flex items-start gap-2 sm:pt-6">
                  <input
                    id="is_cumulative"
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    checked={form.is_cumulative}
                    onChange={(e) => setField("is_cumulative", e.target.checked)}
                    disabled={detailsOnly}
                  />
                  <label htmlFor="is_cumulative" className="text-sm text-gray-700 dark:text-gray-300">
                    Vehicle still carries the previous load
                    <span className="block text-xs text-gray-500">
                      Subtracts the previous weighment's {kg(state.previous_net_weight_kg)}. Untick only if the vehicle was emptied since.
                    </span>
                  </label>
                </div>
                </ValidatedField>
              )}
              <ValidatedField label="Remarks" full>
                <textarea
                  rows={2}
                  value={form.remarks}
                  onChange={(e) => setField("remarks", e.target.value)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-400 resize-none dark:bg-gray-900 dark:border-gray-700"
                />
              </ValidatedField>
          </FormSection>
        )}

        {detailsOnly && record && (
          <FormSection
            index={3}
            title={t("admin.trip_weighment.section_bins", "Secondary Bins in this Weighment")}
            description={t("admin.trip_weighment.section_bins_saved_desc", "How the saved weight was split over the bins.")}
            columns={1}
          >
            <ValidatedField>
            <p className="mb-3 text-sm text-gray-700 dark:text-gray-300">
              <strong>{kg(record.allocated_weight_kg)}</strong> split over <strong>{record.bin_count}</strong> bin(s)
              {Number(record.per_bin_weight_kg) > 0 && <> — {kg(record.per_bin_weight_kg)} each</>}
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-gray-500 dark:border-gray-700">
                  <th className="py-2 pr-2">Collection Point</th>
                  <th className="py-2 pr-2">Bin</th>
                  <th className="py-2 pr-2">Waste Type</th>
                  <th className="py-2 text-right">Weight</th>
                </tr>
              </thead>
              <tbody>
                {record.allocations.map((a) => (
                  <tr key={a.trip_collection_point_id} className="border-b border-gray-100 dark:border-gray-800">
                    <td className="py-2 pr-2">{a.collection_point_name ?? a.collection_point_id ?? "—"}</td>
                    <td className="py-2 pr-2">{a.bin_name ?? a.bin_id ?? "—"}</td>
                    <td className="py-2 pr-2">{a.waste_type_name ?? "—"}</td>
                    <td className="py-2 text-right font-semibold">
                      {kg(a.allocated_weight_kg)}
                      {a.kept_existing_weight && <span className="block text-xs font-normal text-gray-400">own weight, subtracted</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </ValidatedField>
          </FormSection>
        )}

        {state && !blocked && !detailsOnly && (
          <FormSection
            index={3}
            title={t("admin.trip_weighment.section_bins", "Secondary Bins in this Weighment")}
            description={t(
              "admin.trip_weighment.section_bins_desc",
              "Tick the collected bins this reading covers; the weight is split equally over them.",
            )}
            columns={1}
            hasError={Boolean(fieldErrors.bins)}
          >
            <ValidatedField error={err("bins")} shakeSignal={submitAttempts}>
            {pending.length === 0 ? (
              <p className="text-sm text-gray-500">
                {loadingState ? "Loading…" : "No collected secondary bins are waiting for weight on this trip."}
              </p>
            ) : (
              <>
                {keptBins.length > 0 && (
                  <p className="mb-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">
                    {keptBins.length} bin(s) already have a weight ({kg(existingWeight)}):{" "}
                    {keptBins
                      .map((b) => `${b.bin_name ?? b.bin_id}${b.waste_type_name ? ` (${b.waste_type_name})` : ""} ${kg(b.current_weight_kg)}`)
                      .join(", ")}. They
                    are in the vehicle, so their weight is subtracted from this reading and kept as it is.
                  </p>
                )}
                <div className="mb-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-900">
                    <span className="text-gray-500">
                      Net now − previous{existingWeight ? " − bins already weighed" : ""}
                    </span>
                    <div className="font-semibold text-gray-800 dark:text-gray-100">
                      {net !== null
                        ? `${kg(net)} − ${kg(previousNet)}${existingWeight ? ` − ${kg(existingWeight)}` : ""}`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-900">
                    <span className="text-gray-500">Weight for these bins</span>
                    <div className={`font-semibold ${allocated !== null && allocated <= 0 ? "text-red-600" : "text-gray-800 dark:text-gray-100"}`}>
                      {allocated !== null ? kg(allocated) : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-900">
                    <span className="text-gray-500">Per bin ({coveredBins.length} bins)</span>
                    <div className="font-semibold text-gray-800 dark:text-gray-100">{shares.length ? kg(shares[0]) : "—"}</div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 text-left text-gray-500 dark:border-gray-700">
                        <th className="py-2 pr-2 w-8">
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            aria-label="Select all bins"
                            checked={isPlant || allSelected}
                            disabled={isPlant}
                            onChange={() =>
                              setSelected(allSelected ? new Set() : new Set(pending.map((b) => b.trip_collection_point_id)))
                            }
                          />
                        </th>
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 pr-2">Collection Point</th>
                        <th className="py-2 pr-2">Bin</th>
                        <th className="py-2 pr-2">Waste Type</th>
                        <th className="py-2 pr-2">Collected At</th>
                        <th className="py-2 text-right">New Weight</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pending.map((b) => {
                        const on = isPlant || selected.has(b.trip_collection_point_id);
                        const share = shareFor.get(b.trip_collection_point_id);
                        return (
                          <tr key={b.trip_collection_point_id} className="border-b border-gray-100 dark:border-gray-800">
                            <td className="py-2 pr-2">
                              <input
                                type="checkbox"
                                className="h-4 w-4"
                                aria-label={`Include ${b.bin_name ?? b.bin_id}`}
                                checked={on}
                                disabled={isPlant}
                                onChange={() => toggle(b.trip_collection_point_id)}
                              />
                            </td>
                            <td className="py-2 pr-2 text-gray-500">{b.sequence}</td>
                            <td className="py-2 pr-2">{b.collection_point_name ?? b.collection_point_id ?? "—"}</td>
                            <td className="py-2 pr-2">{b.bin_name ?? b.bin_id ?? "—"}</td>
                            <td className="py-2 pr-2">{b.waste_type_name ?? "—"}</td>
                            <td className="py-2 pr-2 text-gray-500">
                              {b.collected_at ? new Date(b.collected_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                            </td>
                            <td className="py-2 text-right font-semibold">{on && share !== undefined ? kg(share) : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            </ValidatedField>
          </FormSection>
        )}

        {/* Sticky on phones so Save is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-3 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-3 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:pb-8 dark:border-white/10 dark:bg-gray-950/95 sm:dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          <Button type="button" variant="outline" onClick={backToList} className="rounded-lg">
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={submitDisabled} className="rounded-lg">
            {saving ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
            ) : (
              <Check className="h-4 w-4" aria-hidden />
            )}
            {saving ? "Saving…" : isEdit ? "Save Changes" : "Save Weighment"}
          </Button>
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
        title={title}
        description={subtitle}
        width="full"
      >
        {formBody}
      </FormDrawer>
    );
  }

  return <div className="p-3 sm:p-4">{formBody}</div>;
}
