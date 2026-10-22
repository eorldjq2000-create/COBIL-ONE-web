import { normalizeTrackingNo } from './waybill/waybill';
import { parseFreightAmount } from './freightMoney';

export interface BillRow {
  row: number;
  trackingRaw: unknown;
  amountRaw: unknown;
}

export interface LedgerEntry {
  shipment_id: string;
  cost_id: string;
  amount: number | null;
  tracking_norm: string | null;
}

export type UnmatchedReason =
  | 'BAD_TRACKING'
  | 'DUPLICATE'
  | 'BAD_AMOUNT'
  | 'LEDGER_DUPLICATE'
  | 'NOT_FOUND';

export function parseBillAmount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    const res = parseFreightAmount(raw);
    return res.ok && res.value !== null ? res.value : null;
  }
  if (typeof raw === 'string') {
    let s = raw.trim();
    if (s.endsWith('원')) {
      s = s.slice(0, -1);
    }
    s = s.replace(/[,\s]/g, '');
    if (!/^\d+$/.test(s)) {
      return null;
    }
    const num = Number(s);
    const res = parseFreightAmount(num);
    return res.ok && res.value !== null ? res.value : null;
  }
  return null;
}

export function matchParcelBill(
  rows: BillRow[],
  ledger: LedgerEntry[]
): {
  apply: Array<{
    row: number;
    tracking: string;
    norm: string;
    billed: number;
    shipment_id: string;
    cost_id: string;
  }>;
  unmatched: Array<{
    row: number;
    tracking: string;
    amount: number | null;
    reason: UnmatchedReason;
  }>;
} {
  const ledgerMap = new Map<string, LedgerEntry>();
  const ledgerDupSet = new Set<string>();

  for (const entry of ledger) {
    if (entry.tracking_norm !== null) {
      if (ledgerDupSet.has(entry.tracking_norm)) {
        continue;
      }
      if (ledgerMap.has(entry.tracking_norm)) {
        ledgerDupSet.add(entry.tracking_norm);
        ledgerMap.delete(entry.tracking_norm);
      } else {
        ledgerMap.set(entry.tracking_norm, entry);
      }
    }
  }

  const billNormCount = new Map<string, number>();
  for (const r of rows) {
    const norm = normalizeTrackingNo(r.trackingRaw);
    if (norm !== null) {
      billNormCount.set(norm, (billNormCount.get(norm) ?? 0) + 1);
    }
  }

  const apply: Array<{
    row: number;
    tracking: string;
    norm: string;
    billed: number;
    shipment_id: string;
    cost_id: string;
  }> = [];

  const unmatched: Array<{
    row: number;
    tracking: string;
    amount: number | null;
    reason: UnmatchedReason;
  }> = [];

  for (const r of rows) {
    const rawStr = r.trackingRaw === null || r.trackingRaw === undefined ? '' : String(r.trackingRaw);
    const tracking = rawStr.trim().slice(0, 40);
    const amount = parseBillAmount(r.amountRaw);
    const norm = normalizeTrackingNo(r.trackingRaw);

    if (norm === null) {
      unmatched.push({ row: r.row, tracking, amount, reason: 'BAD_TRACKING' });
      continue;
    }

    if ((billNormCount.get(norm) ?? 0) > 1) {
      unmatched.push({ row: r.row, tracking, amount, reason: 'DUPLICATE' });
      continue;
    }

    if (amount === null) {
      unmatched.push({ row: r.row, tracking, amount, reason: 'BAD_AMOUNT' });
      continue;
    }

    if (ledgerDupSet.has(norm)) {
      unmatched.push({ row: r.row, tracking, amount, reason: 'LEDGER_DUPLICATE' });
      continue;
    }

    const ledgerEntry = ledgerMap.get(norm);
    if (!ledgerEntry) {
      unmatched.push({ row: r.row, tracking, amount, reason: 'NOT_FOUND' });
      continue;
    }

    apply.push({
      row: r.row,
      tracking,
      norm,
      billed: amount,
      shipment_id: ledgerEntry.shipment_id,
      cost_id: ledgerEntry.cost_id,
    });
  }

  apply.sort((a, b) => a.row - b.row);
  unmatched.sort((a, b) => a.row - b.row);

  return { apply, unmatched };
}

export function decideBillRow(
  ledgerAmount: number | null,
  billed: number
): {
  kind: 'MATCHED' | 'MISMATCHED';
  amount: number;
  billed_amount: number;
  confirmed: boolean;
} {
  if (ledgerAmount === null) {
    return {
      kind: 'MATCHED',
      amount: billed,
      billed_amount: billed,
      confirmed: true,
    };
  }
  if (ledgerAmount === billed) {
    return {
      kind: 'MATCHED',
      amount: ledgerAmount,
      billed_amount: billed,
      confirmed: true,
    };
  }
  return {
    kind: 'MISMATCHED',
    amount: ledgerAmount,
    billed_amount: billed,
    confirmed: false,
  };
}
