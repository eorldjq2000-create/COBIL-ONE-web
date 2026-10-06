"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { CreditCard, Receipt, CheckCircle2, ShieldCheck, FileText } from "lucide-react";
import { formatKstDate, formatKstDateTime } from "@/lib/kst";
import ModalPortal from "@/components/common/ModalPortal";
import { useApiClient } from "@/lib/apiClient";
import { RefundRequestButton } from "@/components/billing/RefundRequestButton";
import { PaymentConfirmationDoc } from "@/components/billing/PaymentConfirmationDoc";

export default function BillingHistoryContent() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { t, formatCurrency } = useLanguage();
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);

  const fetchPayments = useCallback(async () => {
    if (!appUser?.company_code) {
      setHistory([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/billing/payments');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '조회 실패');
      }
      const data = await res.json();
      setHistory(Array.isArray(data?.payments) ? data.payments : []);
    } catch (err: any) {
      setError(err.message || 'error');
      setHistory([]);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, appUser?.company_code]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  return (
    <div className="p-6 md:p-10 max-w-6xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-6">
        <div>
          <h1 className="text-3xl font-black text-neutral-900 dark:text-white mb-2 flex items-center gap-3">
            <Receipt className="w-8 h-8 text-blue-600 dark:text-blue-400" />
            {t('구독 결제 및 이용 이력')}
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm">
            {t('회사에서 결제한 월 정기 구독 및 SLA 서비스 크레딧 차감 내역을 확인하고 영수증을 발급하세요.')}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
        <div className="p-6 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
          <h3 className="font-bold text-lg text-neutral-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-500" />
            {t('결제 승인 내역')} ({history.length}{t('건')})
          </h3>
        </div>

        {loading ? (
          <div className="p-12 text-center text-neutral-400">{t('결제 내역을 불러오는 중입니다...')}</div>
        ) : error ? (
          <div className="p-12 text-center text-neutral-400 leading-relaxed">
            <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-30 text-rose-500" />
            <p className="font-bold text-rose-500">{t('화면을 불러오는 중 오류가 발생했습니다')}</p>
            <p className="text-xs text-neutral-400 mt-1">{t('접근 권한이 없습니다')}</p>
          </div>
        ) : history.length === 0 ? (
          <div className="p-12 text-center text-neutral-400 leading-relaxed">
            <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-30" />
            {t('아직 결제 내역이 존재하지 않습니다.')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left border-collapse text-sm">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 border-b border-neutral-200 dark:border-neutral-800 font-semibold">
                  <th className="p-4">{t('결제 일시')}</th>
                  <th className="p-4">{t('주문명 / 모듈')}</th>
                  <th className="p-4">{t('결제 수단')}</th>
                  <th className="p-4">{t('결제 금액')}</th>
                  <th className="p-4">{t('상태')}</th>
                  <th className="p-4">{t('환불 관리')}</th>
                  <th className="p-4 text-right">{t('증빙 서류')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/30 transition-colors">
                    <td className="p-4 text-neutral-600 dark:text-neutral-400 whitespace-nowrap">{formatKstDate(item.created_at || item.paid_at, 'dots')}</td>
                    <td className="p-4 font-medium text-neutral-900 dark:text-white">
                      <div className="font-bold">{item.plan_type || item.order_name || item.description || t('기능 모듈 통합')}</div>
                      <div className="text-xs text-neutral-400 mt-0.5">{item.billing_cycle || 'MONTHLY'}</div>
                    </td>
                    <td className="p-4 text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                      {item.pay_method === 'SERVICE_CREDITS' || item.payMethod === 'SERVICE_CREDITS' ? t('크레딧 100% 차감') : t('신용/체크카드')}
                    </td>
                    <td className="p-4 font-extrabold text-blue-600 dark:text-blue-400 whitespace-nowrap">{formatCurrency(item.amount ?? 0)}</td>
                    <td className="p-4 whitespace-nowrap">
                      {item.status === 'success' || item.status === 'SUCCESS' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 rounded-full text-xs font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />{t('결제 완료')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 rounded-full text-xs font-bold">
                          {item.status === 'failed' ? t('결제 실패') : (item.status || t('결제 진행 중...'))}
                        </span>
                      )}
                    </td>
                    <td className="p-4 whitespace-nowrap">
                      <RefundRequestButton payment={item} onRefresh={fetchPayments} t={t} />
                    </td>
                    <td className="p-4 text-right whitespace-nowrap space-x-1.5">
                      <button onClick={() => setSelectedDoc(item)} className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" />{t('확인서')}
                      </button>
                      <button onClick={() => setSelectedReceipt(item)} className="px-2.5 py-1.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1">
                        <Receipt className="w-3.5 h-3.5" />{t('영수증')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedReceipt && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-3xl p-6 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-6">
              <div className="flex justify-between items-center border-b border-neutral-100 dark:border-neutral-800 pb-4">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <Receipt className="w-6 h-6 text-blue-600" />{t('전자 결제 영수증')}
                </h3>
                <button onClick={() => setSelectedReceipt(null)} className="text-neutral-400 hover:text-neutral-600">✕</button>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between"><span className="text-neutral-400">{t('주문 번호')}</span><span className="font-mono text-xs">{selectedReceipt.payment_id || selectedReceipt.order_id || selectedReceipt.id}</span></div>
                <div className="flex justify-between"><span className="text-neutral-400">{t('주문명 / 모듈')}</span><span className="font-semibold">{selectedReceipt.plan_type || t('기능 모듈 통합')}</span></div>
                <div className="flex justify-between"><span className="text-neutral-400">{t('결제 승인일')}</span><span>{formatKstDateTime(selectedReceipt.created_at || selectedReceipt.paid_at, 'locale')}</span></div>
                <div className="flex justify-between"><span className="text-neutral-400">{t('상호명')}</span><span>(주)코빌원 ERP</span></div>
                <div className="flex justify-between border-t border-neutral-100 dark:border-neutral-800 pt-3"><span className="text-neutral-400">{t('공급 가액')}</span><span>{formatCurrency(Math.round((selectedReceipt.amount ?? 0) / 1.1))}</span></div>
                <div className="flex justify-between"><span className="text-neutral-400">{t('부가가치세 (VAT)')}</span><span>{formatCurrency((selectedReceipt.amount ?? 0) - Math.round((selectedReceipt.amount ?? 0) / 1.1))}</span></div>
                <div className="flex justify-between text-base font-black border-t border-neutral-100 dark:border-neutral-800 pt-3 text-blue-600 dark:text-blue-400">
                  <span>{t('최종 승인 금액')}</span><span>{formatCurrency(selectedReceipt.amount ?? 0)}</span>
                </div>
              </div>
              <button onClick={() => setSelectedReceipt(null)} className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-all shadow-md text-sm">
                {t('확인 및 닫기')}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {selectedDoc && (
        <PaymentConfirmationDoc
          payment={selectedDoc}
          onClose={() => setSelectedDoc(null)}
          formatCurrency={formatCurrency}
          t={t}
        />
      )}
    </div>
  );
}
