import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { calculateReturnSettlement } from '@/lib/rental/rentalCalculations';
import { formatCurrency } from './RentalNumberFormat';

interface Props {
  deposit: number;
  unpaidFees: number;
  damageCost: number;
  onUnpaidChange: (val: number) => void;
  onDamageChange: (val: number) => void;
}

export function RentalSettlementCard({
  deposit,
  unpaidFees,
  damageCost,
  onUnpaidChange,
  onDamageChange,
}: Props) {
  const { t } = useLanguage();
  const settlement = calculateReturnSettlement(deposit, unpaidFees, damageCost);

  return (
    <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg space-y-2 text-xs">
      <h4 className="font-semibold text-amber-900 dark:text-amber-200">
        {t('회수 정산 계산 (보증금 차감)')}
      </h4>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <span className="text-gray-500">{t('미납 대여료 (원)')}</span>
          <input
            type="number"
            min="0"
            value={unpaidFees}
            onChange={(e) => onUnpaidChange(Number(e.target.value))}
            className="w-full mt-0.5 border p-1 rounded bg-white dark:bg-neutral-900"
          />
        </div>
        <div>
          <span className="text-gray-500">{t('손망실 비용 (원)')}</span>
          <input
            type="number"
            min="0"
            value={damageCost}
            onChange={(e) => onDamageChange(Number(e.target.value))}
            className="w-full mt-0.5 border p-1 rounded bg-white dark:bg-neutral-900"
          />
        </div>
      </div>
      <div className="pt-2 border-t border-amber-200 dark:border-amber-800 flex justify-between font-medium">
        <span>{t('보증금 반환 예상액')}:</span>
        <span className="text-indigo-600 dark:text-indigo-400 font-bold">
          {formatCurrency(settlement.refundDeposit)}
        </span>
      </div>
    </div>
  );
}
