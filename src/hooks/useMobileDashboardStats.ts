import useSWR from 'swr';
import { db, auth } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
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
  const { appUser } = useAuth();

  // Auth 토큰 및 회소 코드가 준비 완료되었을 때만 SWR 렌더링 키 설정
  const isAuthReady = !!auth.currentUser && !!appUser?.company_code;
  const swrKey = !isDemoMode && inView && isAuthReady ? ['mobile-dashboard-stats', appUser.company_code] : null;

  const { data, isLoading } = useSWR(swrKey, realFetcher, {
    refreshInterval:   30000,
    dedupingInterval:  10000,
  });

  // 데모 모드 ON → DEMO_STATS 즉시 반환
  if (isDemoMode) {
    return { value: DEMO_STATS[moduleId] ?? '0', isLoading: false, isError: false };
  }

  const defaultValue = moduleId === 'production' ? '0%' : '0';

  return {
    value:   data && (data as Record<string, string>)[moduleId] !== undefined 
      ? (data as Record<string, string>)[moduleId] 
      : (isLoading ? '...' : defaultValue),
    isLoading,
    isError: false,
  };
}
