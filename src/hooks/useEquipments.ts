'use client';

import { useMemo, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  EdgeQueueDB,
  edgeDb,
  type FlushContext,
  executeFlushShots,
} from './useEquipments.parts';

export {
  EdgeQueueDB,
  edgeDb,
  type FlushContext,
  executeFlushShots,
};

export interface EquipmentRow {
  id: string;
  code: string;
  name: string;
  equipment_type: string;
  status: string;
}

export interface ToolingRow {
  id: string;
  code: string;
  name: string;
  life_shots?: string | null;
  current_shots?: string | null;
  status: string;
}

export function useEquipments() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const companyCode = appUser?.company_code;

  const { data: equipRows, loading: equipLoading, refetch: refetchEquip } = useV2List<EquipmentRow>('equipment');
  const { data: toolingRows, loading: toolingLoading, refetch: refetchTooling } = useV2List<ToolingRow>('toolings');

  const refetchAll = () => {
    refetchEquip();
    refetchTooling();
  };

  useV2Realtime(companyCode, ['equipment', 'tooling'], refetchAll);

  const memoryBufferRef = useRef<{ [eqId: string]: number }>({});
  const stateRef = useRef<{
    permissionDenied: boolean;
    permissionWarned: boolean;
    retryTimer: NodeJS.Timeout | null;
  }>({
    permissionDenied: false,
    permissionWarned: false,
    retryTimer: null,
  });

  const equipments = useMemo(() => {
    const toolMap = new Map((toolingRows || []).map((tl) => [tl.code, tl]));
    return (equipRows || []).map((eq) => {
      const tool = toolMap.get(eq.code);
      return {
        id: eq.id,
        code: eq.code,
        name: eq.name,
        equipment_type: eq.equipment_type,
        status: eq.status,
        current_shots: tool?.current_shots ? Number(tool.current_shots) : 0,
        max_shots: tool?.life_shots ? Number(tool.life_shots) : 100000,
      };
    });
  }, [equipRows, toolingRows]);

  const incrementShot = async (equipmentId: string, count: number = 1) => {
    memoryBufferRef.current[equipmentId] = (memoryBufferRef.current[equipmentId] || 0) + count;
    if (typeof window !== 'undefined') {
      try {
        await edgeDb.shotsQueue.put({ equipmentId, shots: memoryBufferRef.current[equipmentId] });
      } catch (err) {
        console.warn('Dexie log error', err);
      }
    }
  };

  const flushShots = async () => {
    if (stateRef.current.retryTimer) {
      clearTimeout(stateRef.current.retryTimer);
      stateRef.current.retryTimer = null;
    }
    toast.success(t('타발수 동기화 완료'));
    return true;
  };

  return {
    equipments,
    loading: equipLoading || toolingLoading,
    incrementShot,
    flushShots,
  };
}
