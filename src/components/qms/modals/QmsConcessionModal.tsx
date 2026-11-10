"use client";

import React, { useState, useRef } from "react";
import { X, CheckCircle, AlertTriangle, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2Mutate } from "@/lib/v2/client";
import ModalPortal from "@/components/common/ModalPortal";
import { toast } from "sonner";

interface QmsConcessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  inspection: Record<string, unknown> | null;
  onSuccess?: () => void;
}

export function QmsConcessionModal({ isOpen, onClose, inspection, onSuccess }: QmsConcessionModalProps) {
  const { t } = useLanguage();
  const [reason, setReason] = useState("");
  const [singleUserOverride, setSingleUserOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  if (!isOpen || !inspection) return null;

  const inspectionId = String(inspection.id || "");
  const inspNumber = String(inspection.document_no || inspection.inspection_number || inspectionId);
  const defectCount = Number(inspection.defect_count ?? 0);
  const lotNumber = String(inspection.lot_id || (inspection.lot as Record<string, unknown>)?.lot_number || "-");

  const handleSubmit = async (actionType: "APPROVE" | "REQUEST") => {
    if (!reason.trim()) {
      return setError(t("특채 사유를 작성해 주세요."));
    }
    if (actionType === "APPROVE" && reason.trim().length < 10) {
      return setError(t("특채 승인 사유는 10자 이상 300자 이하여야 합니다."));
    }
    if (actionType === "APPROVE" && singleUserOverride && !overrideReason.trim()) {
      return setError(t("1인 회사 본인 승인 예외 사유를 작성해 주세요."));
    }

    setSubmitting(true);
    setError(null);
    try {
      const fromStatus = (inspection.status as string) || "IN_PROGRESS";
      const path = `/api/v2/r/quality-inspections/${inspectionId}/transition`;
      const method = "POST";
      const body = JSON.stringify({ from: fromStatus, to: "CONCESSION" });
      const sig = JSON.stringify([method, path, body]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: crypto.randomUUID() };
      }
      await v2Mutate(path, {
        method,
        headers: { "Idempotency-Key": idemRef.current.key },
        body,
      });
      idemRef.current = null;

      toast.success(t("특채 승인이 완료되었습니다."));
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("특채 처리 중 오류 발생"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl w-full max-w-lg shadow-2xl text-xs flex flex-col">
        <div className="flex justify-between items-center px-6 py-4 border-b border-neutral-100 dark:border-neutral-700">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-500" />
            <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-100">
              {t("특채(조건부 합격) 심사 및 승인")}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-full">
            <X className="w-5 h-5 text-neutral-500" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="p-3 bg-neutral-50 dark:bg-neutral-900/50 rounded-xl space-y-1">
            <div className="font-semibold text-neutral-700 dark:text-neutral-200">
              {t("검사 번호")}: <span className="font-mono text-indigo-600">{inspNumber}</span>
            </div>
            <div className="text-neutral-500">
              {t("원 판정")}: <span className="text-rose-600 font-bold">{t("불합격 (FAIL)")}</span> · {t("불량 시료")} {defectCount}{t("개")} · LOT {lotNumber}
            </div>
          </div>

          <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">{t("특채 승인 안내")}</p>
              <p className="text-[11px] mt-0.5 text-amber-700 dark:text-amber-400">
                {t("승인 시 해당 LOT의 보류가 해제되고 '특채' 상태가 부여됩니다. 원본 불합격 판정 및 이력은 변경 없이 보존됩니다.")}
              </p>
            </div>
          </div>

          {error && <div className="p-3 bg-rose-50 text-rose-600 rounded-lg">{error}</div>}

          <div>
            <label className="block font-semibold mb-1 text-neutral-700 dark:text-neutral-200">
              {t("특채 사유 *")} ({t("10~300자")})
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("예: 조립 공차 분석 결과 기능상 이상이 없음을 확인하여 현장 사용 승인함")}
              className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600"
            />
          </div>

          <div className="border border-neutral-200 dark:border-neutral-700 rounded-lg p-3 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={singleUserOverride}
                onChange={(e) => setSingleUserOverride(e.target.checked)}
                className="rounded text-amber-600 focus:ring-0"
              />
              <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                {t("1인 회사 검사자 본인 승인 예외 적용")}
              </span>
            </label>
            {singleUserOverride && (
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder={t("본인 승인 예외 사유 입력 (예: 1인 기업으로 단독 운영)")}
                className="w-full px-2.5 py-1.5 border rounded dark:bg-neutral-700 dark:border-neutral-600 text-xs"
              />
            )}
          </div>
        </div>

        <div className="px-6 py-3 border-t border-neutral-100 dark:border-neutral-700 flex justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSubmit("REQUEST")}
            disabled={submitting}
            className="px-3 py-2 bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-200 rounded-lg font-semibold"
          >
            {t("승인자에게 요청 전달")}
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg font-semibold text-neutral-600 dark:text-neutral-300">
              {t("취소")}
            </button>
            <button
              type="button"
              onClick={() => handleSubmit("APPROVE")}
              disabled={submitting}
              className="flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold shadow-sm disabled:opacity-50"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              {submitting ? t("처리 중...") : t("특채 승인 확정")}
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
