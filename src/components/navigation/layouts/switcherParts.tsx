import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import HeaderCircle, { CircleCaption } from "../primitives/HeaderCircle";
import SubPills from "../primitives/SubPills";
import { ModuleIcon, SubIcon } from "../navIcons";
import type { NavModel, NavSettings } from "../types";

const PILLS_OPEN_KEY = "iwms.navPillsOpen";

const readPillsOpen = () => {
  try {
    return localStorage.getItem(PILLS_OPEN_KEY) !== "false";
  } catch {
    return true;
  }
};

/** Header used by layouts 5 to 8: module circle + "Module" caption + name,
 *  then the submodule pills underneath. The ⌄ / ⌃ button collapses and
 *  expands the pills row (remembered on this device). */
export function ModuleBar({
  model,
  settings,
  onOpen,
  expanded,
  pillsClassName,
  trailing,
}: {
  model: NavModel;
  settings: NavSettings;
  onOpen: () => void;
  expanded: boolean;
  pillsClassName?: string;
  trailing?: ReactNode;
}) {
  const { current, currentSub, modules } = model;
  const [pillsOpen, setPillsOpen] = useState(readPillsOpen);
  const hasSubs = !!current?.subs.length;

  const togglePills = () => {
    setPillsOpen((open) => {
      try {
        localStorage.setItem(PILLS_OPEN_KEY, String(!open));
      } catch {
        /* ignore */
      }
      return !open;
    });
  };

  return (
    <div className="flex flex-col">
      <div className="flex min-w-0 items-center gap-3">
        <HeaderCircle
          icon={current ? <ModuleIcon module={current} size={21} style={settings.navIconStyle} /> : null}
          label={`Switch module (current: ${current?.label ?? "none"})`}
          onClick={onOpen}
          count={modules.length}
          expanded={expanded}
        />
        <CircleCaption caption="Module" name={current?.label} />

        {/* While the pills are hidden, still show which page is open. */}
        {hasSubs && !pillsOpen && currentSub && (
          <span className="nav-swap-text hidden min-w-0 items-center gap-1.5 text-sm font-semibold text-green-700 sm:flex dark:text-green-300">
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-400" />
            <SubIcon sub={currentSub} size={16} style={settings.navIconStyle} />
            <span className="truncate">{currentSub.label}</span>
          </span>
        )}

        {hasSubs && (
          <button
            type="button"
            onClick={togglePills}
            aria-expanded={pillsOpen}
            aria-controls="nav-module-pills"
            aria-label={pillsOpen ? "Hide pages" : "Show pages"}
            title={pillsOpen ? "Hide pages" : "Show pages"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-(--admin-border) bg-(--admin-surfaceAlt) text-gray-500 shadow-sm outline-none transition-colors duration-200 hover:border-green-300 hover:text-green-700 focus-visible:ring-2 focus-visible:ring-green-300 dark:text-gray-300 dark:hover:text-green-300"
          >
            <ChevronDown
              className={cn(
                "h-4 w-4 transition-transform duration-300",
                pillsOpen && "rotate-180",
              )}
            />
          </button>
        )}
        {trailing}
      </div>

      {/* Smooth height animation: grid rows 0fr <-> 1fr. */}
      <div
        id="nav-module-pills"
        className="grid transition-[grid-template-rows,opacity] duration-300 ease-out"
        style={{ gridTemplateRows: pillsOpen ? "1fr" : "0fr", opacity: pillsOpen ? 1 : 0 }}
        inert={!pillsOpen}
      >
        <div className="min-h-0 overflow-hidden">
          <SubPills model={model} settings={settings} className={cn("pt-2", pillsClassName)} />
        </div>
      </div>
    </div>
  );
}
