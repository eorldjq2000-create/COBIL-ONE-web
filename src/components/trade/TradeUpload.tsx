import React from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import TradePending from './TradePending';
import type { TradeAccessView } from './tradeDocList.logic';
import type { UploadStep } from './tradeUpload.logic';

export interface TradeUploadProps {
  t: (k: string) => string;
  access: TradeAccessView;
  lcs: { id: string; lcNumber: string }[];
  step: UploadStep;
  errorCode?: string | null;
  errorMessage?: string | null;
  estimate: { pageCount: number; estimatedCoins: number; freeTrialLeft: number } | null;
  busy: boolean;
  onUpload: (input: { docType: string; files: File[]; lcId: string | null }) => void;
  onStartRead: () => void;
  onClose: () => void;
}

export default function TradeUpload(props: TradeUploadProps) {
  const { t, onClose } = props;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
        <div className="w-full max-w-lg bg-white dark:bg-neutral-950 rounded-lg shadow-xl flex flex-col p-6 space-y-4">
          <div className="flex items-center justify-between border-b pb-3">
            <h2 className="text-lg font-bold text-gray-900 dark:text-neutral-100">{t('무역 서류')}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('닫기')}
              className="text-gray-400 hover:text-gray-600 dark:text-neutral-400 p-2 min-h-[44px] min-w-[44px]"
            >
              ✕
            </button>
          </div>
          <TradePending t={t} message="무역 서류 업로드 및 AI 인식 기능은 준비 중입니다." />
          <div className="flex justify-end pt-2 border-t">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 border border-gray-300 rounded-md text-gray-700 dark:text-neutral-300 hover:bg-gray-50"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
