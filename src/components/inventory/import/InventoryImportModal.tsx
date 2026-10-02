'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, Download, Check, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useInventoryImport } from '@/hooks/inventory/useInventoryImport';
import ImportPreviewTable from './ImportPreviewTable';
import { IMPORT_FIELDS, IMPORT_FIELD_DEFINITIONS } from '@/lib/inventory/importColumns';

interface InventoryImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  listId: string;
  folderId: string;
  folderType?: 'GENERAL' | 'CONSUMABLE';
  onSuccess?: () => void;
  initialFile?: File | null;
}

const modalBoxClass =
  'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 ' +
  'rounded-xl shadow-2xl w-full max-w-4xl flex flex-col max-h-[90vh] overflow-hidden';

const fileLabelClass =
  'flex items-center gap-2 px-4 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 ' +
  'text-neutral-700 dark:text-neutral-300 rounded-lg cursor-pointer text-sm font-medium border border-neutral-300';

const errBtnClass =
  'flex items-center gap-1.5 px-3 py-2 text-xs md:text-sm font-medium ' +
  'text-red-700 bg-red-100 hover:bg-red-200 rounded-lg border border-red-300';

const submitBtnClass =
  'flex items-center gap-1.5 px-4 py-2 text-xs md:text-sm font-medium ' +
  'text-white bg-blue-600 hover:bg-blue-700 disabled:bg-neutral-400 rounded-lg shadow-sm';

export default function InventoryImportModal({
  isOpen, onClose, listId, folderId, folderType = 'GENERAL', onSuccess, initialFile,
}: InventoryImportModalProps) {
  const { t } = useLanguage();
  const [mounted, setMounted] = useState(false);

  const {
    file, loading, previewData, customMapping, selectFile, updateMapping, executeCommit, downloadErrorRows, reset,
  } = useInventoryImport({
    listId, folderId, folderType,
    onSuccess: () => { onSuccess?.(); handleClose(); },
  });

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (isOpen && initialFile && !file) selectFile(initialFile);
  }, [isOpen, initialFile, file, selectFile]);

  const handleClose = () => { reset(); onClose(); };
  if (!isOpen || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className={modalBoxClass}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('엑셀 일괄 등록 및 미리보기')}</h2>
          </div>
          <button onClick={handleClose} className="p-1 rounded-lg text-neutral-400 hover:text-neutral-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1 min-h-0">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <label className={fileLabelClass}>
              <Upload className="w-4 h-4" />
              <span>{file ? t('다른 파일 선택') : t('엑셀 파일 선택')}</span>
              <input
                type="file" accept=".xlsx, .xls" className="hidden" disabled={loading}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) selectFile(f); }}
              />
            </label>
            {file && (
              <span className="text-xs md:text-sm text-neutral-600 dark:text-neutral-400 truncate">
                {file.name} ({(file.size / 1024).toFixed(1)} KB)
              </span>
            )}
            {loading && (
              <div className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 ml-auto">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>{t('처리 중...')}</span>
              </div>
            )}
          </div>

          {previewData && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="p-2.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-center">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('총 행 수')}</p>
                <p className="text-base font-bold text-neutral-900 dark:text-white">{previewData.summary.total}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-center">
                <p className="text-xs text-emerald-600 dark:text-emerald-400">{t('정상')}</p>
                <p className="text-base font-bold text-emerald-700 dark:text-emerald-300">{previewData.summary.valid}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-center">
                <p className="text-xs text-red-600 dark:text-red-400">{t('오류')}</p>
                <p className="text-base font-bold text-red-700 dark:text-red-300">{previewData.summary.invalid}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-center">
                <p className="text-xs text-blue-600 dark:text-blue-400">{t('신규')}</p>
                <p className="text-base font-bold text-blue-700 dark:text-blue-300">{previewData.summary.new}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-center">
                <p className="text-xs text-purple-600 dark:text-purple-400">{t('기존 합산')}</p>
                <p className="text-base font-bold text-purple-700 dark:text-purple-300">{previewData.summary.update}</p>
              </div>
            </div>
          )}

          {previewData && previewData.headers.length > 0 && (
            <div className="p-4 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/30 space-y-3">
              <h3 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider">
                {t('열 맞추기 (컬럼 매핑)')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {previewData.headers.map((h) => (
                  <div key={h} className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400 truncate" title={h}>
                      {h}
                    </span>
                    <select
                      value={customMapping[h] ?? ''}
                      disabled={loading}
                      onChange={(e) => updateMapping(h, e.target.value || null)}
                      className="text-xs py-1.5 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800"
                    >
                      <option value="">{t('매핑 안 함 (제외)')}</option>
                      {IMPORT_FIELDS.map((f) => (
                        <option key={f} value={f}>{IMPORT_FIELD_DEFINITIONS[f].label} ({f})</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {previewData && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider">
                {t('데이터 미리보기')}
              </h3>
              <ImportPreviewTable rows={previewData.rows} />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-neutral-200 bg-neutral-50">
          <div>
            {previewData && previewData.summary.invalid > 0 && (
              <button type="button" onClick={downloadErrorRows} className={errBtnClass}>
                <Download className="w-4 h-4" />
                <span>{t('오류 행 엑셀 받기')} ({previewData.summary.invalid}건)</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs md:text-sm font-medium text-neutral-700 bg-white hover:bg-neutral-100 rounded-lg border border-neutral-300"
            >
              {t('취소')}
            </button>
            <button
              type="button"
              disabled={loading || !previewData || previewData.summary.valid === 0}
              onClick={executeCommit}
              className={submitBtnClass}
            >
              <Check className="w-4 h-4" />
              <span>{t('정상 행만 등록')} {previewData ? `(${previewData.summary.valid}건)` : ''}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
