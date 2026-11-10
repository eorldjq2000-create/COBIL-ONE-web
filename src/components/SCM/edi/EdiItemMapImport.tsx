'use client';

import React, { useState } from 'react';
import { X, Upload, AlertCircle, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { importSummary, importRowMessage, commitErrorAction, type ImportPreviewResult } from './ediItemMap.logic';

interface EdiItemMapImportProps {
  isOpen: boolean;
  onClose: () => void;
  previewResult: ImportPreviewResult | null;
  isImporting: boolean;
  onPreview: (file: File) => Promise<{ ok: boolean; error?: string }>;
  onCommit: () => Promise<{ ok: boolean; error?: string; result?: { created: number; updated: number; errors: number } }>;
  onReset: () => void;
}

export default function EdiItemMapImport({
  isOpen,
  onClose,
  previewResult,
  isImporting,
  onPreview,
  onCommit,
  onReset,
}: EdiItemMapImportProps) {
  const { t } = useLanguage();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;
  const summary = importSummary(previewResult);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const res = await onPreview(file);
    if (!res.ok) {
      if (res.error === 'EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED') {
        setErrorMsg(t('품번 매핑 쓰기 엔드포인트 배포 전까지 엑셀 가져오기가 제한됩니다'));
      } else {
        setErrorMsg(commitErrorAction(res.error || '').message);
      }
    }
  };

  const handleCommit = async () => {
    setErrorMsg(null);
    const res = await onCommit();
    if (res.ok && res.result) {
      toast.success(`${t('새로')} ${res.result.created}·${t('바뀜')} ${res.result.updated} ${t('반영')}`);
      handleClose();
    } else if (res.error === 'EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED') {
      setErrorMsg(t('품번 매핑 쓰기 엔드포인트 배포 전까지 엑셀 가져오기가 제한됩니다'));
    } else {
      setErrorMsg(commitErrorAction(res.error || '').message);
    }
  };

  const handleClose = () => {
    onReset();
    setErrorMsg(null);
    onClose();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm">
        <div className="w-full h-full sm:h-auto sm:max-w-2xl bg-white dark:bg-zinc-900 sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xl flex flex-col max-h-[90vh]">
          <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
              {t('엑셀 가져오기')}
            </h3>
            <button
              type="button"
              onClick={handleClose}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {errorMsg && (
              <div className="p-3 text-xs rounded-lg bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {!previewResult ? (
              <div className="border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl p-8 text-center space-y-3">
                <Upload className="w-8 h-8 mx-auto text-zinc-400" />
                <p className="text-sm text-zinc-600 dark:text-zinc-400">{t('양식 열: 거래처 품번 · 우리 품목코드 · 단위')}</p>
                <label className="inline-flex items-center justify-center px-4 py-2 min-h-[44px] rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer">
                  {isImporting ? t('처리 중…') : t('파일을 선택하세요')}
                  <input type="file" accept=".xlsx" disabled={isImporting} onChange={handleFileChange} className="hidden" />
                </label>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">{t('새로')} {summary.newCount}</span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400">{t('바뀜')} {summary.updateCount}</span>
                    <span className="font-semibold text-red-600 dark:text-red-400">{t('오류')} {summary.errorCount}</span>
                  </div>
                  <label className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer min-h-[44px] flex items-center">
                    {t('파일 다시 올리기')}
                    <input type="file" accept=".xlsx" disabled={isImporting} onChange={handleFileChange} className="hidden" />
                  </label>
                </div>

                <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto"><table className="w-full text-xs">
                    <thead className="bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                      <tr>
                        <th className="py-2.5 px-3 text-left">{t('거래처 품번')}</th>
                        <th className="py-2.5 px-3 text-left hidden sm:table-cell">{t('우리 품목코드')}</th>
                        <th className="py-2.5 px-3 text-center">{t('단위')}</th>
                        <th className="py-2.5 px-3 text-center">{t('상태')}</th>
                        <th className="py-2.5 px-3 text-left">{t('사유')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {previewResult.rows.slice(0, 100).map((row, idx) => (
                        <tr key={`${row.partner_sku}-${idx}`} className={row.status === 'ERROR' ? 'bg-red-50/50 dark:bg-red-950/20' : ''}>
                          <td className="py-2 px-3 font-mono">
                            <div>{row.partner_sku || '—'}</div>
                            <div className="sm:hidden text-zinc-400">{row.sku_code}</div>
                          </td>
                          <td className="py-2 px-3 hidden sm:table-cell">{row.sku_code || '—'}</td>
                          <td className="py-2 px-3 text-center">{row.uom}</td>
                          <td className="py-2 px-3 text-center">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              row.status === 'NEW' ? 'bg-emerald-100 text-emerald-700' :
                              row.status === 'UPDATE' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
                            }`}>
                              {row.status === 'NEW' ? t('새로') : row.status === 'UPDATE' ? t('바뀜') : t('오류')}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-zinc-500">{importRowMessage(row.reason, row.note)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 p-4 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={handleClose}
              disabled={isImporting}
              className="px-4 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
            >
              {t('취소')}
            </button>
            <button
              type="button"
              disabled={!previewResult || summary.applyCount === 0 || isImporting}
              onClick={handleCommit}
              className="px-5 py-2 min-h-[44px] text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
            >
              {isImporting ? t('처리 중…') : `${t('오류 빼고 반영')} (${summary.applyCount})`}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
