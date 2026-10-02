"use client";

import React, { useState, useEffect, useCallback } from "react";
import { CalendarRange, Smile, AlertCircle, ChevronDown, ChevronUp, Plus, UserCheck } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { useLeaveBalance, formatDaysAndHours } from "@/hooks/hr/useLeaveBalance";
import { canManageHr } from "@/utils/permissions/clientPermissions";
import { LeaveGrantHistory } from "./LeaveGrantHistory";
import { toKstDateString } from "@/lib/kst";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import LeavePromotionBadge from "./LeavePromotionBadge";
import { toast } from "sonner";
import ModalPortal from "@/components/common/ModalPortal";

interface LeaveSummaryCardsProps {
  totalAllocatedHours?: number;
  usedHours?: number;
  usedSickDays?: number;
  targetUid?: string;
}

export default function LeaveSummaryCards({ usedSickDays = 0, targetUid }: LeaveSummaryCardsProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const hasHrPerm = canManageHr(appUser);
  const [selectedUid, setSelectedUid] = useState<string>(targetUid || appUser?.uid || "");
  const [staffList, setStaffList] = useState([] as Array<{ uid: string; name: string; rank?: string }>);
  const [showHistory, setShowHistory] = useState(false), [showAdjustModal, setShowAdjustModal] = useState(false);

  const [adjBucket, setAdjBucket] = useState<"ANNUAL" | "MONTHLY">("ANNUAL"), [adjUnit, setAdjUnit] = useState<"DAY" | "HOUR">("DAY");
  const [adjAmount, setAdjAmount] = useState<number>(1), [adjSign, setAdjSign] = useState<number>(1);
  const [adjDate, setAdjDate] = useState<string>(toKstDateString()), [adjReason, setAdjReason] = useState<string>(""), [adjusting, setAdjusting] = useState(false);

  const { balance, refetch } = useLeaveBalance(selectedUid || undefined);

  useEffect(() => {
    if (targetUid) setSelectedUid(targetUid);
    else if (appUser?.uid && !selectedUid) setSelectedUid(appUser.uid);
  }, [targetUid, appUser?.uid, selectedUid]);

  const loadStaff = useCallback(async () => {
    if (!hasHrPerm || !appUser?.company_code || !db) return;
    try {
      const q = query(collection(db, "Users"), where("company_code", "==", appUser.company_code));
      const snap = await getDocs(q);
      setStaffList(snap.docs
        .map((d) => ({ uid: d.id, name: d.data().user_name || d.data().name || "직원", rank: d.data().rank || "사원", work_type: d.data().work_type }))
        .filter(function (u) { return u.work_type !== "퇴직자"; }));
    } catch {}
  }, [hasHrPerm, appUser?.company_code]);

  useEffect(() => { loadStaff(); }, [loadStaff]);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjReason.trim()) return toast.error(t("사유는 필수입니다."));
    const hours = (adjUnit === "DAY" ? adjAmount * 8 : adjAmount) * adjSign;
    if (hours === 0) return toast.error(t("조정 시간은 0일 수 없습니다."));

    try {
      setAdjusting(true);
      const res = await apiFetch("/api/hr/leave/adjust", {
        method: "POST",
        body: JSON.stringify({ uid: selectedUid, bucket: adjBucket, hours, effective_date: adjDate, reason: adjReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("조정 등록 실패"));
      toast.success(t("연차 조정이 등록되었습니다."));
      setShowAdjustModal(false);
      setAdjReason("");
      refetch();
    } catch (err: any) {
      toast.error(err.message || t("조정 오류"));
    } finally { setAdjusting(false); }
  };
  const annAvail = balance?.annual?.available_hours || 0, monAvail = balance?.monthly?.available_hours || 0;
  const totalAvail = annAvail + monAvail, isOverused = totalAvail < 0;
  const isMonthly = monAvail > 0, isPositive = adjSign > 0;
  const totalUsed = (balance?.annual?.used_hours || 0) + (balance?.monthly?.used_hours || 0);
  const totalPending = (balance?.annual?.pending_hours || 0) + (balance?.monthly?.pending_hours || 0);
  const expireDate = balance?.annual?.period_end || balance?.monthly?.period_end || "-";
  return (
    <div className="space-y-4">
      {hasHrPerm && staffList.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl border border-gray-200 dark:border-neutral-800 text-xs">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-indigo-600" />
            <span className="font-bold text-gray-700 dark:text-gray-300">{t("직원별 조회")}:</span>
            <select value={selectedUid} onChange={(e) => setSelectedUid(e.target.value)} className="px-2.5 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 font-medium">
              {staffList.map((s) => <option key={s.uid} value={s.uid}>{s.name} ({s.rank})</option>)}
            </select>
          </div>
          <button type="button" onClick={() => setShowAdjustModal(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold shadow-xs cursor-pointer transition">
            <Plus className="w-3.5 h-3.5" />
            <span>{t("조정 추가")}</span>
          </button>
        </div>
      )}

      {balance?.join_date_missing ? (
        <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-2xl p-5 flex items-center gap-3">
          <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" />
          <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <strong className="block text-sm font-bold mb-0.5">{t("입사일이 등록되지 않아 연차를 계산할 수 없습니다.")}</strong>
            {t("인사 담당자에게 입사일 등록을 요청하세요. 병가 및 무급 휴가 신청은 가능합니다.")}
          </div>
        </div>
      ) : balance?.mode === "OFF" && (balance.annual.allocated_hours + balance.annual.adjusted_hours === 0) ? (
        <div className="bg-gray-50 dark:bg-neutral-800/40 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 flex items-center gap-3">
          <AlertCircle className="w-6 h-6 text-gray-400 shrink-0" />
          <div className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
            <strong className="block text-sm font-bold text-gray-800 dark:text-gray-100 mb-0.5">{t("자동계산이 꺼져 있습니다.")}</strong>
            {t("현재 사업장은 연차 자동계산이 적용되지 않으며, 아직 부여된 연차가 없습니다.")}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{isMonthly ? t("남은 휴가") : t("남은 연차 잔여량")}</span>
              <h2 className={`text-xl font-extrabold font-mono ${isOverused ? "text-red-500" : "text-neutral-950 dark:text-white"}`}>{formatDaysAndHours(totalAvail)} {isOverused && `(${t("초과 사용")})`}</h2>
              <p className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold font-mono">{t("연차")} {formatDaysAndHours(annAvail)} · {t("월차")} {formatDaysAndHours(monAvail)}</p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-[10px] text-gray-400 font-mono">{t("소멸")} {expireDate}</p>
                <LeavePromotionBadge availableHours={totalAvail} periodEnd={expireDate} />
              </div>
            </div>
            <div className="p-3 bg-indigo-50 dark:bg-indigo-950/30 rounded-2xl text-indigo-650 dark:text-indigo-400"><CalendarRange className="w-6 h-6" /></div>
          </div>
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{t("올해 사용 연차")}</span>
              <h2 className="text-xl font-extrabold text-neutral-950 dark:text-white font-mono">{formatDaysAndHours(totalUsed)}</h2>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">{t("대기")} {formatDaysAndHours(totalPending)} ({t("결재중")})</p>
            </div>
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl text-emerald-600 dark:text-emerald-400"><Smile className="w-6 h-6" /></div>
          </div>
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{t("개인 질병/부상 병가")}</span>
              <h2 className="text-xl font-extrabold text-neutral-950 dark:text-white font-mono">{usedSickDays}{t("일 사용")}</h2>
              <p className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">{t("잔여 차감 없음 · 취업규칙에 따름")}</p>
            </div>
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-2xl text-amber-600 dark:text-amber-400"><AlertCircle className="w-6 h-6" /></div>
          </div>
        </div>
      )}

      {balance?.grants && balance.grants.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowHistory((p) => !p)} className="flex items-center gap-1.5 text-xs font-bold text-gray-600 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer transition">
            <span>{t("부여 내역")}</span>
            {showHistory ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showHistory && <LeaveGrantHistory grants={balance.grants} mode={balance.mode} joinDate={balance.join_date} hireDateBasisTotal={balance.hire_date_basis_total} />}
        </div>
      )}

      {showAdjustModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleAdjustSubmit} className="bg-white dark:bg-neutral-900 rounded-2xl max-w-sm w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-5 space-y-4">
            <h3 className="font-bold text-gray-900 dark:text-white text-sm">{t("연차 조정 등록")}</h3>
            <div className="space-y-3 text-xs">
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer"><input type="radio" checked={adjBucket === "ANNUAL"} onChange={() => setAdjBucket("ANNUAL")} /><span>{t("연차")}</span></label><label className="flex items-center gap-1.5 cursor-pointer"><input type="radio" checked={adjBucket === "MONTHLY"} onChange={() => setAdjBucket("MONTHLY")} /><span>{t("월차")}</span></label>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setAdjSign((s) => s * -1)} className="px-2.5 py-1.5 border border-gray-300 dark:border-neutral-700 rounded font-bold font-mono">{isPositive ? t("+ 부여") : t("- 차감")}</button>
                <input type="number" min="1" max="100" value={adjAmount} onChange={(e) => setAdjAmount(Math.max(1, Number(e.target.value)))} className="w-16 px-2 py-1.5 border border-gray-300 dark:border-neutral-700 rounded font-mono text-center" />
                <label className="flex items-center gap-1 cursor-pointer"><input type="radio" checked={adjUnit === "DAY"} onChange={() => setAdjUnit("DAY")} /><span>{t("일")}</span></label>
                <label className="flex items-center gap-1 cursor-pointer"><input type="radio" checked={adjUnit === "HOUR"} onChange={() => setAdjUnit("HOUR")} /><span>{t("시간")}</span></label>
              </div>
              <div>
                <label className="block text-gray-500 mb-1">{t("적용일")}</label>
                <input type="date" value={adjDate} onChange={(e) => setAdjDate(e.target.value)} className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-neutral-700 rounded font-mono" required />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">{t("사유 *")}</label>
                <input type="text" maxLength={200} value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder={t("사유를 입력하세요 (필수)")} className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-neutral-700 rounded" required />
              </div>
              <p className="text-[11px] text-gray-400">{t("조정은 수정·삭제할 수 없습니다.")}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t dark:border-neutral-800">
              <button type="button" onClick={() => setShowAdjustModal(false)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-lg text-xs">{t("취소")}</button>
              <button type="submit" disabled={adjusting} className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs">{adjusting ? t("등록 중...") : t("추가")}</button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
