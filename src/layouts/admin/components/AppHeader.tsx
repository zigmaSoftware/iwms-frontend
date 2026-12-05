import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LayoutDashboard, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { ThemeToggleButton } from "@/components/common/ThemeToggleButton";
import { NotificationBell } from "@/components/common/NotificationBell";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import UserDropdown from "@/components/header/UserDropdown";
import { useSidebar } from "@/contexts/SideBarContext";
import { useOptionalNavLayout } from "@/contexts/NavLayoutContext";
import { adminLandingPath } from "@/layouts/admin/adminLanding";
import MenuSearchDialog from "@/layouts/admin/components/MenuSearchDialog";
import { useDashboardMenuItems } from "@/layouts/dashboard/dashboardMenu";
import { cn } from "@/lib/utils";
import {
  TopBar,
  TopBarBrand,
  TopBarDivider,
  TopBarSearch,
} from "@/layouts/shared/TopBar";
import { topBarIconButton } from "@/layouts/shared/topBarStyles";
import {
  ADMIN_VIEW_MODE_DASHBOARD,
  USER_ROLE_STORAGE_KEY,
  setAdminViewPreference,
} from "@/types/roles";
import ZigmaLogo from "@/images/logo.png";
import { getStoredProfile } from "@/utils/authStorage";
import { api } from "@/api";
import { sessionStore } from "@/utils/sessionStore";

/** Resolve company logo URL from stored profile, prepending the backend origin.
 *
 * Rules:
 *  - Platform super-admin (user_type === "platform") → always ZigmaLogo
 *  - Company user (staff / customer / contractor) with a logo → their company logo
 *  - Anything else (no logo, missing profile) → ZigmaLogo fallback
 */
function useCompanyLogo(): string {
  const profile = getStoredProfile() as Record<string, unknown> | null;

  // Platform super-admin always shows the Zigma logo
  if (!profile || profile.user_type === "platform") return ZigmaLogo;

  const relativePath = profile.company_logo as string | null | undefined;
  if (!relativePath) return ZigmaLogo;

  // Strip /api/v1 suffix from baseURL to get the backend origin (e.g. http://127.0.0.1:8000)
  const origin = (api.defaults.baseURL ?? "")
    .replace(/\/api\/v1\/?$/, "")
    .replace(/\/api\/desktop\/?$/, "");
  return `${origin}${relativePath}`;
}

/** "company_supervisor" / "super-admin" / "Company Supervisor" → title case. */
function formatRole(role: string): string {
  const compact = role.toLowerCase().replace(/[\s_-]+/g, "");
  if (compact === "superadmin") return "Super Admin";
  return role
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Who is signed in, for the header brand and role badge.
 *  Company users see their company name; the platform super admin keeps the
 *  product title. The role comes from the login profile, else the stored
 *  role key. */
function useHeaderIdentity(): {
  companyName: string | null;
  roleLabel: string;
} {
  const profile = getStoredProfile() as Record<string, unknown> | null;
  const isPlatform = !profile || profile.user_type === "platform";
  const companyName =
    !isPlatform && typeof profile?.company_name === "string"
      ? profile.company_name.trim() || null
      : null;
  const rawRole =
    (typeof profile?.role === "string" && profile.role.trim()) ||
    sessionStore.getItem(USER_ROLE_STORAGE_KEY) ||
    "";
  return { companyName, roleLabel: rawRole ? formatRole(rawRole) : "Admin" };
}

const AppHeader: React.FC = () => {
  const { isExpanded, isMobileOpen, toggleSidebar, toggleMobileSidebar } =
    useSidebar();
  const isSidebarOpen = isExpanded || isMobileOpen;
  // Only the sidebar-family navigation layouts have a sidebar to toggle.
  const navLayout = useOptionalNavLayout();
  const showSidebarToggle =
    !navLayout || (navLayout.activeLayout.family === "sidebar" && !navLayout.activeLayout.noSidebar);
  const [isMenuSearchOpen, setIsMenuSearchOpen] = useState(false);
  const companyLogo = useCompanyLogo();
  const { companyName } = useHeaderIdentity();
  // md and up: language / theme sit in the bar; below, inside the user menu.
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const navigate = useNavigate();
  const { t } = useTranslation();
  // Dashboard View only for users granted at least one User Dashboard tab.
  const { items: dashboardTabs } = useDashboardMenuItems();

  // Ctrl/Cmd + K opens the menu search.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsMenuSearchOpen(true);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleSidebarToggle = () => {
    if (window.innerWidth >= 1024) toggleSidebar();
    else toggleMobileSidebar();
  };

  const handleDashboardView = () => {
    setAdminViewPreference(ADMIN_VIEW_MODE_DASHBOARD);
    navigate("/", { replace: true });
  };
  const canOpenDashboard = dashboardTabs.length > 0;

  return (
    <TopBar>
      {/* Left: sidebar toggle, brand (company name for company users) */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        {showSidebarToggle && (
          <button
            type="button"
            onClick={handleSidebarToggle}
            aria-label={isSidebarOpen ? "Close sidebar" : "Open sidebar"}
            title={isSidebarOpen ? "Close sidebar" : "Open sidebar"}
            className={topBarIconButton}
          >
            {isSidebarOpen ? (
              <PanelLeftClose className="h-[18px] w-[18px]" />
            ) : (
              <PanelLeftOpen className="h-[18px] w-[18px]" />
            )}
          </button>
        )}
        <Link to={adminLandingPath()} className="min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <TopBarBrand
            name={companyName ?? "IWMS"}
            logo={
              <img
                src={companyLogo}
                className="h-5 w-5 object-contain"
                alt="Logo"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = ZigmaLogo;
                }}
              />
            }
          />
        </Link>
      </div>

      {/* Centre: menu search (icon only on phones) */}
      <div className="flex min-w-0 flex-1 justify-end md:justify-center">
        <TopBarSearch onOpen={() => setIsMenuSearchOpen(true)} />
      </div>
      <MenuSearchDialog open={isMenuSearchOpen} onOpenChange={setIsMenuSearchOpen} />

      {/* Right: view switch, bell | language, theme | user */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {canOpenDashboard && (
          <button
            type="button"
            onClick={handleDashboardView}
            title={t("common.dashboard_view")}
            aria-label={t("common.dashboard_view")}
            className={cn(topBarIconButton, "hidden md:grid")}
          >
            <LayoutDashboard className="h-[18px] w-[18px]" />
          </button>
        )}
        <NotificationBell className={topBarIconButton} />

        {isDesktop && (
          <>
            <TopBarDivider className="mx-1" />
            <LanguageSwitcher
              variant="select"
              compact
              plain
              className="w-[84px]"
              triggerClassName="h-8 rounded-lg border-0 bg-transparent px-2 text-xs font-semibold text-gray-700 shadow-none hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[0.07]"
            />
            <ThemeToggleButton variant="icon" className={topBarIconButton} />
          </>
        )}

        <TopBarDivider className="mx-1 hidden sm:block" />
        <UserDropdown
          compactPreferences={!isDesktop}
          viewSwitch={
            canOpenDashboard && !isDesktop
              ? { label: t("common.dashboard_view"), icon: LayoutDashboard, onSelect: handleDashboardView }
              : null
          }
        />
      </div>
    </TopBar>
  );
};

export default AppHeader;
