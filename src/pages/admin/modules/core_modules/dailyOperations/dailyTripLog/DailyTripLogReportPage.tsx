import type { DailyTripLogRecord, TripLogCaptureImage, WasteTypeBreakdownItem } from "./types";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { ArrowLeft, Building2, Home, MapPin, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  type StatusBadgeTone,
} from "@/components/common/kit";
import { DataTable } from "@/components/common/SafeDataTable";
import { Column } from "primereact/column";

import { dailyTripHouseholdCollectionApi, dailyTripLogApi } from "@/helpers/admin";
import { normalizeList } from "@/utils/forms";
import { formatCollectionTime } from "./collectionTime";
import { formatTimeOnly } from "@/utils/formatTime";
import { FilterBar } from "@/components/common/FilterBar";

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

const computeCollectedWeight = (collectionPoints?: DailyTripLogRecord["collection_points"]): number => {
  return (collectionPoints ?? []).reduce((sum, cp) => {
    if (cp?.collected_weight_kg === null || cp?.collected_weight_kg === undefined) return sum;
    const weight = Number(cp.collected_weight_kg);
    return sum + (Number.isFinite(weight) ? weight : 0);
  }, 0);
};

const householdWasteBreakdown = (row: any): WasteTypeBreakdownItem[] => {
  const existing = row?.waste_type_breakdown;
  if (Array.isArray(existing) && existing.length > 0) return existing;

  const source = row?.waste_breakdown ?? row;
  return [
    ["wet_waste", "Wet Waste"],
    ["dry_waste", "Dry Waste"],
    ["mixed_waste", "Mixed Waste"],
    ["sanitary_waste", "Sanitary Waste"],
  ].flatMap(([field, label]) => {
    const value = Number(source?.[field]);
    return Number.isFinite(value) && value > 0
      ? [{ waste_type_name: label, collected_weight_kg: value }]
      : [];
  });
};

const normalizeHouseholdRows = (rows: any[]): NonNullable<DailyTripLogRecord["household_collections"]> =>
  rows
    .map((row) => {
      const customer = row?.customer ?? {};
      const customerName = row?.customer_name ?? customer?.customer_name ?? row?.customer?.name ?? null;
      const customerUniqueId = row?.customer_unique_id ?? row?.customer_id ?? customer?.unique_id ?? null;
      const statusEvidenceUrl = row?.status_evidence_image_url;
      const captureImages = Array.isArray(row?.capture_images) && row.capture_images.length > 0
        ? row.capture_images
        : statusEvidenceUrl
          ? [{
              url: statusEvidenceUrl,
              household_collection_id: row?.unique_id,
              trip_household_collection_id: row?.unique_id,
              image_type: "status_evidence",
            }]
          : undefined;

      return {
        unique_id: row?.unique_id,
        waste_collection_id: row?.waste_collection_id ?? null,
        // Preserve the API's stop category so household and bulk-waste
        // generator rows are rendered in their respective report sections.
        collection_type: row?.collection_type,
        sequence: row?.sequence,
        customer_name: customerName,
        customer_unique_id: customerUniqueId,
        is_collected: Boolean(row?.is_collected),
        collected_weight_kg: row?.collected_weight_kg ?? row?.waste_breakdown?.total_quantity ?? null,
        wet_waste: row?.wet_waste ?? row?.waste_breakdown?.wet_waste ?? null,
        dry_waste: row?.dry_waste ?? row?.waste_breakdown?.dry_waste ?? null,
        mixed_waste: row?.mixed_waste ?? row?.waste_breakdown?.mixed_waste ?? null,
        sanitary_waste: row?.sanitary_waste ?? row?.waste_breakdown?.sanitary_waste ?? null,
        waste_type_breakdown: householdWasteBreakdown(row),
        collected_at: row?.collected_at ?? null,
        status: row?.status,
        capture_images: captureImages,
      };
    })
    .filter((row) => row.unique_id || row.customer_name || row.customer_unique_id);

const SectionLabel = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.08em] text-green-700 dark:text-green-300">{children}</p>
);

const InfoRow = ({ label, value }: { label: string; value?: string | number | null }) => (
  <div className="flex min-w-0 gap-2 text-[13px]">
    <span className="w-36 shrink-0 text-gray-500 dark:text-gray-400">{label}</span>
    <span className="min-w-0 break-words font-semibold text-gray-900 dark:text-gray-100">{value ?? "-"}</span>
  </div>
);

/* Card shell shared by the summary blocks and the stop tables. */
const CARD_CLASS = "rounded-xl border border-border bg-card p-4";

const WasteChips = ({ items }: { items?: WasteTypeBreakdownItem[] }) => {
  if (!items || items.length === 0) return <span className="text-xs text-gray-400">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((item, index) => (
        <span
          key={`${item.waste_type_name}-${index}`}
          className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
        >
          {item.waste_type_name ?? "—"}
          <span className="font-semibold">
            {item.collected_weight_kg != null ? `${Number(item.collected_weight_kg).toFixed(2)} kg` : "—"}
          </span>
        </span>
      ))}
    </div>
  );
};

// Name each photo by its waste type ("Wet Waste"), or "Evidence" for a
// Not Available / Collect Later photo; otherwise fall back to a number.
const imageLabel = (image: TripLogCaptureImage, index: number, total: number, t: TFunction): string => {
  // Secondary-bin stops: before / after photos of the bin.
  if (image.image_type === "before") return t("admin.daily_trip_log.before");
  if (image.image_type === "after") return t("admin.daily_trip_log.after");
  if (image.waste_type_name) return String(image.waste_type_name);
  if (image.image_type === "status_evidence") return t("admin.daily_trip_log.evidence");
  return total === 1 ? t("admin.daily_trip_log.view_image") : t("admin.daily_trip_log.image_number", { number: index + 1 });
};

const CollectionImageLinks = ({ images }: { images?: TripLogCaptureImage[] }) => {
  const { t } = useTranslation();
  const availableImages = (images ?? []).filter((image) => Boolean(image.url));
  if (availableImages.length === 0) {
    return <span className="text-xs text-gray-400">—</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {availableImages.map((image, index) => (
        <a
          key={`${image.url}-${index}`}
          href={image.url}
          target="_blank"
          rel="noreferrer"
          title={t("admin.daily_trip_log.open_image", { label: imageLabel(image, index, availableImages.length, t) })}
          className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 hover:text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
        >
          <i className="pi pi-image text-xs" aria-hidden="true" />
          {imageLabel(image, index, availableImages.length, t)}
        </a>
      ))}
    </div>
  );
};

type ImageCollectionRow = {
  unique_id?: string;
  waste_collection_id?: string | null;
  waste_type_breakdown?: WasteTypeBreakdownItem[];
  capture_images?: TripLogCaptureImage[];
  status_evidence_image_url?: string | null;
};

const imageCollectionIds = (image: TripLogCaptureImage): string[] =>
  [
    image.collection_id,
    image.waste_collection_id,
    image.household_collection_id,
    image.trip_household_collection_id,
    image.collection_point_id,
    image.trip_collection_point_id,
    image.bin_collection_event_id,
  ]
    .filter((value): value is string => value !== null && value !== undefined)
    .map(String);

const sameWeight = (
  imageWeight: TripLogCaptureImage["weight"],
  breakdownWeight: WasteTypeBreakdownItem["collected_weight_kg"],
) => {
  const left = Number(imageWeight);
  const right = Number(breakdownWeight);
  return Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) < 0.001;
};

/**
 * Newer API responses can return capture_images on each collection row.
 * Older responses aggregate them at trip level, so allocate those images back
 * to their collection using IDs first and waste type/weight as a fallback.
 */
const mapImagesToCollections = (
  rows: ImageCollectionRow[],
  tripImages?: TripLogCaptureImage[],
): Map<string, TripLogCaptureImage[]> => {
  const images = tripImages ?? [];
  const usedImageIndexes = new Set<number>();
  const result = new Map<string, TripLogCaptureImage[]>();

  rows.forEach((collection, rowIndex) => {
    const rowKey = collection.unique_id ?? `collection-${rowIndex}`;
    const nestedImages = (collection.capture_images ?? []).filter((image) => Boolean(image.url));
    if (nestedImages.length > 0) {
      result.set(rowKey, nestedImages);
      const nestedUrls = new Set(nestedImages.map((image) => image.url));
      images.forEach((image, imageIndex) => {
        if (nestedUrls.has(image.url)) usedImageIndexes.add(imageIndex);
      });
      return;
    }

    const collectionIds = new Set(
      [collection.unique_id, collection.waste_collection_id]
        .filter((value): value is string => Boolean(value))
        .map(String),
    );
    const explicitlyLinked = images
      .map((image, imageIndex) => ({ image, imageIndex }))
      .filter(
        ({ image, imageIndex }) =>
          !usedImageIndexes.has(imageIndex) &&
          imageCollectionIds(image).some((id) => collectionIds.has(id)),
      );

    if (explicitlyLinked.length > 0) {
      explicitlyLinked.forEach(({ imageIndex }) => usedImageIndexes.add(imageIndex));
      result.set(rowKey, explicitlyLinked.map(({ image }) => image));
      return;
    }

    const matchedImages: TripLogCaptureImage[] = [];
    (collection.waste_type_breakdown ?? []).forEach((waste) => {
      const matchingIndex = images.findIndex((image, imageIndex) => {
        if (usedImageIndexes.has(imageIndex)) return false;
        const sameWasteType =
          !waste.waste_type_id ||
          !image.waste_type_id ||
          String(image.waste_type_id) === String(waste.waste_type_id);
        return sameWasteType && sameWeight(image.weight, waste.collected_weight_kg);
      });
      if (matchingIndex >= 0) {
        usedImageIndexes.add(matchingIndex);
        matchedImages.push(images[matchingIndex]);
      }
    });

    result.set(rowKey, matchedImages);
  });

  return result;
};

const STATUS_TONES: Record<string, StatusBadgeTone> = {
  Draft: "neutral",
  Submitted: "info",
  Unverified: "warning",
  Verified: "success",
};

const COLLECTION_STATUS_TONES: Record<string, StatusBadgeTone> = {
  "Not Started": "danger",
  "In Progress": "info",
  Completed: "success",
};

const TripStatusText = ({ value }: { value?: string }) => {
  const { t } = useTranslation();
  if (!value) return <>-</>;
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return <>{t(`admin.daily_trip_log.status.${slug}`, { defaultValue: value })}</>;
};

const Badge = ({ value }: { value?: string }) => (
  <StatusBadge tone={STATUS_TONES[value ?? ""] ?? "neutral"}>
    <TripStatusText value={value} />
  </StatusBadge>
);

const CollectionStatusBadge = ({ value, live = false }: { value?: string; live?: boolean }) => (
  <StatusBadge tone={COLLECTION_STATUS_TONES[value ?? ""] ?? "neutral"} pulse={live}>
    <TripStatusText value={value} />
  </StatusBadge>
);

const STOP_STATUS_TONES: Record<string, StatusBadgeTone> = {
  Pending: "neutral",
  Collected: "success",
  Skipped: "warning",
  "In Progress": "info",
  Missed: "danger",
  "Not Available": "danger",
  "Collect Later": "warning",
};

const StopStatusBadge = ({ value }: { value?: string }) => (
  <StatusBadge tone={STOP_STATUS_TONES[value ?? ""] ?? "neutral"} pulse={value === "In Progress"}>
    <TripStatusText value={value} />
  </StatusBadge>
);

/* ─────────────────────────────────────────────────────
   Daily Trip Log — detailed report page (single trip)
───────────────────────────────────────────────────── */
/** Case-insensitive "contains" over a few text values of a row. */
const rowMatches = (term: string, ...values: unknown[]) => {
  const needle = term.trim().toLowerCase();
  return !needle || values.some((value) => String(value ?? "").toLowerCase().includes(needle));
};

export default function DailyTripLogReportPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();

  // .../:id/report -> strip the last two segments to get back to the list.
  const listPath = location.pathname.replace(/\/[^/]+\/report\/?$/, "");

  const [row, setRow] = useState<DailyTripLogRecord | null>(null);
  const [loading, setLoading] = useState(true);
  // Per-table search boxes (rows are already loaded; filtered in the browser).
  const [hhQuery, setHhQuery] = useState("");
  const [bulkQuery, setBulkQuery] = useState("");
  const [cpQuery, setCpQuery] = useState("");

  useEffect(() => {
    if (!id) return;
    let mounted = true;
    (dailyTripLogApi.read(id) as Promise<DailyTripLogRecord>)
      .then(async (data) => {
        const tripAssignmentId = data.trip_assignment?.unique_id ?? data.trip_assignment_id;
        if (!tripAssignmentId) {
          if (mounted) setRow({
            ...data,
            household_collections: normalizeHouseholdRows(data.household_collections ?? []),
          });
          return;
        }

        const canonicalHouseholdRows = await dailyTripHouseholdCollectionApi
          .readAll({ params: { trip_assignment_id: String(tripAssignmentId) } })
          .then((res: any) => normalizeHouseholdRows(normalizeList<any>(res)))
          .catch(() => []);

        if (mounted) setRow({
          ...data,
          household_collections: canonicalHouseholdRows.length > 0
            ? canonicalHouseholdRows
            : normalizeHouseholdRows(data.household_collections ?? []),
        });
      })
      .catch((err) => {
        if (mounted)
          Swal.fire({ icon: "error", title: t("common.error"), text: extractError(err) ?? String(err) });
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [id, t]);

  if (loading) {
    return <div className="p-6 text-sm text-gray-500 dark:text-gray-400">{t("admin.daily_trip_log.loading_report")}</div>;
  }

  if (!row) {
    return (
      <div className="p-3 sm:p-4">
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{t("admin.daily_trip_log.not_found")}</p>
        <Button type="button" variant="outline" className="rounded-lg" onClick={() => navigate(listPath)}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {t("admin.daily_trip_log.back_to_list")}
        </Button>
      </div>
    );
  }

  // Several stops can share one collection point (one per bin), so key each
  // row by its own trip stop id rather than the collection point id.
  const cps = (row.collection_points ?? []).map((cp, index) => ({
    ...cp,
    _row_key: cp.trip_collection_point_id ?? cp.unique_id ?? `cp-${index}`,
  }));
  const hhCollections = row.household_collections ?? [];
  // Split household collections into household and bulk waste generator
  const householdCollections = hhCollections.filter(
    (hh) => hh.collection_type === "household_collection" || !hh.collection_type,
  );
  const bulkWasteGeneratorCollections = hhCollections.filter(
    (hh) => hh.collection_type === "bulk_waste_collection",
  );
  const st = row.staff_template;
  const wasteTypeName =
    Array.isArray(row.waste_types_detail) && row.waste_types_detail.length > 0
      ? row.waste_types_detail.map((wt) => wt.waste_type_name).filter(Boolean).join(", ")
      : row.waste_type?.waste_type_name ?? "-";
  const wasteTypeBreakdown = Array.isArray(row.waste_type_breakdown) ? row.waste_type_breakdown : [];
  const collectedWeightFromPoints = computeCollectedWeight(cps);
  const overallTotal = collectedWeightFromPoints + Number(row.household_collected_weight_kg ?? 0);
  const wardSource = Array.isArray(row.wards_detail) && row.wards_detail.length > 0
    ? row.wards_detail
    : Array.isArray(row.ward)
      ? row.ward
      : row.ward
        ? [row.ward]
        : [];
  const wardNames = wardSource.map((ward: any) => ward?.ward_name).filter(Boolean).join(", ");
  const householdImages = mapImagesToCollections(hhCollections, row.capture_images);
  // Trip is live while collection is in progress, or started but not ended.
  const isLive =
    row.collection_status === "In Progress" ||
    (Boolean(row.actual_start_time) && !row.actual_end_time);
  const householdCollected = householdCollections.filter((hh) => hh.is_collected).length;
  const bulkCollected = bulkWasteGeneratorCollections.filter((hh) => hh.is_collected).length;
  const cpCollected = cps.filter((cp) => cp.is_collected).length;
  const collectionPointImages = mapImagesToCollections(
    cps.map((cp) => ({ ...cp, unique_id: cp._row_key })),
    row.capture_images,
  );

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.daily_trip_log.report_title")}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>{row.unique_id}</span>
            <Badge value={row.log_status} />
            <CollectionStatusBadge value={row.collection_status} live={isLive} />
          </span>
        }
        actions={
          <Button type="button" variant="outline" className="h-9 rounded-lg" onClick={() => navigate(listPath)}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {t("admin.daily_trip_log.back_to_list")}
          </Button>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Scale}
          tone="primary"
          label={t("admin.daily_trip_log.total_weight")}
          value={overallTotal}
          decimals={2}
          suffix=" kg"
        />
        <StatCard
          index={1}
          icon={MapPin}
          tone="blue"
          label={t("admin.daily_trip_log.collection_points")}
          value={cpCollected}
          trend={t("admin.daily_trip_log.report_stat_of_total", "of {{total}} collected", { total: cps.length })}
          trendTone={cps.length > 0 && cpCollected < cps.length ? "amber" : "neutral"}
        />
        <StatCard
          index={2}
          icon={Home}
          tone="secondary"
          label={t("admin.daily_trip_log.household_collections")}
          value={householdCollected}
          trend={t("admin.daily_trip_log.report_stat_of_total", "of {{total}} collected", { total: householdCollections.length })}
          trendTone={householdCollections.length > 0 && householdCollected < householdCollections.length ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Building2}
          tone="amber"
          label={t("admin.daily_trip_log.bulk_waste_generator")}
          value={bulkCollected}
          trend={t("admin.daily_trip_log.report_stat_of_total", "of {{total}} collected", { total: bulkWasteGeneratorCollections.length })}
          trendTone={bulkWasteGeneratorCollections.length > 0 && bulkCollected < bulkWasteGeneratorCollections.length ? "amber" : "neutral"}
        />
      </StatGrid>

      {/* Trip / Location / Staff summary */}
      <div className="mb-4 grid grid-cols-1 gap-3.5 sm:mb-5 lg:grid-cols-3">
        <div className={CARD_CLASS}>
          <SectionLabel>{t("admin.daily_trip_log.trip_details")}</SectionLabel>
          <div className="flex flex-col gap-1.5">
            <InfoRow label={t("admin.daily_trip_log.trip_assignment")} value={row.trip_assignment?.display_code ?? row.trip_assignment_id} />
            <InfoRow label={t("common.date")} value={row.trip_date} />
            <InfoRow label={t("admin.daily_trip_log.collection_status")} value={row.collection_status} />
            <InfoRow label={t("common.waste_type")} value={wasteTypeName} />
            <InfoRow label={t("common.vehicle")} value={(row.vehicle as any)?.vehicle_no} />
            <InfoRow label={t("admin.daily_trip_log.start_time")} value={formatTimeOnly(row.actual_start_time)} />
            <InfoRow label={t("admin.daily_trip_log.end_time")} value={formatTimeOnly(row.actual_end_time)} />
          </div>
        </div>

        <div className={CARD_CLASS}>
          <SectionLabel>{t("common.location")}</SectionLabel>
          <div className="flex flex-col gap-1.5">
            <InfoRow label={t("common.district")} value={row.location?.district} />
            <InfoRow label={t("common.city")} value={row.location?.city} />
            <InfoRow label={t("common.panchayat")} value={row.panchayat?.panchayat_name ?? row.location?.panchayat} />
            <InfoRow label={t("common.zone")} value={row.zone?.zone_name ?? row.trip_assignment?.zone?.zone_name ?? row.location?.zone} />
            <InfoRow label={t("common.ward")} value={wardNames} />
          </div>
        </div>

        <div className={CARD_CLASS}>
          <SectionLabel>{t("admin.daily_trip_log.staff")}</SectionLabel>
          {st?.base ? (
            <div className="flex flex-col gap-1.5">
              <InfoRow label={t("admin.daily_trip_log.driver")} value={st.base.driver?.employee_name} />
              <InfoRow label={t("admin.daily_trip_log.operator")} value={st.base.operator?.employee_name} />
              {st.alt && (
                <>
                  <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">{t("admin.daily_trip_log.alt_template")}: {st.alt.display_code}</p>
                  <InfoRow label={t("admin.daily_trip_log.driver")} value={st.alt.driver?.employee_name} />
                  <InfoRow label={t("admin.daily_trip_log.operator")} value={st.alt.operator?.employee_name} />
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <InfoRow label={t("admin.daily_trip_log.driver")} value={row.driver?.employee_name} />
              <InfoRow label={t("admin.daily_trip_log.operator")} value={row.operator?.employee_name} />
            </div>
          )}
        </div>
      </div>

      {/* Totals */}
      {wasteTypeBreakdown.length > 0 && (
        <div className={`${CARD_CLASS} mb-4 sm:mb-5`}>
          <SectionLabel>{t("admin.daily_trip_log.waste_breakdown")}</SectionLabel>
          <WasteChips items={wasteTypeBreakdown} />
        </div>
      )}

      {/* Collection Points AND Household/Bulk Collections — displayed when data exists */}
      {/* Household Collections */}
      {householdCollections.length > 0 && (
        <div className={`${CARD_CLASS} mb-4 sm:mb-5`}>
          <SectionLabel>
            {t("admin.daily_trip_log.household_collections")}
            <span className="ml-1 font-medium normal-case tracking-normal text-gray-400">
              — {t("admin.daily_trip_log.collected_of_total", { collected: householdCollections.filter((hh) => hh.is_collected).length, total: householdCollections.length })}
            </span>
          </SectionLabel>
          <DataTable
            value={householdCollections.filter((item: any) => rowMatches(hhQuery, item.customer_name, item.customer_unique_id, item.status, item.sequence))}
            toolbar="modern"
            header={
              <FilterBar
                searchValue={hhQuery}
                onSearchChange={setHhQuery}
                searchPlaceholder={t("common.search_placeholder")}
              />
            }
            dataKey="unique_id"
            className="p-datatable-sm"
            fitWidth
            localData
            exportable={false}
            paginator
            rows={10}
            rowsPerPageOptions={[10, 25, 50]}
          >
            <Column field="sequence" header="#" style={{ width: "5%" }} />
            <Column
              header={t("common.customer")}
              style={{ width: "25%" }}
              body={(hh: any) => hh.customer_name ?? hh.customer_unique_id ?? "-"}
            />
            <Column
              header={t("admin.daily_trip_log.waste_breakdown")}
              style={{ width: "35%" }}
              body={(hh: any) => <WasteChips items={hh.waste_type_breakdown} />}
            />
            <Column
              header={t("admin.daily_trip_log.export.collection_time")}
              style={{ width: "13%" }}
              body={(hh: any) => formatCollectionTime(hh.collected_at)}
            />
            <Column
              header={t("admin.daily_trip_log.image")}
              style={{ width: "11%" }}
              body={(hh: any) => (
                <CollectionImageLinks
                  images={householdImages.get(hh.unique_id) ?? hh.capture_images}
                />
              )}
            />
            <Column
              header={t("common.status")}
              style={{ width: "11%" }}
              body={(hh: any) => <StopStatusBadge value={hh.status} />}
            />
          </DataTable>
        </div>
      )}
      {/* Bulk Waste Generator Collections */}
      {bulkWasteGeneratorCollections.length > 0 && (
        <div className={`${CARD_CLASS} mb-4 sm:mb-5`}>
          <SectionLabel>
            {t("admin.daily_trip_log.bulk_waste_generator")}
            <span className="ml-1 font-medium normal-case tracking-normal text-gray-400">
              — {t("admin.daily_trip_log.collected_of_total", { collected: bulkWasteGeneratorCollections.filter((hh) => hh.is_collected).length, total: bulkWasteGeneratorCollections.length })}
            </span>
          </SectionLabel>
          <DataTable
            value={bulkWasteGeneratorCollections.filter((item: any) => rowMatches(bulkQuery, item.customer_name, item.customer_unique_id, item.status, item.sequence))}
            toolbar="modern"
            header={
              <FilterBar
                searchValue={bulkQuery}
                onSearchChange={setBulkQuery}
                searchPlaceholder={t("common.search_placeholder")}
              />
            }
            dataKey="unique_id"
            className="p-datatable-sm"
            fitWidth
            localData
            exportable={false}
            paginator
            rows={10}
            rowsPerPageOptions={[10, 25, 50]}
          >
            <Column field="sequence" header="#" style={{ width: "5%" }} />
            <Column
              header={t("common.customer")}
              style={{ width: "25%" }}
              body={(hh: any) => hh.customer_name ?? hh.customer_unique_id ?? "-"}
            />
            <Column
              header={t("admin.daily_trip_log.waste_breakdown")}
              style={{ width: "35%" }}
              body={(hh: any) => <WasteChips items={hh.waste_type_breakdown} />}
            />
            <Column
              header={t("admin.daily_trip_log.export.collection_time")}
              style={{ width: "13%" }}
              body={(hh: any) => formatCollectionTime(hh.collected_at)}
            />
            <Column
              header={t("admin.daily_trip_log.image")}
              style={{ width: "11%" }}
              body={(hh: any) => (
                <CollectionImageLinks
                  images={householdImages.get(hh.unique_id) ?? hh.capture_images}
                />
              )}
            />
            <Column
              header={t("common.status")}
              style={{ width: "11%" }}
              body={(hh: any) => <StopStatusBadge value={hh.status} />}
            />
          </DataTable>
        </div>
      )}
      {/* Collection Points */}
      {cps.length > 0 && (
        <div className={`${CARD_CLASS} mb-4 sm:mb-5`}>
          <SectionLabel>
            {t("admin.daily_trip_log.collection_points")}
            {cps.length > 0 && (
              <span className="ml-1 font-medium normal-case tracking-normal text-gray-400">
                — {t("admin.daily_trip_log.collected_of_total", { collected: cps.filter((cp) => cp.is_collected).length, total: cps.length })}
              </span>
            )}
          </SectionLabel>
          <DataTable
            value={cps.filter((item: any) => rowMatches(cpQuery, item.cp_name, item.status, item.sequence))}
            toolbar="modern"
            header={
              <FilterBar
                searchValue={cpQuery}
                onSearchChange={setCpQuery}
                searchPlaceholder={t("common.search_placeholder")}
              />
            }
            dataKey="_row_key"
            className="p-datatable-sm"
            fitWidth
            localData
            exportable={false}
            emptyMessage={t("admin.daily_trip_log.no_collection_points")}
            paginator
            rows={10}
            rowsPerPageOptions={[10, 25, 50]}
          >
            <Column field="sequence" header="#" style={{ width: "5%" }} />
            <Column
              field="cp_name"
              header={t("admin.daily_trip_log.export.point_type_collection_point")}
              style={{ width: "32%" }}
            />
            <Column
              header={t("admin.daily_trip_log.waste_breakdown")}
              style={{ width: "38%" }}
              body={(cp: any) => <WasteChips items={cp.waste_type_breakdown} />}
            />
            <Column
              header={t("admin.daily_trip_log.export.collection_time")}
              style={{ width: "13%" }}
              body={(cp: any) => formatCollectionTime(cp.collected_at)}
            />
            <Column
              header={t("admin.daily_trip_log.image")}
              style={{ width: "12%" }}
              body={(cp: any) => (
                <CollectionImageLinks
                  images={
                    (collectionPointImages.get(cp._row_key)?.length
                      ? collectionPointImages.get(cp._row_key)
                      : cp.capture_images?.length
                        ? cp.capture_images
                        : cp.status_evidence_image_url
                          ? [{
                              url: cp.status_evidence_image_url,
                              trip_collection_point_id: cp.trip_collection_point_id,
                              waste_type_name: cp.waste_type_breakdown?.[0]?.waste_type_name,
                              image_type: "status_evidence",
                            }]
                          : undefined)
                  }
                />
              )}
            />
            <Column
              header={t("common.status")}
              style={{ width: "13%" }}
              body={(cp: any) => <StopStatusBadge value={cp.status} />}
            />
          </DataTable>
        </div>
      )}

    </div>
  );
}
