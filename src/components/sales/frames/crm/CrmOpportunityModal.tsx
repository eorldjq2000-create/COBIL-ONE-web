"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

interface CrmOpportunityModalProps {
  isOpen: boolean;
  onClose: () => void;
  oppForm: {
    opportunity_name: string;
    customer_name: string;
    expected_amount: number;
    expected_close_date: string;
    win_probability: number;
  };
  setOppForm: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
}

export function CrmOpportunityModal({
  isOpen,
  onClose,
  oppForm,
  setOppForm,
  onSubmit,
}: CrmOpportunityModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl">
        <h3 className="text-lg font-bold">{t("신규 영업 기회 등록")}</h3>
        <form onSubmit={onSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{t("영업 기회명")} *</label>
            <input
              required
              placeholder="예: 2026 하반기 설비 납품 프로젝트"
              value={oppForm.opportunity_name}
              onChange={(e) => setOppForm({ ...oppForm, opportunity_name: e.target.value })}
              className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t("고객사명")} *</label>
            <input
              required
              value={oppForm.customer_name}
              onChange={(e) => setOppForm({ ...oppForm, customer_name: e.target.value })}
              className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t("예상 수주 금액 (원)")}</label>
            <input
              type="number"
              value={oppForm.expected_amount}
              onChange={(e) => setOppForm({ ...oppForm, expected_amount: Number(e.target.value) })}
              className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border rounded dark:border-neutral-700"
            >
              {t("취소")}
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 text-white font-bold rounded"
            >
              {t("등록하기")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
