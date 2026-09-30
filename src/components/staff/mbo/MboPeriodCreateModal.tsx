import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Loader2 } from "lucide-react";
import ModalPortal from '@/components/common/ModalPortal';

interface MboPeriodCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  periodName: string;
  setPeriodName: (val: string) => void;
  startDate: string;
  setStartDate: (val: string) => void;
  endDate: string;
  setEndDate: (val: string) => void;
  isCreating: boolean;
}

export default function MboPeriodCreateModal({
  isOpen,
  onClose,
  onSubmit,
  periodName,
  setPeriodName,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  isCreating,
}: MboPeriodCreateModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 w-full max-w-md space-y-4 shadow-xl">
        <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
          {t("새 MBO 평가기간 열기")}
        </h3>
        <p className="text-xs text-neutral-500">
          {t("평가기간을 신규 개설하면 전사 임직원 × 소속부서별 MBO 평가 항목이 즉시 생성됩니다.")}
        </p>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="mboperiodcreatemodal-input-1" className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
              {t("평가기간 명칭")}
            </label>
            <input id="mboperiodcreatemodal-input-1"
              type="text"
              required
              placeholder={t("예: 2026년 상반기 정기 MBO 평가")}
              value={periodName}
              onChange={(e) => setPeriodName(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="mboperiodcreatemodal-input-2" className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                {t("시작일")}
              </label>
              <input id="mboperiodcreatemodal-input-2"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="mboperiodcreatemodal-input-3" className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                {t("종료일")}
              </label>
              <input id="mboperiodcreatemodal-input-3"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
            >
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center gap-1.5"
            >
              {isCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t("열기 및 평가 일괄생성")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
