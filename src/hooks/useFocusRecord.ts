import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/** URL parameter that opens a list page on one record (e.g. from a notification). */
export const FOCUS_PARAM = "focus";

/**
 * The record id in `?focus=` and a way to drop it. While set, a list page
 * should load only that record (send `unique_id`) and skip its other filters.
 */
export function useFocusRecord() {
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = (searchParams.get(FOCUS_PARAM) ?? "").trim();
  const clearFocus = useCallback(() => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(FOCUS_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);
  return { focusId, clearFocus };
}
