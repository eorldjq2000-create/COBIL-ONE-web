import { NextRequest, NextResponse } from 'next/server';
import { normalizeLotLines, type NormalizeLotLinesResult } from '@/lib/inventory/lots/lotDto';
import { confirmRequestHash } from '@/lib/logistics/shipmentIdempotency';

const ALLOWED_LOT_KEYS = new Set(['lot_ack_unassigned', 'lot_override_reason', 'lots_override']);

export interface ParsedConfirmLotBody {
  reqHash: string;
  mergedLines: any[];
  normalizedLot: NormalizeLotLinesResult;
}

export type ParseConfirmLotBodyResult =
  | { ok: true; data: ParsedConfirmLotBody }
  | { ok: false; response: NextResponse };

export async function parseConfirmLotBody(
  req: NextRequest,
  id: string,
  baseLines: any[]
): Promise<ParseConfirmLotBodyResult> {
  let parsedBody: any = {};
  try {
    const text = await req.text();
    if (text && text.trim()) {
      parsedBody = JSON.parse(text);
    }
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: '잘못된 JSON 형식입니다.', code: 'INVALID_JSON' }, { status: 400 }),
    };
  }

  if (typeof parsedBody !== 'object' || parsedBody === null || Array.isArray(parsedBody)) {
    return {
      ok: false,
      response: NextResponse.json({ error: '본문은 객체 형식이어야 합니다.', code: 'INVALID_JSON' }, { status: 400 }),
    };
  }

  for (const key of Object.keys(parsedBody)) {
    if (!ALLOWED_LOT_KEYS.has(key)) {
      return {
        ok: false,
        response: NextResponse.json({ error: `알 수 없는 필드입니다: ${key}`, code: 'LOT_UNKNOWN_FIELD' }, { status: 400 }),
      };
    }
  }

  if (parsedBody.lots_override !== undefined && !Array.isArray(parsedBody.lots_override)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'lots_override는 배열이어야 합니다.', code: 'LOT_INPUT_INVALID' }, { status: 400 }),
    };
  }

  const safeBaseLines: any[] = Array.isArray(baseLines) ? baseLines : [];
  const existingItemKeys = new Set(
    safeBaseLines
      .map((l: any) => l?.item_key)
      .filter((k: any) => typeof k === 'string')
  );

  const overrideMap = new Map<string, any>();
  if (Array.isArray(parsedBody.lots_override)) {
    const seenKeys = new Set<string>();

    for (const ov of parsedBody.lots_override) {
      if (!ov || typeof ov !== 'object' || typeof ov.item_key !== 'string') {
        return {
          ok: false,
          response: NextResponse.json({ error: 'lots_override 항목이 올바르지 않습니다.', code: 'LOT_INPUT_INVALID' }, { status: 400 }),
        };
      }

      const itemKey = ov.item_key;

      if (seenKeys.has(itemKey)) {
        return {
          ok: false,
          response: NextResponse.json({ error: `lots_override에 중복된 품목 키가 있습니다: ${itemKey}`, code: 'LOT_OVERRIDE_DUP_LINE' }, { status: 400 }),
        };
      }
      seenKeys.add(itemKey);

      if (!existingItemKeys.has(itemKey)) {
        return {
          ok: false,
          response: NextResponse.json({ error: `출하 줄에 없는 품목 키입니다: ${itemKey}`, code: 'LOT_OVERRIDE_UNKNOWN_LINE' }, { status: 400 }),
        };
      }

      overrideMap.set(itemKey, ov.lots);
    }
  }

  const mergedLines = safeBaseLines.map((l: any) => {
    const itemKey = l?.item_key;
    return itemKey && overrideMap.has(itemKey) ? { ...l, lots: overrideMap.get(itemKey) } : { ...l };
  });

  const normalizedLot = normalizeLotLines({
    lines: mergedLines,
    ...(parsedBody.lot_ack_unassigned !== undefined ? { lot_ack_unassigned: parsedBody.lot_ack_unassigned } : {}),
    ...(parsedBody.lot_override_reason !== undefined ? { lot_override_reason: parsedBody.lot_override_reason } : {}),
  });

  const normalizedBodyForHash: any = {};
  if (normalizedLot.lot_ack_unassigned !== undefined) {
    normalizedBodyForHash.lot_ack_unassigned = normalizedLot.lot_ack_unassigned;
  }
  if (normalizedLot.lot_override_reason !== undefined) {
    normalizedBodyForHash.lot_override_reason = normalizedLot.lot_override_reason;
  }
  if (Array.isArray(parsedBody.lots_override) && parsedBody.lots_override.length > 0) {
    normalizedBodyForHash.lots_override = parsedBody.lots_override
      .map((ov: any) => ({
        item_key: ov.item_key,
        lots: Array.isArray(ov.lots)
          ? [...ov.lots]
              .map((l: any) => ({ lot_id: String(l.lot_id).trim(), qty: Number(l.qty) }))
              .sort((a, b) => a.lot_id.localeCompare(b.lot_id))
          : [],
      }))
      .sort((a: any, b: any) => a.item_key.localeCompare(b.item_key));
  }

  const reqHash = confirmRequestHash(id, normalizedBodyForHash);

  return {
    ok: true,
    data: {
      reqHash,
      mergedLines,
      normalizedLot,
    },
  };
}
