"use client"

import React from 'react'
import { ArrowRightLeft, Search, Package, AlertTriangle, FolderTree } from "lucide-react"
import { Branch, Product } from "@/hooks/useBranchTransfer"
import { useLanguage } from "@/contexts/LanguageContext";

interface TransferRequestFormProps {
  branches: Branch[]
  fromBranch: string
  setFromBranch: (v: string) => void
  toBranch: string
  setToBranch: (v: string) => void
  searchTerm: string
  setSearchTerm: (v: string) => void
  products: Product[]
  selectedProduct: Product | null
  setSelectedProduct: (p: Product | null) => void
  transferAmount: number
  setTransferAmount: (v: number) => void
  isSubmitting: boolean
  handleSearch: () => void
  executeTransfer: () => void
}

export default function TransferRequestForm({
  branches,
  fromBranch,
  setFromBranch,
  toBranch,
  setToBranch,
  searchTerm,
  setSearchTerm,
  products,
  selectedProduct,
  setSelectedProduct,
  transferAmount,
  setTransferAmount,
  isSubmitting,
  handleSearch,
  executeTransfer
}: TransferRequestFormProps) {
    const { t } = useLanguage();
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white dark:bg-neutral-900 p-6 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-800">
        {/* From */}
        <div className="space-y-2">
          <label htmlFor="transferrequestform-select-1" className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('출발 지점 (출고)')}</label>
          <select id="transferrequestform-select-1"
            value={fromBranch}
            onChange={(e) => setFromBranch(e.target.value)}
            className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
          >
            <option value="">{t('출발 지점을 선택하세요')}</option>
            {branches.map(b => (
              <option key={b.list_id} value={b.list_id} disabled={b.list_id === toBranch}>
                {b.list_name} {b.list_id === toBranch ? '(도착지로 선택됨)' : ''}
              </option>
            ))}
          </select>
        </div>

        {/* To */}
        <div className="space-y-2">
          <label htmlFor="transferrequestform-select-2" className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('도착 지점 (입고)')}</label>
          <select id="transferrequestform-select-2"
            value={toBranch}
            onChange={(e) => setToBranch(e.target.value)}
            className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
          >
            <option value="">{t('도착 지점을 선택하세요')}</option>
            {branches.map(b => (
              <option key={b.list_id} value={b.list_id} disabled={b.list_id === fromBranch}>
                {b.list_name} {b.list_id === fromBranch ? '(출발지로 선택됨)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {fromBranch && (
        <div className="bg-white dark:bg-neutral-900 p-6 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-800 space-y-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" />
              <input 
                type="text" 
                placeholder={t('이동할 상품명 또는 바코드 검색...')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="w-full pl-12 pr-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
              />
            </div>
            <button 
              onClick={handleSearch}
              className="px-6 py-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold rounded-xl hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-colors"
            >
              {t('검색')}</button>
          </div>

          {!selectedProduct ? (
            <div className="max-h-96 overflow-y-auto border border-neutral-100 dark:border-neutral-800 rounded-xl">
              {products.length === 0 ? (
                <div className="p-8 text-center text-neutral-500">
                  <Package className="w-12 h-12 mx-auto mb-3 opacity-20" />
                  <p>{t('상품이 없거나 검색 결과가 없습니다.')}</p>
                </div>
              ) : (
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {products.map(p => (
                    <li 
                      key={p.item_id}
                      onClick={() => p.quantity > 0 && setSelectedProduct(p)}
                      className={`p-4 flex items-center justify-between transition-colors ${
                        p.quantity > 0 
                          ? 'hover:bg-blue-50 dark:hover:bg-blue-900/20 cursor-pointer' 
                          : 'opacity-50 cursor-not-allowed bg-neutral-50 dark:bg-neutral-900'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-neutral-900 dark:text-white">{p.item_name}</p>
                        <p className="text-sm text-neutral-500 font-mono mt-0.5">{p.sku_code}</p>
                      </div>
                      <div className="text-right">
                        <span className={`font-bold ${p.quantity > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-500'}`}>
                          {p.quantity}{t('개')}</span>
                        {p.quantity === 0 && <p className="text-xs text-red-500 mt-1">{t('재고 없음')}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="p-6 bg-blue-50 dark:bg-blue-900/10 rounded-xl border border-blue-100 dark:border-blue-900">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h3 className="font-bold text-lg text-neutral-900 dark:text-white">{selectedProduct.item_name}</h3>
                  <p className="text-sm text-neutral-500 font-mono">{selectedProduct.sku_code}</p>
                </div>
                <button 
                  onClick={() => setSelectedProduct(null)}
                  className="text-sm text-blue-600 hover:underline"
                >
                  {t('다른 상품 선택')}</button>
              </div>

              <div className="flex flex-col md:flex-row gap-6 items-center">
                <div className="flex-1 w-full bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-center">
                  <p className="text-sm text-neutral-500 mb-1">{t('출발지 현재 재고')}</p>
                  <p className="text-2xl font-bold text-neutral-900 dark:text-white">{selectedProduct.quantity}{t('개')}</p>
                </div>
                
                <ArrowRightLeft className="w-6 h-6 text-neutral-400 hidden md:block" />

                <div className="flex-1 w-full space-y-2">
                  <label htmlFor="transferrequestform-input-3" className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('이동할 수량')}</label>
                  <input id="transferrequestform-input-3" 
                    type="number" 
                    min="1"
                    max={selectedProduct.quantity}
                    value={transferAmount || ''}
                    onChange={(e) => setTransferAmount(parseInt(e.target.value) || 0)}
                    className="w-full px-4 py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-center font-bold text-lg"
                  />
                  {transferAmount > selectedProduct.quantity && (
                    <p className="text-red-500 text-sm flex items-center gap-1 mt-1">
                      <AlertTriangle className="w-4 h-4" /> {t('이동 수량이 현재 재고보다 많습니다.')}</p>
                  )}
                </div>
              </div>

              <div className="mt-8 flex justify-end">
                <button
                  onClick={executeTransfer}
                  disabled={isSubmitting || transferAmount <= 0 || transferAmount > selectedProduct.quantity || !toBranch}
                  className="px-8 py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 transition-all flex items-center gap-2"
                >
                  {isSubmitting ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <FolderTree className="w-5 h-5" />
                  )}
                  {isSubmitting ? '처리 중...' : '재고 이동 실행'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
