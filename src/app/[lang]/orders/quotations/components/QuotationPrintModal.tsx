'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import DocumentCompanyHeader from '@/components/documents/DocumentCompanyHeader';
import { useV2List } from '@/hooks/v2/useV2List';
import { useQuotationCatalog } from '../../estimates/components/useQuotationCatalog';
import { formatKrw, type QuotationRow, type QuotationLineRow } from '../../estimates/components/v2QuotationModel';

export default function QuotationPrintModal({ quotation, onClose }: { quotation: QuotationRow; onClose: () => void }) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { context, parties, items } = useQuotationCatalog();
  const lines = useV2List<QuotationLineRow>('sales-quotation-lines', { limit: 200, filters: { quotation_id: quotation.id } }, context);
  const unavailable = lines.loading || items.loading || parties.loading || Boolean(lines.error || items.error || parties.error);
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
        <section role="dialog" aria-modal="true" aria-label={t('견적서 인쇄')} className="bg-white text-black rounded-2xl p-6 w-full max-w-4xl space-y-4">
          <div className="flex gap-4 print:hidden">
            <button onClick={onClose}>{t('닫기')}</button>
            <button onClick={() => window.print()} disabled={unavailable}>{t('출력하기')}</button>
          </div>
          <h2>{t('견적서')} · {quotation.document_no}</h2>
          <p>{parties.data?.find(party => party.id === quotation.party_id)?.legal_name ?? t('거래처 확인 필요')}</p>
          <p>{t('견적일자')}: {quotation.quotation_date} · {t('유효기간')}: {quotation.valid_until ?? t('미지정')}</p>
          <DocumentCompanyHeader appUser={appUser} title={t('공급자 (당사)')} />
          {lines.error || items.error || parties.error ? <p role="alert">{t('인쇄 데이터를 불러오지 못했습니다.')}</p> :
            unavailable ? <p>{t('불러오는 중...')}</p> : (
              <table className="w-full text-left">
                <thead><tr><th>{t('품목명')}</th><th>{t('수량')}</th><th>{t('단가')}</th></tr></thead>
                <tbody>{lines.data?.map(line => <tr key={line.id}>
                  <td>{items.data?.find(item => item.id === line.item_id)?.name ?? t('품목 확인 필요')}</td>
                  <td>{line.quantity}</td><td>{line.unit_price}</td>
                </tr>)}</tbody>
              </table>
            )}
          <p>{t('공급가액')}: {formatKrw(quotation.total_supply_krw) ?? t('준비 중')} {t('원')}</p>
          <p>{t('부가세')}: {formatKrw(quotation.total_tax_krw) ?? t('준비 중')} {t('원')}</p>
          <p>{t('총 견적금액')}: {formatKrw(quotation.total_amount_krw) ?? t('준비 중')} {t('원')}</p>
          <p>{t('규격·납품조건·결제조건·비고·리비전은 준비 중입니다.')}</p>
        </section>
      </div>
    </ModalPortal>
  );
}
