'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useQuotationCatalog } from './useQuotationCatalog';
import { formatKrw, type QuotationRow } from './v2QuotationModel';
import { EstimateDetailModal } from './EstimateDetailModal';

export default function EstimatesContent() {
  const { t } = useLanguage();
  const { context, parties } = useQuotationCatalog();
  const list = useV2List<QuotationRow>('sales-quotations', { limit: 200 }, context);
  useV2Realtime(context.companyId, ['sales_quotation'], list.refetch);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const error = list.error ?? parties.error;
  const selected = list.data?.find(row => row.id === selectedId);

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <h2 className="text-2xl font-bold">{t('견적 목록')}</h2>
      <p className="text-sm text-slate-500">{t('최근 200건 기준 · 금액은 서버에서 계산됩니다.')}</p>
      {error ? <p role="alert">{t('견적 목록을 불러오지 못했습니다.')}</p> :
        list.loading || parties.loading ? <p>{t('불러오는 중...')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr>
                <th>{t('견적서 번호')}</th><th>{t('거래처명')}</th>
                <th>{t('총액')}</th><th>{t('만료 일자')}</th><th>{t('상태')}</th>
              </tr></thead>
              <tbody>{list.data?.map(row => (
                <tr key={row.id} className="border-b">
                  <td className="py-4"><button onClick={() => setSelectedId(row.id)} className="text-blue-600 underline">{row.document_no}</button></td>
                  <td>{parties.data?.find(p => p.id === row.party_id)?.legal_name ?? t('거래처 확인 필요')}</td>
                  <td>{formatKrw(row.total_amount_krw) === null ? t('준비 중') : `${formatKrw(row.total_amount_krw)} ${t('원')}`}</td>
                  <td>{row.valid_until ?? t('미지정')}</td><td>{row.status}</td>
                </tr>
              ))}</tbody>
            </table>
            {list.data?.length === 0 && <p>{t('등록된 견적서가 없습니다.')}</p>}
          </div>
        )}
      {error && <button onClick={() => { void list.refetch(); void parties.refetch(); }}>{t('다시 시도')}</button>}
      {selected && <EstimateDetailModal quotation={selected} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
