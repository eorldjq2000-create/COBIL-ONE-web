import { useState, useEffect } from 'react'
import { collection, query, where, onSnapshot, writeBatch, doc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { useAuth } from '@/contexts/AuthContext'
import toast from 'react-hot-toast'

export function useMpsMrp() {
  const { appUser } = useAuth()
  const [summaries, setSummaries] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!appUser?.company_code) return
    const cc = appUser.company_code

    // 9. TTL 정책 지연 대응 쿼리 필터링 (Ghost Data Filtering)
    // Firestore TTL로 소멸 지연(최대 24시간)된 만료 문서를 클라이언트 렌더링에서 완벽히 배제
    const q = query(
      collection(db, "Companies", cc, "MrpSummaries"),
      where("expireAt", ">", new Date())
    )

    const unsub = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
      }))
      setSummaries(data)
      setLoading(false)
    }, (err) => {
      console.error("Failed to fetch MRP Summaries", err)
      setLoading(false)
    })

    return () => unsub()
  }, [appUser])

  // MRP 자재 부족 시 발주 기안(PR) 자동 연동
  const generatePurchaseRequest = async (orderId: string, materials: any[]) => {
    if (!appUser?.company_code) return
    const cc = appUser.company_code
    
    // 부족한 자재 필터링
    const shortages = materials.filter(m => m.shortage > 0)
    if (shortages.length === 0) {
      toast.success("부족한 자재가 없어 기안이 필요하지 않습니다.")
      return
    }

    try {
      const batch = writeBatch(db)
      const prRef = doc(collection(db, "Companies", cc, "PurchaseRequests"))
      
      batch.set(prRef, {
        order_id: orderId,
        created_at: new Date(),
        status: "DRAFT", // DRAFT 상태로 결재선 진입 전 기안서 생성
        requester: appUser.uid,
        items: shortages.map(s => ({
          sku_code: s.sku_code,
          item_name: s.item_name,
          quantity: s.shortage, // 부족 수량만큼 자동 매핑
          preferred_supplier: s.preferred_supplier
        }))
      })

      // 원본 MRP 문서에 PR 생성 완료 플래그 마킹
      const summaryRef = doc(db, "Companies", cc, "MrpSummaries", orderId)
      batch.update(summaryRef, { is_pr_created: true })

      await batch.commit()
      toast.success("발주 기안(PR) 초안이 성공적으로 자동 생성되었습니다.")
    } catch (err: any) {
      console.error(err)
      toast.error("기안 생성 중 오류가 발생했습니다.")
    }
  }

  // FaaS 트리거 함수 (UI에서 수동 호출 시)
  const triggerFaaSMprCalculation = async (orderId: string) => {
    if (!appUser?.company_code) return
    try {
      toast.loading("MRP 연산 중 (FaaS)...", { id: "mrpCalc" })
      const res = await fetch("/api/production/mrp-calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyCode: appUser.company_code, orderId })
      })
      if (!res.ok) throw new Error("FaaS Calculation Failed")
      toast.success("MRP 연산 완료", { id: "mrpCalc" })
    } catch (error) {
      toast.error("MRP 연산 실패", { id: "mrpCalc" })
    }
  }

  return {
    appUser,
    summaries,
    loading,
    generatePurchaseRequest,
    triggerFaaSMprCalculation
  }
}
