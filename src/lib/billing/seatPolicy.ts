import { toEpochMs } from '@/lib/subscription/trialRule';
import { getPlanLimits } from '@/lib/planLimits';
import {
  MODULE_IDS,
  type ModuleId,
  type CompanySubscriptionState,
  type ModuleSeatInfo,
  type SeatTable,
  type ModuleUsageTally,
  type UserLike,
  type InviteLike,
  type CompanyLike,
} from './seatTypes';

export * from './seatTypes';

export function moduleToPricingKey(moduleId: ModuleId): string {
  return moduleId.charAt(0).toUpperCase() + moduleId.slice(1);
}

export function getSeatIncludedKey(moduleId: ModuleId): string {
  return `seatIncluded${moduleToPricingKey(moduleId)}`;
}

export function getSeatPriceKey(moduleId: ModuleId): string {
  return `seatPrice${moduleToPricingKey(moduleId)}`;
}

export function getSubscriptionState(company: CompanyLike, nowMs: number = Date.now()): CompanySubscriptionState {
  if (company.planType === 'PERSONAL') return 'FREE';
  const legacyPlans = ['COMPANY_5', 'COMPANY_10', 'COMPANY_15', 'COMPANY_UNLIMITED'];
  if (company.planType && legacyPlans.includes(company.planType)) return 'LEGACY';

  const status = company.subscriptionStatus;
  const subEndMs = toEpochMs(company.subscription_end_date ?? company.subscriptionEndDate);

  if (status === 'ACTIVE') return subEndMs === null || subEndMs > nowMs ? 'ACTIVE' : 'EXPIRED';
  if (status === 'CANCELED') return subEndMs !== null && subEndMs > nowMs ? 'ACTIVE' : 'EXPIRED';
  if (status === 'TRIAL') {
    const trialEndMs = toEpochMs(company.trial_ends_at ?? company.trialEndsAt);
    return trialEndMs !== null && trialEndMs > nowMs ? 'TRIAL' : 'EXPIRED';
  }
  if (!status || status === 'FREE') {
    const createdMs = toEpochMs(company.created_at ?? company['createdAt']);
    return createdMs !== null && createdMs + 14 * 24 * 60 * 60 * 1000 > nowMs ? 'TRIAL' : 'FREE';
  }
  return 'EXPIRED';
}

export function getSeatModules(company: CompanyLike, nowMs: number = Date.now()): ModuleId[] {
  if (company.subscriptionStatus === 'ACTIVE') {
    const mods = company.activeModules || {};
    return MODULE_IDS.filter((id) => mods[id]?.status === 'ACTIVE' || mods[id]?.status === 'TRIAL');
  }
  const state = getSubscriptionState(company, nowMs);
  if (state === 'TRIAL') return [...MODULE_IDS];
  if (state === 'LEGACY') return [...MODULE_IDS];
  return [];
}

export function getSeatTable(
  company: CompanyLike,
  pricing: Record<string, unknown> = {},
  nowMs: number = Date.now()
): SeatTable {
  const state = getSubscriptionState(company, nowMs);
  const seatModules = getSeatModules(company, nowMs);
  const enforceAssignment = company.subscriptionStatus === 'ACTIVE' && Boolean(company.seat_assignment_started_at);
  const modules = {} as Record<ModuleId, ModuleSeatInfo>;

  for (const m of MODULE_IDS) {
    const rawInc = pricing[getSeatIncludedKey(m)];
    const included = typeof rawInc === 'number' ? rawInc : 5;
    const seatConfig = company.moduleSeats?.[m];
    const extra = company.subscriptionStatus === 'ACTIVE' ? Number(seatConfig?.extra || 0) : 0;
    const capacity = included + extra;
    const rawPrice = pricing[getSeatPriceKey(m)];
    const unitPrice = typeof rawPrice === 'number' ? rawPrice : 0;
    modules[m] = { included, extra, capacity, unitPrice, canBuy: unitPrice > 0 };
  }

  let joinCap = 1;
  if (company.subscriptionStatus === 'ACTIVE') {
    joinCap = seatModules.reduce((acc, m) => acc + modules[m].capacity, 0) + 5;
  } else if (state === 'TRIAL') {
    joinCap = seatModules.reduce((acc, m) => acc + modules[m].included, 0) + 5;
  } else {
    const limits = getPlanLimits(company);
    joinCap = limits.maxStaff;
  }

  return { state, modules, joinCap, enforceAssignment, seatModules };
}

export function getEffectiveAccess(
  user: UserLike,
  _company: CompanyLike,
  seatModulesList: ModuleId[]
): ModuleId[] {
  if (Array.isArray(user.moduleAccess)) return user.moduleAccess;
  return [...seatModulesList];
}

export function canUseModule(
  user: UserLike,
  company: CompanyLike,
  moduleId: ModuleId,
  options?: { isExemptPath?: boolean; nowMs?: number }
): { allowed: boolean; reason?: 'MODULE_NOT_SUBSCRIBED' | 'MODULE_NOT_ASSIGNED' } {
  if (user.role === 'admin') return { allowed: true };
  if (user.role === 'master' && options?.isExemptPath) return { allowed: true };

  const seatModulesList = getSeatModules(company, options?.nowMs);
  if (!seatModulesList.includes(moduleId)) {
    return { allowed: false, reason: 'MODULE_NOT_SUBSCRIBED' };
  }

  if (company.subscriptionStatus === 'ACTIVE') {
    const effective = getEffectiveAccess(user, company, seatModulesList);
    return effective.includes(moduleId) ? { allowed: true } : { allowed: false, reason: 'MODULE_NOT_ASSIGNED' };
  }
  return { allowed: true };
}

export function tallySeats(
  users: UserLike[],
  invites: InviteLike[],
  seatModulesList: ModuleId[],
  company: CompanyLike,
  nowMs: number = Date.now()
): Record<ModuleId, ModuleUsageTally> {
  const tally = {} as Record<ModuleId, ModuleUsageTally>;
  for (const m of MODULE_IDS) tally[m] = { assigned: 0, pending: 0, used: 0 };

  for (const u of users) {
    if (u.status === 'WITHDRAWN' || u.is_withdrawn === true) continue;
    const access = getEffectiveAccess(u, company, seatModulesList);
    for (const m of access) {
      if (tally[m]) tally[m].assigned++;
    }
  }

  for (const inv of invites) {
    if (inv.status !== 'PENDING') continue;
    const expMs = toEpochMs(inv.expires_at ?? inv.expiresAt);
    if (expMs !== null && expMs <= nowMs) continue;

    const access = Array.isArray(inv.module_access) ? inv.module_access : seatModulesList;
    for (const m of access) {
      if (tally[m]) tally[m].pending++;
    }
  }

  for (const m of MODULE_IDS) tally[m].used = tally[m].assigned + tally[m].pending;
  return tally;
}
