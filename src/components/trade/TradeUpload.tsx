import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { TradeAccessView, tradeErrorText } from './tradeDocList.logic';
import {
  allowedDocTypes, defaultDocType, canPickLc, validateFiles, stepLabel, estimateText, UploadStep,
} from './tradeUpload.logic';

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
  const { t, access, lcs, step, errorCode, errorMessage, estimate, busy, onUpload, onStartRead, onClose } = props;
  const types = allowedDocTypes(access);
  const [docType, setDocType] = useState<string>(defaultDocType(access) || 'BL');
  const [files, setFiles] = useState<File[]>([]);
  const [lcId, setLcId] = useState<string | null>(null);

  const fileVal = validateFiles(files, t);
  const isUploadDisabled = busy || files.length === 0 || !fileVal.ok;

  const handleClose = () => {
    if (busy && step !== 'READY' && step !== 'DONE' && step !== 'ERROR') return;
    onClose();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setFiles(Array.from(e.dataTransfer.files));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/50">
        <div className="w-full h-full sm:h-auto sm:max-w-lg bg-white dark:bg-neutral-950 sm:rounded-lg shadow-xl flex flex-col p-6 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between border-b pb-3 dark:border-neutral-800">
            <h2 className="text-lg font-bold text-gray-900 dark:text-neutral-100">{t('무역 서류')}</h2>
            <button type="button" onClick={handleClose} aria-label={t('닫기')}
              className="text-gray-400 hover:text-gray-600 dark:hover:text-neutral-300 p-2 min-h-[44px] min-w-[44px]">✕</button>
          </div>

          {errorCode && (
            <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded text-sm text-red-700 dark:text-red-300">
              {tradeErrorText(errorCode, t)}
              {errorMessage ? ` (${errorMessage})` : ''}
            </div>
          )}

          {step === 'READY' && estimate && (
            <div className="space-y-4">
              <div className="p-4 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg space-y-2">
                <div className="text-lg font-semibold text-blue-900 dark:text-blue-200">{estimateText(estimate, t)}</div>
                <p className="text-xs text-blue-700 dark:text-blue-300">{t('[읽기 시작]을 누르면 요금이 차감됩니다. 읽지 못하면 돌려드립니다.')}</p>
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <button type="button" onClick={handleClose}
                  className="min-h-[44px] px-4 py-2 border border-gray-300 dark:border-neutral-700 rounded-md text-gray-700 dark:text-neutral-300 hover:bg-gray-50 dark:hover:bg-neutral-800">
                  {t('나중에 읽기')}
                </button>
                <button type="button" onClick={onStartRead}
                  className="min-h-[44px] px-4 py-2 bg-blue-600 text-white rounded-md font-medium hover:bg-blue-700">
                  {t('읽기 시작')}
                </button>
              </div>
            </div>
          )}

          {(step === 'HASHING' || step === 'REGISTERING' || step === 'UPLOADING' || step === 'CHECKING' || step === 'EXTRACTING' || step === 'RETRYING') && (
            <div className="py-12 text-center space-y-3">
              <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm font-medium text-gray-700 dark:text-neutral-300">{stepLabel(step, t)}</p>
            </div>
          )}

          {step === 'DONE' && (
            <div className="py-8 text-center space-y-4">
              <p className="text-base font-semibold text-gray-800 dark:text-neutral-200">{t('서류 처리가 완료되었습니다.')}</p>
              <button type="button" onClick={handleClose}
                className="min-h-[44px] px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">
                {t('닫기')}
              </button>
            </div>
          )}

          {(step === 'IDLE' || (step === 'ERROR' && !estimate)) && (
            <form onSubmit={e => { e.preventDefault(); onUpload({ docType, files, lcId }); }} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-neutral-300 mb-1">{t('서류 종류')}</label>
                <div className="grid grid-cols-2 gap-2">
                  {types.map(typ => (
                    <label key={typ} className="flex items-center gap-2 p-2 border dark:border-neutral-800 rounded cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-900 text-sm">
                      <input type="radio" name="docType" value={typ} checked={docType === typ}
                        onChange={() => setDocType(typ)} />
                      <span>{typ === 'BL' ? t('B/L') : typ === 'INVOICE' ? t('상업송장') : typ === 'PACKING' ? t('포장명세서') : t('자동 분류 전')}</span>
                    </label>
                  ))}
                </div>
              </div>

              {canPickLc(access) && lcs.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-neutral-300 mb-1">{t('신용장 선택 (선택 사항)')}</label>
                  <select aria-label={t('신용장')} value={lcId || ''} onChange={e => setLcId(e.target.value || null)}
                    className="w-full min-h-[44px] p-2 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100">
                    <option value="">{t('선택 안 함')}</option>
                    {lcs.map(l => <option key={l.id} value={l.id}>{l.lcNumber}</option>)}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-neutral-300 mb-1">{t('파일 선택')}</label>
                <div onDragOver={e => e.preventDefault()} onDrop={handleDrop}
                  className="border-2 border-dashed border-gray-300 dark:border-neutral-700 rounded-lg p-4 text-center hover:border-blue-500">
                  <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/png,image/jpeg"
                    onChange={e => { if (e.target.files) setFiles(Array.from(e.target.files)); }}
                    className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100" />
                  <p className="text-xs text-gray-400 mt-2">{t('PDF 1개 또는 사진 20장까지 (합계 15MB)')}</p>
                </div>
                {files.length > 0 && !fileVal.ok && (
                  <p className="text-xs text-red-600 mt-1">{fileVal.message}</p>
                )}
                {files.length > 0 && fileVal.ok && (
                  <p className="text-xs text-green-600 mt-1">{t('{n}개 파일 선택됨').replace('{n}', String(files.length))}</p>
                )}
              </div>

              <div className="p-3 bg-gray-50 dark:bg-neutral-900 rounded text-xs text-gray-500 dark:text-neutral-400 leading-relaxed">
                {t('모든 서류 원본은 Google Gemini 로 전송되고, 의심 칸을 다시 읽을 때는 PDF 전체와 추출 전문이 Upstage 로 전송될 수 있습니다. 보존·학습 조건은 각 사 약관을 따릅니다.')}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t dark:border-neutral-800">
                <button type="button" onClick={handleClose}
                  className="min-h-[44px] px-4 py-2 border border-gray-300 dark:border-neutral-700 rounded-md text-gray-700 dark:text-neutral-300 hover:bg-gray-50 dark:hover:bg-neutral-800">
                  {t('취소')}
                </button>
                <button type="submit" disabled={isUploadDisabled}
                  className="min-h-[44px] px-4 py-2 bg-blue-600 text-white rounded-md font-medium hover:bg-blue-700 disabled:opacity-50">
                  {t('올리기')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
