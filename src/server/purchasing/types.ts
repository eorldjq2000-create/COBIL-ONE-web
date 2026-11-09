export interface RequisitionFromShortageInput {
  recommendation_ids: string[];
  request_date?: string;
  title?: string | null;
  reason?: string | null;
  department_id?: string | null;
}

export interface RequisitionSubmitInput {
  row_version: number;
}

export interface CreateRfqInput {
  requisition_id?: string | null;
  closes_at?: string | null;
  title?: string | null;
}

export interface QuoteLineInput {
  item_id: string;
  quantity: string | number;
  unit_price: string | number;
  supply_amount_krw?: string | number;
}

export interface CreateQuoteInput {
  supplier_id: string;
  currency_code?: string;
  quoted_at?: string;
  lines?: QuoteLineInput[];
}

export interface AwardRfqInput {
  quote_id: string;
  row_version: number;
  warehouse_id?: string | null;
  order_date?: string;
}

export interface OrderSubmitInput {
  row_version: number;
}

export interface OrderCancelInput {
  row_version: number;
  reason?: string | null;
}

export interface MatchInput {
  purchase_order_line_id: string;
  goods_receipt_line_id?: string | null;
  invoice_line_id?: string | null;
  matched_quantity: string | number;
  matched_amount_krw: string | number;
}

export interface PurchaseRequisitionRow {
  id: string;
  company_id: string;
  document_no: string;
  request_date: string;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  title: string | null;
  reason: string | null;
  department_id: string | null;
  est_unit_price_krw: string | null;
  approval_instance_id: string | null;
  row_version: number;
}

export interface PurchaseRequisitionLineRow {
  id: string;
  company_id: string;
  requisition_id: string;
  line_no: number;
  item_id: string;
  quantity: string;
  required_on: string | null;
  est_unit_price_krw: string | null;
  row_version: number;
}

export interface PurchaseOrderRow {
  id: string;
  company_id: string;
  document_no: string;
  supplier_id: string;
  order_date: string;
  expected_receipt_date: string | null;
  warehouse_id: string | null;
  currency_code: string;
  exchange_rate: string | null;
  supply_amount_krw: string;
  tax_amount_krw: string;
  total_amount_krw: string;
  status: 'DRAFT' | 'ISSUED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
  row_version: number;
}
