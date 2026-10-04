import { useState, useEffect, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import toast from 'react-hot-toast'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import Dexie, { Table } from 'dexie'
import { useApiClient } from '@/lib/apiClient'
import { useLanguage } from '@/contexts/LanguageContext'

// 8. 로컬 DB 보안 종속성 강제 제어 (Dexie.js v3.2.2+ 락다운 적용)
class EdgeQueueDB extends Dexie {
  shotsQueue!: Table<{ equipmentId: string; shots: number; status?: string }>
  constructor() {
    super('CobilEdgeQueueDB')
    this.version(1).stores({
      shotsQueue: 'equipmentId, shots'
    })
  }
}
const edgeDb = new EdgeQueueDB()

export interface FlushContext {
  memoryBuffer: Record<string, number>;
  company_code: string;
  apiFetch: (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number }>;
  edgeDb?: {
    shotsQueue: {
      put: (item: { equipmentId: string; shots: number; status?: string }) => Promise<unknown>;
      bulkDelete: (keys: string[]) => Promise<unknown>;
    };
  };
  t: (key: string) => string;
  toast: {
    error: (msg: string) => void;
    success: (msg: string) => void;
  };
  state: {
    permissionDenied: boolean;
    permissionWarned: boolean;
    retryTimer: NodeJS.Timeout | null;
  };
  scheduleRetry: (delayMs?: number) => void;
}

export async function executeFlushShots(ctx: FlushContext): Promise<boolean> {
  if (ctx.state.permissionDenied) {
    return false;
  }
  const keys = Object.keys(ctx.memoryBuffer);
  if (keys.length === 0 || !ctx.company_code) return false;

  const payload = { ...ctx.memoryBuffer };

  try {
    const res = await ctx.apiFetch("/api/production/flush-shots", {
      method: "POST",
      body: JSON.stringify({ company_code: ctx.company_code, shots: payload })
    });

    if (!res.ok) {
      if (res.status === 403) {
        ctx.state.permissionDenied = true;
        if (ctx.edgeDb) {
          try {
            for (const eqId of Object.keys(payload)) {
              await ctx.edgeDb.shotsQueue.put({ equipmentId: eqId, shots: payload[eqId], status: '권한 없음' });
            }
          } catch (err) {
            console.warn("Dexie status update error", err);
          }
        }
        if (!ctx.state.permissionWarned) {
          ctx.toast.error(ctx.t('설비 샷수를 기록할 권한이 없습니다. 생산 담당자에게 요청하세요.'));
          ctx.state.permissionWarned = true;
        }
        return false;
      }
      throw new Error(`Sync Failed: ${res.status}`);
    }

    for (const eqId of Object.keys(payload)) {
      ctx.memoryBuffer[eqId] -= payload[eqId];
      if (ctx.memoryBuffer[eqId] <= 0) delete ctx.memoryBuffer[eqId];
    }

    if (ctx.edgeDb) {
      try {
        await ctx.edgeDb.shotsQueue.bulkDelete(Object.keys(payload));
      } catch (err) {
        console.warn("Dexie delete error", err);
      }
    }
    ctx.toast.success(ctx.t("타발수 동기화 완료"));
    ctx.scheduleRetry(10000);
    return true;
  } catch (err) {
    console.error("Flush error. Keeping data in Dexie/Memory.", err);
    ctx.scheduleRetry(10000);
    return false;
  }
}

export function useEquipments() {
  const { appUser } = useAuth()
  const apiFetch = useApiClient()
  const { t } = useLanguage()
  const [equipments, setEquipments] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const memoryBufferRef = useRef<{ [eqId: string]: number }>({})
  const stateRef = useRef<{
    permissionDenied: boolean;
    permissionWarned: boolean;
    retryTimer: NodeJS.Timeout | null;
  }>({
    permissionDenied: false,
    permissionWarned: false,
    retryTimer: null,
  })

  const scheduleRetry = (delayMs = 10000) => {
    if (stateRef.current.retryTimer) {
      clearTimeout(stateRef.current.retryTimer);
    }
    stateRef.current.retryTimer = setTimeout(() => {
      flushShots();
    }, delayMs);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return
    const restoreOfflineQueue = async () => {
      try {
        const allPending = await edgeDb.shotsQueue.toArray()
        allPending.forEach(item => {
          memoryBufferRef.current[item.equipmentId] = (memoryBufferRef.current[item.equipmentId] || 0) + item.shots
        })
      } catch (err) {
        console.warn("Failed to read Dexie DB", err)
      }
    }
    restoreOfflineQueue()
  }, [])

  useEffect(() => {
    if (!appUser?.company_code) return
    const cc = appUser.company_code
    const unsub = onSnapshot(collection(db, "Companies", cc, "Equipments"), (snap) => {
      setEquipments(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    })
    return () => unsub()
  }, [appUser])

  const incrementShot = async (equipmentId: string, count: number = 1) => {
    memoryBufferRef.current[equipmentId] = (memoryBufferRef.current[equipmentId] || 0) + count
    if (typeof window !== 'undefined') {
      try {
        await edgeDb.shotsQueue.put({ equipmentId, shots: memoryBufferRef.current[equipmentId] })
      } catch (err) {
        console.warn("Dexie log error", err)
      }
    }
  }

  const flushShots = async () => {
    if (stateRef.current.retryTimer) {
      clearTimeout(stateRef.current.retryTimer);
      stateRef.current.retryTimer = null;
    }
    return executeFlushShots({
      memoryBuffer: memoryBufferRef.current,
      company_code: appUser?.company_code || '',
      apiFetch,
      edgeDb: typeof window !== 'undefined' ? edgeDb : undefined,
      t,
      toast,
      state: stateRef.current,
      scheduleRetry,
    });
  }

  useEffect(() => {
    scheduleRetry(10000)
    return () => { if (stateRef.current.retryTimer) clearTimeout(stateRef.current.retryTimer) }
  }, [appUser])

  return { equipments, loading, incrementShot, flushShots }
}
