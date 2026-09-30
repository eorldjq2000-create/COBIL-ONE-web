"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

interface TreasuryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  flowType: "IN" | "OUT";
  setFlowType: (type: "IN" | "OUT") => void;
  amount: number | "";
  setAmount: (val: number | "") => void;
  category: string;
  setCategory: (val: string) => void;
  memo: string;
  setMemo: (val: string) => void;
  isSubmitting: boolean;
}

export default function TreasuryModal({
  isOpen,
  onClose,
  onSubmit,
  flowType,
  setFlowType,
  amount,
  setAmount,
  category,
  setCategory,
  memo,
  setMemo,
  isSubmitting,
}: TreasuryModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white">{t('신규 입출금 내역 등록')}</h3>
          <button 
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="treasurymodal-classname-classname-1" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('입출금 구분')}</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setFlowType("IN"); setCategory("매출 수금"); }}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  flowType === "IN" ? "bg-emerald-600 text-white shadow" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                }`}
              >
                + {t('입금 (수금)')}
              </button>
              <button
                type="button"
                onClick={() => { setFlowType("OUT"); setCategory("일반 지출"); }}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  flowType === "OUT" ? "bg-rose-600 text-white shadow" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                }`}
              >
                - {t('출금 (지출)')}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="treasurymodal-classname-classname-1" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('금액 (원)')}</label>
            <input id="treasurymodal-classname-classname-1"
              type="number"
              required
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))}
              placeholder={t('금액 입력')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
            />
          </div>

          <div>
            <label htmlFor="treasurymodal-input-2" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('분류')}</label>
            <input id="treasurymodal-input-2"
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder={t('예: 매출 수금, 임차료, 급여')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label htmlFor="treasurymodal-input-3" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('메모/적요')}</label>
            <input id="treasurymodal-input-3"
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder={t('거래처명 또는 메모 적요')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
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
              {isSubmitting ? t('저장 중...') : t('저장하기')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
