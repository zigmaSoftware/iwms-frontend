export type SpareStock = {
  unique_id: string;
  company_id: string;
  project_id: string;
  item_id: string;
  item_code: string;
  item_name: string;
  received_date: string;
  received_quantity: number;
  unit_price: number;
  total_amount?: number;
  supplier: string;
  remarks: string;
  is_active: boolean;
  document?: string | null;
};

export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

/** One row of GET spare-stocks/summary/ — balance = purchased + returned - issued. */
export type SpareStockSummaryRow = {
  item_id: string;
  item_name: string;
  item_code: string;
  category_id: string;
  category_name: string;
  unit: string;
  reorder_level: number;
  purchased: number;
  issued: number;
  returned: number;
  current_stock: number;
  stock_status: StockStatus;
  is_active: boolean;
};
