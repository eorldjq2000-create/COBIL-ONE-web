import { isModuleAllowed } from '@/lib/subscription/trialRule';
import { isLocalInstallMode } from '@/lib/local/localMode';
import type { AppUser } from '@/contexts/AuthContext';
import type { ModuleId } from '@/lib/billing/seatTypes';

export interface AppUserForModuleCheck {
  role?: string | null;
  subscriptionStatus?: string | null;
  trial_ends_at?: unknown;
  trialEndsAt?: unknown;
  created_at?: unknown;
  subscription_end_date?: unknown;
  subscriptionEndDate?: unknown;
  activeModules?: Record<string, { status?: string | null } | undefined> | null;
  moduleAccess?: ModuleId[] | string[] | null;
  [key: string]: unknown;
}

export interface ModuleAccessCheckResult {
  allowed: boolean;
  reason?: 'MODULE_NOT_SUBSCRIBED' | 'MODULE_NOT_ASSIGNED';
}

export function checkModuleAccess(
  appUser: AppUser | AppUserForModuleCheck | null | undefined,
  id: string
): ModuleAccessCheckResult {
  if (isLocalInstallMode()) return { allowed: true };
  if (id === 'collaboration') return { allowed: true };
  if (appUser?.role === 'admin') return { allowed: true };

  const modStatus = appUser?.activeModules?.[id]?.status;
  const userFields = appUser as AppUserForModuleCheck | null | undefined;

  const isSubscribed = isModuleAllowed({
    subscriptionStatus: appUser?.subscriptionStatus,
    trial_ends_at: userFields?.trial_ends_at,
    created_at: userFields?.created_at,
    subscription_end_date: appUser?.subscription_end_date,
    moduleStatus: modStatus,
    role: appUser?.role,
  });

  if (!isSubscribed) {
    return { allowed: false, reason: 'MODULE_NOT_SUBSCRIBED' };
  }

  const access = userFields?.moduleAccess;
  if (Array.isArray(access)) {
    if (access.includes(id as ModuleId)) {
      return { allowed: true };
    }
    return { allowed: false, reason: 'MODULE_NOT_ASSIGNED' };
  }

  return { allowed: true };
}

export function hasModuleForUser(
  appUser: AppUser | AppUserForModuleCheck | null | undefined,
  id: string
): boolean {
  return checkModuleAccess(appUser, id).allowed;
}
