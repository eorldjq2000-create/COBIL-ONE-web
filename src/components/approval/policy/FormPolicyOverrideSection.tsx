"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Layers, FileText, BadgeDollarSign } from "lucide-react";
import type { ApprovalSignPolicyMode } from "@/types/approvalPolicy";

const FORM_TYPES = [
  { id: "기안서", label: "기안서 (일반 품의)", icon: FileText },
  { id: "휴가신청서", label: "휴가신청서 (근태/휴가)", icon: FileText },
  { id: "지출결의서", label: "지출결의서 (자금 지출)", icon: BadgeDollarSign },
  { id: "구매품의서", label: "구매품의서 (자재/발주)", icon: Layers },
];

interface FormPolicyOverrideSectionProps {
  formPolicies: Record<string, ApprovalSignPolicyMode>;
  onFormPolicyChange: (formId: string, mode: ApprovalSignPolicyMode | "DEFAULT") => void;
  canEdit: boolean;
}

export default function FormPolicyOverrideSection({
  formPolicies,
  onFormPolicyChange,
  canEdit,
}: FormPolicyOverrideSectionProps) {
  const { t } = useLanguage();

  return (
    <div className="p-5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl space-y-4 shadow-sm">
      <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
        <div>
          <h4 className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-600" />
            {t("결재 양식별 승인 정책 개별 지정 (선택 사항)")}
          </h4>
          <p className="text-[11px] text-gray-400 mt-0.5">
            {t("특정 양식에 대해 전사 기본 정책과 다른 승인 방식을 적용할 수 있습니다. (미지정 시 전사 기본 정책 적용)")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {FORM_TYPES.map((form) => {
          const currentFormMode = formPolicies[form.id] || "DEFAULT";
          const FormIcon = form.icon;

          return (
            <div key={form.id} className="p-3 bg-gray-50 dark:bg-neutral-950 rounded-xl border border-gray-150 dark:border-neutral-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FormIcon className="w-3.5 h-3.5 text-gray-500" />
                <span className="text-xs font-bold text-gray-800 dark:text-neutral-200">{t(form.label)}</span>
              </div>

              <select
                value={currentFormMode}
                onChange={(e) => onFormPolicyChange(form.id, e.target.value as any)}
                disabled={!canEdit}
                className="text-xs font-bold p-1.5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-750 rounded-lg text-gray-800 dark:text-neutral-200 focus:ring-2 focus:ring-indigo-500"
              >
                <option value="DEFAULT">{t("전사 기본 정책 따름")}</option>
                <option value="STAMP_ONLY">{t("⚡ 도장 원클릭 승인")}</option>
                <option value="SIGNATURE_REQUIRED">{t("🔒 자필 서명 필수")}</option>
                <option value="FLEXIBLE">{t("🎯 도장/서명 자율 선택")}</option>
              </select>
            </div>
          );
        })}
      </div>
    </div>
  );
}
