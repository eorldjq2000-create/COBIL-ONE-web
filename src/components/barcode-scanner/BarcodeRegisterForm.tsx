"use client"

import React from "react"
import { useLanguage } from "@/contexts/LanguageContext"

interface BarcodeRegisterFormProps {
  scanResult: string
  newItemName: string
  setNewItemName: (v: string) => void
  newItemQty: number | ""
  setNewItemQty: React.Dispatch<React.SetStateAction<number | "">>
  isProcessing: boolean
  resetState: () => void
  handleRegisterSubmit: (e: React.FormEvent) => void
}

export default function BarcodeRegisterForm({
  scanResult,
  newItemName,
  setNewItemName,
  newItemQty,
  setNewItemQty,
  isProcessing,
  resetState,
  handleRegisterSubmit,
}: BarcodeRegisterFormProps) {
  const { t } = useLanguage()

  return (
    <form onSubmit={handleRegisterSubmit} className="w-full flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-4">
      <div className="text-center mb-2">
        <div className="bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 p-2 rounded-xl mb-3 font-mono font-bold tracking-wider inline-block">
          {scanResult}
        </div>
        <h4 className="text-xl font-bold text-neutral-900 dark:text-white">{t('새 자재 등록')}</h4>
        <p className="text-neutral-500 text-sm mt-1">
          {t('등록되지 않은 바코드입니다.')}
          <br />
          {t('새 자재로 추가할까요?')}
        </p>
      </div>

      <div>
        <label htmlFor="barcoderegisterform-input-1" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('자재명')}</label>
        <input id="barcoderegisterform-input-1"
          autoFocus
          type="text"
          required
          value={newItemName}
          onChange={(e) => setNewItemName(e.target.value)}
          placeholder={t('예) A4 용지 (1박스)')}
          className="w-full p-3 border border-neutral-300 dark:border-neutral-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl bg-transparent outline-none transition-all"
        />
      </div>

      <div>
        <label htmlFor="barcoderegisterform-input-2" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('초기 수량')}</label>
        <input id="barcoderegisterform-input-2"
          type="number"
          required
          min={1}
          value={newItemQty}
          onChange={(e) => setNewItemQty(e.target.value === "" ? "" : Number(e.target.value))}
          className="w-full p-3 border border-neutral-300 dark:border-neutral-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl bg-transparent outline-none transition-all font-bold"
        />
      </div>

      <div className="flex gap-2 mt-4">
        <button
          type="button"
          onClick={resetState}
          className="w-1/3 py-3.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
        >
          {t('취소')}
        </button>
        <button
          type="submit"
          disabled={!newItemName.trim() || isProcessing}
          className="flex-1 py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors"
        >
          {t('새 자재로 등록')}
        </button>
      </div>
    </form>
  )
}
