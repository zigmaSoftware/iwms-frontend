export type VehicleService = {
  unique_id: string;
  company_id: string;
  project_id: string;
  vehicle_id: string;
  vehicle_no?: string;
  item_type: "TYRE" | "BATTERY" | "REPAIR" | "GENERAL";
  item_id?: string | null;
  item_name?: string;
  item_code?: string;
  service_date: string;
  service_cost?: string | number | null;
  remarks: string;
  is_active: boolean;
  document?: string | null;
};
