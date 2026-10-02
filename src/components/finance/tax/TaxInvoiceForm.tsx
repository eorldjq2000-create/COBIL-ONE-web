"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface TaxInvoiceFormProps {
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
  invoiceType: "매출" | "매입";
  setInvoiceType: (type: "매출" | "매입") => void;
  client: string;
  setClient: (val: string) => void;
  supplyAmount: number | "";
  setSupplyAmount: (val: number | "") => void;
  isSubmitting: boolean;
}

export default function TaxInvoiceForm({
  onSubmit,
  onCancel,
  invoiceType,
  setInvoiceType,
  client,
  setClient,
  supplyAmount,
  setSupplyAmount,
  isSubmitting,
}: TaxInvoiceFormProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="taxinvoiceform-setinvoicetype-classname-setinvoicetype-classname-1" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('구분')}</label>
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
        <label htmlFor="taxinvoiceform-setinvoicetype-classname-setinvoicetype-classname-1" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('거래처명')}</label>
        <input id="taxinvoiceform-setinvoicetype-classname-setinvoicetype-classname-1"
          type="text"
          required
          value={client}
          onChange={(e) => setClient(e.target.value)}
          placeholder={t('거래처 회사명 입력')}
          className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div>
        <label htmlFor="taxinvoiceform-input-2" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('공급가액 (원)')}</label>
        <input id="taxinvoiceform-input-2"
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
            {t('부가세(10%)')}: {formatCurrency(Math.round(Number(supplyAmount) * 0.1))} / {t('합계')}: {formatCurrency(Math.round(Number(supplyAmount) * 1.1))}
          </p>
        )}
      </div>

      <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300">
        💡 {t('대장 기록용 등록입니다. 국세청 전송은 홈택스에서 직접 진행해야 합니다.')}
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 rounded-xl hover:bg-neutral-200"
        >
          {t('취소')}
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow disabled:opacity-50"
        >
          {isSubmitting ? t('등록 중...') : t('세금계산서 등록(대장 기록 — 국세청 전송은 홈택스에서)')}
        </button>
      </div>
    </form>
  );
}
