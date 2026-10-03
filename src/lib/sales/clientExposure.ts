export interface ClientExposureLedgerEntry {
  type?: string;
  amount?: number;
}

/**
 * 거래처 원장(clientReceivables) 내역을 기반으로 현재 미수 노출액을 계산합니다.
 * - SALE: 양수 합산
 * - COLLECTION: 수금은 음수로 저장되므로 Math.abs(amount)로 차감
 * - RETURN: 반품은 음수로 저장되므로 Math.abs(amount)로 차감
 * - 계산 결과가 음수(수금 초과)인 경우 0으로 보정
 */
export function computeClientExposure(
  entries: Array<ClientExposureLedgerEntry | null | undefined>
): number {
  if (!Array.isArray(entries) || entries.length === 0) {
    return 0;
  }

  let saleTotal = 0;
  let collectionTotal = 0;
  let returnTotal = 0;

  for (const entry of entries) {
    if (!entry) continue;
    const amount = typeof entry.amount === 'number' && !Number.isNaN(entry.amount)
      ? entry.amount
      : 0;

    if (entry.type === 'SALE') {
      saleTotal += amount;
    } else if (entry.type === 'COLLECTION') {
      collectionTotal += Math.abs(amount);
    } else if (entry.type === 'RETURN') {
      returnTotal += Math.abs(amount);
    }
  }

  const exposure = saleTotal - collectionTotal - returnTotal;
  return exposure < 0 ? 0 : exposure;
}
