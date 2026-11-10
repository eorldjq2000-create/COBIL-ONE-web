'use client';

import { useRef, useState } from 'react';
import { z } from 'zod';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import { v2Fetch } from '@/lib/v2/client';

interface TaskRow {
  id: string; title: string; assignee_id: string | null; due_date: string | null;
  status: string; created_at: string;
}
export interface MemberOption { member_id: string | null; name: string }
export interface TaskItem {
  id: string; title: string; assignee: string; status: string;
  dueDate: string | null; branch_id?: string; created_at?: string;
}
const taskInput = z.object({
  title: z.string().trim().min(1).max(2000), assignee_id: v2Uuid.nullable(), due_date: z.iso.date().nullable(),
}).strict();

export function useCollaborationTasks() {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const context = { ...scope.context, enabled: scope.ready };
  const list = useV2List<TaskRow>('collaboration-tasks', { limit: 200 }, context);
  const employees = useV2List<MemberOption>('employees', { limit: 200 }, context);
  const write = useV2Mutation('collaboration-tasks', scope.context);
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['collaboration_task'], list.refetch);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newAssignee, setNewAssignee] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newBranchId, setNewBranchId] = useState('');
  const idemRef = useRef<{ sig: string; key: string } | null>(null);
  const members = employees.data ?? [];
  const tasks: TaskItem[] = (list.data ?? []).map(row => ({
    id: row.id, title: row.title, status: row.status, dueDate: row.due_date, created_at: row.created_at,
    assignee: row.assignee_id === null ? t('미지정') :
      members.find(member => member.member_id === row.assignee_id)?.name ?? t('이름 확인 필요'),
  }));
  const handleCreateTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!scope.ready || write.loading) return;
    const input = taskInput.safeParse({
      title: newTitle, assignee_id: newAssignee === '' ? null : newAssignee,
      due_date: newDueDate === '' ? null : newDueDate,
    });
    if (!input.success || (newAssignee && !members.some(member => member.member_id === newAssignee))) {
      toast.error(t('제목과 담당자·날짜를 확인하세요.'));
      return;
    }
    try {
      await write.mutate(input.data);
      setNewTitle('');
      setIsTaskModalOpen(false);
      await list.refetch();
      toast.success(t('신규 Task가 등록되었습니다.'));
    } catch { toast.error(t('Task 등록 중 오류가 발생했습니다.')); }
  };
  const handleToggleTaskStatus = async (taskId: string, currentStatus: string) => {
    if (!scope.ready) return;
    if (currentStatus === 'DONE' || currentStatus === 'CANCELLED') {
      toast.info(t('이미 완료되거나 취소된 작업입니다.'));
      return;
    }
    try {
      const path = `/api/v2/groupware/tasks/${encodeURIComponent(taskId)}/act`;
      const bodyStr = JSON.stringify({ action: 'COMPLETE' });
      const sig = JSON.stringify(['POST', path, bodyStr]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: crypto.randomUUID() };
      }
      await v2Fetch(path, {
        method: 'POST',
        companyId: scope.context.companyId,
        branchId: scope.context.branchId,
        headers: { 'Idempotency-Key': idemRef.current.key },
        body: bodyStr,
      });
      idemRef.current = null;
      await list.refetch();
      toast.success(t('Task 상태가 변경되었습니다.'));
    } catch {
      toast.error(t('상태 변경 중 오류가 발생했습니다.'));
    }
  };
  return {
    tasks, loadingTasks: scope.loading || list.loading, members,
    error: scope.error || list.error || employees.error || realtimeError, refetch: list.refetch,
    branches: [] as { id: string; name: string }[], newBranchId, setNewBranchId,
    isTaskModalOpen, setIsTaskModalOpen, newTitle, setNewTitle, newAssignee, setNewAssignee,
    newDueDate, setNewDueDate, isSubmitting: write.loading, handleCreateTask, handleToggleTaskStatus,
  };
}
