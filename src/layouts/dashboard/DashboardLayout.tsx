import { useEffect, useState } from "react";
import { Crown, ShieldCheck } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { HorizontalNav } from "@/layouts/dashboard/components/HorizontalNav";
import { MobileNavSheet } from "@/layouts/dashboard/components/MobileNavSheet";
import { PageLoader } from "@/components/ui/PageLoader";
import { RouteProgress } from "@/components/common/RouteProgress";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggleButton } from "@/components/common/ThemeToggleButton";
import { useUser } from "@/contexts/UserContext";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { NotificationBell } from "@/components/common/NotificationBell";
import UserDropdown from "@/components/header/UserDropdown";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  TopBar,
  TopBarBrand,
  TopBarDivider,
} from "@/layouts/shared/TopBar";
import { topBarIconButton } from "@/layouts/shared/topBarStyles";
import ZigmaLogo from "@/images/logo.png";
import {
  DEFAULT_ROLE,
  ADMIN_VIEW_MODE_ADMIN,
  USER_ROLE_STORAGE_KEY,
  isAdmin,
  normalizeRole,
  setAdminViewPreference,
  type DashboardLayoutProps,
  type UserRole,
} from "@/types/roles";
import { clearAuthSession } from "@/utils/authStorage";
import { endLoginSession } from "@/utils/loginSession";
import { startSignOutSplash } from "@/components/auth/welcomeSplashStore";
import { hasAnyPermission } from "@/utils/permissions";
import { sessionStore } from "@/utils/sessionStore";

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { t } = useTranslation();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const { setUser } = useUser();
  const [role] = useState<UserRole | null>(() => {
    if (typeof window === "undefined") return null;
    return normalizeRole(sessionStore.getItem(USER_ROLE_STORAGE_KEY));
  });
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    setIsNavigating(true);
    const timer = window.setTimeout(() => setIsNavigating(false), 450);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  const handleSignOut = () => {
    // A circle closes over the page while the session ends, then the
    // sign-in page is shown.
    startSignOutSplash({
      to: "/auth",
      endSession: () => endLoginSession("admin", "manual"),
      clearSession: () => {
        try {
          clearAuthSession();
          setUser(null);
        } catch {
          toast({
            title: t("common.logout_failed_title"),
            description: t("common.logout_failed_desc"),
            variant: "destructive",
          });
        }
      },
    });
  };

  const handleSwitchToAdmin = () => {
    setAdminViewPreference(ADMIN_VIEW_MODE_ADMIN);
    navigate("/admin", { replace: true });
  };

  const canSwitchToAdmin =
    role === DEFAULT_ROLE || isAdmin(role, hasAnyPermission("view"));
  const AdminViewIcon = role === "superadmin" ? Crown : ShieldCheck;

  return (
    <div className="app-surface-bg flex min-h-screen w-full min-w-0 flex-col">
      {/* Same flat top bar as the admin view; tabs in the middle. */}
      <TopBar className="z-20">
        {/* Left: menu (below lg), brand */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <div className="lg:hidden">
            <MobileNavSheet
              canSwitchToAdmin={canSwitchToAdmin}
              onSwitchToAdmin={handleSwitchToAdmin}
              onSignOut={handleSignOut}
              adminViewIcon={AdminViewIcon}
            />
          </div>
          <TopBarBrand
            name="IWMS"
            logo={<img src={ZigmaLogo} alt="Zigma Logo" className="h-5 w-5 object-contain" />}
          />
        </div>

        {/* Centre: dashboard tabs (lg and up) */}
        <div className="flex h-full min-w-0 flex-1 justify-center">
          <HorizontalNav />
        </div>

        {/* Right: admin panel, bell | language, theme | user */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {canSwitchToAdmin && (
            <button
              type="button"
              onClick={handleSwitchToAdmin}
              title={t("common.admin_view")}
              className={cn(
                "hidden h-8 items-center gap-1.5 rounded-lg border border-(--admin-border) px-2.5 text-xs font-semibold text-gray-700 transition-colors lg:flex",
                "hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[0.07]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
            >
              <AdminViewIcon className="h-4 w-4" aria-hidden />
              {t("common.admin_panel", "Admin panel")}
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
          <UserDropdown compactPreferences={!isDesktop} />
        </div>
      </TopBar>

      {/* MAIN CONTENT */}
      <main className="relative min-w-0 flex-1 overflow-x-hidden p-2 md:p-4 lg:p-6 lg:pt-3">
        <RouteProgress />
        {isNavigating ? (
          <PageLoader fullHeight message={t("common.loading_dashboard")} />
        ) : (
          children
        )}
      </main>
    </div>
  );
}
