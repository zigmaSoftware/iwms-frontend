export type DelayStatus = "delayed" | "on_time" | "no_collection";

export type DelayMeasuredFrom = "punch" | "trip_start" | null;

export type TripFirstCollectionDelayRow = {
  trip_id: string;
  trip_date: string;
  trip_status: string;
  trip_plan_name: string;
  zone_name: string;
  vehicle_no: string;
  driver_id: string;
  driver_name: string;
  operator_id: string;
  operator_name: string;
  is_first_trip_of_day: boolean;
  punch_missing: boolean;
  scheduled_time: string | null;
  punch_at: string | null;
  punch_by_name: string;
  trip_start_at: string | null;
  first_collection_at: string | null;
  punch_to_start_minutes: number | null;
  start_to_first_collection_minutes: number | null;
  punch_to_first_collection_minutes: number | null;
  delay_minutes: number | null;
  delay_measured_from: DelayMeasuredFrom;
  /** Today's trips with no collection yet: minutes waited so far. */
  pending_minutes: number | null;
  status: DelayStatus;
};

export type StaffDelaySummary = {
  staff_id: string;
  staff_name: string;
  roles: string[];
  trips: number;
  delayed: number;
  no_collection: number;
  punch_missing: number;
  avg_delay_minutes: number | null;
  max_delay_minutes: number | null;
};

export type TripFirstCollectionDelayResponse = {
  period: { from_date: string; to_date: string };
  threshold_minutes: number;
  kpis: {
    trips: number;
    delayed: number;
    on_time: number;
    no_collection: number;
    punch_missing: number;
    delayed_percent: number;
    avg_delay_minutes: number | null;
    avg_punch_to_start_minutes: number | null;
    avg_start_to_first_collection_minutes: number | null;
    max_delay_minutes: number | null;
    max_delay_trip_id: string | null;
  };
  status_counts: Record<"all" | DelayStatus, number>;
  staff_breakdown: StaffDelaySummary[];
  results: TripFirstCollectionDelayRow[];
  count: number;
};
