// Filter controls for the Admin and Superadmin dashboards (shadcn Popover +
// Command), styled with the `--admin-*` tokens.

import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CalendarDays, Check, ChevronsUpDown } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { iso, monthRange, rangeFor, type DateRange, type RangePreset } from "../dashboardUtils";

export type Option = { id: string; name: string; group?: string };

const field =
  "h-10 rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surfaceAlt)] px-3 text-sm text-[var(--admin-text)] shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";
const trigger = `${field} inline-flex items-center gap-2 hover:border-green-300`;

/** Multi-select combobox. Empty selection = all. */
export function MultiSelect({
  label,
  icon,
  options,
  value,
  onChange,
  allLabel,
}: {
  label: string;
  icon?: ReactNode;
  options: Option[];
  value: string[];
  onChange: (ids: string[]) => void;
  allLabel: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const selected = new Set(value);
  const groups = new Map<string, Option[]>();
  for (const o of options) groups.set(o.group ?? "", [...(groups.get(o.group ?? "") ?? []), o]);
  const toggle = (id: string) => onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  const summary =
    value.length === 0
      ? allLabel
      : value.length === 1
        ? (options.find((o) => o.id === value[0])?.name ?? allLabel)
        : `${value.length} ${t("admin.dashboards.selected", "selected")}`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" role="combobox" aria-expanded={open} aria-label={label} className={cn(trigger, "w-full sm:w-[230px]")}>
          {icon}
          <span className={cn("min-w-0 flex-1 truncate text-left", value.length ? "font-medium" : "text-[var(--admin-mutedText)]")}>{summary}</span>
          {value.length > 1 ? (
            <span className="rounded-full bg-green-50 px-1.5 text-[11px] font-semibold text-green-700 dark:bg-green-500/15 dark:text-green-300">{value.length}</span>
          ) : null}
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[300px] p-0">
        <Command>
          <CommandInput placeholder={`${t("admin.dashboards.search", "Search")}…`} />
          <CommandList>
            <CommandEmpty>{t("admin.dashboards.no_rows", "Nothing to show")}</CommandEmpty>
            {[...groups.entries()].map(([group, items]) => (
              <CommandGroup key={group || "_"} heading={group || undefined}>
                {items.map((o) => {
                  const on = selected.has(o.id);
                  return (
                    <CommandItem key={o.id} value={o.id} keywords={[o.name, o.group ?? ""]} onSelect={() => toggle(o.id)}>
                      <span
                        className={cn(
                          "mr-2 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-green-600",
                          on ? "bg-green-600 text-white" : "opacity-50",
                        )}
                      >
                        {on ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                      </span>
                      <span className="truncate">{o.name}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
          <CommandSeparator />
          <div className="flex items-center justify-between p-1">
            <button
              type="button"
              className="rounded-sm px-2 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
              disabled={value.length === options.length}
              onClick={() => onChange(options.map((o) => o.id))}
            >
              {t("admin.dashboards.select_all", "Select all")}
            </button>
            <button type="button" className="rounded-sm px-2 py-1.5 text-sm hover:bg-accent disabled:opacity-50" disabled={!value.length} onClick={() => onChange([])}>
              {t("admin.dashboards.clear", "Clear")}
            </button>
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Single-select combobox with optional search. */
export function SingleSelect({
  label,
  icon,
  options,
  value,
  onChange,
  className = "w-full sm:w-[230px]",
  searchable = true,
  disabled,
}: {
  label: string;
  icon?: ReactNode;
  options: Option[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
  searchable?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.id === value);
  return (
    <Popover open={open} onOpenChange={disabled ? undefined : setOpen}>
      <PopoverTrigger asChild>
        <button type="button" role="combobox" aria-expanded={open} aria-label={label} disabled={disabled} className={cn(trigger, className)}>
          {icon}
          <span className="min-w-0 flex-1 truncate text-left">{current?.name ?? "–"}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[260px] p-0">
        <Command>
          {searchable ? <CommandInput placeholder={`${t("admin.dashboards.search", "Search")}…`} /> : null}
          <CommandList>
            <CommandEmpty>{t("admin.dashboards.no_rows", "Nothing to show")}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.id || "_"}
                  value={o.id || "_"}
                  keywords={[o.name]}
                  onSelect={() => {
                    onChange(o.id);
                    setOpen(false);
                  }}
                >
                  <Check className={cn("mr-2 h-4 w-4 shrink-0", o.id === value ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                  <span className="truncate">{o.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Period picker: presets plus a day, a date range or a month range. */
export function PeriodPicker({ value, onChange }: { value: DateRange; onChange: (range: DateRange) => void }) {
  const { t } = useTranslation();
  const presets: [RangePreset, string][] = [
    ["today", t("admin.dashboards.range.today", "Today")],
    ["yesterday", t("admin.dashboards.range.yesterday", "Yesterday")],
    ["7d", t("admin.dashboards.range.last7", "Last 7 days")],
    ["30d", t("admin.dashboards.range.last30", "Last 30 days")],
    ["month", t("admin.dashboards.range.month", "This month")],
    ["3m", t("admin.dashboards.range.last3m", "Last 3 months")],
    ["6m", t("admin.dashboards.range.last6m", "Last 6 months")],
    ["year", t("admin.dashboards.range.year", "This year")],
    ["day", t("admin.dashboards.range.day", "Pick a day")],
    ["custom", t("admin.dashboards.range.custom", "Date range")],
    ["months", t("admin.dashboards.range.months", "Month range")],
  ];
  const max = iso(new Date());
  const sep = <span className="text-[var(--admin-mutedText)]">–</span>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SingleSelect
        label={t("admin.dashboards.range.label", "Period")}
        icon={<CalendarDays className="h-4 w-4 shrink-0 text-green-600" aria-hidden="true" />}
        options={presets.map(([id, name]) => ({ id, name }))}
        value={value.preset}
        onChange={(id) => onChange(rangeFor(id as RangePreset, value))}
        className="w-[170px]"
        searchable={false}
      />
      {value.preset === "day" ? (
        <input
          type="date"
          aria-label={t("admin.dashboards.range.day", "Pick a day")}
          className={field}
          max={max}
          value={value.to}
          onChange={(e) => e.target.value && onChange({ preset: "day", from: e.target.value, to: e.target.value })}
        />
      ) : null}
      {value.preset === "custom" ? (
        <>
          <input type="date" aria-label={t("admin.dashboards.range.from", "From")} className={field} max={value.to} value={value.from} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
          {sep}
          <input type="date" aria-label={t("admin.dashboards.range.to", "To")} className={field} min={value.from} max={max} value={value.to} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
        </>
      ) : null}
      {value.preset === "months" ? (
        <>
          <input
            type="month"
            aria-label={t("admin.dashboards.range.from_month", "From month")}
            className={field}
            max={value.to.slice(0, 7)}
            value={value.from.slice(0, 7)}
            onChange={(e) => e.target.value && onChange(monthRange(e.target.value, value.to.slice(0, 7)))}
          />
          {sep}
          <input
            type="month"
            aria-label={t("admin.dashboards.range.to_month", "To month")}
            className={field}
            min={value.from.slice(0, 7)}
            max={max.slice(0, 7)}
            value={value.to.slice(0, 7)}
            onChange={(e) => e.target.value && onChange(monthRange(value.from.slice(0, 7), e.target.value))}
          />
        </>
      ) : null}
    </div>
  );
}
