'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { useInsuranceFiling } from '@/hooks/hr/useInsuranceFiling';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import HrPending from '@/components/hr/HrPending';

export default function HrInsurancesContent() {
  const { t } = useLanguage();
  const filing = useInsuranceFiling();
  const employees = useHrRows('employees', employeeSchema);
  return <main className="p-6 space-y-4">
    <h1>{t('4대보험 목록')}</h1>
    <HrPending title={t("4대보험 서식 내보내기")} actions={['신고 파일 만들기(EDI)']} />
    {(filing.error || employees.error) && <p role="alert">{t('보험 목록을 불러오지 못했습니다.')}</p>}
    {filing.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{filing.profiles.map(profile => <li key={profile.id} className="p-3 border-b">
      {employees.data?.find(employee => employee.id === profile.employee_id)?.name ?? t('직원 정보 없음')}
      {' · '}{profile.insurance_type} · {profile.acquired_on ?? '—'} ~ {profile.lost_on ?? '—'} · {profile.status}
    </li>)}</ul>
    <h2>{t('보험 사건')}</h2>
    <ul>{filing.events.map(event => <li key={event.id} className="p-2 border-b">
      {event.event_date} · {event.event_type} · {event.status}
    </li>)}</ul>
    <h2>{t('보험료 원장')}</h2>
    <ul>{filing.ledger.map(item => <li key={item.id} className="p-2 border-b">
      {item.insurance_type} · {item.period_month} · {t('직원 부담')}: {item.employee_amount_krw}{t('원')}
      {' · '}{t('회사 부담')}: {item.employer_amount_krw}{t('원')} · {t('조정')}: {item.adjustment_amount_krw}{t('원')}
    </li>)}</ul>
  </main>;
}
