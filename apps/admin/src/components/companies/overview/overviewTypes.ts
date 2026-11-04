export interface SubscriptionData {
  subscriptionStatus: string;
  planType: string;
  subscription_end_date: any;
  trial_ends_at: any;
  activeModules: string[];
  maxStaff: number;
  company_name: string;
}

export interface PaymentItem {
  id: string;
  payment_id?: string;
  amount: number;
  purchased_modules?: string[];
  buyer_type?: string;
  paid_at?: any;
  status: string;
  created_at?: any;
}

export interface RefundRequestItem {
  id: string;
  payment_id?: string;
  amount?: number;
  quote_won?: number;
  tokens?: number;
  status: string;
  requested_at?: any;
  type: 'subscription' | 'token';
}

export interface PaymentsData {
  payments: PaymentItem[];
  subscriptionRefunds: RefundRequestItem[];
  tokenRefunds: RefundRequestItem[];
}

export interface TokenLotItem {
  id: string;
  kind: string;
  source: string;
  granted: number;
  remaining: number;
  status: string;
  expires_at?: any;
}

export interface CoinTransactionItem {
  id: string;
  type: string;
  amount: number;
  description?: string;
  created_at?: any;
}

export interface UsageTokensData {
  tokenLots: TokenLotItem[];
  transactions: CoinTransactionItem[];
  pricing?: Record<string, any> | null;
}

export interface SupportTicketItem {
  id: string;
  title: string;
  status: string;
  created_at?: any;
  reply?: string | null;
  replied_at?: any;
  user_email_masked?: string;
}

export interface SystemErrorItem {
  id: string;
  message: string;
  url?: string;
  count: number;
  last_seen_at?: any;
}

export interface AccessLogItem {
  id: string;
  uid: string;
  name_masked?: string;
  role?: string;
  count?: number;
  last_at?: any;
}

export interface IntegrationSummary {
  ml_demand_sensing: boolean;
  dhl: { enabled: boolean; keyConfigured: boolean };
  popbill: { enabled: boolean; idConfigured: boolean; keyConfigured: boolean };
  codef: { enabled: boolean; clientIdConfigured: boolean };
}

export interface AdminNoteItem {
  id: string;
  content: string;
  author_email: string;
  author_uid: string;
  created_at: any;
}

export interface CompanyOverviewResponse {
  success: boolean;
  company_code: string;
  subscription: { data?: SubscriptionData; error?: string };
  payments: { data?: PaymentsData; error?: string; truncated?: boolean };
  usageTokens: { data?: UsageTokensData; error?: string; truncated?: boolean };
  supportTickets: { data?: SupportTicketItem[]; error?: string; truncated?: boolean };
  errors: { data?: SystemErrorItem[]; error?: string; truncated?: boolean };
  accessLogs: { data?: AccessLogItem[]; error?: string; truncated?: boolean };
  integrations: { data?: IntegrationSummary; error?: string };
  notes: { data?: AdminNoteItem[]; error?: string; truncated?: boolean };
}
