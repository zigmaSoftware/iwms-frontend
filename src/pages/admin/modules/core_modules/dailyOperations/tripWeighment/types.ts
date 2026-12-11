// Mirrors TripWeighment.TYPE_CHOICES (backend trip_weighment.py).
export type WeighmentType = "INTERMEDIATE" | "PLANT";

export const WEIGHMENT_TYPE_LABELS: Record<WeighmentType, string> = {
  INTERMEDIATE: "Nearby Weighbridge",
  PLANT: "Plant Weighbridge",
};

export type PendingBin = {
  trip_collection_point_id: string;
  sequence: number;
  collection_point_id: string | null;
  collection_point_name: string | null;
  bin_id: string | null;
  bin_name: string | null;
  waste_type_name: string | null;
  collected_at: string | null;
  current_weight_kg: string | null;
};

/** GET trip-weighments/trip-state/?trip_assignment_id=… */
export type TripWeighingState = {
  trip_assignment_id: string;
  trip_date: string;
  trip_status: string;
  vehicle_id: string | null;
  vehicle_no: string | null;
  /** Waste types planned for the trip. */
  waste_types: string[];
  /** Prefill for the tare field: the vehicle master's tare, else the tare
   *  entered at this vehicle's last weighment. */
  tare_weight_kg: string | null;
  tare_source: "vehicle" | "last_weighment" | null;
  weighment_count: number;
  previous_net_weight_kg: string;
  previous_weighed_at: string | null;
  has_plant_weighment: boolean;
  weighed_weight_kg: string;
  /** Collected bins without a weight — offered for splitting. */
  pending_bins: PendingBin[];
  /** Collected bins that already have a weight: not offered, but subtracted
   *  from the reading when they were in the vehicle at the weighment. */
  bins_with_weight: PendingBin[];
  weighed_bin_count: number;
};

export type WeighmentAllocation = {
  trip_collection_point_id: string;
  collection_point_id: string | null;
  collection_point_name: string | null;
  bin_id: string | null;
  bin_name: string | null;
  waste_type_name: string | null;
  allocated_weight_kg: string;
  previous_weight_kg: string | null;
  /** Bin already had its own weight; only subtracted, not changed. */
  kept_existing_weight: boolean;
};

export type TripWeighmentRecord = {
  unique_id: string;
  company_id?: string | null;
  company_name?: string | null;
  project_id?: string | null;
  project_name?: string | null;
  trip_assignment_id: string;
  trip_date: string | null;
  vehicle_no: string | null;
  weighment_type: WeighmentType;
  weighment_type_display: string;
  weighbridge_name: string | null;
  ticket_no: string | null;
  slip_image_url: string | null;
  /** Waste types of the bins this weighment covered. */
  waste_types: string[];
  /** Only the trip's latest weighment can have its weight/bins changed or be deleted. */
  is_latest: boolean;
  weighed_at: string;
  gross_weight_kg: string | null;
  tare_weight_kg: string | null;
  net_weight_kg: string;
  is_cumulative: boolean;
  previous_net_weight_kg: string;
  existing_weight_kg: string;
  allocated_weight_kg: string;
  bin_count: number;
  per_bin_weight_kg: string;
  remarks: string | null;
  allocations: WeighmentAllocation[];
  created_at: string;
};

/** Same rule as trip_weighment_service.split_equally: 2-decimal shares, the
 *  rounding remainder on the last one, so the shares add up exactly. */
export function splitEqually(total: number, count: number): number[] {
  if (count <= 0 || !(total > 0)) return [];
  const totalCents = Math.round(total * 100);
  const share = Math.floor(totalCents / count);
  const shares = Array<number>(count).fill(share);
  shares[count - 1] = totalCents - share * (count - 1);
  return shares.map((c) => c / 100);
}

export const kg = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isFinite(n) ? `${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })} kg` : "—";
};
