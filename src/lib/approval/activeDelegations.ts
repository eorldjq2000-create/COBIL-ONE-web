import { toKstDateString } from '@/lib/kst';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidKstDateString(val: unknown): val is string {
  if (typeof val !== 'string' || !DATE_REGEX.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return false;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  return true;
}

export async function getActiveDelegatorUids(
  db: FirebaseFirestore.Firestore,
  company_code: string,
  proxyUid: string,
  todayKst?: string
): Promise<string[]> {
  if (!db || !company_code || !proxyUid) return [];

  const today = todayKst && isValidKstDateString(todayKst) ? todayKst : toKstDateString();
  if (!isValidKstDateString(today)) return [];

  try {
    const snap = await db
      .collection('Companies')
      .doc(company_code)
      .collection('ProxyDelegations')
      .where('proxy_uid', '==', proxyUid)
      .where('status', '==', 'ACTIVE')
      .get();

    if (!snap || !Array.isArray(snap.docs)) return [];

    const delegatorUids: string[] = [];
    for (const doc of snap.docs) {
      const d = doc.data() || {};
      const startDate = d.start_date;
      const endDate = d.end_date;

      if (
        isValidKstDateString(startDate) &&
        isValidKstDateString(endDate) &&
        startDate <= today &&
        today <= endDate
      ) {
        if (typeof d.delegator_uid === 'string' && d.delegator_uid.trim().length > 0) {
          delegatorUids.push(d.delegator_uid.trim());
        }
      }
    }

    return Array.from(new Set(delegatorUids));
  } catch (err) {
    console.warn('[activeDelegations] getActiveDelegatorUids failed:', err);
    return [];
  }
}

export async function getActiveProxyUids(
  db: FirebaseFirestore.Firestore,
  company_code: string,
  delegatorUid: string,
  todayKst?: string
): Promise<string[]> {
  if (!db || !company_code || !delegatorUid) return [];

  const today = todayKst && isValidKstDateString(todayKst) ? todayKst : toKstDateString();
  if (!isValidKstDateString(today)) return [];

  try {
    const snap = await db
      .collection('Companies')
      .doc(company_code)
      .collection('ProxyDelegations')
      .where('delegator_uid', '==', delegatorUid)
      .where('status', '==', 'ACTIVE')
      .get();

    if (!snap || !Array.isArray(snap.docs)) return [];

    const proxyUids: string[] = [];
    for (const doc of snap.docs) {
      const d = doc.data() || {};
      const startDate = d.start_date;
      const endDate = d.end_date;

      if (
        isValidKstDateString(startDate) &&
        isValidKstDateString(endDate) &&
        startDate <= today &&
        today <= endDate
      ) {
        if (typeof d.proxy_uid === 'string' && d.proxy_uid.trim().length > 0) {
          proxyUids.push(d.proxy_uid.trim());
        }
      }
    }

    return Array.from(new Set(proxyUids));
  } catch (err) {
    console.warn('[activeDelegations] getActiveProxyUids failed:', err);
    return [];
  }
}
