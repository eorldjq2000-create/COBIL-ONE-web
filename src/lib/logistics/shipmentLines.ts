export class ShipmentLinesValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ShipmentLinesValidationError';
    this.status = status;
  }
}

export interface ShipmentLineInput {
  item_key?: string;
  item_id?: string;
  docId?: string;
  item_name?: string;
  qty?: number | string;
  quantity?: number | string;
  [key: string]: any;
}

export interface NormalizedShipmentLine {
  item_key: string;
  qty: number;
}

/**
 * Validates and normalizes shipment lines/items.
 * Pure function: throws ShipmentLinesValidationError(message, 400) on validation error.
 * Returns normalized array of { item_key, qty } or null if neither lines nor items are provided.
 */
export function validateAndNormalizeShipmentLines(
  lines?: any,
  items?: any
): NormalizedShipmentLine[] | null {
  if (lines != null) {
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new ShipmentLinesValidationError('출하할 품목이 선택되지 않았습니다.', 400);
    }
    const lk = lines.map((l: any) => String(l?.item_key ?? '').trim());
    if (lk.some((k: string) => !k) || new Set(lk).size !== lk.length) {
      throw new ShipmentLinesValidationError('같은 품목이 중복으로 요청되었습니다.', 400);
    }
    const normalized: NormalizedShipmentLine[] = [];
    for (const l of lines) {
      const q = Number(l?.qty);
      if (!Number.isInteger(q) || q < 1) {
        throw new ShipmentLinesValidationError('출하 수량은 1 이상의 정수여야 합니다.', 400);
      }
      normalized.push({ item_key: String(l.item_key).trim(), qty: q });
    }
    return normalized;
  }

  if (Array.isArray(items) && items.length > 0) {
    const ik = items.map((it: any) => it.item_id || it.docId || it.item_name);
    if (new Set(ik).size !== ik.length) {
      throw new ShipmentLinesValidationError('같은 품목이 중복으로 요청되었습니다.', 400);
    }
    const normalized: NormalizedShipmentLine[] = [];
    for (const it of items) {
      if (it.qty !== undefined) {
        const q = Number(it.qty);
        if (!Number.isInteger(q) || q < 1) {
          throw new ShipmentLinesValidationError('출하 수량은 1 이상의 정수여야 합니다.', 400);
        }
        normalized.push({
          item_key: String(it.item_id || it.docId || it.item_name).trim(),
          qty: q,
        });
      }
    }
    return normalized;
  }

  return null;
}

export const validateShipmentLines = validateAndNormalizeShipmentLines;
export const normalizeShipmentLines = validateAndNormalizeShipmentLines;
