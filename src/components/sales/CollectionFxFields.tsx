"use client";

import React from 'react';
import { FX_CURRENCIES, computeKrwAmount } from './fxCollection.logic';

interface CollectionFxFieldsProps {
  colForm: any;
  setColForm: React.Dispatch<React.SetStateAction<any>>;
  t: (key: string) => string;
}

export default function CollectionFxFields({
  colForm,
  setColForm,
  t,
}: CollectionFxFieldsProps) {
  const isFx = Boolean(colForm?.is_fx);
  const currency = colForm?.currency || 'USD';

  const fetchRate = async (curr: string) => {
    try {
      const res = await fetch(`/api/finance/currency/snapshot?currency=${encodeURIComponent(curr)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && data?.snapshot?.rate != null) {
        setColForm((prev: any) => ({
          ...prev,
          settlement_rate: String(data.snapshot.rate),
        }));
      }
    } catch {
      // 조회 실패 시 비워 두고 조용히 넘어감
    }
  };

  const handleToggle = (checked: boolean) => {
    const nextCurr = colForm?.currency || 'USD';
    setColForm((prev: any) => ({
      ...prev,
      is_fx: checked,
      currency: nextCurr,
    }));
    if (checked) {
      void fetchRate(nextCurr);
    }
  };

  const handleCurrencyChange = (newCurr: string) => {
    setColForm((prev: any) => ({
      ...prev,
      currency: newCurr,
    }));
    void fetchRate(newCurr);
  };

  const krwAmount = isFx
    ? computeKrwAmount(currency, Number(colForm?.foreign_amount), Number(colForm?.settlement_rate))
    : null;

  const krwDisplay = krwAmount != null
    ? String(krwAmount).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    : '-';

  const isJpy = currency === 'JPY';

  return (
    <div className="space-y-3 pt-2 pb-1 border-t border-gray-100 dark:border-neutral-800">
      <div className="flex items-center gap-2">
        <input
          id="collection-fx-toggle"
          type="checkbox"
          checked={isFx}
          onChange={(e) => handleToggle(e.target.checked)}
          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-700 dark:bg-neutral-800"
        />
        <label
          htmlFor="collection-fx-toggle"
          className="text-xs font-bold text-gray-700 dark:text-gray-300 cursor-pointer"
        >
          {t('collection.fx.toggle') || '외화 수금'}
        </label>
      </div>

      {isFx && (
        <div className="space-y-3 pl-3 border-l-2 border-blue-500 dark:border-blue-400">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="collection-fx-currency" className="text-xs font-bold text-gray-700 dark:text-gray-300">
                {t('통화') || '통화'}
              </label>
              <select
                id="collection-fx-currency"
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-blue-500 dark:text-white"
              >
                {FX_CURRENCIES.map((curr) => (
                  <option key={curr} value={curr}>
                    {curr}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="collection-fx-foreign-amount" className="text-xs font-bold text-gray-700 dark:text-gray-300">
                {t('collection.fx.foreignAmount') || '외화 금액'}<span className="text-red-500">*</span>
              </label>
              <input
                id="collection-fx-foreign-amount"
                type="number"
                step="any"
                min="0"
                value={colForm?.foreign_amount ?? ''}
                onChange={(e) => setColForm((prev: any) => ({ ...prev, foreign_amount: e.target.value }))}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-blue-500 dark:text-white"
                required={isFx}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="collection-fx-booking-rate" className="text-xs font-bold text-gray-700 dark:text-gray-300">
                {t('collection.fx.bookingRate') || '발생 환율'}
                {isJpy && (
                  <span className="text-gray-500 dark:text-gray-400 font-normal">
                    {' ('}{t('collection.fx.per100Yen') || '100엔당'}{')'}
                  </span>
                )}
                <span className="text-red-500">*</span>
              </label>
              <input
                id="collection-fx-booking-rate"
                type="number"
                step="any"
                min="0"
                value={colForm?.booking_rate ?? ''}
                onChange={(e) => setColForm((prev: any) => ({ ...prev, booking_rate: e.target.value }))}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-blue-500 dark:text-white"
                required={isFx}
              />
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                {t('collection.fx.bookingHint') || '매출을 잡을 때의 환율(직접 입력)'}
              </p>
            </div>

            <div className="space-y-1">
              <label htmlFor="collection-fx-settlement-rate" className="text-xs font-bold text-gray-700 dark:text-gray-300">
                {t('collection.fx.settlementRate') || '정산 환율'}
                {isJpy && (
                  <span className="text-gray-500 dark:text-gray-400 font-normal">
                    {' ('}{t('collection.fx.per100Yen') || '100엔당'}{')'}
                  </span>
                )}
                <span className="text-red-500">*</span>
              </label>
              <input
                id="collection-fx-settlement-rate"
                type="number"
                step="any"
                min="0"
                value={colForm?.settlement_rate ?? ''}
                onChange={(e) => setColForm((prev: any) => ({ ...prev, settlement_rate: e.target.value }))}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-blue-500 dark:text-white"
                required={isFx}
              />
            </div>
          </div>

          <div className="bg-gray-50 dark:bg-neutral-800/60 p-2 rounded-lg text-xs flex items-center justify-between">
            <span className="text-gray-600 dark:text-gray-400 font-medium">
              {t('collection.fx.krwPreview') || '원화 환산'}
            </span>
            <span className="font-bold text-blue-600 dark:text-blue-400">
              {krwDisplay} {t('원') || '원'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
