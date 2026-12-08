import { Bell, X } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Shown above a list opened on one record from a notification; "Show all" returns to the full list. */
export function FocusRecordBanner({ recordId, onClear }: { recordId: string; onClear: () => void }) {
  const { t } = useTranslation();
  if (!recordId) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[12.5px] text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
      <Bell className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        {t("common.ui_kit.focus_record", "Showing the record from your notification")}{" "}
        <span className="font-semibold">{recordId}</span>
      </span>
      <button
        type="button"
        onClick={onClear}
        className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-semibold hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-indigo-500/20"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
        {t("common.ui_kit.show_all", "Show all")}
      </button>
    </div>
  );
}

export default FocusRecordBanner;
