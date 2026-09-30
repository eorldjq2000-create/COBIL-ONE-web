"use client";

import React, { useState, useEffect, useCallback } from "react";
import { X, AlertCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { LEAVE_TYPES, isDeductibleLeaveType } from "@/lib/hr/leaveTypes";
import { useLeaveBalance, formatDaysAndHours } from "@/hooks/hr/useLeaveBalance";

interface HrLeaveFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
  leaveForm?: any;
  setLeaveForm?: React.Dispatch<React.SetStateAction<any>>;
}

export function HrLeaveFormModal({ isOpen, onClose, onSubmit }: HrLeaveFormModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const [leaveType, setLeaveType] = useState<string>("ANNUAL_DAY");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [requestedHours, setRequestedHours] = useState<number>(1);
  const [reason, setReason] = useState<string>("");
  const [dryRunLoading, setDryRunLoading] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<any>(null);
  const [dryRunError, setDryRunError] = useState<string | null>(null);

  const { balance } = useLeaveBalance(appUser?.uid || undefined);

  const isAnnualHour = leaveType === "ANNUAL_HOUR";
  const isHalfDay = leaveType === "HALF_AM" || leaveType === "HALF_PM";
  const isSingleDate = isAnnualHour || isHalfDay;
  const isDeductible = isDeductibleLeaveType(leaveType);

  const checkDryRun = useCallback(async () => {
    if (!startDate || (!isSingleDate && !endDate)) {
      setDryRunResult(null);
      setDryRunError(null);
      return;
    }
    const payload: any = {
      type: leaveType,
      start_date: startDate,
      end_date: isSingleDate ? startDate : endDate,
      reason: reason.trim(),
      dry_run: true,
      ...(isAnnualHour ? { leave_hours: requestedHours } : {}),
    };
    try {
      setDryRunLoading(true);
      setDryRunError(null);
      const res = await apiFetch("/api/hr/leave", { method: "POST", body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) {
        setDryRunError(data.error || t("신청 불가능한 조건입니다."));
        setDryRunResult(null);
      } else {
        setDryRunResult(data);
        setDryRunError(null);
      }
    } catch (err: any) {
      setDryRunError(err.message || t("유효성 검증 오류"));
      setDryRunResult(null);
    } finally { setDryRunLoading(false); }
  }, [apiFetch, leaveType, startDate, endDate, isSingleDate, isAnnualHour, requestedHours, reason, t]);

  useEffect(() => { if (isOpen) checkDryRun(); }, [isOpen, checkDryRun]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (dryRunError) return;
    const payload: any = {
      type: leaveType,
      start_date: startDate,
      end_date: isSingleDate ? startDate : endDate,
      reason: reason.trim(),
      ...(isAnnualHour ? { leave_hours: requestedHours } : {}),
    };
    onSubmit(payload);
  };

  const hasMonthlyBalance = (balance?.monthly?.available_hours || 0) > 0;
  const availableTypes = LEAVE_TYPES.filter((lt) => {
    if (lt.id === "MONTHLY") return balance?.mode !== "OFF" && hasMonthlyBalance;
    return true;
  });

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800">
          <h2 className="font-bold dark:text-white text-base">{t("휴가 신청")}</h2>
          <button type="button" onClick={onClose} className="cursor-pointer text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between bg-gray-50 dark:bg-neutral-800/40 px-3.5 py-2.5 rounded-xl">
            <span className="font-semibold text-gray-500 dark:text-neutral-400">{t("신청자")}</span>
            <span className="font-bold text-gray-800 dark:text-gray-200">{appUser?.user_name || t("본인")} ({t("본인")})</span>
          </div>

          <div>
            <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">{t("휴가 구분 *")}</label>
            <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-900 text-xs font-medium">
              {availableTypes.map((opt) => <option key={opt.id} value={opt.id}>{t(opt.label)}</option>)}
            </select>
          </div>

          {isAnnualHour && (
            <div>
              <label className="font-bold text-indigo-600 dark:text-indigo-400 block mb-1">{t("시간 단위 연차 *")}</label>
              <select value={requestedHours} onChange={(e) => setRequestedHours(Number(e.target.value))} className="w-full px-3 py-2 border border-indigo-300 dark:border-indigo-800 rounded-xl bg-white dark:bg-neutral-900 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((h) => <option key={h} value={h}>{h}{t("시간")}</option>)}
              </select>
            </div>
          )}

          <div className={`grid ${isSingleDate ? "grid-cols-1" : "grid-cols-2"} gap-3`}>
            <div>
              <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">{isSingleDate ? t("신청일 *") : t("시작일 *")}</label>
              <input required type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl bg-transparent font-mono" />
            </div>
            {!isSingleDate && (
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">{t("종료일 *")}</label>
                <input required type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl bg-transparent font-mono" />
              </div>
            )}
          </div>

          {startDate && (
            <div className="p-3 bg-indigo-50/50 dark:bg-neutral-800/60 border border-indigo-100 dark:border-neutral-700 rounded-xl space-y-1">
              {dryRunLoading ? (
                <p className="text-gray-400 font-mono">{t("계산 중...")}</p>
              ) : dryRunError ? (
                <div className="flex items-center gap-1.5 text-red-600 dark:text-red-400 font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{dryRunError}</span>
                </div>
              ) : !isDeductible ? (
                <p className="text-gray-600 dark:text-neutral-300 font-medium">{t("잔여에서 차감하지 않습니다.")}</p>
              ) : dryRunResult ? (
                <>
                  <p className="font-bold text-indigo-700 dark:text-indigo-300 font-mono">
                    {t("사용")} {formatDaysAndHours(dryRunResult.leave_hours)} ({dryRunResult.leave_hours}{t("시간")}) · {t("신청 후 잔여")} {formatDaysAndHours(dryRunResult.remaining_after || 0)}
                  </p>
                  {dryRunResult.excluded_holidays?.length > 0 && (
                    <p className="text-[11px] text-gray-500">
                      ⓘ {t("주말 및 공휴일")} {dryRunResult.excluded_holidays.length}{t("일은 차감에서 제외되었습니다.")}
                    </p>
                  )}
                </>
              ) : null}
            </div>
          )}

          <div>
            <label className="font-bold text-gray-700 dark:text-gray-300 block mb-1">{t("사유")}</label>
            <input value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl bg-transparent text-xs" placeholder={t("선택 입력 (최대 500자)")} maxLength={500} />
          </div>

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl font-medium cursor-pointer hover:bg-gray-50">{t("취소")}</button>
            <button type="submit" disabled={Boolean(dryRunError) || dryRunLoading || !startDate} className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-xl font-bold cursor-pointer transition shadow-xs">
              {t("신청")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
