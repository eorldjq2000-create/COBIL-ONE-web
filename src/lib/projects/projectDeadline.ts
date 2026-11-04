import { toKstDateString } from '@/lib/kst';
import type { ProjectDeadlineStatus, ProjectMilestone, ProjectStatus } from './projectTypes';

export function getKstToday(): string {
  return toKstDateString(new Date());
}

export function calculateDaysDifference(
  targetDateStr: string,
  baseDateStr?: string
): number {
  const base = baseDateStr ? baseDateStr.slice(0, 10) : getKstToday();
  const target = targetDateStr.slice(0, 10);

  const baseMs = Date.parse(`${base}T00:00:00+09:00`);
  const targetMs = Date.parse(`${target}T00:00:00+09:00`);

  if (isNaN(baseMs) || isNaN(targetMs)) return 0;
  return Math.round((targetMs - baseMs) / (24 * 60 * 60 * 1000));
}

export interface CheckDeadlineInput {
  end: string;
  milestones?: ProjectMilestone[];
  status?: ProjectStatus;
  baseDate?: string;
}

export function checkProjectDeadlines(
  input: CheckDeadlineInput
): ProjectDeadlineStatus {
  const baseDate = input.baseDate || getKstToday();
  const isTerminal = input.status === 'COMPLETED' || input.status === 'CANCELLED';

  const daysRemaining = calculateDaysDifference(input.end, baseDate);
  const isOverdue = !isTerminal && daysRemaining < 0;

  let overdueMilestonesCount = 0;
  let upcomingMilestonesCount = 0;

  for (const m of input.milestones || []) {
    if (!m.completed) {
      const diff = calculateDaysDifference(m.target_date, baseDate);
      if (diff < 0) {
        overdueMilestonesCount++;
      } else if (diff <= 7) {
        upcomingMilestonesCount++;
      }
    }
  }

  let alert_level: ProjectDeadlineStatus['alert_level'] = 'NONE';
  if (!isTerminal) {
    if (isOverdue || overdueMilestonesCount > 0) {
      alert_level = 'OVERDUE';
    } else if (daysRemaining <= 7 || upcomingMilestonesCount > 0) {
      alert_level = 'URGENT';
    } else if (daysRemaining <= 30) {
      alert_level = 'UPCOMING';
    }
  }

  return {
    is_overdue: isOverdue,
    days_remaining: daysRemaining,
    alert_level,
    overdue_milestones_count: overdueMilestonesCount,
    upcoming_milestones_count: upcomingMilestonesCount,
  };
}
