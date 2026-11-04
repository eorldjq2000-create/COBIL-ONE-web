export const REFUND_REQUIRED_STATUSES = [
  'COMPANY_NOT_FOUND_REFUND_REQUIRED',
  'EXPIRED_PAID_REFUND_REQUIRED',
  'RENEWAL_AMOUNT_MISMATCH_REFUND_REQUIRED',
  'REVISION_MISMATCH_REFUND_REQUIRED',
  'SEAT_BELOW_ASSIGNED_REFUND_REQUIRED',
  'SUPERSEDED_REFUND_REQUIRED',
  'LEGACY_PENDING_REVIEW_REQUIRED',
  'PAID_AFTER_FAILED_REFUND_REQUIRED',
  'UNMATCHED_PAID_REVIEW_REQUIRED',
  'RENEWAL_APPLY_FAILED_REVIEW_REQUIRED',
] as const;

export type RefundRequiredStatus = (typeof REFUND_REQUIRED_STATUSES)[number];

export interface RefundRequiredPaymentItem {
  paymentId: string;
  company_code: string | null;
  uid: string | null;
  amount: number | null;
  status: string | null;
  error: string | null;
  created_at: string | null;
  updated_at: string | null;
}
