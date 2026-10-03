"use client";

import React from 'react';
import { X, ArrowUp, ArrowDown } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useApprovalFormBridge } from './ExpenseAccountSelect';
import { ParallelStepControls, BundleButton } from './ParallelStepControls';
import { approvalLineBridge, type ApprovalFormStepItem, type ParallelFormStep } from './useApprovalFormData';

const singlePill = [
  "flex items-center gap-1.5 bg-indigo-100 dark:bg-indigo-800 text-indigo-800",
  "dark:text-indigo-200 px-3 py-1.5 rounded-full text-xs font-bold border border-indigo-200 dark:border-indigo-700"
].join(" ");
const multiPill = [
  "flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-900/60 text-indigo-900",
  "dark:text-indigo-200 px-2.5 py-1 rounded-full text-xs font-semibold border border-indigo-200 dark:border-indigo-700"
].join(" ");
const selectCls = [
  "w-full p-2 rounded-xl border border-gray-200 dark:border-neutral-700",
  "bg-white dark:bg-neutral-900 text-xs font-bold text-gray-700 dark:text-gray-300"
].join(" ");

interface ApproverLineSelectorProps {
  availableStaff: Record<string, unknown>[];
  selectedApproverIds: ApprovalFormStepItem[];
  onSelectApprover: (uid: string) => void;
  onRemoveApprover: (uid: string) => void;
  userBranch?: string;
}

export function ApproverLineSelector({
  availableStaff, selectedApproverIds, onSelectApprover, onRemoveApprover, userBranch,
}: ApproverLineSelectorProps) {
  const { t } = useLanguage();
  const { docType } = useApprovalFormBridge();
  const canParallel = docType !== '휴가신청서';

  const allSelectedUids = selectedApproverIds.flatMap((s) => (typeof s === 'string' ? [s] : s.uids));
  const hasParallel = selectedApproverIds.some((s) => typeof s !== 'string');

  const handleBundle = (currIndex: number) => {
    if (currIndex <= 0) return;
    approvalLineBridge.setLine((prev) => {
      const next = [...prev];
      const prevStep = next[currIndex - 1];
      const currStep = next[currIndex];
      const currUids = typeof currStep === 'string' ? [currStep] : currStep.uids;
      let newPrevStep: ParallelFormStep;

      if (typeof prevStep === 'string') {
        newPrevStep = { mode: 'ALL', uids: [prevStep, ...currUids] };
      } else {
        if (prevStep.uids.length + currUids.length > 5) return prev;
        newPrevStep = { ...prevStep, uids: [...prevStep.uids, ...currUids] };
      }
      next.splice(currIndex - 1, 2, newPrevStep);
      return next;
    });
  };

  const handleUnbundle = (index: number) => {
    approvalLineBridge.setLine((prev) => {
      const target = prev[index];
      if (typeof target === 'string') return prev;
      const next = [...prev];
      next.splice(index, 1, ...target.uids);
      return next;
    });
  };

  const handleModeChange = (index: number, mode: 'ALL' | 'ANY') => {
    approvalLineBridge.setLine((prev) => {
      const target = prev[index];
      if (typeof target === 'string') return prev;
      const next = [...prev];
      next[index] = { ...target, mode };
      return next;
    });
  };

  const handleMove = (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= selectedApproverIds.length) return;
    approvalLineBridge.setLine((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIdx];
      next[targetIdx] = temp;
      return next;
    });
  };

  const renderMoveBtns = (index: number) => {
    const isLast = index === selectedApproverIds.length - 1;
    return (
      <div className="flex items-center gap-0.5 ml-auto">
        <button type="button" disabled={index === 0} onClick={() => handleMove(index, -1)} className="p-1 hover:text-indigo-600 disabled:opacity-30">
          <ArrowUp className="w-3 h-3" />
        </button>
        <button type="button" disabled={isLast} onClick={() => handleMove(index, 1)} className="p-1 hover:text-indigo-600 disabled:opacity-30">
          <ArrowDown className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <div className="border border-indigo-100 dark:border-indigo-900/30 rounded-2xl p-4 bg-indigo-50/50 dark:bg-indigo-900/10 space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-indigo-700 dark:text-indigo-400">
          {hasParallel ? t('결재선 지정 (합의 단계 포함 - 순서 수동 조정)') : t('다중 결재선 지정 (직급순 자동 정렬)')}
        </label>
      </div>

      <div className="space-y-2">
        {selectedApproverIds.map((step, index) => {
          if (typeof step === 'string') {
            const s = availableStaff.find((x) => x.id === step);
            return (
              <div key={step} className="flex items-center gap-2 flex-wrap">
                <div className={singlePill}>
                  <span className="opacity-50 text-[10px]">{index + 1}{t('차')}</span>
                  {String(s?.user_name || '')} {String(s?.rank || '')}
                  <button type="button" onClick={() => onRemoveApprover(step)} className="hover:text-red-500 ml-1">
                    <X className="w-3 h-3" />
                  </button>
                </div>
                {canParallel && index > 0 && <BundleButton onBundle={() => handleBundle(index)} />}
                {hasParallel && renderMoveBtns(index)}
              </div>
            );
          }

          return (
            <div
              key={`parallel-${index}`}
              className="p-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white/60 dark:bg-neutral-900/60 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">{index + 1}{t('차')}</span>
                {hasParallel && renderMoveBtns(index)}
              </div>
              <div className="flex gap-2 flex-wrap items-center">
                {step.uids.map((uid) => {
                  const s = availableStaff.find((x) => x.id === uid);
                  return (
                    <div key={uid} className={multiPill}>
                      {String(s?.user_name || '')} {String(s?.rank || '')}
                      <button type="button" onClick={() => onRemoveApprover(uid)} className="hover:text-red-500 ml-1">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
              <ParallelStepControls
                mode={step.mode}
                approverCount={step.uids.length}
                onModeChange={(m) => handleModeChange(index, m)}
                onUnbundle={() => handleUnbundle(index)}
              />
            </div>
          );
        })}

        {selectedApproverIds.length === 0 && (
          availableStaff.length > 0 ? (
            <span className="text-xs text-red-500 font-bold">{t('결재자를 1명 이상 추가해주세요.')}</span>
          ) : (
            <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">
              {t('💡 지정할 동료가 없는 1인 기업은 대표님 단독 승인으로 처리됩니다.')}
            </span>
          )
        )}
      </div>

      <select
        value=""
        onChange={(e) => onSelectApprover(e.target.value)}
        className={selectCls}
      >
        <option value="">{t('+ 결재자 추가 (동일 지점 상급자 / 본사 임원)')}</option>
        {availableStaff
          .filter((s) => !allSelectedUids.includes(String(s.id)))
          .map((s) => (
            <option key={String(s.id)} value={String(s.id)}>
              {s.branch !== userBranch ? `[${String(s.branch)}] ` : ''}
              {String(s.user_name)} {String(s.rank)}
            </option>
          ))}
      </select>
    </div>
  );
}
