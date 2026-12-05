import { SIDEBAR_SECTIONS, type NavPermission } from "@/layouts/admin/sidebarMenu";
import { hasPermission, isStoredSuperAdmin } from "@/utils/permissions";

const ADMIN_DASHBOARD_PATH = "/admin";

const canView = (entry: NavPermission): boolean => {
  if (!entry.module || !entry.screens?.length) return true;
  return entry.screens.some((screen) => hasPermission(entry.module as string, screen, "view"));
};

/**
 * First screen the signed-in user may open, in sidebar order (same filtering
 * as the sidebar: no super-admin-only items, a menu counts only through a
 * permitted submenu). Null when nothing is granted.
 */
export function firstPermittedAdminPath(): string | null {
  for (const section of SIDEBAR_SECTIONS) {
    for (const item of section.items) {
      if (item.superadminOnly) continue;
      if (item.subItems?.length) {
        const sub = item.subItems.find((entry) => canView(entry));
        if (sub) return sub.path;
        continue;
      }
      if (item.path && canView(item)) return item.path;
    }
  }
  return null;
}

/**
 * Where an admin lands after sign-in (and on "/"): platform super admins
 * open the Superadmin Dashboard; others the Admin Dashboard if granted,
 * otherwise their first permitted screen. Falls back to the Admin Dashboard
 * page (which explains the missing access) when nothing is granted.
 */
export function adminLandingPath(): string {
  if (isStoredSuperAdmin()) return "/admin/superadmin-dashboard";
  if (hasPermission("dashboard", "admin-dashboard", "view")) return ADMIN_DASHBOARD_PATH;
  return firstPermittedAdminPath() ?? ADMIN_DASHBOARD_PATH;
}
