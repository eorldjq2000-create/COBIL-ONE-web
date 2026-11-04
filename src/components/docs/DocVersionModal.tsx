'use client';

import React from 'react';
import { Download, History, Upload, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString } from '@/lib/kst';
import { DocumentItem } from '@/lib/docs/docTypes';
import { formatBytes } from './docUiTypes';

interface DocVersionModalProps {
  doc: DocumentItem;
  canWrite: boolean;
  onClose: () => void;
  onDownloadVersion: (versionNum: number) => void;
  onNewVersion: () => void;
}

export default function DocVersionModal({
  doc,
  canWrite,
  onClose,
  onDownloadVersion,
  onNewVersion,
}: DocVersionModalProps) {
  const { t } = useLanguage();
  const versions = Array.from({ length: doc.current_version }, (_, i) => doc.current_version - i);

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-600" />
              {t('버전 기록')} — {doc.title}
            </h3>
            <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-3 text-xs max-h-96 overflow-y-auto">
            {versions.map((v) => {
              const isCurrent = v === doc.current_version;
              const dateStr = doc.updated_at ? toKstDateString(new Date(doc.updated_at)) : '-';

              return (
                <div
                  key={v}
                  className="flex items-center justify-between p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/40"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-sm text-indigo-600 dark:text-indigo-400">
                      v{v}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-neutral-800 dark:text-neutral-200">
                          {isCurrent ? doc.title : `${doc.title} (v${v})`}
                        </span>
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                            {t('최신')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        {dateStr} · {formatBytes(doc.size_bytes)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDownloadVersion(v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-neutral-800 hover:bg-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-lg shadow-2xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('내려받기')}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between px-5 py-3 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/20">
            {canWrite ? (
              <button
                type="button"
                onClick={() => { onClose(); onNewVersion(); }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                {t('새 버전 올리기')}
              </button>
            ) : <span />}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
