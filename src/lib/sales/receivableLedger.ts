export interface ReceivableRecord {
  id?: string;
  type?: string;
  client_id?: string | null;
  client_name?: string | null;
  client?: string | null;
  amount?: number;
  ref_type?: string;
  ref_id?: string;
  branch_id?: string;
  branch_uid?: string;
  occurred_at?: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface ClientReceivableSummary {
  client_id: string | null;
  client_name: string;
  totalSales: number;
  totalCollected: number;
  totalReturned?: number;
  receivable: number;
  lastActivityAt: string | null;
}

export interface LedgerEntry {
  occurred_at: string;
  type: 'SALE' | 'COLLECTION' | 'RETURN';
  amount: number;
  ref_type: string;
  ref_id: string;
  balance: number;
}

/**
 * Summarizes receivables grouped by client, ordered by receivable descending.
 */
export function summarizeReceivables(docs: ReceivableRecord[]): ClientReceivableSummary[] {
  const groups = new Map<string, {
    client_id: string | null;
    client_name: string;
    totalSales: number;
    totalCollected: number;
    totalReturned: number;
    lastActivityAt: string | null;
  }>();

  docs.forEach(d => {
    const rawClientId = typeof d.client_id === 'string' && d.client_id.trim() ? d.client_id.trim() : null;
    const clientName = (d.client_name || d.client || '기타').trim();
    const groupKey = rawClientId ? `id:${rawClientId}` : `name:${clientName}`;

    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        client_id: rawClientId,
        client_name: clientName,
        totalSales: 0,
        totalCollected: 0,
        totalReturned: 0,
        lastActivityAt: null,
      });
    }

    const g = groups.get(groupKey)!;
    if (clientName && clientName !== '기타') {
      g.client_name = clientName;
    }

    const rawAmount = Number(d.amount || 0);
    if (d.type === 'SALE') {
      g.totalSales += rawAmount > 0 ? rawAmount : -rawAmount;
    } else if (d.type === 'COLLECTION') {
      g.totalCollected += rawAmount < 0 ? -rawAmount : rawAmount;
    } else if (d.type === 'RETURN') {
      g.totalReturned += rawAmount < 0 ? -rawAmount : rawAmount;
    }

    const activityDate = d.occurred_at || (d.created_at ? String(d.created_at).slice(0, 10) : null);
    if (activityDate && (!g.lastActivityAt || activityDate > g.lastActivityAt)) {
      g.lastActivityAt = activityDate;
    }
  });

  return Array.from(groups.values()).map(g => ({
    client_id: g.client_id,
    client_name: g.client_name,
    totalSales: g.totalSales,
    totalCollected: g.totalCollected,
    ...(g.totalReturned > 0 ? { totalReturned: g.totalReturned } : {}),
    receivable: g.totalSales - g.totalCollected - g.totalReturned,
    lastActivityAt: g.lastActivityAt,
  })).sort((a, b) => b.receivable - a.receivable);
}

/**
 * Builds chronological ledger entries for a target client.
 */
export function buildClientLedger(
  docs: ReceivableRecord[],
  clientKey: string,
  limit?: number
): LedgerEntry[] {
  const targetId = clientKey.startsWith('id:') ? clientKey.slice(3) : clientKey;
  const targetDocs = docs
    .filter(d => Boolean(d.client_id && d.client_id === targetId))
    .sort((a, b) => {
      const dateA = a.occurred_at || (a.created_at ? String(a.created_at) : '') || '';
      const dateB = b.occurred_at || (b.created_at ? String(b.created_at) : '') || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return (a.id || '').localeCompare(b.id || '');
    });

  let runningBalance = 0;
  const allEntries: LedgerEntry[] = targetDocs.map(d => {
    const isSale = d.type === 'SALE';
    const rawAmt = Number(d.amount || 0);
    const signedAmt = isSale ? (rawAmt > 0 ? rawAmt : -rawAmt) : (rawAmt < 0 ? rawAmt : -rawAmt);
    runningBalance += signedAmt;
    return {
      occurred_at: d.occurred_at || (d.created_at ? String(d.created_at).slice(0, 10) : ''),
      type: d.type as 'SALE' | 'COLLECTION' | 'RETURN',
      amount: signedAmt,
      ref_type: d.ref_type || (isSale ? 'SHIPMENT' : (d.type === 'RETURN' ? 'SALES_RETURN' : 'COLLECTION')),
      ref_id: d.ref_id || d.id || '',
      balance: runningBalance,
    };
  });

  if (typeof limit === 'number' && limit > 0) {
    return allEntries.slice(-limit);
  }
  return allEntries;
}

/**
 * Calculates current balance from ledger entries or receivable docs.
 */
export function ledgerBalance(entries: Array<{ balance?: number }>): number;
export function ledgerBalance(docs: ReceivableRecord[], clientKey?: string): number;
export function ledgerBalance(
  items: Array<{ balance?: number }> | ReceivableRecord[],
  clientKey?: string
): number {
  if (typeof clientKey === 'string') {
    const entries = buildClientLedger(items as ReceivableRecord[], clientKey);
    return entries.length > 0 ? entries[entries.length - 1].balance : 0;
  }
  if (!items || items.length === 0) return 0;
  const first = items[0];
  if ('balance' in first && typeof first.balance === 'number') {
    const entryList = items as Array<{ balance?: number }>;
    return entryList[entryList.length - 1]?.balance ?? 0;
  }
  const summaries = summarizeReceivables(items as ReceivableRecord[]);
  return summaries.reduce((acc, cur) => acc + cur.receivable, 0);
}
