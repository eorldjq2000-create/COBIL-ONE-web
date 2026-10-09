import crypto from 'crypto';
import { LotGuardError } from './lotGuard';

export interface LotLineInput {
  item_key?: string;
  item_id?: string;
  qty?: number | string;
  quantity?: number | string;
  lot_unassigned_qty?: unknown;
  lots?: Array<{ lot_id: string; qty: number }>;
  [key: string]: unknown;
}

export interface NormalizeLotLinesResult {
  lines: LotLineInput[];
  aggregatedLots: Array<{ lot_id: string; qty: number }>;
  lot_ack_unassigned?: boolean;
  lot_override_reason?: string;
}

export function normalizeLotLines(
  input: LotLineInput[] | { lines?: LotLineInput[]; items?: any[]; [key: string]: any },
  _mode?: string
): NormalizeLotLinesResult {
  const isArr = Array.isArray(input);
  const body = isArr ? null : input;

  if (body) {
    if (Array.isArray(body.items) && body.items.some((it: any) => it && it.lots)) {
      throw new LotGuardError('LOT_INPUT_INVALID', 400, 'items format does not support lots');
    }
    for (const key of Object.keys(body)) {
      if (key.startsWith('lot') && key !== 'lot_ack_unassigned' && key !== 'lot_override_reason' && key !== 'lots') {
        throw new LotGuardError('LOT_UNKNOWN_FIELD', 400, `Unknown lot field: ${key}`);
      }
    }
    if ('lot_ack_unassigned' in body && typeof body.lot_ack_unassigned !== 'boolean') {
      throw new LotGuardError('LOT_ACK_INVALID', 400, 'lot_ack_unassigned must be boolean');
    }
    if ('lot_override_reason' in body) {
      const r = typeof body.lot_override_reason === 'string' ? body.lot_override_reason.trim() : '';
      if (!r || r.length > 200) throw new LotGuardError('LOT_OVERRIDE_REASON_INVALID', 400, 'Invalid override reason');
    }
  }

  const rawLines: LotLineInput[] = isArr ? input : Array.isArray(body?.lines) ? body.lines : [];
  const aggMap = new Map<string, number>();

  for (const line of rawLines) {
    if (line && typeof line === 'object' && 'lot_unassigned_qty' in line) {
      throw new LotGuardError('LOT_UNASSIGNED_NOT_ALLOWED', 400);
    }
    if (!line || !Array.isArray(line.lots)) continue;

    const seenInLine = new Set<string>();
    let lineLotSum = 0;

    for (const lot of line.lots) {
      if (!lot || typeof lot !== 'object') throw new LotGuardError('LOT_INPUT_INVALID', 400);
      for (const k of Object.keys(lot)) {
        if (k !== 'lot_id' && k !== 'qty') throw new LotGuardError('LOT_UNKNOWN_FIELD', 400);
      }
      if (typeof lot.lot_id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(lot.lot_id)) {
        throw new LotGuardError('LOT_ID_INVALID', 400);
      }
      if (typeof lot.qty !== 'number' || !Number.isInteger(lot.qty) || lot.qty < 1) {
        throw new LotGuardError('LOT_QTY_INVALID', 400);
      }
      if (seenInLine.has(lot.lot_id)) throw new LotGuardError('LOT_DUP_IN_LINE', 400);
      seenInLine.add(lot.lot_id);

      lineLotSum += lot.qty;
      aggMap.set(lot.lot_id, (aggMap.get(lot.lot_id) || 0) + lot.qty);
    }

    const lineQty = Number(line.qty ?? line.quantity);
    if (!isNaN(lineQty) && lineLotSum > lineQty) {
      throw new LotGuardError('LOT_QTY_EXCEEDED', 400);
    }
  }

  const aggregatedLots = Array.from(aggMap.entries())
    .map(([lot_id, qty]) => ({ lot_id, qty }))
    .sort((a, b) => a.lot_id.localeCompare(b.lot_id));

  return {
    lines: rawLines,
    aggregatedLots,
    lot_ack_unassigned: body?.lot_ack_unassigned,
    lot_override_reason: typeof body?.lot_override_reason === 'string' ? body.lot_override_reason.trim() : undefined,
  };
}

export function computeShipmentLotRequestHash(input: {
  salesOrderId: string;
  warehouseId: string;
  lines?: Array<{ item_key?: string; qty?: number | string; lots?: Array<{ lot_id: string; qty: number }> }>;
  items?: Array<{ item_id?: string; docId?: string; item_name?: string; qty?: number | string; quantity?: number | string }>;
  lot_ack_unassigned?: boolean;
  lot_override_reason?: string;
}): string {
  const hasLots = input.lines?.some((l) => Array.isArray(l.lots) && l.lots.length > 0);
  const hasLotMeta = input.lot_ack_unassigned !== undefined || input.lot_override_reason !== undefined;

  const normalizedLines = Array.isArray(input.lines)
    ? [...input.lines]
        .map((l) => {
          const res: any = {
            item_key: String(l?.item_key ?? '').trim(),
            qty: Number(l?.qty ?? 0),
          };
          if (hasLots && Array.isArray(l.lots) && l.lots.length > 0) {
            res.lots = [...l.lots]
              .map((lt) => ({ lot_id: lt.lot_id, qty: lt.qty }))
              .sort((a, b) => a.lot_id.localeCompare(b.lot_id));
          }
          return res;
        })
        .sort((a, b) => a.item_key.localeCompare(b.item_key))
    : undefined;

  const normalizedItems = Array.isArray(input.items)
    ? [...input.items]
        .map((it) => ({
          item_id: String(it?.item_id || it?.docId || it?.item_name || '').trim(),
          qty: Number(it?.qty ?? it?.quantity ?? 0),
        }))
        .sort((a, b) => a.item_id.localeCompare(b.item_id))
    : undefined;

  const payload: Record<string, unknown> = {
    salesOrderId: String(input.salesOrderId || '').trim(),
    warehouseId: String(input.warehouseId || '').trim(),
  };
  if (normalizedLines) payload.lines = normalizedLines;
  if (normalizedItems) payload.items = normalizedItems;
  if (hasLotMeta) {
    if (input.lot_ack_unassigned !== undefined) payload.lot_ack_unassigned = input.lot_ack_unassigned;
    if (input.lot_override_reason !== undefined) payload.lot_override_reason = input.lot_override_reason.trim();
  }

  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}
