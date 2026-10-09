import { isLotExpired } from './lotExpiry';

export interface LotCandidate {
  id: string;
  lot_number: string;
  lot_remaining_qty?: number;
  hold_qty?: number;
  quality_status?: string | null;
  expiration_date?: string | null;
  inbound_date?: string | number | null;
  created_at?: string | number | null;
  at?: string | number | null;
  lot_scheme?: string;
  [key: string]: unknown;
}

export interface SuggestFefoOptions {
  is_food?: boolean;
  unassigned_pool?: number;
  legacy_open?: number;
  policy?: 'WARN' | 'BLOCK';
}

export interface FefoPick {
  lot_id: string;
  lot_number: string;
  qty: number;
  expiration_date?: string | null;
}

export interface BlockedLot {
  lot_number: string;
  reason: 'HELD' | 'INSPECTION' | 'EXPIRED';
}

export interface SuggestFefoResult {
  picks: FefoPick[];
  shortage: number;
  unassigned_pool: number;
  unassigned_sellable: boolean;
  legacy_open: number;
  blocked_lots: BlockedLot[];
  policy: 'WARN' | 'BLOCK';
  is_food: boolean;
}

export function suggestFefo(
  lots: LotCandidate[] | undefined | null,
  requestedQty: number,
  refDateOrNowMs: number | string | Date,
  options?: SuggestFefoOptions
): SuggestFefoResult {
  const isFood = Boolean(options?.is_food);
  const policy = options?.policy ?? 'WARN';
  const unassignedPool = options?.unassigned_pool ?? 0;
  const legacyOpen = options?.legacy_open ?? 0;
  const targetQty = Math.max(0, requestedQty || 0);

  const rawLots = Array.isArray(lots) ? lots : [];
  const selectableLots: Array<{ lot: LotCandidate; availQty: number }> = [];
  const blockedLots: BlockedLot[] = [];

  for (const lot of rawLots) {
    if (!lot) continue;
    const remaining = Math.max(0, lot.lot_remaining_qty ?? 0);
    const hold = Math.max(0, lot.hold_qty ?? 0);
    const avail = Math.max(0, remaining - hold);

    const isHeld = (lot.hold_qty ?? 0) >= remaining || lot.quality_status === 'HELD';
    const isInspection = lot.quality_status === 'PENDING_INSPECTION';
    const hasExp = Boolean(lot.expiration_date && lot.expiration_date.trim() !== '');
    const isExp = hasExp ? isLotExpired(lot.expiration_date, refDateOrNowMs) : false;

    if (isHeld) {
      blockedLots.push({ lot_number: lot.lot_number, reason: 'HELD' });
    } else if (isInspection) {
      blockedLots.push({ lot_number: lot.lot_number, reason: 'INSPECTION' });
    } else if (isExp || (isFood && !hasExp)) {
      blockedLots.push({ lot_number: lot.lot_number, reason: 'EXPIRED' });
    } else if (avail > 0) {
      selectableLots.push({ lot, availQty: avail });
    }
  }

  selectableLots.sort((a, b) => {
    const expA = a.lot.expiration_date?.trim();
    const expB = b.lot.expiration_date?.trim();

    if (expA && expB) {
      if (expA !== expB) return expA.localeCompare(expB);
    } else if (expA && !expB) {
      return -1;
    } else if (!expA && expB) {
      return 1;
    }

    const inA = String(a.lot.inbound_date ?? a.lot.created_at ?? a.lot.at ?? '');
    const inB = String(b.lot.inbound_date ?? b.lot.created_at ?? b.lot.at ?? '');
    if (inA !== inB) return inA.localeCompare(inB);

    return (a.lot.lot_number || '').localeCompare(b.lot.lot_number || '');
  });

  const picks: FefoPick[] = [];
  let needed = targetQty;

  for (const item of selectableLots) {
    if (needed <= 0) break;
    const pickQty = Math.min(item.availQty, needed);
    picks.push({
      lot_id: item.lot.id,
      lot_number: item.lot.lot_number,
      qty: pickQty,
      expiration_date: item.lot.expiration_date,
    });
    needed -= pickQty;
  }

  return {
    picks,
    shortage: Math.max(0, needed),
    unassigned_pool: unassignedPool,
    unassigned_sellable: isFood ? false : policy !== 'BLOCK',
    legacy_open: legacyOpen,
    blocked_lots: blockedLots,
    policy,
    is_food: isFood,
  };
}
