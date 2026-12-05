import type { ReactNode } from "react";
import type { NavItem, SidebarSectionKey } from "@/layouts/admin/sidebarMenu";

export type NavLayoutId =
  | "classic-bar"
  | "rail-panel"
  | "top-modules"
  | "accordion-tree"
  | "top-bar"
  | "launcher-pills"
  | "launcher-dial";

export type NavFamily = "sidebar" | "module-switcher";

export interface NavSettings {
  navLayout: NavLayoutId;
  navIconStyle: "lucide" | "emoji";
  navPillsVisible: number;
  navRememberLastSub: boolean;
  /** Keep each opened admin page alive in its own in-app tab. */
  navWorkspaceTabs: boolean;
}

export interface NavSub {
  id: string;
  nameKey: string;
  label: string;
  path: string;
  /** Planning / Tracking / ... (rail-panel and top-modules group by it). */
  group: string;
}

export interface NavModule {
  id: string;
  sectionKey: SidebarSectionKey;
  index: number;
  nameKey: string;
  label: string;
  /** Original lucide element from sidebarMenu. */
  icon: ReactNode;
  groupKey: string;
  groupTitle: string;
  /** Empty for single-page modules (e.g. dashboards). */
  subs: NavSub[];
  /** Direct link for modules without submodules. */
  path?: string;
  item: NavItem;
}

export interface NavGroup {
  key: string;
  title: string;
  modules: NavModule[];
}

export interface NavModel {
  modules: NavModule[];
  groups: NavGroup[];
  current: NavModule | undefined;
  currentSub: NavSub | undefined;
  /** Open a module (remembered or first submodule) or a specific submodule. */
  go: (module: NavModule, sub?: NavSub) => void;
}

export interface NavShellProps {
  model: NavModel;
  settings: NavSettings;
  /** The page card (breadcrumb + route content). */
  children: ReactNode;
}
