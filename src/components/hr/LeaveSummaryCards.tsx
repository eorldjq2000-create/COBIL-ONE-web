'use client';

import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { employeeSchema, row, useHrRows } from '@/hooks/hr/useHrRows';
import HrPending from './HrPending';

interface LeaveSummaryCardsProps { totalAllocatedHours?: number; usedHours?: number; usedSickDays?: number; targetUid?: string }
const ledgerSchema = z.object({ ...row, employee_id: z.uuid(), leave_policy_id: z.uuid(), event_date: z.string(),
  units: z.string(), event_type: z.string(), source_type: z.string(), reversal_of_id: z.uuid().nullable() });

export default function LeaveSummaryCards({ targetUid }: LeaveSummaryCardsProps) {
  const { t } = useLanguage();
  const employees = useHrRows('employees', employeeSchema);
  const target = targetUid ?? employees.memberId;
  const employee = employees.data?.find(item => item.member_id === target);
  const query = useHrRows('leave-ledgers', ledgerSchema, { employee_id: employee?.id }, Boolean(employee));
  return <section className="space-y-3">
    <h3>{t('휴가 원장')}</h3>
    {(query.error || employees.error) && <p role="alert">{t('휴가 원장을 불러오지 못했습니다.')}</p>}
    <ul>{query.data?.map(item => <li key={item.id}>{item.event_date} · {item.event_type} · {item.units}{t('단위')}</li>)}</ul>
    <HrPending title={t("연차 잔여 시간 계산·수동 조정")} actions={['잔여 조정']} />
  </section>;
}
