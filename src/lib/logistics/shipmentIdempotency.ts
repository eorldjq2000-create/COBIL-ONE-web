import crypto from 'crypto';

export const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{8,64}$/;

export function isValidIdempotencyKey(key: string): boolean {
  return IDEMPOTENCY_KEY_REGEX.test(key);
}

export function parseShipmentIdempotencyKey(
  rawKey: string | null | undefined
): { valid: boolean; key: string | null } {
  if (rawKey === null || rawKey === undefined) {
    return { valid: true, key: null };
  }
  if (isValidIdempotencyKey(rawKey)) {
    return { valid: true, key: rawKey };
  }
  return { valid: false, key: null };
}

export interface ShipmentHashInput {
  salesOrderId: string;
  warehouseId: string;
  lines?: Array<{ item_key?: string; qty?: number | string }>;
  items?: Array<{ item_id?: string; docId?: string; item_name?: string; qty?: number | string; quantity?: number | string }>;
}

export function computeShipmentRequestHash(input: ShipmentHashInput): string {
  const normalizedLines = Array.isArray(input.lines)
    ? [...input.lines]
        .map((l) => ({
          item_key: String(l?.item_key ?? '').trim(),
          qty: Number(l?.qty ?? 0),
        }))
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

  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export interface IdempotentShipmentResult {
  idempotent: true;
  shipmentId: string;
  shipmentNo?: string;
}

export async function checkShipmentIdempotency(
  transaction: { get: (ref: unknown) => Promise<{ exists: boolean; data: () => Record<string, unknown> | undefined }> },
  shipmentRef: { id: string },
  key: string | null,
  requestHash: string
): Promise<IdempotentShipmentResult | null> {
  if (!key) return null;
  const snap = await transaction.get(shipmentRef);
  if (!snap.exists) return null;
  const data = snap.data();
  if (data?.request_hash === requestHash) {
    return {
      idempotent: true,
      shipmentId: shipmentRef.id,
      shipmentNo: typeof data?.shipment_no === 'string' ? data.shipment_no : undefined,
    };
  }
  const error = new Error('IDEMPOTENCY_KEY_REUSED');
  Object.assign(error, { status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
  throw error;
}

export function assertConfirmHashMatch(stored: unknown, computed: string, id: string): void {
  const prefix = `confirm:${id}:`;
  if (typeof stored === 'string' && stored.startsWith(prefix)) {
    if (stored !== computed) {
      const error = new Error('IDEMPOTENCY_BODY_MISMATCH');
      Object.assign(error, { status: 409, code: 'IDEMPOTENCY_BODY_MISMATCH' });
      throw error;
    }
  }
}

export function confirmRequestHash(id: string, normalizedLotBody?: any): string {
  let bodyStr = '{}';
  if (typeof normalizedLotBody === 'string') {
    bodyStr = normalizedLotBody.trim() || '{}';
  } else if (normalizedLotBody && typeof normalizedLotBody === 'object') {
    const keys = Object.keys(normalizedLotBody);
    if (keys.length > 0) {
      bodyStr = JSON.stringify(normalizedLotBody);
    }
  }
  const sha = crypto.createHash('sha256').update(bodyStr).digest('hex');
  return `confirm:${id}:${sha}`;
}

