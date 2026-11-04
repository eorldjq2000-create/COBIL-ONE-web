import { DateLike } from '@/lib/kst';

export interface CompanyRevenueRecord {
  company_code: string;
  company_name?: string;
  status?: string;
  subscriptionStatus: string;
  billingCycle?: 'MONTHLY' | 'YEARLY' | string;
  activeModules?: Record<string, { status?: string } | boolean> | string[];
  moduleSeats?: Record<string, { extra?: number }>;
  trial_ends_at?: DateLike;
  subscription_end_date?: DateLike;
  first_paid_at?: DateLike;
}

export interface PaymentRecord {
  payment_id: string;
  user_id?: string;
  company_code?: string;
  amount: number;
  status: string;
  paid_at?: DateLike;
  created_at?: DateLike;
  purchased_modules?: string[];
  billing_cycle?: string;
}

export interface RefundRecord {
  refund_id?: string;
  payment_id?: string;
  company_code?: string;
  amount: number;
  status: string;
  refunded_at?: DateLike;
  created_at?: DateLike;
}

export type PricingTable = Record<string, number>;

export interface MonthKstRange {
  year: number;
  month: number; // 1 ~ 12
  yearMonth: string; // "YYYYMM"
  startKst: Date;
  endKst: Date;
}

export interface ModuleRevenueDetail {
  revenue: number;
  mrr: number;
  active_count: number;
}

export interface MonthlyRevenueSnapshot {
  month: string; // YYYYMM
  mrr: number;
  arr: number;
  net_revenue: number;
  gross_revenue: number;
  refund_amount: number;
  refund_count: number;
  new_mrr: number;
  expansion_mrr: number;
  contraction_mrr: number;
  churned_mrr: number;
  net_new_mrr: number;
  active_companies_count: number;
  churned_companies_count: number;
  churn_rate: number;
  trial_ended_count: number;
  trial_converted_count: number;
  trial_conversion_rate: number;
  module_breakdown: Record<string, ModuleRevenueDetail>;
  is_finalized: boolean;
  finalized_at: string | null;
  updated_at: string;
  computed_at: string;
}

export interface RevenueKpiSummary {
  mrr: number;
  arr: number;
  net_new_mrr: number;
  churn_rate: number;
  trial_conversion_rate: number;
  refund_amount: number;
  net_revenue: number;
  gross_revenue: number;
  active_companies_count: number;
  current_month: string;
}
