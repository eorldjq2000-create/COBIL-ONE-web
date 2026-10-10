import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { TradeDocTypeInput } from './tradeDocModel';

export interface TradeAccess {
  sw: boolean;
  w: boolean;
  v: boolean;
}

export async function resolveTradeAccess(
  db: any,
  auth: { uid: string; userData: any }
): Promise<TradeAccess> {
  const role = auth.userData?.role;
  if (role === 'viewer') {
    return { sw: false, w: false, v: false };
  }
  if (role === 'master' || role === 'admin') {
    return { sw: true, w: true, v: true };
  }

  const cc = auth.userData?.company_code;
  const uid = auth.uid;

  const [writeSales, manageWarehouse, viewSales] = await Promise.all([
    checkWritePermission(uid, cc, 'canWriteSales', db),
    checkWritePermission(uid, cc, 'canManageWarehouse', db),
    checkViewPermission(uid, cc, 'canViewSales', db, auth.userData),
  ]);

  const sw = Boolean(writeSales);
  const w = Boolean(sw || manageWarehouse);
  const v = Boolean(sw || viewSales);

  return { sw, w, v };
}

export function canWriteType(a: TradeAccess, t: TradeDocTypeInput): boolean {
  if (t === 'BL' || t === 'PACKING') {
    return a.w;
  }
  return a.sw;
}

export function canReadType(a: TradeAccess, t: TradeDocTypeInput): boolean {
  if (a.v) return true;
  return a.w && (t === 'BL' || t === 'PACKING');
}

export function canSeeLcFields(a: TradeAccess): boolean {
  return a.v;
}

export async function isTradeOpen(db: any, cc: string): Promise<boolean> {
  const globalSnap = await db.collection('SystemSettings').doc('FeatureFlags').get();
  if (globalSnap.exists && globalSnap.data()?.isTradeDocReady === true) {
    return true;
  }
  const compSnap = await db
    .collection('Companies')
    .doc(cc)
    .collection('Settings')
    .doc('FeatureFlags')
    .get();
  if (compSnap.exists && compSnap.data()?.tradeDocPilot === true) {
    return true;
  }
  return false;
}
