'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import { useProjects } from './useProjects';
import ProjectList from './ProjectList';
import ProjectDetailView from './ProjectDetailView';
import ProjectCreateModal from './ProjectCreateModal';
import ProjectStatusModal from './ProjectStatusModal';

function ProjectContent() {
  const { t } = useLanguage();
  const state = useProjects();
  return <main className="max-w-7xl mx-auto p-6 space-y-4">
    <h1 className="text-xl font-bold">{t('프로젝트 관리')}</h1>
    <V2LoadState loading={state.loading} error={state.error} retry={state.fetchProjects} />
    {state.errorMessage && <p role="alert">{t(state.errorMessage)}</p>}
    {state.selectedProject ? <ProjectDetailView
      project={state.selectedProject} tasks={state.details?.tasks ?? []} parties={state.parties}
      loading={state.detailsLoading} onBack={() => state.setSelectedProjectId(null)}
      onOpenStatusModal={() => state.setModalState('STATUS_CHANGE')} onTaskCreated={state.fetchProjectDetails}
    /> : <ProjectList projects={state.projects} parties={state.parties} loading={state.loading}
      statusFilter={state.statusFilter} searchQuery={state.searchQuery}
      onSelectProject={state.setSelectedProjectId} onChangeStatusFilter={state.setStatusFilter}
      onChangeSearchQuery={state.setSearchQuery} onOpenCreateModal={() => state.setModalState('CREATE')} />}
    {state.modalState === 'CREATE' && <ProjectCreateModal parties={state.parties} onClose={() => state.setModalState(null)} onSubmit={state.handleCreateProject} />}
    {state.modalState === 'STATUS_CHANGE' && state.selectedProject && <ProjectStatusModal
      project={state.selectedProject} onClose={() => state.setModalState(null)} onSubmit={state.handleTransitionStatus} />}
  </main>;
}
export default function ProjectMain() {
  return <CollaborationV2Provider><ProjectContent /></CollaborationV2Provider>;
}
