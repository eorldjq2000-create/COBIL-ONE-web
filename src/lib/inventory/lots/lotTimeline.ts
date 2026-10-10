import { toMs, daysLeft, lotStatusOf } from './lotListView';
import { maskClientForViewer } from './maskClient';

export const TYPE_DIRECTION: Record<string, number> = {
  IN: 1,
  ASSIGN: 1,
  MIGRATE: 1,
  OUT: -1,
  OUT_DIRECT: -1,
  RELEASE_OUT: -1,
  RETRO_OUT: -1,
  AUTO_OUT: -1,
};

export function toTimelineRow(m: any, lotId: string): any | null {
  let qty = 0;
  let open_qty: number | null = null;

  if (m.type === 'AUTO_OUT') {
    if (!Array.isArray(m.consumes)) return null;
    const item = m.consumes.find((c: any) => c.lot_id === lotId);
    if (!item) return null;
    qty = typeof item.qty === 'number' ? item.qty : 0;
    open_qty = typeof item.open_qty === 'number' ? item.open_qty : null;
  } else {
    qty = typeof m.qty === 'number' ? m.qty : 0;
    open_qty = typeof m.open_qty === 'number' ? m.open_qty : null;
  }

  const row: any = {
    id: m.id,
    type: m.type,
    direction: TYPE_DIRECTION[m.type] ?? 0,
    qty,
    open_qty,
    unresolved: Boolean(m.unresolved),
    at_ms: toMs(m.at),
    kst_date: m.kst_date ?? m.shipped_date ?? null,
    purpose: m.purpose ?? null,
    ref_id: m.ref_id ?? null,
    shipment_id: m.shipment_id ?? null,
    shipment_no: m.shipment_no ?? null,
    item_name: m.item_name ?? null,
    by_name: m.by_name ?? null,
    reason: m.reason ?? null,
    resolves_id: m.resolves_id ?? null,
  };

  if (m.client_id !== undefined || m.client_name !== undefined) {
    if (m.client_id !== undefined) row.client_id = m.client_id ?? null;
    if (m.client_name !== undefined) row.client_name = m.client_name ?? null;
  }

  return row;
}

export interface BuildTraceArgs {
  lot: any;
  movements: any[];
  autoOuts: any[];
  unassigned: any[];
  holds: any[];
  canViewSales: boolean;
  nowMs: number;
  truncated: any;
}

export function buildTrace({
  lot,
  movements,
  autoOuts,
  unassigned,
  holds,
  canViewSales,
  nowMs,
  truncated,
}: BuildTraceArgs) {
  const isV2 = lot.lot_scheme === 'V2';
  const { status, flags } = lotStatusOf(lot, nowMs);
  const received_at_ms = toMs(lot.received_at) ?? toMs(lot.created_at);

  const lotHeader = {
    lot_id: lot.id,
    lot_number: lot.lot_number,
    item_name: lot.item_name ?? '',
    warehouse_id: lot.warehouse_id,
    inventory_item_id: lot.inventory_item_id,
    lot_scheme: isV2 ? ('V2' as const) : ('LEGACY' as const),
    expiration_date: lot.expiration_date ?? null,
    mfg_date: lot.mfg_date ?? null,
    remaining: isV2 ? (lot.lot_remaining_qty ?? 0) : null,
    hold_qty: lot.hold_qty ?? 0,
    quality_status: lot.quality_status ?? null,
    is_open: lot.is_open ?? null,
    is_food: Boolean(lot.is_food),
    received_at_ms: received_at_ms ?? null,
    status,
    flags,
    days_left: daysLeft(lot.expiration_date, nowMs),
  };

  let rawTimeline: any[] = [];
  let rawClients: any[] = [];
  let rawPossibleUnassigned: any[] = [];

  if (isV2) {
    const movRows = (movements || []).map((m) => toTimelineRow(m, lot.id)).filter(Boolean);
    const autoRows = (autoOuts || []).map((m) => toTimelineRow(m, lot.id)).filter(Boolean);
    rawTimeline = [...movRows, ...autoRows];
    rawTimeline.sort((a, b) => {
      const ta = a.at_ms ?? -Infinity;
      const tb = b.at_ms ?? -Infinity;
      if (ta !== tb) return ta - tb;
      return String(a.id).localeCompare(String(b.id));
    });

    const clientMap = new Map<string, any>();
    for (const r of rawTimeline) {
      if ((r.type === 'OUT' || r.type === 'RETRO_OUT') && r.client_id) {
        const prev = clientMap.get(r.client_id) || {
          client_id: r.client_id,
          client_name: r.client_name ?? null,
          qty: 0,
          last_at_ms: null,
          last_kst_date: null,
        };
        prev.qty += r.qty ?? 0;
        const curAt = r.at_ms ?? -Infinity;
        const prevAt = prev.last_at_ms ?? -Infinity;
        if (curAt >= prevAt) {
          prev.client_name = r.client_name ?? prev.client_name;
          prev.last_at_ms = r.at_ms ?? prev.last_at_ms;
          prev.last_kst_date = r.kst_date ?? prev.last_kst_date;
        }
        clientMap.set(r.client_id, prev);
      }
    }
    rawClients = Array.from(clientMap.values());
    rawClients.sort((a, b) => (b.last_at_ms ?? -Infinity) - (a.last_at_ms ?? -Infinity));

    const unassignedRows = (unassigned || []).map((m) => toTimelineRow(m, lot.id)).filter(Boolean);
    rawPossibleUnassigned = unassignedRows.filter((r) => {
      if (received_at_ms === null || received_at_ms === undefined) return true;
      if (r.at_ms === null || r.at_ms === undefined) return true;
      return r.at_ms >= received_at_ms;
    });
    rawPossibleUnassigned.sort((a, b) => {
      const ta = a.at_ms ?? -Infinity;
      const tb = b.at_ms ?? -Infinity;
      if (ta !== tb) return ta - tb;
      return String(a.id).localeCompare(String(b.id));
    });
  }

  const holdsList = (holds || []).map((h) => ({
    hold_number: h.hold_number ?? '',
    hold_qty: h.hold_qty ?? 0,
    reason: h.reason ?? null,
    status: h.status ?? null,
    source: h.source ?? null,
    created_at: h.created_at ?? null,
  }));

  return {
    lot: lotHeader,
    timeline: rawTimeline.map((r) => maskClientForViewer(canViewSales, r)),
    clients: rawClients.map((c) => maskClientForViewer(canViewSales, c)),
    possible_unassigned: rawPossibleUnassigned.map((r) => maskClientForViewer(canViewSales, r)),
    holds: holdsList,
    truncated,
    can_view_clients: canViewSales,
  };
}
