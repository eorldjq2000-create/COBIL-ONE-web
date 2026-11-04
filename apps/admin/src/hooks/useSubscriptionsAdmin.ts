"use client"

import { useState, useEffect } from "react"
import { db, auth } from "@/lib/firebase"
import { collection, query, where, onSnapshot, or } from "firebase/firestore"
import { toast } from "sonner"

export interface SubscriptionItem {
  uid: string
  company: string
  plan: string
  status: string
  price: number
  expire_date: Date | null
  last_extended_days: number | null
}

export function useSubscriptionsAdmin() {
  const [searchTerm, setSearchTerm] = useState("")
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isProcessing, setIsProcessing] = useState(false)

  const [isExtendModalOpen, setIsExtendModalOpen] = useState(false)
  const [selectedUid, setSelectedUid] = useState<string | null>(null)
  const [expandedUid, setExpandedUid] = useState<string | null>(null)

  const [sortField, setSortField] = useState<string>("expire_date")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 20

  useEffect(() => {
    const q = query(collection(db, "Users"), where("role", "in", ["master", "personal", "admin"]))

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const subs: SubscriptionItem[] = []
        snapshot.forEach((doc) => {
          const data = doc.data()
          if (data.role !== "admin" && (data.subscriptionStatus || data.subscription_status)) {
            const rawDate = data.subscription_end_date
            let expireDate: Date | null = null
            if (rawDate) {
              if (typeof rawDate.toDate === "function") {
                expireDate = rawDate.toDate()
              } else if (rawDate.seconds) {
                expireDate = new Date(rawDate.seconds * 1000)
              } else {
                expireDate = new Date(rawDate)
              }
            }

            subs.push({
              uid: doc.id,
              company: data.company_name || data.user_name || "미지정",
              plan: data.planType || "무료 플랜",
              status: data.subscriptionStatus || (data.subscription_status ? data.subscription_status.toUpperCase() : "FREE"),
              price: 0,
              expire_date: expireDate,
              last_extended_days: data.last_extended_days || null,
            })
          }
        })
        setSubscriptions(subs)
        setIsLoading(false)
      },
      (error) => {
        console.error("Failed to fetch subscriptions:", error)
        toast.error("구독 정보를 불러오는데 실패했습니다.")
        setIsLoading(false)
      }
    )

    return () => unsubscribe()
  }, [])

  const handleCancel = async (uid: string, company: string) => {
    if (!confirm(`[${company}] 업체의 정기결제를 해지(PENDING_CANCEL)하시겠습니까?\n이번 달 결제 주기까지만 이용 가능하며, 다음 결제가 차단됩니다.`)) return

    setIsProcessing(true)
    toast.loading("해지 처리 중...", { id: "cancel-loading" })
    try {
      const token = await auth.currentUser?.getIdToken()
      const res = await fetch("/api/subscriptions/cancel", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ uid }),
      })
      const data = await res.json()

      if (!res.ok) throw new Error(data.error)

      toast.success(`${company} 업체의 정기결제가 해지되었습니다.`, { id: "cancel-loading" })
    } catch (error: any) {
      toast.error(`오류 발생: ${error.message}`, { id: "cancel-loading" })
    } finally {
      setIsProcessing(false)
    }
  }

  const openExtendModal = (uid: string) => {
    setSelectedUid(uid)
    setIsExtendModalOpen(true)
  }

  const handleExtend = async (days: number) => {
    if (!selectedUid) return

    setIsProcessing(true)
    toast.loading(`${days}일 기한 연장 처리 중...`, { id: "extend-loading" })

    try {
      const token = await auth.currentUser?.getIdToken()
      const res = await fetch("/api/subscriptions/extend", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ uid: selectedUid, daysToAdd: days }),
      })
      const data = await res.json()

      if (!res.ok) throw new Error(data.error)

      toast.success(`구독 기한이 +${days}일 연장되었습니다.`, { id: "extend-loading" })
      setIsExtendModalOpen(false)
      setSelectedUid(null)
    } catch (error: any) {
      toast.error(`오류 발생: ${error.message}`, { id: "extend-loading" })
    } finally {
      setIsProcessing(false)
    }
  }

  return {
    searchTerm,
    setSearchTerm,
    subscriptions,
    isLoading,
    isProcessing,
    isExtendModalOpen,
    setIsExtendModalOpen,
    selectedUid,
    setSelectedUid,
    expandedUid,
    setExpandedUid,
    sortField,
    setSortField,
    sortDirection,
    setSortDirection,
    currentPage,
    setCurrentPage,
    itemsPerPage,
    handleCancel,
    openExtendModal,
    handleExtend,
  }
}

export function usePaymentHistory(uid: string) {
  const [payments, setPayments] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!uid) return
    const q = query(collection(db, "payments"), or(where("uid", "==", uid), where("user_id", "==", uid)))
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data: any[] = []
      snapshot.forEach((doc) => {
        data.push({ id: doc.id, ...doc.data() })
      })
      data.sort((a, b) => {
        const timeA = a.created_at?.seconds || 0
        const timeB = b.created_at?.seconds || 0
        return timeB - timeA
      })
      setPayments(data)
      setLoading(false)
    })
    return () => unsubscribe()
  }, [uid])

  return { payments, loading }
}
