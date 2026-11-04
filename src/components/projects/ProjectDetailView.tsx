'use client';

import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Project } from '@/lib/projects/projectTypes';
import type { ProjectDetailsResult } from '@/services/projects/projectQueryService';
import type { ProjectDetailTab } from './projectUiTypes';
import ProjectSummaryBanner from './ProjectSummaryBanner';
import ProjectOverviewTab from './ProjectOverviewTab';
import ProjectWbsTab from './ProjectWbsTab';
import ProjectProfitTab from './ProjectProfitTab';
import ProjectMilestonesTab from './ProjectMilestonesTab';
import ProjectHistoryTab from './ProjectHistoryTab';

interface ProjectDetailViewProps {
  project: Project;
  details: ProjectDetailsResult | null;
  loading: boolean;
  onBack: () => void;
  onOpenStatusModal: () => void;
  onToggleMilestone: (id: string, completed: boolean) => Promise<boolean>;
}

const TABS: Array<{ key: ProjectDetailTab; label: string }> = [
  { key: 'overview', label: '개요' },
  { key: 'wbs', label: 'WBS 작업' },
  { key: 'profit', label: '손익 분석' },
  { key: 'milestones', label: '마일스톤' },
  { key: 'history', label: '변경 이력' },
];

export default function ProjectDetailView({
  project,
  details,
  loading,
  onBack,
  onOpenStatusModal,
  onToggleMilestone,
}: ProjectDetailViewProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<ProjectDetailTab>('overview');

  const currentProject = details?.project || project;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('프로젝트 목록으로')}</span>
        </button>
      </div>

      <ProjectSummaryBanner
        project={currentProject}
        profitability={details?.profitability}
        deadlines={details?.deadlines}
        onOpenStatusModal={onOpenStatusModal}
      />

      <div className="flex border-b border-neutral-200 dark:border-neutral-800 gap-1 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.key
                ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
                : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
            }`}
          >
            {t(tab.label)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs text-neutral-400">
          {t('프로젝트 상세 정보를 불러오는 중...')}
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <ProjectOverviewTab project={currentProject} deadlines={details?.deadlines} />
          )}
          {activeTab === 'wbs' && (
            <ProjectWbsTab timesheets={details?.timesheets || []} />
          )}
          {activeTab === 'profit' && (
            <ProjectProfitTab profitability={details?.profitability} orders={details?.orders || []} />
          )}
          {activeTab === 'milestones' && (
            <ProjectMilestonesTab
              milestones={currentProject.milestones || []}
              onToggleMilestone={onToggleMilestone}
            />
          )}
          {activeTab === 'history' && (
            <ProjectHistoryTab history={currentProject.history || []} />
          )}
        </>
      )}
    </div>
  );
}
