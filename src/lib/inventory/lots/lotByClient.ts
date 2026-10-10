import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';
import { filterByScope } from '@/lib/branch/serverScope';
import { toMs } from './lotListView';

export type ParseRangeResult =
  | { ok: true; from: string; to: string; fromMs: number; toEndMs: number }
  | { ok: false };

function isValidCalendarDate(str: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const ry = dt.getUTCFullYear();
  const rm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const rd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ry}-${rm}-${rd}` === str;
}

export function parseRange(
  fromRaw: string | null | undefined,
  toRaw: string | null | undefined,
  nowMs: number
): ParseRangeResult {
  const to = (toRaw && toRaw.trim()) || toKstDateString(new Date(nowMs));
  const from = (fromRaw && fromRaw.trim()) || kstDateStringAfterDays(-365, new Date(nowMs));

  if (!isValidCalendarDate(from) || !isValidCalendarDate(to)) {
    return { ok: false };
  }

  if (from > to) {
    return { ok: false };
  }

  const [fromY, fromM, fromD] = from.split('-').map(Number);
  const [toY, toM, toD] = to.split('-').map(Number);
  const fromUtc = Date.UTC(fromY, fromM - 1, fromD);
  const toUtc = Date.UTC(toY, toM - 1, toD);
  const diffDays = Math.round((toUtc - fromUtc) / 86400000);

  if (diffDays < 0 || diffDays > 366) {
    return { ok: false };
  }

  const fromMs = Date.parse(`${from}T00:00:00+09:00`);
  const toEndMs = Date.parse(`${to}T00:00:00+09:00`) + 86400000;

  if (isNaN(fromMs) || isNaN(toEndMs)) {
    return { ok: false };
  }

  return { ok: true, from, to, fromMs, toEndMs };
}

export interface BuildByClientParams {
  movements: any[];
  expiries: Map<string, string | null>;
  scope: 'ALL' | string[];
  clientId: string;
  from: string;
  to: string;
  truncated: boolean;
}

export interface ClientRecallRow {
  id: string;
  kst_date: string | null;
  shipment_no: string | null;
  item_name: string | null;
  lot_id: string;
  lot_number: string | null;
  qty: number;
  expiration_date: string | null;
}

export interface ClientRecallUnassigned {
  id: string;
  kst_date: string | null;
  shipment_no: string | null;
  item_name: string | null;
  qty: number;
  open_qty: number;
  unresolved: boolean;
}

export interface BuildByClientResult {
  client: {
    client_id: string;
    client_name: string | null;
  };
  from: string;
  to: string;
  rows: ClientRecallRow[];
  unassigned: ClientRecallUnassigned[];
  truncated: boolean;
}

export function buildByClient({
  movements,
  expiries,
  scope,
  clientId,
  from,
  to,
  truncated,
}: BuildByClientParams): BuildByClientResult {
  const scopedMovements =
    scope !== 'ALL' ? filterByScope(movements || [], scope) : movements || [];

  let latestMovement: any = null;
  let maxAt = -Infinity;

  for (const m of scopedMovements) {
    const atVal = toMs(m.at) ?? (toMs(m.shipped_date) ?? (toMs(m.kst_date) ?? 0));
    if (latestMovement === null || atVal > maxAt) {
      maxAt = atVal;
      latestMovement = m;
    }
  }

  const clientName =
    typeof latestMovement?.client_name === 'string' && latestMovement.client_name.trim()
      ? latestMovement.client_name.trim()
      : (latestMovement?.client_name ?? null);

  const rows: ClientRecallRow[] = [];
  const unassigned: ClientRecallUnassigned[] = [];

  for (const m of scopedMovements) {
    if (
      (m.type === 'OUT' || m.type === 'RETRO_OUT') &&
      typeof m.lot_id === 'string' &&
      m.lot_id.trim()
    ) {
      const lotId = m.lot_id.trim();
      rows.push({
        id: String(m.id ?? ''),
        kst_date: m.shipped_date ?? m.kst_date ?? null,
        shipment_no: m.shipment_no ?? null,
        item_name: m.item_name ?? null,
        lot_id: lotId,
        lot_number: m.lot_number ?? null,
        qty: typeof m.qty === 'number' ? m.qty : 0,
        expiration_date: expiries.get(lotId) ?? null,
      });
    } else if (m.type === 'OUT_UNASSIGNED') {
      const qty = typeof m.qty === 'number' ? m.qty : 0;
      const open_qty = typeof m.open_qty === 'number' ? m.open_qty : qty;
      unassigned.push({
        id: String(m.id ?? ''),
        kst_date: m.shipped_date ?? m.kst_date ?? null,
        shipment_no: m.shipment_no ?? null,
        item_name: m.item_name ?? null,
        qty,
        open_qty,
        unresolved: m.unresolved !== false,
      });
    }
  }

  return {
    client: {
      client_id: clientId,
      client_name: clientName,
    },
    from,
    to,
    rows,
    unassigned,
    truncated: Boolean(truncated),
  };
}
