import { isModuleAllowed } from '@/lib/subscription/trialRule';
import type { AppUser } from '@/contexts/AuthContext';

export interface AppUserForModuleCheck {
  role?: string | null;
  subscriptionStatus?: string | null;
  trial_ends_at?: unknown;
  trialEndsAt?: unknown;
  created_at?: unknown;
  subscription_end_date?: unknown;
  subscriptionEndDate?: unknown;
  activeModules?: Record<string, { status?: string | null } | undefined> | null;
}

export function hasModuleForUser(
  appUser: AppUser | AppUserForModuleCheck | null | undefined,
  id: string
): boolean {
  if (id === 'collaboration') return true;
  if (appUser?.role === 'admin') return true;

  const modStatus = appUser?.activeModules?.[id]?.status;
  const userFields = appUser as AppUserForModuleCheck | null | undefined;

  return isModuleAllowed({
    subscriptionStatus: appUser?.subscriptionStatus,
    trial_ends_at: userFields?.trial_ends_at,
    created_at: userFields?.created_at,
    subscription_end_date: appUser?.subscription_end_date,
    moduleStatus: modStatus,
    role: appUser?.role,
  });
}
