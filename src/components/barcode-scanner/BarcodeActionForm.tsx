"use client"

import React from "react"
import { ArrowDownToLine, ArrowUpFromLine, MessageSquare, ChevronDown, ChevronUp, MapPin } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import BarcodeSerialSection from "./BarcodeSerialSection"

interface BarcodeActionFormProps {
  scanResult: string
  scannedItem: any
  folderName: string
  actionType: 'add' | 'subtract'
  setActionType: React.Dispatch<React.SetStateAction<'add' | 'subtract'>> | ((type: 'add' | 'subtract') => void)
  actionQty: number | ""
  setActionQty: React.Dispatch<React.SetStateAction<number | "">> | ((qty: number | "") => void)
  availableSerials: any[]
  selectedSerialsToSubtract: string[]
  serialsToAdd: string[]
  inputSerial: string
  setInputSerial: (v: string) => void
  isMemoOpen: boolean
  setIsMemoOpen: (v: boolean) => void
  memo: string
  setMemo: (v: string) => void
  isProcessing: boolean
  handleAddSerialTag: () => void
  handleRemoveSerialTag: (idx: number) => void
  handleToggleSubtractSerial: (id: string) => void
  handleActionSubmit: (e: React.FormEvent) => void
  resetState: () => void
}

export default function BarcodeActionForm({
  scanResult,
  scannedItem,
  folderName,
  actionType,
  setActionType,
  actionQty,
  setActionQty,
  availableSerials,
  selectedSerialsToSubtract,
  serialsToAdd,
  inputSerial,
  setInputSerial,
  isMemoOpen,
  setIsMemoOpen,
  memo,
  setMemo,
  isProcessing,
  handleAddSerialTag,
  handleRemoveSerialTag,
  handleToggleSubtractSerial,
  handleActionSubmit,
  resetState,
}: BarcodeActionFormProps) {
  const { t } = useLanguage()

  return (
    <form onSubmit={handleActionSubmit} className="w-full flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-4">
      {/* Item Info Card */}
      <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-2xl p-5 border border-neutral-200 dark:border-neutral-700">
        <div className="text-xs font-mono text-neutral-500 mb-1">{scanResult}</div>
        <h4 className="text-xl font-bold text-neutral-900 dark:text-white mb-4 leading-tight">{scannedItem.item_name}</h4>
        
        <div className="flex flex-col gap-3">
          <div className="flex justify-between items-center bg-white dark:bg-neutral-900 p-3 rounded-xl border border-neutral-100 dark:border-neutral-800">
            <div className="flex items-center gap-2 text-neutral-500">
              <MapPin className="w-4 h-4" />
              <span className="text-sm font-medium">{t('보관 위치')}</span>
            </div>
            <span className="font-semibold text-neutral-900 dark:text-white">{folderName}</span>
          </div>
          
          <div className="flex justify-between items-center bg-white dark:bg-neutral-900 p-3 rounded-xl border border-neutral-100 dark:border-neutral-800">
            <span className="text-sm font-medium text-neutral-500 ml-1">{t('현재 창고 재고')}</span>
            <span className="font-bold text-xl text-blue-600 dark:text-blue-400">
              {scannedItem.quantity} <span className="text-sm font-normal text-neutral-500">{scannedItem.unit}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Action Tabs */}
      <div className="flex p-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl">
        <button
          type="button"
          onClick={() => { setActionType('add'); setActionQty(serialsToAdd.length); }}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all ${
            actionType === 'add' 
              ? 'bg-white dark:bg-neutral-700 text-blue-600 shadow-sm' 
              : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
        >
          <ArrowDownToLine className="w-4 h-4" /> {t('입고 (+)')}
        </button>
        <button
          type="button"
          onClick={() => { setActionType('subtract'); setActionQty(selectedSerialsToSubtract.length); }}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all ${
            actionType === 'subtract' 
              ? 'bg-white dark:bg-neutral-700 text-red-600 shadow-sm' 
              : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
        >
          <ArrowUpFromLine className="w-4 h-4" /> {t('출고 (-)')}
        </button>
      </div>

      {/* Serial Number Management Section */}
      <BarcodeSerialSection
        actionType={actionType}
        inputSerial={inputSerial}
        setInputSerial={setInputSerial}
        serialsToAdd={serialsToAdd}
        availableSerials={availableSerials}
        selectedSerialsToSubtract={selectedSerialsToSubtract}
        handleAddSerialTag={handleAddSerialTag}
        handleRemoveSerialTag={handleRemoveSerialTag}
        handleToggleSubtractSerial={handleToggleSubtractSerial}
      />

      {/* Quantity Output */}
      <div>
        <label htmlFor="barcodeactionform-input-1" className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-2">
          {actionType === 'add' ? '입고 수량 (자동 계산)' : '출고 수량 (자동 계산)'}
        </label>
        <input id="barcodeactionform-input-1" 
          type="number" 
          readOnly
          required
          value={actionQty}
          className="w-full p-4 border-2 border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 outline-none font-bold text-2xl text-center cursor-not-allowed"
        />
      </div>

      {/* Optional Memo Accordion */}
      <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setIsMemoOpen(!isMemoOpen)}
          className="w-full flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
        >
          <div className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
            <MessageSquare className="w-4 h-4" />
            <span className="text-sm font-medium">{t('메모 작성 (선택)')}</span>
          </div>
          {isMemoOpen ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
        </button>
        {isMemoOpen && (
          <div className="p-3 bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700 animate-in slide-in-from-top-2 duration-200">
            <input
              type="text"
              value={memo}
              onChange={e => setMemo(e.target.value)}
              placeholder={t('사유나 출고 대상을 적어주세요 (예: 영업팀 요청)')}
              className="w-full p-2.5 text-sm border border-neutral-200 dark:border-neutral-700 focus:border-blue-500 rounded-lg outline-none bg-transparent"
            />
          </div>
        )}
      </div>
      
      <div className="flex gap-2 mt-2">
        <button 
          type="button"
          onClick={resetState}
          className="w-1/3 py-4 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
        >
          {t('취소')}
        </button>
        <button 
          type="submit" 
          disabled={!actionQty || isProcessing}
          className={`flex-1 py-4 text-white font-bold rounded-xl transition-colors disabled:opacity-50 shadow-lg ${
            actionType === 'add' 
              ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20' 
              : 'bg-red-600 hover:bg-red-700 shadow-red-500/20'
          }`}
        >
          {actionType === 'add' ? '입고 처리하기' : '출고 처리하기'}
        </button>
      </div>
    </form>
  )
}
