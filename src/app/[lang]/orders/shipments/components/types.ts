export interface StatusHistoryEntry {
  status: string;
  updated_at: string;
  processor_id: string;
  details?: string;
}

export interface Shipment {
  id: string;
  shipment_no?: string;
  order_number?: string;
  sales_order_no?: string;
  sales_order_id?: string;
  client_name?: string;
  carrier?: string;
  carrier_name?: string;
  invoice_no?: string;
  tracking_number?: string;
  bin_location_code?: string;
  lot_number?: string;
  quality_hold?: boolean;
  branch_id?: string;
  warehouse_id?: string;
  items?: any[];
  total_amount?: number;
  status: string;
  status_history?: StatusHistoryEntry[];
  shipped_at?: any;
  created_at?: any;
  waybills?: any[];
  tracking_numbers?: string[];
  carrier_code?: string;
  tracking_status?: string;
  tracking_source?: string;
  tracking_checked_at?: any;
}
