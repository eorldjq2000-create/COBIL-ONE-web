"use client";

import { CheckCircle2, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface Props {
  completedResult: Record<string, unknown>;
  inspectionId: string;
  onRequestConcession?: (inspId: string) => void;
}

export function QmsInspectionEntryResult({ completedResult, inspectionId, onRequestConcession }: Props) {
  const { t } = useLanguage();
  return (
    <div className="p-6 text-center space-y-3">
      {completedResult.judgment === "PASS" ? (
        <div className="text-emerald-600 dark:text-emerald-400 space-y-1">
          <CheckCircle2 className="w-12 h-12 mx-auto" />
          <h4 className="font-bold text-base">{t("품질 검사 합격 완료 (PASS)")}</h4>
          <p className="text-xs text-neutral-500">{t("해당 LOT이 정상 출고 가능 상태(RELEASED)로 전환되었습니다.")}</p>
        </div>
      ) : (
        <div className="text-rose-600 dark:text-rose-400 space-y-1">
          <AlertTriangle className="w-12 h-12 mx-auto" />
          <h4 className="font-bold text-base">{t("품질 검사 불합격 (FAIL)")}</h4>
          <p className="text-xs text-neutral-500">{t("해당 LOT이 보류(HELD) 처리되었으며 부적합 보고서 대상입니다.")}</p>
          {onRequestConcession && (
            <button
              onClick={() => onRequestConcession(inspectionId)}
              className="mt-3 px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold text-xs"
            >
              {t("특채(조건부 합격) 승인 요청")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
