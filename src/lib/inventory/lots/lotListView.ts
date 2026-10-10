import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';
import { computeLotBalance } from './lotBalance';
import { isLotExpired, isFoodLotExpiredOrNoExpiry } from './lotExpiry';

export const LOT_FILTERS = [
  'all',
  'expiring30',
  'expired',
  'held',
  'legacy',
  'food_unconfirmed',
] as const;

export type LotFilter = (typeof LOT_FILTERS)[number];

export function isLotFilter(x: unknown): x is LotFilter {
  return typeof x === 'string' && (LOT_FILTERS as readonly string[]).includes(x);
}

export function toMs(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v instanceof Date) {
    const t = v.getTime();
    return isNaN(t) ? null : t;
  }
  if (v && typeof v === 'object') {
    if (typeof (v as any).toMillis === 'function') {
      const t = (v as any).toMillis();
      return typeof t === 'number' && Number.isFinite(t) ? t : null;
    }
    const s = (v as any).seconds ?? (v as any)._seconds;
    const ns = (v as any).nanoseconds ?? (v as any)._nanoseconds ?? 0;
    if (typeof s === 'number' && Number.isFinite(s)) {
      return s * 1000 + Math.floor(ns / 1000000);
    }
  }
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return isNaN(t) ? null : t;
  }
  return null;
}

export function daysLeft(expirationDate: string | null | undefined, nowMs: number): number | null {
  if (!expirationDate || expirationDate.trim() === '') return null;
  const todayKst = toKstDateString(new Date(nowMs));
  const diff = Math.round((Date.parse(expirationDate) - Date.parse(todayKst)) / 86400000);
  return isNaN(diff) ? null : diff;
}

export function lotStatusOf(
  lot: any,
  nowMs: number
): {
  status: 'OK' | 'EXPIRED' | 'INSPECTION' | 'HELD';
  flags: { expired: boolean; inspection: boolean; held: boolean };
} {
  const exp = lot?.expiration_date;
  const expired =
    lot?.is_food === true
      ? isFoodLotExpiredOrNoExpiry(exp, nowMs)
      : isLotExpired(exp, nowMs);
  const inspection = lot?.quality_status === 'PENDING_INSPECTION';
  const held = (lot?.hold_qty ?? 0) > 0 || lot?.quality_status === 'HELD';

  let status: 'OK' | 'EXPIRED' | 'INSPECTION' | 'HELD' = 'OK';
  if (expired) {
    status = 'EXPIRED';
  } else if (inspection) {
    status = 'INSPECTION';
  } else if (held) {
    status = 'HELD';
  }

  return { status, flags: { expired, inspection, held } };
}

export function toLotRow(lot: any, nowMs: number) {
  const remaining = lot.lot_remaining_qty ?? 0;
  const hold = lot.hold_qty ?? 0;
  const available = Math.max(0, remaining - hold);
  const { status, flags } = lotStatusOf(lot, nowMs);
  const days_left = daysLeft(lot.expiration_date, nowMs);

  return {
    lot_id: lot.id,
    lot_number: lot.lot_number,
    expiration_date: lot.expiration_date || null,
    days_left,
    remaining,
    hold_qty: hold,
    available,
    quality_status: lot.quality_status || null,
    status,
    flags,
  };
}

export interface BuildItemRowArgs {
  itemId: string;
  item: any;
  warehouseId: string;
  openLots: any[];
  legacyLots: any[];
  autoOutPending: number;
  lotsTruncated: boolean;
  nowMs: number;
}

export function buildItemRow({
  itemId,
  item,
  warehouseId,
  openLots,
  legacyLots,
  autoOutPending,
  lotsTruncated,
  nowMs,
}: BuildItemRowArgs) {
  const bal = computeLotBalance({ ...item, auto_out_pending: autoOutPending }, openLots);
  const counter_mismatch = lotsTruncated ? Boolean(item?.lot_counter_mismatch) : bal.counter_mismatch;

  const row = {
    item_id: itemId,
    item_name: item?.item_name ?? '',
    warehouse_id: warehouseId,
    quantity: item?.quantity ?? 0,
    is_food: item?.is_food === true,
    assigned: bal.assigned,
    unassigned: bal.unassigned,
    unconfirmed_food: bal.unconfirmed_food,
    legacy_open: bal.legacy_open,
    auto_out_pending: bal.auto_out_pending,
    counter_mismatch,
    lots_truncated: lotsTruncated,
    lots: openLots.map((l) => toLotRow(l, nowMs)),
  };

  const legacy = (legacyLots || []).map((lot) => ({
    lot_id: lot.id,
    item_id: itemId,
    item_name: item?.item_name ?? '',
    lot_number: lot.lot_number,
    quantity: lot.quantity ?? null,
    expiration_date: lot.expiration_date || null,
  }));

  return { row, legacy };
}

export function matchesFilter(row: any, filter: LotFilter, nowMs: number): any | null {
  if (filter === 'all') return { ...row };

  if (filter === 'expiring30') {
    const todayKst = toKstDateString(new Date(nowMs));
    const endKst = kstDateStringAfterDays(30, new Date(nowMs));
    const lots = (row.lots || []).filter(
      (l: any) => l.expiration_date && l.expiration_date >= todayKst && l.expiration_date <= endKst
    );
    if (lots.length === 0) return null;
    return { ...row, lots };
  }

  if (filter === 'expired') {
    const lots = (row.lots || []).filter((l: any) => l.flags?.expired === true);
    if (lots.length === 0) return null;
    return { ...row, lots };
  }

  if (filter === 'held') {
    const lots = (row.lots || []).filter((l: any) => l.flags?.held || l.flags?.inspection);
    if (lots.length === 0) return null;
    return { ...row, lots };
  }

  if (filter === 'legacy') {
    return row.legacy_open > 0 ? { ...row } : null;
  }

  if (filter === 'food_unconfirmed') {
    return row.is_food && row.unconfirmed_food > 0 ? { ...row } : null;
  }

  return null;
}
