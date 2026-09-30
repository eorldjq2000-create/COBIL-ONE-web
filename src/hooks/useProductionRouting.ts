import { useState, useEffect } from 'react';
import { collection, query, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';

export interface RoutingStep {
  id?: string;
  stepNumber: number;
  stationName: string;
  item: string;
  totalQty: number;
  completedQty: number;
  reworkQty?: number;
  scrapQty?: number;
  yieldRate?: number;
  lastWorker?: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}

export function useProductionRouting() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [steps, setSteps] = useState<RoutingStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }

    const company_code = appUser.company_code;
    const q = query(
      collection(db, 'Companies', company_code, 'Production_Routings')
    );

    // 1. Firestore 실시간 구독 및 useEffect 이탈 시 unsubscribe 메모리 해제 보장 (Cleanup)
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: RoutingStep[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RoutingStep, 'id'>),
        }));
        list.sort((a, b) => a.stepNumber - b.stepNumber);
        setSteps(list);
        setLoading(false);
      },
      (error) => {
        console.error('[useProductionRouting] Subscription error:', error);
        toast.error(t('데이터를 불러오지 못했습니다'));
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [appUser?.company_code]);

  // 2. 수량 이동 트랜잭션 (양품/재작업/폐기 세부 실적 입력)
  const recordWorkResult = async (params: {
    stepId: string;
    goodQty: number;
    reworkQty?: number;
    scrapQty?: number;
    workerName?: string;
    memo?: string;
  }) => {
    if (!appUser?.company_code) return;
    const total = (params.goodQty || 0) + (params.reworkQty || 0) + (params.scrapQty || 0);
    if (total <= 0) {
      toast.error(t('최소 1개 이상의 실적 수량을 입력하세요.'));
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await apiFetch('/api/production/routing', {
        method: 'POST',
        body: JSON.stringify(params)
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('실적 등록 중 오류가 발생했습니다.'));
      }

      toast.success(t('성공적으로 공정 실적이 등록되었습니다.'));
    } catch (err: any) {
      console.error('[recordWorkResult Error]:', err);
      toast.error(err.message || t('실적 등록 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const advanceStep = async (stepId: string, moveQty: number) => {
    return recordWorkResult({ stepId, goodQty: moveQty, reworkQty: 0, scrapQty: 0 });
  };

  return {
    steps,
    loading,
    isSubmitting,
    advanceStep,
    recordWorkResult,
  };
}

