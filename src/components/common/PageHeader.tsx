import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Redesigned list-page header: title + subtitle on the left, actions
 * (Export menu slot, "Add New") on the right. Actions drop under the title
 * on phones and stretch to full width there.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex min-w-0 flex-wrap items-start justify-between gap-3 sm:mb-5", className)}>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-extrabold tracking-tight text-gray-900 dark:text-gray-50 sm:text-[22px]">
          {title}
        </h1>
        {subtitle ? <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">{subtitle}</p> : null}
      </div>
      {actions ? (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Where SafeDataTable portals its Documents menu (`documentsSlot`), styled to
 * match the header buttons. `slotRef` is a state setter: `useState<HTMLElement | null>`.
 */
export function ExportSlot({ slotRef }: { slotRef: (element: HTMLDivElement | null) => void }) {
  return (
    <div
      ref={slotRef}
      className="empty:hidden [&>button]:h-9 [&>button]:w-full [&>button]:justify-center [&>button]:rounded-lg [&>button]:px-3.5 [&>button]:text-[13px] [&>button]:font-semibold [&>button]:shadow-none sm:[&>button]:w-auto"
    />
  );
}

/** Compact primary "Add New" button used in PageHeader. */
export function AddButton({ label, onClick }: { label: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3.5 text-[13px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(91,78,224,0.6)] transition-[background-color,transform] hover:bg-green-700 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <span aria-hidden className="text-base leading-none">+</span>
      {label}
    </button>
  );
}

export default PageHeader;
