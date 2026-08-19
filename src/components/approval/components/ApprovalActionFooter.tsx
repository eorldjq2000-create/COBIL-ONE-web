"use client";

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { Send } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

const DigitalSignaturePad = dynamic(() => import('../DigitalSignaturePad'), {
  ssr: false,
  loading: () => (
    <div className="h-44 flex items-center justify-center text-sm text-neutral-400 animate-pulse">
      서명 패드 로딩 중...
    </div>
  ),
});

interface ApprovalActionFooterProps {
  comment: string;
  setComment: (val: string) => void;
  processing: boolean;
  onAction: (action: "APPROVED" | "REJECTED", signatureDataUrl?: string) => Promise<void>;
}

export default function ApprovalActionFooter({
  comment,
  setComment,
  processing,
  onAction,
}: ApprovalActionFooterProps) {
  const { t } = useLanguage();
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');

  const handleApproveClick = () => {
    if (!signatureDataUrl) {
      setShowSignaturePad(true);
      toast.error(t('전자서명 날인 후 승인할 수 있습니다.') || '전자서명 날인 후 승인할 수 있습니다.');
      return;
    }
    onAction('APPROVED', signatureDataUrl);
  };

  const handleSaveSignature = (dataUrl: string) => {
    setSignatureDataUrl(dataUrl);
    toast.success(t('서명이 적용되었습니다.') || '서명이 적용되었습니다.');
  };

  const handleClearSignature = () => {
    setSignatureDataUrl('');
  };

  return (
    <div className="p-4 bg-gray-50/80 dark:bg-neutral-950/80 border-t dark:border-neutral-850 shrink-0 space-y-3">
      {showSignaturePad && (
        <div className="flex justify-center pb-2">
          <DigitalSignaturePad
            onSaveSignature={handleSaveSignature}
            onClear={handleClearSignature}
          />
        </div>
      )}
      <input 
        type="text" 
        placeholder={t('결재/반려 의견 (반려 시 필수 입력)...') || '결재/반려 의견 (반려 시 필수 입력)...'} 
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        disabled={processing}
        className="w-full text-xs p-2.5 border border-gray-200 dark:border-neutral-750 rounded-xl bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
      />
      <div className="flex gap-2">
        <button 
          onClick={() => onAction('REJECTED')}
          disabled={processing}
          className="flex-1 py-2.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 font-extrabold rounded-xl text-xs transition disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer"
        >
          {processing ? '처리 중...' : (t('app.btnReject') || '반려')}
        </button>
        <button 
          onClick={handleApproveClick}
          disabled={processing}
          className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs shadow-md transition disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" /> {processing ? '처리 중...' : (t('app.btnApprove') || '결재 승인')}
        </button>
      </div>
    </div>
  );
}
