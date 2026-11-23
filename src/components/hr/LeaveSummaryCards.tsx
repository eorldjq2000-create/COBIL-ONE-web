'use client';

import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { employeeSchema, row, useHrRows } from '@/hooks/hr/useHrRows';
import { formatDaysAndHours, useLeaveBalance } from '@/hooks/hr/useLeaveBalance';
import { leaveErrorText } from '@/lib/hr/leaveErrorText';
import { V2Error } from '@/lib/v2/errors';
import { LeaveAdjustModal } from './leave/LeaveAdjustModal';
import { LeaveBalanceCards } from './leave/LeaveBalanceCards';

interface LeaveSummaryCardsProps {
  targetUid?: string;
}

const ledgerSchema = z.object({
  ...row,
  employee_id: z.uuid(),
  leave_policy_id: z.uuid(),
  event_date: z.string(),
  units: z.string(),
  event_type: z.string(),
  source_type: z.string(),
  reversal_of_id: z.uuid().nullable(),
  reason: z.string().nullish(),
});

export default function LeaveSummaryCards({ targetUid }: LeaveSummaryCardsProps) {
  const { t } = useLanguage();
  const ledgerTitleId = useId();
  const employees = useHrRows('employees', employeeSchema);
  const [employeeId, setEmployeeId] = useState('');
  const [asOf, setAsOf] = useState('');
  const [adjustOpen, setAdjustOpen] = useState(false);

  useEffect(() => {
    if (!employeeId && targetUid && employees.data) {
      const matched = employees.data.find((emp) => emp.member_id === targetUid);
      if (matched) setEmployeeId(matched.id);
    }
  }, [employeeId, targetUid, employees.data]);

  const validAsOf = /^\d{4}-\d{2}-\d{2}$/.test(asOf) ? asOf : undefined;
  const balance = useLeaveBalance({
    employeeId: employeeId || undefined,
    asOf: validAsOf,
    enabled: Boolean(employeeId),
  });

  const ledgers = useHrRows('leave-ledgers', ledgerSchema, { employee_id: employeeId }, Boolean(employeeId));
  const selectedEmployee = employees.data?.find((emp) => emp.id === employeeId);

  const eventLabel = (item: z.infer<typeof ledgerSchema>) => {
    if (item.reversal_of_id) return t('사용 되돌림');
    if (item.event_type === 'ACCRUAL') return t('발생');
    if (item.event_type === 'USE') return t('사용');
    if (item.event_type === 'ADJUST') return t('조정');
    return item.event_type;
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('직원')}</span>
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="min-h-[44px] rounded border px-3"
          >
            <option value="">{t('선택')}</option>
            {employees.data?.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('기준일')}</span>
          <input
            type="date"
            value={asOf}
            onChange={(e) => setAsOf(e.target.value)}
            className="min-h-[44px] rounded border px-3"
          />
        </label>
        <button
          type="button"
          disabled={!employeeId || !balance.data || balance.data.mode === 'OFF'}
          onClick={() => setAdjustOpen(true)}
          className="min-h-[44px] rounded border px-4 disabled:opacity-50"
        >
          {t('연차 조정')}
        </button>
      </div>

      {!employeeId && <p>{t('직원을 선택하세요')}</p>}

      {employeeId && balance.loading && <p>{t('불러오는 중')}</p>}

      {employeeId && balance.errorCode && (
        <div className="space-y-2">
          <p role="alert">{leaveErrorText(t, balance.errorCode)}</p>
          <button type="button" onClick={() => void balance.refetch()} className="min-h-[44px] rounded border px-3">
            {t('다시 시도')}
          </button>
        </div>
      )}

      {employeeId && balance.data && <LeaveBalanceCards view={balance.data} admin />}

      <div className="space-y-2">
        <h3 id={ledgerTitleId} className="font-semibold">
          {t('휴가 원장')}
        </h3>
        {ledgers.error && <p role="alert">{leaveErrorText(t, ledgers.error instanceof V2Error ? ledgers.error.code : null)}</p>}
        {employeeId && !ledgers.error && ledgers.data && ledgers.data.length === 0 && (
          <p>{t('원장 기록이 없습니다.')}</p>
        )}
        <ul aria-labelledby={ledgerTitleId} className="space-y-1">
          {ledgers.data?.map((item) => (
            <li key={item.id} className="flex flex-wrap gap-2 text-sm">
              <span>{item.event_date}</span>
              <span>{eventLabel(item)}</span>
              <span>{formatDaysAndHours(Number(item.units))}</span>
              {item.reason && <span>{item.reason}</span>}
            </li>
          ))}
        </ul>
      </div>

      {selectedEmployee && (
        <LeaveAdjustModal
          isOpen={adjustOpen}
          employee={{ id: selectedEmployee.id, name: selectedEmployee.name }}
          defaultDate={validAsOf ?? balance.data?.today ?? ''}
          onClose={() => setAdjustOpen(false)}
          onSaved={async () => {
            setAdjustOpen(false);
            toast.success(t('조정했습니다.'));
            await balance.refetch();
            await ledgers.refetch();
          }}
        />
      )}
    </section>
  );
}
