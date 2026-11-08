import type { OperatorProfile, OperatorCompany } from '../lib/auth/operatorClient';

export type RankType = "사원" | "대리" | "과장" | "차장" | "부장" | "이사" | "대표";
export const RankWeight: Record<RankType, number> = {
  "사원": 1,
  "대리": 3,
  "과장": 4,
  "차장": 5,
  "부장": 6,
  "이사": 7,
  "대표": 99
};

export interface FirestoreTimestamp {
  seconds: number;
  nanoseconds: number;
  toDate?: () => Date;
}

export interface FirestoreUserData {
  uid?: string;
  email?: string;
  company_code?: string | null;
  company_name?: string | null;
  role?: "master" | "staff" | "personal" | "admin" | null;
  user_name?: string;
  rank?: RankType | null;
  permission_level?: number;
  planType?: 'PERSONAL' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | 'FREE' | null;
  subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'PENDING_CANCEL' | 'EXPIRED' | 'FREE' | null;
  subscription_end_date?: FirestoreTimestamp | Date | string | null;
  expire_date?: FirestoreTimestamp | Date | string | null;
  maxStaff?: number;
  maxLists?: number;
  is_blocked?: boolean;
  sessionId?: string | null;
}

export interface AppUser {
  uid: string;
  email: string;
  company_code: string | null;
  company_name: string | null;
  role: "master" | "staff" | "personal" | "admin" | null;
  user_name: string;
  rank?: RankType | null;
  permission_level?: number;
  planType?: 'PERSONAL' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | 'FREE' | null;
  subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'PENDING_CANCEL' | 'EXPIRED' | 'FREE' | null;
  expire_date?: FirestoreTimestamp | Date | string | null;
  maxStaff?: number;
  maxLists?: number;
  is_blocked?: boolean;
}

export interface AuthContextType {
  currentUser: { uid: string; email: string | null; getIdToken(forceRefresh?: boolean): Promise<string> } | null;
  appUser: AppUser | null;
  loading: boolean;
  operator?: OperatorProfile | null;
  company?: OperatorCompany | null;
  refreshOperator?(): Promise<void>;
  selectCompany?(companyId: string): Promise<void>;
  clearCompany?(): void;
}
