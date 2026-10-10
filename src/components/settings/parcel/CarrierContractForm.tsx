import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import {
  type Contract,
  type ContractForm,
  type AllowedCarrierCode,
  emptyForm,
  formFromContract,
  carrierLabel,
  issuerLabel,
  issuerOptions,
  fareLabel,
  contractErrorText,
  fieldOfError,
} from './carrierContract.logic';

export interface CarrierContractFormProps {
  mode: 'create' | 'edit';
  contract: Contract | null;
  availableCarriers: AllowedCarrierCode[];
  t: (key: string) => string;
  onSubmit: (form: ContractForm) => Promise<{ ok: boolean; code?: string }>;
  onClose: () => void;
}

export function CarrierContractForm({
  mode,
  contract,
  availableCarriers,
  t,
  onSubmit,
  onClose,
}: CarrierContractFormProps) {
  const [form, setForm] = useState<ContractForm>(() =>
    contract ? formFromContract(contract) : emptyForm(availableCarriers[0] ?? 'EPOST')
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [topError, setTopError] = useState<string | null>(null);

  const isEdit = mode === 'edit';
  const errField = fieldOfError(errorCode ?? undefined);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrorCode(null);
    setTopError(null);
    try {
      const res = await onSubmit(form);
      if (res.ok) {
        onClose();
      } else {
        const field = fieldOfError(res.code);
        if (field) {
          setErrorCode(res.code ?? 'INVALID_INPUT');
        } else {
          setTopError(contractErrorText(res.code, t));
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const setCarrier = (code: AllowedCarrierCode) => {
    const opts = issuerOptions(code);
    setForm((prev) => ({ ...prev, carrier_code: code, issuer: opts[0] }));
  };

  const issuers = issuerOptions(form.carrier_code);
  const inputCls =
    'w-full px-3 py-2 text-sm border rounded-md bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-blue-500';

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm">
        <div className="w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-lg bg-white dark:bg-zinc-900 sm:rounded-xl shadow-xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{isEdit ? t('택배 계약 수정') : t('택배 계약 추가')}</h2>
            <button type="button" onClick={onClose} className="p-1 text-zinc-400 hover:text-zinc-600">✕</button>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
            {topError && (
              <div className="p-3 text-xs rounded-md bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
                {topError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">{t('택배사')}</label>
              {isEdit ? (
                <div className="font-semibold text-zinc-900 dark:text-zinc-100 py-1">{carrierLabel(form.carrier_code, t)}</div>
              ) : (
                <select value={form.carrier_code} onChange={(e) => setCarrier(e.target.value as AllowedCarrierCode)} className={inputCls}>
                  {availableCarriers.map((c) => (<option key={c} value={c}>{carrierLabel(c, t)}</option>))}
                </select>
              )}
            </div>

            {issuers.length > 1 && (
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">{t('발행 방식')}</label>
                <div className="flex items-center gap-4">
                  {issuers.map((iss) => (
                    <label key={iss} className="flex items-center gap-1.5 text-xs cursor-pointer">
                      <input type="radio" name="issuer" value={iss} checked={form.issuer === iss} onChange={() => setForm((p) => ({ ...p, issuer: iss }))} />
                      {issuerLabel(iss, t)}
                    </label>
                  ))}
                </div>
                {errField === 'issuer' && <p className="text-xs text-rose-600 mt-1">{contractErrorText(errorCode ?? undefined, t)}</p>}
              </div>
            )}

            {isEdit && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                {t('바꿀 때만 입력합니다. 사업자번호·계약코드·고객번호·발행 방식을 바꾸면 업체 승인을 다시 받습니다.')}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">{t('사업자번호')}</label>
                <input type="text" value={form.biz_reg_no} placeholder={contract?.biz_reg_no ?? '123-45-67890'} onChange={(e) => setForm((p) => ({ ...p, biz_reg_no: e.target.value }))} className={inputCls} />
                {errField === 'biz_reg_no' && <p className="text-xs text-rose-600 mt-1">{contractErrorText(errorCode ?? undefined, t)}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">{t('계약코드')}</label>
                <input type="text" value={form.contract_code} placeholder={contract?.contract_code ?? ''} onChange={(e) => setForm((p) => ({ ...p, contract_code: e.target.value }))} className={inputCls} />
                {errField === 'contract_code' && <p className="text-xs text-rose-600 mt-1">{contractErrorText(errorCode ?? undefined, t)}</p>}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">{t('고객번호')}</label>
                {form.carrier_code === 'EPOST' && <span className="text-[11px] text-blue-600 dark:text-blue-400">{t('우체국 필수')}</span>}
              </div>
              <input type="text" value={form.customer_no} placeholder={contract?.customer_no ?? ''} onChange={(e) => setForm((p) => ({ ...p, customer_no: e.target.value }))} className={inputCls} />
              {errField === 'customer_no' && <p className="text-xs text-rose-600 mt-1">{contractErrorText(errorCode ?? undefined, t)}</p>}
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{t('보내는 사람 정보')}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input type="text" placeholder={t('이름')} value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className={inputCls} />
                <input type="text" placeholder={t('전화번호(숫자 9~12자리)')} value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} className={inputCls} />
              </div>
              <input type="text" placeholder={t('우편번호(5자리)')} value={form.zip} onChange={(e) => setForm((p) => ({ ...p, zip: e.target.value }))} className={inputCls} />
              <input type="text" placeholder={t('기본 주소')} value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} className={inputCls} />
              <input type="text" placeholder={t('상세 주소(선택)')} value={form.address_detail} onChange={(e) => setForm((p) => ({ ...p, address_detail: e.target.value }))} className={inputCls} />
              {errField === 'sender' && <p className="text-xs text-rose-600 mt-1">{contractErrorText(errorCode ?? undefined, t)}</p>}
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">{t('기본 운임')}</label>
              <div className="flex items-center gap-4">
                {(['CREDIT', 'COLLECT'] as const).map((fare) => (
                  <label key={fare} className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input type="radio" name="fare" value={fare} checked={form.default_fare_type === fare} onChange={() => setForm((p) => ({ ...p, default_fare_type: fare }))} />
                    {fareLabel(fare, t)}
                  </label>
                ))}
              </div>
            </div>

            <div className="pt-4 flex items-center justify-end gap-2 border-t border-zinc-200 dark:border-zinc-800">
              <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-md border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                {t('취소')}
              </button>
              <button type="submit" disabled={submitting} className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50">
                {submitting ? t('저장 중…') : isEdit ? t('저장') : t('추가')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
