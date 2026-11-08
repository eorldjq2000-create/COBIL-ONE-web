'use client';

import type { CollaborationActivityType } from '@/lib/collaborationActivity';

export interface ActivityItem {
  id: string; type: CollaborationActivityType; actor_name: string; target_title: string;
  branch_id?: string; created_at?: string;
}

export function useCollaborationActivity() {
  // 전사 활동 피드에 대응하는 v2 자원이 없어 준비 상태만 반환한다.
  return { activities: [] as ActivityItem[], loadingActivities: false, available: false };
}
