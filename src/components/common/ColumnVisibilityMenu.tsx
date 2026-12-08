import { Columns3, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ColumnVisibilityState } from "@/hooks/useColumnVisibility";
import { cn } from "@/lib/utils";

/** One row in the Columns menu. */
export type ColumnMenuItem = {
  key: string;
  label: string;
  /** Always shown; listed but cannot be unticked. */
  locked?: boolean;
  visible: boolean;
  onToggle: (visible: boolean) => void;
};

/**
 * "Columns" button + popover listing every table column with a checkbox.
 * Unticked columns leave the row and show in the row's expand panel.
 */
export function ColumnMenuView({
  items,
  onReset,
  className,
  compact = false,
}: {
  items: ColumnMenuItem[];
  onReset: () => void;
  className?: string;
  /** Icon-only square button (modern list toolbar). */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const hiddenCount = items.filter((item) => !item.locked && !item.visible).length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={t("common.ui_kit.columns")}
          aria-label={t("common.ui_kit.columns")}
          className={cn(
            "relative inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-card text-[13px] font-semibold text-gray-700 transition-colors",
            compact ? "w-9 justify-center px-0" : "px-3",
            "hover:border-green-500 hover:bg-green-50 hover:text-green-700 dark:text-gray-200 dark:hover:bg-green-500/10 dark:hover:text-green-300",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <Columns3 className="h-4 w-4" aria-hidden />
          {compact ? null : <span className="hidden sm:inline">{t("common.ui_kit.columns")}</span>}
          {hiddenCount > 0 ? (
            <span
              className={cn(
                "grid h-5 min-w-5 place-items-center rounded-full bg-indigo-50 px-1 text-[10px] font-bold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300",
                compact && "absolute -right-1.5 -top-1.5 h-4 min-w-4 text-[9px]",
              )}
            >
              {hiddenCount}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-64 rounded-xl p-2 shadow-[0_24px_48px_-12px_rgba(15,23,42,0.22)]"
      >
        <ul className="max-h-[min(60vh,420px)] space-y-0.5 overflow-y-auto">
          {items.map((item) => {
            const id = `colvis-${item.key}`;
            return (
              <li key={item.key}>
                <label
                  htmlFor={id}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium hover:bg-gray-100 dark:hover:bg-white/5",
                    item.locked && "cursor-default opacity-60 hover:bg-transparent",
                  )}
                >
                  <Checkbox
                    id={id}
                    checked={item.visible}
                    disabled={item.locked}
                    onCheckedChange={(checked) => item.onToggle(checked === true)}
                  />
                  <span className="truncate">{item.label}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <div className="mt-1 flex items-start justify-between gap-2 border-t border-border px-2.5 pb-1 pt-2">
          <p className="text-[11px] leading-snug text-gray-400">{t("common.ui_kit.columns_hint")}</p>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-bold text-green-700 hover:bg-green-50 dark:text-green-300 dark:hover:bg-green-500/10"
          >
            <RotateCcw className="h-3 w-3" aria-hidden />
            {t("common.ui_kit.reset")}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Columns menu driven by a page's own useColumnVisibility() state. Inside an
 * ExpandableDataTable's `toolbarExtras` it is folded into the table's single
 * auto-built Columns menu (see ExpandableDataTable), so it never shows twice.
 */
export function ColumnVisibilityMenu({
  state,
  className,
  compact = false,
}: {
  state: ColumnVisibilityState;
  className?: string;
  /** Icon-only square button (modern list toolbar). */
  compact?: boolean;
}) {
  const items: ColumnMenuItem[] = state.columns.map((column) => ({
    key: column.key,
    label: column.label,
    locked: column.locked,
    visible: state.isVisible(column.key),
    onToggle: (visible) => state.setVisible(column.key, visible),
  }));
  return <ColumnMenuView items={items} onReset={state.reset} className={className} compact={compact} />;
}

export default ColumnVisibilityMenu;
