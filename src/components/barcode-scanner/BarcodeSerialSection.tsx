"use client"

import React from "react"
import { Tag } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface BarcodeSerialSectionProps {
  actionType: 'add' | 'subtract'
  inputSerial: string
  setInputSerial: (v: string) => void
  serialsToAdd: string[]
  availableSerials: any[]
  selectedSerialsToSubtract: string[]
  handleAddSerialTag: () => void
  handleRemoveSerialTag: (idx: number) => void
  handleToggleSubtractSerial: (id: string) => void
}

export default function BarcodeSerialSection({
  actionType,
  inputSerial,
  setInputSerial,
  serialsToAdd,
  availableSerials,
  selectedSerialsToSubtract,
  handleAddSerialTag,
  handleRemoveSerialTag,
  handleToggleSubtractSerial,
}: BarcodeSerialSectionProps) {
  const { t } = useLanguage()

  return (
    <div className="border border-neutral-200 dark:border-neutral-700 rounded-2xl p-4 flex flex-col gap-3">
      <h5 className="font-bold text-sm flex items-center gap-2 text-neutral-800 dark:text-white">
        <Tag className="w-4 h-4 text-blue-600" />
        {t('일련번호(Serial) 관리')}
      </h5>

      {actionType === 'add' ? (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={inputSerial}
              onChange={(e) => setInputSerial(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddSerialTag())}
              placeholder={t('시리얼 번호 스캔 또는 입력...')}
              className="flex-1 p-2.5 text-sm border border-neutral-200 dark:border-neutral-700 focus:border-blue-500 rounded-xl bg-transparent outline-none"
            />
            <button
              type="button"
              onClick={handleAddSerialTag}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm transition-colors"
            >
              {t('추가')}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 mt-1 max-h-[100px] overflow-y-auto">
            {serialsToAdd.length === 0 ? (
              <span className="text-xs text-neutral-400 p-1">{t('입고할 품목의 시리얼 번호들을 순차 입력해 주세요.')}</span>
            ) : (
              serialsToAdd.map((s, idx) => (
                <span key={s} className="bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 text-xs font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                  {s}
                  <button type="button" onClick={() => handleRemoveSerialTag(idx)} className="text-blue-400 hover:text-blue-600 font-extrabold text-sm ml-0.5">×</button>
                </span>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-neutral-500">{t('출고할 자재의 시리얼 번호를 선택해 주세요:')}</span>
          <div className="max-h-[150px] overflow-y-auto border border-neutral-100 dark:border-neutral-800 rounded-xl divide-y divide-neutral-100 dark:divide-neutral-800">
            {availableSerials.length === 0 ? (
              <div className="p-4 text-center text-xs text-neutral-400">{t('보관 중인 시리얼 번호가 없습니다.')}</div>
            ) : (
              availableSerials.map((s) => (
                <label key={s.id} className="flex items-center gap-3 p-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 cursor-pointer transition-colors text-sm">
                  <input
                    type="checkbox"
                    checked={selectedSerialsToSubtract.includes(s.id)}
                    onChange={() => handleToggleSubtractSerial(s.id)}
                    className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="font-mono font-medium text-neutral-700 dark:text-neutral-300">{s.serial_number}</span>
                </label>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
