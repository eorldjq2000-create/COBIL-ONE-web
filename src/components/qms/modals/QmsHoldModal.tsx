"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { useV2SelectOptions } from "./useQmsModalOptions";

interface QmsHoldModalProps {
  isOpen: boolean;
  onClose: () => void;
  holdForm: {
    lot_id: string;
    hold_qty: number;
    reason: string;
  };
  setHoldForm: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
}

export function QmsHoldModal({
  isOpen,
  onClose,
  holdForm,
  setHoldForm,
  onSubmit,
}: QmsHoldModalProps) {
  const { t } = useLanguage();
  const lots = useV2SelectOptions(isOpen, "/api/v2/r/inventory-lots?limit=100");

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-neutral-200 dark:border-neutral-700 space-y-4">
        <div className="flex items-center justify-between border-b pb-3 dark:border-neutral-700">
          <h3 className="font-bold text-base text-rose-600 dark:text-rose-400">
            {t("긴급 품질 LOT 보류 및 출고 잠금")}
          </h3>
          <button onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={onSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("격리 대상 LOT *")}
            </label>
            <select
              required
              value={holdForm.lot_id}
              onChange={(e) => setHoldForm((prev: any) => ({ ...prev, lot_id: e.target.value }))}
              className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700 font-mono"
            >
              <option value="">{lots.length ? t("LOT를 선택하세요") : t("등록된 LOT가 없습니다")}</option>
              {lots.map((l) => <option key={l.id} value={l.id}>{l.lot_no || l.id.slice(0, 8)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("보류 수량 (EA)")}
            </label>
            <input
              type="number"
              min="1"
              value={holdForm.hold_qty}
              onChange={(e) => setHoldForm((prev: any) => ({ ...prev, hold_qty: Number(e.target.value) }))}
              className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700 font-mono"
            />
          </div>
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("보류 및 격리 사유")}
            </label>
            <input
              type="text"
              required
              value={holdForm.reason}
              onChange={(e) => setHoldForm((prev: any) => ({ ...prev, reason: e.target.value }))}
              placeholder={t("품질 검사 불합격 긴급 격리")}
              className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
            >
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={!holdForm.lot_id?.trim()}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg shadow-sm disabled:opacity-50"
            >
              {!holdForm.lot_id?.trim() ? t("선택하세요") : t("LOT 보류 잠금")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
