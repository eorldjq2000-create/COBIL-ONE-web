'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { formatKrw, type QuotationRow, type PartyRow } from '../../estimates/components/v2QuotationModel';

interface Props {
  loading: boolean;
  quotations: QuotationRow[];
  parties: PartyRow[];
  onPrint: (quotation: QuotationRow) => void;
  onConvertToContract: (quotation: QuotationRow) => void;
}
export default function QuotationList({ loading, quotations, parties, onPrint, onConvertToContract }: Props) {
  const { t } = useLanguage();
  if (loading) return <p>{t('불러오는 중...')}</p>;
  if (!quotations.length) return <p>{t('등록된 견적서가 없습니다.')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead><tr>
          <th>{t('견적 번호')}</th><th>{t('거래처')}</th>
          <th>{t('견적 총액')}</th><th>{t('상태')}</th><th>{t('작업')}</th>
        </tr></thead>
        <tbody>{quotations.map(row => (
          <tr key={row.id} className="border-b">
            <td className="py-4">{row.document_no}</td>
            <td>{parties.find(party => party.id === row.party_id)?.legal_name ?? t('거래처 확인 필요')}</td>
            <td>{formatKrw(row.total_amount_krw) === null ? t('준비 중') : `${formatKrw(row.total_amount_krw)} ${t('원')}`}</td>
            <td>{row.status}</td>
            <td className="flex flex-wrap gap-3 py-4">
              <button onClick={() => onPrint(row)}>{t('인쇄')}</button>
              <button disabled>{t('수주 전환')} · {t('준비 중')}</button>
              <button onClick={() => onConvertToContract(row)} disabled={['REJECTED', 'EXPIRED', 'CANCELLED'].includes(row.status)}>{t('계약 기본정보 등록')}</button>
            </td>
          </tr>
        ))}</tbody>
      </table>
      <p className="text-xs text-neutral-500">{t('리비전·수주 전환·계약단가 연동은 준비 중입니다.')}</p>
    </div>
  );
}
