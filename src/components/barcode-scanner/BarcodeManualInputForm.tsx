"use client"

import React from "react"
import { Keyboard } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface BarcodeManualInputFormProps {
  manualInput: string
  setManualInput: (v: string) => void
  handleManualSubmit: (e: React.FormEvent) => void
}

export default function BarcodeManualInputForm({
  manualInput,
  setManualInput,
  handleManualSubmit,
}: BarcodeManualInputFormProps) {
  const { t } = useLanguage()

  return (
    <form onSubmit={handleManualSubmit} className="w-full flex flex-col gap-4">
      <div className="text-center mb-4">
        <div className="mx-auto w-12 h-12 bg-neutral-100 dark:bg-neutral-800 rounded-full flex items-center justify-center mb-2">
          <Keyboard className="w-6 h-6 text-neutral-500" />
        </div>
        <h4 className="font-bold text-lg mb-1">{t('수동 번호 입력')}</h4>
        <p className="text-neutral-500 text-sm">{t('바코드/QR이 인식되지 않으면 번호를 직접 입력하세요.')}</p>
      </div>
      <input
        autoFocus
        type="text"
        value={manualInput}
        onChange={(e) => setManualInput(e.target.value)}
        placeholder={t('바코드 번호를 입력하세요')}
        className="w-full p-4 text-center font-mono text-lg border-2 border-neutral-300 dark:border-neutral-700 focus:border-blue-500 dark:focus:border-blue-500 rounded-xl bg-transparent outline-none transition-colors"
      />
      <button
        type="submit"
        disabled={!manualInput.trim()}
        className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors shadow-lg shadow-blue-500/20"
      >
        {t('자재 조회하기')}
      </button>
    </form>
  )
}
