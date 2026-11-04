"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { LeaveMode } from "@/lib/hr/leaveEntitlement";
import { formatDaysAndHours } from "@/hooks/hr/useLeaveBalance";
import { Settings2, AlertTriangle, ArrowRight, X } from "lucide-react";
import { toast } from "sonner";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import ModalPortal from "@/components/common/ModalPortal";

export function LeavePolicyPanel({ onPolicyChanged, onNavigateToStaff }: { onPolicyChanged?: () => void; onNavigateToStaff?: () => void }) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const [currentMode, setCurrentMode] = useState("OFF" as LeaveMode), [selectedMode, setSelectedMode] = useState("OFF" as LeaveMode);
  const [missingJoinDateCount, setMissingJoinDateCount] = useState(0), [loading, setLoading] = useState(true);
  const [previewLoading, setPreviewLoading] = useState(false), [previewData, setPreviewData] = useState(null as any), [saving, setSaving] = useState(false);

  const isMaster = appUser?.role === "master";
  const isCeo = isMaster || appUser?.rank === "대표";

  const loadPolicy = useCallback(async () => {
    if (!appUser?.company_code) return;
    try {
      setLoading(true);
      const res = await apiFetch("/api/hr/leave-policy");
      if (res.ok) {
        const data = await res.json();
        const mode = data.mode || "OFF";
        setCurrentMode(mode);
        setSelectedMode(mode);
      }
    } finally { setLoading(false); }
  }, [apiFetch, appUser?.company_code]);

  const loadMissingJoinDates = useCallback(async () => {
    if (!appUser?.company_code || !db) return;
    try {
      const q = query(collection(db, "Users"), where("company_code", "==", appUser.company_code));
      const snap = await getDocs(q);
      let missing = 0;
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.work_type !== "퇴직자" && !data.join_date) missing++;
      });
      setMissingJoinDateCount(missing);
    } catch {}
  }, [appUser?.company_code]);

  useEffect(() => { loadPolicy(); loadMissingJoinDates(); }, [loadPolicy, loadMissingJoinDates]);

  const handleOpenPreview = async () => {
    try {
      setPreviewLoading(true);
      const res = await apiFetch("/api/hr/leave-policy", { method: "POST", body: JSON.stringify({ mode: selectedMode, preview: true }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("미리보기를 불러오지 못했습니다."));
      setPreviewData(data);
    } catch (err: any) {
      toast.error(err.message || t("미리보기 오류"));
    } finally { setPreviewLoading(false); }
  };

  const handleSavePolicy = async () => {
    try {
      setSaving(true);
      const res = await apiFetch("/api/hr/leave-policy", { method: "POST", body: JSON.stringify({ mode: selectedMode }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("방식 저장에 실패했습니다."));
      toast.success(t("연차 운영 방식이 변경되었습니다."));
      setCurrentMode(selectedMode);
      setPreviewData(null);
      onPolicyChanged?.();
    } catch (err: any) {
      toast.error(err.message || t("저장 실패"));
      setSelectedMode(currentMode);
    } finally { setSaving(false); }
  };

  const modeTitle = currentMode === "HIRE_DATE" ? t("입사일 기준") : currentMode === "FISCAL_JAN1" ? t("1월 1일 일괄 부여") : t("자동계산 꺼짐");
  if (loading) return null;

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="font-bold text-gray-900 dark:text-white text-base">{t("연차 운영 방식")}</h2>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300">
          {t("현재")}: {modeTitle}
        </span>
      </div>

      {!isCeo ? (
        <div className="text-xs text-gray-500 dark:text-neutral-400 bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl leading-relaxed">
          {currentMode === "HIRE_DATE" && t("직원마다 입사일로부터 1년 미만은 매월 1일(월차, 최대 11일), 1년마다 15일 + 2년마다 1일(최대 25일)이 자동 계산됩니다.")}
          {currentMode === "FISCAL_JAN1" && t("매년 1월 1일에 전원 일괄 부여됩니다. 입사 첫해는 재직일수 비례 올림 부여되며, 월차는 입사일 기준으로 계산됩니다.")}
          {currentMode === "OFF" && t("자동계산이 꺼져 있습니다. (상시 5인 미만 사업장 등) 인사 담당자가 직접 수동으로 연차를 부여합니다.")}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { id: "HIRE_DATE" as LeaveMode, title: t("입사일 기준"), desc: t("입사일로부터 매월 월차 1일(최대 11일), 매 1년마다 15일+2년마다 1일(최대 25일)") },
              { id: "FISCAL_JAN1" as LeaveMode, title: t("1월 1일 일괄 부여"), desc: t("매년 1월 1일 일괄 부여(첫해 재직일수 비례 올림). 월차는 입사일 기준 유지") },
              { id: "OFF" as LeaveMode, title: t("자동계산 끄기"), desc: t("상시 5인 미만 사업장 등. 법정 자동부여 없이 인사담당자가 직접 부여") },
            ].map((opt) => (
              <label key={opt.id} className={`flex flex-col p-3 rounded-xl border text-xs cursor-pointer transition-all ${selectedMode === opt.id ? "border-indigo-600 bg-indigo-50/40 dark:border-indigo-500 dark:bg-indigo-950/20" : "border-gray-200 dark:border-neutral-800 hover:border-gray-300"}`}>
                <div className="flex items-center gap-2 font-bold text-gray-900 dark:text-white">
                  <input type="radio" name="leave-mode" value={opt.id} checked={selectedMode === opt.id} onChange={() => setSelectedMode(opt.id)} className="accent-indigo-600" />
                  <span>{opt.title}</span>
                </div>
                <p className="mt-1 text-gray-500 dark:text-neutral-400 pl-5 leading-normal">{opt.desc}</p>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {missingJoinDateCount > 0 ? (
              <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{t("입사일 미입력")} {missingJoinDateCount}{t("명")}</span>
                {onNavigateToStaff && (
                  <button type="button" onClick={onNavigateToStaff} className="inline-flex items-center gap-1 font-bold underline hover:opacity-80 cursor-pointer ml-1">
                    <span>{t("직원 관리로 이동")}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ) : <div />}
            <button type="button" onClick={handleOpenPreview} disabled={previewLoading || selectedMode === currentMode} className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-xl transition shadow-sm cursor-pointer ml-auto">
              {previewLoading ? t("시뮬레이션 중...") : t("변경 미리보기")}
            </button>
          </div>
        </div>
      )}

      {previewData && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-xl w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
              <h3 className="font-bold text-gray-900 dark:text-white text-sm">
                {t("방식 변경 미리보기")}: {modeTitle} → {selectedMode === "HIRE_DATE" ? t("입사일 기준") : selectedMode === "FISCAL_JAN1" ? t("1월 1일 일괄") : t("자동계산 끄기")}
              </h3>
              <button onClick={() => setPreviewData(null)} className="cursor-pointer text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="text-xs bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 p-3 rounded-xl">
              {t("줄어드는 직원")} {previewData.summary?.reduced_count || 0}{t("명")} · {t("초과 사용")} {previewData.summary?.overused_count || 0}{t("명")} · {t("변화 없음")} {previewData.summary?.unchanged_count || 0}{t("명")} ({t("총")} {previewData.summary?.total_staff || 0}{t("명")})
            </div>
            <div className="overflow-y-auto flex-1 border border-gray-200 dark:border-neutral-800 rounded-xl">
              <div className="overflow-x-auto"><table className="w-full text-xs text-left">
                <thead className="bg-gray-50 dark:bg-neutral-800/60 text-gray-500 font-semibold border-b dark:border-neutral-800">
                  <tr><th className="p-2.5">{t("이름")}</th><th className="p-2.5 text-right">{t("현재 잔여")}</th><th className="p-2.5 text-right">{t("변경 후")}</th><th className="p-2.5 text-right">{t("차이")}</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-mono">
                  {previewData.items?.map((item: any) => (
                    <tr key={item.uid} className={item.diff_hours < 0 ? "bg-red-50/30 dark:bg-red-950/10" : ""}>
                      <td className="p-2.5 font-sans font-medium text-gray-800 dark:text-gray-200">{item.name}</td>
                      <td className="p-2.5 text-right text-gray-600 dark:text-neutral-400">{formatDaysAndHours(item.current_balance_hours)}</td>
                      <td className="p-2.5 text-right text-gray-900 dark:text-gray-100 font-bold">{formatDaysAndHours(item.next_balance_hours)}</td>
                      <td className={`p-2.5 text-right font-bold ${item.diff_hours < 0 ? "text-red-500" : "text-emerald-600"}`}>
                        {item.diff_hours > 0 ? `+${formatDaysAndHours(item.diff_hours)}` : formatDaysAndHours(item.diff_hours)}{item.diff_hours < 0 && " ▼"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>
            <p className="text-[11px] text-gray-500 leading-tight">
              {t("연차 기준 변경은 취업규칙 변경에 해당할 수 있습니다.")}
              {previewData.summary?.reduced_count > 0 && ` ${t("줄어드는 직원이 있는 경우 취업규칙 변경 동의가 필요할 수 있습니다.")}`}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t dark:border-neutral-800">
              <button type="button" onClick={() => setPreviewData(null)} className="px-4 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs font-medium cursor-pointer">{t("취소")}</button>
              <button type="button" onClick={handleSavePolicy} disabled={saving} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer">
                {saving ? t("저장 중...") : t("변경 저장")}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
