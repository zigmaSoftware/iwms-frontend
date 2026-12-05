import { lazy } from "react";
import type { RouteObject } from "react-router-dom";

/* The admin panel's pages. App.tsx matches these paths to mount the admin
   layout; each workspace tab then resolves its own location against this
   table (see WorkspaceTabPanels), so several pages can stay mounted at once.
   Pages are lazy: a chunk is fetched only when its tab first opens. */

const AdminDashboard = lazy(() => import("@/pages/admin/dashboards/AdminDashboard"));
const SuperadminDashboard = lazy(() => import("@/pages/admin/dashboards/SuperadminDashboard"));
const VehicleStatusDashboard = lazy(
  () => import("@/pages/admin/dashboards/vehicleStatus/VehicleStatusDashboard"),
);
const AdminEncryptedRouter = lazy(
  () => import("@/layouts/admin/encryptedRouting/AdminEncryptedRouter"),
);
const CommonAuditList = lazy(
  () => import("@/pages/admin/modules/superadmin/audits/commonAudit/commonAuditList"),
);
const DailyTripLogReportPage = lazy(
  () => import("@/pages/admin/modules/core_modules/dailyOperations/dailyTripLog/DailyTripLogReportPage"),
);

export const ADMIN_PAGE_PATHS = [
  "/admin",
  "/admin/superadmin-dashboard",
  "/admin/vehicle-status",
  "/audits/common-audit",
  "/:encMaster/:encModule",
  "/:encMaster/:encModule/new",
  "/:encMaster/:encModule/:id/edit",
  "/:encMaster/:encModule/:id/report",
] as const;

export const ADMIN_PAGE_ROUTES: RouteObject[] = [
  { path: "/admin", element: <AdminDashboard /> },
  { path: "/admin/superadmin-dashboard", element: <SuperadminDashboard /> },
  { path: "/admin/vehicle-status", element: <VehicleStatusDashboard /> },
  { path: "/audits/common-audit", element: <CommonAuditList /> },
  { path: "/:encMaster/:encModule", element: <AdminEncryptedRouter /> },
  { path: "/:encMaster/:encModule/new", element: <AdminEncryptedRouter /> },
  { path: "/:encMaster/:encModule/:id/edit", element: <AdminEncryptedRouter /> },
  { path: "/:encMaster/:encModule/:id/report", element: <DailyTripLogReportPage /> },
];
