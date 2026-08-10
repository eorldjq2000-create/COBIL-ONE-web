"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Clock, LogIn, LogOut, CheckCircle2, Loader2, MapPin } from "lucide-react";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";

export default function MobileAttendanceWidget() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attendance, setAttendance] = useState<{
    id?: string;
    checkInTime?: string;
    checkOutTime?: string;
    status?: string;
  } | null>(null);

  const todayStr = new Date().toISOString().split("T")[0];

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
      const attRef = collection(db, "Companies", appUser.company_code, "Attendance");
      const q = query(
        attRef,
        where("user_id", "==", appUser.uid),
        where("date", "==", todayStr)
      );
      
      const snap = await getDocs(q);
      if (!snap.empty) {
        const docData = snap.docs[0].data();
        setAttendance({
          id: snap.docs[0].id,
          checkInTime: docData.check_in_time || docData.checkInTime,
          checkOutTime: docData.check_out_time || docData.checkOutTime,
          status: docData.status || "근무중",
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

  const handleCheckIn = async () => {
    if (!appUser?.uid || !appUser?.company_code) {
      toast.error(t("로그인이 필요합니다."));
      return;
    }

    try {
      setSubmitting(true);
      const now = new Date();
      const timeStr = now.toTimeString().split(" ")[0].slice(0, 5); // HH:mm

      const attRef = doc(collection(db, "Companies", appUser.company_code, "Attendance"));
      const newAttendance = {
        user_id: appUser.uid,
        user_name: appUser.user_name || "사원",
        date: todayStr,
        check_in_time: timeStr,
        check_in_timestamp: serverTimestamp(),
        status: "근무중",
        created_at: serverTimestamp(),
      };

      await setDoc(attRef, newAttendance);
      
      setAttendance({
        id: attRef.id,
        checkInTime: timeStr,
        status: "근무중",
      });

      toast.success(t("출근이 기록되었습니다!오늘도 힘내세요! 💪"));
    } catch (err) {
      console.error("[ATTENDANCE_CHECKIN_ERROR]", err);
      toast.error(t("출근 기록 중 오류가 발생했습니다."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    if (!appUser?.company_code || !attendance?.id) return;

    try {
      setSubmitting(true);
      const now = new Date();
      const timeStr = now.toTimeString().split(" ")[0].slice(0, 5); // HH:mm

      const attRef = doc(db, "Companies", appUser.company_code, "Attendance", attendance.id);
      await updateDoc(attRef, {
        check_out_time: timeStr,
        check_out_timestamp: serverTimestamp(),
        status: "퇴근완료",
        updated_at: serverTimestamp(),
      });

      setAttendance((prev) => (prev ? { ...prev, checkOutTime: timeStr, status: "퇴근완료" } : null));
      toast.success(t("퇴근이 정상 처리되었습니다. 수고하셨습니다! 👋"));
    } catch (err) {
      console.error("[ATTENDANCE_CHECKOUT_ERROR]", err);
      toast.error(t("퇴근 처리 중 오류가 발생했습니다."));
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
            <p className="text-xs font-black text-neutral-800 dark:text-neutral-200">
              {isCheckedOut
                ? t("오늘 근무 종료")
                : isCheckedIn
                ? `${t("근무 중")} (${attendance.checkInTime} ${t("출근")})`
                : t("출근 전")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-bold text-neutral-400">
          <MapPin className="w-3.5 h-3.5 text-blue-500" />
          <span>KST</span>
        </div>
      </div>

      {/* 1-Tap Action Button */}
      {!isCheckedIn && (
        <button
          onClick={handleCheckIn}
          disabled={submitting}
          className="w-full min-h-[48px] bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm rounded-2xl flex items-center justify-center gap-2 active:scale-98 transition-all shadow-md shadow-emerald-600/20 disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <>
              <LogIn className="w-5 h-5" />
              <span>{t("⚡ 1-Tap 출근하기")}</span>
            </>
          )}
        </button>
      )}

      {isCheckedIn && !isCheckedOut && (
        <button
          onClick={handleCheckOut}
          disabled={submitting}
          className="w-full min-h-[48px] bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold text-sm rounded-2xl flex items-center justify-center gap-2 active:scale-98 transition-all shadow-md shadow-amber-600/20 disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <>
              <LogOut className="w-5 h-5" />
              <span>{t("🏃 1-Tap 퇴근하기")}</span>
            </>
          )}
        </button>
      )}

      {isCheckedOut && (
        <div className="w-full min-h-[44px] bg-neutral-100 dark:bg-neutral-800/60 text-neutral-600 dark:text-neutral-300 font-bold text-xs rounded-2xl flex items-center justify-center gap-2 border border-neutral-200/50 dark:border-neutral-700/50">
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          <span>
            {t("퇴근 기록 완료")} ({attendance?.checkInTime} ~ {attendance?.checkOutTime})
          </span>
        </div>
      )}
    </div>
  );
}
