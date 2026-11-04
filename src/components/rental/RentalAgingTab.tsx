import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { calculateRentalAging } from '@/lib/rental/rentalCalculations';
import type { ContractType } from '@/lib/rental/types';
import { formatNumber } from './RentalNumberFormat';
import { CalendarClock, ShieldAlert, CheckCircle2 } from 'lucide-react';

export function RentalAgingTab() {
  const { t } = useLanguage();
  const [billingDate, setBillingDate] = useState('2025-01-15');
  const [contractType, setContractType] = useState<ContractType>('PeriodicRent');
  const [demandDate, setDemandDate] = useState('');

  const aging = calculateRentalAging(billingDate, contractType, demandDate || undefined);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-5">
      <div className="flex items-center gap-3">
        <CalendarClock className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
        <div>
          <h2 className="text-base font-bold text-gray-900 dark:text-white">
            {t('단기·정기 대여 소멸시효 계산기 (민법 제163/164조)')}
          </h2>
          <p className="text-xs text-gray-500">
            {t('계약 유형별 법정 소멸시효(1년/3년/5년) 및 최고 후 180일 재판상 청구 기한을 실시간 검증합니다.')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="text-gray-500 font-medium">{t('청구 발생일')}</label>
          <input
            type="date"
            className="w-full border p-2 rounded-lg bg-transparent mt-1 dark:border-neutral-700"
            value={billingDate}
            onChange={(e) => setBillingDate(e.target.value)}
          />
        </div>

        <div>
          <label className="text-gray-500 font-medium">{t('대여 계약유형')}</label>
          <select
            className="w-full border p-2 rounded-lg bg-transparent text-gray-900 dark:text-white mt-1 dark:border-neutral-700"
            value={contractType}
            onChange={(e) => setContractType(e.target.value as ContractType)}
          >
            <option value="SimpleRent">{t('단기대여 (1년 시효, 민법 제164조)')}</option>
            <option value="PeriodicRent">{t('정기대여 (3년 시효, 민법 제163조)')}</option>
            <option value="FinancialLease">{t('금융리스 (5년 상사시효, 상법 제64조)')}</option>
          </select>
        </div>

        <div>
          <label className="text-gray-500 font-medium">{t('최고(催告) 송달일 (선택)')}</label>
          <input
            type="date"
            className="w-full border p-2 rounded-lg bg-transparent mt-1 dark:border-neutral-700"
            value={demandDate}
            onChange={(e) => setDemandDate(e.target.value)}
          />
        </div>
      </div>

      <div className="p-4 bg-neutral-50 dark:bg-neutral-850 rounded-xl space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <p className="text-gray-500">{t('소멸시효 상태')}</p>
            <div className="flex items-center gap-2">
              {aging.isExpired ? (
                <span className="flex items-center gap-1.5 font-bold text-red-600 dark:text-red-400">
                  <ShieldAlert className="w-4 h-4" />
                  <span>{t('소멸시효 경과 (채권 소멸 위험)')}</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 font-bold text-green-600 dark:text-green-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('정상 (시효 유효)')}</span>
                </span>
              )}
            </div>
          </div>

          <div className="text-right">
            <span className="text-gray-400 text-[11px]">{t('경과일 / 법정시효')}</span>
            <p className="font-bold text-gray-900 dark:text-white text-sm">
              <span className="text-indigo-600">{formatNumber(aging.ageDays)}{t('일')}</span> / {formatNumber(aging.expirationLimit)}{t('일')}
            </p>
          </div>
        </div>

        {aging.demandRemainingDays !== null && (
          <div className="border-t border-gray-200 dark:border-neutral-700 pt-3 space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-gray-600 dark:text-gray-300 font-medium">
                {t('최고 후 재판상 청구 잔여 기한 (180일)')}
              </span>
              <span className="font-bold text-red-600 dark:text-red-400">
                {formatNumber(aging.demandRemainingDays)}{t('일 남음')}
              </span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-neutral-700 rounded-full h-2">
              <div
                className="bg-indigo-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${aging.demandProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
