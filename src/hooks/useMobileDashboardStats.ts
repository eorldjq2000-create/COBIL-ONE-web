import useSWR from 'swr';
import { db, auth } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { DEMO_STATS } from '@/lib/demoData';

// 실 Firestore에서 대시보드 통계를 가져오는 fetcher
// 현재는 추후 회사 코드별 집계 API로 교체 예정
const realFetcher = async (_key: string) => {
  // TODO: 실제 Firestore 집계 또는 API 엔드포인트로 교체
  return {
    finance:    "—",
    sales:      "—",
    warehouse:  "—",
    production: "—",
    scm:        "—",
    hr:         "—",
    approval:   "—",
    collab:     "—",
  };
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
