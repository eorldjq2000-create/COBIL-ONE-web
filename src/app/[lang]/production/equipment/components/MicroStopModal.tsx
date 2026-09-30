"use client";

import React, { useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import ModalPortal from "@/components/common/ModalPortal";

interface MicroStopModalProps {
  isOpen: boolean;
  onClose: () => void;
  equipments: any[];
  selectedEqId: string;
  setSelectedEqId: (id: string) => void;
  onSuccess?: () => void;
}

const PRESET_SECONDS = [10, 30, 60, 120, 300];
const PRESET_REASONS = [
  "원자재 공급 지연",
  "센서 일시 오인식",
  "금형 이물질 감지",
  "부품 배출 슈트 걸림",
  "작업자 안전 빔 감지",
];

export default function MicroStopModal({
  isOpen,
  onClose,
  equipments,
  selectedEqId,
  setSelectedEqId,
  onSuccess,
}: MicroStopModalProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [lossSeconds, setLossSeconds] = useState("30");
  const [reason, setReason] = useState("원자재 공급 지연");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const seconds = Number(lossSeconds);
    if (!selectedEqId) {
      toast.error(t("대상 설비를 선택해 주세요."));
      return;
    }
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400) {
      toast.error(t("유효한 손실 시간(1~86400초)을 입력해 주세요."));
      return;
    }
    if (!reason.trim()) {
      toast.error(t("정지 사유를 입력해 주세요."));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiFetch("/api/production/micro-stop", {
        method: "POST",
        body: JSON.stringify({
          equipment_id: selectedEqId,
          loss_seconds: seconds,
          reason: reason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("미세 정지 기록에 실패했습니다."));
      }
      toast.success(t("설비 초미세 정지 기록이 저장되었습니다."));
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      toast.error(err.message || t("미세 정지 기록 중 오류가 발생했습니다."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 w-full max-w-md rounded-2xl p-6 shadow-xl space-y-4">
        <h3 className="font-bold text-base text-gray-900 dark:text-white flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-rose-500" />
          {t("설비 미세 정지(Micro-stop) 기록")}
        </h3>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="microstop-select-eq" className="block text-xs font-bold text-gray-500 mb-1">
              {t("대상 설비")}
            </label>
            <select
              id="microstop-select-eq"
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
            <label htmlFor="microstop-input-seconds" className="block text-xs font-bold text-gray-500 mb-1">
              {t("정지 손실 시간 (초)")}
            </label>
            <div className="relative">
              <input
                id="microstop-input-seconds"
                type="number"
                min="1"
                max="86400"
                step="1"
                value={lossSeconds}
                onChange={(e) => setLossSeconds(e.target.value)}
                className="w-full p-2.5 pr-8 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-sm font-medium text-gray-900 dark:text-white"
                placeholder="30"
              />
              <Clock className="w-4 h-4 text-gray-400 absolute right-3 top-3.5" />
            </div>
            <div className="flex gap-1.5 mt-2">
              {PRESET_SECONDS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setLossSeconds(String(sec))}
                  className="px-2 py-1 text-xs font-medium rounded-lg bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-gray-700 dark:text-gray-300"
                >
                  {sec}초
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="microstop-input-reason" className="block text-xs font-bold text-gray-500 mb-1">
              {t("정지 원인 사유 (최대 200자)")}
            </label>
            <input
              id="microstop-input-reason"
              type="text"
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-sm font-medium text-gray-900 dark:text-white"
              placeholder={t("원인 사유를 입력하세요")}
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {PRESET_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className="px-2 py-1 text-[11px] font-medium rounded-lg bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-gray-600 dark:text-gray-400"
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
            >
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors disabled:opacity-50"
            >
              {isSubmitting ? t("저장 중...") : t("정지 기록 저장")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
