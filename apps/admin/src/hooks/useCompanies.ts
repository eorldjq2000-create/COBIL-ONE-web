"use client"

import { useState, useEffect, useDeferredValue } from 'react'
import { db, auth } from '@/lib/firebase'
import { 
  collection, onSnapshot 
} from 'firebase/firestore'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { exportToCsv } from '@/lib/exportCsv'

export function useCompanies() {
  const [companies, setCompanies] = useState<any[]>([])
  const [allUsers, setAllUsers] = useState<any[]>([])
  const [filteredCompanies, setFilteredCompanies] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const { appUser } = useAuth()
  
  // Modal state
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false)
  const [adjustTarget, setAdjustTarget] = useState<any>(null)
  
  const [searchTerm, setSearchTerm] = useState('')
  const [filterPremium, setFilterPremium] = useState(false)
  const [filterExpiring, setFilterExpiring] = useState(false)
  const [filterExpired, setFilterExpired] = useState(false)
  
  // Sort state
  const [sortField, setSortField] = useState<string>("created_at")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")

  useEffect(() => {
    setIsLoading(true)
    const unsubscribeCompanies = onSnapshot(collection(db, 'Companies'), (snapshot) => {
      const fetchedCompanies: any[] = []
      
      snapshot.forEach((docSnap) => {
        const data = docSnap.data()
        if (data.planType !== 'PERSONAL' && data.status !== 'DELETED') {
          fetchedCompanies.push({ id: docSnap.id, ...data })
        }
      })

      // Sort by created_at descending if available
      fetchedCompanies.sort((a, b) => {
        const aTime = a.created_at?.seconds || 0
        const bTime = b.created_at?.seconds || 0
        return bTime - aTime
      })
      
      setCompanies(fetchedCompanies)
      setIsLoading(false)
    }, (error) => {
      console.error('Failed to fetch companies', error)
      setIsLoading(false)
    })

    const unsubscribeUsers = onSnapshot(collection(db, 'Users'), (snapshot) => {
      const fetchedUsers: any[] = []
      snapshot.forEach(docSnap => {
        fetchedUsers.push({ id: docSnap.id, ...docSnap.data() })
      })
      setAllUsers(fetchedUsers)
    })

    return () => {
      unsubscribeCompanies()
      unsubscribeUsers()
    }
  }, [])

  const deferredSearchTerm = useDeferredValue(searchTerm)

  useEffect(() => {
    let result = companies
    const now = new Date()
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000
    
    if (deferredSearchTerm) {
      result = result.filter(c => 
        c.company_name?.toLowerCase().includes(deferredSearchTerm.toLowerCase()) || 
        c.id.includes(deferredSearchTerm) ||
        c.master_email?.toLowerCase().includes(deferredSearchTerm.toLowerCase())
      )
    }
    
    if (filterPremium) {
      result = result.filter(c => c.subscriptionStatus === 'ACTIVE')
    }
    
    if (filterExpiring) {
      result = result.filter(c => {
        if (!c.subscription_end_date) return false
        const exp = c.subscription_end_date.toDate ? c.subscription_end_date.toDate() : new Date(c.subscription_end_date.seconds ? c.subscription_end_date.seconds * 1000 : c.subscription_end_date)
        const diff = exp.getTime() - now.getTime()
        return diff > 0 && diff <= THREE_DAYS_MS
      })
    }
    
    if (filterExpired) {
      result = result.filter(c => {
        if (c.subscriptionStatus === 'EXPIRED') return true
        if (!c.subscription_end_date) return false
        const exp = c.subscription_end_date.toDate ? c.subscription_end_date.toDate() : new Date(c.subscription_end_date.seconds ? c.subscription_end_date.seconds * 1000 : c.subscription_end_date)
        return exp.getTime() <= now.getTime()
      })
    }
    
    setFilteredCompanies(result)
  }, [companies, deferredSearchTerm, filterPremium, filterExpiring, filterExpired])

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc")
    } else {
      setSortField(field)
      setSortDirection("asc")
    }
  }

  const sortedCompanies = [...filteredCompanies].sort((a, b) => {
    let valA = a[sortField] || ''
    let valB = b[sortField] || ''
    
    if (sortField === 'created_at') {
      valA = a.created_at?.seconds || 0
      valB = b.created_at?.seconds || 0
    } else if (sortField === 'master_email') {
      const masterA = allUsers.find(u => u.uid === a.master_uid)
      const masterB = allUsers.find(u => u.uid === b.master_uid)
      valA = a.master_email || masterA?.email || ''
      valB = b.master_email || masterB?.email || ''
    } else if (sortField === 'planType') {
      valA = a.planType || ''
      valB = b.planType || ''
    }

    if (valA < valB) return sortDirection === 'asc' ? -1 : 1
    if (valA > valB) return sortDirection === 'asc' ? 1 : -1
    return 0
  })

  const handleUpdateCompany = async (companyId: string, updates: any) => {
    try {
      const token = await auth.currentUser?.getIdToken()
      const res = await fetch(`/api/admin/companies/${companyId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ action: 'UPDATE', updates })
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || '기업 정보 수정 실패')
      }
      toast.success('기업 정보가 업데이트 되었습니다.')
    } catch (error: any) {
      console.error('Update failed', error)
      toast.error(error.message || '오류가 발생했습니다.')
    }
  }

  const handleUpdateUser = async (uid: string, updates: any) => {
    try {
      const token = await auth.currentUser?.getIdToken()
      const res = await fetch(`/api/admin/users/${uid}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updates)
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || '회원 정보 수정 실패')
      }
      toast.success('회원 정보가 업데이트 되었습니다.')
    } catch (error: any) {
      console.error('Update failed', error)
      toast.error(error.message || '오류가 발생했습니다.')
    }
  }

  const handleOpenAdjustModal = (company: any, e: React.MouseEvent) => {
    e.stopPropagation()
    setAdjustTarget(company)
    setIsAdjustModalOpen(true)
  }

  const handleEditCompanyName = async (e: React.MouseEvent, company: any) => {
    e.stopPropagation()
    const newName = window.prompt(`[${company.company_name}] 기업의 새로운 이름을 입력하세요:`, company.company_name)
    if (!newName || newName.trim() === '' || newName === company.company_name) return

    try {
      const token = await auth.currentUser?.getIdToken()
      const res = await fetch(`/api/admin/companies/${company.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ action: 'RENAME', company_name: newName.trim() })
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || '이름 변경 실패')
      }
      toast.success('기업 이름이 성공적으로 변경되었습니다.')
    } catch (error: any) {
      console.error('Update company name failed', error)
      toast.error(error.message || '이름 변경에 실패했습니다.')
    }
  }

  const handleExportCsv = () => {
    const headers = ['id', 'company_name', 'master_email', 'planType', 'subscriptionStatus', 'maxStaff', 'created_at']
    exportToCsv('companies_export.csv', filteredCompanies, headers)
  }

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '-'
    const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp)
    if (isNaN(date.getTime())) return '-'
    return date.toLocaleDateString('ko-KR')
  }

  return {
    companies,
    allUsers,
    filteredCompanies,
    isLoading,
    expandedId,
    setExpandedId,
    appUser,
    isAdjustModalOpen,
    setIsAdjustModalOpen,
    adjustTarget,
    setAdjustTarget,
    searchTerm,
    setSearchTerm,
    filterPremium,
    setFilterPremium,
    filterExpiring,
    setFilterExpiring,
    filterExpired,
    setFilterExpired,
    sortField,
    sortDirection,
    handleSort,
    sortedCompanies,
    handleUpdateCompany,
    handleUpdateUser,
    handleOpenAdjustModal,
    handleEditCompanyName,
    handleExportCsv,
    formatDate
  }
}
