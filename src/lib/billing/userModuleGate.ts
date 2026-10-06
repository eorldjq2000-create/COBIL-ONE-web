import { modulesForApiPath } from '@/lib/subscription/apiModuleGate';
import { isModuleAllowed } from '@/lib/subscription/trialRule';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  getEffectiveAccess,
  getSeatModules,
  type ModuleId,
} from './seatPolicy';
import { queueUsageStamp } from './usageStamp';

export const MASTER_EXEMPT_PATH_PREFIXES = [
  '/api/companies',
  '/api/company',
  '/api/payment',
  '/api/payments',
  '/api/portone',
  '/api/settings',
  '/api/hr/staff',
  '/api/hr/staff-invites',
];

export function isMasterExemptPath(pathname: string): boolean {
  return MASTER_EXEMPT_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + '/')
  );
}

export interface GateCheckResult {
  ok: boolean;
  status?: number;
  error?: string;
}

export async function checkApiModuleAccess(params: {
  company_code?: string | null;
  path: string;
  userData: {
    role?: string | null;
    moduleAccess?: ModuleId[] | null;
    created_at?: unknown;
    [key: string]: unknown;
  };
  method?: string;
  uid?: string;
}): Promise<GateCheckResult> {
  const { company_code, path, userData, method, uid } = params;

  const mods = modulesForApiPath(path);
  if (!Array.isArray(mods) || mods.length === 0) {
    return { ok: true };
  }

  if (userData.role === 'admin') {
    return { ok: true };
  }

  if (userData.role === 'master' && isMasterExemptPath(path)) {
    return { ok: true };
  }

  if (!company_code) {
    return { ok: false, status: 403, error: 'MODULE_NOT_SUBSCRIBED' };
  }

  let companyData: Record<string, unknown> = {};
  try {
    const adminDb = getAdminDb();
    const compDoc = await adminDb.collection('Companies').doc(company_code).get();
    if (!compDoc.exists) {
      return { ok: false, status: 403, error: 'MODULE_NOT_SUBSCRIBED' };
    }
    companyData = compDoc.data() || {};
  } catch (e: unknown) {
    console.error('checkApiModuleAccess company fetch error:', e);
    return { ok: false, status: 503, error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.' };
  }

  const trialEnds = companyData.trial_ends_at ?? companyData.trialEndsAt;
  const subEndDate = companyData.subscription_end_date ?? companyData.subscriptionEndDate;
  const subStatus = companyData.subscriptionStatus as string | undefined;

  let companyHasModule = false;
  for (const modId of mods) {
    const modMap = companyData.activeModules as Record<string, { status?: string }> | undefined;
    const modConfig = modMap?.[modId];
    const moduleStatus = modConfig?.status;
    const allowed = isModuleAllowed({
      subscriptionStatus: subStatus,
      trial_ends_at: trialEnds,
      created_at: companyData.created_at,
      subscription_end_date: subEndDate,
      moduleStatus,
      role: userData.role,
    });
    if (allowed) {
      companyHasModule = true;
      break;
    }
  }

  if (!companyHasModule) {
    return { ok: false, status: 403, error: 'MODULE_NOT_SUBSCRIBED' };
  }

  let assignedMod: ModuleId | null = null;
  if (subStatus === 'ACTIVE') {
    const seatModulesList = getSeatModules(companyData);
    const effective = getEffectiveAccess(userData, companyData, seatModulesList);
    const hasAssignedModule = mods.some((m) => {
      if (effective.includes(m)) {
        assignedMod = m;
        return true;
      }
      return false;
    });
    if (!hasAssignedModule) {
      return { ok: false, status: 403, error: 'MODULE_NOT_ASSIGNED' };
    }
  } else {
    assignedMod = mods[0];
  }

  if (uid && assignedMod) {
    const m = (method || 'GET').toUpperCase();
    if (path.startsWith('/api/export')) {
      queueUsageStamp(company_code, uid, assignedMod, 'DOWNLOAD', path);
    } else if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) {
      queueUsageStamp(company_code, uid, assignedMod, 'WRITE', path);
    }
  }

  return { ok: true };
}
