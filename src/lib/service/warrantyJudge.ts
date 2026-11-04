import { WarrantyStatus } from './types';
import { toKstDateString } from '@/lib/kst';

export interface SerialWarrantyData {
  warranty_until?: string | null;
  warranty_end_date?: string | null;
  warranty_date?: string | null;
  shipped_at?: string | null;
  warranty_months?: number | null;
}

export function judgeWarranty(
  serialData: SerialWarrantyData | null | undefined,
  referenceDateKst?: string
): WarrantyStatus {
  if (!serialData) {
    return 'UNKNOWN';
  }

  const untilDate =
    serialData.warranty_until ||
    serialData.warranty_end_date ||
    serialData.warranty_date;

  if (untilDate && typeof untilDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(untilDate)) {
    const today = referenceDateKst || toKstDateString();
    const cleanUntil = untilDate.slice(0, 10);
    return cleanUntil >= today ? 'IN' : 'OUT';
  }

  // 출하일 + 보증개월수 역산 보조
  if (
    serialData.shipped_at &&
    typeof serialData.shipped_at === 'string' &&
    typeof serialData.warranty_months === 'number' &&
    serialData.warranty_months > 0
  ) {
    const today = referenceDateKst || toKstDateString();
    const shippedDate = new Date(serialData.shipped_at.slice(0, 10));
    if (!isNaN(shippedDate.getTime())) {
      shippedDate.setMonth(shippedDate.getMonth() + serialData.warranty_months);
      const calculatedUntil = shippedDate.toISOString().slice(0, 10);
      return calculatedUntil >= today ? 'IN' : 'OUT';
    }
  }

  return 'UNKNOWN';
}
