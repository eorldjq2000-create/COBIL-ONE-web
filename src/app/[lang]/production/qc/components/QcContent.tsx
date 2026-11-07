'use client';

import React, { useState } from 'react';
import { ArrowLeft, Search, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { useVisionFeedback } from '@/hooks/useVisionFeedback';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { QcSummaryKpi } from './QcSummaryKpi';
import { QcTable } from './QcTable';
import { QcJudgmentModal } from './QcJudgmentModal';
import { QcCoaModal } from './QcCoaModal';
import type { QmsCoaData } from '@/hooks/qms/useQmsCoa';
import { HEADER_CLASS, SEARCH_INPUT_CLASS, buildCoaDataFromOrder } from './QcContent.parts';

interface QcContentProps {
  isEmbedded?: boolean;
}

export default function QcContent({ isEmbedded = false }: QcContentProps) {
  const { t } = useLanguage();
  const { submitting: submittingVisionFeedback, handleSendFeedback } = useVisionFeedback();

  const { data: rawOrders, loading, refetch } = useV2List<any>('production-orders', { filters: { status: 'COMPLETED' } });
  const { data: rawItems } = useV2List<any>('items');
  const items = (rawItems || []) as Array<{ id: string; name: string }>;
  const itemMap = new Map(items.map((i) => [i.id, i.name]));

  const orders = ((rawOrders || []) as any[]).map((o) => ({
    ...o,
    id: o.id || o.document_no,
    order_number: o.document_no,
    bom_name: o.item_id ? (itemMap.get(o.item_id) || o.item_id) : (o.bom_name || '-'),
  }));

  const { mutate: mutateInspection } = useV2Mutation('quality-inspections');

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [qcResult, setQcResult] = useState<'PASS' | 'FAIL'>('PASS');
  const [sampleSize, setSampleSize] = useState('10');
  const [failCount, setFailCount] = useState('0');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedCoa, setSelectedCoa] = useState<QmsCoaData | null>(null);

  const handleQCSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !selectedOrder.bom_id || !selectedOrder.id || isSubmitting) return;
    setIsSubmitting(true);

    try {
      // v2 자원 quality-inspections 등록 (source_type: PRODUCTION_ORDER)
      await mutateInspection({
        quality_spec_id: selectedOrder.bom_id,
        source_type: 'PRODUCTION_ORDER',
        source_id: selectedOrder.id,
      });

      toast.success(t('QC 판정이 정상 처리되었습니다.'));
      setSelectedOrder(null);
      refetch();
    } catch (err: any) {
      toast.error(err?.message || t('QC 판정 요청 중 오류 발생'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredOrders = orders.filter((o) =>
    (o.bom_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (o.order_number || o.id || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const passCountTotal = orders.filter((o) => o.status === 'COMPLETED' && o.qc_status === 'PASS').length;
  const failCountTotal = orders.filter((o) => o.qc_status === 'FAIL').length;
  const pendingCountTotal = orders.filter((o) => !o.qc_status).length;

  return (
    <div className={isEmbedded ? 'space-y-6' : 'min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6'}>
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

      <QcSummaryKpi pendingCountTotal={pendingCountTotal} passCountTotal={passCountTotal} failCountTotal={failCountTotal} t={t} />

      <QcTable
        orders={filteredOrders}
        loading={loading}
        submittingVisionFeedback={submittingVisionFeedback}
        handleSendFeedback={handleSendFeedback}
        onSelectOrder={setSelectedOrder}
        onSelectCoaOrder={(order) => setSelectedCoa(buildCoaDataFromOrder(order))}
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
