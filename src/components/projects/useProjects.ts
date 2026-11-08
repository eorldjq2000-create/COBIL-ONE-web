'use client';

import { useState } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import type { PartyRow, ProjectInput, ProjectRow, ProjectTaskRow } from './projectV2Types';
import { projectTransitions } from './projectV2Types';

export function useProjects() {
  const scope = useCollaborationV2();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalState, setModalState] = useState<'CREATE' | 'STATUS_CHANGE' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const context = { ...scope.context, enabled: scope.ready };
  const list = useV2List<ProjectRow>('projects', { limit: 200, filters: { status: statusFilter === 'ALL' ? undefined : statusFilter } }, context);
  const parties = useV2List<PartyRow>('parties', { limit: 200 }, context);
  const tasks = useV2List<ProjectTaskRow>('project-tasks', { limit: 200, filters: { project_id: selectedProjectId } },
    { ...context, enabled: scope.ready && Boolean(selectedProjectId) });
  const write = useV2Mutation('projects', scope.context);
  const refresh = async () => { await Promise.all([list.refetch(), tasks.refetch()]); };
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['project', 'project_task'], refresh);
  const projects = (list.data ?? []).filter(row => row.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
    row.project_code.toLowerCase().includes(searchQuery.trim().toLowerCase()));
  const selectedProject = list.data?.find(row => row.id === selectedProjectId) ?? null;
  const handleCreateProject = async (input: ProjectInput) => {
    if (!scope.ready || write.loading) return false;
    try {
      await write.mutate(input);
      await list.refetch();
      setModalState(null);
      return true;
    } catch { setErrorMessage('프로젝트 생성에 실패했습니다.'); return false; }
  };
  const handleTransitionStatus = async (status: string) => {
    if (!scope.ready || !selectedProject || write.loading ||
      !projectTransitions[selectedProject.status]?.includes(status)) return false;
    try {
      await write.mutate({ from: selectedProject.status, to: status }, { id: selectedProject.id, action: 'transition' });
      await list.refetch();
      setModalState(null);
      return true;
    } catch { setErrorMessage('프로젝트 상태 변경에 실패했습니다.'); return false; }
  };
  return {
    projects, selectedProjectId, setSelectedProjectId, selectedProject,
    details: selectedProject ? { project: selectedProject, tasks: tasks.data ?? [] } : null,
    loading: scope.loading || list.loading, detailsLoading: tasks.loading,
    error: scope.error || list.error || parties.error || tasks.error || realtimeError, errorMessage,
    statusFilter, setStatusFilter, searchQuery, setSearchQuery, modalState, setModalState,
    parties: parties.data ?? [], saving: write.loading, fetchProjects: list.refetch,
    fetchProjectDetails: tasks.refetch, handleCreateProject, handleTransitionStatus,
    handleToggleMilestone: async (_id: string, _completed: boolean) => false,
  };
}
