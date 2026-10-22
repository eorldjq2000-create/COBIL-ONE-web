import { toKstDateString } from '@/lib/kst';

export interface LotMovement {
  id?: string;
  type: string;
  qty?: number;
  open_qty?: number;
  unresolved?: boolean;
  consumes?: Array<{ lot_id: string; qty: number; open_qty?: number }>;
  inventory_item_id?: string;
  item_name?: string;
  by?: string;
  by_name?: string;
  month?: string;
  at?: string | number | Date;
  shipped_date?: string;
  [key: string]: unknown;
}

export interface LotMonthStats {
  lot_out_qty?: number;
  assigned_qty?: number;
  unassigned_qty?: number;
  unassigned_shipments?: number;
  retro_qty?: number;
  unknown_closed_qty?: number;
  auto_out_qty?: number;
}

export interface ItemSummary {
  item_id: string;
  item_name: string;
  unassigned_qty: number;
  unresolved_qty: number;
  count: number;
}

export interface UserSummary {
  user_id: string;
  user_name: string;
  unassigned_qty: number;
  count: number;
}

export interface LotMonthSummaryResult {
  month: string;
  lot_out_qty: number;
  assigned_qty: number;
  unassigned_qty: number;
  ratio: number;
  unresolved_qty: number;
  retro_qty: number;
  unknown_closed_qty: number;
  auto_out_qty: number;
  auto_out_unconfirmed: number;
  by_item: ItemSummary[];
  by_user: UserSummary[];
  prev_month_ratio: number;
}

export interface SummarizeLotMonthInput {
  month: string;
  movements?: LotMovement[];
  stats?: LotMonthStats | null;
  prevStats?: { lot_out_qty?: number; unassigned_qty?: number; ratio?: number } | null;
}

export function getKstMonthFromDate(ref: string | number | Date | undefined): string | null {
  if (!ref) return null;
  if (typeof ref === 'string' && /^\d{4}-\d{2}$/.test(ref)) {
    return ref;
  }
  const d = new Date(ref);
  if (isNaN(d.getTime())) return null;
  return toKstDateString(d).slice(0, 7);
}

export function summarizeLotMonth(input: SummarizeLotMonthInput): LotMonthSummaryResult {
  const targetMonth = input.month;
  const rawMovements = Array.isArray(input.movements) ? input.movements : [];

  let movAssignedQty = 0;
  let movUnassignedQty = 0;
  let movUnresolvedQty = 0;
  let movRetroQty = 0;
  let movUnknownClosedQty = 0;
  let movAutoOutQty = 0;
  let movAutoOutUnconfirmed = 0;

  const itemMap = new Map<string, ItemSummary>();
  const userMap = new Map<string, UserSummary>();

  for (const mov of rawMovements) {
    if (!mov || typeof mov !== 'object') continue;
    const movMonth = mov.month || getKstMonthFromDate(mov.at) || getKstMonthFromDate(mov.shipped_date);
    if (movMonth !== targetMonth) continue;

    const qty = Math.max(0, Number(mov.qty || 0));
    const openQty = typeof mov.open_qty === 'number' ? Math.max(0, mov.open_qty) : qty;

    if (mov.type === 'OUT' || mov.type === 'OUT_DIRECT') {
      movAssignedQty += qty;
    } else if (mov.type === 'OUT_UNASSIGNED') {
      movUnassignedQty += qty;
      if (mov.unresolved !== false) {
        movUnresolvedQty += openQty;
      }

      const itemId = mov.inventory_item_id || 'unknown';
      const itemName = mov.item_name || itemId;
      const curItem = itemMap.get(itemId) || { item_id: itemId, item_name: itemName, unassigned_qty: 0, unresolved_qty: 0, count: 0 };
      curItem.unassigned_qty += qty;
      if (mov.unresolved !== false) curItem.unresolved_qty += openQty;
      curItem.count += 1;
      itemMap.set(itemId, curItem);

      const user_id = mov.by || 'unknown';
      const userName = mov.by_name || user_id;
      const curUser = userMap.get(user_id) || { user_id, user_name: userName, unassigned_qty: 0, count: 0 };
      curUser.unassigned_qty += qty;
      curUser.count += 1;
      userMap.set(user_id, curUser);
    } else if (mov.type === 'RETRO_OUT') {
      movRetroQty += qty;
    } else if (mov.type === 'UNKNOWN_CLOSE') {
      movUnknownClosedQty += qty;
    } else if (mov.type === 'AUTO_OUT') {
      movAutoOutQty += qty;
      if (mov.unresolved !== false) {
        const autoOpen = Array.isArray(mov.consumes)
          ? mov.consumes.reduce((s, c) => s + Math.max(0, Number(c?.open_qty ?? 0)), 0)
          : openQty;
        movAutoOutUnconfirmed += autoOpen;
      }
    }
  }

  const stats = input.stats;
  const assigned_qty = stats?.assigned_qty !== undefined ? stats.assigned_qty : movAssignedQty;
  const unassigned_qty = stats?.unassigned_qty !== undefined ? stats.unassigned_qty : movUnassignedQty;
  const lot_out_qty = stats?.lot_out_qty !== undefined ? stats.lot_out_qty : (assigned_qty + unassigned_qty);
  const retro_qty = stats?.retro_qty !== undefined ? stats.retro_qty : movRetroQty;
  const unknown_closed_qty = stats?.unknown_closed_qty !== undefined ? stats.unknown_closed_qty : movUnknownClosedQty;
  const auto_out_qty = stats?.auto_out_qty !== undefined ? stats.auto_out_qty : movAutoOutQty;

  const ratio = lot_out_qty > 0 ? Number((unassigned_qty / lot_out_qty).toFixed(4)) : 0;

  let prev_month_ratio = 0;
  if (input.prevStats) {
    if (typeof input.prevStats.ratio === 'number') {
      prev_month_ratio = input.prevStats.ratio;
    } else if (typeof input.prevStats.lot_out_qty === 'number' && input.prevStats.lot_out_qty > 0) {
      prev_month_ratio = Number(((input.prevStats.unassigned_qty || 0) / input.prevStats.lot_out_qty).toFixed(4));
    }
  }

  return {
    month: targetMonth,
    lot_out_qty,
    assigned_qty,
    unassigned_qty,
    ratio,
    unresolved_qty: movUnresolvedQty,
    retro_qty,
    unknown_closed_qty,
    auto_out_qty,
    auto_out_unconfirmed: movAutoOutUnconfirmed,
    by_item: Array.from(itemMap.values()),
    by_user: Array.from(userMap.values()),
    prev_month_ratio,
  };
}
