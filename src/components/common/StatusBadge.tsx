import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type StatusBadgeTone = "success" | "warning" | "danger" | "info" | "neutral" | "secondary";

const TONES: Record<StatusBadgeTone, string> = {
  success: "bg-success-100 text-success-800 dark:bg-success-500/15 dark:text-success-300",
  warning: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  danger: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400",
  info: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  secondary: "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300",
  neutral: "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300",
};

/** Pill with a status dot; `pulse` blinks the dot for live/in-progress states. */
export function StatusBadge({
  tone = "neutral",
  pulse = false,
  children,
  className,
}: {
  tone?: StatusBadgeTone;
  pulse?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold leading-none",
        TONES[tone],
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full bg-current", pulse && "iwms-blink")} aria-hidden />
      <span className="truncate">{children}</span>
    </span>
  );
}

export default StatusBadge;
