'use client';

import React, { useState, useMemo } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { toast } from 'sonner';
import { X, AlertTriangle, AlertCircle, Loader2 } from 'lucide-react';
import Link from 'next/link';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toKstDateString } from '@/lib/kst';
import { type Quotation } from '@/types/orders/quotations';
import { defaultValidFrom, canSubmit, summaryCounts, newIdempotencyKey, type ConvertModalState } from './convertModal.logic';
import { useContractPreview } from './useContractPreview';
import ConvertLinesTable from './ConvertLinesTable';

interface ConvertModalProps {
  quotation: Quotation;
  onClose: () => void;
  onSuccess?: () => void;
}

function interpolate(str: string, vars: Record<string, string | number>): string {
  let s = str;
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

export default function ConvertToContractModal({ quotation, onClose, onSuccess }: ConvertModalProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const apiFetch = useApiClient();

  const todayKst = useMemo(() => toKstDateString(), []);
  const [validFrom, setValidFrom] = useState(() => defaultValidFrom(todayKst));
  const [validTo, setValidTo] = useState('');
  const [clientId, setClientId] = useState(quotation.client_id || '');
  const [paymentTerms, setPaymentTerms] = useState(quotation.payment_terms || '');
  const [deliveryTerms, setDeliveryTerms] = useState(quotation.delivery_terms || '');
  const [specialTerms, setSpecialTerms] = useState('');
  const [resolutions, setResolutions] = useState<Record<string, boolean | 'SHORTEN'>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflictContract, setConflictContract] = useState<{ id?: string; no?: string } | null>(null);

  const idempotencyKey = useMemo(() => newIdempotencyKey(), []);
  const quotationId = quotation.id || quotation.quotation_no;

  const { loading: previewLoading, preview, setPreview, error: previewError } = useContractPreview({
    quotation_id: quotationId,
    client_id: clientId,
    valid_from: validFrom,
    valid_to: validTo,
    resolutions,
  });

  const counts = useMemo(() => summaryCounts(preview?.lines), [preview?.lines]);
  const activeError = submitError || previewError;

  const canConfirmState = useMemo(() => {
    const st: ConvertModalState = { quotation_id: quotationId, client_id: clientId, valid_from: validFrom, valid_to: validTo, can_confirm: preview?.can_confirm, isSubmitting };
    return canSubmit(st);
  }, [quotationId, clientId, validFrom, validTo, preview?.can_confirm, isSubmitting]);

  const handleToggleResolution = (lineNo: number, checked: boolean) => {
    setResolutions((prev) => ({ ...prev, [String(lineNo)]: checked }));
  };

  const handleConfirm = async () => {
    if (!preview?.plan_hash || !canConfirmState) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const activeRes: Record<string, 'SHORTEN'> = {};
      for (const [k, v] of Object.entries(resolutions)) if (v === true || v === 'SHORTEN') activeRes[k] = 'SHORTEN';
      const res = await apiFetch('/api/sales/contracts', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          quotation_id: quotationId,
          ...(clientId ? { client_id: clientId } : {}),
          valid_from: validFrom,
          valid_to: validTo,
          payment_terms: paymentTerms,
          delivery_terms: deliveryTerms,
          special_terms: specialTerms,
          resolutions: Object.keys(activeRes).length > 0 ? activeRes : undefined,
          plan_hash: preview.plan_hash,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201 || res.status === 200) {
        toast.success(interpolate(t('contract.convert.toast_success'), { no: data.contract_no, date: validFrom }));
        onSuccess?.();
        onClose();
        router.push(`/${lang}/orders/sales-contracts?id=${data.contract_id}`);
      } else if (res.status === 409 && data.code === 'PREVIEW_STALE') {
        if (data.preview) setPreview(data.preview);
        setSubmitError('PREVIEW_STALE');
      } else if (res.status === 409 && data.code === 'ALREADY_CONTRACTED') {
        setConflictContract({ id: data.contract_id, no: data.contract_no });
        setSubmitError('ALREADY_CONTRACTED');
      } else {
        setSubmitError(data.code || 'GENERIC');
      }
    } catch {
      setSubmitError('NETWORK');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-0 md:p-4 overflow-y-auto">
        <div className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 w-full max-w-4xl h-full md:h-auto md:max-h-[90vh] rounded-none md:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
            <h2 className="text-base md:text-lg font-bold">{interpolate(t('contract.convert.header_title'), { no: quotation.quotation_no, rev: quotation.revision || 1 })}</h2>
            <button onClick={onClose} className="p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-xl"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {activeError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    {activeError === 'PREVIEW_STALE' && t('contract.convert.error.PREVIEW_STALE')}
                    {activeError === 'ALREADY_CONTRACTED' && interpolate(t('contract.convert.error.ALREADY_CONTRACTED'), { no: conflictContract?.no || conflictContract?.id || '' })}
                    {activeError === 'CONTRACT_FORBIDDEN' && t('contract.convert.error.CONTRACT_FORBIDDEN')}
                    {activeError === 'NETWORK' && t('contract.convert.error.NETWORK')}
                    {!['PREVIEW_STALE', 'ALREADY_CONTRACTED', 'CONTRACT_FORBIDDEN', 'NETWORK'].includes(activeError) && t('contract.convert.error.GENERIC')}
                  </span>
                </div>
                {activeError === 'ALREADY_CONTRACTED' && conflictContract?.id && (
                  <Link href={`/${lang}/orders/sales-contracts?id=${conflictContract.id}`} className="font-bold underline shrink-0">{t('contract.convert.view_contract')}</Link>
                )}
              </div>
            )}
            {preview?.warnings?.includes('QUOTE_EXPIRED') && (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" /><span>{t('contract.convert.warning.QUOTE_EXPIRED')}</span>
              </div>
            )}
            {preview?.warnings?.includes('ALREADY_ORDERED') && (
              <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-300 flex items-center gap-2">
                <span>ⓘ</span><span>{t('contract.convert.warning.ALREADY_ORDERED')}</span>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {!quotation.client_id && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('contract.convert.label_client')}</label>
                  <input type="text" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder={t('contract.convert.placeholder_client')} className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent" />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('contract.convert.label_valid_from')}</label>
                <input type="date" min={todayKst} value={validFrom} onChange={(e) => setValidFrom(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('contract.convert.label_valid_to')} <span className="text-rose-500">*</span></label>
                <input type="date" min={validFrom || todayKst} value={validTo} onChange={(e) => setValidTo(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('contract.convert.label_payment_terms')}</label>
                <input type="text" maxLength={200} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('contract.convert.label_delivery_terms')}</label>
                <input type="text" maxLength={200} value={deliveryTerms} onChange={(e) => setDeliveryTerms(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('contract.convert.label_special_terms')}</label>
                <textarea maxLength={1000} rows={2} value={specialTerms} onChange={(e) => setSpecialTerms(e.target.value)} placeholder={t('contract.convert.placeholder_special_terms')} className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent resize-none" />
              </div>
            </div>
            <div className="space-y-1 pt-2">
              <div className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('contract.convert.section_items')} <span className="font-normal text-neutral-400">{t('contract.convert.items_vat_note')}</span></div>
              <ConvertLinesTable lines={preview?.lines} resolutions={resolutions} onToggleResolution={handleToggleResolution} loading={previewLoading} validTo={validTo} />
            </div>
          </div>
          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/40 flex items-center justify-between gap-3 shrink-0">
            <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">{interpolate(t('contract.convert.summary_counts'), { blocked: counts.blocked, needsChoice: counts.needsChoice })}</div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">{t('contract.convert.btn_close')}</button>
              <button type="button" onClick={handleConfirm} disabled={!canConfirmState} className="px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white flex items-center gap-1.5 shadow-sm">
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSubmitting ? t('contract.convert.btn_confirming') : t('contract.convert.btn_confirm')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
