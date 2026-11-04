'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useProjects } from './useProjects';
import ProjectList from './ProjectList';
import ProjectDetailView from './ProjectDetailView';
import ProjectCreateModal from './ProjectCreateModal';
import ProjectStatusModal from './ProjectStatusModal';

export default function ProjectMain() {
  const { t } = useLanguage();
  const {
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
    handleCreateProject,
    handleTransitionStatus,
    handleToggleMilestone,
  } = useProjects();

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs">
        <div>
          <h1 className="text-xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
            {t('프로젝트 관리 (PMS)')}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {t('예산·일정·WBS 공수 및 프로젝트 손익 통합 관리')}
          </p>
        </div>
      </div>

      {selectedProjectId && selectedProject ? (
        <ProjectDetailView
          project={selectedProject}
          details={details}
          loading={detailsLoading}
          onBack={() => setSelectedProjectId(null)}
          onOpenStatusModal={() => setModalState({ type: 'STATUS_CHANGE', project: selectedProject })}
          onToggleMilestone={handleToggleMilestone}
        />
      ) : (
        <ProjectList
          projects={projects}
          loading={loading}
          statusFilter={statusFilter}
          searchQuery={searchQuery}
          onSelectProject={(id) => setSelectedProjectId(id)}
          onChangeStatusFilter={setStatusFilter}
          onChangeSearchQuery={setSearchQuery}
          onOpenCreateModal={() => setModalState({ type: 'CREATE' })}
        />
      )}

      {modalState?.type === 'CREATE' && (
        <ProjectCreateModal
          onClose={() => setModalState(null)}
          onSubmit={handleCreateProject}
        />
      )}

      {modalState?.type === 'STATUS_CHANGE' && modalState.project && (
        <ProjectStatusModal
          project={modalState.project}
          onClose={() => setModalState(null)}
          onSubmit={handleTransitionStatus}
        />
      )}
    </div>
  );
}
