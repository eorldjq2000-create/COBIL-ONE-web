export type ImportShipmentStatus =
  | 'ORDERED'
  | 'SHIPPED'
  | 'ARRIVED'
  | 'CLEARED'
  | 'RECEIVED'
  | 'CLOSED';

export type LandedCostAllocationMethod = 'VALUE' | 'QTY' | 'WEIGHT';

export interface ImportLineItem {
  item_id: string;
  item_name: string;
  qty: number;
  unit_price_foreign: number;
  amount_foreign?: number;
  weight_kg?: number;
  goods_amount_krw?: number;
  allocated_duty_krw?: number;
  allocated_extra_cost_krw?: number;
  allocated_cost_krw?: number;
  landed_unit_cost_krw?: number;
}

export interface ImportCustomsInfo {
  declaration_no: string;
  cleared_at?: string;
  duty: number;
  vat: number;
  fee: number;
  hs_code?: string;
}

export interface ImportCostItem {
  id?: string;
  type: 'FREIGHT' | 'INSURANCE' | 'OTHER';
  amount_krw: number;
  description?: string;
}

export interface LandedCostAllocationResult {
  lines: ImportLineItem[];
  total_foreign_amount: number;
  total_goods_krw: number;
  total_duty_krw: number;
  total_fee_krw: number;
  total_costs_krw: number;
  total_extra_krw: number;
  total_landed_cost_krw: number;
  allocation_method: LandedCostAllocationMethod;
  rounding_adjustment: number;
}

export interface ImportFxSettlement {
  settlement_rate: number;
  settled_date: string;
  booking_amount_krw: number;
  settlement_amount_krw: number;
  fx_diff_krw: number;
  fx_type: 'FX_GAIN' | 'FX_LOSS' | 'EVEN';
  fx_account_code: string;
  fx_account_name: string;
  journal_entry_id?: string;
}

export interface ImportShipment {
  id: string;
  shipment_no: string;
  po_ids: string[];
  supplier_id: string;
  supplier_name: string;
  currency: string;
  fx_rate_at_po: number;
  bl_no?: string;
  carrier?: string;
  departure_date?: string;
  eta?: string;
  arrived_at?: string;
  trade_doc_ids: string[];
  lines: ImportLineItem[];
  customs?: ImportCustomsInfo;
  costs: ImportCostItem[];
  allocation_method: LandedCostAllocationMethod;
  status: ImportShipmentStatus;
  received_at?: string;
  settled_at?: string;
  fx_settlement?: ImportFxSettlement;
  created_at: any;
  created_by: string;
  updated_at?: any;
  branch_uid?: string | null;
}
