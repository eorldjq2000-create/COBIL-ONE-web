"use client";

import React, { useState } from "react";
import { X, Check, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { formatKstDateTime, type DateLike } from "@/lib/kst";
import ModalPortal from "@/components/common/ModalPortal";

interface DlqItem {
  id: string;
  error_reason?: string;
  original_collection?: string;
  payload_data?: unknown;
  created_at?: DateLike;
}

interface DiffViewerModalProps {
  dlqItem: DlqItem;
  onClose: () => void;
  onResolved: () => void;
}

// 실패 대기열 항목 보기 + "해결 표시"만. 예전 강제 덮어쓰기·폐기는 서버에서 폐기됐다(SEC-DLQ).
export default function DiffViewerModal({ dlqItem, onClose, onResolved }: DiffViewerModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [isSaving, setIsSaving] = useState(false);
  const canResolve = appUser?.role === "master" || appUser?.rank === "대표";

  const handleResolve = async () => {
    setIsSaving(true);
    try {
      const res = await apiFetch("/api/system/dlq/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ dlqItemId: dlqItem.id }),
      });
      if (!res.ok) throw new Error(String(res.status));
      toast.success(t("해결로 표시했습니다"));
      onResolved();
    } catch {
      toast.error(t("처리하지 못했습니다"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-6 border-b border-gray-100 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-red-600 dark:text-red-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">{t("전송 실패 보관함 (DLQ)")}</h2>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 dark:hover:bg-neutral-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-gray-50 dark:bg-neutral-950 space-y-4">
          <p className="text-sm font-semibold text-yellow-800 dark:text-yellow-400 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            {t("오류 원인")}: {dlqItem.error_reason}
          </p>
          {dlqItem.created_at && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t("발생 시각")}: {formatKstDateTime(dlqItem.created_at)}
            </p>
          )}
          {dlqItem.original_collection && (
            <p className="text-sm text-gray-600 dark:text-gray-300">{dlqItem.original_collection}</p>
          )}
          <pre
            className={[
              "text-xs whitespace-pre-wrap break-all bg-white dark:bg-neutral-900",
              "p-4 rounded-xl border border-gray-200 dark:border-neutral-800 max-h-80 overflow-auto",
            ].join(" ")}
          >
            {JSON.stringify(dlqItem.payload_data ?? null, null, 2)}
          </pre>
        </div>

        {canResolve && (
          <div className="p-6 border-t border-gray-100 dark:border-neutral-800 flex justify-end bg-white dark:bg-neutral-900">
            <button
              onClick={handleResolve}
              disabled={isSaving}
              className="px-5 py-2.5 flex items-center gap-2 font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl"
            >
              <Check className="w-4 h-4" />
              {t("해결 표시")}
            </button>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
