import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import type { LedgerSide } from './ledgerQuery';
import { filterByScope } from '@/lib/branch/serverScope';

export interface SuggestedPair {
  debit_ref: string;
  credit_ref: string;
  amount: number;
  rule: 'PO_MATCH' | 'EXACT_AMOUNT' | 'FIFO';
  debit_date?: string;
  credit_date?: string;
  account_code?: string;
}

export interface SuggestionResult {
  client_id: string;
  side: LedgerSide;
  pairs: SuggestedPair[];
  totalSuggestedAmount: number;
  unappliedCredit: number;
  uncoveredDebit: number;
}

interface ItemEntry {
  id: string;
  amount: number;
  remaining: number;
  po_id?: string | null;
  occurred_at: string;
  created_at: string;
  account_code: string;
}

function parseItem(d: QueryDocumentSnapshot, side: LedgerSide): ItemEntry | null {
  const data = d.data();
  const rawType = String(data.type || '');
  const valid = side === 'AR' ? ['SALE', 'COLLECTION', 'RETURN'] : ['PURCHASE', 'PAYMENT', 'RETURN'];
  if (!valid.includes(rawType)) return null;

  const rawAmount = Number(data.amount || 0);
  const isCredit = side === 'AR'
    ? (rawType === 'COLLECTION' || rawType === 'RETURN')
    : (rawType === 'PAYMENT' || rawType === 'RETURN');
  const abs = Math.abs(Math.round(rawAmount));
  const amount = isCredit ? -abs : abs;
  const allocated = Math.max(0, Math.round(Number(data.allocated_amount || 0)));
  const remaining = Math.max(0, abs - allocated);

  const defaultCode = side === 'AR' ? '108' : '251';
  return {
    id: d.id,
    amount,
    remaining,
    po_id: data.po_id ? String(data.po_id) : null,
    occurred_at: String(data.occurred_at || (data.created_at ? String(data.created_at).slice(0, 10) : '')),
    created_at: String(data.created_at || ''),
    account_code: String(data.account_code || defaultCode),
  };
}

function sortItems(a: ItemEntry, b: ItemEntry): number {
  if (a.occurred_at !== b.occurred_at) return a.occurred_at.localeCompare(b.occurred_at);
  if (a.created_at !== b.created_at) return a.created_at.localeCompare(b.created_at);
  return a.id.localeCompare(b.id);
}

export async function suggestLedgerAllocations(
  db: Firestore,
  company_code: string,
  side: LedgerSide,
  clientId: string,
  scope: 'ALL' | string[] = 'ALL'
): Promise<SuggestionResult> {
  const colName = side === 'AR' ? 'clientReceivables' : 'supplierPayables';
  const fieldName = side === 'AR' ? 'client_id' : 'supplier_id';
  const collRef = db.collection('Companies').doc(company_code).collection(colName);

  const snap = await collRef.where(fieldName, '==', clientId).get();
  const debits: ItemEntry[] = [];
  const credits: ItemEntry[] = [];

  interface ScopedSuggestDoc {
    _docSnap: QueryDocumentSnapshot;
    branch_uid?: unknown;
    [key: string]: any;
  }
  const rawDocs: ScopedSuggestDoc[] = snap.docs.map((d) => ({
    _docSnap: d,
    branch_uid: d.data().branch_uid,
    ...d.data(),
  }));
  const scopedDocs = filterByScope(rawDocs, scope);

  scopedDocs.forEach(docItem => {
    const item = parseItem(docItem._docSnap, side);
    if (!item || item.remaining <= 0) return;
    if (item.amount > 0) debits.push(item);
    else credits.push(item);
  });

  debits.sort(sortItems);
  credits.sort(sortItems);

  const pairs: SuggestedPair[] = [];

  // 1. Priority 1: AP same po_id
  if (side === 'AP') {
    for (const credit of credits) {
      if (credit.remaining <= 0 || !credit.po_id) continue;
      for (const debit of debits) {
        if (credit.remaining <= 0) break;
        if (debit.remaining <= 0 || !debit.po_id) continue;
        if (debit.po_id === credit.po_id && debit.account_code === credit.account_code) {
          const matchAmt = Math.min(debit.remaining, credit.remaining);
          if (matchAmt > 0) {
            debit.remaining -= matchAmt;
            credit.remaining -= matchAmt;
            pairs.push({
              debit_ref: debit.id, credit_ref: credit.id, amount: matchAmt,
              rule: 'PO_MATCH', debit_date: debit.occurred_at,
              credit_date: credit.occurred_at, account_code: debit.account_code,
            });
          }
        }
      }
    }
  }

  // 2. Priority 2: Exact single amount match
  for (const credit of credits) {
    if (credit.remaining <= 0) continue;
    const matchDebit = debits.find(
      d => d.remaining === credit.remaining && d.account_code === credit.account_code
    );
    if (matchDebit) {
      const matchAmt = credit.remaining;
      matchDebit.remaining = 0;
      credit.remaining = 0;
      pairs.push({
        debit_ref: matchDebit.id, credit_ref: credit.id, amount: matchAmt,
        rule: 'EXACT_AMOUNT', debit_date: matchDebit.occurred_at,
        credit_date: credit.occurred_at, account_code: matchDebit.account_code,
      });
    }
  }

  // 3. Priority 3: FIFO
  for (const credit of credits) {
    if (credit.remaining <= 0) continue;
    for (const debit of debits) {
      if (credit.remaining <= 0) break;
      if (debit.remaining <= 0 || debit.account_code !== credit.account_code) continue;
      const matchAmt = Math.min(debit.remaining, credit.remaining);
      if (matchAmt > 0) {
        debit.remaining -= matchAmt;
        credit.remaining -= matchAmt;
        pairs.push({
          debit_ref: debit.id, credit_ref: credit.id, amount: matchAmt,
          rule: 'FIFO', debit_date: debit.occurred_at,
          credit_date: credit.occurred_at, account_code: debit.account_code,
        });
      }
    }
  }

  const totalSuggestedAmount = pairs.reduce((sum, p) => sum + p.amount, 0);
  const unappliedCredit = credits.reduce((sum, c) => sum + c.remaining, 0);
  const uncoveredDebit = debits.reduce((sum, d) => sum + d.remaining, 0);

  return {
    client_id: clientId,
    side,
    pairs,
    totalSuggestedAmount,
    unappliedCredit,
    uncoveredDebit,
  };
}
