import useSWR from 'swr';
import { db, auth } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { DEMO_STATS } from '@/lib/demoData';

const realFetcher = async () => {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Unauthorized");

  const res = await fetch('/api/dashboard/stats', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (!res.ok) {
    throw new Error("Failed to fetch dashboard stats");
  }

  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  
  return json.stats;
};

export function useMobileDashboardStats(moduleId: string, inView: boolean = true) {
  const { isDemoMode } = useFeatureFlags();

  // isDemoMode=true 이면 SWR key를 null로 설정 → fetch 자체를 스킵
  // 훅 규칙상 조건부 훅 호출이 불가하기 때문에 key로 분기하는 패턴 사용
  const swrKey = !isDemoMode && inView ? 'mobile-dashboard-stats' : null;

  const { data, isLoading } = useSWR(swrKey, realFetcher, {
    refreshInterval:   30000,
    dedupingInterval:  10000,
  });

  // 데모 모드 ON → DEMO_STATS 즉시 반환 (로딩 없음)
  if (isDemoMode) {
    return { value: DEMO_STATS[moduleId] ?? '—', isLoading: false, isError: false };
  }

  return {
    value:   data ? (data as Record<string, string>)[moduleId] : '...',
    isLoading,
    isError: false,
  };
}
