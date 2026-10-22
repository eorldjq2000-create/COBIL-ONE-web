import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { Item } from '@/hooks/useItemTable'
import { IN_REASONS, OUT_REASONS, REASON_LABELS } from '@/lib/inventory/reasonCodes'
import LotInputRows from '../lots/LotInputRows'
import { lotFlagsFromDoc, validateLotRows, LotRow, newRow, buildLotsField, LotsField } from '../lots/lotInputRows.logic'

interface ItemTransactionModalProps {
  item: Item | null
  transactionType: 'IN' | 'OUT' | null
  quantity: string
  memo: string
  reasonCode?: string
  t: (key: string) => string
  onQuantityChange: (value: string) => void
  onMemoChange: (value: string) => void
  onReasonChange?: (value: string) => void
  onClose: () => void
  onSubmit: (item: Item, type: 'IN' | 'OUT', quantity: string, memo: string, reasonCode?: string, inboundLots?: LotsField) => void
}

export function ItemTransactionModal({
  item, transactionType, quantity, memo, reasonCode, t,
  onQuantityChange, onMemoChange, onReasonChange, onClose, onSubmit,
}: ItemTransactionModalProps) {
  const [unitMode, setUnitMode] = useState<'BASE' | 'PACK'>('BASE')
  const [lotRows, setLotRows] = useState<LotRow[]>([newRow('init')])
  const [unassigned, setUnassigned] = useState(false)

  useEffect(() => {
    setUnitMode('BASE')
    setLotRows([newRow('init')])
    setUnassigned(false)
  }, [item])

  if (!item || !transactionType || typeof document === 'undefined') return null

  const itemWithPack = item as Item & { pack_size?: number | null; pack_unit?: string | null }
  const hasPack = typeof itemWithPack.pack_size === 'number' && itemWithPack.pack_size >= 2 && Boolean(itemWithPack.pack_unit)
  const packUnitName = itemWithPack.pack_unit || '박스'
  const reasons = transactionType === 'IN' ? IN_REASONS : OUT_REASONS
  const finalQtyNum = unitMode === 'PACK' && hasPack ? (Number(quantity) || 0) * (itemWithPack.pack_size || 1) : Number(quantity) || 0
  const finalQtyStr = String(finalQtyNum)

  const lotFlags = transactionType === 'IN' ? lotFlagsFromDoc(item) : { tracked: false, isFood: false }
  const isLotTracked = lotFlags.tracked === true
  const lotValidation = isLotTracked
    ? validateLotRows(lotRows, finalQtyNum, { isFood: lotFlags.isFood, nowMs: Date.now(), mode: unassigned ? 'UNASSIGNED' : 'NORMAL' })
    : null
  const isSaveDisabled = isLotTracked && lotValidation ? !lotValidation.ok : false

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95 border border-neutral-200 dark:border-neutral-800">
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center">
          <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
            {transactionType === 'IN' ? '📥 입고 처리' : '📤 출고 처리'}
          </h3>
          <button onClick={onClose} aria-label={t('닫기')} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <Field label={t('자재명')}><div className="text-sm font-bold text-neutral-800 dark:text-neutral-250">{item.item_name}</div></Field>
          <Field label={t('수량 *')}>
            <div className="flex gap-1.5 items-center">
              <input
                type="number"
                placeholder={t('증감할 수량 입력')}
                value={quantity}
                onChange={(e) => onQuantityChange(e.target.value)}
                className="flex-1 p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
              />
              {hasPack && (
                <div className="inline-flex rounded-xl border border-neutral-300 dark:border-neutral-700 p-0.5 bg-neutral-100 dark:bg-neutral-800 text-xs">
                  <button type="button" onClick={() => setUnitMode('BASE')} className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors ${unitMode === 'BASE' ? 'bg-white dark:bg-neutral-950 text-blue-600 shadow-sm' : 'text-neutral-500'}`}>{t('낱개')}</button>
                  <button type="button" onClick={() => setUnitMode('PACK')} className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors ${unitMode === 'PACK' ? 'bg-white dark:bg-neutral-950 text-blue-600 shadow-sm' : 'text-neutral-500'}`}>{packUnitName}</button>
                </div>
              )}
            </div>
            {hasPack && unitMode === 'PACK' && (
              <div className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-1">
                = {finalQtyNum.toLocaleString()}{item.unit || t('개')}
              </div>
            )}
            {isLotTracked && (
              <LotInputRows
                inboundQty={finalQtyNum}
                isFood={lotFlags.isFood}
                rows={lotRows}
                unassigned={unassigned}
                rowErrors={lotValidation && !lotValidation.ok ? lotValidation.rowErrors : []}
                sumError={lotValidation && !lotValidation.ok ? lotValidation.sumError : undefined}
                onRowsChange={setLotRows}
                onUnassignedChange={setUnassigned}
              />
            )}
          </Field>
          <Field label={t('사유')}>
            <select
              value={reasonCode || ''}
              onChange={(e) => onReasonChange?.(e.target.value)}
              className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
            >
              <option value="">{t('선택 안 함')}</option>
              {reasons.map((code) => {
                let label = REASON_LABELS[code]
                switch (code) {
                  case 'RECEIPT': label = t('입고'); break
                  case 'SHIPMENT': label = t('출하'); break
                  case 'PRODUCTION': label = t('생산'); break
                  case 'RETURN': label = t('반품'); break
                  case 'DAMAGE': label = t('파손'); break
                  case 'LOSS': label = t('분실'); break
                  case 'AUDIT_DIFF': label = t('실사 차이'); break
                  case 'MANUAL_EDIT': label = t('직접 수정'); break
                  case 'OTHER': label = t('기타'); break
                }
                return <option key={code} value={code}>{label}</option>
              })}
            </select>
          </Field>
          <Field label={t('메모')}>
            <input
              type="text"
              placeholder={t('예: 입고처 납품, 테스트 출고 등')}
              value={memo}
              onChange={(e) => onMemoChange(e.target.value)}
              className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
            />
          </Field>
        </div>
        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold">{t('취소')}</button>
          <button
            disabled={isSaveDisabled}
            onClick={() => {
              const inboundLots = isLotTracked && lotValidation && lotValidation.ok ? buildLotsField(lotValidation) : undefined
              onSubmit(item, transactionType, finalQtyStr, memo, reasonCode, inboundLots)
              onClose()
            }}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold shadow-lg text-white ${isSaveDisabled ? 'bg-neutral-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {t('처리 완료')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-bold text-neutral-500 mb-1.5">{label}</label>
      {children}
    </div>
  )
}
