'use client'

import React from 'react'

interface ExtraSeatsInputProps {
  moduleId: string
  count: number
  onChange: (count: number) => void
  included: number
  bonus: number
  used: number
  unitPrice: number
  formatCurrency: (value: number) => string
  t: (key: string) => string
}

const STEPPER_BTN_CLASS = [
  'min-w-[44px] min-h-[44px] flex items-center justify-center',
  'text-lg font-bold text-neutral-600 dark:text-neutral-300',
  'hover:bg-neutral-100 dark:hover:bg-neutral-800',
  'disabled:opacity-30 disabled:cursor-not-allowed transition-colors',
].join(' ')

export function ExtraSeatsInput({
  moduleId: _moduleId,
  count,
  onChange,
  included,
  bonus,
  used,
  unitPrice,
  formatCurrency,
  t,
}: ExtraSeatsInputProps) {
  if (unitPrice <= 0) return null

  const minSeats = Math.max(0, used - included - bonus)
  const maxSeats = 500
  const capacity = included + count + bonus
  const subtotal = count * unitPrice
  const isShort = used > capacity

  return (
    <div
      className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
        <span>{t('포함')}</span>
        <span>{included}</span>
        <span>{t('명')}</span>
        <span>·</span>
        <span>{t('구매')}</span>
        <span>{count}</span>
        <span>{t('명')}</span>
        {bonus > 0 && (
          <>
            <span>·</span>
            <span>{t('보너스')}</span>
            <span>{bonus}</span>
            <span>{t('명')}</span>
          </>
        )}
        <span>→</span>
        <span className="font-bold text-neutral-900 dark:text-neutral-100">
          <span>{t('정원')}</span>
          <span> </span>
          <span>{capacity}</span>
          <span>{t('명')}</span>
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{t('추가 인원')}</span>
          <div className="flex items-center border border-neutral-300 dark:border-neutral-700 rounded-lg overflow-hidden bg-white dark:bg-neutral-900">
            <button
              type="button"
              onClick={() => onChange(Math.max(minSeats, count - 1))}
              disabled={count <= minSeats}
              aria-label={t('인원 감소')}
              className={STEPPER_BTN_CLASS}
            >
              −
            </button>
            <span className="w-12 text-center text-sm font-bold font-mono">
              {count}
            </span>
            <button
              type="button"
              onClick={() => onChange(Math.min(maxSeats, count + 1))}
              disabled={count >= maxSeats}
              aria-label={t('인원 증가')}
              className={STEPPER_BTN_CLASS}
            >
              +
            </button>
          </div>
          <span className="text-sm text-neutral-500">{t('명')}</span>
        </div>

        <div className="text-right text-xs text-neutral-500">
          <span>{t('1명당')}</span>
          <span> </span>
          <span>{formatCurrency(unitPrice)}</span>
          {count > 0 && (
            <span className="font-bold text-blue-600 dark:text-blue-400 ml-2 text-sm">
              <span>→ </span>
              <span>{formatCurrency(subtotal)}</span>
            </span>
          )}
        </div>
      </div>

      {isShort && (
        <div className={[
          'p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/20',
          'border border-amber-200 dark:border-amber-800',
          'text-xs text-amber-700 dark:text-amber-300 font-medium',
        ].join(' ')}>
          <span>⚠️ </span>
          <span>{t('현재 배정')} </span>
          <span>{used}</span>
          <span>{t('명')} — </span>
          <span>{t('최소')} </span>
          <span>{minSeats}</span>
          <span>{t('명 필요')}</span>
        </div>
      )}

      <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
        {t('인원 변경은 이번 결제부터 적용되며 중도 환불은 되지 않습니다.')}
      </p>
    </div>
  )
}
