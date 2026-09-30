"use client";

import React from "react";
import { Activity } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface ManualShotModalProps {
  isOpen: boolean;
  onClose: () => void;
  equipments: any[];
  selectedEqId: string;
  setSelectedEqId: (id: string) => void;
  inputShots: string;
  setInputShots: (shots: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
}

export default function ManualShotModal({
  isOpen,
  onClose,
  equipments,
  selectedEqId,
  setSelectedEqId,
  inputShots,
  setInputShots,
  onSubmit,
  isSubmitting,
}: ManualShotModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 w-full max-w-md rounded-2xl p-6 shadow-xl space-y-4">
        <h3 className="font-bold text-base text-gray-900 dark:text-white flex items-center gap-2">
          <Activity className="w-5 h-5 text-purple-600" />
          {t("설비 타발수 수동 입력")}
        </h3>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="manualshotmodal-select-1" className="block text-xs font-bold text-gray-500 mb-1">
              {t("대상 설비 선택")}
            </label>
            <select id="manualshotmodal-select-1"
              value={selectedEqId}
              onChange={(e) => setSelectedEqId(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-sm font-medium text-gray-900 dark:text-white"
            >
              {equipments.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.name} ({eq.id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="manualshotmodal-input-2" className="block text-xs font-bold text-gray-500 mb-1">
              {t("누적시킬 타발수 (회)")}
            </label>
            <input id="manualshotmodal-input-2"
              type="number"
              min="1"
              value={inputShots}
              onChange={(e) => setInputShots(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-purple-600 dark:text-purple-400"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-gray-600 border border-gray-200 dark:border-neutral-800 rounded-xl hover:bg-gray-100 transition disabled:opacity-50"
            >
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-sm transition disabled:opacity-50"
            >
              {isSubmitting ? t("기록 중...") : t("타발수 기록")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
