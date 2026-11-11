"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Clock, LogIn, LogOut, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { formatKstTime } from "@/lib/kst";
import { v2Fetch } from "@/lib/v2/client";

interface AttendanceState {
  id?: string;
  checkInTime?: string;
  checkOutTime?: string;
  status?: string;
}

export default function MobileAttendanceWidget() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;
  const userUid = appUser?.uid;
  const branchId = appUser?.branch_uid ?? null;

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attendance, setAttendance] = useState<AttendanceState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const punchKeyRef = useRef<string>(crypto.randomUUID());

  const fetchTodayAttendance = useCallback(async () => {
    if (!userUid || !companyCode) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const data = await v2Fetch<{
        events?: Array<{ id: string; event_type: string; occurred_at: string }>;
      }>("/api/v2/hr/me/attendance", { companyId: companyCode });

      const events = Array.isArray(data?.events) ? data.events : [];
      if (events.length === 0) {
        setAttendance(null);
      } else {
        const firstClockIn = events.find((e) => e.event_type === "CLOCK_IN");
        let lastClockOut: { id: string; event_type: string; occurred_at: string } | undefined;

        if (firstClockIn) {
          const clockInTime = new Date(firstClockIn.occurred_at).getTime();
          const clockOuts = events.filter(
            (e) => e.event_type === "CLOCK_OUT" && new Date(e.occurred_at).getTime() > clockInTime
          );
          if (clockOuts.length > 0) lastClockOut = clockOuts[clockOuts.length - 1];
        }

        const checkInTime = firstClockIn ? formatKstTime(firstClockIn.occurred_at) : undefined;
        const checkOutTime = lastClockOut ? formatKstTime(lastClockOut.occurred_at) : undefined;
        setAttendance({
          id: firstClockIn?.id,
          checkInTime,
          checkOutTime,
          status: checkOutTime ? "퇴근완료" : "근무중",
        });
      }
    } catch (err: any) {
      setError(err?.message || t("근태 정보를 불러오지 못했습니다."));
    } finally {
      setLoading(false);
    }
  }, [userUid, companyCode, t]);

  useEffect(() => {
    void fetchTodayAttendance();
  }, [fetchTodayAttendance]);

  const isWorking = attendance?.status === "근무중";

  const handlePunch = async () => {
    if (!userUid || !companyCode) {
      toast.error(t("로그인이 필요합니다."));
      return;
    }
    const isCheckOut = isWorking;
    try {
      setSubmitting(true);
      const currentKey = punchKeyRef.current;
      await v2Fetch("/api/v2/hr/me/attendance", {
        method: "POST",
        companyId: companyCode,
        branchId: branchId || null,
        headers: { "Idempotency-Key": currentKey },
        body: JSON.stringify({ event_type: isCheckOut ? "CLOCK_OUT" : "CLOCK_IN" }),
      });
      punchKeyRef.current = crypto.randomUUID();
      await fetchTodayAttendance();
      toast.success(
        isCheckOut
          ? t("퇴근이 정상 처리되었습니다. 수고하셨습니다! 👋")
          : t("출근이 기록되었습니다! 오늘도 힘내세요! 💪")
      );
    } catch (err: any) {
      console.error("[ATTENDANCE_PUNCH_ERROR]", err);
      toast.error(err?.message || t("근태 처리 중 오류가 발생했습니다."));
      void fetchTodayAttendance();
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl animate-pulse flex items-center justify-between">
        <div className="h-5 bg-neutral-200 dark:bg-neutral-800 rounded w-1/3" />
        <div className="h-10 bg-neutral-200 dark:bg-neutral-800 rounded-xl w-1/3" />
      </div>
    );
  }

  const isCheckedIn = Boolean(attendance?.checkInTime);
  const isCheckedOut = Boolean(attendance?.checkOutTime);

  return (
    <div className="bg-gradient-to-br from-white to-neutral-50 dark:from-neutral-900 dark:to-neutral-950 border border-neutral-200/90 dark:border-neutral-800 p-4 rounded-3xl shadow-sm space-y-3">
      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-500 text-xs rounded-xl">{error}</div>
      )}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">{t("실시간 출퇴근")}</h3>
            <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              {isCheckedOut ? t("퇴근 완료") : isCheckedIn ? t("근무 중") : t("출근 전")}
            </p>
          </div>
        </div>
        <div>
          {!isCheckedIn ? (
            <button onClick={handlePunch} disabled={submitting} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-2xl flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              {t("1-Tap 출근하기")}
            </button>
          ) : !isCheckedOut ? (
            <button onClick={handlePunch} disabled={submitting} className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-2xl flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
              {t("퇴근하기")}
            </button>
          ) : (
            <div className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 font-bold text-xs rounded-2xl flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              {t("오늘 근무 종료")}
            </div>
          )}
        </div>
      </div>
      {(attendance?.checkInTime || attendance?.checkOutTime) && (
        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800/80 flex items-center justify-around text-xs text-neutral-600 dark:text-neutral-400">
          <div>
            <span className="text-[10px] text-neutral-400 font-semibold block">{t("출근 시간")}</span>
            <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">{attendance.checkInTime || "--:--"}</span>
          </div>
          <div className="w-px h-6 bg-neutral-200 dark:bg-neutral-800" />
          <div>
            <span className="text-[10px] text-neutral-400 font-semibold block">{t("퇴근 시간")}</span>
            <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">{attendance.checkOutTime || "--:--"}</span>
          </div>
        </div>
      )}
    </div>
  );
}
