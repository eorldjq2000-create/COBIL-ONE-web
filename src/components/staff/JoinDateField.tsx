"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth, RankWeight } from "@/contexts/AuthContext";
import { canManageHr } from "@/utils/permissions/clientPermissions";
import { useApiClient } from "@/lib/apiClient";
import { v2Fetch } from "@/lib/v2/client";
import { useHrScope } from "@/hooks/hr/useHrScope";
import { formatDaysAndHours } from "@/hooks/hr/useLeaveBalance";
import { parseDateParts } from "@/lib/hr/leaveEntitlement";
import { toKstDateString } from "@/lib/kst";
import { toast } from "sonner";
import { Calendar, AlertCircle, Info } from "lucide-react";

interface JoinDateFieldProps {
  targetUser: { uid: string; user_name?: string; branch?: string; join_date?: string | null };
  onJoinDateUpdated?: (newDate: string | null) => void;
}
type BalanceView = { hired_on: string | null; mode: string; annual: { available_hours: number } | null; monthly: { available_hours: number } | null };

export function JoinDateField({ targetUser, onJoinDateUpdated }: JoinDateFieldProps) {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { companyId, branchId, enabled: scopeReady } = useHrScope().context;

  const [joinDate, setJoinDate] = useState<string>("");
  const [originalDate, setOriginalDate] = useState<string | null>(null);
  const [balanceInfo, setBalanceInfo] = useState<string>("");
  const [tenureInfo, setTenureInfo] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isMaster = appUser?.role === "master", isAdmin = appUser?.role === "admin";
  const hasHrPermission = canManageHr(appUser);

  const callerRankWeight = RankWeight[appUser?.rank as keyof typeof RankWeight] ?? 0;
  const isDirectorOrAbove = isMaster || isAdmin || callerRankWeight >= 90;
  const isSameBranch = targetUser.branch === appUser?.branch;
  const isSelf = targetUser.uid === appUser?.uid && !isMaster;
  const canEdit = hasHrPermission && (isDirectorOrAbove || isSameBranch) && !isSelf;

  const calculateTenure = useCallback((jd: string) => {
    if (!jd) return "";
    const today = toKstDateString();
    const jp = parseDateParts(jd);
    const tp = parseDateParts(today);
    let years = tp.y - jp.y;
    let months = tp.m - jp.m;
    if (tp.d < jp.d) months -= 1;
    if (months < 0) { years -= 1; months += 12; }
    if (years < 0) return tRef.current("입사 예정");
    if (years === 0 && months === 0) return tRef.current("1개월 미만");
    if (years === 0) return `${months}${tRef.current("개월")}`;
    return `${years}${tRef.current("년")} ${months}${tRef.current("개월")}`;
  }, []);

  // 직원 목록이 PG employees 라 targetUser.uid 는 PG 직원 id 다(useStaffManagement). 입사일·잔여는 PG 잔여 API 로 본다(PGR166)
  const targetUid = targetUser?.uid;
  const loadBalance = useCallback(async () => {
    if (!targetUid || !scopeReady) return;
    try {
      const data = await v2Fetch<BalanceView>(`/api/v2/hr/leave-balance?employee_id=${encodeURIComponent(targetUid)}`, { companyId, branchId });
      const jd = data.hired_on || null;
      setJoinDate(jd || "");
      setOriginalDate(jd);
      if (jd) {
        setTenureInfo(calculateTenure(jd));
        if (data.mode === "OFF" || (!data.annual && !data.monthly)) setBalanceInfo(tRef.current("연차 자동계산 꺼짐"));
        else setBalanceInfo(`${tRef.current("현재 잔여 연차")} ${formatDaysAndHours((data.annual?.available_hours ?? 0) + (data.monthly?.available_hours ?? 0))}`);
      } else {
        setTenureInfo("");
        setBalanceInfo("");
      }
    } catch {}
  }, [targetUid, scopeReady, companyId, branchId, calculateTenure]);

  useEffect(() => { loadBalance(); }, [loadBalance]);

  const handleSave = async () => {
    if (!joinDate) return;
    setErrorMsg(null);
    try {
      setSaving(true);
      const res = await apiFetch("/api/hr/staff", {
        method: "POST",
        body: JSON.stringify({ targetUid: targetUser.uid, updates: { join_date: joinDate } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("입사일 저장 실패"));
      toast.success(t("입사일이 저장되었습니다."));
      setOriginalDate(joinDate);
      onJoinDateUpdated?.(joinDate);
      loadBalance();
    } catch (err: any) {
      setErrorMsg(err.message);
      toast.error(err.message || t("입사일 저장 중 오류가 발생했습니다."));
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!window.confirm(t("입사일을 지우시겠습니까? 연차 자동계산에서 제외됩니다."))) return;
    setErrorMsg(null);
    try {
      setSaving(true);
      const res = await apiFetch("/api/hr/staff", {
        method: "POST",
        body: JSON.stringify({ targetUid: targetUser.uid, updates: { join_date: null } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("입사일 삭제 실패"));
      toast.success(t("입사일이 삭제되었습니다."));
      setJoinDate("");
      setOriginalDate(null);
      setTenureInfo("");
      setBalanceInfo("");
      onJoinDateUpdated?.(null);
    } catch (err: any) {
      setErrorMsg(err.message);
      toast.error(err.message || t("입사일 삭제 중 오류가 발생했습니다."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-3.5 bg-gray-50 dark:bg-neutral-800/40 border border-gray-200 dark:border-neutral-800 rounded-xl space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-indigo-500" />
          <span>{t("입사일")}</span>
        </label>
        {isSelf && (
          <span className="text-[11px] text-gray-500 flex items-center gap-1">
            <Info className="w-3.5 h-3.5 text-indigo-500" />
            {t("본인 입사일은 다른 인사 담당자가 수정합니다")}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canEdit ? (
          <>
            <input
              type="date"
              value={joinDate}
              min="1950-01-01"
              onChange={(e) => { setJoinDate(e.target.value); setErrorMsg(null); }}
              className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 font-mono text-xs focus:ring-1 focus:ring-indigo-500"
            />
            <button type="button" onClick={handleSave} disabled={saving || !joinDate || joinDate === originalDate} className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold rounded-lg cursor-pointer transition shadow-xs">
              {saving ? t("저장 중...") : t("저장")}
            </button>
            {originalDate && (
              <button type="button" onClick={handleClear} disabled={saving} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 rounded-lg cursor-pointer transition">
                {t("지우기")}
              </button>
            )}
          </>
        ) : (
          <span className="font-mono text-gray-800 dark:text-gray-200 font-bold px-1">{originalDate || t("미입력")}</span>
        )}
        {!originalDate && (
          <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
            ⚠ {t("미입력 — 연차 자동계산 제외")}
          </span>
        )}
      </div>

      {originalDate && (tenureInfo || balanceInfo) && (
        <p className="text-[11px] text-gray-500 dark:text-neutral-400 font-mono">
          {tenureInfo && `${t("근속")} ${tenureInfo}`}
          {tenureInfo && balanceInfo && " · "}
          {balanceInfo}
        </p>
      )}

      {errorMsg && (
        <div className="text-[11px] text-red-600 dark:text-red-400 flex items-center gap-1 font-medium">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
