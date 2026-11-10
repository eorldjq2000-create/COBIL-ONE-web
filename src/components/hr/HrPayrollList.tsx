'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { payrollSchema } from '@/hooks/hr/hrSchemas';
import { v2Fetch } from '@/lib/v2/client';
import HrPending from './HrPending';

export default function HrPayrollList({ month, setMonth }: { month: string; setMonth: (month: string) => void }) {
  const { t } = useLanguage();
  const [running, setRunning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const query = useHrRows('payroll-results', payrollSchema, { attribution_month: `${month}-01` }, /^\d{4}-\d{2}$/.test(month));
  const employees = useHrRows('employees', employeeSchema);

  const runAction = async (action: 'calculate' | 'review', payrollRunId: string, rowVersion = 1) => {
    if (!query.context.enabled) return;
    setRunning(true);
    setActionError(null);
    try {
      await v2Fetch('/api/v2/hr/payroll-actions', {
        method: 'POST',
        body: JSON.stringify({ action, payroll_run_id: payrollRunId, row_version: rowVersion }),
        ...query.context,
      });
      await query.refetch();
    } catch {
      setActionError(t('급여 작업 처리에 실패했습니다.'));
    } finally {
      setRunning(false);
    }
  };

  return <section className="space-y-4">
    <h2>{t('급여 결과 목록')}</h2>
    <HrPending title={t("급여 마감 및 전산 매체")} actions={['급여 마감', '원천징수 내보내기']} />
    <div className="flex items-center gap-3">
      <label>{t('귀속 연월')}<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>
    </div>
    {(query.error || employees.error || actionError) && <p role="alert">{actionError ?? t('급여 목록을 불러오지 못했습니다.')}</p>}
    {query.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{query.data?.map(payroll => <li key={payroll.id} className="p-3 border-b flex items-center justify-between">
      <div>
        {employees.data?.find(employee => employee.id === payroll.employee_id)?.name ?? t('직원 정보 없음')}
        {' · '}{payroll.attribution_month} · {t('총액')}: {payroll.gross_amount_krw}{t('원')}
        {' · '}{t('공제')}: {payroll.deduction_amount_krw}{t('원')} · {t('실수령')}: {payroll.net_amount_krw}{t('원')}
      </div>
      <button type="button" disabled={running} onClick={() => runAction('review', payroll.payroll_run_id, payroll.row_version)}
        className="min-h-[44px] px-3 border rounded text-sm">
        {running ? t('처리 중...') : t('급여 검토')}
      </button>
    </li>)}</ul>
  </section>;
}
