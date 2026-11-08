'use client';

import React from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useQuotationCatalog } from './useQuotationCatalog';
import { formatKrw, type QuotationRow, type QuotationLineRow } from './v2QuotationModel';

export function EstimateDetailModal({ quotation, onClose }: { quotation: QuotationRow; onClose: () => void }) {
  const { t } = useLanguage();
  const { context, items } = useQuotationCatalog();
  const lines = useV2List<QuotationLineRow>('sales-quotation-lines', {
    limit: 200, filters: { quotation_id: quotation.id },
  }, context);
  useV2Realtime(context.companyId, ['sales_quotation_line'], lines.refetch);
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
        <section role="dialog" aria-modal="true" aria-label={t('견적서 상세검토')} className="bg-white dark:bg-slate-900 rounded-2xl p-6 w-full max-w-xl space-y-4">
          <button onClick={onClose}>{t('닫기')}</button>
          <h3>{quotation.document_no}</h3>
          <p>{t('총 견적 금액')}: {formatKrw(quotation.total_amount_krw) ?? t('준비 중')} {t('원')}</p>
          {lines.error || items.error ? <p role="alert">{t('상세 품목 데이터를 불러오지 못했습니다.')}</p> :
            lines.loading || items.loading ? <p>{t('불러오는 중...')}</p> : (
              <ul>{lines.data?.map(line => <li key={line.id}>
                {items.data?.find(item => item.id === line.item_id)?.name ?? t('품목 확인 필요')}
                {' · '}{t('수량')}: {line.quantity}{' · '}{t('단가')}: {line.unit_price}
              </li>)}</ul>
            )}
          <button disabled>{t('승인(발주서 생성)')} · {t('준비 중')}</button>
          <p className="text-xs text-slate-500">{t('발주서 전환 기능은 준비 중입니다.')}</p>
        </section>
      </div>
    </ModalPortal>
  );
}
