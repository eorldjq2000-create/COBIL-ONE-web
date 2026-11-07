import type { RoundingMode } from '@/server/finance/tax';
import { decimalUnits, positiveKrw, reject, remainingAmount, snapshotKrw } from './calc';

export interface AllocationItem {
  id: string;
  party_id: string;
  account_id: string;
  branch_id: string | null;
  ledger_side: 'AR' | 'AP';
  transaction_currency: string;
  original_amount_krw: string;
  original_amount_foreign: string | null;
  exchange_rate: string | null;
  allocated_krw: string;
  allocated_foreign: string;
  status: string;
  fx_rounding?: RoundingMode;
}

export function calculateAllocation(
  debit: AllocationItem, credit: AllocationItem, amount: string,
  foreign?: string, rounding: RoundingMode = 'ROUND',
) {
  // src/services/finance/ledgerAllocation.ts:93-124의 거래처·계정·부호·누적잔액 검증.
  for (const field of ['party_id', 'account_id', 'branch_id', 'ledger_side',
    'transaction_currency', 'exchange_rate', 'fx_rounding'] as const) {
    if (debit[field] !== credit[field]) reject('ALLOCATION_MISMATCH', '반제 쌍의 거래처·계정·지점·통화·환율이 일치해야 합니다');
  }
  if (debit.id === credit.id || BigInt(debit.original_amount_krw) <= BigInt(0) || BigInt(credit.original_amount_krw) >= BigInt(0)) {
    reject('SIGN_MISMATCH', '차변은 양수, 대변은 음수인 서로 다른 항목이어야 합니다');
  }
  if ([debit.status, credit.status].some(status => !['OPEN', 'PARTIALLY_SETTLED'].includes(status))) {
    reject('FINALIZED', '정산 완료되거나 취소된 미결 항목은 변경할 수 없습니다');
  }
  const amountKrw = positiveKrw(amount);
  let amountForeign = BigInt(0);
  if (debit.transaction_currency === 'KRW') {
    if (foreign !== undefined) reject('INVALID_FOREIGN_AMOUNT', '원화 반제에는 외화 금액을 지정할 수 없습니다');
  } else {
    if (!foreign || !debit.exchange_rate || !debit.original_amount_foreign || !credit.original_amount_foreign) {
      reject('FX_SNAPSHOT_REQUIRED', '외화 반제에는 외화 금액과 환율 스냅숏이 필요합니다');
    }
    amountForeign = decimalUnits(foreign);
    if (snapshotKrw(foreign, debit.exchange_rate, rounding) !== amountKrw) {
      reject('FX_AMOUNT_MISMATCH', '반제 외화 환산액과 원화 금액이 일치하지 않습니다');
    }
  }
  const updates = [debit, credit].map(item => {
    const allocatedKrw = BigInt(item.allocated_krw) + amountKrw;
    const remainingKrw = remainingAmount(BigInt(item.original_amount_krw), allocatedKrw);
    const allocatedForeign = decimalUnitsOrZero(item.allocated_foreign) + amountForeign;
    if (item.original_amount_foreign) {
      const remainingForeign = decimalUnits(item.original_amount_foreign) - allocatedForeign;
      if (remainingForeign < BigInt(0) || (remainingKrw === BigInt(0)) !== (remainingForeign === BigInt(0))) {
        reject('OVER_ALLOCATION', '외화 잔액을 초과하거나 원화와 외화 정산 상태가 다릅니다');
      }
    }
    return { allocatedKrw, allocatedForeign, status: remainingKrw === BigInt(0) ? 'SETTLED' : 'PARTIALLY_SETTLED' };
  });
  return { amountKrw, amountForeign, debit: updates[0], credit: updates[1] };
}

export function decimalUnitsOrZero(value: string): bigint {
  return /^0(?:\.0{1,4})?$/.test(value) ? BigInt(0) : decimalUnits(value);
}
