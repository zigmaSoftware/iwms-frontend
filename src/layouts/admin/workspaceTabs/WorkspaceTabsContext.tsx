import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate, type Location } from "react-router-dom";

import { startRouteProgress } from "@/components/common/routeProgressStore";
import { isModuleHome, workspaceTabKey } from "./workspaceTabKey";
import {
  tabHref,
  WorkspaceTabsContext,
  type WorkspaceTab,
} from "./useWorkspaceTabs";

/* In-app workspace tabs: every admin page the user opens gets a tab and
   stays mounted (hidden) while another tab is shown, so switching back keeps
   a half-filled form, filters and scroll position without reloading. The
   URL always shows the active tab, so links, refresh and Back still work. */

/** Tabs kept open at most; opening one more closes the least recently used. */
const MAX_TABS = 10;

type TabsState = {
  tabs: WorkspaceTab[];
  activeKey: string | null;
  /** The URL these tabs were last brought in line with. */
  syncedLocation: Location | null;
  /** A tab to switch back to, as it was left, instead of the URL asked for. */
  restore: Location | null;
  clock: number;
};

/** Bring the tabs in line with a new URL. */
function followLocation(
  state: TabsState,
  location: Location,
  maxTabs: number,
): TabsState {
  const key = workspaceTabKey(location.pathname);
  const existing = state.tabs.find((tab) => tab.key === key);

  // Coming back to a module from another tab (e.g. its sidebar link) shows
  // the tab as it was left, such as an unsaved "New" form, rather than
  // replacing it with the module's list.
  if (
    existing &&
    key !== state.activeKey &&
    isModuleHome(location.pathname) &&
    !location.search &&
    location.state == null &&
    tabHref(existing.location) !== tabHref(location)
  ) {
    return { ...state, syncedLocation: location, restore: existing.location };
  }

  const clock = state.clock + 1;
  let tabs = existing
    ? state.tabs.map((tab) =>
        tab.key === key ? { ...tab, location, lastActive: clock } : tab,
      )
    : [...state.tabs, { key, location, lastActive: clock }];
  while (tabs.length > maxTabs) {
    const oldest = tabs
      .filter((tab) => tab.key !== key)
      .reduce((a, b) => (b.lastActive < a.lastActive ? b : a));
    tabs = tabs.filter((tab) => tab !== oldest);
  }
  return { tabs, activeKey: key, syncedLocation: location, restore: null, clock };
}

export function WorkspaceTabsProvider({
  children,
  enabled = true,
}: {
  children: ReactNode;
  /** Off: only the current page stays mounted, as without tabs. */
  enabled?: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const maxTabs = enabled ? MAX_TABS : 1;
  const [state, setState] = useState<TabsState>(() =>
    followLocation(
      { tabs: [], activeKey: null, syncedLocation: null, restore: null, clock: 0 },
      location,
      maxTabs,
    ),
  );

  // Follow the URL during render, so the right tab shows in the same paint.
  if (state.syncedLocation !== location) {
    setState(followLocation(state, location, maxTabs));
  } else if (state.tabs.length > maxTabs) {
    // Tabs were just switched off: keep only the page on screen.
    setState({
      ...state,
      tabs: state.tabs.filter((tab) => tab.key === state.activeKey),
    });
  }

  const { tabs, activeKey, restore } = state;

  useEffect(() => {
    if (restore) navigate(tabHref(restore), { replace: true, state: restore.state });
  }, [restore, navigate]);

  // Latest state for the handlers, so they keep a stable identity.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const activateTab = useCallback(
    (key: string) => {
      const { tabs: current, activeKey: active } = stateRef.current;
      const tab = current.find((item) => item.key === key);
      if (!tab || key === active) return;
      startRouteProgress(tabHref(tab.location));
      navigate(tabHref(tab.location), { state: tab.location.state });
    },
    [navigate],
  );

  const closeOtherTabs = useCallback((key: string) => {
    setState((current) => ({
      ...current,
      tabs: current.tabs.filter((tab) => tab.key === key),
    }));
  }, []);

  const closeTab = useCallback(
    (key: string) => {
      const { tabs: current, activeKey: active } = stateRef.current;
      if (current.length <= 1 || !current.some((tab) => tab.key === key)) return;
      const remaining = current.filter((tab) => tab.key !== key);
      // The most recently used of the remaining tabs takes over.
      const next =
        key === active
          ? remaining.reduce((a, b) => (b.lastActive > a.lastActive ? b : a))
          : null;
      // Drop the closed tab before the URL changes so it isn't reopened.
      setState((prev) => ({
        ...prev,
        tabs: prev.tabs.filter((tab) => tab.key !== key),
        activeKey: next ? next.key : prev.activeKey,
      }));
      if (next) navigate(tabHref(next.location), { state: next.location.state });
    },
    [navigate],
  );

  const value = useMemo(
    () => ({ tabs, activeKey, activateTab, closeTab, closeOtherTabs }),
    [tabs, activeKey, activateTab, closeTab, closeOtherTabs],
  );

  return (
    <WorkspaceTabsContext.Provider value={value}>
      {children}
    </WorkspaceTabsContext.Provider>
  );
}
