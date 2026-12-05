/** Group names for the Daily Operations submodules (doc section 11). */
const SUB_GROUPS: Record<string, string> = {
  "admin.nav.daily_trip_plan": "Planning",
  "admin.nav.trip_retrip_request": "Planning",
  "Extra Collection Requests": "Planning",
  "admin.nav.daily_trip_tracking": "Tracking",
  "admin.nav.static_route_map": "Tracking",
  "admin.nav.daily_trip_log": "Tracking",
  "admin.nav.bin_collection_event": "Collection",
  "admin.nav.waste_collected_data": "Collection",
  "Weighbridge Weighment": "Collection",
  "Vehicle Breakdown": "Exceptions",
  "Trip Delays": "Exceptions",
  "First Collection Delay": "Exceptions",
};

export const subGroupFor = (nameKey: string) => SUB_GROUPS[nameKey] ?? "General";
