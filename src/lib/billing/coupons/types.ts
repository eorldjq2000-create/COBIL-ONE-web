export type CouponType = 'PERCENT' | 'AMOUNT';
export type CouponApplies = 'FIRST' | 'RECURRING';

export interface Coupon {
  code: string;
  type: CouponType;
  value: number; // percentage (1-100) or KRW amount
  applies: CouponApplies;
  months?: number;
  modules?: string[];
  max_redemptions: number;
  redemption_count: number;
  per_company_limit: number;
  starts_at: string | Date;
  ends_at: string | Date;
  active: boolean;
  created_at?: unknown;
  updated_at?: unknown;
}

export type RedemptionStatus = 'ACTIVE' | 'REFUNDED';

export interface CouponRedemption {
  code: string;
  coupon_code: string;
  company_code: string;
  payment_id: string;
  user_id: string;
  discount_amount: number;
  original_amount: number;
  final_amount: number;
  status: RedemptionStatus;
  redeemed_at: unknown;
  refunded_at?: unknown;
}

export interface CouponCalculationInput {
  baseAmount: number;
  coupon: Coupon;
  selectedModules?: Record<string, boolean>;
  modulePrices?: Record<string, number>;
  activeModules?: Record<string, any>;
  companyRedemptionCount?: number;
  isFirstPayment?: boolean;
  now?: Date;
}

export interface DiscountCalculationResult {
  valid: boolean;
  errorCode?: string;
  errorMessage?: string;
  discountAmount: number;
  finalAmount: number;
}
