import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import {
  agingBucketOf,
  calcDaysDiff,
  AGING_BUCKET_KEYS,
  type AgingBucketKey,
} from '@/lib/finance/agingBuckets';
import type { LedgerSide } from './ledgerQuery';
import { filterByScope } from '@/lib/branch/serverScope';

export interface ClientAgingSummary {
  client_id: string;
  client_name: string;
  buckets: Record<AgingBucketKey, number>;
  total_open_debit: number;
  unapplied_credit: number;
  net_balance: number;
}

export interface LedgerAgingResult {
  side: LedgerSide;
  as_of_date: string;
  bucket_totals: Record<AgingBucketKey, number>;
  total_open_debit: number;
  total_unapplied_credit: number;
  net_total_balance: number;
  clients: ClientAgingSummary[];
}

function initBuckets(): Record<AgingBucketKey, number> {
  return {
    CURRENT: 0,
    '1_30': 0,
    '31_60': 0,
    '61_90': 0,
    OVER_90: 0,
    UNKNOWN: 0,
  };
}

export async function queryLedgerAging(
  db: Firestore,
  company_code: string,
  side: LedgerSide,
  clientId?: string | null,
  overrideToday?: string,
  scope: 'ALL' | string[] = 'ALL'
): Promise<LedgerAgingResult> {
  const colName = side === 'AR' ? 'clientReceivables' : 'supplierPayables';
  const collRef = db.collection('Companies').doc(company_code).collection(colName);
  const snap = await collRef.get();

  const today = overrideToday || toKstDateString();
  const clientMap = new Map<string, ClientAgingSummary>();

  interface ScopedAgingDoc {
    _docSnap: QueryDocumentSnapshot;
    branch_uid?: unknown;
    [key: string]: any;
  }
  const rawDocs: ScopedAgingDoc[] = snap.docs.map((d) => ({
    _docSnap: d,
    branch_uid: d.data().branch_uid,
    ...d.data(),
  }));
  const scopedDocs = filterByScope(rawDocs, scope);

  scopedDocs.forEach((docItem) => {
    const docSnap = docItem._docSnap;
    const data = docSnap.data();
    const rawType = String(data.type || '');
    const valid = side === 'AR' ? ['SALE', 'COLLECTION', 'RETURN'] : ['PURCHASE', 'PAYMENT', 'RETURN'];
    if (!valid.includes(rawType)) return;

    const cid = String(side === 'AR' ? data.client_id || '' : data.supplier_id || data.client_id || '').trim();
    if (!cid) return;
    if (clientId && cid !== clientId) return;

    const name = String(side === 'AR' ? data.client_name || '' : data.supplier_name || data.client_name || '').trim() || '기타';

    if (!clientMap.has(cid)) {
      clientMap.set(cid, {
        client_id: cid,
        client_name: name,
        buckets: initBuckets(),
        total_open_debit: 0,
        unapplied_credit: 0,
        net_balance: 0,
      });
    }

    const cSummary = clientMap.get(cid)!;
    if (name && name !== '기타') cSummary.client_name = name;

    const rawAmount = Number(data.amount || 0);
    const isCredit = side === 'AR'
      ? (rawType === 'COLLECTION' || rawType === 'RETURN')
      : (rawType === 'PAYMENT' || rawType === 'RETURN');
    const abs = Math.abs(Math.round(rawAmount));
    const allocated = Math.max(0, Math.round(Number(data.allocated_amount || 0)));
    const remaining = Math.max(0, abs - allocated);

    if (remaining <= 0) return;

    if (!isCredit) {
      // 차변(매출/매입 발생): 경과 일수로 구간 분류
      const dateStr = String(data.occurred_at || (data.created_at ? String(data.created_at).slice(0, 10) : ''));
      const diff = calcDaysDiff(today, dateStr);
      const bucket = agingBucketOf(diff);

      cSummary.buckets[bucket] += remaining;
      cSummary.total_open_debit += remaining;
    } else {
      // 대변(수금/지급): 자동 상계하지 않고 미반제 크레딧으로 보존
      cSummary.unapplied_credit += remaining;
    }

    cSummary.net_balance = cSummary.total_open_debit - cSummary.unapplied_credit;
  });

  const clients = Array.from(clientMap.values()).sort((a, b) => {
    if (b.total_open_debit !== a.total_open_debit) return b.total_open_debit - a.total_open_debit;
    return a.client_name.localeCompare(b.client_name);
  });

  const bucketTotals = initBuckets();
  let totalOpenDebit = 0;
  let totalUnappliedCredit = 0;

  for (const c of clients) {
    for (const k of AGING_BUCKET_KEYS) {
      bucketTotals[k] += c.buckets[k];
    }
    bucketTotals.UNKNOWN += c.buckets.UNKNOWN;
    totalOpenDebit += c.total_open_debit;
    totalUnappliedCredit += c.unapplied_credit;
  }

  return {
    side,
    as_of_date: today,
    bucket_totals: bucketTotals,
    total_open_debit: totalOpenDebit,
    total_unapplied_credit: totalUnappliedCredit,
    net_total_balance: totalOpenDebit - totalUnappliedCredit,
    clients,
  };
}
