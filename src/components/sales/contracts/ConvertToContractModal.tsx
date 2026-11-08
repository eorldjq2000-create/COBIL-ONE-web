'use client';

import React, { useState, useMemo } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { toast } from 'sonner';
import { X, AlertCircle, Loader2 } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import { toKstDateString } from '@/lib/kst';
import type { QuotationRow } from '@/app/[lang]/orders/estimates/components/v2QuotationModel';
import { defaultValidFrom, newIdempotencyKey } from './convertModal.logic';

interface ConvertModalProps {
  quotation: QuotationRow;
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
  const { appUser, currentViewBranchId } = useAuth();
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';

  const todayKst = useMemo(() => toKstDateString(), []);
  const [validFrom, setValidFrom] = useState(() => defaultValidFrom(todayKst));
  const [validTo, setValidTo] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const idempotencyKey = useMemo(() => newIdempotencyKey(), []);
  const canConfirmState = Boolean(quotation.party_id && validFrom && !isSubmitting);

  const context = useMemo(() => ({
    companyId: appUser?.company_code ? appUser.company_code : undefined,
    branchId: currentViewBranchId,
  }), [appUser?.company_code, currentViewBranchId]);

  const handleConfirm = async () => {
    if (!canConfirmState) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await v2Fetch<{ id: string; document_no: string }>('/api/v2/r/sales-contracts', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          party_id: quotation.party_id,
          quotation_id: quotation.id,
          starts_on: validFrom,
          ends_on: validTo || null,
        }),
        ...context,
      });
      toast.success(interpolate(t('contract.convert.toast_success'), { no: res.document_no || quotation.document_no, date: validFrom }));
      onSuccess?.();
      onClose();
      router.push(`/${lang}/orders/sales-contracts?id=${res.id}`);
    } catch {
      setSubmitError(t('contract.convert.error.GENERIC'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-0 md:p-4 overflow-y-auto">
        <div className="bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 w-full max-w-2xl rounded-none md:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
            <h2 className="text-base md:text-lg font-bold">{t('계약 기본정보 등록')} · {quotation.document_no}</h2>
            <button onClick={onClose} className="p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-xl"><X className="w-5 h-5" /></button>
          </div>
          <div className="p-5 space-y-4">
            {submitError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('contract.convert.label_valid_from')}</label>
                <input type="date" min={todayKst} value={validFrom} onChange={(e) => setValidFrom(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('contract.convert.label_valid_to')}</label>
                <input type="date" min={validFrom || todayKst} value={validTo} onChange={(e) => setValidTo(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent" />
              </div>
            </div>
            <p className="text-xs text-neutral-500">{t('결제·납품·특약 조건 및 품목별 단가 자동 조정은 준비 중입니다.')}</p>
          </div>
          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/40 flex items-center justify-end gap-2 shrink-0">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">{t('contract.convert.btn_close')}</button>
            <button type="button" onClick={handleConfirm} disabled={!canConfirmState} className="px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white flex items-center gap-1.5 shadow-sm">
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSubmitting ? t('contract.convert.btn_confirming') : t('contract.convert.btn_confirm')}</span>
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
