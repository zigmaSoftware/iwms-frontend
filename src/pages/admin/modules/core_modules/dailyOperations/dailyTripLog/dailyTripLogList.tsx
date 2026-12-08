import type { DailyTripLogRecord } from "./types";
import { formatCollectionTime } from "./collectionTime";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import i18n from "i18next";

import { Column } from "primereact/column";
import { Button } from "primereact/button";
import { InputTextarea } from "primereact/inputtextarea";
import { Dialog } from "primereact/dialog";
import { Divider } from "primereact/divider";
import type {
  DataTablePageEvent,
  DataTableSortEvent,
  SortOrder,
} from "primereact/datatable";

import { MultiSelect } from "primereact/multiselect";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import {
  combineFilters,
  useOptionFilter,
} from "@/components/filters/useOptionFilter";
import { FilterSection } from "@/components/common/ListToolbar";
import { dailyTripLogApi, wasteTypeApi } from "@/helpers/admin";
import { api } from "@/api";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import {
  ColumnVisibilityMenu,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  useColumnVisibility,
  type DetailField,
  type StatusBadgeTone,
} from "@/components/common/kit";
import { BadgeCheck, CalendarClock, Scale, Truck } from "lucide-react";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { downloadRecordsPdf } from "@/utils/exportPdf";
import { exportRecordsToExcel, getAdminScreenExcelFilename } from "@/utils/exportExcel";
import { formatTimeOnly } from "@/utils/formatTime";
import { useScreenAccess } from "@/contexts/screenPermission";
import { WasteTypeChips } from "./tripLogDisplay";
import { EMPTY_SUMMARY, formatKg, type TripLogSummary } from "./tripLogSummary";

const STATUS_TONES: Record<string, StatusBadgeTone> = {
  Unverified: "neutral",
  Verified: "success",
};

/* Log status values offered in the Status filter dropdown. */
const LOG_STATUS_VALUES = ["Unverified", "Verified"] as const;

/* Display label for a log/collection status value (the value itself is never changed). */
const statusLabel = (value?: string | null): string => {
  if (!value) return "-";
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return i18n.t(`admin.daily_trip_log.status.${slug}`, { defaultValue: value });
};

const COLLECTION_STATUS_TONES: Record<string, StatusBadgeTone> = {
  "Not Started": "danger",
  "In Progress": "info",
  Completed: "success",
};

const Badge = ({ value }: { value?: string }) => (
  <StatusBadge tone={STATUS_TONES[value ?? ""] ?? "neutral"}>{statusLabel(value)}</StatusBadge>
);

/* A trip is live while collection is in progress, or it has started but not ended. */
const isLiveTrip = (row: DailyTripLogRecord): boolean =>
  row.collection_status === "In Progress" ||
  (Boolean(row.actual_start_time) && !row.actual_end_time);

const CollectionStatusBadge = ({ value, live = false }: { value?: string; live?: boolean }) => (
  <StatusBadge tone={COLLECTION_STATUS_TONES[value ?? ""] ?? "neutral"} pulse={live}>
    {statusLabel(value)}
  </StatusBadge>
);

/* Stop outcome buckets for the collection progress bar. */
const SKIPPED_STOP_STATUSES = new Set(["Skipped", "Missed", "Not Available"]);

/** Visited / skipped / pending split of a trip's stops (collection points or households). */
function StopProgress({
  label,
  stops,
}: {
  label: string;
  stops: { is_collected?: boolean; status?: string }[];
}) {
  const { t } = useTranslation();
  const total = stops.length;
  if (total === 0) return null;
  const visited = stops.filter((stop) => stop.is_collected || stop.status === "Collected").length;
  const skipped = stops.filter(
    (stop) => !(stop.is_collected || stop.status === "Collected") && SKIPPED_STOP_STATUSES.has(stop.status ?? ""),
  ).length;
  const pending = total - visited - skipped;
  const pct = (count: number) => `${(count / total) * 100}%`;
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-gray-400 dark:text-gray-500">{label}</span>
        <span className="text-[12px] font-semibold tabular-nums text-gray-700 dark:text-gray-200">
          {t("admin.daily_trip_log.collected_of_total", { collected: visited, total })}
        </span>
      </div>
      <div
        className="flex h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/10"
        role="img"
        aria-label={`${label}: ${visited}/${total}`}
      >
        <span className="h-full bg-success-500 transition-[width] duration-500" style={{ width: pct(visited) }} />
        <span className="h-full bg-amber-400 transition-[width] duration-500" style={{ width: pct(skipped) }} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success-500" aria-hidden />
          {t("admin.daily_trip_log.progress.visited", "Visited")} {visited}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden />
          {t("admin.daily_trip_log.progress.skipped", "Skipped")} {skipped}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-gray-300 dark:bg-white/20" aria-hidden />
          {t("admin.daily_trip_log.progress.pending", "Pending")} {pending}
        </span>
      </div>
    </div>
  );
}

const BreakdownCell = ({ row }: { row: DailyTripLogRecord }) => {
  const { t } = useTranslation();
  const bd = row.breakdown_info;
  if (!bd) return <span className="text-xs text-gray-300">—</span>;

  const isApproved = bd.approval_status === "APPROVED";
  const isPending = bd.approval_status === "PENDING";

  return (
    <div className="space-y-1">
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          isApproved
            ? "bg-green-100 text-green-700"
            : isPending
              ? "bg-orange-100 text-orange-700"
              : "bg-red-100 text-red-700"
        }`}
      >
        {isApproved ? `✓ ${t("admin.daily_trip_log.replaced")}` : isPending ? `⚠ ${t("common.pending")}` : `✕ ${t("common.rejected")}`}
      </span>
      {isApproved && bd.replacement_vehicle_no && (
        <div className="text-[10px] text-gray-600 leading-tight">
          <span className="font-medium">{t("admin.daily_trip_log.veh_short")}:</span> {bd.replacement_vehicle_no}
        </div>
      )}
      {isApproved && (bd.replacement_driver || bd.replacement_operator) && (
        <div className="text-[10px] text-gray-600 leading-tight">
          {bd.replacement_driver && (
            <span>
              <span className="font-medium">{t("admin.daily_trip_log.drv_short")}:</span> {bd.replacement_driver}
            </span>
          )}
          {bd.replacement_driver && bd.replacement_operator && (
            <span className="mx-1">·</span>
          )}
          {bd.replacement_operator && (
            <span>
              <span className="font-medium">{t("admin.daily_trip_log.opr_short")}:</span>{" "}
              {bd.replacement_operator}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * A trip assignment can carry several waste types, so show all of them
 * (`waste_types_detail`, sourced from the assignment) rather than the single
 * legacy `waste_type` field, which only ever holds the first one.
 */
const wasteTypesLabel = (row: DailyTripLogRecord): string => {
  const names = Array.isArray(row.waste_types_detail)
    ? row.waste_types_detail.map((wt) => wt?.waste_type_name).filter(Boolean)
    : [];
  if (names.length > 0) return names.join(", ");
  return (row.waste_type as any)?.waste_type_name ?? row.waste_type_id ?? "-";
};

const SectionLabel = ({ children }: { children: React.ReactNode }) => (
  <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">
    {children}
  </p>
);

const WasteChips = ({
  items,
}: {
  items?: {
    waste_type_name?: string | null;
    collected_weight_kg?: string | number | null;
  }[];
}) => {
  if (!items || items.length === 0)
    return <span className="text-xs text-gray-400">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((item, index) => (
        <span
          key={`${item.waste_type_name}-${index}`}
          className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
        >
          {item.waste_type_name ?? "—"}
          <span className="font-semibold">
            {item.collected_weight_kg != null
              ? `${Number(item.collected_weight_kg).toFixed(2)} kg`
              : "—"}
          </span>
        </span>
      ))}
    </div>
  );
};

const InfoRow = ({
  label,
  value,
}: {
  label: string;
  value?: string | number | null;
}) => (
  <div className="flex gap-2 text-sm">
    <span className="text-gray-500 w-36 shrink-0">{label}</span>
    <span className="font-medium text-gray-800">{value ?? "-"}</span>
  </div>
);

/* ── backend's manual `?ordering=` allowlist (see daily_trip_log_viewset.py) ── */
const SORTABLE_FIELDS = new Set([
  "unique_id",
  "trip_date",
  "collected_weight_kg",
  "log_status",
]);

const toRecordList = (value: unknown): DailyTripLogRecord[] => {
  if (Array.isArray(value)) return value as DailyTripLogRecord[];
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { results?: unknown }).results)
  ) {
    return (value as { results: DailyTripLogRecord[] }).results;
  }
  return [];
};

const extractError = (error: any): string | null => {
  const data = error?.response?.data;
  if (!data) return null;
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data === "object") {
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return null;
};

const wardNameOf = (row: DailyTripLogRecord): string | null => {
  const ward = row.ward;
  if (Array.isArray(ward)) return ward[0]?.ward_name ?? null;
  if (ward?.ward_name) return ward.ward_name;
  return row.wards_detail?.[0]?.ward_name ?? null;
};

/** Ward name plus which zone/panchayat it belongs to, e.g. "Ward 4 (Zone: North Zone)". */
const locationText = (row: DailyTripLogRecord): string => {
  const ward = wardNameOf(row);
  const panchayat = row.panchayat?.panchayat_name ?? null;
  const zone =
    row.zone?.zone_name ?? row.trip_assignment?.zone?.zone_name ?? null;
  const parent = panchayat
    ? `${i18n.t("common.panchayat")}: ${panchayat}`
    : zone
      ? `${i18n.t("common.zone")}: ${zone}`
      : null;

  if (ward && parent) return `${ward} (${parent})`;
  if (ward) return ward;
  if (panchayat) return panchayat;
  if (zone) return zone;
  return "-";
};

const computeCollectedWeight = (
  collectionPoints?: DailyTripLogRecord["collection_points"],
): number => {
  return (collectionPoints ?? []).reduce((sum, cp) => {
    if (
      cp?.collected_weight_kg === null ||
      cp?.collected_weight_kg === undefined
    ) {
      return sum;
    }
    const weight = Number(cp.collected_weight_kg);
    return sum + (Number.isFinite(weight) ? weight : 0);
  }, 0);
};

/**
 * Total weight = bin-sourced weight (collected_weight_kg, auto-synced from
 * BinCollectionEvent when such records exist, otherwise the last manually
 * entered value per A6) + household-sourced weight
 * (household_collected_weight_kg, synced from WasteCollection similarly).
 * Read-only display — mirrors the linked assignment's aggregate.
 */
const computeTotalWeight = (row: DailyTripLogRecord): number => {
  const cps = row.collection_points ?? [];
  const hasPointWeights = cps.some(
    (cp) =>
      cp?.collected_weight_kg !== null && cp?.collected_weight_kg !== undefined,
  );
  const binWeight = hasPointWeights
    ? computeCollectedWeight(cps)
    : row.collected_weight_kg != null
      ? Number(row.collected_weight_kg)
      : 0;
  const householdWeight =
    row.household_collected_weight_kg != null
      ? Number(row.household_collected_weight_kg)
      : 0;
  return (
    (Number.isFinite(binWeight) ? binWeight : 0) +
    (Number.isFinite(householdWeight) ? householdWeight : 0)
  );
};

type CollectionType = "all" | "bin" | "household" | "bulk";

/* ── client-side "bin vs household" post-filter ── */
const matchesCollectionType = (row: DailyTripLogRecord, collectionType: CollectionType): boolean => {
  if (collectionType === "all") return true;
  if (collectionType === "bin") {
    const cps = row.collection_points ?? [];
    const hasPointWeights = cps.some(
      (cp) => cp?.collected_weight_kg !== null && cp?.collected_weight_kg !== undefined,
    );
    return (
      (hasPointWeights && computeCollectedWeight(cps) > 0) ||
      (row.collected_weight_kg != null && Number(row.collected_weight_kg) > 0)
    );
  }
  if (collectionType === "household") {
    return row.collection_type === "household_collection";
  }
  if (collectionType === "bulk") {
    return row.collection_type === "bulk_waste_collection";
  }
  return true;
};

/* ─────────────────────────────────────────────────────
   Trip Log Modal  (mode="view" | "verify")
───────────────────────────────────────────────────── */
function TripLogModal({
  row,
  mode,
  onClose,
  onConfirm,
  isLoading,
}: {
  row: DailyTripLogRecord;
  mode: "view" | "verify";
  onClose: () => void;
  onConfirm: (remarks: string) => void;
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const [remarks, setRemarks] = useState(row.remarks ?? "");
  const cps = row.collection_points ?? [];
  const collectedCount = cps.filter((cp) => cp.is_collected).length;
  const hhCollections = row.household_collections ?? [];
  const hhCollectedCount = hhCollections.filter((hh) => hh.is_collected).length;
  const st = row.staff_template;
  const wasteTypeName = wasteTypesLabel(row);
  const collectedWeightFromPoints = computeCollectedWeight(cps);
  const hasPointWeights = cps.some(
    (cp) =>
      cp?.collected_weight_kg !== null && cp?.collected_weight_kg !== undefined,
  );
  const weight = hasPointWeights
    ? `${collectedWeightFromPoints.toFixed(2)} kg`
    : row.collected_weight_kg != null
      ? `${Number(row.collected_weight_kg).toFixed(2)} kg`
      : "-";
  const totalWeight = computeTotalWeight(row);

  const footer = (
    <div className="flex justify-end gap-2 pt-2">
      <Button
        label={mode === "view" ? t("admin.daily_trip_log.close") : t("common.cancel")}
        className="p-button-text p-button-secondary"
        onClick={onClose}
        disabled={isLoading}
      />
      {mode === "verify" && (
        <Button
          label={t("admin.daily_trip_log.verify")}
          icon="pi pi-check"
          className="p-button-success"
          loading={isLoading}
          disabled={!row.actual_end_time}
          onClick={() => onConfirm(remarks)}
        />
      )}
    </div>
  );

  const title = mode === "verify" ? t("admin.daily_trip_log.verify_title") : t("admin.daily_trip_log.details_title");
  const statusColor: Record<string, string> = {
    Unverified: "text-gray-600",
    Verified: "text-green-600",
  };

  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <div className="flex items-start justify-between gap-4 pr-4">
          <div>
            <p className="text-lg font-bold text-gray-800">{title}</p>
            <p className="text-xs text-gray-400 font-normal mt-0.5">
              {row.unique_id}
            </p>
          </div>
          <span
            className={`mt-1 text-xs font-semibold uppercase tracking-wide ${
              statusColor[row.log_status ?? ""] ?? "text-gray-500"
            }`}
          >
            {statusLabel(row.log_status)}
          </span>
        </div>
      }
      footer={footer}
      style={{ width: "580px" }}
      modal
      draggable={false}
      resizable={false}
    >
      <div className="flex flex-col gap-5 pt-1">
        {/* Trip details */}
        <div>
          <SectionLabel>{t("admin.daily_trip_log.trip_details")}</SectionLabel>
          <div className="flex flex-col gap-1.5">
            <InfoRow
              label={t("admin.daily_trip_log.trip_assignment")}
              value={
                row.trip_assignment?.display_code ?? row.trip_assignment_id
              }
            />
            <InfoRow label={t("common.date")} value={row.trip_date} />
            <div className="flex gap-2 text-sm">
              <span className="text-gray-500 w-36 shrink-0">
                {t("admin.daily_trip_log.collection_status")}
              </span>
              <CollectionStatusBadge value={row.collection_status} />
            </div>
            <InfoRow label={t("common.waste_type")} value={wasteTypeName} />
            <InfoRow label={t("admin.daily_trip_log.bin_weight")} value={weight} />
            {row.household_collected_weight_kg != null && (
              <InfoRow
                label={t("admin.daily_trip_log.household_weight")}
                value={`${Number(row.household_collected_weight_kg).toFixed(2)} kg`}
              />
            )}
            <InfoRow
              label={t("admin.daily_trip_log.total_weight")}
              value={`${totalWeight.toFixed(2)} kg`}
            />
            {Array.isArray(row.waste_type_breakdown) &&
              row.waste_type_breakdown.length > 0 && (
                <div className="flex gap-2 text-sm">
                  <span className="text-gray-500 w-36 shrink-0">
                    {t("admin.daily_trip_log.waste_breakdown")}
                  </span>
                  <WasteChips items={row.waste_type_breakdown} />
                </div>
              )}
            {row.actual_start_time && (
              <InfoRow
                label={t("admin.daily_trip_log.start_time")}
                value={formatTimeOnly(row.actual_start_time)}
              />
            )}
            {row.actual_end_time && (
              <InfoRow
                label={t("admin.daily_trip_log.end_time")}
                value={formatTimeOnly(row.actual_end_time)}
              />
            )}
            {(row.vehicle as any)?.vehicle_no && (
              <InfoRow
                label={t("common.vehicle")}
                value={(row.vehicle as any).vehicle_no}
              />
            )}

            {/* Location — panchayat or ward */}
            {(() => {
              const ward = wardNameOf(row);
              const panchayat = row.panchayat?.panchayat_name ?? null;
              const zone =
                row.zone?.zone_name ??
                row.trip_assignment?.zone?.zone_name ??
                null;
              const parentLabel = panchayat
                ? "Panchayat"
                : zone
                  ? "Zone"
                  : null;
              const parentLabelText =
                parentLabel === "Panchayat"
                  ? t("common.panchayat")
                  : parentLabel === "Zone"
                    ? t("common.zone")
                    : null;
              const parentName = panchayat ?? zone ?? null;

              if (!ward && !parentName) return null;
              return (
                <div className="flex gap-2 text-sm">
                  <span className="text-gray-500 w-36 shrink-0">{t("common.location")}</span>
                  <span className="font-medium text-gray-800">
                    {ward ?? parentName}
                    {ward && parentName && (
                      <span
                        className={`ml-1.5 text-xs font-semibold ${
                          parentLabel === "Panchayat"
                            ? "text-indigo-500"
                            : "text-teal-500"
                        }`}
                      >
                        ({parentLabelText}: {parentName})
                      </span>
                    )}
                  </span>
                </div>
              );
            })()}
          </div>
        </div>

        <Divider className="!my-0" />

        {/* Staff */}
        <div>
          <SectionLabel>{t("admin.daily_trip_log.staff")}</SectionLabel>
          {st?.base ? (
            <div className="mb-3">
              <p className="text-xs text-gray-500 mb-1.5">
                {t("admin.daily_trip_log.base_template")}:{" "}
                <span className="font-semibold text-gray-700">
                  {st.base.display_code}
                </span>
              </p>
              <div className="flex flex-col gap-1 pl-3 border-l-2 border-gray-200">
                <InfoRow label={t("admin.daily_trip_log.driver")} value={st.base.driver?.employee_name} />
                <InfoRow
                  label={t("admin.daily_trip_log.operator")}
                  value={st.base.operator?.employee_name}
                />
              </div>
            </div>
          ) : (
            <div className="mb-3 flex flex-col gap-1">
              <InfoRow label={t("admin.daily_trip_log.driver")} value={row.driver?.employee_name} />
              <InfoRow label={t("admin.daily_trip_log.operator")} value={row.operator?.employee_name} />
            </div>
          )}
          {st?.alt && (
            <div>
              <p className="text-xs text-orange-500 mb-1.5">
                {t("admin.daily_trip_log.alt_template")}{" "}
                <span className="text-orange-400">({t("admin.daily_trip_log.substitute")})</span>:{" "}
                <span className="font-semibold text-orange-700">
                  {st.alt.display_code}
                </span>
              </p>
              <div className="flex flex-col gap-1 pl-3 border-l-2 border-orange-200">
                <InfoRow label={t("admin.daily_trip_log.driver")} value={st.alt.driver?.employee_name} />
                <InfoRow
                  label={t("admin.daily_trip_log.operator")}
                  value={st.alt.operator?.employee_name}
                />
              </div>
            </div>
          )}
        </div>

        {row.breakdown_info && (
          <>
            <Divider className="!my-0" />
            <div>
              <SectionLabel>{t("admin.daily_trip_log.vehicle_breakdown")}</SectionLabel>
              <div className="mb-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700">
                  ✓ {t("admin.daily_trip_log.replacement_arranged")}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <InfoRow
                  label={t("admin.daily_trip_log.reason")}
                  value={row.breakdown_info.breakdown_reason}
                />
                <InfoRow
                  label={t("admin.daily_trip_log.reported_at")}
                  value={row.breakdown_info.breakdown_time}
                />
                <InfoRow
                  label={t("admin.daily_trip_log.broken_vehicle")}
                  value={row.breakdown_info.breakdown_vehicle_no}
                />
                <InfoRow
                  label={t("admin.daily_trip_log.replacement_vehicle")}
                  value={row.breakdown_info.replacement_vehicle_no}
                />
                <InfoRow
                  label={t("admin.daily_trip_log.replacement_driver")}
                  value={row.breakdown_info.replacement_driver}
                />
                <InfoRow
                  label={t("admin.daily_trip_log.replacement_operator")}
                  value={row.breakdown_info.replacement_operator}
                />
              </div>
            </div>
          </>
        )}

        <Divider className="!my-0" />

        {/* Collection Points */}
        <div>
          <SectionLabel>
            {t("admin.daily_trip_log.collection_points")}
            {cps.length > 0 && (
              <span className="ml-1 normal-case font-normal text-gray-400">
                — {t("admin.daily_trip_log.collected_of_total", { collected: collectedCount, total: cps.length })}
              </span>
            )}
          </SectionLabel>
          {cps.length === 0 ? (
            <p className="text-sm text-gray-400">
              {t("admin.daily_trip_log.no_collection_points")}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {cps.map((cp) => (
                <li
                  key={cp.unique_id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    {cp.is_collected ? (
                      <i className="pi pi-check-circle text-green-500 text-base" />
                    ) : (
                      <i className="pi pi-times-circle text-red-400 text-base" />
                    )}
                    <span
                      className={
                        cp.is_collected ? "text-gray-800" : "text-gray-400"
                      }
                    >
                      {cp.sequence != null ? `${cp.sequence}. ` : ""}
                      {cp.cp_name ?? cp.unique_id}
                    </span>
                    {!cp.is_collected && (
                      <span className="text-xs text-red-400">
                        ({t("common.not_collected")})
                      </span>
                    )}
                    {Array.isArray(cp.waste_type_breakdown) &&
                      cp.waste_type_breakdown.length > 0 && (
                        <WasteChips items={cp.waste_type_breakdown} />
                      )}
                  </div>
                  {cp.collected_weight_kg != null ? (
                    <span className="text-xs font-semibold text-green-700 bg-green-50 px-2 py-0.5 rounded-full shrink-0">
                      {Number(cp.collected_weight_kg).toFixed(2)} kg
                    </span>
                  ) : cp.is_collected ? (
                    <span className="text-xs text-gray-400 shrink-0">— kg</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Household Collection Points */}
        {hhCollections.length > 0 && (
          <>
            <Divider className="!my-0" />
            <div>
              <SectionLabel>
                {t("admin.daily_trip_log.household_collections")}
                <span className="ml-1 normal-case font-normal text-gray-400">
                  — {t("admin.daily_trip_log.collected_of_total", { collected: hhCollectedCount, total: hhCollections.length })}
                </span>
              </SectionLabel>
              <ul className="flex flex-col gap-2">
                {hhCollections.map((hh) => (
                  <li
                    key={hh.unique_id}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      {hh.is_collected ? (
                        <i className="pi pi-check-circle text-green-500 text-base" />
                      ) : (
                        <i className="pi pi-times-circle text-red-400 text-base" />
                      )}
                      <span
                        className={
                          hh.is_collected ? "text-gray-800" : "text-gray-400"
                        }
                      >
                        {hh.sequence != null ? `${hh.sequence}. ` : ""}
                        {hh.customer_name ??
                          hh.customer_unique_id ??
                          hh.unique_id}
                      </span>
                      {!hh.is_collected && (
                        <span className="text-xs text-red-400">
                          ({t("common.not_collected")})
                        </span>
                      )}
                      {Array.isArray(hh.waste_type_breakdown) &&
                        hh.waste_type_breakdown.length > 0 && (
                          <WasteChips items={hh.waste_type_breakdown} />
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {hh.collected_weight_kg != null ? (
                        <span className="text-xs font-semibold text-green-700 bg-green-50 px-2 py-0.5 rounded-full">
                          {Number(hh.collected_weight_kg).toFixed(2)} kg
                        </span>
                      ) : hh.is_collected ? (
                        <span className="text-xs text-gray-400">— kg</span>
                      ) : null}
                      {hh.collected_at && (
                        <span className="text-xs text-gray-400">
                          {new Date(hh.collected_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {/* Remarks */}
        {(mode === "verify" || row.remarks) && (
          <>
            <Divider className="!my-0" />
            <div>
              <SectionLabel>
                {mode === "verify" ? t("admin.daily_trip_log.remarks_optional") : t("admin.daily_trip_log.remarks")}
              </SectionLabel>
              {mode === "verify" ? (
                <InputTextarea
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  rows={2}
                  className="w-full text-sm"
                  placeholder={t("admin.daily_trip_log.remarks_placeholder")}
                  autoResize
                />
              ) : (
                <p className="text-sm text-gray-700">{row.remarks}</p>
              )}
            </div>
          </>
        )}

        {/* Verified by */}
        {mode === "view" &&
          row.log_status === "Verified" &&
          row.verified_by_name && (
            <>
              <Divider className="!my-0" />
              <div>
                <SectionLabel>{t("admin.daily_trip_log.verification")}</SectionLabel>
                <div className="flex flex-col gap-1.5">
                  <InfoRow label={t("admin.daily_trip_log.verified_by")} value={row.verified_by_name} />
                  <InfoRow
                    label={t("admin.daily_trip_log.verified_at")}
                    value={row.verified_at ?? undefined}
                  />
                </div>
              </div>
            </>
          )}
      </div>
    </Dialog>
  );
}

/* ─────────────────────────────────────────────────────
   Main list component
───────────────────────────────────────────────────── */
type EnrichedTripLog = DailyTripLogRecord & {
  _assignment: string;
  _waste: string;
  _base_template: string;
  _alt_template: string;
  _location: string;
  _driver: string;
  _operator: string;
  _vehicle: string;
  _computed_weight: number;
  _has_point_weights: boolean;
};

/* ── client-side enrichment applied to every raw API row ── */
const enrichTripLogRow = (rec: DailyTripLogRecord): EnrichedTripLog => {
  return {
    ...rec,
    _assignment:
      rec.trip_assignment?.display_code ??
      rec.trip_assignment?.unique_id ??
      rec.trip_assignment_id ??
      "",
    _waste: wasteTypesLabel(rec),
    _base_template: rec.staff_template?.base?.display_code ?? "",
    _alt_template: rec.staff_template?.alt?.display_code ?? "",
    _location: locationText(rec),
    _driver:
      rec.staff_template?.base?.driver?.employee_name ??
      rec.driver?.employee_name ??
      "",
    _operator:
      rec.staff_template?.base?.operator?.employee_name ??
      rec.operator?.employee_name ??
      "",
    _vehicle: rec.vehicle?.vehicle_no ?? "",
    _computed_weight: computeCollectedWeight(rec.collection_points),
    _has_point_weights: (rec.collection_points ?? []).some(
      (cp) =>
        cp?.collected_weight_kg !== null &&
        cp?.collected_weight_kg !== undefined,
    ),
  };
};

export default function DailyTripLogList() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { canEdit } = useScreenAccess();
  const restoredState = location.state as {
    companyUniqueId?: string;
    projectId?: string;
  } | null;

  // Company/Project (applied values), Collection type, Trip date and Waste
  // type live in the table's Filters panel as a draft and reach the list
  // once applied.
  const companyProject = useCompanyProjectFilter(() => setFirst(0), {
    // coming back from the form restores the company/project it was opened with
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const { companyId: companyUniqueId, projectId } = companyProject;
  const { companies, isSuperAdmin } = companyProject.selection;

  const [rawRows, setRawRows] = useState<DailyTripLogRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<SortOrder>(undefined);
  const collectionTypeFilter = useOptionFilter({
    param: "collection_type",
    label: t("admin.daily_trip_log.collection"),
    allLabel: t("admin.daily_trip_log.all_collections"),
    options: [
      { value: "bin", label: t("admin.daily_trip_log.bin_collection") },
      { value: "household", label: t("admin.daily_trip_log.household_collection") },
      { value: "bulk", label: t("admin.daily_trip_log.bulk_waste_collection") },
    ],
    onAppliedChange: () => setFirst(0),
  });
  const collectionType = (collectionTypeFilter.value || "all") as CollectionType;
  const [wasteTypeOptions, setWasteTypeOptions] = useState<
    { label: string; value: string }[]
  >([]);
  // Waste types are kept as one comma-joined string in the draft/applied
  // state (the multiselect splits it back into ids).
  const tripFilters = useDraftFilter({
    empty: { date: "", wasteTypes: "" },
    chips: {
      date: { label: t("admin.daily_trip_log.trip_date") },
      wasteTypes: {
        label: t("common.waste_type"),
        format: (ids) =>
          ids
            .split(",")
            .map(
              (id) =>
                wasteTypeOptions.find((option) => option.value === id)
                  ?.label ?? id,
            )
            .join(", "),
      },
    },
    onAppliedChange: () => setFirst(0),
  });
  const dateFilter = tripFilters.applied.date;
  const appliedWasteTypes = tripFilters.applied.wasteTypes;
  const wasteTypeFilter = useMemo(
    () => (appliedWasteTypes ? appliedWasteTypes.split(",") : []),
    [appliedWasteTypes],
  );
  const [isLoading, setIsLoading] = useState(false);
  const [modalState, setModalState] = useState<{
    row: DailyTripLogRecord;
    mode: "view" | "verify";
  } | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [globalFilterValue, setGlobalFilterValue] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);
  const [summary, setSummary] = useState<TripLogSummary>(EMPTY_SUMMARY);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryVersion, setSummaryVersion] = useState(0);
  // Bumped by the toolbar's Refresh button to re-run the list fetch.
  const [reloadKey, setReloadKey] = useState(0);
  const requestIdRef = useRef(0);
  // Log status (was a row of status tabs) — a Filters-panel dropdown whose
  // options carry the server-side counts the tabs used to show.
  const logStatusFilter = useOptionFilter({
    param: "status",
    label: t("common.status"),
    allLabel: t("common.all"),
    options: LOG_STATUS_VALUES.map((value) => ({
      value,
      label: `${statusLabel(value)} (${(summary.status_counts?.[value] ?? 0).toLocaleString()})`,
    })),
    onAppliedChange: () => setFirst(0),
  });
  const statusFilter = logStatusFilter.value;

  // Nothing loads until there is a company to scope to.
  const noScope =
    (isSuperAdmin && companies.length === 0) ||
    (!companyUniqueId && !isSuperAdmin);

  /* ── waste type options for the filter multiselect ── */
  useEffect(() => {
    (wasteTypeApi.readAll() as Promise<any[]>)
      .then((data) => {
        setWasteTypeOptions(
          (Array.isArray(data) ? data : []).map((wt) => ({
            label: wt.waste_type_name ?? wt.name ?? wt.unique_id,
            value: wt.unique_id,
          })),
        );
      })
      .catch(() => setWasteTypeOptions([]));
  }, []);

  /* ── build server query params from the company/project/date/waste-type filters ──
     waste_type_id is sent as one comma-separated string, which the backend's
     `params.getlist("waste_type_id")` splits back apart on "," (see
     daily_trip_log_viewset.py get_queryset). ── */
  const buildParams = useCallback((): Record<string, string> => {
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;
    if (dateFilter) params.date = dateFilter;
    if (wasteTypeFilter.length > 0)
      params.waste_type_id = wasteTypeFilter.join(",");
    return params;
  }, [companyUniqueId, projectId, dateFilter, wasteTypeFilter]);

  /* ── ordering param, from the sortField/sortOrder state, mapped through the
     backend's own manual `?ordering=` allowlist ── */
  const ordering =
    sortField && SORTABLE_FIELDS.has(sortField)
      ? `${sortOrder === -1 ? "-" : ""}${sortField}`
      : undefined;

  /* ── load logs (re-runs whenever pagination/sort/search/status/company/project/date/waste-type filters change) ── */
  useEffect(() => {
    if (noScope) {
      requestIdRef.current += 1;
      setRawRows([]);
      setTotalRecords(0);
      return;
    }

    let mounted = true;

    const loadRows = async (page: number, limit: number) => {
      const requestId = ++requestIdRef.current;
      setIsLoading(true);
      if (mounted) setRawRows([]);
      try {
        const response = await dailyTripLogApi.readAllwithPaginated(
          page,
          limit,
          {
            params: {
              ...buildParams(),
              ...(searchTerm ? { search: searchTerm } : {}),
              ...(statusFilter ? { status: statusFilter } : {}),
              ...(ordering ? { ordering } : {}),
            },
          },
        );
        if (requestId !== requestIdRef.current) return;
        if (mounted) {
          const list = toRecordList(response);
          setRawRows(list);
          setTotalRecords(
            typeof (response as { count?: number })?.count === "number"
              ? ((response as { count?: number }).count as number)
              : list.length,
          );
        }
      } catch (err: any) {
        if (requestId !== requestIdRef.current) return;
        if (mounted)
          Swal.fire({
            icon: "error",
            title: t("common.error"),
            text: extractError(err) ?? String(err),
          });
      } finally {
        if (requestId === requestIdRef.current && mounted) setIsLoading(false);
      }
    };

    void loadRows(first / rowsPerPage + 1, rowsPerPage);

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    noScope,
    companyUniqueId,
    projectId,
    dateFilter,
    wasteTypeFilter,
    statusFilter,
    first,
    rowsPerPage,
    searchTerm,
    ordering,
    reloadKey,
    t,
  ]);

  /* ── KPIs + status-tab counts over EVERY matching log (server-side), not
     just this page. The status tab is left out so its counts stay visible. ── */
  const summaryKey = JSON.stringify({
    ...buildParams(),
    ...(searchTerm ? { search: searchTerm } : {}),
  });
  useEffect(() => {
    if (noScope) {
      setSummary(EMPTY_SUMMARY);
      return;
    }
    let active = true;
    setSummaryLoading(true);
    api
      .get<TripLogSummary>("/schedule-operations/daily-trip-logs/summary/", {
        params: JSON.parse(summaryKey),
      })
      .then((res) => {
        if (active) setSummary({ ...EMPTY_SUMMARY, ...res.data });
      })
      .catch(() => {
        if (active) setSummary(EMPTY_SUMMARY);
      })
      .finally(() => {
        if (active) setSummaryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [noScope, summaryKey, summaryVersion]);

  /* ── reset to first page whenever a non-pagination filter changes ── */
  useEffect(() => {
    setFirst(0);
  }, [companyUniqueId, projectId, dateFilter, wasteTypeFilter, collectionType]);

  /* ── debounce the global search box into the server-side `?search=` param ── */
  useEffect(() => {
    const timeout = setTimeout(() => {
      setFirst(0);
      setSearchTerm(globalFilterValue);
    }, 400);
    return () => clearTimeout(timeout);
  }, [globalFilterValue]);

  const onPage = (event: DataTablePageEvent) => {
    setFirst(event.first);
    setRowsPerPage(event.rows);
  };

  const onSort = (event: DataTableSortEvent) => {
    setFirst(0);
    setSortField(event.sortField);
    setSortOrder(event.sortOrder);
  };

  /* ── filter by collection type — a client-side post-filter applied to the
     CURRENT PAGE only (bin-vs-household split isn't a simple backend field);
     totalRecords above still reflects the server-side total. Company/project
     scoping is applied server-side via params in the fetch effect above. ── */
  const data = noScope
    ? []
    : rawRows
        .map(enrichTripLogRow)
        .filter((row) => matchesCollectionType(row, collectionType));

  /* ── verify confirm (from modal) ── */
  const handleVerifyConfirm = async (remarks: string) => {
    if (!modalState) return;
    setIsVerifying(true);
    try {
      await api.patch(
        `/schedule-operations/daily-trip-logs/${modalState.row.unique_id}/verify/`,
        { remarks },
      );
      setRawRows((current) =>
        current.map((item) =>
          item.unique_id === modalState.row.unique_id
            ? { ...item, log_status: "Verified" }
            : item,
        ),
      );
      setModalState(null);
      setSummaryVersion((v) => v + 1);
      Swal.fire({
        icon: "success",
        title: t("admin.daily_trip_log.status.verified"),
        text: t("admin.daily_trip_log.verify_success"),
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (err: any) {
      Swal.fire(
        t("common.error"),
        extractError(err) ?? t("admin.daily_trip_log.verify_failed"),
        "error",
      );
    } finally {
      setIsVerifying(false);
    }
  };

  /* ── revert a verified log back to Unverified ── */
  const handleRevertToUnverified = async (row: DailyTripLogRecord) => {
    const result = await Swal.fire({
      title: t("admin.daily_trip_log.revert_title"),
      text: t("admin.daily_trip_log.revert_text", {
        from: statusLabel(row.log_status),
        to: statusLabel("Unverified"),
      }),
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: t("admin.daily_trip_log.revert_confirm"),
      cancelButtonText: t("common.cancel"),
    });
    if (!result.isConfirmed) return;
    try {
      const res = await api.patch(
        `/schedule-operations/daily-trip-logs/${row.unique_id}/change-status/`,
        { log_status: "Unverified" },
      );
      const updated = (res as any)?.data ?? res;
      setRawRows((current) =>
        current.map((item) =>
          item.unique_id === row.unique_id
            ? {
                ...item,
                log_status: updated.log_status ?? "Unverified",
                verified_by_name: updated.verified_by_name ?? null,
                verified_at: updated.verified_at ?? null,
              }
            : item,
        ),
      );
      setSummaryVersion((v) => v + 1);
      Swal.fire({
        icon: "success",
        title: t("admin.daily_trip_log.done"),
        text: t("admin.daily_trip_log.revert_success"),
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (err: any) {
      Swal.fire(
        t("common.error"),
        extractError(err) ?? t("admin.daily_trip_log.change_status_failed"),
        "error",
      );
    }
  };

  /* ── kebab action menu: View / Verify / Revert ── */
  const actionTemplate = (row: DailyTripLogRecord) => {
    const isVerified = row.log_status === "Verified";
    // Verify requires the trip to have actually ended (actual_end_time set).
    const canVerify = !isVerified && Boolean(row.actual_end_time);

    return (
      <div className="flex justify-center">
        <ActionMenu
          actions={[
            {
              key: "view",
              label: t("admin.daily_trip_log.view_details"),
              icon: <i className="pi pi-eye" />,
              onClick: () =>
                navigate(
                  `${location.pathname.replace(/\/$/, "")}/${row.unique_id}/report`,
                ),
            },
            ...(canEdit
              ? [
                  {
                    key: "verify",
                    label: t("admin.daily_trip_log.verify_this_log"),
                    icon: <i className="pi pi-check-circle" />,
                    onClick: () => setModalState({ row, mode: "verify" as const }),
                    disabled: !canVerify,
                    disabledReason: isVerified
                      ? t("admin.daily_trip_log.already_verified")
                      : t("admin.daily_trip_log.verify_requires_end_time"),
                  },
                  {
                    key: "revert",
                    label: t("admin.daily_trip_log.revert_to_unverified"),
                    icon: <i className="pi pi-undo" />,
                    onClick: () => void handleRevertToUnverified(row),
                    disabled: !isVerified,
                    disabledReason: t("admin.daily_trip_log.not_verified_yet"),
                  },
                ]
              : []),
          ]}
        />
      </div>
    );
  };

  /* ── build one detailed export row per collection point / household
     collection (row explosion) — mirrors the reference tniwms report shape,
     falling back to a single trip-level row when a log has no line items ── */
  const buildExportRows = (
    source: DailyTripLogRecord[],
  ): Record<string, unknown>[] => {
    const out: Record<string, unknown>[] = [];
    const H = {
      tripId: t("admin.daily_trip_log.export.trip_id"),
      tripAssignment: t("admin.daily_trip_log.trip_assignment"),
      tripDate: t("admin.daily_trip_log.export.trip_date"),
      location: t("common.location"),
      zone: t("common.zone"),
      driver: t("admin.daily_trip_log.driver"),
      operator: t("admin.daily_trip_log.operator"),
      vehicle: t("common.vehicle"),
      logStatus: t("admin.daily_trip_log.export.log_status"),
      collectionStatus: t("admin.daily_trip_log.collection_status"),
      collectionTime: t("admin.daily_trip_log.export.collection_time"),
      pointType: t("admin.daily_trip_log.export.point_type"),
      pointOrCustomer: t("admin.daily_trip_log.export.point_or_customer"),
      wasteType: t("common.waste_type"),
      collectedWeight: t("admin.daily_trip_log.export.collected_weight_kg"),
      isCollected: t("admin.daily_trip_log.export.is_collected"),
    };
    const yes = t("common.yes");
    const no = t("common.no");
    source.forEach((row) => {
      const collectionTime =
        [
          row.actual_start_time
            ? formatTimeOnly(row.actual_start_time)
            : null,
          row.actual_end_time ? formatTimeOnly(row.actual_end_time) : null,
        ]
          .filter(Boolean)
          .join(" - ") || "-";
      const base = {
        [H.tripId]: row.unique_id,
        [H.tripAssignment]:
          row.trip_assignment?.display_code ?? row.trip_assignment_id ?? "-",
        [H.tripDate]: row.trip_date ?? "-",
        [H.location]:
          row.panchayat?.panchayat_name ??
          (Array.isArray(row.ward)
            ? row.ward[0]?.ward_name
            : row.ward?.ward_name) ??
          "-",
        [H.zone]: row.trip_assignment?.zone?.zone_name ?? "-",
        [H.driver]:
          row.staff_template?.base?.driver?.employee_name ??
          row.driver?.employee_name ??
          "-",
        [H.operator]:
          row.staff_template?.base?.operator?.employee_name ??
          row.operator?.employee_name ??
          "-",
        [H.vehicle]: row.vehicle?.vehicle_no ?? "-",
        [H.logStatus]: row.log_status ? statusLabel(row.log_status) : "-",
        [H.collectionStatus]: row.collection_status
          ? statusLabel(row.collection_status)
          : "-",
        [H.collectionTime]: collectionTime,
      };

      const cps = row.collection_points ?? [];
      const hhs = row.household_collections ?? [];

      cps.forEach((cp) => {
        out.push({
          ...base,
          [H.pointType]: t("admin.daily_trip_log.export.point_type_collection_point"),
          [H.pointOrCustomer]: cp.cp_name ?? cp.unique_id ?? "-",
          [H.wasteType]: wasteTypesLabel(row),
          [H.collectedWeight]: cp.collected_weight_kg ?? "-",
          [H.isCollected]: cp.is_collected ? yes : no,
        });
      });

      hhs.forEach((hh) => {
        out.push({
          ...base,
          [H.pointType]: t("admin.daily_trip_log.export.point_type_household"),
          [H.pointOrCustomer]:
            hh.customer_name ?? hh.customer_unique_id ?? "-",
          [H.wasteType]: wasteTypesLabel(row),
          [H.collectedWeight]: hh.collected_weight_kg ?? "-",
          [H.isCollected]: hh.is_collected ? yes : no,
          [H.collectionTime]: hh.collected_at
            ? formatCollectionTime(hh.collected_at)
            : collectionTime,
        });
      });

      if (cps.length === 0 && hhs.length === 0) {
        out.push({
          ...base,
          [H.pointType]: "-",
          [H.pointOrCustomer]: "-",
          [H.wasteType]: wasteTypesLabel(row),
          [H.collectedWeight]: computeTotalWeight(row).toFixed(2),
          [H.isCollected]: "-",
        });
      }
    });
    return out;
  };

  /* ── download: fetch the FULL company/project/date/waste/status/search-filtered
     dataset fresh from the server (independent of whatever page is currently
     on screen), then apply the same collectionType post-filter used for the
     on-screen rows, and explode into per-point/customer rows. ── */
  const handleDownload = async (format: "excel" | "pdf") => {
    setExporting(format);
    try {
      const exportRaw = toRecordList(
        await dailyTripLogApi.readAllForExport({
          params: {
            ...buildParams(),
            ...(searchTerm ? { search: searchTerm } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        }),
      );
      const exportRows = buildExportRows(
        exportRaw.filter((row) => matchesCollectionType(row, collectionType)),
      );
      if (exportRows.length === 0) {
        Swal.fire({
          icon: "warning",
          title: t("common.no_records"),
          text: t("admin.daily_trip_log.no_export_records"),
        });
        return;
      }
      if (format === "excel") {
        await exportRecordsToExcel(
          exportRows,
          getAdminScreenExcelFilename("all"),
          t("admin.nav.daily_trip_log"),
        );
      } else {
        await downloadRecordsPdf({
          title: t("admin.nav.daily_trip_log"),
          filename: "daily_trip_logs.pdf",
          rows: exportRows,
          columns: Object.keys(exportRows[0]).map((key) => ({
            key,
            label: key,
          })),
        });
      }
    } catch (err: any) {
      Swal.fire({
        icon: "error",
        title: t("common.error"),
        text: extractError(err) ?? err?.message ?? String(err),
      });
    } finally {
      setExporting(null);
    }
  };

  const tripFiltersField = (
    <>
      <FilterSection label={t("admin.daily_trip_log.trip_date")}>
        <input
          type="date"
          value={tripFilters.draft.date}
          onChange={(e) => tripFilters.setField("date", e.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          aria-label={t("admin.daily_trip_log.trip_date")}
          title={t("admin.daily_trip_log.filter_by_trip_date")}
        />
      </FilterSection>
      <FilterSection label={t("common.waste_type")}>
        <MultiSelect
          value={
            tripFilters.draft.wasteTypes
              ? tripFilters.draft.wasteTypes.split(",")
              : []
          }
          onChange={(e) =>
            tripFilters.setField("wasteTypes", (e.value as string[]).join(","))
          }
          options={wasteTypeOptions}
          placeholder={t("common.waste_type")}
          display="chip"
          className="w-full text-sm"
        />
      </FilterSection>
    </>
  );

  const statusCounts = summary.status_counts ?? {};
  const verifiedCount = statusCounts.Verified ?? 0;
  const unverifiedCount = statusCounts.Unverified ?? 0;
  const verifiedShare = summary.total_logs
    ? Math.round((verifiedCount / summary.total_logs) * 100)
    : 0;
  const kpiLoading = summaryLoading && summary.total_logs === 0;

  /* ── bin / household weight split for one row ── */
  const rowWeights = (row: EnrichedTripLog) => {
    const bin = row._has_point_weights
      ? row._computed_weight
      : row.collected_weight_kg != null
        ? Number(row.collected_weight_kg)
        : null;
    const hh =
      row.household_collected_weight_kg != null
        ? Number(row.household_collected_weight_kg)
        : null;
    return { bin, hh };
  };

  const weightCell = (row: EnrichedTripLog) => {
    const { bin, hh } = rowWeights(row);
    if (bin == null && hh == null) return null;
    return (
      <div className="min-w-0">
        <p className="text-sm font-semibold tabular-nums text-gray-900 dark:text-gray-100">{formatKg((bin ?? 0) + (hh ?? 0))}</p>
        <p className="text-[11px] tabular-nums text-gray-500">
          {bin != null ? `${t("admin.daily_trip_log.bin_short")} ${Number(bin).toFixed(1)}` : null}
          {bin != null && hh != null ? " · " : null}
          {hh != null ? `${t("admin.daily_trip_log.hh_short")} ${hh.toFixed(1)}` : null}
        </p>
      </div>
    );
  };

  const wasteCell = (row: EnrichedTripLog) => (
    <WasteTypeChips
      breakdown={Array.isArray(row.waste_type_breakdown) ? row.waste_type_breakdown : undefined}
      names={row._waste && row._waste !== "-" ? row._waste.split(", ") : []}
    />
  );

  // ===========================
  //   Toolbar: optional columns + Export slot in the page header
  // ===========================
  const columnState = useColumnVisibility(
    "daily_trip_logs",
    useMemo(
      () => [
        { key: "trip", label: t("admin.daily_trip_log.col.trip"), locked: true },
        { key: "crew_vehicle", label: t("admin.daily_trip_log.col.crew_vehicle"), locked: true },
        { key: "route", label: t("admin.daily_trip_log.col.route_plan", "Route / plan") },
        { key: "time", label: t("admin.daily_trip_log.col.time") },
        { key: "weight", label: t("admin.daily_trip_log.col.weight"), defaultVisible: false },
        { key: "waste", label: t("common.waste_type"), defaultVisible: false },
        { key: "status", label: t("common.status"), locked: true },
      ],
      [t],
    ),
  );
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  // ===========================
  //   Detail panel (fields not in the main row)
  // ===========================
  const groupTrip = t("admin.daily_trip_log.trip_details");
  const groupCrew = t("admin.daily_trip_log.staff");
  const groupLocation = t("common.location");
  const groupCollection = t("admin.daily_trip_log.collection");
  const groupVerification = t("admin.daily_trip_log.verification", "Verification");
  const detailFields: DetailField<EnrichedTripLog>[] = [
    { key: "trip_id", label: t("admin.daily_trip_log.export.trip_id"), group: groupTrip, value: (row) => row.unique_id },
    { key: "assignment", label: t("admin.daily_trip_log.trip_assignment"), group: groupTrip, value: (row) => row._assignment, hidden: columnState.isVisible("route") },
    {
      key: "collection_type",
      label: t("admin.daily_trip_log.collection"),
      group: groupTrip,
      value: (row) =>
        row.collection_type
          ? t(`admin.daily_trip_log.${row.collection_type}`, { defaultValue: row.collection_type })
          : null,
    },
    { key: "start", label: t("admin.daily_trip_log.start_time"), group: groupTrip, value: (row) => (row.actual_start_time ? formatTimeOnly(row.actual_start_time) : null), hidden: columnState.isVisible("time") },
    { key: "end", label: t("admin.daily_trip_log.end_time"), group: groupTrip, value: (row) => (row.actual_end_time ? formatTimeOnly(row.actual_end_time) : null), hidden: columnState.isVisible("time") },
    { key: "base_template", label: t("admin.daily_trip_log.base_template", "Staff template"), group: groupCrew, value: (row) => row._base_template },
    { key: "alt_template", label: t("admin.daily_trip_log.alt_template"), group: groupCrew, value: (row) => row._alt_template, tone: "warn" },
    { key: "driver", label: t("admin.daily_trip_log.driver"), group: groupCrew, value: (row) => row._driver },
    { key: "operator", label: t("admin.daily_trip_log.operator"), group: groupCrew, value: (row) => row._operator },
    {
      key: "extra_operators",
      label: t("admin.daily_trip_log.extra_operators", "Extra operators"),
      group: groupCrew,
      value: (row) =>
        (row.extra_operators ?? [])
          .map((op) => op?.employee_name)
          .filter(Boolean)
          .join(", "),
    },
    { key: "breakdown", label: t("admin.daily_trip_log.breakdown", "Breakdown"), group: groupCrew, value: (row) => (row.breakdown_info ? <BreakdownCell row={row} /> : null), full: true, hidden: false },
    { key: "panchayat", label: t("common.panchayat"), group: groupLocation, value: (row) => row.panchayat?.panchayat_name ?? row.location?.panchayat },
    { key: "zone", label: t("common.zone"), group: groupLocation, value: (row) => row.zone?.zone_name ?? row.trip_assignment?.zone?.zone_name ?? row.location?.zone },
    { key: "ward", label: t("common.ward"), group: groupLocation, value: (row) => wardNameOf(row) },
    { key: "city", label: t("common.city"), group: groupLocation, value: (row) => row.location?.city },
    { key: "district", label: t("common.district"), group: groupLocation, value: (row) => row.location?.district },
    { key: "waste", label: t("common.waste_type"), group: groupCollection, value: wasteCell, full: true, hidden: columnState.isVisible("waste") },
    { key: "weight", label: t("admin.daily_trip_log.col.weight"), group: groupCollection, value: weightCell, hidden: columnState.isVisible("weight") },
    { key: "verified_by", label: t("admin.daily_trip_log.verified_by", "Verified by"), group: groupVerification, value: (row) => row.verified_by_name },
    { key: "verified_at", label: t("admin.daily_trip_log.verified_at", "Verified at"), group: groupVerification, value: (row) => (row.verified_at ? formatCollectionTime(row.verified_at) : null) },
    { key: "remarks", label: t("admin.daily_trip_log.remarks", "Remarks"), group: groupVerification, value: (row) => row.remarks, full: true },
    { key: "company", label: t("common.company"), group: t("common.ui_kit.details"), value: (row) => row.company_name },
    { key: "project", label: t("common.project"), group: t("common.ui_kit.details"), value: (row) => row.project_name },
  ];

  /* Collection-point / household progress bars under the detail fields. */
  const renderProgress = (row: EnrichedTripLog) => {
    const cps = row.collection_points ?? [];
    const hhs = row.household_collections ?? [];
    if (cps.length === 0 && hhs.length === 0) return null;
    return (
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-3.5 md:grid-cols-2">
        <StopProgress label={t("admin.daily_trip_log.collection_points")} stops={cps} />
        <StopProgress label={t("admin.daily_trip_log.household_collections")} stops={hhs} />
      </div>
    );
  };

  const refreshList = () => {
    setReloadKey((key) => key + 1);
    setSummaryVersion((v) => v + 1);
  };

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.daily_trip_log")}
        subtitle={t("admin.daily_trip_log.subtitle")}
        actions={<ExportSlot slotRef={setExportSlot} />}
      />

      {/* ── KPIs: every log matching the filters (server-side summary) ── */}
      <StatGrid>
        <StatCard
          index={0}
          icon={Truck}
          tone="primary"
          label={t("admin.daily_trip_log.kpi.trip_logs")}
          value={summary.total_logs}
          loading={kpiLoading}
          trend={t("admin.daily_trip_log.kpi.trips_count", { count: summary.trips, value: summary.trips.toLocaleString() })}
        />
        <StatCard
          index={1}
          icon={Scale}
          tone="secondary"
          label={t("admin.daily_trip_log.kpi.total_weight")}
          value={kpiLoading ? null : formatKg(summary.total_weight_kg)}
          loading={kpiLoading}
          trend={t("admin.daily_trip_log.kpi.bin_hh_split", {
            bin: formatKg(summary.bin_weight_kg),
            hh: formatKg(summary.household_weight_kg),
          })}
        />
        <StatCard
          index={2}
          icon={CalendarClock}
          tone="blue"
          label={t("admin.daily_trip_log.kpi.today")}
          value={kpiLoading ? null : formatKg(summary.today_weight_kg)}
          loading={kpiLoading}
          trend={t("admin.daily_trip_log.kpi.collected_today")}
        />
        <StatCard
          index={3}
          icon={BadgeCheck}
          tone={unverifiedCount > 0 ? "amber" : "primary"}
          label={t("admin.daily_trip_log.status.verified")}
          value={verifiedCount}
          loading={kpiLoading}
          trend={`${t("admin.daily_trip_log.kpi.percent_of_logs", { percent: verifiedShare })} · ${t(
            "admin.daily_trip_log.kpi.unverified_count",
            "{{count}} awaiting verification",
            { count: unverifiedCount },
          )}`}
          trendTone={unverifiedCount > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<EnrichedTripLog>
        exportable={false}
        filterPanel={combineFilters(companyProject, logStatusFilter, collectionTypeFilter, {
          ...tripFilters,
          field: tripFiltersField,
        })}
        documentActions={{
          downloadExcel: {
            onClick: () => void handleDownload("excel"),
            busy: exporting === "excel",
            disabled: exporting !== null || totalRecords === 0,
          },
          downloadPdf: {
            onClick: () => void handleDownload("pdf"),
            busy: exporting === "pdf",
            disabled: exporting !== null || totalRecords === 0,
          },
        }}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={refreshList}
        value={data}
        dataKey="unique_id"
        lazy
        paginator
        first={first}
        rows={rowsPerPage}
        totalRecords={totalRecords}
        onPage={onPage}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={onSort}
        rowsPerPageOptions={[10, 25, 50]}
        loading={isLoading}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={setGlobalFilterValue}
            searchPlaceholder={t("admin.daily_trip_log.search_placeholder")}
          />
        }
        stripedRows
        showGridlines
        emptyMessage={t("admin.daily_trip_log.empty_message")}
        className="p-datatable-sm"
        detailFields={detailFields}
        renderDetail={renderProgress}
      >
        <Column
          header={t("common.s_no")}
          // In lazy mode rowIndex already counts from the page's first record.
          body={(_: EnrichedTripLog, { rowIndex }: { rowIndex: number }) => rowIndex + 1}
          style={{ width: "4.5rem" }}
        />
        <Column
          field="trip_date"
          header={t("admin.daily_trip_log.trip_date")}
          sortable
          body={(row: EnrichedTripLog) => (
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{row.trip_date ?? "-"}</p>
              <p className="break-all text-xs text-gray-500">{row.unique_id}</p>
            </div>
          )}
        />
        <Column
          field="_vehicle"
          header={t("admin.daily_trip_log.col.crew_vehicle")}
          body={(row: EnrichedTripLog) => (
            <div className="min-w-0 space-y-0.5 text-xs">
              <p className="truncate font-mono text-[12px] font-semibold text-gray-800 dark:text-gray-100">{row._vehicle || "-"}</p>
              <p
                className="truncate text-gray-600 dark:text-gray-300"
                title={`${t("admin.daily_trip_log.driver")}: ${row._driver || "-"} · ${t("admin.daily_trip_log.operator")}: ${row._operator || "-"}`}
              >
                {row._driver || "-"}
                <span className="text-gray-300"> · </span>
                {row._operator || "-"}
              </p>
              {row.breakdown_info ? (
                <StatusBadge tone={row.breakdown_info.approval_status === "APPROVED" ? "info" : "warning"}>
                  {t("admin.daily_trip_log.breakdown", "Breakdown")}
                </StatusBadge>
              ) : null}
            </div>
          )}
        />
        {columnState.isVisible("route") && (
          <Column
            field="_assignment"
            header={t("admin.daily_trip_log.col.route_plan", "Route / plan")}
            body={(row: EnrichedTripLog) => (
              <div className="min-w-0">
                <p className="break-all text-sm font-semibold text-gray-800 dark:text-gray-100">{row._assignment || "-"}</p>
                <p className="truncate text-xs text-gray-500" title={row._location}>{row._location}</p>
                {row._alt_template ? (
                  <p className="truncate text-[11px] font-medium text-amber-700 dark:text-amber-300" title={t("admin.daily_trip_log.alt_template_title")}>
                    {row._base_template} → {row._alt_template}
                  </p>
                ) : null}
              </div>
            )}
          />
        )}
        {columnState.isVisible("time") && (
          <Column
            field="actual_start_time"
            header={t("admin.daily_trip_log.col.time")}
            style={{ width: "8.5rem" }}
            body={(row: EnrichedTripLog) =>
              row.actual_start_time || row.actual_end_time ? (
                <div className="text-xs tabular-nums text-gray-700 dark:text-gray-200">
                  <p>
                    <i className="pi pi-play mr-1 text-[9px] text-success-600" />
                    {formatTimeOnly(row.actual_start_time)}
                  </p>
                  <p>
                    <i className="pi pi-stop mr-1 text-[9px] text-red-400" />
                    {formatTimeOnly(row.actual_end_time)}
                  </p>
                </div>
              ) : (
                <span className="text-xs text-gray-400">—</span>
              )
            }
          />
        )}
        {columnState.isVisible("weight") && (
          <Column
            field="collected_weight_kg"
            header={t("admin.daily_trip_log.col.weight")}
            sortable
            body={(row: EnrichedTripLog) => weightCell(row) ?? <span className="text-sm text-gray-400">—</span>}
          />
        )}
        {columnState.isVisible("waste") && (
          <Column field="_waste" header={t("common.waste_type")} body={wasteCell} />
        )}
        <Column
          field="log_status"
          header={t("common.status")}
          sortable
          style={{ width: "9.5rem" }}
          body={(row: EnrichedTripLog) => (
            <div className="flex flex-col items-start gap-1">
              <Badge value={row.log_status} />
              {row.collection_status ? (
                <CollectionStatusBadge value={row.collection_status} live={isLiveTrip(row)} />
              ) : null}
            </div>
          )}
        />
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {modalState && (
        <TripLogModal
          row={modalState.row}
          mode={modalState.mode}
          onClose={() => setModalState(null)}
          onConfirm={handleVerifyConfirm}
          isLoading={isVerifying}
        />
      )}
    </div>
  );
}
