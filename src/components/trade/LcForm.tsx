import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { LcField, LcFormValues, LcRow, emptyLcForm, rowToForm, lcFieldLabel, lcFieldHint } from './lcForm.logic';
import { lcErrorText, LcApiError } from './lcRequests';
import type { LcSaveResult } from './useLcRegistry';
import { useV2List } from '@/hooks/v2/useV2List';
import { useTradeContext } from './TradeV2Provider';
import { uuid } from './tradeV2.schemas';

export interface LcFormProps {
  t: (k: string) => string;
  editing: LcRow | null;
  busy: boolean;
  onSave: (values: LcFormValues, editing: LcRow | null) => Promise<LcSaveResult>;
  onClose: (saved: boolean) => void;
}

const TEXT_FIELDS: LcField[] = [
  'lc_number', 'issuing_bank', 'beneficiary', 'port_of_loading', 'port_of_discharge',
  'latest_shipment_date', 'expiry_date', 'amount', 'currency', 'tolerance_pct', 'presentation_days', 'max_weight_kg',
];
const DATE_FIELDS = new Set<LcField>(['latest_shipment_date', 'expiry_date']);
const NUM_FIELDS = new Set<LcField>(['tolerance_pct', 'presentation_days', 'max_weight_kg']);
const REQUIRED = new Set<LcField>([
  'lc_number', 'issuing_bank', 'applicant', 'beneficiary', 'port_of_loading', 'port_of_discharge',
  'latest_shipment_date', 'expiry_date', 'amount', 'currency',
]);
const input = 'w-full min-h-[44px] px-3 py-2 border rounded-md text-sm focus:ring-blue-500 focus:border-blue-500';

export default function LcForm(props: LcFormProps) {
  const { t, editing, busy, onSave, onClose } = props;
  const [values, setValues] = useState<LcFormValues>(() => (editing ? rowToForm(editing) : emptyLcForm()));
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LcField, true>>>({});
  const [apiError, setApiError] = useState<LcApiError | null>(null);
  const context = useTradeContext();
  const { data, loading: partiesLoading, error: partiesError } = useV2List<{ id: string; legal_name: string }>('parties', {}, context);
  const parties = (data ?? []).filter(party => uuid.safeParse(party.id).success && party.legal_name?.trim());
  const hasApplicant = !partiesLoading && !partiesError && parties.some(party => party.id === values.applicant);

  const set = (f: LcField, v: string) => setValues(prev => ({ ...prev, [f]: v }));
  const hasEmptyRequired = Array.from(REQUIRED).some(f => !values[f]?.trim());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || hasEmptyRequired || !hasApplicant) return;
    setApiError(null);
    const res = await onSave(values, editing);
    if (res.ok) { onClose(true); return; }
    setFieldErrors(res.fieldErrors ?? (res.error?.field ? { [res.error.field as LcField]: true } : {}));
    if (res.error) setApiError(res.error);
  };

  const fieldBox = (f: LcField, control: React.ReactNode) => (
    <label key={f} className="block space-y-1">
      <span className="text-sm font-medium text-gray-700 dark:text-neutral-300">
        {lcFieldLabel(f, t)}{REQUIRED.has(f) ? ' *' : ''}
      </span>
      {control}
      <span className={`block text-xs ${fieldErrors[f] ? 'text-red-600' : 'text-gray-500 dark:text-neutral-400'}`}>{lcFieldHint(f, t)}</span>
    </label>
  );

  const border = (f: LcField) => (fieldErrors[f] ? 'border-red-400' : 'border-gray-300');

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/50">
        <form onSubmit={submit} noValidate
          className="w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-3xl bg-white dark:bg-neutral-950 sm:rounded-lg shadow-xl flex flex-col p-6 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between border-b pb-3">
            <h2 className="text-lg font-bold text-gray-900 dark:text-neutral-100">{editing ? t('신용장 수정') : t('신용장 등록')}</h2>
            <button type="button" onClick={() => onClose(false)} aria-label={t('닫기')} disabled={busy}
              className="text-gray-400 hover:text-gray-600 dark:text-neutral-400 p-2 min-h-[44px] min-w-[44px]">✕</button>
          </div>

          {apiError && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{lcErrorText(apiError, t)}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {fieldBox('applicant', (
              <select value={values.applicant} onChange={e => set('applicant', e.target.value)}
                disabled={busy || partiesLoading || Boolean(partiesError)} aria-invalid={fieldErrors.applicant || undefined}
                className={`${input} ${border('applicant')} bg-white dark:bg-neutral-950`}>
                <option value="">{t('거래처를 선택하세요')}</option>
                {parties.map(party => <option key={party.id} value={party.id}>{party.legal_name}</option>)}
              </select>
            ))}
            {partiesError && <p role="alert">{t('거래처 목록을 불러오지 못했습니다.')}</p>}
            {TEXT_FIELDS.map(f => fieldBox(f, (
              <input type={DATE_FIELDS.has(f) ? 'date' : 'text'} inputMode={NUM_FIELDS.has(f) ? 'decimal' : undefined}
                value={values[f]} onChange={e => set(f, e.target.value)}
                disabled={busy || (f === 'lc_number' && editing !== null)}
                aria-invalid={fieldErrors[f] ? true : undefined} className={`${input} ${border(f)} disabled:bg-gray-100`} />
            )))}
            {fieldBox('partial_shipment', (
              <select value={values.partial_shipment} disabled={busy} className={`${input} ${border('partial_shipment')} bg-white dark:bg-neutral-950`}
                onChange={e => set('partial_shipment', e.target.value)}>
                <option value="">{t('정하지 않음')}</option>
                <option value="ALLOWED">{t('허용')}</option>
                <option value="PROHIBITED">{t('금지')}</option>
              </select>
            ))}
          </div>

          {fieldBox('bank_holidays', (
            <textarea rows={2} value={values.bank_holidays} disabled={busy} onChange={e => set('bank_holidays', e.target.value)}
              className={`${input} ${border('bank_holidays')}`} />
          ))}
          {fieldBox('memo', (
            <textarea rows={3} value={values.memo} disabled={busy} onChange={e => set('memo', e.target.value)}
              className={`${input} ${border('memo')}`} />
          ))}

          <div className="flex justify-end gap-2 border-t pt-3">
            <button type="button" onClick={() => onClose(false)} disabled={busy}
              className="min-h-[44px] px-4 py-2 border border-gray-300 rounded-md text-gray-700 dark:text-neutral-300 hover:bg-gray-50">
              {t('취소')}
            </button>
            <button type="submit" disabled={busy || hasEmptyRequired || !hasApplicant}
              className="min-h-[44px] px-4 py-2 bg-blue-600 text-white rounded-md font-medium hover:bg-blue-700 disabled:opacity-50">
              {busy ? t('저장 중...') : t('저장')}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
