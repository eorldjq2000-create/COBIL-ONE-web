'use client';

import React, { useState, useEffect } from 'react';
import { ArrowLeft, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toast } from 'sonner';
import { useVisionFeedback } from '@/hooks/useVisionFeedback';
import { useApiClient } from '@/lib/apiClient';
import { QcSummaryKpi } from './QcSummaryKpi';
import { QcTable } from './QcTable';
import { QcJudgmentModal } from './QcJudgmentModal';
import { QcCoaModal } from './QcCoaModal';
import type { QmsCoaData } from '@/hooks/qms/useQmsCoa';

interface QcContentProps {
  isEmbedded?: boolean;
}

const HEADER_CLASS = [
  'flex flex-col sm:flex-row sm:items-center justify-between gap-4',
  'bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm',
].join(' ');

const SEARCH_INPUT_CLASS = [
  'pl-9 pr-4 py-2 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200',
  'dark:border-neutral-700 rounded-xl text-xs text-gray-900 dark:text-white focus:outline-hidden',
].join(' ');

export default function QcContent({ isEmbedded = false }: QcContentProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { submitting: submittingVisionFeedback, handleSendFeedback } = useVisionFeedback();
  
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [qcResult, setQcResult] = useState<'PASS' | 'FAIL'>('PASS');
  const [sampleSize, setSampleSize] = useState('10');
  const [failCount, setFailCount] = useState('0');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedCoa, setSelectedCoa] = useState<QmsCoaData | null>(null);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    const q = query(collection(db, "Companies", cc, "ProductionOrders"), where("status", "==", "COMPLETED"));
    const unsub = onSnapshot(q, (snap) => {
      setOrders(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    }, (error) => {
      console.error("QC 생산 오더 조회 실패:", error);
      setOrders([]);
      setLoading(false);
    });
    return () => unsub();
  }, [appUser]);

  const handleQCSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || isSubmitting) return;
    setIsSubmitting(true);

    try {
      const idempotencyKey = `qc-${selectedOrder.id}-${qcResult}-${crypto.randomUUID()}`;
      const res = await apiFetch('/api/production/qc-judgment', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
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
        toast.success(data.message || t('QC 판정이 정상 처리되었습니다.'));
        setSelectedOrder(null);
      } else {
        const isNotCompleted = res.status === 409 && data.error?.includes('ORDER_NOT_COMPLETED');
        toast.error(isNotCompleted ? t('생산 완료(COMPLETED) 상태의 지시서만 품질 판정이 가능합니다.') : (data.error || t('QC 판정 등록 실패')));
      }
    } catch {
      toast.error(t('QC 판정 요청 중 오류 발생'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectCoaOrder = (order: any) => {
    setSelectedCoa({
      coa_number: `COA-${order.id?.slice(0, 8) || '0000'}`,
      inspection_id: order.id,
      inspection_number: order.order_number || order.id,
      item_code: order.bom_id || '',
      item_name: order.bom_name || '완제품',
      lot_number: order.lot_number || order.order_number || '-',
      customer_name: order.customer_name || '고객사',
      test_items: order.test_items || [],
      final_judgment: order.qc_status || 'PASS',
      issued_by_name: order.last_qc_by || '품질관리팀',
      issued_at: order.last_qc_at || new Date().toISOString(),
    });
  };

  const filteredOrders = orders.filter(o => 
    (o.bom_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (o.order_number || o.id).toLowerCase().includes(searchTerm.toLowerCase())
  );

  const passCountTotal = orders.filter(o => o.qc_status === 'PASS').length;
  const failCountTotal = orders.filter(o => o.qc_status === 'FAIL').length;
  const pendingCountTotal = orders.filter(o => !o.qc_status).length;

  return (
    <div className={isEmbedded ? "space-y-6" : "min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6"}>
      {!isEmbedded ? (
        <header className={HEADER_CLASS}>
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
      ) : (
        <div className="flex justify-end">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder={t('품목명 / 지시번호 검색...')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={SEARCH_INPUT_CLASS}
            />
          </div>
        </div>
      )}

      <QcSummaryKpi
        pendingCountTotal={pendingCountTotal}
        passCountTotal={passCountTotal}
        failCountTotal={failCountTotal}
        t={t}
      />

      <QcTable
        orders={filteredOrders}
        loading={loading}
        submittingVisionFeedback={submittingVisionFeedback}
        handleSendFeedback={handleSendFeedback}
        onSelectOrder={setSelectedOrder}
        onSelectCoaOrder={handleSelectCoaOrder}
        t={t}
      />

      <QcJudgmentModal
        selectedOrder={selectedOrder}
        qcResult={qcResult} sampleSize={sampleSize} failCount={failCount} notes={notes}
        isSubmitting={isSubmitting} setQcResult={setQcResult} setSampleSize={setSampleSize}
        setFailCount={setFailCount} setNotes={setNotes}
        onClose={() => setSelectedOrder(null)} onSubmit={handleQCSubmit} t={t}
      />

      <QcCoaModal coa={selectedCoa} onClose={() => setSelectedCoa(null)} />
    </div>
  );
}
