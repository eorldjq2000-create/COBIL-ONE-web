'use client';

import React from 'react';
import { ArrowLeft, UploadCloud, FileSpreadsheet, CheckCircle2, XCircle, AlertTriangle, AlertCircle } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { useShadowTracker } from '@/hooks/useShadowTracker';

export default function ShadowTrackerContent() {
  const { t } = useLanguage();
  const { erpDb, isUploading, matchResult, skippedRowCount, handleExcelUpload } = useShadowTracker();

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8 font-jakarta">
      <div className="flex items-center gap-4">
        <Link href="/production" className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition">
          <ArrowLeft className="w-6 h-6 text-neutral-500" />
        </Link>
        <div>
          <h1 className="text-3xl font-black text-neutral-900 dark:text-white">{t('섀도우 데이터 매칭 트래커')}</h1>
          <p className="text-sm text-neutral-500 mt-1">{t('현장 수동 엑셀 장부와 ERP 원장 DB 간의 데이터 무결성을 검증합니다.')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg">
                <FileSpreadsheet className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h3 className="font-bold text-lg text-neutral-900 dark:text-white">{t('현장 엑셀 파일 검증')}</h3>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">
              {t('실무자가 현장에서 작성한 그림자 장부(.xlsx)를 업로드하여 ERP 실시간 데이터와 불일치 지점을 색출합니다.')}
            </p>
            
            <div className="relative border-2 border-dashed border-neutral-300 dark:border-neutral-700 rounded-xl p-8 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors text-center cursor-pointer group">
              <input 
                type="file" 
                accept=".xlsx, .xls, .csv" 
                onChange={handleExcelUpload}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" 
                disabled={isUploading}
              />
              <UploadCloud className="w-10 h-10 text-neutral-400 mx-auto mb-2 group-hover:scale-110 transition-transform" />
              <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">
                {isUploading ? t('ERP 원장 대조 진행 중...') : t('엑셀 파일 선택 또는 드래그')}
              </p>
              <p className="text-xs text-neutral-400 mt-1">.xlsx, .csv {t('파일 지원')}</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 shadow-sm space-y-4">
            <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 pb-4">
              {t('ERP 데이터 무결성 대조 결과')}
            </h3>

            {!matchResult ? (
              <div className="p-12 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
                <FileSpreadsheet className="w-10 h-10 text-neutral-400 mx-auto" />
                <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('검증할 엑셀 장부 파일을 업로드해 주세요.')}</p>
                <p className="text-xs text-neutral-400">{t('현재 등록된 ERP 생산 공지 오더 데이터 수')}: {erpDb.length}{t('건')}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* 4분류 요약 통계 */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                  <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 rounded-xl">
                    <div className="text-neutral-400 text-[11px]">{t('일치')}</div>
                    <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">{matchResult.matchedCount}{t('건')}</div>
                  </div>
                  <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 rounded-xl">
                    <div className="text-neutral-400 text-[11px]">{t('수량 차이')}</div>
                    <div className="text-base font-extrabold text-amber-600 dark:text-amber-400">{matchResult.qtyMismatchCount}{t('건')}</div>
                  </div>
                  <div className="p-2.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 rounded-xl">
                    <div className="text-neutral-400 text-[11px]">{t('ERP에만 있음')}</div>
                    <div className="text-base font-extrabold text-rose-600 dark:text-rose-400">{matchResult.erpOnlyCount}{t('건')}</div>
                  </div>
                  <div className="p-2.5 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/40 rounded-xl">
                    <div className="text-neutral-400 text-[11px]">{t('현장에만 있음')}</div>
                    <div className="text-base font-extrabold text-blue-600 dark:text-blue-400">{matchResult.shadowOnlyCount}{t('건')}</div>
                  </div>
                </div>

                {/* 건너뛴 행 안내 */}
                {skippedRowCount > 0 && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{t('비정상 데이터 또는 수량 미기재로 건너뛴 행')}: <strong>{skippedRowCount}{t('건')}</strong></span>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                        <th className="py-3 px-3">{t('지시/공정 ID')}</th>
                        <th className="py-3 px-3">{t('품목 / 작업자')}</th>
                        <th className="py-3 px-3">{t('현장 실적')}</th>
                        <th className="py-3 px-3">{t('ERP 지시')}</th>
                        <th className="py-3 px-3 text-center">{t('대조 검증')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                      {matchResult.items.map((res, i) => (
                        <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                          <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{res.processId}</td>
                          <td className="py-3 px-3">
                            {res.item_name || res.item_code
                              ? `${res.item_name || ''}${res.item_code ? ` (${res.item_code})` : ''}`
                              : (res.worker || '-')}
                          </td>
                          <td className="py-3 px-3 font-bold">
                            {res.shadowQty !== undefined ? `${res.shadowQty}${t('개')}` : '-'}
                          </td>
                          <td className="py-3 px-3 font-bold text-indigo-600 dark:text-indigo-400">
                            {res.erpQty !== undefined ? `${res.erpQty}${t('개')}` : '-'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            {res.matchStatus === 'MATCH' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                                <CheckCircle2 className="w-4 h-4" /> {t('일치')}
                              </span>
                            ) : res.matchStatus === 'QTY_MISMATCH' ? (
                              <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                                <AlertTriangle className="w-4 h-4" /> {t('수량 차이')}
                              </span>
                            ) : res.matchStatus === 'ERP_ONLY' ? (
                              <span className="inline-flex items-center gap-1 text-rose-600 font-bold">
                                <XCircle className="w-4 h-4" /> {t('ERP에만 있음')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-blue-600 font-bold">
                                <AlertCircle className="w-4 h-4" /> {t('현장에만 있음')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
