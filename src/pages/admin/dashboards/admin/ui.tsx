// Building blocks for the redesigned Admin Dashboard. Colours come only from
// the theme: Tailwind `green-*` (remapped to the brand blue), status scales
// (amber/red/success) and the `--admin-*` surface tokens.

import type { ReactNode } from "react";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";
import { BAR, CHIP, type Tone } from "./tones";

export const cardClass =
  "rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] shadow-sm";
export const mutedText = "text-[var(--admin-mutedText)]";

/** White card with an icon title row, optional right-side actions and an
 * optional "Open …" footer link to the module. */
export function Card({
  title,
  icon: Icon,
  tone = "primary",
  actions,
  footer,
  className,
  children,
}: {
  title: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  actions?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn(cardClass, "flex h-full min-w-0 flex-col p-4 sm:p-5", className)}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 flex min-w-0 items-center gap-2.5 text-[15px] font-semibold text-[var(--admin-text)]">
          {Icon ? (
            <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", CHIP[tone])}>
              <Icon size={16} aria-hidden="true" />
            </span>
          ) : null}
          <span className="truncate">{title}</span>
        </h2>
        {actions}
      </header>
      <div className="min-w-0 flex-1">{children}</div>
      {footer ? <footer className="mt-4 border-t border-[var(--admin-border)] pt-3">{footer}</footer> : null}
    </section>
  );
}

/** "Open complaints →" style link, shown only when the viewer may open it. */
export function OpenLink({ to, children }: { to?: string | null; children: ReactNode }) {
  if (!to) return null;
  return (
    <Link
      to={to}
      className="group inline-flex items-center gap-1 text-[13px] font-semibold text-green-700 hover:text-green-800 dark:text-green-300 dark:hover:text-green-200"
    >
      {children}
      <ArrowRight size={14} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

export const Skeleton = ({ className }: { className?: string }) => (
  <span className={cn("inline-block animate-pulse rounded bg-[var(--admin-surfaceMuted)]", className)} />
);

/** Small label + number pair used inside the module cards. */
export function MiniStat({
  label,
  value,
  tone,
  loading,
}: {
  label: string;
  value: ReactNode;
  tone?: Tone;
  loading?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-xl bg-[var(--admin-surfaceMuted)] px-3 py-2">
      <div className={cn("truncate text-[11.5px] font-medium", mutedText)}>{label}</div>
      <div
        className={cn(
          "text-[17px] font-bold leading-tight tabular-nums text-[var(--admin-text)]",
          tone === "red" && "text-red-600 dark:text-red-400",
          tone === "amber" && "text-amber-700 dark:text-amber-300",
          tone === "success" && "text-success-700 dark:text-success-400",
        )}
      >
        {loading ? <Skeleton className="h-5 w-12" /> : value}
      </div>
    </div>
  );
}

/** Circular progress (0–100) with the percentage in the middle. */
export function Ring({ value, tone = "primary", size = 64 }: { value?: number | null; tone?: Tone; size?: number }) {
  const v = Math.min(Math.max(value ?? 0, 0), 100);
  const r = 15.9155; // circumference 100
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="3.5" className="stroke-[var(--admin-surfaceMuted)]" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${v} 100`}
          className={cn("transition-[stroke-dasharray] duration-700", RING_STROKE[tone])}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[12px] font-bold tabular-nums text-[var(--admin-text)]">
        {value === null || value === undefined ? "–" : `${Math.round(v)}%`}
      </span>
    </div>
  );
}

const RING_STROKE: Record<Tone, string> = {
  primary: "stroke-green-600 dark:stroke-green-400",
  success: "stroke-success-500",
  amber: "stroke-amber-500",
  red: "stroke-red-500",
  neutral: "stroke-gray-400",
};

/** One horizontal bar split into coloured segments, with a legend below. */
export function SegmentBar({
  segments,
  loading,
}: {
  segments: { label: string; value: number; tone: Tone }[];
  loading?: boolean;
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(s.value, 0), 0);
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-[var(--admin-surfaceMuted)]">
        {!loading && total > 0
          ? segments.map((s) =>
              s.value > 0 ? (
                <div
                  key={s.label}
                  title={`${s.label}: ${s.value}`}
                  className={cn("h-full transition-[width] duration-700 first:rounded-l-full last:rounded-r-full", BAR[s.tone])}
                  style={{ width: `${(s.value / total) * 100}%` }}
                />
              ) : null,
            )
          : null}
      </div>
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-3 gap-y-1 p-0">
        {segments.map((s) => (
          <li key={s.label} className={cn("inline-flex items-center gap-1.5 text-[12px]", mutedText)}>
            <span className={cn("h-2 w-2 rounded-full", BAR[s.tone])} aria-hidden="true" />
            {s.label}
            <span className="font-semibold tabular-nums text-[var(--admin-text)]">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ranked rows with a proportional bar behind each value. */
export function BarList({
  rows,
  format,
  empty,
  tone = "primary",
}: {
  rows: { id: string; name: string; value: number; sub?: string }[];
  format: (value: number) => string;
  empty: string;
  tone?: Tone;
}) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (!rows.length) return <p className={cn("m-0 py-6 text-center text-[13px]", mutedText)}>{empty}</p>;
  return (
    <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
      {rows.map((row, index) => (
        <li key={row.id} className="min-w-0">
          <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className={cn("w-4 shrink-0 text-right text-[11px] font-semibold tabular-nums", mutedText)}>{index + 1}</span>
              <span className="truncate font-medium text-[var(--admin-text)]">{row.name}</span>
              {row.sub ? <span className={cn("hidden shrink-0 text-[11.5px] sm:inline", mutedText)}>{row.sub}</span> : null}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-[var(--admin-text)]">{format(row.value)}</span>
          </div>
          <div className="ml-6 h-1.5 rounded-full bg-[var(--admin-surfaceMuted)]">
            <div
              className={cn("h-1.5 rounded-full transition-[width] duration-700", BAR[tone])}
              style={{ width: max ? `${(row.value / max) * 100}%` : "0%" }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Compact pill tabs. */
export function Tabs<K extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: K;
  onChange: (key: K) => void;
  items: { key: K; label: string }[];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg bg-[var(--admin-surfaceMuted)] p-0.5">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={value === item.key}
          onClick={() => onChange(item.key)}
          className={cn(
            "h-7 shrink-0 whitespace-nowrap rounded-md px-2.5 text-[12px] font-medium transition-colors",
            value === item.key
              ? "bg-[var(--admin-surfaceAlt)] text-[var(--admin-text)] shadow-sm"
              : "text-[var(--admin-mutedText)] hover:text-[var(--admin-text)]",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
