import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/contexts/SideBarContext";
import { SideAside, SideMain } from "../primitives/SideFrame";
import {
  groupLabel,
  listItem,
  listItemActive,
  listItemIdle,
  useCloseDrawer,
} from "../primitives/sideFrameUtils";
import { ModuleIcon, SubIcon } from "../navIcons";
import { groupSubs } from "./groupSubs";
import type { NavShellProps } from "../types";

/** 3. top-modules: modules scroll along the top (active one kept in view),
 *  submodules are a 240 px grouped list on the left. */
export default function TopModules({ model, settings, children }: NavShellProps) {
  const { isExpanded, isMobileOpen } = useSidebar();
  const closeDrawer = useCloseDrawer();
  const rowRef = useRef<HTMLDivElement>(null);
  const { modules, current, currentSub } = model;
  const style = settings.navIconStyle;
  const hasList = !!current?.subs.length && (isExpanded || isMobileOpen);

  useEffect(() => {
    rowRef.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [current]);

  return (
    <>
      {hasList && current && (
        <SideAside className="w-60 flex-col">
          <nav aria-label={current.label} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2.5 py-4">
            <p className="truncate px-2 text-base font-bold text-gray-900 dark:text-white">{current.label}</p>
            {groupSubs(current.subs).map((g) => (
              <div key={g.name}>
                <p className={cn(groupLabel, "px-2 pb-1 pt-1")}>{g.name}</p>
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
          </nav>
        </SideAside>
      )}

      <SideMain
        padClass={hasList ? "lg:pl-[240px]" : ""}
        top={
          <nav
            aria-label="Modules"
            className="sticky top-(--admin-header-h) z-30 -my-1 rounded-2xl bg-(--admin-surface)/90 py-1 backdrop-blur"
          >
            <div ref={rowRef} className="nav-scroll-x flex items-center gap-1.5 overflow-x-auto">
              {modules.map((m) => {
                const active = m === current;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => model.go(m)}
                    className={cn(
                      "flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-green-300",
                      active
                        ? "border-transparent bg-linear-to-r from-green-500 to-green-600 font-semibold text-white dark:from-green-400 dark:to-green-500 dark:text-green-950"
                        : "border-(--admin-border) bg-(--admin-surfaceAlt) font-medium text-gray-600 hover:text-green-700 dark:text-gray-300 dark:hover:text-green-300",
                    )}
                  >
                    <ModuleIcon module={m} size={16} style={style} />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </nav>
        }
      >
        {children}
      </SideMain>
    </>
  );
}
