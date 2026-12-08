import { memo, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { UNSAFE_RouteContext, useRoutes, type Location } from "react-router-dom";

import { PageLoader } from "@/components/ui/PageLoader";
import { ADMIN_PAGE_ROUTES } from "./adminPageRoutes";
import { useWorkspaceTabs } from "./useWorkspaceTabs";

/* Each tab's page resolves its own location: useLocation/useParams inside a
   hidden tab keep returning that tab's URL, not the active one. */
const TabPage = memo(function TabPage({ location }: { location: Location }) {
  return useRoutes(ADMIN_PAGE_ROUTES, location);
});

// Tab pages are matched from the root, not below the App route that
// rendered the layout.
const ROOT_ROUTE_CONTEXT = { outlet: null, matches: [], isDataRoute: false };

export function WorkspaceTabPanels() {
  const { tabs, activeKey } = useWorkspaceTabs();
  const scrollByTab = useRef(new Map<string, number>());
  const shownKey = useRef<string | null>(null);

  // Remember where each tab was scrolled to.
  useEffect(() => {
    const onScroll = () => {
      if (shownKey.current) scrollByTab.current.set(shownKey.current, window.scrollY);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Forget closed tabs.
  useEffect(() => {
    const open = new Set(tabs.map((tab) => tab.key));
    for (const key of scrollByTab.current.keys()) {
      if (!open.has(key)) scrollByTab.current.delete(key);
    }
  }, [tabs]);

  // On switching tabs: restore its scroll, and let maps and charts that were
  // laid out while hidden measure themselves again.
  useLayoutEffect(() => {
    if (!activeKey || activeKey === shownKey.current) return;
    const firstShow = shownKey.current === null;
    shownKey.current = activeKey;
    if (firstShow) return;
    window.scrollTo(0, scrollByTab.current.get(activeKey) ?? 0);
    const frame = requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
    });
    return () => cancelAnimationFrame(frame);
  }, [activeKey]);

  return (
    <UNSAFE_RouteContext.Provider value={ROOT_ROUTE_CONTEXT}>
      {tabs.map((tab) => (
        <div
          key={tab.key}
          role="tabpanel"
          aria-hidden={tab.key !== activeKey}
          style={tab.key === activeKey ? undefined : { display: "none" }}
        >
          <Suspense fallback={<PageLoader fullHeight />}>
            <TabPage location={tab.location} />
          </Suspense>
        </div>
      ))}
    </UNSAFE_RouteContext.Provider>
  );
}
