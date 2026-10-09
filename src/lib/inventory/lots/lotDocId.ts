import crypto from 'crypto';

export function normalizeLotNumber(lotNumber: string): string {
  return (lotNumber || '').trim();
}

export function computeLotDocId(warehouseId: string, itemId: string, lotNumber: string): string {
  const normWh = (warehouseId || '').trim();
  const normItem = (itemId || '').trim();
  const normLot = normalizeLotNumber(lotNumber);
  const payload = `${normWh}|${normItem}|${normLot}`;
  const hash24 = crypto.createHash('sha1').update(payload).digest('hex').slice(0, 24);
  return `LOTV2_${hash24}`;
}

export const getLotDocId = computeLotDocId;
