import { useState, useSyncExternalStore } from "react";
import { useAnimate } from "framer-motion";
import { AlertTriangle, HelpCircle } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  getActiveConfirmation,
  settleConfirmation,
  subscribeToConfirmation,
  type ConfirmationRequest,
} from "@/lib/notify";
import { cn } from "@/lib/utils";

/**
 * ConfirmDialog host for every `Notify.fire({ showCancelButton: true })`
 * (including `confirmDeleteWithReason`). The queue/settle contract in
 * lib/notify.ts is unchanged; this only renders it: scale/fade in, a toned
 * icon, and a shake when a required reason is missing.
 */
export function NotificationDialog() {
  const request = useSyncExternalStore(
    subscribeToConfirmation,
    getActiveConfirmation,
    getActiveConfirmation,
  );

  return (
    <AlertDialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) settleConfirmation(false);
      }}
    >
      <AlertDialogContent className="w-[calc(100vw-2rem)] max-w-[440px] gap-0 rounded-2xl border-border p-5 shadow-[0_24px_48px_-12px_rgba(15,23,42,0.3)] sm:p-6">
        {/* Keyed so a queued confirmation starts with an empty input. */}
        {request && <ConfirmationBody key={request.id} request={request} />}
      </AlertDialogContent>
    </AlertDialog>
  );
}

const SHAKE = { x: [0, -7, 7, -7, 7, -4, 4, 0] };

function ConfirmationBody({ request }: { request: ConfirmationRequest }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const { input } = request;
  const Icon = request.destructive ? AlertTriangle : HelpCircle;

  return (
    <div ref={scope}>
      <AlertDialogHeader className="space-y-0 text-left">
        <div
          className={cn(
            "mb-4 grid h-12 w-12 place-items-center rounded-full",
            request.destructive
              ? "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400"
              : "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300",
          )}
        >
          <Icon className="h-6 w-6" aria-hidden />
        </div>
        <AlertDialogTitle className="text-base font-bold sm:text-[17px]">
          {request.title}
        </AlertDialogTitle>
        {request.description && (
          <AlertDialogDescription className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed">
            {request.description}
          </AlertDialogDescription>
        )}
      </AlertDialogHeader>
      {input && (
        <div className="mt-4 space-y-1.5">
          {input.label && (
            <label htmlFor="confirmation-input" className="text-xs font-semibold text-muted-foreground">
              {input.label} <span className="text-destructive">*</span>
            </label>
          )}
          <Textarea
            id="confirmation-input"
            autoFocus
            value={value}
            maxLength={input.maxLength}
            placeholder={input.placeholder}
            aria-invalid={error !== null}
            aria-describedby={error ? "confirmation-input-error" : undefined}
            className={cn(
              "min-h-[84px] resize-none rounded-xl text-sm transition-shadow focus-visible:ring-4 focus-visible:ring-green-100 dark:focus-visible:ring-green-500/20",
              error && "border-destructive focus-visible:ring-red-100",
            )}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError(null);
            }}
          />
          <div className="flex items-start justify-between gap-3 text-[11.5px]">
            <p
              id="confirmation-input-error"
              role={error ? "alert" : undefined}
              className={cn(
                "text-destructive transition-all duration-200",
                error ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0",
              )}
            >
              {error ?? " "}
            </p>
            {input.maxLength ? (
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {value.length}/{input.maxLength}
              </span>
            ) : null}
          </div>
        </div>
      )}
      <AlertDialogFooter className="mt-5 gap-2 sm:space-x-0">
        <AlertDialogCancel
          className="mt-0 rounded-xl"
          onClick={() => settleConfirmation(false)}
        >
          {request.cancelLabel}
        </AlertDialogCancel>
        <AlertDialogAction
          className={cn(
            "rounded-xl transition-transform active:scale-[0.97]",
            request.destructive &&
              "bg-destructive text-white hover:bg-destructive/90",
          )}
          onClick={(event) => {
            const message = input?.validate?.(value);
            if (message) {
              // Keep the dialog open until the input is valid.
              event.preventDefault();
              setError(message);
              if (scope.current) void animate(scope.current, SHAKE, { duration: 0.4 });
              return;
            }
            settleConfirmation(true, input ? value : undefined);
          }}
        >
          {request.confirmLabel}
        </AlertDialogAction>
      </AlertDialogFooter>
    </div>
  );
}
