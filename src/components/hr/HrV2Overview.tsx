'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { attendanceDaySchema } from '@/hooks/hr/hrSchemas';
import HrPending from './HrPending';

export default function HrV2Overview() {
  const { t } = useLanguage();
  const employees = useHrRows('employees', employeeSchema);
  const days = useHrRows('attendance-days', attendanceDaySchema);
  return <section className="p-6 space-y-4">
    <h1>{t('인사 현황')}</h1>
    <HrPending title={t("급여·52시간 준수 판정·지점별 통계")} />
    {(employees.error || days.error) && <p role="alert">{t('인사 현황을 불러오지 못했습니다.')}</p>}
    {(employees.loading || days.loading) && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{employees.data?.map(employee => <li key={employee.id} className="p-3 border-b">
      {employee.name} · {employee.employee_no} · {employee.hired_on} · {employee.status}
    </li>)}</ul>
    <table><thead><tr><th>{t('직원')}</th><th>{t('근무일')}</th><th>{t('근로 시간')}</th><th>{t('연장 시간')}</th></tr></thead>
      <tbody>{days.data?.map(day => <tr key={day.id}>
        <td>{employees.data?.find(employee => employee.id === day.employee_id)?.name ?? t('직원 정보 없음')}</td>
        <td>{day.work_date}</td><td>{day.worked_minutes / 60}</td><td>{day.overtime_minutes / 60}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}
