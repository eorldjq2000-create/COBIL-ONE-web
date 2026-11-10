"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useApprovalPolicy } from "@/hooks/useApprovalPolicy";
import { v2Fetch } from "@/lib/v2/client";
import { Shield, BadgeDollarSign, Stamp, Save, AlertCircle } from "lucide-react";
import type { ApprovalSignPolicyMode } from "@/types/approvalPolicy";
import { RankWeight, type RankType } from "@/constants/rankWeight";
import PolicyOptionCards from "./PolicyOptionCards";
import FormPolicyOverrideSection from "./FormPolicyOverrideSection";
import PolicyLivePreview from "./PolicyLivePreview";

export default function ApprovalPolicyManage() {
  const { t, formatCurrency } = useLanguage();
  const auth = useAuth() as unknown as { appUser?: any; activeCompanyId?: string; me?: { company_id?: string } };
  const appUser = auth.appUser;
  const activeCompanyId = auth.activeCompanyId || auth.me?.company_id;
  const { policy, loading, saving, updatePolicy } = useApprovalPolicy();

  const [selectedMode, setSelectedMode] = useState<ApprovalSignPolicyMode>(policy.signPolicyMode);
  const [thresholdAmount, setThresholdAmount] = useState<number>(policy.thresholdAmount);
  const [allowDrafterAutoStamp, setAllowDrafterAutoStamp] = useState<boolean>(policy.allowDrafterAutoStamp);
  const [requireCommentOnReject, setRequireCommentOnReject] = useState<boolean>(policy.requireCommentOnReject);
  const [formPolicies, setFormPolicies] = useState<Record<string, ApprovalSignPolicyMode>>(policy.form_policies || {});

  useEffect(() => {
    if (!activeCompanyId) return;
    let active = true;
    async function loadV2Settings() {
      try {
        await v2Fetch('/api/v2/operations/settings', {
          companyId: activeCompanyId,
        });
      } catch {
        // v2 설정 엔드포인트 미지원 시 레거시 승인 정책으로 안전하게 폴백
      }
    }
    void loadV2Settings();
    return () => {
      active = false;
    };
  }, [activeCompanyId]);

  useEffect(() => {
    if (!loading && policy) {
      setSelectedMode(policy.signPolicyMode);
      setThresholdAmount(policy.thresholdAmount);
      setAllowDrafterAutoStamp(policy.allowDrafterAutoStamp);
      setRequireCommentOnReject(policy.requireCommentOnReject);
      setFormPolicies(policy.form_policies || {});
    }
  }, [policy, loading]);

  const userRank = (appUser?.rank as RankType) || '사원';
  const isMasterOrAdmin = appUser?.role === 'master' || appUser?.role === 'admin';
  const isManagerOrAbove = (RankWeight[userRank] ?? 10) >= 50;
  const canEdit = isMasterOrAdmin || isManagerOrAbove;

  const handleFormPolicyChange = (formId: string, mode: ApprovalSignPolicyMode | "DEFAULT") => {
    if (!canEdit) return;
    setFormPolicies(prev => {
      const next = { ...prev };
      if (mode === "DEFAULT") {
        delete next[formId];
      } else {
        next[formId] = mode;
      }
      return next;
    });
  };

  const handleSave = async () => {
    await updatePolicy({
      signPolicyMode: selectedMode,
      thresholdAmount: Number(thresholdAmount) || 10000000,
      allowDrafterAutoStamp,
      requireCommentOnReject,
      form_policies: formPolicies,
    });
  };

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b dark:border-neutral-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <Shield className="w-5 h-5" />
            </span>
            <h2 className="text-xl font-extrabold text-gray-900 dark:text-white">
              {t("전자결재 승인 정책 설정")}
            </h2>
          </div>
          <p className="text-xs text-gray-500 dark:text-neutral-400 mt-1 pl-10">
            {t("전사 임직원의 전자결재 승인 시 적용될 도장 날인 및 자필 서명 정책을 설정합니다.")}
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-md hover:shadow-indigo-500/25"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? t("저장 중...") : t("정책 저장")}</span>
          </button>
        )}
      </div>

      {!canEdit && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{t("현재 계정은 조회 전용입니다. 정책 수정은 관리자(Master/Admin) 권한이 필요합니다.")}</span>
        </div>
      )}

      <PolicyOptionCards
        selectedMode={selectedMode}
        onSelectMode={(mode) => setSelectedMode(mode)}
        canEdit={canEdit}
      />

      {/* 금액 분기 모드 세부 기준 금액 설정 */}
      {selectedMode === "AMOUNT_THRESHOLD" && (
        <div className="p-4 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl space-y-2 animate-in fade-in">
          <label className="text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
            <BadgeDollarSign className="w-4 h-4 text-amber-600" />
            {t("자필 서명 필수 적용 기준 금액 (원)")}
          </label>
          <div className="flex items-center gap-3">
            <input
              type="number"
              value={thresholdAmount}
              onChange={(e) => setThresholdAmount(Math.max(0, Number(e.target.value)))}
              disabled={!canEdit}
              placeholder="10000000"
              className="p-2.5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-750 rounded-xl text-sm font-mono font-bold text-gray-900 dark:text-white w-64 focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
            <span className="text-xs text-gray-500 font-bold">
              = {formatCurrency(thresholdAmount)}
            </span>
          </div>
          <p className="text-[11px] text-amber-700 dark:text-amber-400">
            * {formatCurrency(thresholdAmount)} 미만의 기안서는 [도장 원클릭] 승인되며, {formatCurrency(thresholdAmount)} 이상의 고액 기안서는 결재 시 [자필 서명 패드]가 필수로 뜹니다.
          </p>
        </div>
      )}

      {/* 📋 양식별 승인 정책 오버라이드 */}
      <FormPolicyOverrideSection
        formPolicies={formPolicies}
        onFormPolicyChange={handleFormPolicyChange}
        canEdit={canEdit}
      />

      {/* 보조 정책 체크박스 */}
      <div className="p-4 bg-gray-50 dark:bg-neutral-950/60 border border-gray-200 dark:border-neutral-800 rounded-2xl space-y-3">
        <h4 className="text-xs font-bold text-gray-800 dark:text-neutral-200 flex items-center gap-1.5">
          <Stamp className="w-4 h-4 text-gray-500" />
          {t("기타 결재 보안 옵션")}
        </h4>
        <div className="space-y-2 text-xs">
          <label className="flex items-center gap-2 cursor-pointer text-gray-700 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={allowDrafterAutoStamp}
              onChange={(e) => canEdit && setAllowDrafterAutoStamp(e.target.checked)}
              disabled={!canEdit}
              className="rounded text-indigo-600 focus:ring-indigo-500"
            />
            <span>{t("기안서 작성 제출 시 기안자 도장/직인을 기안란에 자동 날인")}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-gray-700 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={requireCommentOnReject}
              onChange={(e) => canEdit && setRequireCommentOnReject(e.target.checked)}
              disabled={!canEdit}
              className="rounded text-indigo-600 focus:ring-indigo-500"
            />
            <span>{t("결재 반려 처리 시 반려 사유(의견) 입력을 필수로 강제")}</span>
          </label>
        </div>
      </div>

      <PolicyLivePreview
        selectedMode={selectedMode}
        thresholdAmount={thresholdAmount}
      />
    </div>
  );
}
