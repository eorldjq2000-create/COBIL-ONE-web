'use client';

import React from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { DrawingDoc } from '@/lib/production/ecos/types';
import { X, FileText, Download, ExternalLink } from 'lucide-react';

interface DrawingPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  drawing: DrawingDoc | null;
}

export default function DrawingPreviewModal({ isOpen, onClose, drawing }: DrawingPreviewModalProps) {
  const { t } = useLanguage();

  if (!isOpen || !drawing) return null;

  const fileName = drawing.file?.name || t('도면 파일');
  const fileId = (drawing as any).file_object_id || drawing.file?.id;
  const fileUrl = drawing.file?.url || (fileId ? `/api/v2/files/${fileId}/download` : undefined);
  const isPdf = fileName.toLowerCase().endsWith('.pdf');

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-jakarta">
        <div className="relative w-full max-w-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh]">
          <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {t('도면 미리보기')}
                </h2>
                <p className="text-xs text-neutral-500">
                  {t('개정')}: <span className="font-mono font-bold text-blue-600">{drawing.rev}</span> | {drawing.item_id}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
              aria-label={t('닫기')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 flex-1 overflow-y-auto flex flex-col items-center justify-center min-h-[300px] bg-neutral-50 dark:bg-neutral-950/50">
            {fileUrl ? (
              isPdf ? (
                <iframe
                  src={fileUrl}
                  title={t('도면 미리보기')}
                  className="w-full h-80 rounded-lg border border-neutral-200 dark:border-neutral-800"
                />
              ) : (
                <img
                  src={fileUrl}
                  alt={t('도면 이미지')}
                  className="max-h-80 object-contain rounded-lg shadow-sm"
                />
              )
            ) : (
              <div className="text-center p-8 space-y-3">
                <div className="w-16 h-16 mx-auto rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <FileText className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-neutral-800 dark:text-neutral-200">{fileName}</p>
                  <p className="text-xs text-neutral-500">
                    {t('문서관리 모듈 저장소와 연동된 도면 파일입니다.')}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <span className="text-xs text-neutral-500 font-mono">
              {t('상태')}: <span className="font-semibold text-emerald-600">{drawing.status}</span>
            </span>
            <div className="flex items-center gap-2">
              {fileUrl && (
                <a
                  href={fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t('새 창에서 열기')}</span>
                </a>
              )}
              {fileUrl && (
                <a
                  href={fileUrl}
                  download={fileName}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-blue-700 shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('다운로드')}</span>
                </a>
              )}
              <button
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-neutral-200 dark:bg-neutral-800 text-xs font-semibold hover:bg-neutral-300 dark:hover:bg-neutral-700"
              >
                {t('닫기')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
