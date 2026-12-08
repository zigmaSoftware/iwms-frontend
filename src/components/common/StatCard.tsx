import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { useAnimationOn } from "@/utils/accessibilityPrefs";

export type StatTone = "primary" | "amber" | "red" | "secondary" | "blue" | "neutral";

const TONE_CHIP: Record<StatTone, string> = {
  primary: "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  red: "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400",
  secondary: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
  blue: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300",
  neutral: "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300",
};

const TREND_TEXT: Record<StatTone, string> = {
  primary: "text-green-700 dark:text-green-300",
  amber: "text-amber-700 dark:text-amber-300",
  red: "text-red-600 dark:text-red-400",
  secondary: "text-indigo-600 dark:text-indigo-300",
  blue: "text-blue-600 dark:text-blue-300",
  neutral: "text-gray-400 dark:text-gray-500",
};

/** Animates a number from its previous value to `value`. */
function useCountUp(value: number, decimals: number) {
  const reduce = !useAnimationOn("numberCountUp");
  const [display, setDisplay] = useState(0);
  const previous = useRef(0);

  useEffect(() => {
    if (reduce) return;
    const controls = animate(previous.current, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(latest),
    });
    previous.current = value;
    return () => controls.stop();
  }, [value, reduce]);

  return (reduce ? value : display).toFixed(decimals);
}

export interface StatCardProps {
  label: ReactNode;
  /** Numbers count up; strings are shown as-is. */
  value: number | string | null | undefined;
  icon?: LucideIcon;
  tone?: StatTone;
  /** Small line under the value ("▲ 4% this month", "Review needed"). */
  trend?: ReactNode;
  trendTone?: StatTone;
  suffix?: string;
  decimals?: number;
  loading?: boolean;
  /** Position in the grid, used to stagger the entrance. */
  index?: number;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}

function CountValue({ value, decimals, suffix }: { value: number; decimals: number; suffix?: string }) {
  const display = useCountUp(value, decimals);
  return (
    <>
      {Number(display).toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </>
  );
}

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "primary",
  trend,
  trendTone,
  suffix,
  decimals = 0,
  loading = false,
  index = 0,
  onClick,
  active = false,
  className,
}: StatCardProps) {
  const Wrapper = onClick ? motion.button : motion.div;

  return (
    <Wrapper
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick ? active : undefined}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.03 + index * 0.06, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "relative min-w-0 overflow-hidden rounded-xl border border-border bg-card p-3 text-left sm:p-4",
        "transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-8px_rgba(15,23,42,0.12)]",
        onClick && "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-green-500 ring-2 ring-green-100 dark:ring-green-500/20",
        className,
      )}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <span className="min-w-0 text-[11.5px] font-semibold leading-snug text-gray-500 dark:text-gray-400 sm:text-xs">
          {label}
        </span>
        {Icon ? (
          <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg sm:h-9 sm:w-9", TONE_CHIP[tone])}>
            <Icon className="h-4 w-4" aria-hidden />
          </span>
        ) : null}
      </div>
      <div className="truncate text-xl font-extrabold tracking-tight text-gray-900 tabular-nums dark:text-gray-50 sm:text-2xl">
        {loading ? (
          <span className="inline-block h-6 w-16 animate-pulse rounded-md bg-gray-200 align-middle dark:bg-white/10" />
        ) : typeof value === "number" && Number.isFinite(value) ? (
          <CountValue value={value} decimals={decimals} suffix={suffix} />
        ) : (
          (value ?? "—")
        )}
      </div>
      {trend ? (
        <div className={cn("mt-0.5 truncate text-[11px] font-bold sm:text-[11.5px]", TREND_TEXT[trendTone ?? "neutral"])}>
          {trend}
        </div>
      ) : null}
    </Wrapper>
  );
}

/** Responsive row of StatCards: 2 columns on phones/tablets, 4 from 1280px. */
export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "mb-4 grid grid-cols-2 gap-2.5 sm:mb-5 sm:gap-3.5 xl:grid-cols-4",
        className,
      )}
    >
      {children}
    </div>
  );
}

export default StatCard;
