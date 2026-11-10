'use client';

import React from 'react';
import { CheckCircle2, XCircle, Download } from 'lucide-react';

interface QcTableProps {
  orders: any[];
  loading: boolean;
  submittingVisionFeedback: boolean;
  handleSendFeedback: (feedback: any) => Promise<any>;
  onSelectOrder: (order: any) => void;
  onSelectCoaOrder: (order: any) => void;
  t: (key: string) => string;
}

export function QcTable({
  orders,
  loading,
  submittingVisionFeedback,
  handleSendFeedback,
  onSelectOrder,
  onSelectCoaOrder,
  t
}: QcTableProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
      <h2 className="font-extrabold text-base text-gray-900 dark:text-white mb-4">{t('생산 지시 QC 현황')}</h2>

      {loading ? (
        <div className="p-8 text-center text-gray-400 text-xs font-bold">{t('생산 지시 로딩 중...')}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-xs">
            <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 dark:text-neutral-400 font-bold">
              <tr>
                <th className="p-3 rounded-l-xl">{t('지시 ID')}</th>
                <th className="p-3">{t('품목명')}</th>
                <th className="p-3">{t('생산 수량')}</th>
                <th className="p-3">{t('QC 판정')}</th>
                <th className="p-3">{t('검사 일시 / 검사원')}</th>
                <th className="p-3 text-right rounded-r-xl">{t('작업')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-medium">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30 transition">
                  <td className="p-3 font-bold text-gray-900 dark:text-white">{o.order_number || o.id}</td>
                  <td className="p-3 text-gray-800 dark:text-neutral-200">{o.bom_name || t('미지정')}</td>
                  <td className="p-3 text-gray-600 dark:text-neutral-400">{(o.qty || 0).toLocaleString()} {o.unit || 'EA'}</td>
                  <td className="p-3">
                    <div className="flex flex-col gap-1">
                      {o.qc_status === 'PASS' ? (
                        <span className="px-2 py-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 w-fit">
                          <CheckCircle2 className="w-3 h-3" /> {t('PASS (합격)')}
                        </span>
                      ) : o.qc_status === 'FAIL' ? (
                        <span className="px-2 py-1 bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 w-fit">
                          <XCircle className="w-3 h-3" /> {t('FAIL (불량격리)')}
                        </span>
                      ) : (
                        <span className="px-2 py-1 bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 rounded-full text-[10px] font-extrabold w-fit">
                          {t('대기 중')}
                        </span>
                      )}

                      {/* AI 비전 QC 판정 교정 UI */}
                      {o.ai_prediction && (
                        <div className="flex items-center gap-1 mt-1 text-[10px] bg-indigo-50 dark:bg-indigo-950/40 p-1 rounded-lg border border-indigo-200 dark:border-indigo-900/50 w-fit">
                          <span className="font-bold text-indigo-700 dark:text-indigo-300">AI: {o.ai_prediction}</span>
                          <button
                            type="button"
                            disabled={submittingVisionFeedback}
                            onClick={async () => {
                              const corrected = o.ai_prediction === 'OK' ? 'NG' : 'OK';
                              await handleSendFeedback({
                                inspect_id: o.id,
                                item_id: o.bom_id || o.id,
                                ai_prediction: o.ai_prediction,
                                human_correction: corrected,
                                comments: t('사람 정정 교정 버튼으로 피드백 적재')
                              });
                            }}
                            className="px-1.5 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold transition disabled:opacity-50"
                          >
                            {t('교정')} ({o.ai_prediction === 'OK' ? 'NG로' : 'OK로'})
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="p-3 text-gray-500 text-[11px]">
                    {o.last_qc_at ? `${new Date(o.last_qc_at).toLocaleDateString(undefined, { timeZone: 'Asia/Seoul' })} (${o.last_qc_by || t('담당자')})` : '-'}
                  </td>
                  <td className="p-3 text-right space-x-2">
                    <button
                      onClick={() => onSelectOrder(o)}
                      className="px-3 py-1.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-800 dark:text-neutral-200 rounded-lg text-[11px] font-bold transition"
                    >
                      {o.qc_status ? t('판정 수정') : t('QC 검사 실행')}
                    </button>
                    {o.qc_status === 'PASS' && (
                      <button
                        onClick={() => onSelectCoaOrder(o)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" /> {t('COA 성적서')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-400 font-bold">
                    {t('생산 지시 내역이 없습니다.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
