import { RankType, UserPermissions } from "@/contexts/AuthContext";

export type WorkType = '근무자' | '퇴직자' | '프리랜서' | '알바';

export interface StaffUser {
  uid: string;
  user_name: string;
  email: string;
  role: string;
  rank?: RankType;
  branch?: string;
  is_approved?: boolean;
  joined_at?: any;
  custom_permissions?: UserPermissions;
  work_type?: WorkType;
  marketing_consent?: boolean;
  marketing_consent_date?: any;
  employee_id?: string;
  member_id?: string | null;
  row_version?: number;
}

export interface BranchTransfer {
  id: string;
  staff_uid: string;
  staff_name: string;
  from_branch: string;
  to_branch: string;
  status: string;
  requested_at: any;
  requested_by_name: string;
}

export type PermTab = "modules" | "branches" | "write";
