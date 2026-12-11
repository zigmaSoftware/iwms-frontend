import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SubIcon } from "../navIcons";
import type { NavModel, NavSettings } from "../types";

const pillBase =
  "flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-sm outline-none transition-[background-color,border-color,color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-green-300";
const pillIdle =
  "border-(--admin-border) bg-(--admin-surfaceAlt) font-medium text-gray-600 hover:border-green-200 hover:text-green-700 dark:text-gray-300 dark:hover:border-green-400/40 dark:hover:text-green-300";
const pillActive =
  "border-transparent bg-linear-to-r from-green-500 to-green-600 font-semibold text-white shadow-[0_6px_16px_-6px_rgba(91,78,224,0.55)] dark:from-green-400 dark:to-green-500 dark:text-green-950";

/** One row of submodule tabs: the first `navPillsVisible`, plus the active one
 *  if it is hidden, then "+N more". The row never wraps. */
export default function SubPills({
  model,
  settings,
  className,
}: {
  model: NavModel;
  settings: NavSettings;
  className?: string;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const { current, currentSub } = model;
  if (!current || current.subs.length === 0) return null;

  const limit = settings.navPillsVisible;
  const visible = current.subs.slice(0, limit);
  if (currentSub && !visible.includes(currentSub)) visible.push(currentSub);
  const hidden = current.subs.filter((s) => !visible.includes(s));

  return (
    <div className={cn("nav-scroll-x flex min-w-0 items-center gap-2 overflow-x-auto py-0.5", className)}>
      {visible.map((sub, i) => {
        const active = sub === currentSub;
        return (
          <button
            key={sub.id}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => model.go(current, sub)}
            style={{ ["--i" as string]: i }}
            className={cn(pillBase, "nav-rise", active ? pillActive : pillIdle)}
          >
            <SubIcon sub={sub} size={16} style={settings.navIconStyle} />
            {sub.label}
          </button>
        );
      })}

      {hidden.length > 0 && (
        <Popover open={moreOpen} onOpenChange={setMoreOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              onMouseEnter={() => setMoreOpen(true)}
              className={cn(pillBase, pillIdle)}
              aria-label={`${hidden.length} more submodules`}
            >
              +{hidden.length} more
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            sideOffset={6}
            onMouseLeave={() => setMoreOpen(false)}
            className="w-64 rounded-xl border-(--admin-border) bg-(--admin-surfaceAlt) p-1.5"
          >
            {hidden.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  model.go(current, sub);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-gray-700 outline-none hover:bg-green-50 hover:text-green-700 focus-visible:bg-green-50 dark:text-gray-200 dark:hover:bg-green-400/10 dark:hover:text-green-300"
              >
                <SubIcon sub={sub} size={16} style={settings.navIconStyle} />
                {sub.label}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
