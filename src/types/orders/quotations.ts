export interface QuotationItem {
  item_id: string;
  item_name: string;
  spec?: string;
  qty: number;
  unit_price: number;
  supply_amount: number;
  vat: number;
  total_amount: number;
  remark?: string;
}

export interface Quotation {
  id?: string;
  quotation_no: string;
  revision: number;
  company_code: string;
  branch_id: string;
  client_id: string;
  client_name: string;
  client_biz_no?: string;
  client_ceo?: string;
  client_email?: string;
  client_phone?: string;
  client_address?: string;
  valid_until: string;
  delivery_terms?: string;
  payment_terms?: string;
  items: QuotationItem[];
  total_supply_amount: number;
  total_vat: number;
  total_amount: number;
  vat_included: boolean;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'CONVERTED' | 'REJECTED' | 'EXPIRED';
  sales_order_id?: string;
  sales_order_no?: string;
  contract_id?: string;
  contract_no?: string;
  contracted_at?: unknown;
  memo?: string;
  created_by: string;
  created_at: any;
  updated_at: any;
}

export interface ShipmentItemDetail {
  item_id: string;
  item_name: string;
  spec?: string;
  ordered_qty: number;
  shipped_qty: number;
  current_ship_qty: number;
  remaining_qty: number;
  unit_price: number;
  supply_amount: number;
  vat: number;
  total_amount: number;
}
