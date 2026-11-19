import { RankType, RankWeight } from '@/constants/rankWeight';
import type { RankPermissionMatrix } from '@/utils/permissions/types';

export type { RankType };
export { RankWeight };

export interface UserPermissions {
  canViewClients?: boolean;
  canViewOrders?: boolean;
  canApproveOrders?: boolean;
  canViewTransactions?: boolean;
  canViewFinance?: boolean;
  canViewSales?: boolean;
  canViewProduction?: boolean;
  canViewLogistics?: boolean;
  canViewHR?: boolean;
  canViewApproval?: boolean;
  canWriteFinance?: boolean;
  canWriteSales?: boolean;
  canWritePurchase?: boolean;
  canWriteLogistics?: boolean;
  canWriteProduction?: boolean;
  canWriteHR?: boolean;
  canManagePermissions?: boolean;
  canViewAllPayroll?: boolean;
  canViewEvaluations?: boolean;
  payrollAlertEnabled?: boolean;
  canViewAllBranches?: boolean;
  canViewAllBranchFinance?: boolean;
  canManageWarehouse?: boolean;
  canViewWarehouse?: boolean;
  receiveStockAlerts?: boolean;
  canManageSettings?: boolean;
  canManageEmployeeId?: boolean;
  allowedBranches?: string[] | null;
}

export interface AppUser {
  uid: string;
  company_id?: string | null;
  member_id?: string | null;
  stamp_url?: string | null;
  trial_ends_at?: string | null;
  email: string;
  company_code: string | null;
  company_name: string | null;
  company_logo?: string | null;
  role: "master" | "staff" | "personal" | "admin" | null;
  user_name: string;
  rank?: RankType | null;
  branch?: string | null;
  permission_level?: number | null;
  planType?: string | null;
  isProOrAbove?: boolean;
  subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELED' | null;
  subscription_end_date?: any; 
  billingCycle?: 'MONTHLY' | null;
  maxStaff?: number | null;
  maxLists?: number | null;
  is_blocked?: boolean;
  custom_permissions?: UserPermissions | null;
  is_approved?: boolean;
  hasPinSet?: boolean | null;
  employee_id?: string | null;
  activeModules?: Record<string, { status: 'ACTIVE' | 'EXPIRED' | 'INACTIVE' | 'TRIAL', expiresAt?: any }>;
  serviceCredits?: number | null;
  ai_token_balance?: number;
  companyDefaultWriteRank?: number | null;
  rankPermissionMatrix?: RankPermissionMatrix | null;
  mfa_enabled?: boolean;
  mfa_enrolled_at?: any;
  branch_uid?: string | null;
  allowed_branch_uids?: string[];
  branch_isolation?: boolean;
  branch_isolation_state?: 'unknown' | 'off' | 'on';
}
