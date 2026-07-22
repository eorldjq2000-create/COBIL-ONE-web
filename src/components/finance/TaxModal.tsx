"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface TaxModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  invoiceType: "매출" | "매입";
  setInvoiceType: (type: "매출" | "매입") => void;
  client: string;
  setClient: (val: string) => void;
  supplyAmount: number | "";
  setSupplyAmount: (val: number | "") => void;
  isSubmitting: boolean;
}

export default function TaxModal({
  isOpen,
  onClose,
  onSubmit,
  invoiceType,
  setInvoiceType,
  client,
  setClient,
  supplyAmount,
  setSupplyAmount,
  isSubmitting,
}: TaxModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white">{t('신규 세금계산서 발급')}</h3>
          <button 
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('구분')}</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInvoiceType("매출")}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  invoiceType === "매출" ? "bg-blue-600 text-white shadow" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                }`}
              >
                {t('매출 세금계산서')}
              </button>
              <button
                type="button"
                onClick={() => setInvoiceType("매입")}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  invoiceType === "매입" ? "bg-purple-600 text-white shadow" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                }`}
              >
                {t('매입 세금계산서')}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('거래처명')}</label>
            <input
              type="text"
              required
              value={client}
              onChange={(e) => setClient(e.target.value)}
              placeholder={t('거래처 회사명 입력')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('공급가액 (원)')}</label>
            <input
              type="number"
              required
              min={1}
              value={supplyAmount}
              onChange={(e) => setSupplyAmount(e.target.value === "" ? "" : Number(e.target.value))}
              placeholder={t('공급가액 입력')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
            />
            {supplyAmount && Number(supplyAmount) > 0 && (
              <p className="text-xs text-neutral-500 mt-1">
                {t('부가세(10%)')}: ₩{Math.round(Number(supplyAmount) * 0.1).toLocaleString()} / {t('합계')}: ₩{Math.round(Number(supplyAmount) * 1.1).toLocaleString()}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 rounded-xl hover:bg-neutral-200"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow disabled:opacity-50"
            >
              {isSubmitting ? t('발급 중...') : t('전자세금계산서 발급')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
