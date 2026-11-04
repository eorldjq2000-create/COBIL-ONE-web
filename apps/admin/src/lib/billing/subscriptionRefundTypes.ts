export interface SubscriptionRefundRequestItem {
  id: string;
  company_code: string;
  payment_id: string;
  amount: number;
  credits_applied?: number;
  paid_at?: any;
  window_ends_at?: any;
  buyer_type?: string;
  rule?: string;
  evidence?: any;
  charge_kind?: string;
  status: 'REQUESTED' | 'PG_REQUESTED' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';
  requested_by: string;
  requested_at: any;
  due_at?: any;
  idempotency_key?: string;
  pg_attempt_id?: string;
  pg_attempt_at?: any;
  history?: any[];
  processed_by?: string;
  processed_at?: any;
  reject_reason?: string;
  rejected_at?: any;
  pg_cancellation_id?: string;
  pg_cancelled_at?: any;
  company_name?: string;
}

export const isEffectiveCanc = (c: any, reqId: string) =>
  c?.reason?.includes(`SUB_REFUND:${reqId}`) && (c.status === 'SUCCEEDED' || c.status === 'REQUESTED');
