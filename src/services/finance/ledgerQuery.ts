import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';

export type LedgerSide = 'AR' | 'AP';

export interface LedgerSummaryItem {
  client_id: string;
  name: string;
  balance: number;
  openAmount: number;
  unappliedCredit: number;
  lastActivityAt: string | null;
}

export interface LedgerDetailItem {
  id: string;
  type: string;
  ref_type?: string;
  ref_id?: string;
  account_code?: string;
  amount: number;
  allocated_amount: number;
  remaining: number;
  cumulative_balance: number;
  occurred_at: string;
  created_at: string;
  memo?: string;
  journal_id?: string | null;
}

export interface LedgerDetailResult {
  client_id: string;
  side: LedgerSide;
  openingBalance: number;
  items: LedgerDetailItem[];
  next_cursor: string | null;
  has_more: boolean;
}

export class LedgerQueryError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'LedgerQueryError';
    this.status = status;
    this.code = code;
  }
}

interface RawLedgerDoc {
  id: string;
  client_id: string;
  name: string;
  type: string;
  ref_type?: string;
  ref_id?: string;
  account_code?: string;
  amount: number;
  allocated_amount: number;
  occurred_at: string;
  created_at: string;
  memo?: string;
  journal_id?: string | null;
}

function parseDoc(d: QueryDocumentSnapshot, side: LedgerSide): RawLedgerDoc | null {
  const data = d.data();
  const rawType = String(data.type || '');
  const validTypes = side === 'AR' ? ['SALE', 'COLLECTION', 'RETURN'] : ['PURCHASE', 'PAYMENT', 'RETURN'];
  if (!validTypes.includes(rawType)) return null;

  const clientId = String(side === 'AR' ? data.client_id || '' : data.supplier_id || data.client_id || '').trim();
  const name = String(side === 'AR' ? data.client_name || '' : data.supplier_name || data.client_name || '').trim();
  const rawAmount = Number(data.amount || 0);

  const abs = Math.abs(Math.round(rawAmount));
  const isCredit = side === 'AR'
    ? (rawType === 'COLLECTION' || rawType === 'RETURN')
    : (rawType === 'PAYMENT' || rawType === 'RETURN');
  const amount = isCredit ? -abs : abs;

  const allocated = Math.max(0, Math.round(Number(data.allocated_amount || 0)));
  const occurredAt = String(data.occurred_at || (data.created_at ? String(data.created_at).slice(0, 10) : ''));
  const created_at = String(data.created_at || '');

  return {
    id: d.id, client_id: clientId, name: name || '기타', type: rawType,
    ref_type: data.ref_type ? String(data.ref_type) : undefined,
    ref_id: data.ref_id ? String(data.ref_id) : undefined,
    account_code: data.account_code ? String(data.account_code) : undefined,
    amount, allocated_amount: allocated, occurred_at: occurredAt, created_at,
    memo: data.memo ? String(data.memo) : undefined,
    journal_id: data.journal_id ? String(data.journal_id) : null,
  };
}

export async function queryLedgerSummary(
  db: Firestore,
  company_code: string,
  side: LedgerSide
): Promise<LedgerSummaryItem[]> {
  const colName = side === 'AR' ? 'clientReceivables' : 'supplierPayables';
  const collRef = db.collection('Companies').doc(company_code).collection(colName);
  const snap = await collRef.get();
  const groups = new Map<string, LedgerSummaryItem>();

  snap.docs.forEach((docSnap: QueryDocumentSnapshot) => {
    const parsed = parseDoc(docSnap, side);
    if (!parsed) return;
    const cid = parsed.client_id || 'unknown';

    if (!groups.has(cid)) {
      groups.set(cid, {
        client_id: cid, name: parsed.name, balance: 0,
        openAmount: 0, unappliedCredit: 0, lastActivityAt: null,
      });
    }

    const g = groups.get(cid)!;
    if (parsed.name && parsed.name !== '기타') g.name = parsed.name;
    g.balance += parsed.amount;

    const remaining = Math.max(0, Math.abs(parsed.amount) - parsed.allocated_amount);
    if (parsed.amount > 0) {
      g.openAmount += remaining;
    } else {
      g.unappliedCredit += remaining;
    }

    const actDate = parsed.occurred_at || parsed.created_at.slice(0, 10);
    if (actDate && (!g.lastActivityAt || actDate > g.lastActivityAt)) {
      g.lastActivityAt = actDate;
    }
  });

  return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function queryLedgerDetail(
  db: Firestore,
  company_code: string,
  side: LedgerSide,
  clientId: string,
  options: { cursor?: string; limit?: number } = {}
): Promise<LedgerDetailResult> {
  const colName = side === 'AR' ? 'clientReceivables' : 'supplierPayables';
  const fieldName = side === 'AR' ? 'client_id' : 'supplier_id';
  const collRef = db.collection('Companies').doc(company_code).collection(colName);

  const snap = await collRef.where(fieldName, '==', clientId).get();
  const allDocs: RawLedgerDoc[] = [];

  snap.docs.forEach((docSnap: QueryDocumentSnapshot) => {
    const parsed = parseDoc(docSnap, side);
    if (parsed) allDocs.push(parsed);
  });

  allDocs.sort((a, b) => {
    if (a.occurred_at !== b.occurred_at) return a.occurred_at.localeCompare(b.occurred_at);
    if (a.created_at !== b.created_at) return a.created_at.localeCompare(b.created_at);
    return a.id.localeCompare(b.id);
  });

  const pageSize = Math.min(200, Math.max(1, options.limit || 200));
  let startIndex = 0;
  let openingBalance = 0;

  if (options.cursor) {
    const cursorIdx = allDocs.findIndex(d => d.id === options.cursor);
    if (cursorIdx >= 0) {
      startIndex = cursorIdx + 1;
      const priorSlice = allDocs.slice(0, startIndex);
      openingBalance = priorSlice.reduce((sum, d) => sum + d.amount, 0);
    }
  }

  const pageDocs = allDocs.slice(startIndex, startIndex + pageSize);
  const hasMore = startIndex + pageSize < allDocs.length;
  const nextCursor = hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : null;

  let runningBalance = openingBalance;
  const items: LedgerDetailItem[] = pageDocs.map(d => {
    runningBalance += d.amount;
    const remaining = Math.max(0, Math.abs(d.amount) - d.allocated_amount);
    return {
      id: d.id, type: d.type, ref_type: d.ref_type, ref_id: d.ref_id,
      account_code: d.account_code, amount: d.amount, allocated_amount: d.allocated_amount,
      remaining, cumulative_balance: runningBalance, occurred_at: d.occurred_at,
      created_at: d.created_at, memo: d.memo, journal_id: d.journal_id,
    };
  });

  return { client_id: clientId, side, openingBalance, items, next_cursor: nextCursor, has_more: hasMore };
}
