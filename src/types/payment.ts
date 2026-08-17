export interface PendingPaymentData {
  company_code: string;
  planType?: string;
  uid: string;
  selectedPlan?: string;
  billingCycle?: 'monthly' | 'yearly';
  selectedModules?: Record<string, boolean>;
  amount?: number;
  status?: string;
  paymentId?: string;
  created_at?: string;
}

export interface PricingConfigData {
  monthlyBasic?: number;
  monthlyPro?: number;
  monthlyPremium?: number;
  salePercentage?: number;
  [key: string]: unknown;
}

export interface PortOneCustomData {
  company_code?: string;
  planType?: string;
  billingCycle?: string;
  uid?: string;
  [key: string]: unknown;
}
