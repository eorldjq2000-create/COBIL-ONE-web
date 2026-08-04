export type RankType = "사원" | "대리" | "과장" | "차장" | "부장" | "지점장" | "이사" | "대표";
export const RankWeight: Record<RankType, number> = {
  "사원": 1,
  "대리": 3,
  "과장": 4,
  "차장": 5,
  "부장": 6,
  "지점장": 7,
  "이사": 8,
  "대표": 99
};

export interface UserPermissions {
  canViewClients?: boolean;
  canViewOrders?: boolean;
  canApproveOrders?: boolean;
  canViewTransactions?: boolean;
  canViewFinance?: boolean;
  canViewSales?: boolean;
  canViewProduction?: boolean;
  canViewHR?: boolean;
  canViewApproval?: boolean;
  canWriteFinance?: boolean;
  canWriteSales?: boolean;
  canWriteProduction?: boolean;
  canViewAllPayroll?: boolean;
  payrollAlertEnabled?: boolean;
  canViewAllBranches?: boolean;
  canManageWarehouse?: boolean;
  canViewWarehouse?: boolean;
  receiveStockAlerts?: boolean;
  canManageSettings?: boolean;
}

export interface AppUser {
  uid: string;
  email: string;
  company_code: string | null;
  company_name: string | null;
  company_logo?: string | null;
  role: "master" | "staff" | "personal" | "admin" | null;
  user_name: string;
  rank?: RankType | null;
  branch?: string | null;
  permission_level?: number;
  planType?: 'PERSONAL' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | null;
  isProOrAbove?: boolean;
  subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELED' | null;
  subscription_end_date?: any; 
  billingCycle?: 'MONTHLY' | null;
  maxStaff?: number;
  maxLists?: number;
  is_blocked?: boolean;
  custom_permissions?: UserPermissions;
  is_approved?: boolean;
  activeModules?: Record<string, { status: 'ACTIVE' | 'EXPIRED' | 'INACTIVE' | 'TRIAL', expiresAt?: any }>;
  serviceCredits?: number;
  ai_token_balance?: number;
  companyDefaultWriteRank?: number;
}
