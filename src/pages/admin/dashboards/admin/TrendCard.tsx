import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChartColumn } from "lucide-react";

import { cn } from "@/lib/utils";
import type { DailyRow } from "../types";
import { byMonth, monthLabel, num, shortDay, weight } from "../dashboardUtils";
import { BAR, type Tone } from "./tones";
import { Card, Skeleton, Tabs, mutedText } from "./ui";

type Metric = "waste" | "trips" | "issues";
type Part = { key: string; label: string; tone: Tone; value: (r: DailyRow) => number };

/** One chart, three lenses: waste (household + bins), trips (completed vs
 * scheduled) and issues (complaints + breakdowns). Day buckets, or month
 * buckets past two months. */
export function TrendCard({ daily, loading }: { daily: DailyRow[]; loading: boolean }) {
  const { t } = useTranslation();
  const [metric, setMetric] = useState<Metric>("waste");
  const [hover, setHover] = useState<number | null>(null);

  const monthly = daily.length > 62;
  const rows = useMemo(
    () =>
      monthly
        ? byMonth(daily).map((m) => ({ ...m, label: monthLabel(m.month) }))
        : daily.map((d) => ({ ...d, label: shortDay(d.date) })),
    [daily, monthly],
  );

  const parts: Part[] =
    metric === "waste"
      ? [
          { key: "h", label: t("admin.dashboards.household", "Household"), tone: "primary", value: (r) => r.household_kg },
          { key: "b", label: t("admin.dashboards.bins", "Bins"), tone: "amber", value: (r) => r.bin_kg },
        ]
      : metric === "trips"
        ? [
            { key: "c", label: t("admin.dashboards.completed", "Completed"), tone: "primary", value: (r) => r.trips_completed },
            { key: "p", label: t("admin.dashboards.not_completed", "Not completed"), tone: "neutral", value: (r) => Math.max(r.trips - r.trips_completed, 0) },
          ]
        : [
            { key: "c", label: t("admin.dashboards.complaints", "Complaints"), tone: "amber", value: (r) => r.complaints },
            { key: "b", label: t("admin.dashboards.breakdowns", "Breakdowns"), tone: "red", value: (r) => r.breakdowns },
          ];
  const format = metric === "waste" ? weight : num;
  const totals = rows.map((r) => parts.reduce((sum, p) => sum + p.value(r), 0));
  const max = Math.max(...totals, 0);
  const sum = totals.reduce((a, b) => a + b, 0);
  const avg = rows.length ? sum / rows.length : 0;
  // Keep about eight axis labels whatever the bucket count.
  const every = Math.max(1, Math.ceil(rows.length / 8));
  const shown = hover ?? null;

  return (
    <Card
      title={t("admin.dashboards.new.trend", "Collection trend")}
      icon={ChartColumn}
      actions={
        <Tabs
          label={t("admin.dashboards.new.trend", "Collection trend")}
          value={metric}
          onChange={setMetric}
          items={[
            { key: "waste", label: t("admin.dashboards.waste", "Waste") },
            { key: "trips", label: t("admin.dashboards.trips", "Trips") },
            { key: "issues", label: t("admin.dashboards.issues", "Issues") },
          ]}
        />
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-1">
        <div>
          <div className={cn("text-[12px]", mutedText)}>{t("admin.dashboards.new.period_total", "Period total")}</div>
          <div className="text-[22px] font-bold leading-tight tabular-nums text-[var(--admin-text)]">
            {loading ? <Skeleton className="h-6 w-24" /> : format(sum)}
          </div>
        </div>
        <div>
          <div className={cn("text-[12px]", mutedText)}>
            {monthly ? t("admin.dashboards.new.avg_month", "Avg. per month") : t("admin.dashboards.new.avg_day", "Avg. per day")}
          </div>
          <div className="text-[15px] font-semibold tabular-nums text-[var(--admin-text)]">{loading ? "…" : format(avg)}</div>
        </div>
        <ul className="m-0 ml-auto flex list-none gap-3 p-0">
          {parts.map((p) => (
            <li key={p.key} className={cn("inline-flex items-center gap-1.5 text-[12px]", mutedText)}>
              <span className={cn("h-2.5 w-2.5 rounded-sm", BAR[p.tone])} aria-hidden="true" />
              {p.label}
            </li>
          ))}
        </ul>
      </div>

      {loading && !rows.length ? (
        <Skeleton className="h-[190px] w-full rounded-xl" />
      ) : !rows.length || max === 0 ? (
        <div className={cn("grid h-[190px] place-items-center rounded-xl bg-[var(--admin-surfaceMuted)] text-[13px]", mutedText)}>
          {t("admin.dashboards.no_data", "No data for this period")}
        </div>
      ) : (
        <div className="relative" onMouseLeave={() => setHover(null)}>
          {shown !== null ? (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] px-2.5 py-1.5 text-[12px] shadow-md"
              style={{ left: `${((shown + 0.5) / rows.length) * 100}%` }}
            >
              <div className="font-semibold text-[var(--admin-text)]">{rows[shown].label}</div>
              {parts.map((p) => (
                <div key={p.key} className={cn("flex items-center gap-1.5", mutedText)}>
                  <span className={cn("h-2 w-2 rounded-sm", BAR[p.tone])} aria-hidden="true" />
                  {p.label}: <span className="font-semibold text-[var(--admin-text)]">{format(p.value(rows[shown]))}</span>
                </div>
              ))}
            </div>
          ) : null}
          <div className="flex h-[190px] items-end gap-[3px] border-b border-[var(--admin-border)] sm:gap-1.5">
            {rows.map((row, i) => (
              <button
                key={row.label + i}
                type="button"
                aria-label={`${row.label}: ${format(totals[i])}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="group flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    "flex w-full flex-col-reverse overflow-hidden rounded-t-md transition-opacity",
                    hover !== null && hover !== i && "opacity-45",
                  )}
                  style={{ height: `${max ? (totals[i] / max) * 100 : 0}%` }}
                >
                  {parts.map((p) => {
                    const v = p.value(row);
                    return v > 0 ? (
                      <span key={p.key} className={cn("block w-full", BAR[p.tone])} style={{ height: `${(v / totals[i]) * 100}%` }} />
                    ) : null;
                  })}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex gap-[3px] sm:gap-1.5">
            {rows.map((row, i) => (
              <span key={row.label + i} className={cn("min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[10.5px]", mutedText, i % (every * 2) !== 0 && "max-sm:invisible")}>
                {i % every === 0 ? row.label : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
