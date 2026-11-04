export type SerialStatus = 'IN' | 'OUT' | 'SHIPPED' | 'RETURNED' | 'SCRAPPED';

export interface SerialHistoryEvent {
  at: any;
  action: string;
  ref?: string;
  by?: string;
  memo?: string;
}

export interface SerialItem {
  id: string;
  item_id: string;
  item_name?: string;
  serial: string;
  serial_number?: string;
  status: SerialStatus;
  warehouse_id?: string;
  list_id?: string;
  client_id?: string;
  client_name?: string;
  shipment_id?: string;
  warranty_until?: string | null;
  history?: SerialHistoryEvent[];
  created_at?: any;
  updated_at?: any;
}
