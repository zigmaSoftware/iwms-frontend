import { createContext, useContext } from "react";
import type { Location } from "react-router-dom";

export type WorkspaceTab = {
  key: string;
  location: Location;
  /** Order in which tabs were last shown; the least recent is closed first. */
  lastActive: number;
};

export type WorkspaceTabsValue = {
  tabs: WorkspaceTab[];
  activeKey: string | null;
  activateTab: (key: string) => void;
  closeTab: (key: string) => void;
  closeOtherTabs: (key: string) => void;
};

export const WorkspaceTabsContext = createContext<WorkspaceTabsValue | null>(null);

export const tabHref = (location: Location) =>
  `${location.pathname}${location.search}${location.hash}`;

export function useWorkspaceTabs() {
  const value = useContext(WorkspaceTabsContext);
  if (!value) {
    throw new Error("useWorkspaceTabs must be used inside WorkspaceTabsProvider");
  }
  return value;
}
