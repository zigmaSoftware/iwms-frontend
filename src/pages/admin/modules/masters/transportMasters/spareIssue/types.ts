export type SpareIssue = {
  unique_id: string;
  company_id: string;
  project_id: string;
  vehicle_id: string;
  vehicle_no?: string;
  transaction_date: string;
  transaction_type: "ISSUE" | "RETURN";
  transaction_type_id?: "ISSUE" | "RETURN";
  item_id: string;
  item_code: string;
  item_name: string;
  quantity: number;
  remarks: string;
  is_active: boolean;
};
