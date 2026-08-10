"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { Clock, LogIn, LogOut, CheckCircle2, Loader2 } from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";

export default function MobileAttendanceWidget() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attendance, setAttendance] = useState<{
    id?: string;
    checkInTime?: string;
    checkOutTime?: string;
    status?: string;
  } | null>(null);

  const kstNow = new Date(new Date().getTime() + 9 * 60 * 60 * 1000);
  if (kstNow.getUTCHours() < 6) {
    kstNow.setUTCDate(kstNow.getUTCDate() - 1);
  }
  const todayStr = kstNow.toISOString().split("T")[0];

  useEffect(() => {
    fetchTodayAttendance();
  }, [appUser?.uid, appUser?.company_code]);

  const fetchTodayAttendance = async () => {
    if (!appUser?.uid || !appUser?.company_code) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const docId = `${appUser.uid}_${todayStr}`;
      const docRef = doc(db, "Companies", appUser.company_code, "Attendance", docId);
      const snap = await getDoc(docRef);

      if (snap.exists()) {
        const docData = snap.data();
        setAttendance({
          id: snap.id,
          checkInTime: docData.check_in || docData.check_in_time || docData.checkInTime,
          checkOutTime: docData.check_out || docData.check_out_time || docData.checkOutTime,
          status: docData.check_out || docData.check_out_time ? "퇴근완료" : "근무중",
        });
      } else {
        setAttendance(null);
      }
    } catch (e) {
      console.warn("[ATTENDANCE_WIDGET_WARN] 근태 조회 우회:", e);
    } finally {
      setLoading(false);
    }
  };

  const handlePunch = async (isCheckOut: boolean) => {
    if (!appUser?.uid || !appUser?.company_code) {
      toast.error(t("로그인이 필요합니다."));
      return;
    }

    try {
      setSubmitting(true);
      const res = await apiFetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_name: appUser.user_name || "사원",
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || t("근태 처리 중 오류가 발생했습니다."));
      }

      await fetchTodayAttendance();

      if (isCheckOut) {
        toast.success(t("퇴근이 정상 처리되었습니다. 수고하셨습니다! 👋"));
      } else {
        toast.success(t("출근이 기록되었습니다!오늘도 힘내세요! 💪"));
      }
    } catch (err: any) {
      console.error("[ATTENDANCE_PUNCH_ERROR]", err);
      toast.error(err.message || t("근태 처리 중 오류가 발생했습니다."));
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

  const isCheckedIn = !!attendance?.checkInTime;
  const isCheckedOut = !!attendance?.checkOutTime;

  return (
    <div className="bg-gradient-to-br from-white to-neutral-50 dark:from-neutral-900 dark:to-neutral-950 border border-neutral-200/90 dark:border-neutral-800 p-4 rounded-3xl shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              {t("실시간 출퇴근")}
            </h3>
            <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              {isCheckedOut ? t("퇴근 완료") : isCheckedIn ? t("근무 중") : t("출근 전")}
            </p>
          </div>
        </div>

        <div>
          {!isCheckedIn ? (
            <button
              onClick={() => handlePunch(false)}
              disabled={submitting}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-2xl flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              {t("1-Tap 출근하기")}
            </button>
          ) : !isCheckedOut ? (
            <button
              onClick={() => handlePunch(true)}
              disabled={submitting}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-2xl flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogOut className="w-4 h-4" />
              )}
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
            <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">
              {attendance.checkInTime || "--:--"}
            </span>
          </div>
          <div className="w-px h-6 bg-neutral-200 dark:bg-neutral-800" />
          <div>
            <span className="text-[10px] text-neutral-400 font-semibold block">{t("퇴근 시간")}</span>
            <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">
              {attendance.checkOutTime || "--:--"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
