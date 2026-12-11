export type VehicleRepair = {
  unique_id: string;
  company_id: string;
  project_id: string;
  vehicle_id: string;
  vehicle_name: string;
  repair_date: string;
  repair_type: string;
  problem_description: string;
  workshop_mechanic: string;
  total_cost: number;
  is_active: boolean;
  remarks: string;
};