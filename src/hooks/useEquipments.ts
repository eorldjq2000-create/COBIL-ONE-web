import { useState, useEffect, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import toast from 'react-hot-toast'
import { collection } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { useApiClient } from '@/lib/apiClient'
import { useLanguage } from '@/contexts/LanguageContext'
import { subscribeScoped } from '@/lib/branch/clientScope'
import {
  EdgeQueueDB,
  edgeDb,
  type FlushContext,
  executeFlushShots,
} from './useEquipments.parts'

export {
  EdgeQueueDB,
  edgeDb,
  type FlushContext,
  executeFlushShots,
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
    const unsub = subscribeScoped(collection(db, "Companies", cc, "Equipments"), (snap) => {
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
