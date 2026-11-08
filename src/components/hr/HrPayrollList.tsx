'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { payrollSchema } from '@/hooks/hr/hrSchemas';
import HrPending from './HrPending';

export default function HrPayrollList({ month, setMonth }: { month: string; setMonth: (month: string) => void }) {
  const { t } = useLanguage();
  const query = useHrRows('payroll-results', payrollSchema, { attribution_month: `${month}-01` }, /^\d{4}-\d{2}$/.test(month));
  const employees = useHrRows('employees', employeeSchema);
  return <section className="space-y-4">
    <h2>{t('급여 결과 목록')}</h2>
    <HrPending title={t("급여 계산·등록·지급·마감")} actions={['급여 등록', '급여 마감', '원천징수 내보내기']} />
    <label>{t('귀속 연월')}<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>
    {(query.error || employees.error) && <p role="alert">{t('급여 목록을 불러오지 못했습니다.')}</p>}
    {query.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{query.data?.map(payroll => <li key={payroll.id} className="p-3 border-b">
      {employees.data?.find(employee => employee.id === payroll.employee_id)?.name ?? t('직원 정보 없음')}
      {' · '}{payroll.attribution_month} · {t('총액')}: {payroll.gross_amount_krw}{t('원')}
      {' · '}{t('공제')}: {payroll.deduction_amount_krw}{t('원')} · {t('실수령')}: {payroll.net_amount_krw}{t('원')}
    </li>)}</ul>
  </section>;
}
