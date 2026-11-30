import type { User } from '@supabase/supabase-js';
import type { AppUser, RankType } from './types';
import type { MeProfile } from '@/lib/v2/profile';
import { isCompanyMaster, summarizePermissions } from '@/lib/v2/profilePermissions';
import { MODULE_IDS, type ModuleId } from '@/lib/billing/seatTypes';
import { isLocalInstallMode } from '@/lib/local/localMode';

export function fromMeProfile(user: User, me: MeProfile): AppUser | null {
  if (me.authUserId !== user.id || !me.profile) return null;
  const profile = me.profile;
  const subscription = profile.subscription;
  const localMode = isLocalInstallMode();
  const hasSubModules = Object.keys(subscription?.modules ?? {}).length > 0;
  const localModuleFallback = localMode && !hasSubModules;
  const baseSubStatus = subscription?.status === 'CANCELLED' ? 'CANCELED'
    : subscription?.status === 'PAST_DUE' || subscription?.status === 'SUSPENDED' ? 'EXPIRED'
    : subscription?.status ?? null;
  const activeModules = localModuleFallback
    ? Object.fromEntries(MODULE_IDS.map((id) => [id, { status: 'ACTIVE' as const, expiresAt: null }]))
    : (subscription?.modules ?? {});
  const moduleAccess = (localModuleFallback
    ? [...MODULE_IDS]
    : (isCompanyMaster(profile) || profile.seatAssigned ? Object.keys(subscription?.modules ?? {}) : [])) as ModuleId[];
  const employeeBranch = profile.branches.find(branch => branch.id === profile.employee?.branchId);
  const branch = employeeBranch ?? (!profile.companyWide ? profile.branches[0] : undefined);
  const factor = user.factors?.find(item => item.factor_type === 'totp' && item.status === 'verified');
  const endDate = subscription?.endsOn ? `${subscription.endsOn}T23:59:59.999+09:00` : null;
  return {
    uid: user.id, email: user.email ?? '', company_id: profile.company.id, member_id: profile.member.id,
    company_code: profile.company.code, company_name: profile.company.name,
    company_logo: profile.settings.company_logo ?? null, stamp_url: profile.settings.stamp_url ?? null,
    user_name: profile.member.name, role: isCompanyMaster(profile) ? 'master' : 'staff',
    rank: (profile.grade?.name ?? null) as RankType | null, permission_level: profile.grade?.rank ?? null,
    branch: branch?.name ?? null, branch_uid: branch?.id ?? null,
    allowed_branch_uids: profile.branches.map(item => item.id),
    branch_isolation: !profile.companyWide, branch_isolation_state: profile.companyWide ? 'off' : 'on',
    employee_id: profile.employee?.code ?? null,
    custom_permissions: summarizePermissions(profile),
    companyDefaultWriteRank: profile.settings.companyDefaultWriteRank ?? null,
    rankPermissionMatrix: profile.settings.rankPermissionMatrix ?? null,
    planType: subscription?.planCode ?? null,
    isProOrAbove: ['COMPANY_10', 'COMPANY_15', 'COMPANY_UNLIMITED'].includes(subscription?.planCode ?? ''),
    subscriptionStatus: localModuleFallback ? (baseSubStatus ?? 'ACTIVE') : baseSubStatus,
    subscription_end_date: endDate,
    trial_ends_at: subscription?.status === 'TRIAL' ? endDate : null,
    activeModules,
    moduleAccess,
    maxStaff: subscription?.maxStaff ?? null, maxLists: subscription?.maxLists ?? null,
    billingCycle: null, serviceCredits: null, ai_token_balance: profile.aiTokenBalance,
    hasPinSet: null, mfa_enabled: Boolean(factor) || me.aal === 'aal2',
    mfa_enrolled_at: factor?.created_at ?? null,
    is_blocked: profile.company.status !== 'ACTIVE' || profile.member.status !== 'ACTIVE',
    is_approved: true,
  };
}
