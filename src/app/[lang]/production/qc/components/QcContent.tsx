'use client';

import React, { useState } from 'react';
import { ArrowLeft, Search, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useVisionFeedback } from '@/hooks/useVisionFeedback';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import ModalPortal from '@/components/common/ModalPortal';
import { QcSummaryKpi } from './QcSummaryKpi';
import { QcTable } from './QcTable';
import { QcCoaModal } from './QcCoaModal';
import type { QmsCoaData } from '@/hooks/qms/useQmsCoa';
import { HEADER_CLASS, SEARCH_INPUT_CLASS, buildCoaDataFromOrder } from './QcContent.parts';

interface QcContentProps {
  isEmbedded?: boolean;
}

export default function QcContent({ isEmbedded = false }: QcContentProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || undefined;
  const { submitting: submittingVisionFeedback, handleSendFeedback } = useVisionFeedback();

  const { data: rawOrders, loading, refetch } = useV2List<any>(
    'production-orders',
    { filters: { status: 'COMPLETED' } },
    { companyId }
  );
  const { data: rawItems } = useV2List<any>('items', {}, { companyId });
  const items = (rawItems || []) as Array<{ id: string; name: string }>;
  const itemMap = new Map(items.map((i) => [i.id, i.name]));

  const orders = ((rawOrders || []) as any[]).map((o) => ({
    ...o,
    id: o.id || o.document_no,
    order_number: o.document_no,
    bom_name: o.item_id ? (itemMap.get(o.item_id) || o.item_id) : (o.bom_name || '-'),
  }));

  const { mutate: mutateInspection } = useV2Mutation('quality-inspections', { companyId });

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [selectedSpecId, setSelectedSpecId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedCoa, setSelectedCoa] = useState<QmsCoaData | null>(null);
  const { data: rawSpecs, loading: specsLoading, error: specsError } = useV2List<{
    id: string; item_id: string; revision: string;
  }>('quality-specs', { filters: { item_id: selectedOrder?.item_id } }, { enabled: Boolean(selectedOrder?.item_id), companyId });
  const specs = (rawSpecs ?? []).filter(spec => spec.item_id === selectedOrder?.item_id && spec.id && spec.revision);
  const selectedSpec = !specsLoading && !specsError && specs.find(spec => spec.id === selectedSpecId);

  const handleQCSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder?.id || !selectedSpec || isSubmitting) return;
    setIsSubmitting(true);

    try {
      // v2 자원 quality-inspections 등록 (source_type: PRODUCTION_ORDER)
      await mutateInspection({
        quality_spec_id: selectedSpec.id,
        source_type: 'PRODUCTION_ORDER',
        source_id: selectedOrder.id,
      });

      toast.success(t('품질 검사가 등록되었습니다.'));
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
        onSelectOrder={order => { setSelectedSpecId(''); setSelectedOrder(order); }}
        onSelectCoaOrder={(order) => setSelectedCoa(buildCoaDataFromOrder(order))}
        t={t}
      />

      {selectedOrder && <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleQCSubmit} role="dialog" aria-modal="true" aria-labelledby="qc-inspection-title"
            className="w-full max-w-md rounded-2xl bg-white dark:bg-neutral-900 p-6 shadow-xl space-y-4">
            <h3 id="qc-inspection-title" className="font-bold">{t('품질 검사 등록')} ({selectedOrder.bom_name})</h3>
            <label className="block space-y-2">
              <span>{t('검사 기준서')}</span>
              <select value={selectedSpecId} onChange={e => setSelectedSpecId(e.target.value)}
                disabled={isSubmitting || specsLoading || Boolean(specsError)}
                className="w-full min-h-[44px] rounded border p-2 dark:bg-neutral-900">
                <option value="">{t('선택하세요')}</option>
                {specs.map(spec => <option key={spec.id} value={spec.id}>{spec.revision}</option>)}
              </select>
            </label>
            {specsError && <p role="alert">{t('검사 기준서를 불러오지 못했습니다.')}</p>}
            {!specsLoading && specs.length === 0 && <p role="status">{t('검사 기준서 준비 중')}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={isSubmitting} onClick={() => setSelectedOrder(null)}
                className="min-h-[44px] rounded border px-4">{t('취소')}</button>
              <button type="submit" disabled={isSubmitting || !selectedSpec}
                className="min-h-[44px] rounded bg-emerald-600 px-4 text-white disabled:opacity-50">
                {isSubmitting ? t('등록 중...') : !specsLoading && specs.length === 0 ? t('준비 중') : !selectedSpec ? t('선택하세요') : t('판정 등록')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>}

      <QcCoaModal coa={selectedCoa} onClose={() => setSelectedCoa(null)} />
    </div>
  );
}
