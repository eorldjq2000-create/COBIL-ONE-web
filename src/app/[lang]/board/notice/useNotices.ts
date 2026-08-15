import { useEffect, useState } from "react"
import { collection, query, onSnapshot, deleteDoc, doc, updateDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"
import { Notice } from "./types"

export function useNotices(company_code?: string) {
  const apiFetch = useApiClient()
  const [notices, setNotices] = useState<Notice[]>([])
  const [users, setUsers] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!db || !company_code) return
    
    const q = query(collection(db, "Companies", company_code, "Notices"))
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Notice))
      data.sort((a, b) => {
        if (a.is_pinned && !b.is_pinned) return -1
        if (!a.is_pinned && b.is_pinned) return 1
        const timeA = a.created_at?.toMillis?.() || 0
        const timeB = b.created_at?.toMillis?.() || 0
        return timeB - timeA
      })
      setNotices(data)
      setLoading(false)
    }, (error) => {
      console.error("Failed to fetch notices:", error)
      toast.error("공지사항을 불러오는 중 오류가 발생했습니다.")
      setLoading(false)
    })

    const fetchUsers = async () => {
      try {
        const res = await apiFetch("/api/companies/branches")
        if (res.ok) {
          const data = await res.json()
          const uMap: Record<string, any> = {}
          ;(data.staff || []).forEach((u: any) => { uMap[u.uid] = u })
          setUsers(uMap)
        }
      } catch (err) {
        console.error("Notice: users fetch error:", err)
      }
    }
    fetchUsers()
    
    return () => unsubscribe()
  }, [company_code])

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm("정말 삭제하시겠습니까?")) return
    if (!company_code || !db) return
    try {
      await deleteDoc(doc(db, "Companies", company_code, "Notices", id))
      toast.success("삭제되었습니다.")
    } catch (err) {
      console.error(err)
      toast.error("삭제 실패")
    }
  }

  const handleTogglePin = async (id: string, currentPin: boolean, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!company_code || !db) return
    try {
      await updateDoc(doc(db, "Companies", company_code, "Notices", id), { is_pinned: !currentPin })
      toast.success(!currentPin ? "상단에 고정되었습니다." : "상단 고정이 해제되었습니다.")
    } catch (err) {
      console.error(err)
      toast.error("고정 변경 실패")
    }
  }

  return {
    notices,
    users,
    loading,
    handleDelete,
    handleTogglePin
  }
}
