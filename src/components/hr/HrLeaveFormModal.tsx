'use client';

import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useHrScope } from '@/hooks/hr/useHrScope';
import { type LeaveBalanceView, useLeaveBalance } from '@/hooks/hr/useLeaveBalance';
import { suggestedHours } from '@/lib/hr/leaveDisplay';
import { leaveErrorText } from '@/lib/hr/leaveErrorText';
import { isRequestableLeaveType, normalizeLeaveType } from '@/lib/hr/leaveTypes';
import { v2Mutate } from '@/lib/v2/client';
import { V2Error } from '@/lib/v2/errors';

interface HrLeaveFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: { leave_policy_id: string; starts_on: string; ends_on: string; units: string }) => void;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getBucket(view: LeaveBalanceView | null, policy: { id: string; accrual: string | null }) {
  if (!view) return null;
  if (policy.accrual === 'STATUTORY_ANNUAL' && view.annual?.policy_id === policy.id) return view.annual;
  if (policy.accrual === 'STATUTORY_MONTHLY' && view.monthly?.policy_id === policy.id) return view.monthly;
  return null;
}

function formatDaysAndHours(hours: number, t: (k: string) => string): string {
  const neg = hours < 0;
  const abs = Math.abs(hours);
  const days = Math.floor(abs / 8);
  const rem = abs % 8;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}${t('일')}`);
  if (rem > 0 || parts.length === 0) parts.push(`${rem}${t('시간')}`);
  return (neg ? '-' : '') + parts.join(' ');
}

export function HrLeaveFormModal({ isOpen, onClose, onSubmit }: HrLeaveFormModalProps) {
  if (!isOpen) return null;
  return <HrLeaveFormModalInner onClose={onClose} onSubmit={onSubmit} />;
}

function HrLeaveFormModalInner({ onClose, onSubmit }: Omit<HrLeaveFormModalProps, 'isOpen'>) {
  const { t } = useLanguage();
  const titleId = useId();
  const policySelectId = useId();
  const scope = useHrScope();
  const [policyId, setPolicyId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [hours, setHours] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [view, setView] = useState<LeaveBalanceView | null>(null);

  const asOf = DATE_RE.test(start) ? start : undefined;
  const balance = useLeaveBalance({ asOf, enabled: true });

  useEffect(() => {
    if (balance.data) setView(balance.data);
  }, [balance.data]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const policies = (view?.policies ?? []).filter(
    policy => normalizeLeaveType(policy.code) === null || isRequestableLeaveType(policy.code),
  );
  const selectedPolicy = policies.find(policy => policy.id === policyId) ?? null;
  const selectedBucket = selectedPolicy ? getBucket(view, selectedPolicy) : null;
  const noWeekdays = Boolean(start && end && DATE_RE.test(start) && DATE_RE.test(end) && end >= start && suggestedHours(start, end) === 0);
  const numericHours = hours.trim() !== '' ? Number(hours) : Number.NaN;
  const remaining = selectedBucket && Number.isFinite(numericHours) ? selectedBucket.available_hours - numericHours : null;
  const displayError = error ?? (balance.errorCode ? leaveErrorText(t, balance.errorCode) : null);
  const submitDisabled = sending || !scope.context.enabled || !policyId || !start || !end || !(numericHours >= 1) || policies.length === 0;

  const handleStartChange = (nextStart: string) => {
    const nextEnd = !end || end < nextStart ? nextStart : end;
    setStart(nextStart);
    if (nextEnd !== end) setEnd(nextEnd);
    if (DATE_RE.test(nextStart) && DATE_RE.test(nextEnd) && nextEnd >= nextStart) {
      const suggested = suggestedHours(nextStart, nextEnd);
      setHours(suggested > 0 ? String(suggested) : '');
    }
  };

  const handleEndChange = (nextEnd: string) => {
    setEnd(nextEnd);
    if (DATE_RE.test(start) && DATE_RE.test(nextEnd) && nextEnd >= start) {
      const suggested = suggestedHours(start, nextEnd);
      setHours(suggested > 0 ? String(suggested) : '');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSending(true);
    const body = { leave_policy_id: policyId, starts_on: start, ends_on: end, units: String(Number(hours)) };
    try {
      await v2Mutate('/api/v2/hr/me/leave-requests', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Idempotency-Key': key },
        companyId: scope.context.companyId,
        branchId: scope.context.branchId,
      }, { retries: 1 });
      toast.success(t('신청했습니다. 승인 전까지 제출 상태입니다.'));
      setKey(crypto.randomUUID());
      onSubmit(body);
      onClose();
    } catch (err) {
      setError(leaveErrorText(t, err instanceof V2Error ? err.code : null));
    } finally {
      setSending(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center">
        <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-h-dvh overflow-y-auto bg-white dark:bg-neutral-900 p-4 sm:max-w-md sm:rounded-xl">
          <form onSubmit={handleSubmit} className="grid gap-3">
            <h2 id={titleId} className="text-lg font-semibold">{t('휴가 신청')}</h2>
            {displayError && <p role="alert" className="text-sm text-red-600">{displayError}</p>}
            {view && policies.length === 0 && <p className="text-sm text-amber-600">{t('신청할 수 있는 휴가 종류가 없습니다. 인사 담당에게 문의하세요.')}</p>}
            <label htmlFor={policySelectId} className="grid gap-1 text-sm">
              {t('휴가 종류')}
              <select id={policySelectId} autoFocus required value={policyId} onChange={event => setPolicyId(event.target.value)} className="border rounded px-2 py-2">
                <option value="">{t('선택하세요')}</option>
                {policies.map(policy => {
                  const bucket = getBucket(view, policy);
                  const label = bucket ? `${policy.name} · ${t('남은')} ${formatDaysAndHours(bucket.available_hours, t)}` : policy.name;
                  return <option key={policy.id} value={policy.id}>{label}</option>;
                })}
              </select>
            </label>
            <label className="grid gap-1 text-sm">{t('시작일')}<input type="date" required value={start} onChange={event => handleStartChange(event.target.value)} className="border rounded px-2 py-2" /></label>
            <label className="grid gap-1 text-sm">{t('종료일')}<input type="date" required min={start} value={end} onChange={event => handleEndChange(event.target.value)} className="border rounded px-2 py-2" /></label>
            {noWeekdays && <p className="text-sm text-amber-600">{t('고른 기간에 평일이 없습니다.')}</p>}
            <label className="grid gap-1 text-sm">
              {t('사용 시간')}
              <input type="number" min="1" step="1" inputMode="numeric" required value={hours} onChange={event => setHours(event.target.value)} className="border rounded px-2 py-2" />
            </label>
            {start && end && start === end && (
              <div className="flex gap-2">
                <button type="button" onClick={() => setHours('4')} className="min-h-[44px] px-3 border rounded text-sm">{t('반차 4시간')}</button>
                <button type="button" onClick={() => setHours('8')} className="min-h-[44px] px-3 border rounded text-sm">{t('하루 8시간')}</button>
              </div>
            )}
            {selectedBucket && (
              <div className="grid gap-1 text-xs text-neutral-600 dark:text-neutral-400">
                <p>{t('하루는 1~8시간, 여러 날은 8시간 단위입니다. 주말·공휴일은 빼고 입력하세요.')}</p>
                {remaining !== null && <p>{`${t('신청 후 남는 시간(예상)')} ${formatDaysAndHours(remaining, t)}`}</p>}
                {remaining !== null && remaining < 0 && <p className="text-amber-600">{t('남은 연차보다 많습니다')}</p>}
              </div>
            )}
            <div className="sticky bottom-0 bg-white dark:bg-neutral-900 flex gap-2 pt-2">
              <button type="submit" disabled={submitDisabled} className="min-h-[44px] flex-1 border rounded font-medium disabled:opacity-50">{t('신청')}</button>
              <button type="button" onClick={onClose} className="min-h-[44px] px-4 border rounded">{t('닫기')}</button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
