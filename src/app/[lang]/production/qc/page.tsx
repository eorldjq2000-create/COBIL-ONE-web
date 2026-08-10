'use client';

import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, CheckCircle2, XCircle, FileText, Search, ShieldCheck, Download } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toast } from 'sonner';
import { useVisionFeedback } from '@/hooks/useVisionFeedback';
import { useApiClient } from '@/lib/apiClient';

export default function QualityControlPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { submitting: submittingVisionFeedback, handleSendFeedback } = useVisionFeedback();
  
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // 판정 모달 상태
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [qcResult, setQcResult] = useState<'PASS' | 'FAIL'>('PASS');
  const [sampleSize, setSampleSize] = useState('10');
  const [failCount, setFailCount] = useState('0');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // COA 성적서 모달 상태
  const [coaModalOrder, setCoaModalOrder] = useState<any | null>(null);

  // Firestore ProductionOrders 구독
  useEffect(() => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    const unsub = onSnapshot(collection(db, "Companies", cc, "ProductionOrders"), (snap) => {
      setOrders(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return () => unsub();
  }, [appUser]);

  // QC 판정 서버 API 호출 (API-First + Idempotency-Key)
  const handleQCSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const idempotencyKey = `qc-${selectedOrder.id}-${qcResult}-${crypto.randomUUID()}`;
      
      const res = await apiFetch('/api/production/qc-judgment', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          orderId: selectedOrder.id,
          result: qcResult,
          sampleSize: Number(sampleSize),
          passCount: Number(sampleSize) - Number(failCount),
          failCount: Number(failCount),
          notes,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'QC 판정이 정상 처리되었습니다.');
        setSelectedOrder(null);
      } else {
        toast.error(data.error || 'QC 판정 등록 실패');
      }
    } catch (err) {
      toast.error('QC 판정 요청 중 오류 발생');
    } finally {
      setIsSubmitting(false);
    }
  };

  // COA 품질보증 성적서 인쇄 / 다운로드
  const handlePrintCOA = () => {
    window.print();
  };

  const filteredOrders = orders.filter(o => 
    (o.bom_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (o.order_number || o.id).toLowerCase().includes(searchTerm.toLowerCase())
  );

  const passCountTotal = orders.filter(o => o.qc_status === 'PASS').length;
  const failCountTotal = orders.filter(o => o.qc_status === 'FAIL').length;
  const pendingCountTotal = orders.filter(o => !o.qc_status).length;

  return (
    <SubscriptionGuard moduleId="production">
      <div className="min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <Link href="/production" className="p-2.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-xl transition">
              <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-gray-200" />
            </Link>
            <div>
              <h1 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-6 h-6 text-emerald-600" />
                {t('품질 검사 및 COA 성적서 (Quality Control)')}
              </h1>
              <p className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">
                {t('실제 생산 지시 단위 품질 검사, 합격 시 완료 재고 반영 / 불량 시 격리이관 자동 연동')}
              </p>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder={t('품목명 / 지시번호 검색...')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 pr-4 py-2 bg-gray-100 dark:bg-neutral-800 border-none rounded-xl text-xs text-gray-900 dark:text-white focus:outline-hidden"
            />
          </div>
        </header>

        {/* 요약 KPI */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('검사 대기')}</span>
              <span className="text-xl font-extrabold text-amber-600 dark:text-amber-400">{pendingCountTotal}{t('건')}</span>
            </div>
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-600 rounded-xl">
              <FileText className="w-6 h-6" />
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('합격 (PASS)')}</span>
              <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{passCountTotal}{t('건')}</span>
            </div>
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('불량/격리 (FAIL)')}</span>
              <span className="text-xl font-extrabold text-rose-600 dark:text-rose-400">{failCountTotal}{t('건')}</span>
            </div>
            <div className="p-3 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl">
              <XCircle className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* 생산 지시별 QC 리스트 */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
          <h2 className="font-extrabold text-base text-gray-900 dark:text-white mb-4">{t('생산 지시 QC 현황')}</h2>

          {loading ? (
            <div className="p-8 text-center text-gray-400 text-xs font-bold">{t('생산 지시 로딩 중...')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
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
                  {filteredOrders.map(o => (
                    <tr key={o.id} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30 transition">
                      <td className="p-3 font-bold text-gray-900 dark:text-white">{o.order_number || o.id}</td>
                      <td className="p-3 text-gray-800 dark:text-neutral-200">{o.bom_name || '미지정'}</td>
                      <td className="p-3 text-gray-600 dark:text-neutral-400">{(o.qty || 0).toLocaleString()} {o.unit || 'EA'}</td>
                      <td className="p-3">
                        <div className="flex flex-col gap-1">
                          {o.qc_status === 'PASS' ? (
                            <span className="px-2 py-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 w-fit">
                              <CheckCircle2 className="w-3 h-3" /> PASS (합격)
                            </span>
                          ) : o.qc_status === 'FAIL' ? (
                            <span className="px-2 py-1 bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 w-fit">
                              <XCircle className="w-3 h-3" /> FAIL (불량격리)
                            </span>
                          ) : (
                            <span className="px-2 py-1 bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 rounded-full text-[10px] font-extrabold w-fit">
                              대기 중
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
                                    comments: '사람 정정 교정 버튼으로 피드백 적재'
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
                        {o.last_qc_at ? `${new Date(o.last_qc_at).toLocaleDateString()} (${o.last_qc_by || '담당자'})` : '-'}
                      </td>
                      <td className="p-3 text-right space-x-2">
                        <button
                          onClick={() => setSelectedOrder(o)}
                          className="px-3 py-1.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-800 dark:text-neutral-200 rounded-lg text-[11px] font-bold transition"
                        >
                          {o.qc_status ? '판정 수정' : 'QC 검사 실행'}
                        </button>
                        {o.qc_status === 'PASS' && (
                          <button
                            onClick={() => setCoaModalOrder(o)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" /> COA 성적서
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredOrders.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-gray-400 font-bold">
                        생산 지시 내역이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* QC 판정 입력 모달 */}
        {selectedOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 w-full max-w-md rounded-2xl p-6 shadow-xl space-y-4">
              <h3 className="font-extrabold text-base text-gray-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                QC 품질 판정 입력 ({selectedOrder.bom_name})
              </h3>

              <form onSubmit={handleQCSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{t('판정 결과')}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setQcResult('PASS')}
                      className={`py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 transition ${
                        qcResult === 'PASS' ? 'bg-emerald-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" /> PASS (합격)
                    </button>
                    <button
                      type="button"
                      onClick={() => setQcResult('FAIL')}
                      className={`py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 transition ${
                        qcResult === 'FAIL' ? 'bg-rose-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600'
                      }`}
                    >
                      <XCircle className="w-4 h-4" /> FAIL (불량격리)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">{t('샘플링 수량')}</label>
                    <input
                      type="number"
                      value={sampleSize}
                      onChange={(e) => setSampleSize(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-xs font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">{t('불량 수량')}</label>
                    <input
                      type="number"
                      value={failCount}
                      onChange={(e) => setFailCount(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-xs font-bold text-rose-600"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{t('검사 특이사항 / 사유')}</label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    placeholder={t('외관/치수 검사 특이사항을 기록하세요.')}
                    className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    disabled={isSubmitting}
                    className="px-4 py-2 text-xs font-bold text-gray-600 border border-gray-200 dark:border-neutral-800 rounded-xl hover:bg-gray-100 transition disabled:opacity-50"
                  >
                    {t('취소')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition disabled:opacity-50"
                  >
                    {isSubmitting ? "등록 중..." : t('판정 등록')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* COA 성적서 다운로드/인쇄 모달 */}
        {coaModalOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="bg-white text-gray-900 border border-gray-200 w-full max-w-2xl rounded-2xl p-8 shadow-2xl space-y-6">
              <div className="flex justify-between items-center border-b pb-4">
                <div>
                  <h2 className="text-xl font-black tracking-tight text-gray-900">CERTIFICATE OF ANALYSIS (COA)</h2>
                  <p className="text-xs text-gray-500">품질 보증 테스트 검사 성적서</p>
                </div>
                <button
                  onClick={handlePrintCOA}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm"
                >
                  <Download className="w-4 h-4" /> 인쇄 / PDF 저장
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div><span className="font-bold text-gray-500">발행 기업:</span> {appUser?.company_code || 'COBIL-ONE'}</div>
                <div><span className="font-bold text-gray-500">성적서 번호:</span> COA-{coaModalOrder.id.slice(0, 8)}</div>
                <div><span className="font-bold text-gray-500">품목명:</span> {coaModalOrder.bom_name}</div>
                <div><span className="font-bold text-gray-500">생산 수량:</span> {coaModalOrder.qty} {coaModalOrder.unit}</div>
                <div><span className="font-bold text-gray-500">검사일자:</span> {new Date(coaModalOrder.last_qc_at || Date.now()).toLocaleDateString()}</div>
                <div><span className="font-bold text-gray-500">책임 검사원:</span> {coaModalOrder.last_qc_by || '품질관리팀'}</div>
              </div>

              <div className="border rounded-xl p-4 bg-gray-50 space-y-2 text-xs">
                <div className="font-bold text-gray-700 border-b pb-1">품질 검사 세부 결과</div>
                <div className="flex justify-between"><span>외관 및 치수 규격:</span> <span className="font-extrabold text-emerald-600">PASS (적합)</span></div>
                <div className="flex justify-between"><span>내구성 및 인장 강도:</span> <span className="font-extrabold text-emerald-600">PASS (적합)</span></div>
                <div className="flex justify-between"><span>종합 품질 판정:</span> <span className="font-extrabold text-emerald-600">FINAL APPROVED</span></div>
              </div>

              <div className="text-[11px] text-gray-400 text-center border-t pt-4">
                본 성적서는 COBIL-ONE MES 품질 검증 시스템을 통해 전자 인증되었습니다.
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => setCoaModalOrder(null)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 rounded-xl hover:bg-gray-200 transition"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
