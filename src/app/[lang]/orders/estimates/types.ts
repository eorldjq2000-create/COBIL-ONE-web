export interface Estimate {
  id: string;
  estimate_number: string;
  client_id: string;
  client_name: string;
  total_amount: number;
  expiry_date: string;
  status: "DRAFT" | "ACCEPTED" | "EXPIRED";
  memo?: string;
}

export interface EstimateItem {
  id: string;
  item_name: string;
  qty: number;
  estimated_price: number;
}
