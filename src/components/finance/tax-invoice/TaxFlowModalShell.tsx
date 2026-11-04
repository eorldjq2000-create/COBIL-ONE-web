"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

interface Props {
  title: string;
  submitLabel: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children: React.ReactNode;
}

export const fieldClass =
  "w-full p-2 border rounded-lg text-sm bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700";

export default function TaxFlowModalShell({ title, submitLabel, busy, onClose, onSubmit, children }: Props) {
  const { t } = useLanguage();
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) onSubmit();
          }}
          className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4"
        >
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
            <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white">{title}</h3>
            <button type="button" onClick={onClose} aria-label={t("닫기")} className="p-1 text-neutral-400 hover:text-neutral-600">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="space-y-3 text-sm">{children}</div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-100 dark:bg-neutral-800">
              {t("취소")}
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white disabled:opacity-50">
              {busy ? t("처리 중...") : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
