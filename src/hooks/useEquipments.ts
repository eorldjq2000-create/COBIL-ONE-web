import { useState, useEffect, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import toast from 'react-hot-toast'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import Dexie, { Table } from 'dexie'

// 8. 로컬 DB 보안 종속성 강제 제어 (Dexie.js v3.2.2+ 락다운 적용)
class EdgeQueueDB extends Dexie {
  shotsQueue!: Table<{ equipmentId: string; shots: number }>
  constructor() {
    super('CobilEdgeQueueDB')
    this.version(1).stores({
      shotsQueue: 'equipmentId, shots'
    })
  }
}
const edgeDb = new EdgeQueueDB()

export function useEquipments() {
  const { appUser } = useAuth()
  const [equipments, setEquipments] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  // 1. 메모리 버퍼 (휘발성)
  const memoryBufferRef = useRef<{ [eqId: string]: number }>({})

  // 2. 비휘발성 Dexie.js 버퍼 초기화 (전원 차단 유실 방어)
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

  // 장비 목록 구독
  useEffect(() => {
    if (!appUser?.company_code) return
    const cc = appUser.company_code
    const unsub = onSnapshot(collection(db, "Companies", cc, "Equipments"), (snap) => {
      setEquipments(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    })
    return () => unsub()
  }, [appUser])

  // 타발수 누적 (2중 에지 로깅: 메모리 + Dexie)
  const incrementShot = async (equipmentId: string, count: number = 1) => {
    // 1) 메모리 로깅
    memoryBufferRef.current[equipmentId] = (memoryBufferRef.current[equipmentId] || 0) + count

    // 2) Dexie.js 동시 로깅 (7번 요구사항: Dual Edge Logging)
    if (typeof window !== 'undefined') {
      try {
        await edgeDb.shotsQueue.put({ equipmentId, shots: memoryBufferRef.current[equipmentId] })
      } catch (err) {
        console.warn("Dexie log error", err)
      }
    }
  }

  // FIFO 파이프라인 안전 동기화 (Flush)
  const flushShots = async () => {
    const keys = Object.keys(memoryBufferRef.current)
    if (keys.length === 0 || !appUser?.company_code) return

    // 백업본 만들기
    const payload = { ...memoryBufferRef.current }
    
    try {
      const { auth } = await import('@/lib/firebase');
      const token = await auth.currentUser?.getIdToken();
      // API 전송 (서버에서 Firestore increment() 및 SQLite 단일 큐 엔진 기록)
      const res = await fetch("/api/production/flush-shots", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ company_code: appUser.company_code, shots: payload })
      })

      if (!res.ok) throw new Error("Sync Failed")

      // 동기화 성공 시 양쪽 버퍼(메모리 + Dexie) 동시 영구 삭제 (2중 로깅 소멸)
      for (const eqId of Object.keys(payload)) {
        memoryBufferRef.current[eqId] -= payload[eqId]
        if (memoryBufferRef.current[eqId] <= 0) delete memoryBufferRef.current[eqId]
      }

      if (typeof window !== 'undefined') {
        try {
          await edgeDb.shotsQueue.bulkDelete(Object.keys(payload))
        } catch(err) {
           console.warn("Dexie delete error", err)
        }
      }
      toast.success("타발수 동기화 완료")

    } catch (err) {
      console.error("Flush error. Keeping data in Dexie/Memory.", err)
    }
  }

  // 매 10초마다 배치 Flush (Firestore 과금 최적화 및 500 규칙 우회)
  useEffect(() => {
    const interval = setInterval(flushShots, 10000)
    return () => clearInterval(interval)
  }, [appUser])

  return {
    equipments,
    loading,
    incrementShot,
    flushShots
  }
}
