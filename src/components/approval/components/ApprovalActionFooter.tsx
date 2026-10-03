"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Check, X, ShieldAlert, Zap, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import DigitalSignaturePad from '../DigitalSignaturePad';
import ApprovalStampSignSelector from './ApprovalStampSignSelector';
import { ApprovalPolicyConfig } from '@/types/approvalPolicy';

interface ApprovalActionFooterProps {
  comment: string;
  setComment: (val: string) => void;
  processing: boolean;
  onAction: (action: "APPROVED" | "REJECTED", signatureDataUrl?: string) => Promise<void>;
  policy?: ApprovalPolicyConfig;
  docAmount?: number | null;
  docType?: string;
  userStampUrl?: string;
  userName?: string;
  onOpenStampUploader?: () => void;
  canWithdraw?: boolean;
  onWithdraw?: () => Promise<void>;
  touch?: boolean;
}

export default function ApprovalActionFooter({
  comment,
  setComment,
  processing,
  onAction,
  policy,
  docAmount,
  docType,
  userStampUrl,
  userName = '결재자',
  onOpenStampUploader,
  canWithdraw,
  onWithdraw,
  touch = false,
}: ApprovalActionFooterProps) {
  const { t, formatCurrency } = useLanguage();

  // 정책 모드 판별 (양식별 개별 정책 오버라이드 우선)
  const formOverrideMode = docType && policy?.form_policies ? policy.form_policies[docType] : undefined;
  const rawMode = formOverrideMode || policy?.signPolicyMode || 'FLEXIBLE';
  const threshold = policy?.thresholdAmount || 10000000;
  const isHighAmount = (docAmount || 0) >= threshold;

  const effectiveMode = rawMode === 'AMOUNT_THRESHOLD'
    ? (isHighAmount ? 'SIGNATURE_REQUIRED' : 'STAMP_ONLY')
    : rawMode;

  // 날인 수단 상태 ('STAMP' | 'SIGNATURE')
  const [signMethod, setSignMethod] = useState<'STAMP' | 'SIGNATURE'>(() => {
    if (effectiveMode === 'SIGNATURE_REQUIRED') return 'SIGNATURE';
    return userStampUrl ? 'STAMP' : 'SIGNATURE';
  });

  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');

  useEffect(() => {
    if (effectiveMode === 'SIGNATURE_REQUIRED') {
      setSignMethod('SIGNATURE');
    } else if (effectiveMode === 'STAMP_ONLY') {
      setSignMethod(userStampUrl ? 'STAMP' : 'SIGNATURE');
    }
  }, [effectiveMode, userStampUrl]);

  const handleApproveClick = () => {
    if (signMethod === 'STAMP') {
      const finalStamp = userStampUrl || undefined;
      onAction('APPROVED', finalStamp);
      return;
    }

    if (!signatureDataUrl) {
      toast.error(t('서명 패드에 서명을 작성해 주세요.') || '서명 패드에 서명을 작성해 주세요.');
      return;
    }
    onAction('APPROVED', signatureDataUrl);
  };

  const handleSaveSignature = (dataUrl: string) => {
    setSignatureDataUrl(dataUrl);
    toast.success(t('서명이 적용되었습니다.') || '서명이 적용되었습니다.');
  };

  const btnH = touch ? 'min-h-11 py-3' : 'py-2.5';

  return (
    <div className="p-4 bg-gray-50/90 dark:bg-neutral-950/90 border-t dark:border-neutral-850 shrink-0 space-y-3">
      {/* 1. 정책 안내 배지 (금액 분기인 경우) */}
      {rawMode === 'AMOUNT_THRESHOLD' && (
        <div className={`p-2.5 rounded-xl text-xs font-bold flex items-center justify-between border ${
          isHighAmount
            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
        }`}>
          <div className="flex items-center gap-1.5">
            {isHighAmount ? <ShieldAlert className="w-4 h-4 text-amber-600" /> : <Zap className="w-4 h-4 text-emerald-600" />}
            <span>
              {isHighAmount 
                ? t(`고액 기안 (${formatCurrency(threshold)} 이상) - 자필 서명 필수 정책 적용`) 
                : t(`일반/소액 기안 - 도장 원클릭 초고속 승인 적용`)}
            </span>
          </div>
          <span className="text-[10px] opacity-75 font-mono">
            {isHighAmount ? t('자필 서명 모드') : t('도장 날인 모드')}
          </span>
        </div>
      )}

      {/* 2. 도장/서명 방식 선택 및 도장 뷰 */}
      <ApprovalStampSignSelector
        effectiveMode={effectiveMode}
        signMethod={signMethod}
        setSignMethod={setSignMethod}
        userStampUrl={userStampUrl}
        userName={userName}
        onOpenStampUploader={onOpenStampUploader}
      />

      {/* 3. 서명 패드 (SIGNATURE 모드일 때 노출) */}
      {signMethod === 'SIGNATURE' && (
        <div className="flex justify-center">
          <DigitalSignaturePad
            onSaveSignature={handleSaveSignature}
            onChangeSignature={(url) => setSignatureDataUrl(url || '')}
            onClear={() => setSignatureDataUrl('')}
          />
        </div>
      )}

      {/* 4. 의견 입력창 */}
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={t("결재/반려 의견 (반려 시 필수 입력)...") || "결재/반려 의견 (반려 시 필수 입력)..."}
        className={[
          "w-full text-xs p-3 bg-white dark:bg-neutral-900 border border-gray-200",
          "dark:border-neutral-800 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white resize-none"
        ].join(" ")}
        rows={2}
      />

      {/* 5. 최종 결재/반려 액션 버튼 */}
      {(() => {
        const btnBase = "rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 disabled:opacity-50";
        return (
          <div className="flex gap-2">
            {canWithdraw && onWithdraw && (
              <button
                type="button"
                onClick={onWithdraw}
                disabled={processing}
                className={`${btnH} px-3 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 ${btnBase}`}
              >
                <RotateCcw className="w-4 h-4" /> {processing ? t('처리 중...') : t('회수')}
              </button>
            )}

            <button
              onClick={() => onAction("REJECTED")}
              disabled={processing}
              className={`flex-1 ${btnH} bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/60 text-red-600 dark:text-red-400 ${btnBase}`}
            >
              <X className="w-4 h-4" /> {processing ? '처리 중...' : (t('app.btnReject') || '반려')}
            </button>

            <button
              onClick={handleApproveClick}
              disabled={processing}
              className={`flex-1 ${btnH} bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-500/20 ${btnBase}`}
            >
              <Check className="w-4 h-4" /> {processing ? '처리 중...' : (t('app.btnApprove') || '결재 승인')}
            </button>
          </div>
        );
      })()}
    </div>
  );
}
