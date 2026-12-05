import { useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

export interface FormSectionProps {
  /** Number in the badge (1, 2, 3…). Omit for an icon-less header. */
  index?: number;
  title: ReactNode;
  description?: ReactNode;
  defaultOpen?: boolean;
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Grid columns for the body at ≥640px; always 1 column on phones. */
  columns?: 1 | 2 | 3 | 4;
  /** Marks the section header red (e.g. a field inside failed validation). */
  hasError?: boolean;
  /** Right side of the header (counts, badges). */
  aside?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

const COLUMNS: Record<NonNullable<FormSectionProps["columns"]>, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};

/**
 * Numbered, collapsible form card used in drawers and full-page forms alike,
 * so long forms read as a sequence of steps instead of one flat wall.
 */
export function FormSection({
  index,
  title,
  description,
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  columns = 2,
  hasError,
  aside,
  className,
  bodyClassName,
  children,
}: FormSectionProps) {
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const reduce = useReducedMotion();
  const bodyId = useId();

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  };

  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card",
        hasError && "border-red-300 dark:border-red-500/40",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex w-full items-center gap-3 bg-gray-50 px-3.5 py-3 text-left transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:bg-white/[0.03] dark:hover:bg-white/[0.06] sm:px-4"
      >
        {index !== undefined ? (
          <span
            className={cn(
              "grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white",
              hasError ? "bg-red-500" : "bg-green-600",
            )}
          >
            {index}
          </span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-bold text-gray-900 dark:text-gray-100">{title}</span>
          {description ? (
            <span className="mt-0.5 block text-[11.5px] text-gray-500 dark:text-gray-400">{description}</span>
          ) : null}
        </span>
        {aside ? <span className="hidden shrink-0 sm:block">{aside}</span> : null}
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-gray-400 transition-transform duration-300", !open && "-rotate-90")}
          aria-hidden
        />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={bodyId}
            key="body"
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduce ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className={cn("grid gap-4 p-3.5 sm:p-4", COLUMNS[columns], bodyClassName)}>{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

export default FormSection;
