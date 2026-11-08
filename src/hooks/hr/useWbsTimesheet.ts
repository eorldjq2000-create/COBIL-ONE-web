'use client';

import { z } from 'zod';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { employeeSchema, row, useHrRows } from './useHrRows';
import { toKstDateString } from '@/lib/kst';

const projectSchema = z.object({ ...row, name: z.string(), project_code: z.string() });
const taskSchema = z.object({ ...row, project_id: z.uuid(), title: z.string(),
  assignee_id: z.uuid().nullable(), planned_minutes: z.number().int().nonnegative().nullable() });
const timeSchema = z.object({ ...row, member_id: z.uuid(), project_id: z.uuid().nullable(),
  project_task_id: z.uuid().nullable(), work_date: z.string(), minutes: z.number().int().positive(), status: z.string() });
export type WbsProject = z.infer<typeof projectSchema>;
export type WbsTaskItem = z.infer<typeof taskSchema>;
const createSchema = z.object({ project_id: z.uuid(), title: z.string().trim().min(1),
  assignee_id: z.uuid(), planned_minutes: z.number().int().nonnegative().max(2147483647) }).strict();

export function useWbsTimesheet() {
  const projects = useHrRows('projects', projectSchema);
  const tasks = useHrRows('project-tasks', taskSchema);
  const times = useHrRows('timesheets', timeSchema);
  const employees = useHrRows('employees', employeeSchema);
  const taskMutation = useV2Mutation('project-tasks', tasks.context);
  const timeMutation = useV2Mutation('timesheets', times.context);
  const refresh = async () => { await Promise.all([tasks.refetch(), times.refetch()]); };
  const createTask = async (input: z.input<typeof createSchema>) => {
    if (!tasks.context.enabled) throw new Error('회사·지점을 선택하세요.');
    await taskMutation.mutate(createSchema.parse(input));
    await tasks.refetch();
  };
  const logHours = async (taskId: string, hours: number) => {
    const task = tasks.data?.find(item => item.id === taskId);
    const minutes = hours * 60;
    if (!task || !times.context.enabled || !times.memberId ||
      !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error('과제와 투입 시간을 확인하세요.');
    await timeMutation.mutate({ member_id: times.memberId, project_id: task.project_id,
      project_task_id: task.id, work_date: toKstDateString(), minutes });
    await times.refetch();
  };
  const transitionTime = async (id: string, to: 'SUBMITTED' | 'APPROVED') => {
    const item = times.data?.find(item => item.id === id);
    if (!item || !times.context.enabled ||
      (to === 'SUBMITTED' ? item.status !== 'DRAFT' : item.status !== 'SUBMITTED')) throw new Error('현재 상태를 확인하세요.');
    await timeMutation.mutate({ from: item.status, to }, { id, action: 'transition' });
    await times.refetch();
  };
  return { projects: projects.data ?? [], tasks: tasks.data ?? [], times: times.data ?? [],
    employees: employees.data ?? [], memberId: times.memberId,
    loading: projects.loading || tasks.loading || times.loading || employees.loading,
    error: projects.error || tasks.error || times.error || employees.error,
    saving: taskMutation.loading || timeMutation.loading, refresh, createTask, logHours, transitionTime };
}
