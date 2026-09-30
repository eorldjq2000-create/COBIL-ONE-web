"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

interface QmsNcrModalProps {
  isOpen: boolean;
  onClose: () => void;
  ncrForm: {
    title: string;
    source: string;
    item_code: string;
    item_name: string;
    lot_number: string;
    affected_qty: number;
    defect_description: string;
  };
  setNcrForm: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
}

export function QmsNcrModal({
  isOpen,
  onClose,
  ncrForm,
  setNcrForm,
  onSubmit,
}: QmsNcrModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-neutral-200 dark:border-neutral-700 space-y-4">
        <div className="flex items-center justify-between border-b pb-3 dark:border-neutral-700">
          <h3 className="font-bold text-base text-neutral-800 dark:text-neutral-100">
            {t("신규 부적합 보고서 (NCR) 발행")}
          </h3>
          <button onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={onSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("부적합 제목 *")}
            </label>
            <input
              type="text"
              required
              value={ncrForm.title}
              onChange={(e) => setNcrForm((prev: any) => ({ ...prev, title: e.target.value }))}
              placeholder={t("외관 도장 불량 / 치수 공차 초과")}
              className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
                {t("품목 코드 *")}
              </label>
              <input
                type="text"
                required
                value={ncrForm.item_code}
                onChange={(e) => setNcrForm((prev: any) => ({ ...prev, item_code: e.target.value }))}
                placeholder="MAT-001"
                className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
              />
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
                {t("영향 LOT 번호")}
              </label>
              <input
                type="text"
                value={ncrForm.lot_number}
                onChange={(e) => setNcrForm((prev: any) => ({ ...prev, lot_number: e.target.value }))}
                placeholder="LOT-2026-001"
                className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
              />
            </div>
          </div>
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("영향 수량 (EA)")}
            </label>
            <input
              type="number"
              min="1"
              value={ncrForm.affected_qty}
              onChange={(e) => setNcrForm((prev: any) => ({ ...prev, affected_qty: Number(e.target.value) }))}
              className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700 font-mono"
            />
          </div>
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("결함 현상 및 상세 설명")}
            </label>
            <textarea
              value={ncrForm.defect_description}
              onChange={(e) => setNcrForm((prev: any) => ({ ...prev, defect_description: e.target.value }))}
              rows={2}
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
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg shadow-sm"
            >
              {t("NCR 발행")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
