/**
 * Types for Serial Number Ledger
 */

export type SerialStatus = 'IN' | 'OUT' | 'SHIPPED' | 'RETURNED' | 'SCRAPPED';

export type SerialHistoryAction =
  | 'RECEIVED'
  | 'OUT'
  | 'SHIPPED'
  | 'RETURNED'
  | 'SCRAPPED';

export interface SerialHistoryEntry {
  at: any;
  action: SerialHistoryAction;
  ref?: string;
  by?: string;
  memo?: string;
}

export interface SerialLedgerEntry {
  item_id: string;
  serial: string;
  serial_number: string;
  status: SerialStatus;
  warehouse_id?: string;
  list_id?: string;
  lot_no?: string;
  client_id?: string;
  client_name?: string;
  shipment_id?: string;
  warranty_until?: string | null;
  history: SerialHistoryEntry[];
  created_at?: any;
  updated_at?: any;
}
