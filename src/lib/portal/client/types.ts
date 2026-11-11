export type PortalOrderStage =
  | 'RECEIVED'
  | 'APPROVED'
  | 'PARTIAL'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'REJECTED'
  | 'CANCELED'
  | 'UNKNOWN';

export interface PortalLoginRequest {
  email: string;
  password: string;
}

export interface PortalLoginResponse {
  custom_token: string;
  status: 'ACTIVE' | 'PENDING_EMAIL';
}

export interface PortalPasswordRequest {
  current_password: string;
  new_password: string;
}

export interface PortalPasswordResponse {
  custom_token: string;
}

export interface PortalMeSeller {
  name: string;
  logo_data_url?: string;
}

export interface PortalMeSettings {
  show_ledger: boolean;
}

export interface PortalMeResponse {
  name: string;
  email: string;
  client_name: string;
  seller: PortalMeSeller;
  settings: PortalMeSettings;
}

export interface PortalPatchMeRequest {
  name: string;
}

export interface PortalPatchMeResponse {
  ok: boolean;
  name: string;
}

export interface PortalSummaryResponse {
  in_progress_orders: number;
  shipments_this_month: number;
  receivable_balance: number;
  as_of: string;
}

export interface PortalOrderItemView {
  item_name: string;
  spec: string;
  qty: number;
  unit_price: number;
  amount: number;
  shipped_qty: number;
}

export interface PortalOrderShipmentView {
  shipment_no: string;
  status: string;
  created_at: string;
}

export interface PortalOrderSummaryView {
  id: string;
  order_number: string;
  created_at: string;
  total_amount: number;
  stage: PortalOrderStage;
  item_count: number;
}

export interface PortalOrderDetailView {
  id: string;
  order_number: string;
  created_at: string;
  total_amount: number;
  stage: PortalOrderStage;
  items: PortalOrderItemView[];
  shipments: PortalOrderShipmentView[];
}

export interface PortalOrdersResponse {
  orders: PortalOrderSummaryView[];
  next_cursor?: string;
}

export interface PortalShipmentSummaryView {
  id?: string;
  shipment_no: string;
  order_number?: string;
  created_at: string;
  status: string;
  carrier_name: string;
  tracking_number: string;
  tracking_url?: string;
  delivered_at?: string;
}

export interface PortalShipmentsResponse {
  shipments: PortalShipmentSummaryView[];
  next_cursor?: string;
}

export interface PortalDeliveryNoteSellerView {
  company_name: string;
  biz_no?: string;
  ceo_name?: string;
  address?: string;
  phone?: string;
}

export interface PortalDeliveryNoteClientView {
  client_id: string;
  client_name: string;
}

export interface PortalDeliveryNoteItemView {
  item_name: string;
  spec?: string;
  qty: number;
  unit_price: number;
  amount: number;
}

export interface PortalDeliveryNoteView {
  id: string;
  shipment_no: string;
  shipped_at: string;
  seller: PortalDeliveryNoteSellerView;
  client: PortalDeliveryNoteClientView;
  items: PortalDeliveryNoteItemView[];
  total_amount: number;
}

export interface PortalInvoiceSummaryView {
  id?: string;
  date: string;
  supply_amount: number;
  tax_amount: number;
  total: number;
  status: string;
  app_no: string;
}

export interface PortalInvoicesResponse {
  invoices: PortalInvoiceSummaryView[];
  next_cursor?: string;
}

export interface PortalLedgerEntryView {
  date: string;
  type: 'SALE' | 'COLLECTION' | 'RETURN';
  amount: number;
  balance: number;
  ref_no?: string;
}

export interface PortalLedgerResponse {
  balance: number;
  as_of: string;
  opening_balance?: number;
  entries?: PortalLedgerEntryView[];
  truncated?: boolean;
}

export interface PortalApiErrorBody {
  error?: string;
  code?: string;
  message?: string;
}
