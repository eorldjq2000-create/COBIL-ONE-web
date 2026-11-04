import type { Project, ProjectStatus } from '@/lib/projects/projectTypes';

export type ProjectDetailTab = 'overview' | 'wbs' | 'profit' | 'milestones' | 'history';

export interface ProjectModalState {
  type: 'CREATE' | 'STATUS_CHANGE';
  project?: Project;
}

export interface ProjectFilterOptions {
  status: string;
  search: string;
}

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNING: '기획',
  IN_PROGRESS: '진행중',
  ON_HOLD: '보류',
  COMPLETED: '완료',
  CANCELLED: '취소',
};

export const PROJECT_STATUS_BADGE_COLORS: Record<ProjectStatus, string> = {
  PLANNING: 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  ON_HOLD: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
};
