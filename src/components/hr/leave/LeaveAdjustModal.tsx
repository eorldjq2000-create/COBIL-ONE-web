'use client';

import { useEffect, useId, useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useHrScope } from '@/hooks/hr/useHrScope';
import { formatDaysAndHours, useLeaveBalance } from '@/hooks/hr/useLeaveBalance';
import { leaveErrorText } from '@/lib/hr/leaveErrorText';
import { v2Mutate } from '@/lib/v2/client';
import { V2Error } from '@/lib/v2/errors';

interface LeaveAdjustModalProps {
  isOpen: boolean;
  employee: { id: string; name: string };
  defaultDate: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

type AccrualType = 'STATUTORY_ANNUAL' | 'STATUTORY_MONTHLY';

export function LeaveAdjustModal({ isOpen, employee, defaultDate, onClose, onSaved }: LeaveAdjustModalProps) {
  const { t } = useLanguage();
  const scope = useHrScope();
  const titleId = useId();
  const groupName = useId();
  const [accrual, setAccrual] = useState<AccrualType>('STATUTORY_ANNUAL');
  const [date, setDate] = useState(defaultDate);
  const [hours, setHours] = useState('');
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAccrual('STATUTORY_ANNUAL');
    setDate(defaultDate);
    setHours('');
    setReason('');
    setConfirm(false);
    setError(null);
    setKey(crypto.randomUUID());
  }, [isOpen, defaultDate]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
  const balance = useLeaveBalance({ employeeId: employee.id, asOf: validDate, enabled: isOpen && Boolean(employee.id) });

  if (!isOpen) return null;

  const bucket = balance.data ? (accrual === 'STATUTORY_ANNUAL' ? balance.data.annual : balance.data.monthly) : null;
  const parsedHours = Number(hours);
  const isIntHours = hours.trim() !== '' && Number.isInteger(parsedHours);
  const expectedBalance = bucket && isIntHours ? bucket.balance_hours + parsedHours : null;
  const isNegative = expectedBalance !== null && expectedBalance < 0;

  const ok =
    isIntHours && parsedHours !== 0 && Math.abs(parsedHours) <= 2000 &&
    reason.trim().length >= 1 && Boolean(validDate) && (!isNegative || confirm) && !sending;

  const handleSave = async () => {
    if (!ok) return;
    setSending(true);
    setError(null);
    try {
      await v2Mutate(
        '/api/v2/hr/leave-adjustments',
        {
          method: 'POST',
          body: JSON.stringify({ employee_id: employee.id, accrual, event_date: date, hours: parsedHours, reason: reason.trim() }),
          headers: { 'Idempotency-Key': key },
          companyId: scope.context.companyId,
          branchId: scope.context.branchId,
        },
        { retries: 1 },
      );
      await onSaved();
    } catch (err) {
      setError(leaveErrorText(t, err instanceof V2Error ? err.code : null));
    } finally {
      setSending(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40">
        <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-h-dvh overflow-y-auto bg-white dark:bg-neutral-900 p-4 sm:max-w-md sm:rounded-xl space-y-3">
          <h2 id={titleId} className="text-lg font-bold">{t('연차 조정')}</h2>
          <p className="text-sm">{employee.name}</p>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <p className="text-xs text-neutral-600">{t('연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.')}</p>
          <p className="text-xs text-neutral-600">{t('저장한 조정은 지울 수 없습니다. 되돌리려면 반대 부호로 다시 조정하세요.')}</p>
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">{t('종류')}</legend>
            <div className="flex gap-4">
              <label className="flex items-center gap-1 text-sm">
                <input type="radio" name={groupName} checked={accrual === 'STATUTORY_ANNUAL'} onChange={() => setAccrual('STATUTORY_ANNUAL')} autoFocus />
                {t('연차')}
              </label>
              <label className="flex items-center gap-1 text-sm">
                <input type="radio" name={groupName} checked={accrual === 'STATUTORY_MONTHLY'} onChange={() => setAccrual('STATUTORY_MONTHLY')} />
                {t('월차')}
              </label>
            </div>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('날짜')}</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="min-h-[44px] rounded border px-3" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('시간')}</span>
            <input type="number" step="1" min="-2000" max="2000" inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} className="min-h-[44px] rounded border px-3" />
          </label>
          <p className="text-xs text-neutral-600">{t('빼려면 음수, 더하려면 양수로 입력하세요.')}</p>
          {bucket && <p className="text-xs text-neutral-600">{t('사용 기간')} {bucket.period_start ?? '-'} ~ {bucket.period_end ?? '-'}</p>}
          {expectedBalance !== null && <p className="text-sm font-medium">{`${t('조정 후 남는 연차(예상)')} ${formatDaysAndHours(expectedBalance)}`}</p>}
          {isNegative && (
            <div className="space-y-1">
              <p role="status" className="text-sm text-amber-600">{t('조정 후 연차가 음수가 됩니다.')}</p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
                {t('음수가 되는 것을 확인했습니다')}
              </label>
            </div>
          )}
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('사유')}</span>
            <textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="rounded border p-2" />
          </label>
          <span className="block text-right text-xs text-neutral-500">{reason.trim().length}/500</span>
          <div className="sticky bottom-0 bg-white dark:bg-neutral-900 flex justify-end gap-2 pt-2">
            <button type="button" disabled={!ok} onClick={() => void handleSave()} className="min-h-[44px] rounded border px-4 disabled:opacity-50">{t('조정 저장')}</button>
            <button type="button" onClick={onClose} className="min-h-[44px] rounded border px-4">{t('닫기')}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
