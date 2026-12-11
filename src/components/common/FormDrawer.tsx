import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";
import { isInOverlayPanel } from "@/lib/overlayScrollFix";

const WIDTHS = {
  md: "sm:max-w-[540px]",
  lg: "sm:max-w-[680px]",
  xl: "sm:max-w-[860px]",
  /** Large multi-section forms (trip assignment, customer, staff …). */
  full: "sm:max-w-[min(1180px,96vw)]",
} as const;

export interface FormDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Sticky footer (Cancel / Save). */
  footer?: ReactNode;
  width?: keyof typeof WIDTHS;
  /** Wrap body + footer in a <form> so Enter submits. */
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
  className?: string;
  children: ReactNode;
}

/**
 * Right-hand slide-over for Add/Edit forms on list pages. Full screen on
 * phones, a side panel from 640px up. Radix Dialog gives the focus trap,
 * Esc-to-close and aria wiring.
 */
export function FormDrawer({
  open,
  onOpenChange,
  title,
  description,
  footer,
  width = "md",
  onSubmit,
  className,
  children,
}: FormDrawerProps) {
  const { t } = useTranslation();

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[76] bg-slate-950/35 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:duration-300" />
        <DialogPrimitive.Content
          data-form-drawer=""
          // PrimeReact pickers open their panels on <body>, outside the sheet:
          // a click / focus there must not count as "outside" and close it.
          onPointerDownOutside={(event) => {
            if (isInOverlayPanel(event.target)) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (isInOverlayPanel(event.target)) event.preventDefault();
          }}
          onFocusOutside={(event) => {
            if (isInOverlayPanel(event.target)) event.preventDefault();
          }}
          className={cn(
            "fixed inset-y-0 right-0 z-[77] flex h-full w-full flex-col bg-background shadow-[0_24px_48px_-12px_rgba(15,23,42,0.3)] outline-none sm:border-l sm:border-border",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right data-[state=open]:duration-400 data-[state=closed]:duration-300",
            WIDTHS[width],
            className,
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-6 sm:py-5">
            <div className="min-w-0">
              <DialogPrimitive.Title className="truncate text-base font-bold text-gray-900 dark:text-gray-50 sm:text-[17px]">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-white/5 dark:hover:text-white"
              aria-label={t("common.ui_kit.close")}
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          {onSubmit ? (
            <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit} noValidate>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
            {footer ? (
              <div className="flex flex-col-reverse gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-end sm:px-6 sm:py-4 [&>*]:w-full sm:[&>*]:w-auto">
                {footer}
              </div>
            ) : null}
            </form>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
            {footer ? (
              <div className="flex flex-col-reverse gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-end sm:px-6 sm:py-4 [&>*]:w-full sm:[&>*]:w-auto">
                {footer}
              </div>
            ) : null}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export default FormDrawer;
