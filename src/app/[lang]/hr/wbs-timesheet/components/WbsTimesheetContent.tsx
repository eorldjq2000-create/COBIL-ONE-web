'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWbsTimesheet } from '@/hooks/hr/useWbsTimesheet';

export default function WbsTimesheetContent() {
  const { t } = useLanguage();
  const hr = useWbsTimesheet();
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [planned, setPlanned] = useState('');
  const [hours, setHours] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const act = async (action: () => Promise<unknown>) => {
    setFailed(false);
    try { await action(); } catch { setFailed(true); }
  };
  return <main className="p-6 space-y-4">
    <h1>{t('프로젝트 WBS 타임시트')}</h1>
    {(hr.error || failed) && <p role="alert">{t('공수 처리에 실패했습니다. 입력과 현재 상태를 확인하세요.')}</p>}
    {hr.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{hr.tasks.map(task => <li key={task.id} className="p-3 space-y-2 border-b">
      <p>{hr.projects.find(project => project.id === task.project_id)?.name ?? t('프로젝트 정보 없음')}
        {' · '}{task.title}{' · '}{t('계획')}: {task.planned_minutes === null ? t('미입력') : task.planned_minutes / 60}{t('시간')}</p>
      <p>{t('실적')}: {hr.times.filter(time => time.project_task_id === task.id).reduce((sum, time) => sum + time.minutes, 0) / 60}{t('시간')}</p>
      <form onSubmit={event => { event.preventDefault(); void act(() => hr.logHours(task.id, Number(hours[task.id]))); }}>
        <label>{t('추가 투입 시간')}<input required type="number" min="0.0166666667" max="24" step="any"
          value={hours[task.id] ?? ''} onChange={event => setHours(previous => ({ ...previous, [task.id]: event.target.value }))} /></label>
        <button disabled={hr.saving || !hours[task.id]?.trim()} className="min-h-[44px] px-3 border rounded">{t('공수 기록')}</button>
      </form>
      <ul>{hr.times.filter(time => time.project_task_id === task.id).map(time => <li key={time.id}>
        {time.work_date} · {time.minutes / 60}{t('시간')} · {time.status}
        {time.status === 'DRAFT' && <button type="button" disabled={hr.saving} className="min-h-[44px] px-3 border rounded"
          onClick={() => void act(() => hr.transitionTime(time.id, 'SUBMITTED'))}>{t('제출')}</button>}
        {time.status === 'SUBMITTED' && <button type="button" disabled={hr.saving} className="min-h-[44px] px-3 border rounded"
          onClick={() => void act(() => hr.transitionTime(time.id, 'APPROVED'))}>{t('공수 승인')}</button>}
      </li>)}</ul>
    </li>)}</ul>
    <form className="grid gap-3 max-w-md" onSubmit={event => {
      event.preventDefault();
      void act(() => hr.createTask({ project_id: projectId, title, assignee_id: assignee, planned_minutes: Number(planned) * 60 }));
    }}>
      <label>{t('프로젝트')}<select required value={projectId} onChange={event => setProjectId(event.target.value)}>
        <option value="">{t('선택하세요')}</option>
        {hr.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></label>
      <label>{t('과제명')}<input required value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>{t('담당자')}<select required value={assignee} onChange={event => setAssignee(event.target.value)}>
        <option value="">{t('선택하세요')}</option>
        {hr.employees.filter(employee => employee.member_id !== null).map(employee =>
          <option key={employee.id} value={employee.member_id!}>{employee.name}</option>)}
      </select></label>
      <label>{t('계획 공수 (시간)')}<input required type="number" min="0" step="any" value={planned} onChange={event => setPlanned(event.target.value)} /></label>
      <button disabled={hr.saving || !projectId || !title.trim() || !assignee || !planned.trim()} className="min-h-[44px] border rounded">{t('과제 등록')}</button>
    </form>
  </main>;
}
