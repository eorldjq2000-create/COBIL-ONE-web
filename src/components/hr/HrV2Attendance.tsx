'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { attendanceEventSchema } from '@/hooks/hr/hrSchemas';

export default function HrV2Attendance({ onCheckIn }: { onCheckIn: () => Promise<void> }) {
  const { t } = useLanguage();
  const events = useHrRows('attendance-events', attendanceEventSchema);
  const employees = useHrRows('employees', employeeSchema);
  return <section className="p-6 space-y-4">
    <h2>{t('근태 기록')}</h2>
    <button type="button" disabled={events.loading || employees.loading || Boolean(events.error || employees.error)}
      className="min-h-[44px] px-3 border rounded" onClick={() => void onCheckIn()}>{t('출퇴근 처리')}</button>
    {(events.error || employees.error) && <p role="alert">{t('근태 기록을 불러오지 못했습니다.')}</p>}
    <ul>{events.data?.map(event => <li key={event.id} className="p-3 border-b">
      {employees.data?.find(employee => employee.id === event.employee_id)?.name ?? t('직원 정보 없음')}
      {' · '}{event.event_type}{' · '}{new Date(event.occurred_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
    </li>)}</ul>
  </section>;
}
