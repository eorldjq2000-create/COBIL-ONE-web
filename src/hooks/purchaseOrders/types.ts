export interface Client {
  id: string;
  client_name: string;
}

export interface ApprovalStep {
  uid: string;
  name: string;
  rank: string;
  status: "PENDING" | "APPROVED" | "SKIPPED";
  actual_approver_uid?: string;
  actual_approver_name?: string;
  approved_at?: any;
  is_auto_approved?: boolean;
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  supplier_id: string;
  supplier_name: string;
  total_amount: number;
  request_date: string;
  status: "PENDING_APPROVAL" | "PENDING_INBOUND" | "APPROVED" | "RECEIVED" | "COMPLETED" | "CANCELLED";
  created_at: string;
  created_by: string;
  branch: string;
  branch_id?: string;
  vendor_id?: string;
  memo?: string;
  approval_line: ApprovalStep[];
  current_step_index: number;
  pending_since?: string;
  payment_status?: "PAID" | "UNPAID" | "PARTIALLY_PAID";
  payment_seq?: number;
  cumulative_paid_amount?: number;
  payment_ledger_id?: string | null;
  payment_journal_id?: string | null;
  ledger_skipped_reason?: string;
  closed_reason?: string;
  closed_at?: string;
  closed_by?: string;
  paid_at?: string;
  paid_by?: string;
}

export interface POItem {
  item_id?: string;
  item_name: string;
  sku_code: string;
  qty: number;
  quantity?: number;
  unit_price: number;
  received_qty?: number;
}
