import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";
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
import { ModuleIcon, SubIcon } from "../navIcons";
import type { NavShellProps } from "../types";

/** 4. accordion-tree: one 250 px sidebar; the active module expands to show
 *  its submodules on a 2 px guide line. One module open at a time.
 *  Collapsed (header toggle) it becomes a 72 px icon rail. */
export default function AccordionTree({ model, settings, children }: NavShellProps) {
  const { isExpanded, isMobileOpen } = useSidebar();
  const closeDrawer = useCloseDrawer();
  const open = isExpanded || isMobileOpen;
  const { groups, current, currentSub } = model;
  const style = settings.navIconStyle;
  const [expanded, setExpanded] = useState<string | undefined>(current?.id);
  // Re-open the current module when the route moves to another one.
  const [seenCurrent, setSeenCurrent] = useState(current?.id);
  if (seenCurrent !== current?.id) {
    setSeenCurrent(current?.id);
    setExpanded(current?.id);
  }

  return (
    <>
      <SideAside className={cn("flex-col", open ? "w-[250px]" : "w-[72px]")}>
        <nav aria-label="Modules" className={cn("min-h-0 flex-1 overflow-y-auto py-3", open ? "px-2.5" : "px-2")}>
          {groups.map((g, gi) => (
            <Fragment key={g.key}>
              {open ? (
                <p className={cn(groupLabel, "px-2 pb-1", gi > 0 && "pt-3")}>{g.title}</p>
              ) : (
                gi > 0 && <span className="mx-auto my-1.5 block h-px w-8 bg-gray-200 dark:bg-white/10" />
              )}
              {g.modules.map((m) => {
                const isCurrent = m === current;
                const isOpen = open && expanded === m.id && m.subs.length > 0;

                if (!open) {
                  return (
                    <Tooltip key={m.id} delayDuration={0}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={m.label}
                          onClick={() => model.go(m)}
                          className={cn(listItem, "justify-center px-0", isCurrent ? listItemActive : listItemIdle)}
                        >
                          <ModuleIcon module={m} size={18} style={style} />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="z-70 rounded-lg border-0 bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-gray-700">
                        {m.label}
                      </TooltipContent>
                    </Tooltip>
                  );
                }

                return (
                  <div key={m.id}>
                    <button
                      type="button"
                      aria-expanded={m.subs.length ? isOpen : undefined}
                      aria-current={isCurrent && !m.subs.length ? "page" : undefined}
                      onClick={() => {
                        if (m.subs.length) setExpanded(isOpen ? undefined : m.id);
                        else {
                          model.go(m);
                          closeDrawer();
                        }
                      }}
                      className={cn(listItem, isCurrent ? listItemActive : listItemIdle)}
                    >
                      <ModuleIcon module={m} size={18} style={style} />
                      <span className="min-w-0 flex-1 truncate">{m.label}</span>
                      {m.subs.length > 0 && (
                        <ChevronDown
                          className={cn("h-4 w-4 shrink-0 transition-transform duration-200", isOpen && "rotate-180")}
                        />
                      )}
                    </button>
                    {isOpen && (
                      <div className="mb-1 ml-[21px] border-l-2 border-green-200 pl-2 dark:border-green-400/30">
                        {m.subs.map((s, i) => (
                          <button
                            key={s.id}
                            type="button"
                            aria-current={s === currentSub ? "page" : undefined}
                            onClick={() => {
                              model.go(m, s);
                              closeDrawer();
                            }}
                            style={{ ["--i" as string]: i }}
                            className={cn(listItem, "nav-rise py-1.5", s === currentSub ? listItemActive : listItemIdle)}
                          >
                            <SubIcon sub={s} size={16} style={style} />
                            <span className="truncate">{s.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </nav>
      </SideAside>
      <SideMain padClass={open ? "lg:pl-[250px]" : "lg:pl-[72px]"}>{children}</SideMain>
    </>
  );
}
