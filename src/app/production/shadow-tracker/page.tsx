'use client';

import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, UploadCloud, FileSpreadsheet, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { useShadowTracker } from '@/hooks/useShadowTracker';

export default function ShadowTrackerPage() {
  const { t } = useLanguage();
  const { erpDb, isUploading, matchResult, handleExcelUpload } = useShadowTracker();

  return (
    <SubscriptionGuard moduleId="production">
      <div className="p-8 max-w-6xl mx-auto space-y-8">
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
                <p className="text-xs text-neutral-400 mt-1">.xlsx, .csv 파일 지원</p>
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
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                        <th className="py-3 px-3">{t('공정 ID')}</th>
                        <th className="py-3 px-3">{t('작업자')}</th>
                        <th className="py-3 px-3">{t('섀도우 상태')}</th>
                        <th className="py-3 px-3">{t('ERP 상태')}</th>
                        <th className="py-3 px-3 text-center">{t('대조 검증')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                      {matchResult.map((res, i) => (
                        <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                          <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{res.processId}</td>
                          <td className="py-3 px-3">{res.worker}</td>
                          <td className="py-3 px-3 font-bold">{res.status}</td>
                          <td className="py-3 px-3 font-bold text-indigo-600 dark:text-indigo-400">{res.erpStatus}</td>
                          <td className="py-3 px-3 text-center">
                            {res.matchStatus === 'MATCH' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 font-bold"><CheckCircle2 className="w-4 h-4" /> {t('일치')}</span>
                            ) : res.matchStatus === 'MISMATCH' ? (
                              <span className="inline-flex items-center gap-1 text-amber-600 font-bold"><AlertTriangle className="w-4 h-4" /> {t('상태 불일치')}</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-rose-600 font-bold"><XCircle className="w-4 h-4" /> {t('ERP 누락')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </SubscriptionGuard>
  );
}
