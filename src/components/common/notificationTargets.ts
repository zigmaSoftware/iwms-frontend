import { FOCUS_PARAM } from "@/hooks/useFocusRecord";
import { adminScreenFor } from "@/layouts/admin/adminLanding";

/**
 * Page each notification type opens (permission module/screen) and the
 * `data` keys that may hold the record to open there, first match wins.
 */
const TARGETS: { match: RegExp; module: string; screen: string; idKeys: string[] }[] = [
  { match: /^TICKET_ESCALATED_TO$/, module: "complaint-ticket", screen: "my-tasks", idKeys: [] },
  { match: /^TICKET_/, module: "complaint-ticket", screen: "tickets", idKeys: [] },
  { match: /^VEHICLE_(BREAKDOWN|REPLACEMENT)/, module: "schedule-operations", screen: "vehicle-breakdowns", idKeys: ["vehicle_breakdown_id"] },
  { match: /^TRIP_DELAY/, module: "schedule-operations", screen: "trip-delay-reports", idKeys: ["delay_report_id"] },
  { match: /^RETRIP_/, module: "schedule-operations", screen: "retrip-requests", idKeys: ["retrip_request_id"] },
  { match: /^(EXTRA_COLLECTION_|STOP_REASSIGNED$)/, module: "schedule-operations", screen: "extra-collection-requests", idKeys: ["extra_collection_request_id"] },
  { match: /^TRIP_NOT_SCHEDULED$/, module: "schedule-setup", screen: "trip-plans", idKeys: [] },
  {
    match: /^(TRIP_ASSIGNED|TEAM_CHANGED|TEAM_SUBSTITUTED|CUSTOMER_AVAILABLE|NO_COLLECTION_TODAY|COLLECTION_RESTORED)$/,
    module: "schedule-operations",
    screen: "daily-trip-assignments",
    idKeys: ["trip_assignment_id", "assignment_id"],
  },
];

/**
 * Page a notification links to (route + menu label), or null when the type
 * has no page or the user can't open it. When the notification names its
 * record, the route carries `?focus=<id>` so the list opens on that record.
 */
export function notificationTarget(
  type: string,
  data?: Record<string, unknown>,
): { path: string; nameKey: string } | null {
  const target = TARGETS.find((entry) => entry.match.test(type));
  const screen = target ? adminScreenFor(target.module, target.screen) : null;
  if (!target || !screen) return null;
  const id = target.idKeys.map((key) => data?.[key]).find((value) => typeof value === "string" && value.trim());
  return id ? { ...screen, path: `${screen.path}?${FOCUS_PARAM}=${encodeURIComponent(String(id))}` } : screen;
}
