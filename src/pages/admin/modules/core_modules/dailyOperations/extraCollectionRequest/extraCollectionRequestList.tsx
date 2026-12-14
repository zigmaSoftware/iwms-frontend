/**
 * Extra collection requests: a crew finished its trip with room to spare and
 * asked for nearby work. The supervisor reviews the pending stops on OTHER
 * crews' trips near the vehicle and either
 *   - Assigns some: they move onto the requesting crew's running trip and
 *     leave the other crew's trip (both crews are notified), or
 *   - Not assigned: the requesting crew is told to go to the plant for
 *     weighment.
 * Backend: app/services/extra_collection_service.py.
 */
import type {
  ExtraCollectionStatus,
  NearbyStop,
  NearbyStopsResponse,
  TripExtraCollectionRecord,
} from "./types";
import { EXTRA_COLLECTION_STATUSES } from "./types";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import { Column } from "primereact/column";
import { Button } from "primereact/button";
import { InputTextarea } from "primereact/inputtextarea";
import { Dialog } from "primereact/dialog";
import type { DataTablePageEvent } from "primereact/datatable";
import { Hourglass, MapPin, PackagePlus, Truck } from "lucide-react";

import { api } from "@/api";
import { extraCollectionRequestApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { StackCell } from "@/components/common/TableCells";
import { FilterSection } from "@/components/common/ListToolbar";
import { FormSelect } from "@/components/common/FormSelect";
import {
  AddButton,
  ExpandableDataTable,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  type DetailField,
  type StatusBadgeTone,
} from "@/components/common/kit";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useScreenAccess } from "@/contexts/screenPermission";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useFocusRecord } from "@/hooks/useFocusRecord";
import { FocusRecordBanner } from "@/components/common/FocusRecordBanner";

// "Raise Extra Collection Request" opens in a slide-over; loaded on first open.
const ExtraCollectionRequestForm = lazy(() => import("./extraCollectionRequestForm"));

const BASE = "/schedule-operations/extra-collection-requests";

const STATUS_TONES: Record<ExtraCollectionStatus, StatusBadgeTone> = {
  Pending: "warning",
  Assigned: "success",
  "Not Assigned": "danger",
  Expired: "neutral",
  Cancelled: "neutral",
};

const RADIUS_OPTIONS = [1, 2, 5, 10, 20].map((km) => ({ value: String(km), label: `${km} km` }));

type ApiError = { response?: { status?: number; data?: unknown } };

const extractError = (error: unknown): string => {
  const data = (error as ApiError)?.response?.data;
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

const toRecordList = (value: unknown): TripExtraCollectionRecord[] => {
  if (Array.isArray(value)) return value as TripExtraCollectionRecord[];
  const results = (value as { results?: unknown } | null)?.results;
  return Array.isArray(results) ? (results as TripExtraCollectionRecord[]) : [];
};

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

const isOverdue = (row: TripExtraCollectionRecord, now: number) =>
  row.status === "Pending" && Boolean(row.expires_at) && new Date(row.expires_at as string).getTime() <= now;

const windowLabel = (row: TripExtraCollectionRecord, now: number) => {
  if (row.status !== "Pending" || !row.expires_at) return null;
  if (isOverdue(row, now)) return "Expired";
  const minutes = Math.ceil((new Date(row.expires_at).getTime() - now) / 60000);
  return `Expires in ${minutes} min`;
};

/* ── Review dialog: nearby stops + Assign / Not assigned ────────── */
function ReviewDialog({
  row,
  onClose,
  onDecided,
}: {
  row: TripExtraCollectionRecord;
  onClose: () => void;
  onDecided: (message: string) => void;
}) {
  const [radius, setRadius] = useState("5");
  const [manual, setManual] = useState(false);
  const [area, setArea] = useState('');
  const [ward, setWard] = useState('');
  const [search, setSearch] = useState('');
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedDetails, setSelectedDetails] = useState<Record<string, NearbyStop>>({});
  const [reload, setReload] = useState(0);

  const [nearby, setNearby] = useState<NearbyStopsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState<"assign" | "decline" | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => { void api
      .get(`${BASE}/${row.unique_id}/${manual ? 'manual-stops' : 'nearby-stops'}/`, { params: manual
        ? { area, ward, term: search, page, show_unavailable: showUnavailable } : { radius_km: radius } })
      .then((response) => {
        if (cancelled) return;
        const data = (response?.data ?? response) as NearbyStopsResponse;
        setNearby(data);
        if (manual && area === '' && data.selected_area) setArea(data.selected_area);
        const blocked = new Set(data.stops.filter((s) => s.eligible === false || s.waste_type_match === false).map((s) => s.stop_id));
        setSelected((prev) => new Set([...prev].filter((id) => !blocked.has(id))));
      })
      .catch((err: unknown) => {
        if (!cancelled) Swal.fire("Error", extractError(err), "error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [row.unique_id, radius, manual, area, ward, search, page, showUnavailable, reload]);

  const stops = nearby?.stops ?? [];
  const toggle = (id: string) => {
    const detail = stops.find((s) => s.stop_id === id);
    if (detail) setSelectedDetails((previous) => ({...previous, [id]: detail}));
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < 50) next.add(id);
      return next;
    });
  };

  const chosen = [...selected].map((id) => selectedDetails[id]).filter(Boolean);
  const crewsLosing = new Set(chosen.map((s) => s.assignment_id).filter(Boolean));

  const decide = async (kind: "assign" | "decline") => {
    if (kind === 'assign') {
      const confirmation = await Swal.fire({
        title: `Assign ${selected.size} stops?`,
        text: chosen.map((s) => `${s.collection_point_name || ''} ${s.name}: ${s.assignment_id ? 'transfer from '+(s.vehicle_no || s.assignment_id) : 'new stop'}`).join('; ') + '. Affected crews will be notified. Load weight may be unknown.',
        showCancelButton: true, confirmButtonText: 'Assign',
      });
      if (!confirmation.isConfirmed) return;
    }
    setBusy(kind);
    try {
      if (kind === "assign") {
        await api.post(`${BASE}/${row.unique_id}/assign/`, {
          stop_ids: Array.from(selected),
          ...(remarks ? { remarks } : {}),
        });
        onDecided(`${selected.size} stop(s) assigned to ${row.vehicle_no ?? row.assignment_unique_id}.`);
      } else {
        await api.post(`${BASE}/${row.unique_id}/decline/`, remarks ? { remarks } : {});
        onDecided("The crew was told to go to the plant for weighment.");
      }
    } catch (err: unknown) {
      Swal.fire("Error", extractError(err), "error");
      setReload((n) => n + 1);
    } finally {
      setBusy(null);
    }
  };

  const footer = (
    <div className="flex flex-wrap justify-end gap-2 pt-2">
      <Button label="Cancel" className="p-button-text p-button-secondary" onClick={onClose} disabled={busy !== null} />
      <Button
        label="Not assigned (send for weighment)"
        icon="pi pi-times"
        className="p-button-danger p-button-outlined"
        loading={busy === "decline"}
        disabled={busy !== null}
        onClick={() => void decide("decline")}
      />
      <Button
        label={`Assign ${selected.size || ""} stop(s)`.replace("  ", " ")}
        icon="pi pi-check"
        className="p-button-success"
        loading={busy === "assign"}
        disabled={busy !== null || loading || !!nearby?.target_error || selected.size === 0}
        onClick={() => void decide("assign")}
      />
    </div>
  );

  const stopRow = (stop: NearbyStop) => (
    <label
      key={stop.stop_id}
      className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-white/5"
    >
      <input
        type="checkbox"
        disabled={busy !== null || stop.eligible === false || stop.waste_type_match === false}
        checked={selected.has(stop.stop_id)}
        onChange={() => toggle(stop.stop_id)}
        className="mt-0.5 h-4 w-4"
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-gray-800 dark:text-gray-100">{stop.name}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              stop.stop_type === "bin" ? "bg-gray-100 text-gray-500" : "bg-blue-50 text-blue-700"
            }`}
          >
            {stop.stop_type === "bin" ? "Bin" : "Household"}
          </span>
          {stop.waste_type_match === false && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              Different waste type
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
          {stop.eligible === false ? stop.unavailable_reason : stop.assignment_id
            ? `Transfer from ${stop.vehicle_no || stop.assignment_id}${stop.crew ? ' · '+stop.crew : ''} · ${stop.assignment_status}`
            : 'Unassigned · will be added to this trip'}
        </span>
      </span>
      <span className="shrink-0 text-xs font-semibold text-gray-600 dark:text-gray-300">
        {stop.distance_km != null ? `${stop.distance_km.toFixed(1)} km` : "—"}
      </span>
    </label>
  );

  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <div>
          <p className="text-lg font-bold text-gray-800">Extra collection request</p>
          <p className="mt-0.5 text-xs font-normal text-gray-400">{row.unique_id}</p>
        </div>
      }
      footer={footer}
      style={{ width: "640px", maxWidth: "95vw" }}
      modal
      draggable={false}
      resizable={false}
    >
      <div className="flex flex-col gap-4 pt-2">
        <div className="space-y-2 rounded-lg border border-gray-100 bg-gray-50 p-4 text-sm">
          {(
            [
              ["Trip", row.assignment_unique_id],
              ["Vehicle", row.vehicle_no ?? "-"],
              ["Requested by", row.requested_by_name ?? "-"],
              ["Spare capacity", row.spare_capacity_kg ? `${row.spare_capacity_kg} kg` : "Not given"],
              ["Note", row.note ?? "-"],
              ["Decision window", windowLabel(row, Date.now()) ?? "-"],
            ] as [string, ReactNode][]
          ).map(([label, value]) => (
            <div key={label} className="flex gap-2">
              <span className="w-32 shrink-0 text-gray-500">{label}</span>
              <span className="font-medium text-gray-800">{value}</span>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <Button label="Nearby" className={!manual ? '' : 'p-button-outlined'} disabled={busy !== null} onClick={() => { setManual(false); setSelected(new Set()); setSelectedDetails({}); setPage(1); }} />
          <Button label="Choose manually" className={manual ? '' : 'p-button-outlined'} disabled={busy !== null} onClick={() => { setManual(true); setSelected(new Set()); setSelectedDetails({}); setPage(1); }} />
        </div>
        {manual && <div className="space-y-3">
          <label className="block text-sm">PLB / Zone
            <select aria-label="PLB or Zone" className="w-full rounded border p-2" value={area} onChange={(e) => { setArea(e.target.value); setWard(''); setPage(1); }}>
              <option value="">Requester's area</option>
              <option value="all">All permitted areas</option>
              {nearby?.areas?.map((a) => <option key={a.id} value={a.id}>{a.kind} · {a.name}</option>)}
            </select>
          </label>
          {!!nearby?.wards?.length && <label className="block text-sm">Ward
            <select aria-label="Ward" className="w-full rounded border p-2" value={ward} onChange={(e) => {setWard(e.target.value); setPage(1);}}>
              <option value="">All wards</option>{nearby.wards.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>}
          <input aria-label="Search collection point or bin" placeholder="Search collection point or bin" className="w-full rounded border p-2" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showUnavailable} onChange={(e) => {setShowUnavailable(e.target.checked); setPage(1);}} />Show unavailable bins</label>
        </div>}
        {nearby?.target_error && <p className="text-sm text-red-700">{nearby.target_error}</p>}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-gray-700">
              {manual ? 'Collection points' : 'Nearby stops on other trips'} · {selected.size} selected (maximum 50)
            </p>
            {!manual && <div className="w-28">
              <FormSelect
                value={radius}
                onChange={(value) => setRadius(String(value || "5"))}
                options={RADIUS_OPTIONS}
                searchable={false}
                disabled={!nearby?.reference_point}
              />
            </div>}
          </div>
          <p className="mb-2 flex items-center gap-1 text-xs text-gray-500">
            <MapPin className="h-3.5 w-3.5" />
            {manual ? 'Choose bins to add or transfer. GPS is optional; load weight may be unknown.' : nearby?.reference_point
              ? nearby.reference_source === "request"
                ? "Distance from where the vehicle was when it asked."
                : "Distance from the crew's last collected stop."
              : "The vehicle's position is unknown, so every pending stop on other trips is listed."}
          </p>
          <div className="max-h-72 divide-y overflow-y-auto rounded-lg border border-gray-200">
            {loading && <div className="p-3 text-xs text-gray-400">{manual ? 'Finding collection points…' : 'Finding nearby stops…'}</div>}
            {!loading && stops.length === 0 && (
              <div className="p-3 text-xs text-gray-400">
                {manual ? 'No bins match these filters. Try another area or search, or show unavailable bins to see why.' : 'No pending stops on other trips within this distance. Widen the distance, or choose Not assigned to send the crew for weighment.'}
              </div>
            )}
            {!loading && (manual ? [...new Set(stops.map((s) => s.collection_point_id))].map((cpId) => {
              const bins = stops.filter((s) => s.collection_point_id === cpId);
              return <details key={cpId} className="p-2"><summary className="cursor-pointer font-medium">{bins[0]?.collection_point_name} · {bins.length} bins</summary>{bins.map(stopRow)}</details>;
            }) : stops.map(stopRow))}
          </div>
        </div>

        {manual && <div className="flex justify-between">
          <Button label="Previous" disabled={page === 1 || loading} onClick={() => setPage((p) => p - 1)} />
          <span>Page {page}</span><Button label="Next" disabled={!nearby?.has_next || loading} onClick={() => setPage((p) => p + 1)} />
        </div>}
        {selected.size > 0 && (
          <div className="rounded-lg border border-green-100 bg-green-50 p-3 text-xs text-green-800">
            {selected.size} stop(s) will be added to {row.vehicle_no ?? row.assignment_unique_id}'s running
            trip and removed from {crewsLosing.size} other crew trip(s). Both crews get a notification.
            <div className="mt-2 flex flex-wrap gap-1">
              {chosen.map((stop) => <button type="button" key={stop.stop_id} onClick={() => toggle(stop.stop_id)} className="rounded border border-green-300 bg-white px-2 py-1 text-left" aria-label={`Remove ${stop.name}`}>
                {stop.name} ×
              </button>)}
            </div>
          </div>
        )}

        <div>
          <p className="mb-1.5 text-sm font-medium text-gray-700">Remarks (optional, sent to the crew)</p>
          <InputTextarea
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            rows={2}
            className="w-full text-sm"
            autoResize
          />
        </div>
      </div>
    </Dialog>
  );
}

/* ── Page ───────────────────────────────────────────────────────── */
export default function ExtraCollectionRequestList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();

  const [rows, setRows] = useState<TripExtraCollectionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [totalRecords, setTotalRecords] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const [reviewTarget, setReviewTarget] = useState<TripExtraCollectionRecord | null>(null);
  const requestIdRef = useRef(0);
  // Raise form drawer; `key` bumps on every open so the form starts fresh.
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; key: number }>({ open: false, key: 0 });
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));

  const resetPage = () => setFirst(0);
  const companyProject = useCompanyProjectFilter(resetPage);
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;

  // Opened from a notification: show just that request.
  const { focusId, clearFocus } = useFocusRecord();
  const statusPart = useDraftFilter({
    empty: { status: "Pending" },
    chips: { status: { label: "Status" } },
    onAppliedChange: resetPage,
  });
  const statusFilter = statusPart.applied.status as ExtraCollectionStatus | "";

  const load = async () => {
    const requestId = ++requestIdRef.current;
    if ((isSuperAdmin && companies.length === 0) || (!companyUniqueId && !isSuperAdmin)) {
      setRows([]);
      setTotalRecords(0);
      return;
    }
    setLoading(true);
    try {
      const params: Record<string, string> = { ordering: "-created_at" };
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) params.project_id = projectId;
      if (focusId) {
        params.unique_id = focusId;
      } else {
        if (statusFilter) params.status = statusFilter;
        if (searchTerm.trim()) params.search = searchTerm.trim();
      }
      const response = await extraCollectionRequestApi.readAllwithPaginated(
        first / rowsPerPage + 1,
        rowsPerPage,
        { params },
      );
      if (requestId !== requestIdRef.current) return;
      const list = toRecordList(response);
      setRows(list);
      const count = (response as { count?: number })?.count;
      setTotalRecords(typeof count === "number" ? count : list.length);
    } catch {
      if (requestId === requestIdRef.current) Swal.fire(t("common.error"), t("common.load_failed"), "error");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyUniqueId, projectId, companies.length, isSuperAdmin, first, rowsPerPage, statusFilter, searchTerm, focusId]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(search);
    }, 400);
    return () => clearTimeout(timeout);
  }, [search]);

  // A crew is waiting on these — keep the Pending view fresh.
  useEffect(() => {
    const interval = window.setInterval(() => {
      setClock(Date.now());
      if (statusFilter === "Pending") void load();
    }, 30000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, first, rowsPerPage, companyUniqueId, projectId]);

  const openReview = async (row: TripExtraCollectionRecord) => {
    try {
      const fresh = (await extraCollectionRequestApi.read(row.unique_id)) as TripExtraCollectionRecord;
      if (fresh.status !== "Pending") {
        Swal.fire(t("common.error"), `This request is already ${fresh.status.toLowerCase()}.`, "error");
        void load();
        return;
      }
      setReviewTarget(fresh);
    } catch (err: unknown) {
      Swal.fire(t("common.error"), extractError(err), "error");
    }
  };

  const actionTemplate = (row: TripExtraCollectionRecord) => {
    const actions: ActionMenuItem[] = [];
    if (canEdit && row.status === "Pending" && !isOverdue(row, clock)) {
      actions.push({
        key: "review",
        label: "Review nearby stops",
        icon: <PackagePlus />,
        onClick: () => void openReview(row),
      });
    }
    return (
      <div className="flex justify-center">
        {actions.length > 0 ? <ActionMenu actions={actions} /> : <span className="text-gray-300">—</span>}
      </div>
    );
  };

  const statusField = (
    <FilterSection label={t("common.status")}>
      <FormSelect
        value={statusPart.draft.status}
        onChange={(value) => statusPart.setField("status", value)}
        options={EXTRA_COLLECTION_STATUSES.map((s) => ({ value: s, label: s }))}
        placeholder={t("common.all", "All")}
        searchable={false}
      />
    </FilterSection>
  );

  const detailFields: DetailField<TripExtraCollectionRecord>[] = useMemo(
    () => [
      { key: "trip_plan", label: "Trip plan", group: "Trip", value: (r) => r.trip_plan_code },
      { key: "trip_status", label: "Trip status", group: "Trip", value: (r) => r.assignment_status },
      { key: "requested_at", label: "Requested at", group: "Request", value: (r) => formatDateTime(r.created_at) },
      { key: "note", label: "Note", group: "Request", full: true, value: (r) => r.note },
      { key: "reviewed_by", label: "Reviewed by", group: "Decision", value: (r) => r.reviewed_by_name },
      { key: "reviewed_at", label: "Reviewed at", group: "Decision", value: (r) => formatDateTime(r.reviewed_at) },
      { key: "remarks", label: "Remarks", group: "Decision", full: true, value: (r) => r.review_remarks },
      {
        key: "moved",
        label: "Stops moved",
        group: "Decision",
        full: true,
        value: (r) =>
          r.assigned_stops?.length ? (
            <ul className="list-disc pl-4 text-xs">
              {r.assigned_stops.map((s) => (
                <li key={s.new_stop_id}>
                  {s.name} — from {s.source_vehicle_no ?? s.source_assignment_id}
                </li>
              ))}
            </ul>
          ) : null,
      },
    ],
    [],
  );

  const pendingOnPage = rows.filter((r) => r.status === "Pending").length;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.extra_collection_request.title", "Extra Collection Requests")}
        subtitle={t(
          "admin.extra_collection_request.subtitle",
          "Crews that finished their trip with space left, asking for nearby stops",
        )}
        actions={
          <Can action="add">
            <AddButton
              label="Raise Extra Collection Request"
              onClick={() => setFormDrawer((current) => ({ open: true, key: current.key + 1 }))}
            />
          </Can>
        }
      />

      <FocusRecordBanner recordId={focusId} onClear={clearFocus} />

      <StatGrid>
        <StatCard
          index={0}
          icon={Truck}
          tone="primary"
          label="Requests"
          value={totalRecords}
          loading={loading && totalRecords === 0}
          trend={statusFilter || t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={Hourglass}
          tone="amber"
          label="Waiting for a decision"
          value={pendingOnPage}
          loading={loading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={pendingOnPage > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<TripExtraCollectionRecord>
        value={rows}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        totalRecords={totalRecords}
        onPage={(event: DataTablePageEvent) => {
          setFirst(event.first);
          setRowsPerPage(event.rows);
        }}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={loading}
        header={<FilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search requests…" />}
        filterPanel={combineFilters(companyProject, { ...statusPart, field: statusField })}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage="No extra collection requests found."
        detailFields={detailFields}
        onRefresh={() => load()}
      >
        <Column
          header={t("common.s_no")}
          body={(_: TripExtraCollectionRecord, { rowIndex }: { rowIndex: number }) => rowIndex + 1}
          style={{ width: "4.5rem" }}
        />
        <Column
          header="Request"
          body={(r: TripExtraCollectionRecord) => (
            <StackCell
              primary={<span className="font-semibold">{r.unique_id}</span>}
              lines={[
                { label: "Trip", value: r.assignment_unique_id },
                { icon: "pi-calendar", value: r.trip_date },
                { icon: "pi-user", value: r.requested_by_name, title: "Requested by" },
              ]}
            />
          )}
        />
        <Column
          header="Vehicle & space"
          body={(r: TripExtraCollectionRecord) => (
            <StackCell
              lines={[
                { label: "Vehicle", value: r.vehicle_no },
                { label: "Spare", value: r.spare_capacity_kg ? `${r.spare_capacity_kg} kg` : null },
                r.status === "Assigned" && { label: "Assigned", value: `${r.assigned_stops?.length ?? 0} stop(s)` },
              ]}
            />
          )}
        />
        <Column
          header={t("common.status")}
          style={{ width: "11rem" }}
          body={(r: TripExtraCollectionRecord) => {
            const label = windowLabel(r, clock);
            return (
              <StackCell
                primary={
                  <StatusBadge tone={STATUS_TONES[r.status] ?? "neutral"} pulse={r.status === "Pending"}>
                    {r.status}
                  </StatusBadge>
                }
                lines={[
                  label && {
                    icon: "pi-stopwatch",
                    value: (
                      <span
                        className={`text-xs font-semibold ${
                          label === "Expired" ? "text-red-700 dark:text-red-400" : "text-gray-600 dark:text-gray-400"
                        }`}
                      >
                        {label}
                      </span>
                    ),
                  },
                ]}
              />
            );
          }}
        />
        <Column header={t("common.actions")} body={actionTemplate} style={{ width: "6.5rem", textAlign: "center" }} />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <ExtraCollectionRequestForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            initialCompanyId={companyUniqueId}
            initialProjectId={projectId}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void load();
            }}
          />
        </Suspense>
      )}

      {reviewTarget && (
        <ReviewDialog
          row={reviewTarget}
          onClose={() => {
            setReviewTarget(null);
            void load();
          }}
          onDecided={(message) => {
            setReviewTarget(null);
            Swal.fire({ icon: "success", title: "Done", text: message, timer: 2200, showConfirmButton: false });
            void load();
          }}
        />
      )}
    </div>
  );
}

