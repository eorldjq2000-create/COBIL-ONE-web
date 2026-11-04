'use client';

import { useState, useEffect, useCallback } from 'react';
import type { Project, ProjectStatus } from '@/lib/projects/projectTypes';
import type { CreateProjectInput } from '@/lib/projects/projectSchema';
import type { ProjectDetailsResult } from '@/services/projects/projectQueryService';
import type { ProjectModalState } from './projectUiTypes';

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [details, setDetails] = useState<ProjectDetailsResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [detailsLoading, setDetailsLoading] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [modalState, setModalState] = useState<ProjectModalState | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await fetch(`/api/projects?${params.toString()}`);
      if (!res.ok) throw new Error('FETCH_FAILED');
      const data = await res.json();
      setProjects(data.projects || []);
    } catch {
      setErrorMessage('프로젝트 목록을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  const fetchProjectDetails = useCallback(async (id: string) => {
    setDetailsLoading(true);
    try {
      const res = await fetch(`/api/projects/${id}`);
      if (!res.ok) throw new Error('DETAILS_FAILED');
      const data = await res.json();
      setDetails(data);
    } catch {
      setErrorMessage('프로젝트 상세 정보를 불러오는 중 오류가 발생했습니다.');
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  useEffect(() => {
    if (selectedProjectId) {
      fetchProjectDetails(selectedProjectId);
    } else {
      setDetails(null);
    }
  }, [selectedProjectId, fetchProjectDetails]);

  const handleCreateProject = async (input: CreateProjectInput): Promise<boolean> => {
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CREATE_PROJECT', ...input }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'CREATE_FAILED');
      }
      await fetchProjects();
      setModalState(null);
      return true;
    } catch {
      return false;
    }
  };

  const handleTransitionStatus = async (
    target_status: ProjectStatus,
    note?: string
  ): Promise<boolean> => {
    if (!selectedProjectId) return false;
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TRANSITION_STATUS',
          project_id: selectedProjectId,
          target_status,
          note,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'TRANSITION_FAILED');
      }
      await Promise.all([fetchProjects(), fetchProjectDetails(selectedProjectId)]);
      setModalState(null);
      return true;
    } catch {
      return false;
    }
  };

  const handleToggleMilestone = async (
    milestone_id: string,
    completed: boolean
  ): Promise<boolean> => {
    if (!selectedProjectId) return false;
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_MILESTONE',
          project_id: selectedProjectId,
          milestone_id,
          completed,
        }),
      });
      if (!res.ok) throw new Error('MILESTONE_FAILED');
      await fetchProjectDetails(selectedProjectId);
      return true;
    } catch {
      return false;
    }
  };

  const selectedProject = projects.find((p) => p.id === selectedProjectId) || details?.project || null;

  return {
    projects,
    selectedProjectId,
    setSelectedProjectId,
    selectedProject,
    details,
    loading,
    detailsLoading,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    modalState,
    setModalState,
    errorMessage,
    fetchProjects,
    fetchProjectDetails,
    handleCreateProject,
    handleTransitionStatus,
    handleToggleMilestone,
  };
}
