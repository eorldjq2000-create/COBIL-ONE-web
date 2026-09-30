"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

interface CrmLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  leadForm: {
    company_name: string;
    contact_name: string;
    contact_phone: string;
    contact_email: string;
    interest_item: string;
    estimated_budget: number;
  };
  setLeadForm: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
}

export function CrmLeadModal({
  isOpen,
  onClose,
  leadForm,
  setLeadForm,
  onSubmit,
}: CrmLeadModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl">
        <h3 className="text-lg font-bold">{t("신규 리드 등록")}</h3>
        <form onSubmit={onSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{t("회사명")} *</label>
            <input
              required
              value={leadForm.company_name}
              onChange={(e) => setLeadForm({ ...leadForm, company_name: e.target.value })}
              className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t("담당자명")} *</label>
            <input
              required
              value={leadForm.contact_name}
              onChange={(e) => setLeadForm({ ...leadForm, contact_name: e.target.value })}
              className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t("연락처")}</label>
            <input
              value={leadForm.contact_phone}
              onChange={(e) => setLeadForm({ ...leadForm, contact_phone: e.target.value })}
              className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t("관심 품목")}</label>
            <input
              value={leadForm.interest_item}
              onChange={(e) => setLeadForm({ ...leadForm, interest_item: e.target.value })}
              className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t("예상 예산 (원)")}</label>
            <input
              type="number"
              value={leadForm.estimated_budget}
              onChange={(e) => setLeadForm({ ...leadForm, estimated_budget: Number(e.target.value) })}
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
