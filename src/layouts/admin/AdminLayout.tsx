import { Suspense, useRef } from "react";
import { useLocation } from "react-router-dom";
import AppHeader from "@/layouts/admin/components/AppHeader";
import AdminBreadcrumb from "@/layouts/admin/components/AdminBreadcrumb";
import { RouteProgress } from "@/components/common/RouteProgress";
import { SidebarProvider } from "@/contexts/SideBarContext";
import { NavLayoutProvider, useNavLayout } from "@/contexts/NavLayoutContext";
import { useNavModel } from "@/components/navigation/useNavModel";
import "@/components/navigation/navigation.css";
import type { AdminLayoutProps } from "@/types/roles";
import { ModuleOpenAnimation } from "@/components/common/ModuleOpenAnimation";
import { WorkspaceTabsProvider } from "./workspaceTabs/WorkspaceTabsContext";
import { WorkspaceTabBar } from "./workspaceTabs/WorkspaceTabBar";
import { WorkspaceTabPanels } from "./workspaceTabs/WorkspaceTabPanels";

type Props = Partial<AdminLayoutProps> & {
  /** Admin panel pages: open each page in an in-app tab that stays alive,
   *  instead of rendering `children`. */
  workspace?: boolean;
};

export function AdminLayout({ children, workspace = false }: Props) {
  return (
    <SidebarProvider>
      <NavLayoutProvider>
        {workspace ? (
          <AdminWorkspace />
        ) : (
          <AdminLayoutShell>{children}</AdminLayoutShell>
        )}
      </NavLayoutProvider>
    </SidebarProvider>
  );
}

/** Admin pages, each in a workspace tab (one at a time when the
 *  "Workspace mode" setting in Profile > Appearance is off). */
function AdminWorkspace() {
  const { settings } = useNavLayout();
  const enabled = settings.navWorkspaceTabs;
  return (
    <WorkspaceTabsProvider enabled={enabled}>
      <AdminLayoutShell workspace={enabled}>
        <WorkspaceTabPanels />
      </AdminLayoutShell>
    </WorkspaceTabsProvider>
  );
}

/** Header stays the same; the sidebar + submodule area is drawn by the
 *  navigation layout chosen in Profile > Appearance. */
function AdminLayoutShell({
  children,
  workspace = false,
}: AdminLayoutProps & { workspace?: boolean }) {
  const { settings, activeLayout } = useNavLayout();
  const model = useNavModel(settings);
  const Layout = activeLayout.component;
  const pageRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  const page = (
    // No wrapping card: the page sits on the app background and its own
    // pieces (breadcrumb, stat cards, table, form sections) are the cards.
    <div ref={pageRef} className="iwms-page relative w-full min-w-0 py-1">
      <RouteProgress />
      {/* Opening another module: the new screen opens in a widening diamond. */}
      <ModuleOpenAnimation
        targetRef={pageRef}
        moduleId={model.current?.id}
        pathname={pathname}
      />
      {workspace && <WorkspaceTabBar />}
      <AdminBreadcrumb />
      {children}
    </div>
  );

  return (
    <div
      className="admin-shell app-surface-bg relative min-h-screen text-(--admin-text)"
      style={{ ["--admin-header-h" as string]: "56px" }}
    >
      <AppHeader />
      <Suspense fallback={<div className="px-4 py-6">{page}</div>}>
        <Layout model={model} settings={settings}>
          {page}
        </Layout>
      </Suspense>
    </div>
  );
}
