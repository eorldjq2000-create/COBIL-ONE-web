"use client";

import React, { useState } from "react";
import { useReturnProcessor, ReturnOrder } from "@/hooks/useReturnProcessor";
import { X, AlertTriangle, ArrowLeft, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";

export default function ReturnsContent() {
  const { t } = useLanguage();
  const router = useRouter();
  const { returns, loading, handleProcessReturn } = useReturnProcessor();
  const [selectedReturn, setSelectedReturn] = useState<ReturnOrder | null>(null);

  const onProcess = async (id: string) => {
    const success = await handleProcessReturn(id);
    if (success) {
      setSelectedReturn(null);
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex items-center space-x-3">
        <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
          <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
        </button>
        <h2 className="text-2xl font-bold">{t('불량 반품 및 회수 대장')}</h2>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('반품 내역을 가져오는 중입니다...')}</div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm text-slate-600 dark:text-slate-300">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                  <th className="px-6 py-4">{t('반품 전표 ID')}</th>
                  <th className="px-6 py-4">{t('연계 발주서')}</th>
                  <th className="px-6 py-4">{t('불량 판정일')}</th>
                  <th className="px-6 py-4">{t('처리 상태')}</th>
                </tr>
              </thead>
              <tbody>
                {returns.map((ret) => (
                  <tr 
                    key={ret.id} 
                    onClick={() => setSelectedReturn(ret)}
                    className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
                  >
                    <td className="px-6 py-4 font-mono font-semibold text-slate-800 dark:text-slate-100">
                      RET-{ret.id.slice(0, 8).toUpperCase()}
                    </td>
                    <td className="px-6 py-4 font-mono">{ret.order_number}</td>
                    <td className="px-6 py-4">{new Date(ret.inspect_date).toLocaleDateString()}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${
                        ret.status === "COMPLETED"
                          ? "bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                          : "bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
                      }`}>
                        {ret.status === "COMPLETED" ? "반품 완료/환불 완료" : "회수 대기"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {returns.length === 0 && (
            <div className="text-center py-20 text-slate-400">
              {t('불량 반품 및 자재 교환 접수 내역이 존재하지 않습니다.')}
            </div>
          )}
        </div>
      )}

      {/* 반품 회수 처리 승인 및 상세 모달 */}
      {selectedReturn && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-lg p-6 relative overflow-hidden transition-all scale-100">
            <button 
              onClick={() => setSelectedReturn(null)}
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>

            <div className="flex items-center space-x-3 mb-6">
              <AlertTriangle className="w-6 h-6 text-amber-500" />
              <div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-white">{t('반품 회수 및 환불 심사')}</h3>
                <span className="text-xs text-slate-400 font-mono">RET-{selectedReturn.id.slice(0, 8).toUpperCase()}</span>
              </div>
            </div>

            {/* 세부 불량 자재 내역 */}
            <div className="space-y-3 mb-6">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('반품 대상 품목 명세')}</h4>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {selectedReturn.items?.map((item, idx) => (
                  <div key={idx} className="flex justify-between items-center p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl text-sm">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{item.item_name}</span>
                    <span className="font-bold text-rose-500">{item.qty}{t('개 (불량 회수)')}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3.5 bg-amber-50/50 dark:bg-amber-950/10 border border-amber-100/30 rounded-2xl text-xs text-slate-500 dark:text-slate-400 mb-6">
              <strong>{t('회수 가이드:')}</strong> {t('반품 완료 처리를 승인하면 본 자재의 입고 거래처 환불 정보가 연계 금융 원장에 즉각 반영되며, 자사 창고 재고 증가 없이 정상 감액 환불 처리됩니다.')}
            </div>

            {selectedReturn.status !== "COMPLETED" ? (
              <div className="flex space-x-3">
                <button
                  onClick={() => setSelectedReturn(null)}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold transition-colors text-sm"
                >
                  {t('보류')}
                </button>
                <button
                  onClick={() => onProcess(selectedReturn.id)}
                  className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold flex items-center justify-center space-x-1.5 shadow-md shadow-rose-600/10 transition-colors text-sm"
                >
                  <Check className="w-4 h-4" />
                  <span>{t('반품 입고 및 환불 전송')}</span>
                </button>
              </div>
            ) : (
              <div className="text-center py-2.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-sm rounded-xl border border-emerald-100 dark:border-emerald-500/20">
                {t('본 반품 건은 환불 종결 처리가 완료되었습니다.')}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
