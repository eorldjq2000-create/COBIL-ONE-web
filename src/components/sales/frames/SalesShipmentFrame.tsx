"use client";

import React, { useState } from 'react';
import { PackageCheck, Truck, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from 'sonner';

interface SalesShipmentFrameProps {
  salesOrders: any[];
  canWrite: boolean;
  onRefresh?: () => void;
}

export default function SalesShipmentFrame({ salesOrders, canWrite, onRefresh }: SalesShipmentFrameProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // 출하 대기 및 출하 완료 목록 분리
  const pendingOrders = salesOrders.filter(o => o.status !== 'SHIPPED' && o.status !== 'CANCELED');
  const shippedOrders = salesOrders.filter(o => o.status === 'SHIPPED');

  const handleProcessShipment = async (order: any) => {
    if (!canWrite) {
      toast.error(t('출하 처리 권한이 없습니다.'));
      return;
    }

    setSubmittingId(order.id);
    try {
      const res = await apiFetch('/api/logistics/shipments', {
        method: 'POST',
        body: JSON.stringify({
          salesOrderId: order.id,
          clientName: order.client,
          branchId: order.branch_id || '본사',
          items: order.items || [{ item_name: order.title, qty: 1, total_price: order.amount }],
          totalAmount: order.amount
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('출하 처리 중 오류가 발생했습니다.'));
      }

      toast.success(t('성공적으로 출하 처리되었습니다.'));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('출하 처리 실패'));
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="w-full h-full p-6 bg-slate-50 dark:bg-neutral-900 overflow-y-auto">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* 헤더 */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-neutral-800">
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-blue-600/10 text-blue-600 rounded-xl">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-800 dark:text-white">
                {t('물류 출하 지시 및 관리')}
              </h1>
              <p className="text-sm text-slate-500 dark:text-neutral-400">
                {t('승인된 수주 건을 출하 처리하여 재고 입출고 및 배송 트랜잭션으로 연동합니다.')}
              </p>
            </div>
          </div>
        </div>

        {/* 출하 대기 수주 카드 섹션 */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-700 dark:text-neutral-300 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-amber-500" />
            {t('출하 대기 수주 목록')} ({pendingOrders.length})
          </h2>

          {pendingOrders.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 text-slate-400">
              {t('현재 출하 대기 중인 수주 내역이 없습니다.')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pendingOrders.map((order) => (
                <div 
                  key={order.id}
                  className="p-5 bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 shadow-sm space-y-4"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                        {t('출하 대기')}
                      </span>
                      <h3 className="font-bold text-slate-800 dark:text-white mt-2">{order.title}</h3>
                      <p className="text-sm text-slate-500">{order.client}</p>
                    </div>
                    <span className="text-base font-bold text-blue-600">
                      ₩{(order.amount || 0).toLocaleString()}
                    </span>
                  </div>

                  <button
                    onClick={() => handleProcessShipment(order)}
                    disabled={submittingId === order.id}
                    className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow transition flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <PackageCheck className="w-4 h-4" />
                    {submittingId === order.id ? t('처리 중...') : t('1-클릭 출하 확정')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 최근 출하 완료 수주 이력 */}
        <div className="space-y-4 pt-6">
          <h2 className="text-lg font-bold text-slate-700 dark:text-neutral-300 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
            {t('최근 출하 완료 이력')} ({shippedOrders.length})
          </h2>

          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 dark:bg-neutral-900/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-700">
                <tr>
                  <th className="p-4">{t('수주명')}</th>
                  <th className="p-4">{t('거래처')}</th>
                  <th className="p-4">{t('금액')}</th>
                  <th className="p-4">{t('상태')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-neutral-700">
                {shippedOrders.slice(0, 5).map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50 dark:hover:bg-neutral-750">
                    <td className="p-4 font-medium text-slate-800 dark:text-white">{order.title}</td>
                    <td className="p-4 text-slate-600 dark:text-neutral-400">{order.client}</td>
                    <td className="p-4 font-semibold text-slate-800 dark:text-white">₩{(order.amount || 0).toLocaleString()}</td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t('출하 완료')}
                        </span>
                        <button
                          onClick={async () => {
                            try {
                              const res = await apiFetch('/api/scm/edi856/sftp', {
                                method: 'POST',
                                body: JSON.stringify({ orderId: order.id }),
                              });
                              const data = await res.json();

                              if (!res.ok || !data.success) {
                                toast.error(data.error || 'EDI 856 처리 실패');
                                return;
                              }

                              if (data.mode === 'auto') {
                                toast.success(t('거래처 SFTP로 자동 전송되었습니다.'));
                              } else {
                                const blob = new Blob([data.ediText], { type: 'text/plain;charset=utf-8' });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `EDI856_ASN_${order.id}.edi`;
                                a.click();
                                URL.revokeObjectURL(url);
                                toast.success(t('ASN 파일이 다운로드되었습니다.'));
                              }
                            } catch (err: any) {
                              toast.error(err.message || 'EDI 856 요청 실패');
                            }
                          }}
                          className="px-2 py-1 text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950 dark:hover:bg-indigo-900 text-indigo-600 dark:text-indigo-400 rounded border border-indigo-200 dark:border-indigo-800 transition"
                        >
                          EDI 856 받기
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
