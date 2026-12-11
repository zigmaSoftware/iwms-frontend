import { Fragment, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/contexts/SideBarContext";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SideAside, SideMain } from "../primitives/SideFrame";
import {
  groupLabel,
  listItem,
  listItemActive,
  listItemIdle,
  useCloseDrawer,
} from "../primitives/sideFrameUtils";
import { nodeActive, nodeIdle } from "../primitives/styles";
import { ModuleIcon, SubIcon } from "../navIcons";
import { groupSubs } from "./groupSubs";
import type { NavShellProps } from "../types";

/** 2. rail-panel: 64 px icon rail for modules + 250 px panel with the
 *  module's submodules in groups, with a search box. */
export default function RailPanel({ model, settings, children }: NavShellProps) {
  const { isExpanded, isMobileOpen } = useSidebar();
  const closeDrawer = useCloseDrawer();
  const [query, setQuery] = useState("");
  const { groups, current, currentSub } = model;
  const style = settings.navIconStyle;
  const hasPanel = !!current?.subs.length && (isExpanded || isMobileOpen);
  const q = query.trim().toLowerCase();
  const subs = current?.subs.filter((s) => !q || s.label.toLowerCase().includes(q)) ?? [];

  return (
    <>
      <SideAside>
        {/* Rail */}
        <nav aria-label="Modules" className="nav-scroll-x flex w-16 shrink-0 flex-col items-center gap-1.5 overflow-y-auto py-3">
          {groups.map((g, gi) => (
            <Fragment key={g.key}>
              {gi > 0 && <span className="my-1 h-px w-8 shrink-0 bg-gray-200 dark:bg-white/10" />}
              {g.modules.map((m) => {
                const active = m === current;
                return (
                  <Tooltip key={m.id} delayDuration={0}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={m.label}
                        aria-current={active ? "true" : undefined}
                        onClick={() => {
                          setQuery("");
                          model.go(m);
                          if (!m.subs.length) closeDrawer();
                        }}
                        className={cn(
                          "flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-green-300",
                          active ? nodeActive : cn(nodeIdle, "border-transparent bg-transparent shadow-none"),
                        )}
                      >
                        <ModuleIcon module={m} size={19} style={style} />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="z-70 rounded-lg border-0 bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-gray-700">
                      {m.label}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </Fragment>
          ))}
        </nav>

        {/* Panel */}
        {hasPanel && current && (
          <nav aria-label={current.label} className="flex w-[250px] shrink-0 flex-col border-l border-(--admin-border) bg-(--admin-surfaceAlt)">
            <div className="px-4 pb-2 pt-4">
              <p className={groupLabel}>{current.groupTitle}</p>
              <p className="truncate text-base font-bold text-gray-900 dark:text-white">{current.label}</p>
              <label className="mt-3 flex h-9 items-center gap-2 rounded-lg border border-(--admin-border) bg-(--admin-surface) px-2.5 focus-within:ring-2 focus-within:ring-green-300">
                <Search className="h-3.5 w-3.5 text-gray-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search pages"
                  aria-label="Search pages"
                  className="w-full bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
                />
              </label>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2.5 pb-4">
              {groupSubs(subs).map((g) => (
                <div key={g.name}>
                  <p className={cn(groupLabel, "px-2 pb-1 pt-2")}>{g.name}</p>
                  {g.subs.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-current={s === currentSub ? "page" : undefined}
                      onClick={() => {
                        model.go(current, s);
                        closeDrawer();
                      }}
                      className={cn(listItem, s === currentSub ? listItemActive : listItemIdle)}
                    >
                      <SubIcon sub={s} size={18} style={style} />
                      <span className="truncate">{s.label}</span>
                    </button>
                  ))}
                </div>
              ))}
              {subs.length === 0 && <p className="px-2 py-4 text-sm text-gray-500">No page matches.</p>}
            </div>
          </nav>
        )}
      </SideAside>

      <SideMain padClass={hasPanel ? "lg:pl-[314px]" : "lg:pl-16"}>{children}</SideMain>
    </>
  );
}
