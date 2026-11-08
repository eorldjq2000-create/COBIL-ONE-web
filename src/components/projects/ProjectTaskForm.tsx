'use client';

import { useState } from 'react';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import type { MemberOption } from '@/hooks/useCollaborationTasks';

const taskSchema = z.object({
  project_id: v2Uuid, parent_id: z.null(), title: z.string().trim().min(1).max(200),
  assignee_id: v2Uuid.nullable(), due_date: z.iso.date().nullable(),
  planned_minutes: z.number().int().min(0).max(2147483647).nullable(),
}).strict();
export default function ProjectTaskForm({ projectId, onCreated }: { projectId: string; onCreated: () => Promise<unknown> }) {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const employees = useV2List<MemberOption>('employees', { limit: 200 }, { ...scope.context, enabled: scope.ready });
  const write = useV2Mutation('project-tasks', scope.context);
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [due, setDue] = useState('');
  const [minutes, setMinutes] = useState('');
  const [failed, setFailed] = useState(false);
  return <form className="border rounded p-3 space-y-3" onSubmit={async event => {
    event.preventDefault();
    if (!scope.ready || write.loading) return;
    const input = taskSchema.safeParse({
      project_id: projectId, parent_id: null, title, assignee_id: assignee === '' ? null : assignee,
      due_date: due === '' ? null : due, planned_minutes: minutes === '' ? null : Number(minutes),
    });
    if (!input.success || (assignee && !employees.data?.some(employee => employee.member_id === assignee))) { setFailed(true); return; }
    try { await write.mutate(input.data); setTitle(''); setFailed(false); await onCreated(); }
    catch { setFailed(true); }
  }}>
    <V2LoadState error={employees.error} />
    <label>{t('업무 제목')}<input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} className="border p-2" /></label>
    <label>{t('업무 담당자')}<select value={assignee} onChange={event => setAssignee(event.target.value)} className="border p-2">
      <option value="">{t('미지정')}</option>{(employees.data ?? []).filter(employee => employee.member_id).map(employee =>
        <option key={employee.member_id} value={employee.member_id!}>{employee.name}</option>)}
    </select></label>
    <label>{t('업무 마감일')}<input type="date" value={due} onChange={event => setDue(event.target.value)} className="border p-2" /></label>
    <label>{t('예정 공수(분)')}<input type="number" min={0} max={2147483647} value={minutes} onChange={event => setMinutes(event.target.value)} className="border p-2" /></label>
    <button disabled={write.loading || !title.trim()}>{t('프로젝트 업무 등록')}</button>
    {failed && <p role="alert">{t('업무 등록에 실패했습니다.')}</p>}
  </form>;
}
