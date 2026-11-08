'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import QuotationItemsTable from './QuotationItemsTable';
import type { QuotationFormState } from './useQuotationForm';
import type { QuotationClient, QuotationMasterItem } from './useQuotations';

interface Props {
  form: QuotationFormState;
  clients: QuotationClient[];
  masterItems: QuotationMasterItem[];
  onCancel: () => void;
}
const inputCls = 'block w-full px-3 py-2 rounded-xl border dark:bg-neutral-900';

export default function QuotationForm({ form, clients, masterItems, onCancel }: Props) {
  const { t } = useLanguage();
  const { header, setField, submit, saving, pending } = form;
  return (
    <form onSubmit={submit} className="rounded-2xl border p-6 mb-6 space-y-4">
      <h2 className="font-bold text-xl">{t('신규 견적서 정보 입력')}</h2>
      <fieldset disabled={saving || pending} className="space-y-4">
        <label className="block">{t('거래처 선택')}
          <select required value={header.clientId} onChange={e => form.selectClient(e.target.value)} className={inputCls}>
            <option value="">{t('거래처를 선택하세요')}</option>
            {clients.map(client => <option key={client.id} value={client.id}>{client.legal_name}</option>)}
          </select>
        </label>
        <label className="block">{t('견적 일자')}
          <input required type="date" value={header.quotationDate} onChange={e => setField('quotationDate', e.target.value)} className={inputCls} />
        </label>
        <label className="block">{t('견적 유효기간')}
          <input type="date" min={header.quotationDate} value={header.validUntil} onChange={e => setField('validUntil', e.target.value)} className={inputCls} />
        </label>
        <QuotationItemsTable form={form} masterItems={masterItems} />
      </fieldset>
      <p className="text-sm text-neutral-500">{t('합계는 저장 후 서버가 계산합니다.')}</p>
      <p className="text-xs text-neutral-500">{t('직접 거래처·품목 입력, 규격·비고·납품·결제 조건, 부가세 옵션 및 계약단가 자동 적용은 준비 중입니다.')}</p>
      {pending && <p role="status">{t('저장 요청을 시작했습니다. 실패한 경우 같은 내용으로 다시 시도하세요.')}</p>}
      {!form.selectionsValid && <p>{t('거래처와 품목·수량·단가를 선택하세요.')}</p>}
      <div className="flex gap-3">
        <button type="button" onClick={onCancel} disabled={saving || pending}>{t('취소')}</button>
        <button type="submit" disabled={saving || !form.selectionsValid} className="px-4 py-2 rounded-xl bg-blue-600 text-white disabled:opacity-50">
          {saving ? t('저장 중...') : pending ? t('저장 다시 시도') : t('견적서 저장 및 등록')}
        </button>
      </div>
    </form>
  );
}
