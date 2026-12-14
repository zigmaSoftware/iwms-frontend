/** Types for Extra Collection Requests (backend: extra_collection_service.py). */


export type ExtraCollectionStatus =
  | "Pending"
  | "Assigned"
  | "Not Assigned"
  | "Expired"
  | "Cancelled";

export const EXTRA_COLLECTION_STATUSES: ExtraCollectionStatus[] = [
  "Pending",
  "Assigned",
  "Not Assigned",
  "Expired",
  "Cancelled",
];

export interface ExtraCollectionMovedStop {
  stop_type: "bin" | "household";
  name: string;
  source_stop_id: string;
  source_assignment_id: string;
  source_vehicle_no: string | null;
  new_stop_id: string;
}

export type TripExtraCollectionRecord = {
  unique_id: string;
  company_id: string | null;
  project_id: string | null;
  assignment_id: string;
  assignment_unique_id: string;
  trip_date: string | null;
  assignment_status: string | null;
  vehicle_no: string | null;
  trip_plan_code: string | null;
  requested_by_id: string | null;
  requested_by_name: string | null;
  spare_capacity_kg: number | null;
  note: string | null;
  latitude: string | null;
  longitude: string | null;
  status: ExtraCollectionStatus;
  reviewed_by_id: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_remarks: string | null;
  assigned_stops: ExtraCollectionMovedStop[];
  expires_at: string | null;
  time_remaining_seconds: number;
  created_at: string;
  updated_at: string;
};

/** One candidate from GET …/extra-collection-requests/{id}/nearby-stops/. */
export interface NearbyStop {
  eligible?: boolean;
  unavailable_reason?: string | null;
  collection_point_id?: string;
  collection_point_name?: string;

  stop_id: string;
  stop_type: "bin" | "household";
  name: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  distance_km: number | null;
  assignment_id: string;
  assignment_status: string;
  trip_plan_code: string | null;
  vehicle_no: string | null;
  crew: string | null;
  waste_type_match: boolean | null;
}

export interface NearbyStopsResponse {
  areas?: { id: string; name: string; kind: string }[];
  wards?: { id: string; name: string }[];
  default_area?: string;
  selected_area?: string;
  has_next?: boolean;
  target_error?: string | null;

  reference_point: { latitude: number; longitude: number } | null;
  reference_source: "request" | "last_collected_stop" | null;
  radius_km: number | null;
  stops: NearbyStop[];
}

/** One row of GET …/extra-collection-requests/eligible-trips/ (the raise form). */
export interface EligibleTrip {
  unique_id: string;
  status: string;
  scheduled_time: string | null;
  vehicle_no: string | null;
  trip_plan_code: string | null;
  driver_name: string | null;
  operator_name: string | null;
  crew_count: number;
  pending_stop_count: number;
  eligible: boolean;
  /** Why a request can't be raised on this trip now; null when eligible. */
  reason: string | null;
}
