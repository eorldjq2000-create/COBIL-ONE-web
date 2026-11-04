'use client';

import React from 'react';
import { Plus, Search, FolderKanban } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Project, ProjectStatus } from '@/lib/projects/projectTypes';
import { formatWon } from './projectFormatters';
import { PROJECT_STATUS_LABELS, PROJECT_STATUS_BADGE_COLORS } from './projectUiTypes';

interface ProjectListProps {
  projects: Project[];
  loading: boolean;
  statusFilter: string;
  searchQuery: string;
  onSelectProject: (id: string) => void;
  onChangeStatusFilter: (status: string) => void;
  onChangeSearchQuery: (query: string) => void;
  onOpenCreateModal: () => void;
}

const FILTER_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'ALL', label: '전체' },
  { key: 'PLANNING', label: '기획' },
  { key: 'IN_PROGRESS', label: '진행중' },
  { key: 'ON_HOLD', label: '보류' },
  { key: 'COMPLETED', label: '완료' },
  { key: 'CANCELLED', label: '취소' },
];

export default function ProjectList({
  projects,
  loading,
  statusFilter,
  searchQuery,
  onSelectProject,
  onChangeStatusFilter,
  onChangeSearchQuery,
  onOpenCreateModal,
}: ProjectListProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder={t('프로젝트명, 코드, 고객사 검색')}
            className="w-full pl-9 pr-4 py-2 text-xs rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-neutral-400"
          />
        </div>

        <button
          type="button"
          onClick={onOpenCreateModal}
          className="flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-colors shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t('새 프로젝트')}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChangeStatusFilter(opt.key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              statusFilter === opt.key
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shadow-xs'
                : 'bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800'
            }`}
          >
            {t(opt.label)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
          {t('프로젝트 목록을 불러오는 중...')}
        </div>
      ) : projects.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-2">
          <FolderKanban className="w-8 h-8 mx-auto text-neutral-300 dark:text-neutral-700" />
          <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">{t('등록된 프로젝트가 없습니다.')}</p>
          <p className="text-xs text-neutral-400">{t('우측 상단의 새 프로젝트 버튼을 눌러 등록해 보세요.')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {projects.map((p) => {
            const statusLabel = PROJECT_STATUS_LABELS[p.status] || p.status;
            const badgeClass = PROJECT_STATUS_BADGE_COLORS[p.status] || '';
            const completedMilestones = (p.milestones || []).filter((m) => m.completed).length;
            const totalMilestones = (p.milestones || []).length;

            return (
              <div
                key={p.id}
                onClick={() => onSelectProject(p.id)}
                className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 hover:border-neutral-400 dark:hover:border-neutral-600 transition-all cursor-pointer shadow-xs space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
                    {p.project_code}
                  </span>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${badgeClass}`}>
                    {statusLabel}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white line-clamp-1">
                    {p.project_name}
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {p.client_name} · {p.start} ~ {p.end}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs pt-2 border-t border-neutral-100 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 font-mono">
                  <span>{t('예산')}: {formatWon(p.budget)}</span>
                  <span>{t('마일스톤')}: {completedMilestones}/{totalMilestones}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
