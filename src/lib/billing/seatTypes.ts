export const MODULE_IDS = [
  'core',
  'scm',
  'production',
  'sales',
  'finance',
  'hr',
  'approval',
  'qms',
] as const;

export type ModuleId = (typeof MODULE_IDS)[number];

export type CompanySubscriptionState = 'ACTIVE' | 'TRIAL' | 'EXPIRED' | 'FREE' | 'LEGACY';

export interface ModuleSeatInfo {
  included: number;
  extra: number;
  bonus?: number;
  capacity: number;
  unitPrice: number;
  canBuy: boolean;
}

export interface SeatTable {
  state: CompanySubscriptionState;
  modules: Record<ModuleId, ModuleSeatInfo>;
  joinCap: number;
  enforceAssignment: boolean;
  seatModules: ModuleId[];
}

export interface ModuleUsageTally {
  assigned: number;
  pending: number;
  used: number;
}

export interface UserLike {
  uid?: string;
  role?: string | null;
  moduleAccess?: ModuleId[] | null;
  status?: string | null;
  is_withdrawn?: boolean | null;
  created_at?: unknown;
  [key: string]: unknown;
}

export interface InviteLike {
  id?: string;
  status?: string | null;
  module_access?: ModuleId[] | null;
  expires_at?: unknown;
  expiresAt?: unknown;
  [key: string]: unknown;
}

export interface CompanyLike {
  planType?: string | null;
  subscriptionStatus?: string | null;
  subscription_end_date?: unknown;
  subscriptionEndDate?: unknown;
  trial_ends_at?: unknown;
  trialEndsAt?: unknown;
  created_at?: unknown;
  seat_assignment_started_at?: unknown;
  activeModules?: Record<string, { status?: string } | undefined> | null;
  moduleSeats?: Record<string, { extra?: number; bonus?: number; extraUnitPrice?: number } | undefined> | null;
  [key: string]: unknown;
}
