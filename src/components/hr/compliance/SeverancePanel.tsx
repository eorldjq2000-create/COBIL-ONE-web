'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { useSeverance } from '@/hooks/hr/useSeverance';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import HrPending from '../HrPending';

export default function SeverancePanel() {
  const { t } = useLanguage();
  const query = useSeverance();
  const employees = useHrRows('employees', employeeSchema);
  return <section className="space-y-3">
    <h2>{t('퇴직금 목록')}</h2>
    <HrPending title={t("퇴직금 계산·충당부채 전표")} actions={['전표 생성']} />
    {(query.error || employees.error) && <p role="alert">{t('퇴직금 목록을 불러오지 못했습니다.')}</p>}
    <ul>{query.rows.map(item => <li key={item.id}>
      {employees.data?.find(employee => employee.id === item.employee_id)?.name ?? t('직원 정보 없음')}
      {' · '}{item.service_days}{t('일')} · {item.severance_amount_krw}{t('원')} · {item.net_severance_krw}{t('원')}
    </li>)}</ul>
  </section>;
}
