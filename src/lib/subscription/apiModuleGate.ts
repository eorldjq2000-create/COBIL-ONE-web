import type { ModuleId } from './moduleCatalog';
import { isModuleAllowed } from '@/lib/subscription/trialRule';

export type ApiRouteGateTarget = readonly ModuleId[] | 'EXEMPT';

export const API_ROUTE_MODULES: Record<string, ApiRouteGateTarget> = {
  // EXEMPT
  '/api/v1': 'EXEMPT',
  // v2(Postgres 재구성) 는 defineRoute 에서 권한을 판정한다 — 구독 모듈 판정은 재구성 구독 묶음에서 붙인다
  '/api/v2': 'EXEMPT',
  '/api/auth': 'EXEMPT', '/api/public': 'EXEMPT', '/api/cron': 'EXEMPT',
  '/api/portone': 'EXEMPT', '/api/billing': 'EXEMPT', '/api/payments': 'EXEMPT',
  '/api/settings': 'EXEMPT', '/api/companies': 'EXEMPT', '/api/company': 'EXEMPT',
  '/api/ai': 'EXEMPT', '/api/summarize': 'EXEMPT', '/api/sync': 'EXEMPT', '/api/storage': 'EXEMPT',
  '/api/system': 'EXEMPT', '/api/audit': 'EXEMPT', '/api/assets': 'EXEMPT',
  '/api/external-apis': 'EXEMPT', '/api/proxy': 'EXEMPT', '/api/search': 'EXEMPT',
  '/api/apply': 'EXEMPT', '/api/health': 'EXEMPT', '/api/firebase-config': 'EXEMPT',
  '/api/notifications': 'EXEMPT', '/api/dashboard': 'EXEMPT', '/api/finance/weather': 'EXEMPT',
  '/api/finance/currency/snapshot': 'EXEMPT', '/api/scm': 'EXEMPT', '/api/collaboration': 'EXEMPT',
  // 포털은 requirePortalUser(별도 인증·회사 구독 상태 검사 F12-5)
  '/api/portal': 'EXEMPT',
  '/api/usage': 'EXEMPT',

  // core
  '/api/collaboration/calendar': ['core'],
  '/api/collaboration/messenger': ['core'],
  '/api/collaboration/tasks': ['core'],
  '/api/inventory': ['core'],
  '/api/warehouse': ['core'],
  '/api/docs': ['core'],
  '/api/helpdesk': ['core'],
  '/api/projects': ['core'],
  '/api/ehs': ['core', 'hr', 'production'],

  // core|sales|scm
  '/api/scm/clients': ['core', 'sales', 'scm'],
  '/api/crm': ['core', 'sales', 'scm'],
  '/api/analytics/bi': ['core', 'sales', 'scm'],
  '/api/analytics': ['core', 'sales', 'scm', 'finance'],
  '/api/rental': ['core', 'sales', 'scm'],
  '/api/service': ['core', 'sales', 'scm'],

  // sales
  '/api/sales/price-list': ['sales'],

  // sales|scm
  '/api/sales': ['sales', 'scm'],
  '/api/trade': ['sales', 'scm'],
  '/api/logistics': ['sales', 'scm'],
  '/api/scm/purchase-orders': ['sales', 'scm'],
  '/api/scm/edi': ['sales', 'scm'],
  '/api/scm/price-master': ['sales', 'scm'],

  // production
  '/api/production': ['production'],
  '/api/mrp': ['production'],
  '/api/trade/production-orders': ['production'],
  '/api/costing': ['production', 'finance'],

  // finance
  '/api/finance': ['finance'],

  // sales|finance|scm
  '/api/analytics/abc': ['sales', 'finance', 'scm'],

  // hr
  '/api/hr/staff-invites': ['core', 'scm', 'production', 'sales', 'finance', 'hr', 'approval', 'qms'],
  '/api/hr': ['hr'],

  // qms
  '/api/qms': ['qms'],

  // approval
  '/api/workflow': ['approval'],

  // approval|hr|finance|sales
  '/api/approval': ['approval', 'hr', 'finance', 'sales'],

  // export (EXPORT1) — 내보내는 데이터의 모듈과 같게
  '/api/export': ['core'],
  '/api/export/items': ['core'],
  '/api/export/clients': ['core', 'sales', 'scm'],
  '/api/export/sales-orders': ['sales', 'scm'],
  '/api/export/purchase-orders': ['sales', 'scm'],
  '/api/export/journal-entries': ['finance'],
};

export const SCM_ACTION_MODULES: Record<string, readonly ModuleId[]> = {
  CREATE_ESTIMATE: ['sales', 'scm'],
  ACCEPT_ESTIMATE: ['sales', 'scm'],
  DELETE_ESTIMATE: ['sales', 'scm'],
  CREATE_SHIPMENT: ['sales', 'scm'],
  CONFIRM_SHIPMENT: ['sales', 'scm'],
  QUARANTINE_STALE_TRX: ['sales', 'scm'],
  INBOUND_CHECK: ['sales', 'scm'],
  PROCESS_RETURN: ['sales', 'scm'],
  AUDIT_INVENTORY: ['core'],
  CFO_RESOLVE_AUDIT: ['core'],
  CREATE_WORKORDER: ['production'],
  BYPASS_ROUTE: ['production'],
  CLAIM_QUALITY: ['qms', 'scm'],
  RESOLVE_QUALITY_CLAIM: ['qms', 'scm'],
  VISION_FEEDBACK: ['production', 'qms'],
  CLOSE_PO: ['sales', 'scm'],
  MARK_PO_PAID: ['sales', 'scm'],
};

export function modulesForApiPath(pathname: string): readonly ModuleId[] | 'EXEMPT' | null {
  if (!pathname) return null;
  const cleanPath = pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname;

  let bestMatchPrefix: string | null = null;
  let bestMatchTarget: ApiRouteGateTarget | null = null;

  for (const prefix of Object.keys(API_ROUTE_MODULES)) {
    if (cleanPath === prefix || cleanPath.startsWith(prefix + '/')) {
      if (bestMatchPrefix === null || prefix.length > bestMatchPrefix.length) {
        bestMatchPrefix = prefix;
        bestMatchTarget = API_ROUTE_MODULES[prefix];
      }
    }
  }

  return bestMatchTarget;
}

async function getAdminDbInstance(): Promise<any> {
  try {
    const mod = await import('@/lib/firebase-admin');
    if (typeof mod.getAdminDb === 'function') {
      const db = mod.getAdminDb();
      if (db) return db;
    }
  } catch {
    // fallback
  }
  try {
    const modLegacy = await import('@/lib/firebaseAdmin');
    if (modLegacy.adminDb) return modLegacy.adminDb;
  } catch {
    // fallback
  }
  return null;
}

export async function checkCompanyModules(
  company_code: string | null | undefined,
  modules: readonly ModuleId[],
  role?: string
): Promise<boolean> {
  if (role === 'admin') return true;
  if (!company_code) return false;
  if (!modules || modules.length === 0) return false;

  const adminDb = await getAdminDbInstance();
  if (!adminDb || typeof adminDb.collection !== 'function') return false;

  const companiesCol = adminDb.collection('Companies');
  if (!companiesCol || typeof companiesCol.doc !== 'function') {
    return true;
  }

  const companyDocRef = companiesCol.doc(company_code);
  if (!companyDocRef || typeof companyDocRef.get !== 'function') {
    return true;
  }

  const companySnap = await companyDocRef.get();
  if (!companySnap || !companySnap.exists) return false;

  const companyData = typeof companySnap.data === 'function' ? companySnap.data() : companySnap;
  if (!companyData) return false;

  const trialEnds = companyData.trial_ends_at ?? companyData.trialEndsAt;
  const subEndDate = companyData.subscription_end_date ?? companyData.subscriptionEndDate;
  const subStatus = companyData.subscriptionStatus;

  for (const modId of modules) {
    const mod = companyData.activeModules?.[modId];
    const moduleStatus = mod?.status as string | undefined;

    const allowed = isModuleAllowed({
      subscriptionStatus: subStatus,
      trial_ends_at: trialEnds,
      created_at: companyData.created_at,
      subscription_end_date: subEndDate,
      moduleStatus,
      role,
    });
    if (allowed) return true;
  }

  return false;
}
