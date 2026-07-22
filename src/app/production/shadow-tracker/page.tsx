'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, UploadCloud, FileSpreadsheet, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";

// 가상 데이터 (원장 데이터베이스)
const MOCK_ERP_DB = [
  { processId: 'PRC-001', worker: '홍길동', status: 'COMPLETED', date: '2026-07-18' },
  { processId: 'PRC-002', worker: '김철수', status: 'IN_PROGRESS', date: '2026-07-18' },
  { processId: 'PRC-004', worker: '이영희', status: 'COMPLETED', date: '2026-07-18' }
];

export default function ShadowTrackerPage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const [isUploading, setIsUploading] = useState(false);
  const [matchResult, setMatchResult] = useState<any[] | null>(null);

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    
    setIsUploading(true);
    
    // 엑셀 파싱 시뮬레이션 (섀도우 장부)
    setTimeout(() => {
      // 현장 작업자가 수기로 적은 엑셀 내용 시뮬레이션
      const shadowData = [
        { processId: 'PRC-001', worker: '홍길동', status: 'COMPLETED' }, // 일치
        { processId: 'PRC-002', worker: '김철수', status: 'COMPLETED' }, // 상태 불일치 (ERP는 진행중인데 수기는 완료)
        { processId: 'PRC-003', worker: '박지성', status: 'COMPLETED' }, // ERP 누락 (섀도우에만 존재)
      ];

      // 대조(Reconciliation) 로직
      const results = shadowData.map(shadowItem => {
        const erpItem = MOCK_ERP_DB.find(db => db.processId === shadowItem.processId);
        if (!erpItem) {
          return { ...shadowItem, matchStatus: 'MISSING_IN_ERP', erpStatus: '없음' };
        }
        if (erpItem.status !== shadowItem.status) {
          return { ...shadowItem, matchStatus: 'MISMATCH', erpStatus: erpItem.status };
        }
        return { ...shadowItem, matchStatus: 'MATCH', erpStatus: erpItem.status };
      });
      
      // ERP에만 있고 섀도우에 없는 항목도 추가 검출
      MOCK_ERP_DB.forEach(erpItem => {
        const shadowItem = shadowData.find(s => s.processId === erpItem.processId);
        if (!shadowItem) {
          results.push({
            processId: erpItem.processId,
            worker: erpItem.worker,
            status: '없음',
            matchStatus: 'MISSING_IN_SHADOW',
            erpStatus: erpItem.status
          });
        }
      });

      setMatchResult(results);
      setIsUploading(false);
    }, 1500);
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="p-8 max-w-6xl mx-auto">
        <div className="flex items-center gap-4 mb-8">
          <Link href="/production/routing" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
            <ArrowLeft className="w-6 h-6 text-gray-500" />
          </Link>
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('섀도우 데이터 매칭 트래커')}</h1>
            <p className="text-sm text-gray-500 mt-1">{t('현장 수동 엑셀 장부와 ERP 원장 DB 간의 데이터 무결성을 검증합니다.')}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* 업로드 패널 */}
          <div className="lg:col-span-1">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 p-6 shadow-sm">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg">
                  <FileSpreadsheet className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                </div>
                <h3 className="font-bold text-lg dark:text-white">{t('현장 엑셀 파일 검증')}</h3>
              </div>
              <p className="text-sm text-gray-500 dark:text-neutral-400 mb-6">
                {t('실무자가 태블릿(ERP) 입력을 누락하고 이중으로 작성한 그림자 장부(.xlsx)를 업로드하여 불일치 지점을 색출합니다.')}</p>
              
              <div className="relative border-2 border-dashed border-gray-300 dark:border-neutral-700 rounded-xl p-8 hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors text-center cursor-pointer group">
                <input 
                  type="file" 
                  accept=".xlsx, .xls, .csv" 
                  onChange={handleExcelUpload}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" 
                  disabled={isUploading}
                />
                <UploadCloud className={`w-10 h-10 mx-auto mb-3 ${isUploading ? 'text-indigo-400 animate-bounce' : 'text-gray-400 group-hover:text-indigo-500'} transition-colors`} />
                <p className="font-semibold text-gray-700 dark:text-gray-300">
                  {isUploading ? '교차 검증 분석 중...' : '클릭하여 파일 업로드'}
                </p>
                <p className="text-xs text-gray-400 mt-1">{t('또는 드래그 앤 드롭')}</p>
              </div>
            </div>
          </div>

          {/* 대조 결과 패널 */}
          <div className="lg:col-span-2">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 p-6 shadow-sm min-h-[400px]">
              <h3 className="font-bold text-lg mb-6 dark:text-white">{t('교차 대사(Reconciliation) 결과')}</h3>
              
              {!matchResult && !isUploading && (
                <div className="flex flex-col items-center justify-center h-64 text-gray-400">
                  <AlertTriangle className="w-12 h-12 mb-3 opacity-20" />
                  <p>{t('엑셀 파일을 업로드하면 대사 결과가 표시됩니다.')}</p>
                </div>
              )}
              
              {isUploading && (
                <div className="flex flex-col items-center justify-center h-64 space-y-4">
                  <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
                  <p className="text-indigo-600 dark:text-indigo-400 font-semibold animate-pulse">{t('원장 DB와 섀도우 데이터 대사 중...')}</p>
                </div>
              )}

              {matchResult && !isUploading && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-neutral-800/50 border-b border-gray-200 dark:border-neutral-700">
                        <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">{t('공정 ID')}</th>
                        <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">{t('작업자')}</th>
                        <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">{t('엑셀 내용')}</th>
                        <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">{t('ERP DB 현황')}</th>
                        <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">{t('검증 결과')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                      {matchResult.map((item, idx) => (
                        <tr key={idx} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/20">
                          <td className="px-4 py-3 font-mono font-medium text-gray-900 dark:text-white">{item.processId}</td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{item.worker}</td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{item.status}</td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{item.erpStatus}</td>
                          <td className="px-4 py-3">
                            {item.matchStatus === 'MATCH' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 font-semibold text-xs">
                                <CheckCircle2 className="w-3.5 h-3.5" /> {t('일치')}</span>
                            )}
                            {item.matchStatus === 'MISMATCH' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 font-semibold text-xs">
                                <AlertTriangle className="w-3.5 h-3.5" /> {t('상태 불일치')}</span>
                            )}
                            {item.matchStatus === 'MISSING_IN_ERP' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400 font-semibold text-xs">
                                <XCircle className="w-3.5 h-3.5" /> {t('전산 입력 누락')}</span>
                            )}
                            {item.matchStatus === 'MISSING_IN_SHADOW' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 font-semibold text-xs">
                                <AlertTriangle className="w-3.5 h-3.5" /> {t('장부 누락')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  
                  <div className="mt-6 p-4 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-900/50 rounded-xl">
                    <p className="text-sm font-semibold text-indigo-800 dark:text-indigo-300">
                      {t('💡 섀도우 데이터 트래커 분석 완료')}</p>
                    <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1">
                      {t('총')}{matchResult.length}{t('건 대조 결과,')}{matchResult.filter(m => m.matchStatus !== 'MATCH').length}{t('건의 불일치(Mismatch)가 발견되었습니다. ERP 전산을 수정하거나, 잘못 적힌 수기 장부를 파기하시기 바랍니다.')}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </SubscriptionGuard>
  );
}
