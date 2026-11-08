'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useEducationCompliances } from '@/hooks/useEducationCompliances';
import HrPending from './HrPending';

export default function EducationComplianceWidget() {
  const { t } = useLanguage();
  const hr = useEducationCompliances();
  const [employeeId, setEmployeeId] = useState('');
  const [educationId, setEducationId] = useState('');
  const [notes, setNotes] = useState('');
  const [failed, setFailed] = useState(false);
  const act = async (action: () => Promise<unknown>) => {
    setFailed(false);
    try { await action(); } catch { setFailed(true); }
  };
  return <section className="p-6 space-y-4">
    <h2>{t('법정 교육 신청 및 이수 현황')}</h2>
    <HrPending title={t("수료증 업로드·OCR·배치일 경보")} actions={['수료증 파일 선택']} />
    {(hr.error || failed) && <p role="alert">{t('교육 처리에 실패했습니다. 입력과 현재 상태를 확인하세요.')}</p>}
    {hr.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{hr.records.map(record => <li key={record.id}>
      {hr.courses.find(course => course.id === record.education_id)?.name ?? t('교육 정보 없음')}
      {' · '}{record.completed_on} · {record.expires_on ?? t('만료일 없음')} · {record.institution}
    </li>)}</ul>
    <ul>{hr.registrations.map(item => <li key={item.id}>
      {hr.employees.find(employee => employee.id === item.employee_id)?.name ?? t('직원 정보 없음')}
      {' · '}{hr.courses.find(course => course.id === item.education_id)?.name ?? t('교육 정보 없음')} · {item.status}
      {item.status === 'APPLIED' && (['APPROVED', 'REJECTED'] as const).map(to => <button type="button" key={to}
        disabled={hr.isSubmitting} className="min-h-[44px] px-3 border rounded" onClick={() => void act(() => hr.reviewCertificate(item.id, to))}>
        {to === 'APPROVED' ? t('교육 승인') : t('교육 반려')}
      </button>)}
    </li>)}</ul>
    <form className="grid gap-3 max-w-md" onSubmit={event => {
      event.preventDefault();
      void act(() => hr.registerNewHire({ employee_id: employeeId, education_id: educationId,
        registered_at: new Date().toISOString(), notes: notes.trim() === '' ? null : notes.trim() }));
    }}>
      <label>{t('교육 대상 직원')}<select required value={employeeId} onChange={event => setEmployeeId(event.target.value)}>
        <option value="">{t('선택하세요')}</option>
        {hr.employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
      </select></label>
      <label>{t('교육 과정')}<select required value={educationId} onChange={event => setEducationId(event.target.value)}>
        <option value="">{t('선택하세요')}</option>
        {hr.courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
      </select></label>
      <label>{t('교육 메모')}<input value={notes} maxLength={1000} onChange={event => setNotes(event.target.value)} /></label>
      <button disabled={hr.isSubmitting || !employeeId || !educationId} className="min-h-[44px] border rounded">{t('교육 신청')}</button>
    </form>
  </section>;
}
