import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertCircle, Check } from "lucide-react";

import { useShake } from "@/hooks/useShake";
import { cn } from "@/lib/utils";

export interface ValidatedFieldProps {
  label?: ReactNode;
  required?: boolean;
  /** Error text; a new non-empty value (or a bump of `shakeSignal`) shakes the field. */
  error?: ReactNode;
  /** Show the teal "valid" state + checkmark. */
  valid?: boolean;
  hint?: ReactNode;
  /** Increment (e.g. on each failed submit) to re-shake an unchanged error. */
  shakeSignal?: number;
  /** Span both columns of a FormSection grid. */
  full?: boolean;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Label + control + inline status, shared by every form so validation looks
 * the same everywhere: red border + shake + message when invalid, teal
 * border + checkmark when valid. Works with plain inputs, shadcn and
 * PrimeReact controls (it styles descendants, not a specific component).
 */
export function ValidatedField({
  label,
  required,
  error,
  valid,
  hint,
  shakeSignal,
  full,
  htmlFor,
  className,
  children,
}: ValidatedFieldProps) {
  const [ref, shake] = useShake<HTMLDivElement>();
  const messageId = useId();
  const hasError = error !== undefined && error !== null && error !== false && error !== "";
  const lastError = useRef<ReactNode>(null);

  useEffect(() => {
    if (hasError && error !== lastError.current) shake();
    lastError.current = hasError ? error : null;
  }, [error, hasError, shake]);

  useEffect(() => {
    if (shakeSignal && hasError) shake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shakeSignal]);

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", full && "sm:col-span-full", className)}>
      {label ? (
        <label htmlFor={htmlFor} className="text-xs font-semibold text-gray-600 dark:text-gray-300">
          {label}
          {required ? <span className="ml-0.5 text-red-500">*</span> : null}
        </label>
      ) : null}
      <div
        ref={ref}
        aria-describedby={hasError || hint ? messageId : undefined}
        className={cn(
          "relative min-w-0",
          "[&_input]:transition-[border-color,box-shadow,background-color] [&_textarea]:transition-[border-color,box-shadow]",
          hasError &&
            "[&_.p-dropdown]:!border-red-500 [&_.p-inputtext]:!border-red-500 [&_input]:!border-red-500 [&_textarea]:!border-red-500 [&_button[role=combobox]]:!border-red-500",
          !hasError &&
            valid &&
            "[&_.p-dropdown]:!border-green-600 [&_.p-inputtext]:!border-green-600 [&_input]:!border-green-600 [&_textarea]:!border-green-600 [&_button[role=combobox]]:!border-green-600 [&_input]:pr-8",
        )}
      >
        {children}
        {!hasError && valid ? (
          <Check
            className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-green-600 dark:text-green-400"
            aria-label="valid"
          />
        ) : null}
      </div>
      <div
        id={messageId}
        role={hasError ? "alert" : undefined}
        className={cn(
          "overflow-hidden text-[11.5px] transition-all duration-200",
          hasError ? "max-h-10 text-red-600 opacity-100 dark:text-red-400" : hint ? "max-h-10 text-gray-400" : "max-h-0 opacity-0",
        )}
      >
        {hasError ? (
          <span className="inline-flex items-start gap-1">
            <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            {error}
          </span>
        ) : (
          hint
        )}
      </div>
    </div>
  );
}

export default ValidatedField;
