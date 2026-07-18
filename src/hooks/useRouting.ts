import { useState, useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import toast from 'react-hot-toast'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '@/lib/firebase'

export function useRouting() {
  const { appUser } = useAuth()
  const [workOrders, setWorkOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [isOnline, setIsOnline] = useState(true)

  useEffect(() => {
    // 엣지 단말 브라우저의 오프라인 상태 감지 센서
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    setIsOnline(navigator.onLine)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  useEffect(() => {
    if (!appUser?.company_code) return
    const cc = appUser.company_code
    // 칸반용 작업지시서 구독 (낙관적 선잠금 구조를 위해 실제 DB만 구독, Optimistic UI 지양)
    const q = query(collection(db, "Companies", cc, "WorkOrders"), where("status", "!=", "COMPLETED"))
    const unsub = onSnapshot(q, (snap) => {
      setWorkOrders(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    })
    return () => unsub()
  }, [appUser])

  // 공정 상태 이동 훅 (이중 서명 락 경합 방어 포함)
  const moveWorkOrder = async (orderId: string, targetStatus: string, pin: string, managerId?: string) => {
    if (!appUser?.company_code) return false

    // 브라우저에서 직접 Firestore를 치지 않고, SQLite 큐를 제어하는 Edge Backend FaaS로 전송 (Dual Logging)
    try {
      const res = await fetch("/api/production/routing-move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyCode: appUser.company_code,
          orderId,
          targetStatus,
          pin, // 평문으로 전송하지만 백엔드에서 SHA-256 해시 대조 (WORM & PIN Hash 규칙)
          managerId, // 이중 서명 시
          edge_recorded_at: new Date().toISOString() // 듀얼 타임스탬프 (에지 기록 시간)
        })
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || "이동 실패")
      }
      
      toast.success("작업 상태가 변경되었습니다.")
      return true
    } catch (err: any) {
      toast.error(err.message || "오류가 발생했습니다.")
      return false
    }
  }

  return {
    workOrders,
    loading,
    isOnline,
    moveWorkOrder
  }
}
