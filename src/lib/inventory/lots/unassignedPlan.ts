import { LotGuardError } from './lotGuard';

export interface LotPick {
  lot_id: string;
  qty: number;
}

export function normalizePicks(raw: unknown): LotPick[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length >= 21) {
    throw new LotGuardError('INVALID_PICKS', 400);
  }

  const seen = new Set<string>();
  const picks: LotPick[] = [];

  for (const elem of raw) {
    if (typeof elem !== 'object' || elem === null || Array.isArray(elem)) {
      throw new LotGuardError('INVALID_PICKS', 400);
    }
    const keys = Object.keys(elem);
    if (keys.length !== 2 || !('lot_id' in elem) || !('qty' in elem)) {
      throw new LotGuardError('INVALID_PICKS', 400);
    }
    const lotId = (elem as Record<string, unknown>).lot_id;
    const qty = (elem as Record<string, unknown>).qty;
    if (typeof lotId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(lotId)) {
      throw new LotGuardError('INVALID_PICKS', 400);
    }
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1) {
      throw new LotGuardError('INVALID_PICKS', 400);
    }
    if (seen.has(lotId)) {
      throw new LotGuardError('LOT_DUP_IN_LINE', 400);
    }
    seen.add(lotId);
    picks.push({ lot_id: lotId, qty });
  }

  return picks;
}

export function allocateToShipmentItems(
  items: any[],
  inventoryItemId: string,
  warehouseId: string,
  picks: LotPick[]
): { items: any[]; applied: number } {
  const sumPicks = picks.reduce((s, p) => s + p.qty, 0);
  const remainingPicks = picks.map(p => ({ lot_id: p.lot_id, qty: p.qty }));
  let pickIdx = 0;
  let remainingNeed = sumPicks;
  let applied = 0;

  const nextItems = items.map((item: any) => {
    if (remainingNeed <= 0) return item;
    const matchItem = item?.inventory_item_id === inventoryItemId;
    const matchWh = !item?.inventory_list_id || item.inventory_list_id === warehouseId;
    const unassigned = typeof item?.lot_unassigned_qty === 'number' ? item.lot_unassigned_qty : 0;

    if (!matchItem || !matchWh || unassigned <= 0) {
      return item;
    }

    const t = Math.min(unassigned, remainingNeed);
    if (t <= 0) return item;

    const existingLots: LotPick[] = Array.isArray(item.lots)
      ? item.lots.map((l: any) => ({ lot_id: l.lot_id, qty: l.qty }))
      : [];

    let lineRemaining = t;
    while (lineRemaining > 0 && pickIdx < remainingPicks.length) {
      const curPick = remainingPicks[pickIdx];
      const take = Math.min(curPick.qty, lineRemaining);
      if (take > 0) {
        curPick.qty -= take;
        lineRemaining -= take;
        const found = existingLots.find(l => l.lot_id === curPick.lot_id);
        if (found) {
          found.qty += take;
        } else {
          existingLots.push({ lot_id: curPick.lot_id, qty: take });
        }
      }
      if (curPick.qty === 0) {
        pickIdx++;
      }
    }

    remainingNeed -= t;
    applied += t;

    return {
      ...item,
      lots: existingLots,
      lot_unassigned_qty: unassigned - t,
    };
  });

  if (applied !== sumPicks) {
    throw new LotGuardError('SHIPMENT_LINE_MISMATCH', 409);
  }

  return { items: nextItems, applied };
}
