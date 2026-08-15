export interface StatusHistoryEntry {
  status: string;
  updated_at: string;
  processor_id: string;
  details?: string;
}

export interface Shipment {
  id: string;
  order_number: string;
  carrier: string;
  invoice_no: string;
  bin_location_code: string;
  lot_number?: string;
  quality_hold?: boolean;
  status: string;
  status_history: StatusHistoryEntry[];
}
