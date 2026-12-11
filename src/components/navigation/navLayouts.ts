import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { NavFamily, NavLayoutId, NavShellProps } from "./types";

export interface NavLayoutDef {
  id: NavLayoutId;
  label: string;
  /** Name on the small Appearance cards. */
  shortLabel: string;
  description: string;
  family: NavFamily;
  bestFor: string;
  /** Below this width a fallback layout is drawn (section 9). */
  minWidth: number;
  /** Sidebar family layouts drawn without a side panel (no header toggle). */
  noSidebar?: boolean;
  component: LazyExoticComponent<ComponentType<NavShellProps>>;
}

export const DEFAULT_LAYOUT: NavLayoutId = "classic-bar";

export const NAV_LAYOUTS: NavLayoutDef[] = [
  {
    id: "classic-bar", shortLabel: "Sidebar + tabs", family: "sidebar", label: "Sidebar + submodule bar",
    description: 'Grouped sidebar. Submodule tabs sit in one row with a "+N more" menu.',
    bestFor: "Smallest change from today", minWidth: 0,
    component: lazy(() => import("./layouts/ClassicBar")),
  },
  {
    id: "rail-panel", shortLabel: "Icon rail", family: "sidebar", label: "Icon rail + submodule panel",
    description: "Slim icon rail for modules, a second panel lists submodules in groups.",
    bestFor: "Many modules and submodules", minWidth: 0,
    component: lazy(() => import("./layouts/RailPanel")),
  },
  {
    id: "top-modules", shortLabel: "Top + side list", family: "sidebar", label: "Top modules + side submodules",
    description: "Modules scroll along the top. Submodules are a grouped list on the left.",
    bestFor: "Few modules, many submodules", minWidth: 0,
    component: lazy(() => import("./layouts/TopModules")),
  },
  {
    id: "accordion-tree", shortLabel: "Tree sidebar", family: "sidebar", label: "Accordion tree sidebar",
    description: "One sidebar. The active module expands to show its submodules.",
    bestFor: "Power users", minWidth: 0,
    component: lazy(() => import("./layouts/AccordionTree")),
  },
  {
    id: "top-bar", shortLabel: "Top menu bar", family: "sidebar", label: "Top menu bar",
    description: "No sidebar. Modules run along a bar under the header; the open module's pages sit in a second row, with grouped pages in drop-down menus.",
    bestFor: "Widest page area", minWidth: 0, noSidebar: true,
    component: lazy(() => import("./layouts/TopBarMenu")),
  },
  {
    id: "launcher-pills", shortLabel: "Bubbles", family: "module-switcher", label: "Bubble launcher + pills",
    description: "Searchable bubbles grouped by Masters, Core, Reports. Submodules are pills.",
    bestFor: "Search by name", minWidth: 0,
    component: lazy(() => import("./layouts/LauncherPills")),
  },
];

export const isLayoutId = (v: unknown): v is NavLayoutId =>
  NAV_LAYOUTS.some((l) => l.id === v);

export const getLayout = (id: NavLayoutId): NavLayoutDef =>
  NAV_LAYOUTS.find((l) => l.id === id) ?? NAV_LAYOUTS[0];

/** Small-screen fallback (section 9). Never changes the saved setting. */
export const resolveLayoutForWidth = (id: NavLayoutId, width: number): NavLayoutDef => {
  const layout = getLayout(id);
  return width >= layout.minWidth ? layout : getLayout("launcher-pills");
};
