"use client";

import React, { useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { StaffInvitePreviewResponse } from '@/hooks/hr/useStaffInvites';
import { AlertTriangle, Download, ArrowLeft, CheckCircle2 } from 'lucide-react';

interface StaffInvitePreviewProps {
  previewData: StaffInvitePreviewResponse;
  onBack: () => void;
  onCommit: () => Promise<void>;
  onDownloadErrors: () => void;
  isCommitting: boolean;
}

export function StaffInvitePreview({
  previewData,
  onBack,
  onCommit,
  onDownloadErrors,
  isCommitting,
}: StaffInvitePreviewProps) {
  const { t } = useLanguage();
  const { total, valid, invalid, ignoredColumns, rows } = previewData;
  const seat = previewData.seat as typeof previewData.seat & { allowed?: boolean; moduleAccess?: string[] };

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      if (!a.ok && b.ok) return -1;
      if (a.ok && !b.ok) return 1;
      return a.row - b.row;
    });
  }, [rows]);

  const isSeatExceeded = seat.remaining < 0 || seat.allowed === false;
  const hasErrors = invalid > 0;
  const canCommit = !hasErrors && !isSeatExceeded;

  const handleCommitClick = async () => {
    if (!canCommit || isCommitting) return;
    const msg = t("{count}명 초대를 만들고 {count}석을 예약합니다. 30일 안에 가입해야 합니다. 진행하시겠습니까?").replace(/{count}/g, String(valid));
    if (window.confirm(msg)) {
      await onCommit();
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-neutral-50 dark:bg-neutral-950 p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 font-semibold text-neutral-800 dark:text-neutral-200">
            <span>{t("전체")} <b className="text-blue-600">{total}</b></span>
            <span>{t("정상")} <b className="text-emerald-600">{valid}</b></span>
            <span>{t("오류")} <b className={hasErrors ? "text-rose-600" : "text-neutral-500"}>{invalid}</b></span>
          </div>
          <div className="text-neutral-500 dark:text-neutral-400">
            {t("정원 최대")} {seat.max} · {t("현재")} {seat.current} · {t("대기")} {seat.pending} ·{" "}
            {t("이번 추가")} {seat.adding || valid} → {t("남는 석")}{" "}
            <span className={isSeatExceeded ? "text-rose-600 font-bold" : "font-bold text-neutral-700 dark:text-neutral-300"}>
              {seat.remaining}
            </span>
          </div>
        </div>

        {Array.isArray(seat.moduleAccess) && seat.moduleAccess.length > 0 && (
          <div className="text-neutral-500 dark:text-neutral-400">
            {t("배정 모듈")}: {seat.moduleAccess.join(", ")}
          </div>
        )}

        {ignoredColumns && ignoredColumns.length > 0 && (
          <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{t("저장 안 함")}: {ignoredColumns.join(", ")} ({t("열 무시됨")})</span>
          </div>
        )}

        {isSeatExceeded && (
          <div className="text-rose-600 dark:text-rose-400 font-bold">
            {seat.allowed === false && seat.remaining >= 0
              ? t("모듈 좌석 한도를 초과했습니다. 추가 인원 구매가 필요합니다.")
              : t("정원이 부족합니다. 요금제 업그레이드가 필요합니다.")}
          </div>
        )}
      </div>

      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
        <div className="overflow-x-auto"><table className="w-full text-left border-collapse">
          <thead className="bg-neutral-100 dark:bg-neutral-800/60 sticky top-0 text-neutral-600 dark:text-neutral-300">
            <tr>
              <th className="p-2 border-b dark:border-neutral-700 w-12 text-center">{t("행")}</th>
              <th className="p-2 border-b dark:border-neutral-700">{t("이름")}</th>
              <th className="p-2 border-b dark:border-neutral-700 w-16">{t("직급")}</th>
              <th className="p-2 border-b dark:border-neutral-700">{t("부서")}</th>
              <th className="p-2 border-b dark:border-neutral-700 w-24">{t("입사일")}</th>
              <th className="p-2 border-b dark:border-neutral-700">{t("사번")}</th>
              <th className="p-2 border-b dark:border-neutral-700">{t("상태")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {sortedRows.map((r) => {
              const errText = r.errors?.map((e: { message: string }) => e.message).join(", ");
              return (
                <tr key={r.row} className={!r.ok ? "bg-rose-50/60 dark:bg-rose-950/20" : undefined}>
                  <td className="p-2 text-center text-neutral-400">{r.row}</td>
                  <td className="p-2 font-medium">{r.data?.name || "-"}</td>
                  <td className="p-2">{r.data?.rank || "사원"}</td>
                  <td className="p-2 text-neutral-500">{r.data?.department || "-"}</td>
                  <td className="p-2 text-neutral-500">{r.data?.join_date || "-"}</td>
                  <td className="p-2 text-neutral-500">{r.data?.employee_id || "-"}</td>
                  <td className="p-2">
                    {r.ok ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {t("정상")}
                      </span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        ✗ {errText}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </div>

      {hasErrors && (
        <p className="text-rose-600 dark:text-rose-400 text-xs">
          * {t("오류가 있는 행이 있으면 등록할 수 없습니다. 엑셀을 수정한 뒤 다시 올려주세요.")}
        </p>
      )}

      <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            disabled={isCommitting}
            className={[
              "px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg",
              "hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-1",
              "text-neutral-700 dark:text-neutral-300",
            ].join(" ")}
          >
            <ArrowLeft className="w-3.5 h-3.5" /> {t("다른 파일")}
          </button>
          {hasErrors && (
            <button
              type="button"
              onClick={onDownloadErrors}
              className={[
                "px-3 py-1.5 border border-rose-300 dark:border-rose-800 text-rose-700",
                "dark:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-1",
              ].join(" ")}
            >
              <Download className="w-3.5 h-3.5" /> {t("오류 행 엑셀 받기")}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleCommitClick}
          disabled={!canCommit || isCommitting}
          className={[
            "px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg",
            "transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-sm",
          ].join(" ")}
        >
          {isCommitting ? t("등록 처리 중...") : t("등록")}
        </button>
      </div>
    </div>
  );
}
