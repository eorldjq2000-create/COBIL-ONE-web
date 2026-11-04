"use client";

import React from 'react';
import { X, Download, FileSpreadsheet, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { downloadSalesOrderImportTemplate } from '@/lib/excel/salesOrderImportTemplate';
import { useSalesOrderImport } from './useSalesOrderImport';
import { canCommit, formatPrice, getImportErrorMessage } from './salesOrderImport.logic';

interface SalesOrderImportPanelProps {
  onClose: () => void;
  onImported?: () => void;
}

export default function SalesOrderImportPanel({ onClose, onImported }: SalesOrderImportPanelProps) {
  const { t } = useLanguage();
  const {
    file, preview, errors, commitResult, isSubmitting,
    handleFileSelect, runPreview, runCommit, downloadErrors,
  } = useSalesOrderImport();

  const isCommitEnabled = canCommit({ preview, isSubmitting, errors });

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">{t('수주 엑셀 가져오기')}</h3>
            </div>
            <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-lg transition">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={downloadSalesOrderImportTemplate}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg hover:bg-neutral-100 transition shadow-sm"
              >
                <Download className="w-4 h-4 text-neutral-500" />
                {t('양식 다운로드')}
              </button>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept=".xlsx"
                  disabled={isSubmitting}
                  onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                  className="text-xs text-neutral-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-neutral-200 dark:file:bg-neutral-700 file:text-neutral-700 dark:file:text-neutral-200 hover:file:bg-neutral-300 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={runPreview}
                  disabled={!file || isSubmitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                >
                  {t('미리보기')}
                </button>
              </div>
            </div>

            {/* Error List */}
            {errors.length > 0 && (
              <div className="p-4 bg-red-50 dark:bg-red-950/30 rounded-xl border border-red-200 dark:border-red-900/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-red-700 dark:text-red-400 font-bold text-xs">
                    <AlertCircle className="w-4 h-4" />
                    <span>{t('오류 목록')} ({errors.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={downloadErrors}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-300 bg-white dark:bg-neutral-900 border border-red-300 dark:border-red-800 rounded hover:bg-red-50 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('오류 행 다운로드')}
                  </button>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 text-xs text-red-600 dark:text-red-400">
                  {errors.map((err, i) => (
                    <div key={`${err.row}-${err.code}-${i}`} className="flex items-center gap-2">
                      <span className="font-mono bg-red-100 dark:bg-red-900/50 px-1.5 py-0.5 rounded text-[11px]">{t('행')} {err.row}</span>
                      {err.key && <span className="font-mono text-neutral-500">[{err.key}]</span>}
                      <span>{getImportErrorMessage(err.code, t)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Preview Table */}
            {preview && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-neutral-500">
                  <span>{t('정상')} {preview.okCount} / {t('오류')} {preview.errorCount}</span>
                </div>
                <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                  <div className="overflow-x-auto"><table className="w-full text-xs text-left">
                    <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-semibold sticky top-0">
                      <tr>
                        <th className="p-2.5">{t('주문키')}</th>
                        <th className="p-2.5">{t('거래처명')}</th>
                        <th className="p-2.5">{t('납기일')}</th>
                        <th className="p-2.5 text-right">{t('품목 수')}</th>
                        <th className="p-2.5 text-right">{t('합계금액')}</th>
                        <th className="p-2.5 text-center">{t('상태')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {preview.orders.map((ord) => (
                        <tr key={ord.key} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                          <td className="p-2.5 font-mono">{ord.key}</td>
                          <td className="p-2.5 font-medium">{ord.clientName}</td>
                          <td className="p-2.5 font-mono">{ord.deliveryDate}</td>
                          <td className="p-2.5 text-right">{ord.itemCount}</td>
                          <td className="p-2.5 text-right font-mono">{formatPrice(ord.total)}</td>
                          <td className="p-2.5 text-center">
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {t('정상')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </div>
              </div>
            )}

            {/* Commit Result */}
            {commitResult && (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-900/50 space-y-2">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">{t('등록 완료')}: {commitResult.committed}</p>
                {commitResult.failed.length > 0 && (
                  <div className="space-y-1 text-xs text-red-600 dark:text-red-400">
                    {commitResult.failed.map((f, i) => (
                      <p key={`${f.key}-${i}`}>[{f.key}] {getImportErrorMessage(f.code, t)}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition">
              {t('닫기')}
            </button>
            <button
              type="button"
              disabled={!isCommitEnabled}
              onClick={() => runCommit(onImported)}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
            >
              {t('등록')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
