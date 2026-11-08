export interface VersionedRow { id: string; row_version?: number }
export interface WarehouseRow extends VersionedRow {
  code: string;
  name: string;
  warehouse_type?: string | null;
  status?: string;
}
export interface ItemRow extends VersionedRow {
  sku: string;
  name: string;
  base_uom_id: string;
  tracking_type: 'NONE' | 'LOT' | 'SERIAL';
  safety_stock_qty?: string | null;
}
export interface UomRow extends VersionedRow { code: string; name: string }
export interface PartyRow extends VersionedRow {
  party_code: string;
  legal_name: string;
  trade_name?: string | null;
  tax_number?: string | null;
}
export interface LocationRow extends VersionedRow {
  warehouse_id: string;
  parent_id?: string | null;
  code: string;
  name: string;
  location_type: 'INTERNAL' | 'TRANSIT' | 'QC' | 'SUBCONTRACT' | 'CUSTOMER' | 'SCRAP';
}
export interface BalanceRow extends VersionedRow {
  item_id: string;
  warehouse_id?: string | null;
  location_id: string;
  lot_id?: string | null;
  serial_id?: string | null;
  on_hand: string;
  reserved: string;
  hold: string;
}
export interface MovementRow extends VersionedRow {
  movement_no: string;
  item_id: string;
  from_location_id?: string | null;
  to_location_id?: string | null;
  quantity: string;
  movement_date: string;
  movement_type: string;
  source_type: string;
}
