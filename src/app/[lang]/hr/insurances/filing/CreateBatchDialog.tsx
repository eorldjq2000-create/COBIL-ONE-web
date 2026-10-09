'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import { canAccessInsuranceTab } from '@/app/[lang]/hr/insurances/components/insuranceView.logic';
import { apiFetch } from '@/lib/apiClient';
import FormBadge from './FormBadge';
import CreateBatchTargets from './CreateBatchTargets';
import {
  type CandidateItem, type FilingForm, type SettlementCandidate,
  AGENCIES_FOR_KIND, periodKindOf, defaultPeriod, canCreate, buildCreateBody, newIdemKey, yearForForm,
} from './filingEditor.logic';
import { messageFor } from './filingErrors.logic';
import type { EventMark, FilingAgency, FilingBatchKind } from './filingBatch.logic';
import type { InsuranceEvent, InsuranceStatus } from '@/lib/hr/insurance/types';

interface CreateBatchDialogProps {
  isOpen: boolean; onClose: () => void; onCreated: (batchId: string) => void;
  marks?: EventMark[]; events?: InsuranceEvent[]; statuses?: InsuranceStatus[];
}

export default function CreateBatchDialog({
  isOpen, onClose, onCreated, marks = [], events = [], statuses = [],
}: CreateBatchDialogProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const [kind, setKind] = useState<FilingBatchKind>('ACQ');
  const [agency, setAgency] = useState<FilingAgency>('COMWEL');
  const [period, setPeriod] = useState('');
  const [form, setForm] = useState<{ data: FilingForm | null; err: string | null; loading: boolean }>({
    data: null, err: null, loading: false,
  });
  const [selected, setSelected] = useState<CandidateItem[]>([]);
  const [settlements, setSettlements] = useState<SettlementCandidate[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ code: string; message: string; batch_id?: string } | null>(null);

  const kindOptions = [
    { value: 'ACQ' as const, label: t('취득') }, { value: 'LOSE' as const, label: t('상실') },
    { value: 'WAGE_TOTAL' as const, label: t('보수총액') }, { value: 'DAILY_WORK' as const, label: t('근로내용확인(일용)') },
    ...(canAccessInsuranceTab('ledger', appUser) ? [{ value: 'WITHHOLDING_STATEMENT' as const, label: t('근로소득 지급명세서') }] : []),
  ];
  const agencyOptions = AGENCIES_FOR_KIND[kind] || ['COMWEL'];
  const agencyLabels: Record<string, string> = { COMWEL: t('근로복지공단'), NPS: t('국민연금'), NHIS: t('건강보험'), NTS: t('국세청') };
  const agencyCls = (a: string) => agency === a
    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400'
    : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400';

  useEffect(() => {
    if (!isOpen) {
      setStep(1); setKind('ACQ'); setAgency('COMWEL'); setPeriod(''); setSelected([]);
      setSubmitError(null); setForm({ data: null, err: null, loading: false });
      return;
    }
    setPeriod(defaultPeriod(kind));
    if (!AGENCIES_FOR_KIND[kind].includes(agency)) setAgency(AGENCIES_FOR_KIND[kind][0]);
  }, [kind, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const yr = yearForForm(kind, period);
    setForm({ data: null, err: null, loading: true });
    apiFetch(`/api/hr/filing/forms?kind=${kind}&agency=${agency}&year=${yr}`)
      .then(async (r) => {
        if (cancelled) return;
        const d = await r.json().catch(() => ({}));
        setForm(r.ok ? { data: d, err: null, loading: false } : { data: null, err: messageFor(d.code || 'FORM_NOT_AVAILABLE', { year: yr }), loading: false });
      })
      .catch(() => !cancelled && setForm({ data: null, err: t('서식 정보를 불러오지 못했습니다'), loading: false }));
    return () => { cancelled = true; };
  }, [kind, agency, period, isOpen, t]);

  const handleNext = async () => {
    if (kind === 'WITHHOLDING_STATEMENT') {
      const res = await apiFetch(`/api/hr/year-end/settlements?year=${period}`).catch(() => null);
      if (res?.ok) { const d = await res.json().catch(() => ({})); setSettlements(Array.isArray(d.items) ? d.items : []); }
    }
    setStep(2);
  };

  const handleCreate = async () => {
    if (!canCreate(kind, selected).ok) return;
    setSubmitting(true); setSubmitError(null);
    try {
      const p = periodKindOf(kind) !== 'none' ? period : undefined;
      const res = await apiFetch('/api/hr/filing/batches', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': newIdemKey() },
        body: JSON.stringify(buildCreateBody(kind, agency, p, selected)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setSubmitError({ code: data.code, message: messageFor(data.code), batch_id: data.batch_id }); return; }
      onCreated(data.batch_id); onClose();
    } catch {
      setSubmitError({ code: 'FAILED', message: t('신고 묶음 생성에 실패했습니다') });
    } finally { setSubmitting(false); }
  };

  if (!isOpen) return null;
  const periodType = periodKindOf(kind);
  const createCheck = canCreate(kind, selected);

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4">
        <div className={`w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-xl sm:rounded-2xl flex flex-col overflow-hidden text-xs
          bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800`}>
          <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-800">
            <h2 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
              {t('신고 파일 만들기')} — {step === 1 ? t('1단계: 서식 및 기관') : t('2단계: 대상자 선택')}
            </h2>
            <button type="button" onClick={onClose} className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400">✕</button>
          </div>
          <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
            {step === 1 ? (
              <div className="space-y-4">
                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">{t('신고 종류')}</label>
                  <select value={kind} onChange={(e) => setKind(e.target.value as FilingBatchKind)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 font-medium">
                    {kindOptions.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">{t('제출 기관')}</label>
                  <div className="grid grid-cols-2 gap-2">
                    {agencyOptions.map((a) => (
                      <button key={a} type="button" onClick={() => setAgency(a)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border font-bold text-left transition-colors ${agencyCls(a)}`}>
                        {agencyLabels[a] || a}
                      </button>
                    ))}
                  </div>
                </div>
                {periodType !== 'none' && (
                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                      {periodType === 'year' ? t('귀속 연도 (YYYY)') : t('신고 년월 (YYYY-MM)')}
                    </label>
                    <input type="text" value={period} onChange={(e) => setPeriod(e.target.value)}
                      placeholder={periodType === 'year' ? '2025' : '2026-02'}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 font-mono" />
                  </div>
                )}
                {(kind === 'ACQ' || kind === 'LOSE') && (
                  <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 border border-blue-200/50 dark:border-blue-900/30">
                    ℹ {t('신고 기한: 사유 발생 다음 달 15일까지로 안내됩니다')}
                  </div>
                )}
                <div className="pt-2 flex items-center justify-between border-t border-neutral-100 dark:border-neutral-800">
                  <span className="text-neutral-500 font-medium">{t('서식 규격')}:</span>
                  {form.loading ? <span className="text-neutral-400 animate-pulse">{t('서식 확인 중...')}</span> : <FormBadge verified={form.data?.verified ?? false} />}
                </div>
                {form.err && <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300 border border-rose-200 font-medium">⚠️ {form.err}</div>}
              </div>
            ) : (
              <div className="space-y-4">
                <CreateBatchTargets
                  kind={kind} agency={agency} period={period} marks={marks} events={events} statuses={statuses}
                  settlements={settlements} selected={selected} onSelectionChange={setSelected} disabled={submitting}
                />
                {submitError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                    <span>⚠️ {submitError.message}</span>
                    {submitError.batch_id && (
                      <button type="button" onClick={() => { onCreated(submitError.batch_id!); onClose(); }}
                        className="min-h-[44px] px-3 font-bold bg-white dark:bg-neutral-900 border border-rose-300 rounded-lg hover:underline">
                        {t('그 묶음 보기')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="p-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2 bg-neutral-50/50 dark:bg-neutral-900/50">
            <button type="button" disabled={submitting} onClick={step === 1 ? onClose : () => setStep(1)}
              className="min-h-[44px] px-4 font-semibold text-neutral-600 hover:text-neutral-800">
              {step === 1 ? t('취소') : t('이전')}
            </button>
            {step === 1 ? (
              <button type="button" disabled={form.loading || Boolean(form.err)} onClick={handleNext}
                className="min-h-[44px] px-5 bg-blue-600 text-white font-bold rounded-xl disabled:opacity-40">{t('다음')}</button>
            ) : (
              <button type="button" disabled={!createCheck.ok || submitting} onClick={handleCreate}
                className="min-h-[44px] px-5 bg-blue-600 text-white font-bold rounded-xl disabled:opacity-40">
                {submitting ? t('생성 중...') : t('신고 묶음 만들기')}
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
